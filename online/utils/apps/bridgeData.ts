import { REFUSED_FILE_EXTENSIONS } from "utils/constants";


export const FILE_NAME_MAX_LENGTH = 200;
export const FILE_MAX_BYTES = 1024 ** 3;

const HIDDEN_CHARACTER_CLASS = String.raw`[\u0000-\u0008\v\f\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]`;
const HIDDEN_CHARACTERS = new RegExp(HIDDEN_CHARACTER_CLASS, "g");
const HAS_HIDDEN_CHARACTER = new RegExp(HIDDEN_CHARACTER_CLASS);

export const hasHiddenCharacter = (value: string): boolean =>
  HAS_HIDDEN_CHARACTER.test(value);

export const cleanText = (value: string): string =>
  value.replace(HIDDEN_CHARACTERS, "");

const RESERVED_FILE_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

export const sanitizeFileName = (value: unknown): string | undefined => {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024) {
    return undefined;
  }

  const segments = value.split(/[/\\]/);
  const base = segments[segments.length - 1];
  const name = cleanText(base)
    .replace(/[\t\n\r:*?"<>|]/g, "")
    .trim()
    .replace(/[\s.]+$/, "");

  if (
    name.length === 0 ||
    name.length > FILE_NAME_MAX_LENGTH ||
    name.startsWith(".") ||
    RESERVED_FILE_NAMES.test(name) ||
    REFUSED_FILE_EXTENSIONS.test(name)
  ) {
    return undefined;
  }

  return name;
};

export const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  const gigabytes = bytes / 1024 ** 3;

  return `${Number.isInteger(gigabytes) ? gigabytes : gigabytes.toFixed(1)} GB`;
};

export const toBytes = async (
  value: unknown
): Promise<Uint8Array | undefined> => {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (typeof Blob !== "undefined" && value instanceof Blob) {
    return new Uint8Array(await value.arrayBuffer());
  }

  return undefined;
};

export const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;

export const isNotThere = (stats: { size: number }): boolean =>
  !(stats.size >= 0);

export const statOrNone = async <Stats extends { size: number }>(
  stat: (path: string) => Promise<Stats>,
  path: string
): Promise<Stats | undefined> => {
  try {
    const stats = await stat(path);

    return isNotThere(stats) ? undefined : stats;
  } catch {
    return undefined;
  }
};

export const readNothing = (
  bytes: Uint8Array,
  stats: { size: number }
): boolean => bytes.byteLength === 0 && stats.size > 0;
