/* eslint-disable no-bitwise */
import { strFromU8, unzipSync } from "fflate";
import { isPackPath, MANIFEST_FILE_NAME } from "utils/apps/manifest";


export const PACK_ERROR_NAME = "PackError";
export const MAX_PACK_ENTRIES = 20_000;
export const MAX_PACK_BYTES = 2 * 1024 ** 3;
const MAX_MANIFEST_BYTES = 256 * 1024;

export type UnzippedPack = {
  files: Map<string, Uint8Array>;
  manifestText?: string;
};

const EOCD_SIGNATURE = 0x06054b50;
const EOCD_LENGTH = 22;
const MAX_COMMENT_LENGTH = 0xffff;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_LOCATOR_LENGTH = 20;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const ZIP64_FIELD = 0xffffffff;
const CENTRAL_SIGNATURE = 0x02014b50;
const CENTRAL_HEADER_LENGTH = 46;
const FLAG_ENCRYPTED = 0x1;
const FLAG_STRONG_ENCRYPTION = 0x40;
const FLAG_UTF8 = 0x800;
const COMPRESSION_STORED = 0;
const COMPRESSION_DEFLATE = 8;
const DOS_DIRECTORY = 0x10;
const UNIX_TYPE_MASK = 0xf000;
const UNIX_DIRECTORY = 0x4000;
const UNIX_SYMLINK = 0xa000;

export const packError = (message: string): Error =>
  Object.assign(new Error(message), { name: PACK_ERROR_NAME });

const show = (name: string): string => JSON.stringify(name.slice(0, 80));

const hasControlCharacter = (text: string): boolean => {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;

    if (code < 0x20 || code === 0x7f) return true;
  }

  return false;
};

export const isPackEntryPath = (name: string): boolean =>
  isPackPath(name) &&
  name !== "__proto__" &&
  !hasControlCharacter(name) &&
  name.split("/").every((segment) => segment !== ".");

const readUint = (bytes: Uint8Array, offset: number, size: 2 | 4): number => {
  if (offset < 0 || offset + size > bytes.length) {
    throw packError("archive is truncated");
  }

  let value = 0;

  for (let index = size - 1; index >= 0; index--) {
    value = value * 256 + bytes[offset + index];
  }

  return value;
};

const readUint64 = (bytes: Uint8Array, offset: number): number => {
  const low = readUint(bytes, offset, 4);

  if (readUint(bytes, offset + 4, 4) !== 0) {
    throw packError("archive is too large");
  }

  return low;
};

const findEndOfCentralDirectory = (bytes: Uint8Array): number => {
  const last = bytes.length - EOCD_LENGTH;
  const first = Math.max(0, last - MAX_COMMENT_LENGTH);

  for (let offset = last; offset >= first; offset--) {
    if (
      readUint(bytes, offset, 4) === EOCD_SIGNATURE &&
      offset + EOCD_LENGTH + readUint(bytes, offset + 20, 2) === bytes.length
    ) {
      return offset;
    }
  }

  throw packError("not a zip archive");
};

type ZipEntry = { crc: number; name: string; size: number };

const readCentralDirectory = (bytes: Uint8Array): ZipEntry[] => {
  const eocd = findEndOfCentralDirectory(bytes);
  let count = readUint(bytes, eocd + 8, 2);
  let offset = readUint(bytes, eocd + 16, 4);

  if (
    eocd >= ZIP64_LOCATOR_LENGTH &&
    readUint(bytes, eocd - ZIP64_LOCATOR_LENGTH, 4) === ZIP64_LOCATOR_SIGNATURE
  ) {
    const zip64 = readUint64(bytes, eocd - 12);

    if (readUint(bytes, zip64, 4) === ZIP64_EOCD_SIGNATURE) {
      count = readUint64(bytes, zip64 + 32);
      offset = readUint64(bytes, zip64 + 48);
    }
  }

  if (count > MAX_PACK_ENTRIES) {
    throw packError(`pack has more than ${MAX_PACK_ENTRIES} entries`);
  }

  const entries: ZipEntry[] = [];
  const seen = new Set<string>();
  let total = 0;

  for (let index = 0; index < count; index++) {
    if (readUint(bytes, offset, 4) !== CENTRAL_SIGNATURE) {
      throw packError("central directory is damaged");
    }

    const flags = readUint(bytes, offset + 8, 2);
    const compression = readUint(bytes, offset + 10, 2);
    const crc = readUint(bytes, offset + 16, 4);
    const compressedSize = readUint(bytes, offset + 20, 4);
    const size = readUint(bytes, offset + 24, 4);
    const nameLength = readUint(bytes, offset + 28, 2);
    const extraLength = readUint(bytes, offset + 30, 2);
    const commentLength = readUint(bytes, offset + 32, 2);
    const attributes = readUint(bytes, offset + 38, 4);
    const nameStart = offset + CENTRAL_HEADER_LENGTH;
    const nameEnd = nameStart + nameLength;
    const next = nameEnd + extraLength + commentLength;

    if (next > bytes.length) throw packError("archive is truncated");

    const name = strFromU8(
      bytes.subarray(nameStart, nameEnd),
      !(flags & FLAG_UTF8)
    );
    const unixType = (attributes >>> 16) & UNIX_TYPE_MASK;

    if (flags & (FLAG_ENCRYPTED | FLAG_STRONG_ENCRYPTION)) {
      throw packError(`${show(name)} is encrypted`);
    }
    if (unixType === UNIX_SYMLINK) {
      throw packError(`${show(name)} is a symbolic link`);
    }

    if (
      name.endsWith("/") ||
      unixType === UNIX_DIRECTORY ||
      (attributes & DOS_DIRECTORY) !== 0
    ) {
      if (size !== 0 || !isPackEntryPath(name.replace(/\/$/, ""))) {
        throw packError(`${show(name)} is not a valid directory entry`);
      }
    } else {
      if (!isPackEntryPath(name)) {
        throw packError(`${show(name)} is not a pack path`);
      }
      if (seen.has(name)) throw packError(`${show(name)} appears twice`);
      if (
        compression !== COMPRESSION_STORED &&
        compression !== COMPRESSION_DEFLATE
      ) {
        throw packError(`${show(name)} uses an unsupported compression`);
      }
      if (size === ZIP64_FIELD || compressedSize === ZIP64_FIELD) {
        throw packError(`${show(name)} is too large`);
      }

      total += size;

      if (total > MAX_PACK_BYTES) {
        throw packError("pack is larger than 2 GiB uncompressed");
      }

      seen.add(name);
      entries.push({ crc, name, size });
    }

    offset = next;
  }

  return entries;
};

const CRC_TABLE = new Uint32Array(256).map((_, index) => {
  let crc = index;

  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }

  return crc >>> 0;
});

export const crc32 = (bytes: Uint8Array): number => {
  let crc = -1;

  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ -1) >>> 0;
};

export const unzipPackSync = (bytes: Uint8Array): UnzippedPack => {
  if (!(bytes instanceof Uint8Array)) throw packError("pack must be bytes");

  const entries = readCentralDirectory(bytes);
  const expected = new Map(entries.map((entry) => [entry.name, entry]));
  const unzipped = unzipSync(bytes, {
    filter: ({ name, originalSize }) =>
      expected.get(name)?.size === originalSize,
  });
  const files = new Map<string, Uint8Array>();

  entries.forEach(({ crc, name, size }) => {
    const data = Object.hasOwn(unzipped, name) ? unzipped[name] : undefined;

    if (
      !(data instanceof Uint8Array) ||
      data.length !== size ||
      crc32(data) !== crc
    ) {
      throw packError(`${show(name)} could not be extracted`);
    }

    files.set(name, data);
  });

  const manifestBytes = files.get(MANIFEST_FILE_NAME);

  if (manifestBytes && manifestBytes.length > MAX_MANIFEST_BYTES) {
    throw packError(`${MANIFEST_FILE_NAME} is too large`);
  }

  return {
    files,
    manifestText: manifestBytes
      ? strFromU8(manifestBytes).replace(/^\uFEFF/, "")
      : undefined,
  };
};

export const unzipPack = (bytes: Uint8Array): Promise<UnzippedPack> =>
  new Promise((resolve) => {
    resolve(unzipPackSync(bytes));
  });

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotateRight = (value: number, bits: number): number =>
  (value >>> bits) | (value << (32 - bits));

/* eslint-disable no-param-reassign */
const sha256Block = (
  state: Uint32Array,
  schedule: Uint32Array,
  view: DataView,
  offset: number
): void => {
  for (let index = 0; index < 16; index++) {
    schedule[index] = view.getUint32(offset + index * 4);
  }
  for (let index = 16; index < 64; index++) {
    const w15 = schedule[index - 15];
    const w2 = schedule[index - 2];
    const s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
    const s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);

    schedule[index] = schedule[index - 16] + s0 + schedule[index - 7] + s1;
  }

  let [a, b, c, d, e, f, g, h] = state;

  for (let index = 0; index < 64; index++) {
    const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
    const choice = (e & f) ^ (~e & g);
    const t1 = (h + s1 + choice + SHA256_K[index] + schedule[index]) >>> 0;
    const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
    const majority = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (s0 + majority) >>> 0;

    h = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }

  state[0] += a;
  state[1] += b;
  state[2] += c;
  state[3] += d;
  state[4] += e;
  state[5] += f;
  state[6] += g;
  state[7] += h;
};
/* eslint-enable no-param-reassign */

export const sha256Sync = (bytes: Uint8Array): Uint8Array => {
  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ]);
  const schedule = new Uint32Array(64);
  const { byteOffset, length } = bytes;
  const view = new DataView(bytes.buffer, byteOffset, length);
  const fullBlocks = Math.floor(length / 64);

  for (let block = 0; block < fullBlocks; block++) {
    sha256Block(state, schedule, view, block * 64);
  }

  const remainder = length - fullBlocks * 64;
  const tail = new Uint8Array(remainder < 56 ? 64 : 128);
  const tailView = new DataView(tail.buffer);

  tail.set(bytes.subarray(fullBlocks * 64));
  tail[remainder] = 0x80;
  tailView.setUint32(tail.length - 8, Math.floor((length * 8) / 2 ** 32));
  tailView.setUint32(tail.length - 4, (length * 8) >>> 0);

  for (let offset = 0; offset < tail.length; offset += 64) {
    sha256Block(state, schedule, tailView, offset);
  }

  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);

  state.forEach((word, index) => digestView.setUint32(index * 4, word));

  return digest;
};

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export const sha256Hex = async (bytes: Uint8Array): Promise<string> => {
  const subtle =
    typeof crypto === "object" && crypto ? crypto.subtle : undefined;

  if (!subtle) return toHex(sha256Sync(bytes));

  const digest = await subtle.digest(
    "SHA-256",
    bytes as Uint8Array<ArrayBuffer>
  );

  return toHex(new Uint8Array(digest));
};
