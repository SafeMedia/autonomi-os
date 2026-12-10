import { basename } from "path";
import { type SearchEntry } from "components/apps/AutonomiBrowser/search";
import { CHUNK_RECORD_LENGTH, encodeDataMap } from "utils/apps/antManifest";
import { isAppDataPath } from "utils/apps/fileHandles";
import {
  recordUploaded,
  type SyncRecord,
  syncRecordOf,
} from "utils/apps/fileSync";
import { isTouchDevice } from "utils/apps/largeUploads";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import { getFormattedSize, getMimeType } from "utils/functions";


export const MIN_SCAN_BYTES = 3;
export const MAX_SCAN_BYTES = 256 * 1024 ** 2;
export const MAX_SCAN_BYTES_TOUCH = 64 * 1024 ** 2;
export const NETWORK_ANSWER_MS = 60_000;
export const BYTES_ANSWER_MS = 120_000;

export const scanLimit = (): number =>
  isTouchDevice() ? MAX_SCAN_BYTES_TOUCH : MAX_SCAN_BYTES;

export type ChunkInfo = {
  address: string;
  index: number;
  size: number;
  source: string;
};

export type Fingerprint = {
  address: string;
  blake3: string;
  chunks: readonly ChunkInfo[];
  dataMapSize: number;
  sha256: string;
};

export type ScanStep = "addressing" | "private" | "public" | "reading";

export type ScanOutcome =
  | { bytesUntold?: true; kind: "absent" }
  | { kind: "failed"; text: string }
  | { kind: "found"; size: number }
  | { kind: "private" };

export type ScanItem = {
  file?: File;
  fingerprint?: Fingerprint;
  key: string;
  name: string;
  outcome?: ScanOutcome;
  path?: string;
  problem?: string;
  readFraction?: number;
  size: number;
  step?: ScanStep;
  stepAt?: number;
};

export type RecordFact = { path: string; private: boolean; uploadedAt: number };

export const INTRO_TEXT =
  "Is a file on the Autonomi network? AutoScan works out from its bytes the address it would have there, and asks the network for it, a free read: nothing is uploaded or paid.";
export const DROP_TEXT = "Drop files here";
export const DROP_NOTE =
  "From this computer, or from the OS's desktop or File Explorer.";
export const CHOOSE_ON_COMPUTER_TEXT = "Choose on this computer";
export const CHOOSE_IN_OS_TEXT = "Choose in this OS";
export const CHOOSE_TITLE = "Choose files to scan";
export const CLEAR_TEXT = "Clear the list";
export const STOP_TEXT = "Stop";
export const TRY_AGAIN_TEXT = "Try again";
export const COPY_TEXT = "Copy";
export const COPIED_TEXT = "Copied";
export const OPEN_TEXT = "Open";
export const OPEN_TITLE = "Open it in the Autonomi Browser";
export const COPY_LINK_TEXT = "Copy share link";
export const LINK_COPIED_TEXT = "Link copied";
export const UPLOAD_TEXT = "Upload…";
export const UPLOAD_TITLE = "Open it in Add files to Autonomi";
export const COPY_FAILED_TEXT =
  "It could not be copied: this browser keeps the clipboard from the page.";

export const STEP_TEXTS: Readonly<Record<ScanStep, string>> = {
  addressing: "Working out its address…",
  private: "Not there as a public file. Looking for its bytes…",
  public: "Asking the network…",
  reading: "Reading the file…",
};
export const FOUND_TEXT = "On the Autonomi network, as a public file.";
export const PRIVATE_TEXT =
  "Its bytes are on the Autonomi network, but not as a public file: they were uploaded private, so only whoever holds their key can open them.";
export const ABSENT_TEXT =
  "Not on the Autonomi network: neither as a public file, nor its bytes as a private one.";
export const BYTES_UNTOLD_TEXT =
  "Not on the Autonomi network as a public file. Whether its bytes are there, uploaded private, could not be told: the network did not answer for them.";
export const WOULD_BE_TEXT = "Its address, once uploaded public:";
export const STOPPED_TEXT = "Stopped.";
export const UNREADABLE_TEXT = "The file could not be read.";
export const NOT_ADDRESSED_TEXT =
  "Its address could not be worked out in this browser.";
export const FAILED_TEXT = "The network could not be asked.";
export const TOO_SMALL_TEXT =
  "The network takes no file under 3 bytes, so it holds none this small.";
export const TOO_LARGE_TEXT = (limit: number): string =>
  `AutoScan reads files of up to ${getFormattedSize(limit)} here; this one is larger.`;
export const FOLDERS_TEXT = (count: number): string =>
  count === 1
    ? "A folder was left out: drop or choose the files in it."
    : `${count} folders were left out: drop or choose the files in them.`;

export const DETAIL_LABELS = Object.freeze({
  address: "Address",
  blake3: "BLAKE3",
  chunks: "Chunks",
  known: "Known as",
  records: "In this OS",
  sha256: "SHA-256",
  size: "Size",
});

const NETWORK_STEPS: ReadonlySet<ScanStep> = new Set(["private", "public"]);

export const progressOf = (item: ScanItem): number | undefined =>
  item.step === "reading" && item.file ? (item.readFraction ?? 0) : undefined;

export const progressText = (
  item: ScanItem,
  now: number
): string | undefined => {
  const { file, readFraction = 0, step, stepAt = now } = item;

  if (step === "reading" && file) return `${Math.floor(readFraction * 100)}%`;
  if (!step || !NETWORK_STEPS.has(step)) return undefined;

  return `${Math.floor(Math.max(0, now - stepAt) / 1000)} s`;
};

export const readBlob = async (
  file: Blob,
  onProgress: (fraction: number) => void
): Promise<Uint8Array> => {
  const bytes = new Uint8Array(file.size);
  const reader = file.stream().getReader();
  let at = 0;
  let told = -1;
  let next = await reader.read();

  while (!next.done) {
    const { value } = next;

    if (at + value.length > bytes.length) throw new Error(UNREADABLE_TEXT);

    bytes.set(value, at);
    at += value.length;

    const percent = Math.floor((at / bytes.length) * 100);

    if (percent !== told) {
      told = percent;
      onProgress(at / bytes.length);
    }

    // eslint-disable-next-line no-await-in-loop
    next = await reader.read();
  }

  if (at !== bytes.length) throw new Error(UNREADABLE_TEXT);

  return bytes;
};

export const sizeProblemOf = (
  size: number,
  limit = scanLimit()
): string | undefined => {
  if (size < MIN_SCAN_BYTES) return TOO_SMALL_TEXT;

  return size > limit ? TOO_LARGE_TEXT(limit) : undefined;
};

export const sizeText = (size: number): string =>
  `${getFormattedSize(size)} (${size.toLocaleString("en-US")} bytes)`;

export const chunksText = ({ chunks, dataMapSize }: Fingerprint): string =>
  `${chunks.length} ${chunks.length === 1 ? "chunk" : "chunks"} and a DataMap of ${dataMapSize.toLocaleString("en-US")} bytes`;

const bytesOfHex = (hex: string): Uint8Array =>
  Uint8Array.from({ length: hex.length / 2 }, (_, at) =>
    Number.parseInt(hex.slice(at * 2, at * 2 + 2), 16)
  );

export const privateDataMapOf = (chunks: readonly ChunkInfo[]): Uint8Array => {
  const ordered = [...chunks].sort((a, b) => a.index - b.index);
  const records = new Uint8Array(ordered.length * CHUNK_RECORD_LENGTH);
  const view = new DataView(records.buffer);

  ordered.forEach((chunk, at) => {
    const offset = at * CHUNK_RECORD_LENGTH;

    records.set(bytesOfHex(chunk.address), offset);
    records.set(bytesOfHex(chunk.source), offset + 32);
    view.setUint32(offset + 64, chunk.size);
  });

  return encodeDataMap({ chunks: records, kind: "embedded" });
};

export const knownEntryOf = (
  entries: readonly SearchEntry[],
  address: string
): SearchEntry | undefined =>
  entries.find((entry) => entry.address === address.toLowerCase());

export const recordFactsOf = (
  records: Iterable<SyncRecord>,
  { address, blake3 }: Pick<Fingerprint, "address" | "blake3">
): RecordFact[] =>
  [...records]
    .filter(
      (record) =>
        record.blake3 === blake3 ||
        (!isPrivateUpload(record) && record.address === address)
    )
    .map((record) => ({
      path: record.path,
      private: isPrivateUpload(record),
      uploadedAt: record.uploadedAt,
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

export const recordFound = async (
  stat: (path: string) => Promise<{ mtimeMs: number; size: number }>,
  path: string,
  { address, blake3 }: Pick<Fingerprint, "address" | "blake3">,
  seen: { mtimeMs: number; size: number }
): Promise<boolean> => {
  try {
    if (isAppDataPath(path) || syncRecordOf(path)) return false;

    const stats = await stat(path);

    if (stats.size !== seen.size || stats.mtimeMs !== seen.mtimeMs) {
      return false;
    }

    return await recordUploaded({
      address,
      blake3,
      contentType: getMimeType(path) || "application/octet-stream",
      mtimeMs: stats.mtimeMs,
      name: basename(path),
      path,
      size: stats.size,
      uploadedAt: Date.now(),
    });
  } catch {
    return false;
  }
};

export const recordText = ({ path, private: isPrivate }: RecordFact): string =>
  isPrivate
    ? `${path}: uploaded private from this OS, which keeps its key`
    : `${path}: recorded at this address`;

export const knownText = (entry: SearchEntry): string =>
  [
    entry.title,
    entry.description,
    entry.website && `Website: ${entry.website}`,
    entry.author && `By ${entry.author}`,
    `In ${entry.catalog.title}`,
  ]
    .filter(Boolean)
    .join(" · ");

export const failureText = (error: unknown): string => {
  const message = error instanceof Error ? error.message.trim() : "";

  if (!message) return FAILED_TEXT;

  return /[.!?]$/.test(message) ? message : `${message}.`;
};
