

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
  "This file is larger than 1 GB, more than the OS hands an app, and more than DBViewer opens.";

export const sizeProblem = (size: number): string | undefined => {
  if (size === 0) return EMPTY_FILE_TEXT;
  if (size < MIN_UPLOAD_BYTES) return TOO_SMALL_TEXT;
  if (size > MAX_UPLOAD_BYTES) return TOO_LARGE_TEXT;

  return undefined;
};

export {
  DATABASE_TYPES,
  isDatabaseName,
  kindOfName,
} from "apps/dbviewer/kinds";
