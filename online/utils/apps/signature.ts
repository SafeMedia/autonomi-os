/* eslint-disable no-bitwise */
import { MANIFEST_FILE_NAME } from "utils/apps/manifest";
import { isPackEntryPath, MAX_PACK_ENTRIES, sha256Sync } from "utils/apps/zip";


export const SIGNATURE_FILE_NAME = "signature.json";
export const SIGNATURE_ALGORITHM = "ed25519";
export const PACK_SIGNATURE_ERROR_NAME = "PackSignatureError";
export const PUBLISHER_MISMATCH_ERROR_NAME = "PublisherMismatchError";
export const PUBLIC_KEY_BYTES = 32;
export const SIGNATURE_BYTES = 64;
const MAX_SIGNATURE_FILE_BYTES = 8 * 1024 * 1024;
const PUBLIC_KEY_TEXT_LENGTH = 43;
const WEB_CRYPTO_ALGORITHM = "Ed25519";
const SHA256_HEX_PATTERN = /^[\da-f]{64}$/;
const BASE64URL_PATTERN = /^[\w-]*$/;
const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const REPLACEMENT_CHARACTER = 0xfffd;
const CODE_POINTS_PER_CHUNK = 4096;
const SIGNATURE_FIELDS = ["algorithm", "publicKey", "signature", "signed"];
const SIGNED_FIELDS = ["files", "manifest"];

export type SignedPack = {
  files: Record<string, string>;
  manifest: string;
};

export type PackSignature = {
  algorithm: typeof SIGNATURE_ALGORITHM;
  publicKey: string;
  signature: string;
  signed: SignedPack;
};

export type VerifiedPublisher = {
  fingerprint: string;
  publicKey: string;
};

export type VerifyOptions = {
  subtle?: SubtleCrypto;
};

export const packSignatureError = (message: string): Error =>
  Object.assign(new Error(message), { name: PACK_SIGNATURE_ERROR_NAME });

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Object.prototype.toString.call(value) === "[object Object]";

const byCodeUnit = (a: string, b: string): number => {
  if (a < b) return -1;

  return a > b ? 1 : 0;
};

export const canonicalJson = (value: unknown): string => {
  switch (typeof value) {
    case "boolean":
    case "string":
      return JSON.stringify(value);
    case "number":
      if (Number.isFinite(value)) return JSON.stringify(value);
      break;
    case "object":
      if (value === null) return "null";
      if (Array.isArray(value)) {
        return `[${Array.from(value as unknown[], canonicalJson).join(",")}]`;
      }
      if (isPlainObject(value)) {
        return `{${Object.keys(value)
          .sort(byCodeUnit)
          .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
          .join(",")}}`;
      }
      break;
    default:
      break;
  }

  throw new TypeError(
    "canonical JSON holds only null, booleans, finite numbers, strings, arrays and plain objects"
  );
};

export const base64UrlEncode = (bytes: Uint8Array): string => {
  let text = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const remaining = bytes.length - index;
    const chunk =
      (bytes[index] << 16) |
      ((remaining > 1 ? bytes[index + 1] : 0) << 8) |
      (remaining > 2 ? bytes[index + 2] : 0);
    const characters = Math.min(remaining, 3) + 1;

    for (let position = 0; position < characters; position++) {
      text += BASE64URL_ALPHABET[(chunk >> (18 - position * 6)) & 0x3f];
    }
  }

  return text;
};

export const base64UrlDecode = (text: string): Uint8Array<ArrayBuffer> => {
  if (
    typeof text !== "string" ||
    text.length % 4 === 1 ||
    !BASE64URL_PATTERN.test(text)
  ) {
    throw new TypeError("not base64url");
  }

  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let offset = 0;

  for (const character of text) {
    buffer = ((buffer << 6) | BASE64URL_ALPHABET.indexOf(character)) & 0xff_ff;
    bits += 6;

    if (bits >= 8) {
      bits -= 8;
      bytes[offset] = (buffer >> bits) & 0xff;
      offset += 1;
    }
  }

  if ((buffer & ((1 << bits) - 1)) !== 0) {
    throw new TypeError("not canonical base64url");
  }

  return bytes;
};

export const utf8Encode = (text: string): Uint8Array<ArrayBuffer> => {
  const bytes: number[] = [];

  for (const character of text) {
    let code = character.codePointAt(0) ?? REPLACEMENT_CHARACTER;

    if (code >= 0xd8_00 && code <= 0xdf_ff) code = REPLACEMENT_CHARACTER;

    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x8_00) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x1_00_00) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }

  return Uint8Array.from(bytes);
};

const utf8Sequence = (first: number): [number, number, number] | undefined => {
  if (first < 0x80) return [1, first, 0];
  if (first >= 0xc2 && first <= 0xdf) return [2, first & 0x1f, 0x80];
  if (first >= 0xe0 && first <= 0xef) return [3, first & 0x0f, 0x8_00];
  if (first >= 0xf0 && first <= 0xf4) return [4, first & 0x07, 0x1_00_00];

  return undefined;
};

export const utf8Decode = (bytes: Uint8Array): string => {
  const codes: number[] = [];
  let index = 0;

  while (index < bytes.length) {
    const sequence = utf8Sequence(bytes[index]);

    if (!sequence || index + sequence[0] > bytes.length) {
      throw new TypeError("not UTF-8");
    }

    const [length, payload, minimum] = sequence;
    let code = payload;

    for (let next = index + 1; next < index + length; next++) {
      if ((bytes[next] & 0xc0) !== 0x80) throw new TypeError("not UTF-8");

      code = (code << 6) | (bytes[next] & 0x3f);
    }

    if (
      code < minimum ||
      code > 0x10_ff_ff ||
      (code >= 0xd8_00 && code <= 0xdf_ff)
    ) {
      throw new TypeError("not UTF-8");
    }

    codes.push(code);
    index += length;
  }

  let text = "";

  for (let start = 0; start < codes.length; start += CODE_POINTS_PER_CHUNK) {
    text += String.fromCodePoint(
      ...codes.slice(start, start + CODE_POINTS_PER_CHUNK)
    );
  }

  return text;
};

export const isPublisherKey = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length !== PUBLIC_KEY_TEXT_LENGTH) {
    return false;
  }

  try {
    return base64UrlDecode(value).length === PUBLIC_KEY_BYTES;
  } catch {
    return false;
  }
};

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export const keyFingerprint = (publicKey: string | Uint8Array): string => {
  const bytes =
    typeof publicKey === "string" ? base64UrlDecode(publicKey) : publicKey;

  if (!(bytes instanceof Uint8Array) || bytes.length !== PUBLIC_KEY_BYTES) {
    throw new TypeError(`a publisher key has ${PUBLIC_KEY_BYTES} bytes`);
  }

  const hex = toHex(sha256Sync(bytes).subarray(0, 8));

  return [0, 4, 8, 12].map((start) => hex.slice(start, start + 4)).join(" ");
};

const show = (path: string): string => JSON.stringify(path.slice(0, 80));

const hasExactly = (
  record: Record<string, unknown>,
  keys: readonly string[]
): boolean =>
  Object.keys(record).length === keys.length &&
  keys.every((key) => Object.hasOwn(record, key));

const isSha256Hex = (value: unknown): value is string =>
  typeof value === "string" && SHA256_HEX_PATTERN.test(value);

type ParsedSignature = {
  publicKey: string;
  publicKeyBytes: Uint8Array<ArrayBuffer>;
  signature: Uint8Array<ArrayBuffer>;
  signed: SignedPack;
};

const decodeField = (
  value: unknown,
  length: number,
  field: string
): Uint8Array<ArrayBuffer> => {
  let bytes: Uint8Array<ArrayBuffer> | undefined;

  if (typeof value === "string") {
    try {
      bytes = base64UrlDecode(value);
    } catch {
      bytes = undefined;
    }
  }

  if (!bytes || bytes.length !== length) {
    throw packSignatureError(
      `${SIGNATURE_FILE_NAME}: ${field} must be ${length} bytes in base64url`
    );
  }

  return bytes;
};

const parseSignature = (signatureJson: unknown): ParsedSignature => {
  if (!(signatureJson instanceof Uint8Array)) {
    throw packSignatureError("the pack is not signed");
  }
  if (signatureJson.length > MAX_SIGNATURE_FILE_BYTES) {
    throw packSignatureError(`${SIGNATURE_FILE_NAME} is too large`);
  }

  let value: unknown;

  try {
    value = JSON.parse(utf8Decode(signatureJson));
  } catch {
    throw packSignatureError(`${SIGNATURE_FILE_NAME} is not valid JSON`);
  }

  if (!isPlainObject(value) || !hasExactly(value, SIGNATURE_FIELDS)) {
    throw packSignatureError(
      `${SIGNATURE_FILE_NAME} must hold exactly ${SIGNATURE_FIELDS.join(", ")}`
    );
  }

  const { algorithm, publicKey, signature, signed } = value;

  if (algorithm !== SIGNATURE_ALGORITHM) {
    throw packSignatureError(
      `${SIGNATURE_FILE_NAME}: the algorithm must be "${SIGNATURE_ALGORITHM}"`
    );
  }

  const publicKeyBytes = decodeField(publicKey, PUBLIC_KEY_BYTES, "publicKey");
  const signatureBytes = decodeField(signature, SIGNATURE_BYTES, "signature");

  if (
    !isPlainObject(signed) ||
    !hasExactly(signed, SIGNED_FIELDS) ||
    !isPlainObject(signed.files)
  ) {
    throw packSignatureError(
      `${SIGNATURE_FILE_NAME}: signed must hold exactly files and manifest`
    );
  }
  if (!isSha256Hex(signed.manifest)) {
    throw packSignatureError(
      `${SIGNATURE_FILE_NAME}: signed.manifest must be a SHA-256 in lower-case hex`
    );
  }

  const entries = Object.entries(signed.files);

  if (entries.length > MAX_PACK_ENTRIES) {
    throw packSignatureError(
      `${SIGNATURE_FILE_NAME} lists more than ${MAX_PACK_ENTRIES} files`
    );
  }

  const files: Record<string, string> = {};

  for (const [path, hash] of entries) {
    if (path === SIGNATURE_FILE_NAME || !isPackEntryPath(path)) {
      throw packSignatureError(
        `${SIGNATURE_FILE_NAME} lists ${show(path)}, which is not a pack file`
      );
    }
    if (!isSha256Hex(hash)) {
      throw packSignatureError(
        `${SIGNATURE_FILE_NAME}: the hash of ${show(path)} is not a SHA-256 in lower-case hex`
      );
    }

    files[path] = hash;
  }

  return {
    publicKey: base64UrlEncode(publicKeyBytes),
    publicKeyBytes,
    signature: signatureBytes,
    signed: { files, manifest: signed.manifest },
  };
};

const defaultSubtle = (): SubtleCrypto | undefined =>
  typeof crypto === "object" && crypto ? crypto.subtle : undefined;

const sha256HexOf = async (
  subtle: SubtleCrypto,
  bytes: Uint8Array
): Promise<string> =>
  toHex(
    new Uint8Array(
      await subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>)
    )
  );

export const verifyPackSignature = async (
  files: Map<string, Uint8Array>,
  signatureJson: Uint8Array,
  { subtle = defaultSubtle() }: VerifyOptions = {}
): Promise<VerifiedPublisher> => {
  const { publicKey, publicKeyBytes, signature, signed } =
    parseSignature(signatureJson);

  if (!subtle) {
    throw packSignatureError(
      "pack signatures cannot be checked on this page: browsers offer Web Crypto only to pages opened over HTTPS or from localhost"
    );
  }

  let key: CryptoKey;

  try {
    key = await subtle.importKey(
      "raw",
      publicKeyBytes,
      { name: WEB_CRYPTO_ALGORITHM },
      false,
      ["verify"]
    );
  } catch {
    throw packSignatureError(
      "this browser cannot check Ed25519 signatures, so the pack cannot be verified"
    );
  }

  let valid: boolean;

  try {
    valid = await subtle.verify(
      { name: WEB_CRYPTO_ALGORITHM },
      key,
      signature,
      utf8Encode(canonicalJson(signed))
    );
  } catch {
    valid = false;
  }

  if (!valid) {
    throw packSignatureError("the pack's signature does not verify");
  }

  const covered = [...files].filter(([path]) => path !== SIGNATURE_FILE_NAME);
  const extra = covered.find(([path]) => !Object.hasOwn(signed.files, path));

  if (extra) {
    throw packSignatureError(
      `${show(extra[0])} is not covered by the pack's signature`
    );
  }

  const missing = Object.keys(signed.files).find((path) => !files.has(path));

  if (missing !== undefined) {
    throw packSignatureError(
      `${show(missing)} is signed but missing from the pack`
    );
  }

  for (const [path, bytes] of covered) {
    // eslint-disable-next-line no-await-in-loop
    if ((await sha256HexOf(subtle, bytes)) !== signed.files[path]) {
      throw packSignatureError(
        `${show(path)} was changed after the pack was signed`
      );
    }
  }

  const manifest = files.get(MANIFEST_FILE_NAME);

  if (!manifest || (await sha256HexOf(subtle, manifest)) !== signed.manifest) {
    throw packSignatureError(
      `${MANIFEST_FILE_NAME} does not match the pack's signature`
    );
  }

  return { fingerprint: keyFingerprint(publicKeyBytes), publicKey };
};
