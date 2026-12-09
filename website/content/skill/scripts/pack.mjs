#!/usr/bin/env node
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { chmodSync, lstatSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { deflateRawSync, inflateRawSync } from "node:zlib";

const USAGE = `Autonomi OS pack tool

  node pack.mjs keygen <key-file>
      Makes an Ed25519 signing key and writes it to <key-file>, which only you
      can read. It never replaces a file. Keep the key outside your app's
      folder, and back it up: it is your identity as the app's publisher.

  node pack.mjs build <folder> --key <key-file> [--out <file.zip>]
      Checks the app in <folder> (its manifest.json and its files) as the OS
      does, signs every file with the key, and writes the pack, by default
      <id>-<version>.zip in the current folder. Files and folders whose names
      start with a dot are left out.

  node pack.mjs verify <file.zip>
      Checks a pack as Autonomi OS does when it installs one: the zip, the
      signature, every file's hash and the manifest.

Docs: https://safemedia.com/developers/apps/packaging/`;

const MANIFEST = "manifest.json";
const SIGNATURE = "signature.json";
const MAX_ENTRIES = 20000;
const MAX_PACK_BYTES = 2 * 1024 ** 3;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_SIGNATURE_BYTES = 8 * 1024 * 1024;
const ICON_BYTES = 512 * 1024;
const ICON_TYPES = { avif: "image/avif", gif: "image/gif", jpeg: "image/jpeg", jpg: "image/jpeg", png: "image/png", svg: "image/svg+xml", webp: "image/webp" };
const SKIPPED_NAMES = new Set(["Thumbs.db", "desktop.ini"]);
const SHIPPED_IDS = new Set(["automusic", "autotube", "classicube", "cube-racer", "dbviewer", "dx-ball", "kiwi-irc", "monaco", "paint", "penguin-glide", "pinball", "ruffle", "sandspiel", "snake", "supertux", "tic80", "tinymce", "vim"]);

const PERMISSION_KEYS = [
  "internet.hosts", "internet.any", "files", "files.folder", "files.types", "storage", "fullscreen", "pointerLock",
  "gamepad", "audio", "clipboard.write", "downloads", "links", "dialogs", "wallpaper", "openApps", "background",
  "threads", "autonomi.read", "autonomi.upload", "wallet.read", "wallet.address", "wallet.sign", "wallet.transact",
];
const NOT_IN_USE = new Set(["wallpaper", "openApps", "background", "wallet.read", "wallet.address", "wallet.sign", "wallet.transact"]);
const APP_ID = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const VERSION = /^[0-9a-z][0-9a-z.+-]{0,31}$/i;
const EXTENSION = /^\.[a-z0-9]{1,10}$/;
const CATALOG_ID = /^[\da-z-]{1,64}$/;
const CATALOG_KIND = /^[a-z][\da-z-]{1,39}$/;
const PATH_SEGMENT = /^[^\0/\\:*?"<>|]+$/;
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const RESERVED = new Set(["autonomi", "autonomi os", "os", "settings", "wallet", "system", "app store"].map((name) => reservedKey(name)));

class Failure extends Error {}

const fail = (message) => {
  throw new Failure(message);
};

function reservedKey(name) {
  return name.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

const show = (path) => JSON.stringify(path.slice(0, 80));

const size = (bytes) =>
  bytes < 1024 ? `${bytes} bytes` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

const isPackPath = (path) =>
  typeof path === "string" &&
  path.length > 0 &&
  path.length <= 256 &&
  !path.startsWith("/") &&
  path.split("/").every((segment) => segment !== ".." && PATH_SEGMENT.test(segment));

const isEntryPath = (path) =>
  isPackPath(path) &&
  path !== "__proto__" &&
  ![...path].some((character) => character.codePointAt(0) < 0x20 || character.codePointAt(0) === 0x7f) &&
  path.split("/").every((segment) => segment !== ".");

const canonicalJson = (value) => {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }

  return fail("canonical JSON holds only null, booleans, finite numbers, strings, arrays and plain objects");
};

const fromBase64Url = (text, length) => {
  if (typeof text !== "string" || !/^[\w-]*$/.test(text)) return undefined;

  const bytes = Buffer.from(text, "base64url");

  return bytes.length === length && bytes.toString("base64url") === text ? bytes : undefined;
};

const fingerprint = (publicKey) => {
  const hex = sha256(fromBase64Url(publicKey, 32)).slice(0, 16);

  return [0, 4, 8, 12].map((start) => hex.slice(start, start + 4)).join(" ");
};

const normalizeHost = (host) => {
  if (typeof host !== "string" || host.length === 0 || host.length > 253 || host.includes("*") || /[\s/\\@#?'";]/.test(host)) {
    return undefined;
  }

  try {
    const parsed = new URL(`https://${host}/`);

    return parsed.host === host.toLowerCase() && parsed.username === "" && parsed.password === "" && parsed.pathname === "/"
      ? parsed.host
      : undefined;
  } catch {
    return undefined;
  }
};

const isGrantableFolder = (path) =>
  typeof path === "string" &&
  path.startsWith("/Users/Public/") &&
  path.length <= 1024 &&
  path
    .slice("/Users/Public/".length)
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== ".." && !segment.startsWith(".") && PATH_SEGMENT.test(segment));

const checkPermission = (value, index, errors) => {
  const at = `permissions[${index}]`;

  if (!isRecord(value)) {
    errors.push(`${at}: not an object`);
    return undefined;
  }

  const { chains, hosts, key, quota, reason, required, suggested, types } = value;

  if (!PERMISSION_KEYS.includes(key)) {
    errors.push(`${at}: unknown permission "${String(key)}"`);
    return undefined;
  }
  if (required !== undefined && typeof required !== "boolean") errors.push(`${at}: required must be true or false`);
  if (reason !== undefined && (typeof reason !== "string" || reason.length > 140)) {
    errors.push(`${at}: reason must be text of at most 140 characters`);
  }
  if (key === "internet.hosts") {
    if (!Array.isArray(hosts) || hosts.length === 0 || hosts.length > 32 || !hosts.every((host) => typeof host === "string")) {
      errors.push(`${at}: internet.hosts needs 1 to 32 hosts`);
    } else {
      const bad = hosts.filter((host) => !normalizeHost(host));

      if (bad.length > 0) errors.push(`${at}: invalid host(s) ${bad.join(", ")}`);
    }
  } else if (hosts !== undefined) {
    errors.push(`${at}: hosts is only allowed on internet.hosts`);
  }
  if (key === "files.types") {
    if (!Array.isArray(types) || types.length === 0 || types.length > 64 || !types.every((type) => typeof type === "string" && EXTENSION.test(type))) {
      errors.push(`${at}: files.types needs 1 to 64 extensions like ".txt"`);
    }
  } else if (types !== undefined) {
    errors.push(`${at}: types is only allowed on files.types`);
  }
  if (key === "storage" && quota !== undefined) {
    if (!Number.isInteger(quota) || quota <= 0 || quota > 1024 ** 3) {
      errors.push(`${at}: quota must be a whole number of bytes, at most ${1024 ** 3} (1 GB)`);
    }
  } else if (quota !== undefined) {
    errors.push(`${at}: quota is only allowed on storage`);
  }
  if (key === "files.folder" && suggested !== undefined) {
    if (!isGrantableFolder(suggested)) {
      errors.push(`${at}: suggested must be a folder inside /Users/Public, such as "/Users/Public/Videos"`);
    }
  } else if (suggested !== undefined) {
    errors.push(`${at}: suggested is only allowed on files.folder`);
  }
  if (key === "wallet.sign" || key === "wallet.transact") {
    if (!Array.isArray(chains) || chains.length === 0 || chains.length > 32 || !chains.every((chain) => Number.isInteger(chain) && chain > 0)) {
      errors.push(`${at}: ${key} needs the chain ids it uses`);
    }
  } else if (chains !== undefined) {
    errors.push(`${at}: chains is only allowed on wallet.sign and wallet.transact`);
  }

  return key;
};

const checkCatalogs = (catalogs, errors) => {
  if (!Array.isArray(catalogs)) {
    errors.push("catalogs must be an array");
    return [];
  }
  if (catalogs.length > 32) {
    errors.push("catalogs may list at most 32 catalogs");
    return [];
  }

  const ids = new Set();

  catalogs.forEach((catalog, index) => {
    const at = `catalogs[${index}]`;

    if (!isRecord(catalog)) {
      errors.push(`${at}: not an object`);
      return;
    }

    const { id, kind, path, title } = catalog;

    if (typeof id !== "string" || !CATALOG_ID.test(id)) errors.push(`${at}: id must be 1 to 64 characters of a-z, 0-9 or dash`);
    else if (ids.has(id)) errors.push(`${at}: the id "${id}" is listed twice`);
    else ids.add(id);
    if (typeof title !== "string" || title.trim().length === 0 || title.length > 80 || HIDDEN.test(title)) {
      errors.push(`${at}: title must be one line of at most 80 characters`);
    }
    if (typeof kind !== "string" || !CATALOG_KIND.test(kind)) errors.push(`${at}: kind must be a catalog kind, such as "music" or "videos"`);
    if (typeof path !== "string" || !isPackPath(path) || !/\.json$/i.test(path)) {
      errors.push(`${at}: path must be a pack-relative path to a .json file`);
    }
  });

  return catalogs.filter(isRecord).map(({ path }) => path).filter((path) => typeof path === "string");
};

const checkManifest = (manifest) => {
  const errors = [];

  if (!isRecord(manifest)) return { errors: ["manifest is not an object"], named: [] };

  const { adapter, bootstrap, catalogs, entry, icon, id, name, permissions, publisher, sdk, version, wasm, window: frame } = manifest;

  if (sdk !== 1) errors.push("sdk must be 1");
  if (typeof id !== "string" || !APP_ID.test(id) || id.includes("__")) {
    errors.push("id must be 2 to 63 characters of a-z, 0-9, dot or dash, starting with a letter or digit");
  }
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 48 || /[\n\r\t]/.test(name)) {
    errors.push("name must be one line of at most 48 characters");
  } else if (HIDDEN.test(name)) {
    errors.push("name must not contain invisible or control characters");
  } else if (RESERVED.has(reservedKey(name))) {
    errors.push(`name "${name}" is reserved`);
  }
  if (typeof version !== "string" || !VERSION.test(version)) {
    errors.push("version must be 1 to 32 characters of letters, digits, dot, plus or dash");
  }
  if (typeof publisher !== "string" || publisher.trim().length === 0 || publisher.length > 48) {
    errors.push("publisher must be one line of text");
  } else if (HIDDEN.test(publisher)) {
    errors.push("publisher must not contain invisible or control characters");
  }
  if (typeof entry !== "string" || !isPackPath(entry) || !/\.html?$/i.test(entry)) {
    errors.push("entry must be a pack-relative path to an .html file");
  }
  if (icon !== undefined && (typeof icon !== "string" || !isPackPath(icon))) errors.push("icon must be a pack-relative path");
  if (adapter !== undefined && (typeof adapter !== "string" || !isPackPath(adapter) || !/\.js$/i.test(adapter))) {
    errors.push("adapter must be a pack-relative path to a .js file");
  }
  if (manifest.eval !== undefined && typeof manifest.eval !== "boolean") errors.push("eval must be true or false");
  if (wasm !== undefined && typeof wasm !== "boolean") errors.push("wasm must be true or false");
  if (bootstrap !== undefined) {
    if (!isRecord(bootstrap)) errors.push("bootstrap must be an object");
    else {
      if (bootstrap.emscripten !== undefined && typeof bootstrap.emscripten !== "boolean") errors.push("bootstrap.emscripten must be true or false");
      if (bootstrap.idbfs !== undefined && bootstrap.idbfs !== "memfs") errors.push('bootstrap.idbfs may only be "memfs"');
    }
  }
  if (frame !== undefined) {
    if (!isRecord(frame)) errors.push("window must be an object");
    else {
      const { defaultSize, lockAspectRatio, singleton } = frame;

      if (defaultSize !== undefined) {
        const { height, width } = isRecord(defaultSize) ? defaultSize : {};

        if (!Number.isInteger(height) || !Number.isInteger(width) || height < 100 || width < 100 || height > 4096 || width > 4096) {
          errors.push("window.defaultSize needs whole-number width and height between 100 and 4096");
        }
      }
      if (lockAspectRatio !== undefined && typeof lockAspectRatio !== "boolean") errors.push("window.lockAspectRatio must be true or false");
      if (singleton !== undefined && typeof singleton !== "boolean") errors.push("window.singleton must be true or false");
    }
  }

  const catalogPaths = catalogs === undefined ? [] : checkCatalogs(catalogs, errors);
  const keys = [];

  if (!Array.isArray(permissions)) errors.push("permissions must be an array (use [] for none)");
  else if (permissions.length > 64) errors.push("too many permissions");
  else {
    permissions.forEach((permission, index) => {
      const key = checkPermission(permission, index, errors);

      if (key && keys.includes(key)) errors.push(`permissions[${index}]: "${key}" is listed twice`);
      else if (key) keys.push(key);
    });
  }

  const named = [entry, icon, adapter, ...catalogPaths].filter((path) => typeof path === "string" && isPackPath(path));

  return { errors, keys, named };
};

const readManifest = (files) => {
  const bytes = files.get(MANIFEST);

  if (!bytes) fail("manifest.json is missing: it must be at the top of the pack, not in a folder");
  if (bytes.length > MAX_MANIFEST_BYTES) fail("manifest.json is too large");

  let manifest;

  try {
    manifest = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    fail(`manifest.json is not valid JSON (${error.message})`);
  }

  const { errors, keys, named } = checkManifest(manifest);

  if (errors.length > 0) fail(`manifest.json: ${errors.join("; ")}`);

  const missing = [...new Set(named)].filter((path) => !files.has(path));

  if (missing.length > 0) fail(`manifest.json names files that are not in the pack: ${missing.map(show).join(", ")}`);

  return { keys, manifest };
};

const warnings = (manifest, files, keys) => {
  const notes = [];

  if (SHIPPED_IDS.has(manifest.id)) {
    notes.push(`The OS ships an app with the id "${manifest.id}" and refuses a pack of that id signed by anyone else: choose another id.`);
  }
  if (manifest.icon) {
    const type = ICON_TYPES[manifest.icon.split(".").pop().toLowerCase()];

    if (!type) notes.push(`The icon ${show(manifest.icon)} is not an AVIF, GIF, JPEG, PNG, SVG or WebP file, so the OS shows a generic icon.`);
    else if (files.get(manifest.icon).length > ICON_BYTES) notes.push(`The icon ${show(manifest.icon)} is larger than 512 KB, so the OS shows a generic icon.`);
  } else {
    notes.push("The manifest names no icon, so the OS shows a generic one.");
  }

  const unused = keys.filter((key) => NOT_IN_USE.has(key));

  if (unused.length > 0) notes.push(`The OS accepts but does not use yet: ${unused.join(", ")}. The install screen lists them all the same.`);

  return notes;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;

  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;

  return crc >>> 0;
});

const crc32 = (bytes) => {
  let crc = 0xffffffff;

  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);

  return (crc ^ 0xffffffff) >>> 0;
};

const DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
const UTF8 = 0x0800;

const writeZip = (entries) => {
  const parts = [];
  const directory = [];
  let offset = 0;

  for (const [name, data] of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const deflated = deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const crc = crc32(data);
    const local = Buffer.alloc(30);

    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8, 6);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);

    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(UTF8, 8);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);

    parts.push(local, nameBytes, body);
    directory.push(central, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }

  const centralBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);

  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...parts, centralBytes, end]);
};

const readZip = (bytes) => {
  let end = -1;

  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at -= 1) {
    if (bytes.readUInt32LE(at) === 0x06054b50 && at + 22 + bytes.readUInt16LE(at + 20) === bytes.length) {
      end = at;
      break;
    }
  }
  if (end < 0) fail("not a zip archive");
  if (end >= 20 && bytes.readUInt32LE(end - 20) === 0x07064b50) fail("the zip uses zip64, which this tool does not read");

  const count = bytes.readUInt16LE(end + 10);
  const files = new Map();
  let at = bytes.readUInt32LE(end + 16);
  let total = 0;

  if (count > MAX_ENTRIES) fail(`pack has more than ${MAX_ENTRIES} entries`);

  for (let index = 0; index < count; index += 1) {
    if (at + 46 > bytes.length || bytes.readUInt32LE(at) !== 0x02014b50) fail("central directory is damaged");

    const flags = bytes.readUInt16LE(at + 8);
    const method = bytes.readUInt16LE(at + 10);
    const crc = bytes.readUInt32LE(at + 16);
    const packed = bytes.readUInt32LE(at + 20);
    const unpacked = bytes.readUInt32LE(at + 24);
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    const external = bytes.readUInt32LE(at + 38);
    const localAt = bytes.readUInt32LE(at + 42);
    const rawName = bytes.subarray(at + 46, at + 46 + nameLength);
    const name = rawName.toString(flags & UTF8 ? "utf8" : "latin1");
    const unixType = (external >>> 16) & 0xf000;

    at += 46 + nameLength + extraLength + commentLength;

    if (flags & 0x41) fail(`${show(name)} is encrypted`);
    if (unixType === 0xa000) fail(`${show(name)} is a symbolic link`);
    if (name.endsWith("/")) {
      if (unpacked !== 0 || !isEntryPath(name.slice(0, -1))) fail(`${show(name)} is not a valid directory entry`);
      continue;
    }
    if (!isEntryPath(name)) fail(`${show(name)} is not a pack path`);
    if (files.has(name)) fail(`${show(name)} appears twice`);
    if (method !== 0 && method !== 8) fail(`${show(name)} uses an unsupported compression`);
    if (packed === 0xffffffff || unpacked === 0xffffffff) fail(`${show(name)} is too large`);
    total += unpacked;
    if (total > MAX_PACK_BYTES) fail("pack is larger than 2 GiB uncompressed");
    if (bytes.readUInt32LE(localAt) !== 0x04034b50) fail("archive is truncated");

    const dataAt = localAt + 30 + bytes.readUInt16LE(localAt + 26) + bytes.readUInt16LE(localAt + 28);
    const body = bytes.subarray(dataAt, dataAt + packed);
    let data;

    try {
      data = method === 0 ? Buffer.from(body) : inflateRawSync(body);
    } catch {
      fail(`${show(name)} could not be extracted`);
    }
    if (data.length !== unpacked || crc32(data) !== crc) fail(`${show(name)} could not be extracted`);
    files.set(name, data);
  }

  return files;
};

const readKey = (path) => {
  let key;

  try {
    key = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    fail(`the key file ${path} cannot be read as JSON`);
  }
  if (!isRecord(key) || key.algorithm !== "ed25519" || typeof key.publicKey !== "string" || typeof key.privateKeyPkcs8 !== "string") {
    fail(`${path} is not an ed25519 signing key file`);
  }

  let privateKey;

  try {
    privateKey = createPrivateKey({ format: "der", key: Buffer.from(key.privateKeyPkcs8, "base64"), type: "pkcs8" });
  } catch {
    fail(`the private key in ${path} cannot be read`);
  }
  if (privateKey.asymmetricKeyType !== "ed25519") fail(`the private key in ${path} is not an ed25519 key`);
  if (createPublicKey(privateKey).export({ format: "jwk" }).x !== key.publicKey) {
    fail(`the public key in ${path} does not belong to its private key`);
  }

  return { privateKey, publicKey: key.publicKey };
};

const keygen = (path) => {
  if (!path) fail("keygen needs the file to write the key to");

  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const key = {
    algorithm: "ed25519",
    publicKey: publicKey.export({ format: "jwk" }).x,
    privateKeyPkcs8: privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
  };

  try {
    writeFileSync(path, `${JSON.stringify(key, undefined, 2)}\n`, { flag: "wx", mode: 0o600 });
  } catch (error) {
    fail(error.code === "EEXIST" ? `${path} exists already: this tool never replaces a key` : `${path} cannot be written (${error.code ?? error.message})`);
  }
  chmodSync(path, 0o600);
  console.log(`Wrote a new signing key to ${path} (only you can read it).`);
  console.log(`Public key:  ${key.publicKey}`);
  console.log(`Fingerprint: ${fingerprint(key.publicKey)}`);
  console.log("Back the file up now, and keep it outside your app's folder: an update of your app must be signed with this key.");
};

const isInside = (folder, path) => {
  const rest = relative(folder, path);

  return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
};

const collect = (folder) => {
  const files = new Map();
  const skipped = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = join(dir, entry.name);

      if (entry.name.startsWith(".") || SKIPPED_NAMES.has(entry.name)) {
        skipped.push(entry.isDirectory() ? `${path}/` : path);
        continue;
      }
      if (lstatSync(full).isSymbolicLink()) fail(`${show(path)} is a symbolic link: put the file itself in the folder`);
      if (entry.isDirectory()) walk(full, path);
      else if (entry.isFile()) {
        if (!isEntryPath(path)) fail(`${show(path)} is not a pack path: at most 256 characters, none of \\ : * ? " < > | or control characters`);
        files.set(path, readFileSync(full));
        if (files.size > MAX_ENTRIES - 1) fail(`the folder holds more than ${MAX_ENTRIES - 1} files`);
      }
    }
  };

  walk(folder, "");

  return { files, skipped };
};

const build = (folderArgument, keyPath, outArgument) => {
  if (!folderArgument) fail("build needs the app's folder");
  if (!keyPath) fail("build needs --key <key-file> (make one with: node pack.mjs keygen <key-file>)");

  let folder;

  try {
    folder = realpathSync(folderArgument);
  } catch {
    fail(`${folderArgument} is not a folder`);
  }
  if (!lstatSync(folder).isDirectory()) fail(`${folderArgument} is not a folder`);

  let keyFile;

  try {
    keyFile = realpathSync(keyPath);
  } catch {
    fail(`the key file ${keyPath} does not exist`);
  }
  if (isInside(folder, keyFile)) fail("the key file is inside the app's folder, so it would be in the pack: keep it somewhere else");

  const { privateKey, publicKey } = readKey(keyFile);
  const { files, skipped } = collect(folder);

  if (files.has(SIGNATURE)) fail("signature.json is made by this tool: remove it from the folder");
  for (const [path, bytes] of files) {
    if (/\.json$/i.test(path) && bytes.includes("privateKeyPkcs8")) fail(`${show(path)} looks like a signing key: keep keys outside the app's folder`);
  }

  const total = [...files.values()].reduce((sum, bytes) => sum + bytes.length, 0);

  if (total > MAX_PACK_BYTES) fail("the app is larger than 2 GiB");

  const { keys, manifest } = readManifest(files);
  const signed = {
    files: Object.fromEntries([...files].map(([path, bytes]) => [path, sha256(bytes)])),
    manifest: sha256(files.get(MANIFEST)),
  };
  const signature = sign(null, Buffer.from(canonicalJson(signed), "utf8"), privateKey).toString("base64url");
  const signatureFile = Buffer.from(`${JSON.stringify({ algorithm: "ed25519", publicKey, signature, signed }, undefined, 2)}\n`, "utf8");
  const entries = [...files, [SIGNATURE, signatureFile]].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const zip = writeZip(entries);
  const out = resolve(outArgument ?? `${manifest.id}-${manifest.version}.zip`);

  if (isInside(folder, out)) fail("the zip would be written inside the app's folder: choose another place with --out");
  writeFileSync(out, zip);

  console.log(`Built ${relative(process.cwd(), out) || basename(out)}`);
  console.log(`  App:         ${manifest.name} ${manifest.version} (${manifest.id})`);
  console.log(`  Publisher:   ${manifest.publisher.trim()} · key ${fingerprint(publicKey)}`);
  console.log(`  Files:       ${files.size} and signature.json, ${size(total)} unpacked, ${size(zip.length)} as a zip`);
  console.log(`  Permissions: ${keys.length > 0 ? keys.join(", ") : "none"}`);
  console.log(`  SHA-256:     ${sha256(zip)}`);
  if (skipped.length > 0) console.log(`  Left out:    ${skipped.join(", ")}`);
  for (const note of warnings(manifest, files, keys)) console.log(`  Note: ${note}`);
};

const checkSignature = (files) => {
  const bytes = files.get(SIGNATURE);

  if (!bytes) fail("the pack is not signed");
  if (bytes.length > MAX_SIGNATURE_BYTES) fail("signature.json is too large");

  let value;

  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    fail("signature.json is not valid JSON");
  }

  const fields = ["algorithm", "publicKey", "signature", "signed"];

  if (!isRecord(value) || Object.keys(value).length !== fields.length || !fields.every((field) => Object.hasOwn(value, field))) {
    fail(`signature.json must hold exactly ${fields.join(", ")}`);
  }

  const { algorithm, publicKey, signature, signed } = value;

  if (algorithm !== "ed25519") fail('signature.json: the algorithm must be "ed25519"');

  const keyBytes = fromBase64Url(publicKey, 32);
  const signatureBytes = fromBase64Url(signature, 64);

  if (!keyBytes) fail("signature.json: publicKey must be 32 bytes in base64url");
  if (!signatureBytes) fail("signature.json: signature must be 64 bytes in base64url");
  if (!isRecord(signed) || Object.keys(signed).length !== 2 || !Object.hasOwn(signed, "files") || !Object.hasOwn(signed, "manifest") || !isRecord(signed.files)) {
    fail("signature.json: signed must hold exactly files and manifest");
  }
  if (typeof signed.manifest !== "string" || !/^[\da-f]{64}$/.test(signed.manifest)) {
    fail("signature.json: signed.manifest must be a SHA-256 in lower-case hex");
  }

  const listed = Object.entries(signed.files);

  if (listed.length > MAX_ENTRIES) fail(`signature.json lists more than ${MAX_ENTRIES} files`);
  for (const [path, hash] of listed) {
    if (path === SIGNATURE || !isEntryPath(path)) fail(`signature.json lists ${show(path)}, which is not a pack file`);
    if (typeof hash !== "string" || !/^[\da-f]{64}$/.test(hash)) fail(`signature.json: the hash of ${show(path)} is not a SHA-256 in lower-case hex`);
  }

  const key = createPublicKey({ format: "jwk", key: { crv: "Ed25519", kty: "OKP", x: publicKey } });

  if (!verify(null, Buffer.from(canonicalJson(signed), "utf8"), key, signatureBytes)) fail("the pack's signature does not verify");
  for (const path of files.keys()) {
    if (path !== SIGNATURE && !Object.hasOwn(signed.files, path)) fail(`${show(path)} is not covered by the pack's signature`);
  }
  for (const path of Object.keys(signed.files)) if (!files.has(path)) fail(`${show(path)} is signed but missing from the pack`);
  for (const [path, data] of files) {
    if (path !== SIGNATURE && sha256(data) !== signed.files[path]) fail(`${show(path)} was changed after the pack was signed`);
  }
  if (!files.has(MANIFEST) || sha256(files.get(MANIFEST)) !== signed.manifest) fail("manifest.json does not match the pack's signature");

  return publicKey;
};

const verifyPack = (path) => {
  if (!path) fail("verify needs the zip to check");

  let bytes;

  try {
    bytes = readFileSync(path);
  } catch {
    fail(`${path} cannot be read`);
  }

  const files = readZip(bytes);
  const publicKey = checkSignature(files);
  const { keys, manifest } = readManifest(files);

  console.log(`${path} is a valid pack.`);
  console.log(`  App:         ${manifest.name} ${manifest.version} (${manifest.id})`);
  console.log(`  Publisher:   ${manifest.publisher.trim()} · key ${fingerprint(publicKey)}`);
  console.log(`  Public key:  ${publicKey}`);
  console.log(`  Files:       ${files.size - 1} and signature.json`);
  console.log(`  Permissions: ${keys.length > 0 ? keys.join(", ") : "none"}`);
  console.log(`  SHA-256:     ${sha256(bytes)}`);
  for (const note of warnings(manifest, files, keys)) console.log(`  Note: ${note}`);
};

const option = (args, name) => {
  const at = args.indexOf(name);

  if (at === -1) return undefined;

  const value = args[at + 1];

  if (!value || value.startsWith("--")) fail(`${name} needs a value`);
  args.splice(at, 2);

  return value;
};

const main = (argv) => {
  const args = [...argv];
  const command = args.shift();

  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(USAGE);
    return;
  }
  if (command === "keygen") return keygen(args[0]);
  if (command === "build") {
    const key = option(args, "--key");
    const out = option(args, "--out");

    return build(args[0], key, out);
  }
  if (command === "verify") return verifyPack(args[0]);

  fail(`unknown command "${command}"\n\n${USAGE}`);
};

try {
  main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  console.error(`pack.mjs: ${error.message}`);
  process.exitCode = 1;
}

