import {
  readStored,
  readStoredJson,
  removeStored,
  storedKeys,
  writeStored,
  writeStoredJson,
} from "apps/autotube/storage";


export const THUMBNAILS_KEY = "thumbnails";
const PICTURE_PREFIX = "thumbnail:";
export const MAX_CACHE_CHARACTERS = 12 * 1024 ** 2;
export const MAX_CACHED_PICTURE_BYTES = 256 * 1024;

export const SHOWN_PICTURE_TYPES = [
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
];

type Kept = { address: string; at: number; bytes: number; characters: number };

export const pictureKey = (address: string): string =>
  `${PICTURE_PREFIX}${address}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const indexOf = (value: unknown): Kept[] =>
  Array.isArray(value)
    ? value.filter(
        (entry: unknown): entry is Kept =>
          isRecord(entry) &&
          typeof entry.address === "string" &&
          typeof entry.at === "number" &&
          typeof entry.bytes === "number" &&
          typeof entry.characters === "number"
      )
    : [];

const keptPictures = (): Kept[] =>
  readStoredJson(THUMBNAILS_KEY, indexOf) ?? [];

const keptListeners = new Map<string, Set<() => void>>();

export const watchKeptPicture = (
  address: string,
  listener: () => void
): (() => void) => {
  const listeners = keptListeners.get(address) ?? new Set();

  listeners.add(listener);
  keptListeners.set(address, listeners);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && keptListeners.get(address) === listeners) {
      keptListeners.delete(address);
    }
  };
};

const pictureKept = (address: string): void =>
  keptListeners.get(address)?.forEach((listener) => listener());

const base64Of = (bytes: Uint8Array): string => {
  const parts: string[] = [];

  for (let at = 0; at < bytes.length; at += 0x8000) {
    parts.push(String.fromCodePoint(...bytes.subarray(at, at + 0x8000)));
  }

  return btoa(parts.join(""));
};

export const cachedPicture = (address: string): string | undefined => {
  const url = readStored(pictureKey(address));

  return url?.startsWith("data:image/") ? url : undefined;
};

export const keepPicture = (
  address: string,
  bytes: Uint8Array,
  contentType: string,
  now = Date.now()
): boolean => {
  if (
    !SHOWN_PICTURE_TYPES.includes(contentType) ||
    bytes.length === 0 ||
    bytes.length > MAX_CACHED_PICTURE_BYTES
  ) {
    return false;
  }

  const url = `data:${contentType};base64,${base64Of(bytes)}`;
  const kept = keptPictures().filter((entry) => entry.address !== address);
  let characters = kept.reduce((sum, entry) => sum + entry.characters, 0);

  while (kept.length > 0 && characters + url.length > MAX_CACHE_CHARACTERS) {
    const oldest = kept.shift() as Kept;

    removeStored(pictureKey(oldest.address));
    characters -= oldest.characters;
  }

  if (!writeStored(pictureKey(address), url)) return false;

  writeStoredJson(THUMBNAILS_KEY, [
    ...kept,
    { address, at: now, bytes: bytes.length, characters: url.length },
  ]);
  pictureKept(address);

  return true;
};

export const cacheSize = (): { bytes: number; count: number } => {
  const kept = keptPictures().filter(
    ({ address }) => cachedPicture(address) !== undefined
  );

  return {
    bytes: kept.reduce((sum, entry) => sum + entry.bytes, 0),
    count: kept.length,
  };
};

export const clearCache = (): void => {
  storedKeys()
    .filter((key) => key.startsWith(PICTURE_PREFIX))
    .forEach(removeStored);
  removeStored(THUMBNAILS_KEY);
};
