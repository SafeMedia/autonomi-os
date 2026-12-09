import { getFormattedSize } from "apps/dbviewer/format";
import { MAX_FILE_BYTES, MAX_FILE_TEXT, type SourceKind } from "apps/dbviewer/kinds";
import {
  deniedText,
  errorCode,
  errorSize,
  errorText,
  os,
} from "apps/dbviewer/os";
import { fileNameFor } from "apps/dbviewer/sources";
import { sniffKind } from "apps/dbviewer/tables";


export type DownloadProgress =
  | { loaded: number; phase: "downloading"; total: number }
  | { phase: "connecting" }
  | { phase: "finding" };

export type Downloaded = {
  bytes: Uint8Array;
  contentType: string;
  kind: SourceKind;
  name: string;
};

export type DownloadOptions = {
  onProgress?: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
};

export const DOWNLOAD_CANCELLED_TEXT = "The download was cancelled.";
export const BUSY_TEXT =
  "DBViewer is downloading another file: wait for it, or cancel it.";
export const PERMISSION_OFF_TEXT =
  "Reading from the Autonomi network is switched off for DBViewer: switch it on in the App Store.";
export const NOT_DOWNLOADED_TEXT = "The file could not be downloaded.";
export const NOT_DATABASE_TEXT =
  "The file is not a database DBViewer reads: SQLite, CSV, TSV, JSON, JSON Lines or XLSX.";
export const CONNECTING_TEXT = "Connecting to the Autonomi network…";
export const FINDING_TEXT = "Finding the file…";
export const READING_TEXT = "Reading the file…";

export const overBoundText = (size: number): string => {
  if (size < MAX_FILE_BYTES) return getFormattedSize(size);
  if (size < MAX_FILE_BYTES * 1.05) return `${size.toLocaleString("en-US")} bytes`;

  return `${(size / 1_000_000_000).toFixed(1)} GB`;
};

export const tooLargeText = (size?: number): string =>
  `The file is ${size === undefined ? `larger than ${MAX_FILE_TEXT}` : overBoundText(size)}, more than DBViewer opens (${MAX_FILE_TEXT}): open it in the Autonomi Browser, which saves files of any size.`;

export const downloadingText = (loaded: number, total: number): string =>
  total > 0
    ? `Downloading ${getFormattedSize(loaded)} of ${getFormattedSize(total)}…`
    : `Downloading ${getFormattedSize(loaded)}…`;

export const progressText = (progress: DownloadProgress): string => {
  switch (progress.phase) {
    case "connecting":
      return CONNECTING_TEXT;
    case "finding":
      return FINDING_TEXT;
    default:
      return downloadingText(progress.loaded, progress.total);
  }
};

const FILE_WORDS: readonly (readonly [RegExp, string])[] = [
  [/^video\/mp4\b/, "an MP4 video"],
  [/^video\//, "a video"],
  [/^audio\/mpeg\b/, "an MP3"],
  [/^audio\//, "an audio file"],
  [/^image\/svg/, "an SVG image"],
  [/^image\//, "an image"],
  [/^application\/pdf\b/, "a PDF document"],
  [/^text\/html\b/, "a web page"],
  [/^text\/markdown\b/, "a Markdown document"],
  [/^font\//, "a font"],
  [/^application\/zip\b/, "a zip archive"],
  [/^application\/(?:x-)?gzip\b/, "a gzip archive"],
];

export const fileWords = (contentType: string): string | undefined =>
  FILE_WORDS.find(([pattern]) =>
    pattern.test(contentType.trim().toLowerCase())
  )?.[1];

export const notDatabaseText = (contentType = ""): string => {
  const words = fileWords(contentType);

  return words
    ? `The file at that address is ${words}, not a database file DBViewer reads.`
    : NOT_DATABASE_TEXT;
};

const REFUSED_TYPES =
  /^(?:video|audio|image|font)\/|^application\/pdf\b|^text\/(?:html|markdown)\b/i;

export const refusedByType = (contentType: string): string | undefined =>
  REFUSED_TYPES.test(contentType.trim())
    ? notDatabaseText(contentType)
    : undefined;

const TYPE_NAMES: Readonly<Record<string, string>> = {
  "application/json": "file.json",
  "application/jsonl": "file.jsonl",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    "file.xlsx",
  "application/vnd.sqlite3": "file.sqlite",
  "application/x-ndjson": "file.jsonl",
  "application/x-sqlite3": "file.sqlite",
  "text/csv": "file.csv",
  "text/tab-separated-values": "file.tsv",
};

export const nameOfType = (contentType: string): string =>
  TYPE_NAMES[contentType.split(";")[0].trim().toLowerCase()] ?? "file";

export const downloadDatabase = async (
  address: string,
  { onProgress, signal }: DownloadOptions = {}
): Promise<Downloaded> => {
  onProgress?.({ phase: "connecting" });

  const head = await os().autonomi.head(address, { signal });

  if (head.size > MAX_FILE_BYTES) throw new Error(tooLargeText(head.size));

  const refusal = refusedByType(head.contentType);

  if (refusal) throw new Error(refusal);

  onProgress?.({ phase: "finding" });

  const file = await os().autonomi.download(address, {
    maxBytes: MAX_FILE_BYTES,
    onProgress: ({ loaded, phase, total }) => {
      if (phase === "downloading") {
        onProgress?.({ loaded: loaded ?? 0, phase, total: total ?? head.size });
      }
    },
    signal,
  });
  const bytes = new Uint8Array(file.bytes);
  const contentType = file.contentType || head.contentType;
  const kind = sniffKind(bytes, nameOfType(contentType));

  if (!kind) throw new Error(notDatabaseText(contentType));

  return { bytes, contentType, kind, name: fileNameFor(address, kind) };
};

export const downloadFailureText = (
  error: unknown,
  signal?: AbortSignal
): string => {
  if (signal?.aborted || errorCode(error) === "cancelled") {
    return DOWNLOAD_CANCELLED_TEXT;
  }

  switch (errorCode(error)) {
    case "too-large":
      return tooLargeText(errorSize(error));
    case "busy":
      return BUSY_TEXT;
    case "denied":
      return deniedText(error, PERMISSION_OFF_TEXT);
    default:
      return errorText(error) ? `${errorText(error)}.` : NOT_DOWNLOADED_TEXT;
  }
};
