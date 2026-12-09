#!/usr/bin/env node
// Copyright (c) 2026 Safemedia. MIT licence: see LICENSE-kit.txt.

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as signBytes,
  verify as verifyBytes,
} from "node:crypto";
import {
  chmodSync,
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const KEY_ALGORITHM = "ed25519";
const KEY_FILE_MODE = 0o600;
const SIGNATURE_FILE = "signature.json";
const MANIFEST_FILE = "manifest.json";
const PUBLIC_KEY_BYTES = 32;
const SIGNATURE_BYTES = 64;
const MAX_FILES = 20_000;
const MAX_TOTAL_BYTES = 2 * 1024 ** 3;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_SIGNATURE_BYTES = 8 * 1024 * 1024;
const MAX_PATH_LENGTH = 256;
const MAX_PUBLISHER_LENGTH = 48;
const APP_ID = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const PATH_SEGMENT = /^[^\0/\\:*?"<>|]+$/;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const SHA256_HEX = /^[\da-f]{64}$/;
const BASE64URL = /^[\w-]*$/;

const LOCAL_SIGNATURE = 0x04_03_4b_50;
const CENTRAL_SIGNATURE = 0x02_01_4b_50;
const END_SIGNATURE = 0x06_05_4b_50;
const ZIP64_LOCATOR_SIGNATURE = 0x07_06_4b_50;
const LOCAL_HEADER_LENGTH = 30;
const CENTRAL_HEADER_LENGTH = 46;
const END_LENGTH = 22;
const MAX_COMMENT_LENGTH = 0xff_ff;
const ZIP_VERSION = 20;
const FLAG_ENCRYPTED = 0x1;
const FLAG_DATA_DESCRIPTOR = 0x8;
const FLAG_STRONG_ENCRYPTION = 0x40;
const FLAG_UTF8 = 0x8_00;
const STORED = 0;
const DEFLATED = 8;
const DOS_DIRECTORY = 0x10;
const UNIX_TYPE_MASK = 0xf0_00;
const UNIX_DIRECTORY = 0x40_00;
const UNIX_SYMLINK = 0xa0_00;
const LARGEST_OFFSET = 0xff_ff_ff_fe;
const FIXED_DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
const FIXED_DOS_TIME = 0;

const KIT_FOLDER = dirname(fileURLToPath(import.meta.url));
const USAGE = [
  "Usage:",
  "  node sign-pack.mjs generate-key --out <key file>",
  '  node sign-pack.mjs sign <unsigned.zip> --key <key file> --publisher "<your name>" --out <signed.zip>',
  "  node sign-pack.mjs verify <signed.zip> [--against <unsigned.zip>]",
].join("\n");

const fail = (message) => {
  throw new Error(message);
};

const print = (line = "") => {
  process.stdout.write(`${line}\n`);
};

const byCodeUnit = (a, b) => {
  if (a < b) return -1;

  return a > b ? 1 : 0;
};

const isPlainObject = (value) =>
  Object.prototype.toString.call(value) === "[object Object]";

const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

const show = (name) => JSON.stringify(String(name).slice(0, 80));

const hasControlCharacter = (text) => {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);

    if (code < 0x20 || code === 0x7f) return true;
  }

  return false;
};

const isPackPath = (path) =>
  typeof path === "string" &&
  path.length > 0 &&
  path.length <= MAX_PATH_LENGTH &&
  path !== "__proto__" &&
  !path.startsWith("/") &&
  !hasControlCharacter(path) &&
  !HIDDEN_CHARACTERS.test(path) &&
  path
    .split("/")
    .every(
      (segment) =>
        segment !== "." && segment !== ".." && PATH_SEGMENT.test(segment)
    );

const CRC_TABLE = new Uint32Array(256).map((_, index) => {
  let crc = index;

  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? 0xed_b8_83_20 ^ (crc >>> 1) : crc >>> 1;
  }

  return crc >>> 0;
});

const crc32 = (bytes) => {
  let crc = 0xff_ff_ff_ff;

  for (let index = 0; index < bytes.length; index++) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xff_ff_ff_ff) >>> 0;
};

const canonicalJson = (value) => {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${Array.from(value, (item) => canonicalJson(item)).join(",")}]`;
  }
  if (isPlainObject(value)) {
    return `{${Object.keys(value)
      .sort(byCodeUnit)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }

  return fail("this JSON holds a value a signature cannot cover");
};

const fingerprintOf = (publicKey) => {
  const hex = sha256Hex(Buffer.from(publicKey, "base64url"));

  return [0, 4, 8, 12].map((start) => hex.slice(start, start + 4)).join(" ");
};

const decodeBase64Url = (text, length) => {
  if (typeof text !== "string" || !BASE64URL.test(text)) return undefined;

  const bytes = Buffer.from(text, "base64url");

  return bytes.length === length && bytes.toString("base64url") === text
    ? bytes
    : undefined;
};

const readUint16 = (bytes, offset, label) => {
  if (offset < 0 || offset + 2 > bytes.length) fail(`${label} is cut short`);

  return bytes.readUInt16LE(offset);
};

const readUint32 = (bytes, offset, label) => {
  if (offset < 0 || offset + 4 > bytes.length) fail(`${label} is cut short`);

  return bytes.readUInt32LE(offset);
};

const decodeName = (raw, flags, label) => {
  if (flags & FLAG_UTF8) {
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        raw
      );
    } catch {
      return fail(`${label} holds a file name that is not valid UTF-8`);
    }
  }
  if (raw.some((byte) => byte > 0x7f)) {
    fail(`${label} holds a file name that is not marked as UTF-8`);
  }

  return raw.toString("latin1");
};

const findEnd = (bytes, label) => {
  const last = bytes.length - END_LENGTH;
  const first = Math.max(0, last - MAX_COMMENT_LENGTH);

  for (let offset = last; offset >= first; offset--) {
    if (
      bytes.readUInt32LE(offset) === END_SIGNATURE &&
      offset + END_LENGTH + bytes.readUInt16LE(offset + 20) === bytes.length
    ) {
      return offset;
    }
  }

  return fail(`${label} is not a zip file`);
};

const readCentralRecord = (bytes, offset, end, label) => {
  if (readUint32(bytes, offset, label) !== CENTRAL_SIGNATURE) {
    fail(`${label} is damaged (its list of files)`);
  }

  const flags = readUint16(bytes, offset + 8, label);
  const method = readUint16(bytes, offset + 10, label);
  const nameLength = readUint16(bytes, offset + 28, label);
  const nameStart = offset + CENTRAL_HEADER_LENGTH;
  const next =
    nameStart +
    nameLength +
    readUint16(bytes, offset + 30, label) +
    readUint16(bytes, offset + 32, label);

  if (next > end) fail(`${label} is damaged (its list of files)`);

  const rawName = bytes.subarray(nameStart, nameStart + nameLength);
  const name = decodeName(rawName, flags, label);
  const attributes = readUint32(bytes, offset + 38, label);
  const unixType = (attributes >>> 16) & UNIX_TYPE_MASK;
  const record = {
    compressedSize: readUint32(bytes, offset + 20, label),
    crc: readUint32(bytes, offset + 16, label),
    date: readUint16(bytes, offset + 14, label),
    flags,
    localOffset: readUint32(bytes, offset + 42, label),
    method,
    name,
    next,
    rawName,
    size: readUint32(bytes, offset + 24, label),
    time: readUint16(bytes, offset + 12, label),
  };

  if (flags & (FLAG_ENCRYPTED | FLAG_STRONG_ENCRYPTION)) {
    fail(`${show(name)} in ${label} is encrypted`);
  }
  if (flags & FLAG_DATA_DESCRIPTOR) {
    fail(
      `${show(name)} in ${label} is stored in a form this tool does not read (a data descriptor); use the zip from the kit as it is`
    );
  }
  if (unixType === UNIX_SYMLINK) {
    fail(`${show(name)} in ${label} is a symbolic link`);
  }
  if (
    name.endsWith("/") ||
    unixType === UNIX_DIRECTORY ||
    (attributes & DOS_DIRECTORY) !== 0
  ) {
    fail(
      `${label} holds a folder entry (${show(name)}); a pack holds files only, so use the zip from the kit as it is`
    );
  }
  if (!isPackPath(name)) {
    fail(`${show(name)} in ${label} is not a file name a pack may hold`);
  }
  if (method !== STORED && method !== DEFLATED) {
    fail(
      `${show(name)} in ${label} uses a compression this tool does not read`
    );
  }
  if (method === STORED && record.compressedSize !== record.size) {
    fail(`${show(name)} in ${label} is damaged`);
  }

  return record;
};

const readLocalHeader = (bytes, record, label) => {
  const { localOffset } = record;
  const nameLength = readUint16(bytes, localOffset + 26, label);
  const dataStart =
    localOffset +
    LOCAL_HEADER_LENGTH +
    nameLength +
    readUint16(bytes, localOffset + 28, label);
  const sameName = bytes
    .subarray(
      localOffset + LOCAL_HEADER_LENGTH,
      localOffset + LOCAL_HEADER_LENGTH + nameLength
    )
    .equals(record.rawName);

  if (
    readUint32(bytes, localOffset, label) !== LOCAL_SIGNATURE ||
    readUint16(bytes, localOffset + 6, label) !== record.flags ||
    readUint16(bytes, localOffset + 8, label) !== record.method ||
    readUint32(bytes, localOffset + 14, label) !== record.crc ||
    readUint32(bytes, localOffset + 18, label) !== record.compressedSize ||
    readUint32(bytes, localOffset + 22, label) !== record.size ||
    !sameName
  ) {
    fail(
      `${show(record.name)} in ${label} is damaged (its two headers differ)`
    );
  }

  return { dataEnd: dataStart + record.compressedSize, dataStart };
};

const unpack = (record, compressed, label) => {
  let data = compressed;

  if (record.method === DEFLATED) {
    try {
      data = inflateRawSync(compressed, {
        maxOutputLength: Math.max(1, record.size),
      });
    } catch {
      fail(`${show(record.name)} in ${label} cannot be unpacked`);
    }
  }
  if (data.length !== record.size || crc32(data) !== record.crc) {
    fail(
      `${show(record.name)} in ${label} is damaged (its contents do not match its checksum)`
    );
  }

  return data;
};

const readZip = (bytes, label) => {
  if (bytes.length < END_LENGTH) fail(`${label} is not a zip file`);

  const end = findEnd(bytes, label);

  if (end >= 20 && bytes.readUInt32LE(end - 20) === ZIP64_LOCATOR_SIGNATURE) {
    fail(`${label} is a zip64 file, which no pack is`);
  }

  const count = readUint16(bytes, end + 10, label);
  const centralSize = readUint32(bytes, end + 12, label);
  const centralOffset = readUint32(bytes, end + 16, label);

  if (
    readUint16(bytes, end + 4, label) !== 0 ||
    readUint16(bytes, end + 6, label) !== 0 ||
    readUint16(bytes, end + 8, label) !== count
  ) {
    fail(`${label} is split over several files`);
  }
  if (count > MAX_FILES) fail(`${label} holds more than ${MAX_FILES} files`);
  if (centralOffset + centralSize !== end) {
    fail(`${label} is damaged (its list of files is not where it says)`);
  }

  const files = [];
  const names = new Set();
  let offset = centralOffset;
  let total = 0;

  for (let index = 0; index < count; index++) {
    const record = readCentralRecord(bytes, offset, end, label);

    if (names.has(record.name)) {
      fail(`${show(record.name)} appears twice in ${label}`);
    }
    names.add(record.name);
    total += record.size;
    if (total > MAX_TOTAL_BYTES) fail(`${label} holds more than 2 GiB`);

    const { dataEnd, dataStart } = readLocalHeader(bytes, record, label);

    if (dataEnd > centralOffset)
      fail(`${show(record.name)} in ${label} is damaged`);
    files.push({ ...record, dataEnd, dataStart });
    offset = record.next;
  }

  if (offset !== end) fail(`${label} is damaged (its list of files)`);

  const byPlace = [...files].sort((a, b) => a.localOffset - b.localOffset);

  byPlace.slice(1).forEach((file, index) => {
    if (file.localOffset < byPlace[index].dataEnd) {
      fail(`${show(file.name)} in ${label} overlaps another file`);
    }
  });

  return files.map((file) => {
    const compressed = bytes.subarray(file.dataStart, file.dataEnd);

    return {
      compressed,
      crc: file.crc,
      data: unpack(file, compressed, label),
      date: file.date,
      method: file.method,
      name: file.name,
      size: file.size,
      time: file.time,
    };
  });
};

const writeZip = (files) => {
  const parts = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const flags = name.length === file.name.length ? 0 : FLAG_UTF8;
    const local = Buffer.alloc(LOCAL_HEADER_LENGTH);
    const header = Buffer.alloc(CENTRAL_HEADER_LENGTH);

    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(ZIP_VERSION, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(file.method, 8);
    local.writeUInt16LE(file.time, 10);
    local.writeUInt16LE(file.date, 12);
    local.writeUInt32LE(file.crc, 14);
    local.writeUInt32LE(file.compressed.length, 18);
    local.writeUInt32LE(file.size, 22);
    local.writeUInt16LE(name.length, 26);
    header.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    header.writeUInt16LE(ZIP_VERSION, 4);
    header.writeUInt16LE(ZIP_VERSION, 6);
    header.writeUInt16LE(flags, 8);
    header.writeUInt16LE(file.method, 10);
    header.writeUInt16LE(file.time, 12);
    header.writeUInt16LE(file.date, 14);
    header.writeUInt32LE(file.crc, 16);
    header.writeUInt32LE(file.compressed.length, 20);
    header.writeUInt32LE(file.size, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(offset, 42);
    parts.push(local, name, file.compressed);
    central.push(header, name);
    offset += LOCAL_HEADER_LENGTH + name.length + file.compressed.length;
    if (offset > LARGEST_OFFSET) fail("the signed pack would be too large");
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(END_LENGTH);

  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...parts, ...central, end]);
};

const storedFile = (name, data) => ({
  compressed: data,
  crc: crc32(data),
  data,
  date: FIXED_DOS_DATE,
  method: STORED,
  name,
  size: data.length,
  time: FIXED_DOS_TIME,
});

const readManifest = (bytes, label) => {
  if (bytes.length > MAX_MANIFEST_BYTES) {
    fail(`${MANIFEST_FILE} in ${label} is too large`);
  }

  let manifest;

  try {
    manifest = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    );
  } catch {
    fail(`${MANIFEST_FILE} in ${label} is not valid JSON`);
  }

  if (
    !isPlainObject(manifest) ||
    manifest.sdk !== 1 ||
    typeof manifest.id !== "string" ||
    !APP_ID.test(manifest.id) ||
    typeof manifest.name !== "string" ||
    typeof manifest.version !== "string"
  ) {
    fail(`${MANIFEST_FILE} in ${label} is not an Autonomi OS app manifest`);
  }

  return manifest;
};

const publisherProblem = (name) => {
  if (typeof name !== "string" || name.trim() === "") return "needs a name";
  if (name.length > MAX_PUBLISHER_LENGTH) {
    return `must be at most ${MAX_PUBLISHER_LENGTH} characters long`;
  }
  if (HIDDEN_CHARACTERS.test(name)) {
    return "must be one line, without invisible characters";
  }

  return undefined;
};

const signatureFor = (files, key) => {
  const hashes = {};

  for (const name of [...files.keys()].sort(byCodeUnit)) {
    hashes[name] = sha256Hex(files.get(name));
  }

  const signed = {
    files: hashes,
    manifest: sha256Hex(files.get(MANIFEST_FILE)),
  };
  const contents = {
    algorithm: KEY_ALGORITHM,
    publicKey: key.publicKey,
    signature: Buffer.from(
      key.sign(Buffer.from(canonicalJson(signed), "utf8"))
    ).toString("base64url"),
    signed,
  };

  return Buffer.from(`${JSON.stringify(contents, undefined, 2)}\n`, "utf8");
};

const parseSignature = (bytes, label) => {
  if (bytes.length > MAX_SIGNATURE_BYTES)
    fail(`${SIGNATURE_FILE} in ${label} is too large`);

  let value;

  try {
    value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
    );
  } catch {
    fail(`${SIGNATURE_FILE} in ${label} is not valid JSON`);
  }

  const fields = isPlainObject(value) ? Object.keys(value).sort() : [];

  if (fields.join() !== "algorithm,publicKey,signature,signed") {
    fail(
      `${SIGNATURE_FILE} in ${label} must hold exactly algorithm, publicKey, signature and signed`
    );
  }
  if (value.algorithm !== KEY_ALGORITHM) {
    fail(`${SIGNATURE_FILE} in ${label} is not an ${KEY_ALGORITHM} signature`);
  }

  const publicKey = decodeBase64Url(value.publicKey, PUBLIC_KEY_BYTES);
  const signature = decodeBase64Url(value.signature, SIGNATURE_BYTES);
  const { signed } = value;

  if (!publicKey || !signature) {
    fail(`${SIGNATURE_FILE} in ${label} has a malformed key or signature`);
  }
  if (
    !isPlainObject(signed) ||
    Object.keys(signed).sort().join() !== "files,manifest" ||
    !isPlainObject(signed.files) ||
    typeof signed.manifest !== "string" ||
    !SHA256_HEX.test(signed.manifest)
  ) {
    fail(`${SIGNATURE_FILE} in ${label} has a malformed list of signed files`);
  }

  const entries = Object.entries(signed.files);

  if (entries.length > MAX_FILES) {
    fail(`${SIGNATURE_FILE} in ${label} lists more than ${MAX_FILES} files`);
  }
  for (const [path, hash] of entries) {
    if (
      path === SIGNATURE_FILE ||
      !isPackPath(path) ||
      typeof hash !== "string" ||
      !SHA256_HEX.test(hash)
    ) {
      fail(`${SIGNATURE_FILE} in ${label} lists ${show(path)} wrongly`);
    }
  }

  return { publicKey: value.publicKey, signature, signed };
};

const verifyPack = (bytes, label) => {
  const files = new Map(
    readZip(bytes, label).map((file) => [file.name, file.data])
  );
  const signatureJson = files.get(SIGNATURE_FILE);

  if (!signatureJson)
    fail(`${label} is not signed (it has no ${SIGNATURE_FILE})`);
  files.delete(SIGNATURE_FILE);

  const { publicKey, signature, signed } = parseSignature(signatureJson, label);
  let key;

  try {
    key = createPublicKey({
      format: "jwk",
      key: { crv: "Ed25519", kty: "OKP", x: publicKey },
    });
  } catch {
    fail(`the public key in ${label} is not an Ed25519 key`);
  }

  if (
    !verifyBytes(
      null,
      Buffer.from(canonicalJson(signed), "utf8"),
      key,
      signature
    )
  ) {
    fail(`the signature in ${label} does not verify`);
  }

  const extra = [...files.keys()].find(
    (name) => !Object.hasOwn(signed.files, name)
  );
  const missing = Object.keys(signed.files).find((name) => !files.has(name));

  if (extra !== undefined)
    fail(`${show(extra)} in ${label} is not covered by the signature`);
  if (missing !== undefined)
    fail(`${show(missing)} is signed but missing from ${label}`);
  for (const [name, data] of files) {
    if (sha256Hex(data) !== signed.files[name]) {
      fail(`${show(name)} in ${label} was changed after it was signed`);
    }
  }

  const manifestBytes = files.get(MANIFEST_FILE);

  if (!manifestBytes || sha256Hex(manifestBytes) !== signed.manifest) {
    fail(`${MANIFEST_FILE} in ${label} does not match the signature`);
  }

  return {
    files,
    fingerprint: fingerprintOf(publicKey),
    manifest: readManifest(manifestBytes, label),
    publicKey,
    sha256: sha256Hex(bytes),
    size: bytes.length,
  };
};

const withoutPublisher = (manifest) => {
  const copy = { ...manifest };

  delete copy.publisher;

  return copy;
};

const differencesFrom = (report, unsignedBytes, label) => {
  const unsigned = new Map(
    readZip(unsignedBytes, label).map((file) => [file.name, file.data])
  );
  const problems = [];

  if (unsigned.has(SIGNATURE_FILE)) {
    fail(
      `${label} is signed itself; compare with the unsigned zip from the kit`
    );
  }
  for (const name of unsigned.keys()) {
    if (!report.files.has(name)) problems.push(`${show(name)} is missing`);
  }
  for (const [name, data] of report.files) {
    if (!unsigned.has(name)) {
      problems.push(`${show(name)} was added`);
    } else if (name === MANIFEST_FILE) {
      const before = readManifest(unsigned.get(name), label);

      if (
        canonicalJson(withoutPublisher(before)) !==
        canonicalJson(withoutPublisher(report.manifest))
      ) {
        problems.push(`${MANIFEST_FILE} was changed beyond the publisher name`);
      }
    } else if (!data.equals(unsigned.get(name))) {
      problems.push(`${show(name)} was changed`);
    }
  }

  return problems;
};

const readKeyFile = (path) => {
  if (!existsSync(path)) fail("the key file given with --key does not exist");

  let data;

  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    fail(`the key file ${path} cannot be read as JSON`);
  }

  if (
    !isPlainObject(data) ||
    data.algorithm !== KEY_ALGORITHM ||
    typeof data.publicKey !== "string" ||
    typeof data.privateKeyPkcs8 !== "string"
  ) {
    fail(`${path} is not an ${KEY_ALGORITHM} signing key file`);
  }

  let privateKey;

  try {
    privateKey = createPrivateKey({
      format: "der",
      key: Buffer.from(data.privateKeyPkcs8, "base64"),
      type: "pkcs8",
    });
  } catch {
    fail(`the private key in ${path} cannot be read`);
  }

  if (privateKey.asymmetricKeyType !== KEY_ALGORITHM) {
    fail(`the private key in ${path} is not an ${KEY_ALGORITHM} key`);
  }

  const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x;

  if (publicKey !== data.publicKey) {
    fail(`the public key in ${path} does not belong to its private key`);
  }
  if (process.platform !== "win32" && (statSync(path).mode & 0o077) !== 0) {
    process.stderr.write(
      `sign-pack: warning: other users of this computer can read ${path} (run: chmod 600 "${path}")\n`
    );
  }

  return { publicKey, sign: (bytes) => signBytes(null, bytes, privateKey) };
};

const isInside = (path, folder) =>
  path === folder ||
  path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);

const parseArguments = (argv, positional, options) => {
  const values = {};
  const rest = [];

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];

    if (argument.startsWith("--")) {
      const equals = argument.indexOf("=");
      const option = equals === -1 ? argument : argument.slice(0, equals);

      if (!options.includes(option)) {
        fail(
          `unknown option; this command takes ${options.join(", ")}\n${USAGE}`
        );
      }
      if (Object.hasOwn(values, option)) fail(`${option} is given twice`);

      let value = argument.slice(equals + 1);

      if (equals === -1) {
        index += 1;
        value = argv[index];
      }
      if (value === undefined || value === "")
        fail(`${option} needs a value\n${USAGE}`);
      values[option] = value;
    } else {
      rest.push(argument);
    }
  }

  if (rest.length !== positional) {
    fail(
      `this command takes ${positional} file name(s) before its options\n${USAGE}`
    );
  }

  return { rest, values };
};

const generateKey = (argv) => {
  const { values } = parseArguments(argv, 0, ["--out"]);

  if (!values["--out"]) fail(`--out <key file> is required\n${USAGE}`);

  const path = resolve(values["--out"]);
  const folder = dirname(path);

  if (existsSync(path))
    fail(`${path} already exists; a key file is never overwritten`);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    fail(`the folder ${folder} does not exist; make it first`);
  }
  if (isInside(realpathSync(folder), realpathSync(KIT_FOLDER))) {
    fail(
      `${path} is inside the kit folder; keep the key in a folder of its own (for example ~/autonomi-keys), so it is never sent or uploaded with the pack`
    );
  }

  const { privateKey, publicKey } = generateKeyPairSync(KEY_ALGORITHM);
  const key = {
    algorithm: KEY_ALGORITHM,
    publicKey: publicKey.export({ format: "jwk" }).x,
    privateKeyPkcs8: privateKey
      .export({ format: "der", type: "pkcs8" })
      .toString("base64"),
  };

  writeFileSync(path, `${JSON.stringify(key, undefined, 2)}\n`, {
    flag: "wx",
    mode: KEY_FILE_MODE,
  });
  chmodSync(path, KEY_FILE_MODE);
  print(`Public key:  ${key.publicKey}`);
  print(`Fingerprint: ${fingerprintOf(key.publicKey)}`);
  print(
    `Keep ${path} private and make a backup copy; never send it to anyone.`
  );
};

const readZipFile = (path) => {
  if (!existsSync(path) || !statSync(path).isFile()) {
    fail(`${path} does not exist`);
  }

  return readFileSync(path);
};

const signPack = (argv) => {
  const { rest, values } = parseArguments(argv, 1, [
    "--key",
    "--out",
    "--publisher",
  ]);

  for (const option of ["--key", "--publisher", "--out"]) {
    if (!values[option]) fail(`${option} is required\n${USAGE}`);
  }

  const input = resolve(rest[0]);
  const out = resolve(values["--out"]);
  const label = basename(input);
  const problem = publisherProblem(values["--publisher"]);

  if (problem) fail(`--publisher ${problem}`);
  if (out === input) fail("--out must name a new file, not the unsigned zip");
  if (existsSync(out))
    fail(`${out} already exists; choose another name or delete it first`);

  const publisher = values["--publisher"].trim();
  const files = readZip(readZipFile(input), label);

  if (files.some(({ name }) => name === SIGNATURE_FILE)) {
    fail(`${label} is already signed; sign the unsigned zip from the kit`);
  }

  const manifestFile = files.find(({ name }) => name === MANIFEST_FILE);

  if (!manifestFile)
    fail(`${label} has no ${MANIFEST_FILE}, so it is not an app pack`);

  const manifest = readManifest(manifestFile.data, label);
  const key = readKeyFile(resolve(values["--key"]));
  const output = files.map((file) =>
    file === manifestFile && manifest.publisher !== publisher
      ? storedFile(
          MANIFEST_FILE,
          Buffer.from(
            `${JSON.stringify({ ...manifest, publisher }, undefined, 2)}\n`,
            "utf8"
          )
        )
      : file
  );
  const signature = signatureFor(
    new Map(output.map((file) => [file.name, file.data])),
    key
  );
  const zip = writeZip(
    [...output, storedFile(SIGNATURE_FILE, signature)].sort((a, b) =>
      byCodeUnit(a.name, b.name)
    )
  );
  const report = verifyPack(zip, basename(out));

  writeFileSync(out, zip, { flag: "wx" });
  print(`Signed:      ${out}`);
  print(
    `App:         ${report.manifest.name} ${report.manifest.version} (id ${report.manifest.id})`
  );
  print(`Publisher:   ${report.manifest.publisher}`);
  print(`Public key:  ${report.publicKey}`);
  print(`Fingerprint: ${report.fingerprint}`);
  print(`Size:        ${report.size} bytes`);
  print(`SHA-256:     ${report.sha256}`);
  print();
  print("Check it with:");
  print(
    `  node sign-pack.mjs verify "${values["--out"]}" --against "${rest[0]}"`
  );
};

const verifyCommand = (argv) => {
  const { rest, values } = parseArguments(argv, 1, ["--against"]);
  const path = resolve(rest[0]);
  const label = basename(path);
  let report;

  try {
    report = verifyPack(readZipFile(path), label);
  } catch (error) {
    print(`Pack:        ${path}`);
    print(`Verdict:     NOT VALID: ${error.message}`);
    process.exitCode = 1;

    return;
  }

  print(`Pack:        ${path}`);
  print(
    `App:         ${report.manifest.name} ${report.manifest.version} (id ${report.manifest.id})`
  );
  print(`Publisher:   ${report.manifest.publisher}`);
  print(`Public key:  ${report.publicKey}`);
  print(`Fingerprint: ${report.fingerprint}`);
  print(`Files:       ${report.files.size}, all match the signature`);
  print(`Size:        ${report.size} bytes`);
  print(`SHA-256:     ${report.sha256}`);

  if (values["--against"]) {
    const unsignedPath = resolve(values["--against"]);
    const problems = differencesFrom(
      report,
      readZipFile(unsignedPath),
      basename(unsignedPath)
    );

    if (problems.length > 0) {
      problems.forEach((problem) => print(`Differs:     ${problem}`));
      print(
        `Verdict:     the signature is valid, but the pack is not the one in ${basename(unsignedPath)}`
      );
      process.exitCode = 1;

      return;
    }
    print(
      `Compared:    the same files as ${basename(unsignedPath)}; only the publisher name may differ`
    );
  }

  print("Verdict:     valid");
};

const COMMANDS = {
  "generate-key": generateKey,
  sign: signPack,
  verify: verifyCommand,
};

const main = (argv) => {
  const [major] = process.versions.node.split(".").map(Number);

  if (major < 20)
    fail(`this needs Node.js 20 or later (this is ${process.version})`);

  const [command, ...rest] = argv;

  if (!command || command === "help" || command === "--help") {
    print(USAGE);

    return;
  }
  if (!Object.hasOwn(COMMANDS, command)) fail(`unknown command\n${USAGE}`);

  COMMANDS[command](rest);
};

try {
  main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`sign-pack: ${error.message}\n`);
  process.exitCode = 1;
}
