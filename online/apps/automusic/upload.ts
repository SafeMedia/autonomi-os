import { type Catalog, updateTracks } from "apps/automusic/catalog";


export const MIN_UPLOAD_BYTES = 3;
export const MAX_UPLOAD_BYTES = 1_000_000_000;

export const PUBLIC_NOTE =
  "The file becomes a public file on Autonomi; it cannot be deleted.";
export const EMPTY_FILE_TEXT =
  "This file is empty: there is nothing to upload.";
export const TOO_SMALL_TEXT = `A file of fewer than ${MIN_UPLOAD_BYTES} bytes cannot be uploaded.`;
export const TOO_LARGE_TEXT =
  "This file is larger than 1 GB, more than can be uploaded from here.";
export const OS_FILE_TOO_LARGE_TEXT =
  "This file is larger than 1 GB, more than the OS hands an app.";

export const sizeProblem = (size: number): string | undefined => {
  if (size === 0) return EMPTY_FILE_TEXT;
  if (size < MIN_UPLOAD_BYTES) return TOO_SMALL_TEXT;
  if (size > MAX_UPLOAD_BYTES) return TOO_LARGE_TEXT;

  return undefined;
};

export const AUDIO_TYPES = [
  ".aac",
  ".flac",
  ".m4a",
  ".mp3",
  ".oga",
  ".ogg",
  ".opus",
  ".wav",
];

export const PICTURE_TYPES = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

const AUDIO_TYPE_OF: Readonly<Record<string, string>> = {
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".oga": "audio/ogg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
};

export const audioTypeOfName = (name: string): string | undefined => {
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot).toLowerCase() : "";

  return Object.hasOwn(AUDIO_TYPE_OF, extension)
    ? AUDIO_TYPE_OF[extension]
    : undefined;
};

export const isAudioName = (name: string): boolean => {
  const dot = name.lastIndexOf(".");

  return dot > 0 && AUDIO_TYPES.includes(name.slice(dot).toLowerCase());
};

export const moveToAddress =
  (
    key: string,
    address: string,
    contentType: string,
    size?: number
  ): ((current: Catalog) => Catalog) =>
  (current) =>
    updateTracks(current, key, (listed) => ({
      ...listed,
      contentType,
      ...(size !== undefined && { size }),
      source: { address },
    }));
