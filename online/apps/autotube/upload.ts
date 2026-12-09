import { type Catalog, updateVideos } from "apps/autotube/catalog";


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

export const VIDEO_TYPES = [
  ".3gp",
  ".f4v",
  ".m4v",
  ".mkv",
  ".mov",
  ".mp4",
  ".ogg",
  ".ogm",
  ".ogv",
  ".webm",
];

export const PICTURE_TYPES = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

const VIDEO_TYPE_OF: Readonly<Record<string, string>> = {
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".mp4": "video/mp4",
  ".ogg": "video/ogg",
  ".ogv": "video/ogg",
  ".webm": "video/webm",
};

export const videoTypeOfName = (name: string): string | undefined => {
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot).toLowerCase() : "";

  return Object.hasOwn(VIDEO_TYPE_OF, extension)
    ? VIDEO_TYPE_OF[extension]
    : undefined;
};

export const isVideoName = (name: string): boolean => {
  const dot = name.lastIndexOf(".");

  return dot > 0 && VIDEO_TYPES.includes(name.slice(dot).toLowerCase());
};

export const moveToAddress =
  (
    key: string,
    address: string,
    contentType: string,
    size?: number
  ): ((current: Catalog) => Catalog) =>
  (current) =>
    updateVideos(current, key, (listed) => ({
      ...listed,
      contentType,
      ...(size !== undefined && { size }),
      source: { address },
    }));
