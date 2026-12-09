import { basename } from "path";
import {
  CHANGED_WHILE_READ_TEXT,
  type FileState,
  keepUploadedFile,
  MIN_UPLOAD_BYTES,
  type OriginalFile,
  TOO_SMALL_TEXT,
} from "components/apps/AutonomiAddFile/functions";
import { backUpAfterUploads } from "components/apps/FilesToUpdate/backUpAfterUploads";
import { encodeManifest, singleFileManifest } from "utils/apps/antManifest";
import {
  isPointerId,
  resolvePointerAddress,
  saveAppPointerVersion,
} from "utils/apps/appPointers";
import {
  AUTONOMI_FRAME_DEFAULT_AT,
  AUTONOMI_FRAME_DEFAULT_MAX_WIDTH,
  AUTONOMI_FRAME_MAX_WIDTH,
  type AutonomiFrameFailure,
  captureAutonomiFrame,
  isAutonomiFrameError,
  isFrameAt,
  isFrameWidth,
  readAutonomiHead,
} from "utils/apps/autonomiMedia";
import {
  type AutonomiDownloadFailure,
  type AutonomiProgress,
  downloadFromAutonomi,
  invalidAutonomiAddressError,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import {
  connectFailureText,
  type TrackedOutcome,
  type UploadCost,
  type UploadStep,
  uploadTracked,
} from "utils/apps/autonomiUpload";
import {
  type BatchUploadFile,
  CANCELLED_TEXT,
  uploadBatch,
} from "utils/apps/batchUpload";
import { isNotThere } from "utils/apps/bridgeData";
import {
  refreshSyncRecord,
  syncRecordOf,
  whenSyncLoaded,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import {
  type LargeUploadQuestion,
  warnsOfLargeUpload,
} from "utils/apps/largeUploads";
import {
  type AutonomiDownloadResult,
  type AutonomiFileUploadResult,
  type AutonomiFrameResult,
  type AutonomiHeadResult,
  type AutonomiProgressEvent,
  type AutonomiProgressPhase,
  type AutonomiUploadFilesResult,
  type AutonomiUploadResult,
  bridgeError,
  type BridgeErrorCode,
  type BridgeEvent,
  type BridgeMethod,
  isBridgeError,
  REQUEST_ID_PATTERN,
  type UploadOutcome,
} from "utils/apps/protocol";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import {
  cancelUpload,
  isRetainedUpload,
  UPLOAD_CANCELLED_TEXT,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { headFormat } from "utils/mediaSignature";
import { connectWallet, getCurrentUser } from "utils/wallet";


export const AUTONOMI_DEFAULT_CONTENT_TYPE = "application/octet-stream";

export type AutonomiLimits = {
  autonomiDownloads: number;
  autonomiFileBytes: number;
  autonomiFrameBytes: number;
  autonomiInFlightBytes: number;
  autonomiKnownWaitMs: number;
  autonomiUploadBytes: number;
  autonomiUploadFiles: number;
};

export type AutonomiPriceQuestion = {
  appName: string;
  cost: UploadCost;
  files?: number;
  name: string;
  size: number;
};

export type BridgeAutonomiServices = {
  acknowledge?: (requestId: string) => Promise<boolean>;
  askLargeUpload?: (
    question: LargeUploadQuestion,
    signal: AbortSignal
  ) => Promise<boolean>;
  askPrice: (
    question: AutonomiPriceQuestion,
    signal: AbortSignal
  ) => Promise<boolean>;
  canKeepRecord?: (path: string) => boolean;
  connectWallet?: () => Promise<string>;
  outcomes?: () => Promise<UploadOutcome[]>;
  recordOutcome?: (outcome: UploadOutcome) => void;
};

type UploadFileStats = { isDirectory: boolean; modified: number; size: number };

export type AutonomiUploadFiles = {
  readFile: (path: string) => Promise<Uint8Array>;
  stat: (path: string) => Promise<UploadFileStats>;
};

type HandleFile = {
  bytes: Uint8Array;
  file: OriginalFile;
};

export type AutonomiUploads = {
  appName: string;
  fileName: (value: unknown) => string | undefined;
  openHandle: (handle: unknown) => Promise<{
    files: AutonomiUploadFiles;
    path: string;
  }>;
  services: BridgeAutonomiServices;
};

export type AutonomiOutcome = { result?: unknown; transfer?: Transferable[] };

export type AutonomiBridge = {
  handlers: Partial<
    Record<
      BridgeMethod,
      (params: unknown) => AutonomiOutcome | Promise<AutonomiOutcome>
    >
  >;
  track: (requestId?: string) => { end: () => void; signal: AbortSignal };
};

export type AutonomiBridgeOptions = {
  identity: string;
  limits: AutonomiLimits;
  send: (event: BridgeEvent) => void;
  signal: AbortSignal;
  uploads?: AutonomiUploads;
};

const ADDRESS = /^[\da-f]{64}$/i;
const CONTENT_TYPE =
  /^[a-z\d][\w!#$&^.+-]{0,126}\/[a-z\d][\w!#$&^.+-]{0,126}$/i;
const BYTES_PER_MB = 1024 * 1024;
const BYTES_PER_GB = 1_000_000_000;
const FAILED_MESSAGE = "The download from the Autonomi network failed";
export const RETAINED_MESSAGE =
  "It was paid for: Resume it in the Uploads window.";
export const NOT_UPLOADED_TEXT = "The file was not uploaded.";
export const PRIVATE_RESULT_TEXT =
  "The upload ended as a private file: the OS hands no file's key to an app, so it counts as failed.";

const CODE_FOR: Record<AutonomiDownloadFailure, BridgeErrorCode> = {
  busy: "unreachable",
  failed: "failed",
  "invalid-address": "invalid",
  "not-found": "not-found",
  off: "denied",
  timeout: "unreachable",
  "too-large": "too-large",
  unreachable: "unreachable",
  unsupported: "unreachable",
};

type AppReads = {
  bytes: number;
  downloads: number;
  frames: number;
  heads: number;
  pointing: boolean;
  uploading: boolean;
};

const appReads = new Map<string, AppReads>();

const readsOf = (identity: string): AppReads => {
  const known = appReads.get(identity);

  if (known) return known;

  const reads: AppReads = {
    bytes: 0,
    downloads: 0,
    frames: 0,
    heads: 0,
    pointing: false,
    uploading: false,
  };

  appReads.set(identity, reads);

  return reads;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const downloadBoundText = (bytes: number): string =>
  bytes >= BYTES_PER_GB
    ? `${Math.floor((bytes / BYTES_PER_GB) * 10) / 10} GB`
    : `${Math.floor(bytes / BYTES_PER_MB)} MB`;

export const addressOf = (params: unknown): string => {
  const address = isRecord(params) ? params.address : params;

  if (typeof address !== "string" || !ADDRESS.test(address)) {
    throw bridgeError("invalid", invalidAutonomiAddressError().message);
  }

  return address;
};

export const requestIdOf = (params: unknown): string | undefined => {
  const requestId = isRecord(params) ? params.requestId : undefined;

  if (requestId === undefined) return undefined;
  if (typeof requestId !== "string" || !REQUEST_ID_PATTERN.test(requestId)) {
    throw bridgeError(
      "bad-request",
      'requestId must be 1 to 64 letters, digits, "_", "-", "." or ":"'
    );
  }

  return requestId;
};

const MAX_ANT_NAME_LENGTH = 1024;

const antFileOf = (params: unknown): { name: string; size: number } => {
  const { name, size } = isRecord(params) ? params : {};

  if (
    typeof name !== "string" ||
    name.length === 0 ||
    name.length > MAX_ANT_NAME_LENGTH
  ) {
    throw bridgeError(
      "bad-request",
      `name must be a file name of 1 to ${MAX_ANT_NAME_LENGTH} characters`
    );
  }
  if (!Number.isSafeInteger(size) || (size as number) < 0) {
    throw bridgeError("bad-request", "size must be a whole number of bytes");
  }

  return { name, size: size as number };
};

const capOf = (params: unknown, fileBytes: number): number => {
  const maxBytes = isRecord(params) ? params.maxBytes : undefined;

  if (maxBytes === undefined) return fileBytes;
  if (!Number.isSafeInteger(maxBytes) || (maxBytes as number) < 1) {
    throw bridgeError(
      "bad-request",
      "maxBytes must be a whole number of bytes, at least 1"
    );
  }

  return Math.min(maxBytes as number, fileBytes);
};

const frameOptionsOf = (params: unknown): { at: number; maxWidth: number } => {
  const {
    at = AUTONOMI_FRAME_DEFAULT_AT,
    maxWidth = AUTONOMI_FRAME_DEFAULT_MAX_WIDTH,
  } = isRecord(params) ? params : {};

  if (!isFrameAt(at)) {
    throw bridgeError(
      "bad-request",
      "at must be a number from 0 to 1: the place in the video, as a share of its length"
    );
  }
  if (!isFrameWidth(maxWidth)) {
    throw bridgeError(
      "bad-request",
      `maxWidth must be a whole number of pixels from 1 to ${AUTONOMI_FRAME_MAX_WIDTH}`
    );
  }

  return { at, maxWidth };
};

export const readError = (error: unknown): Error => {
  if (isAutonomiDownloadError(error)) {
    const { size } = error as { size?: unknown };

    return bridgeError(
      CODE_FOR[error.reason],
      error.message,
      error.reason === "too-large" && Number.isSafeInteger(size)
        ? (size as number)
        : undefined
    );
  }
  if (error instanceof Error && error.name === "AbortError") {
    return bridgeError("cancelled", error.message);
  }

  return bridgeError("failed", FAILED_MESSAGE);
};

const FRAME_CODE_FOR: Record<AutonomiFrameFailure, BridgeErrorCode> = {
  "not-streamed": "unsupported",
  "not-video": "failed",
  "too-large": "too-large",
  undecodable: "failed",
};

const frameError = (error: unknown): Error => {
  if (!isAutonomiFrameError(error)) return readError(error);

  return bridgeError(
    FRAME_CODE_FOR[error.reason],
    error.message,
    error.reason === "too-large" && Number.isSafeInteger(error.size)
      ? error.size
      : undefined
  );
};

const typeOf = (head: Uint8Array, size: number): string =>
  headFormat(head, size)?.browserType ?? AUTONOMI_DEFAULT_CONTENT_TYPE;

const ownBuffer = (bytes: Uint8Array): ArrayBuffer =>
  (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : new Uint8Array(bytes).buffer) as ArrayBuffer;

const uploadBoundText = (bytes: number): string =>
  bytes % BYTES_PER_GB === 0 ? `${bytes / BYTES_PER_GB} GB` : `${bytes} bytes`;

const contentTypeOf = (value: unknown): string => {
  if (value === undefined) return AUTONOMI_DEFAULT_CONTENT_TYPE;
  if (typeof value !== "string" || !CONTENT_TYPE.test(value)) {
    throw bridgeError(
      "bad-request",
      "contentType must be a MIME type such as image/png"
    );
  }

  return value.toLowerCase();
};

const uploadBytesOf = (value: unknown): Uint8Array => {
  if (!(value instanceof ArrayBuffer)) {
    throw bridgeError("bad-request", "bytes must be an ArrayBuffer");
  }

  return new Uint8Array(value);
};

const uploadFileOf = (value: unknown): Blob => {
  if (!(value instanceof Blob)) {
    throw bridgeError("bad-request", "file must be a File or a Blob");
  }

  return value;
};

const checkUploadSize = (size: number, limit: number): void => {
  if (size > limit) {
    throw bridgeError(
      "too-large",
      `This file is larger than ${uploadBoundText(limit)}, more than can be uploaded from here.`,
      size
    );
  }
  if (size < MIN_UPLOAD_BYTES) throw bridgeError("bad-request", TOO_SMALL_TEXT);
};

type UploadFileEntry = {
  contentType: string;
  given?: Blob;
  handle?: unknown;
  index: number;
  name: string;
  requestId?: string;
  sent?: Uint8Array;
};

const forFile = <T>(index: number, check: () => T): T => {
  try {
    return check();
  } catch (error) {
    if (!isBridgeError(error)) throw error;

    throw bridgeError(
      error.bridgeCode,
      `files[${index}]: ${error.message}`,
      error.bridgeSize
    );
  }
};

const uploadFileEntryOf = (
  value: unknown,
  index: number,
  fileName: (value: unknown) => string | undefined,
  limit: number
): UploadFileEntry =>
  forFile(index, () => {
    if (!isRecord(value)) {
      throw bridgeError(
        "bad-request",
        "a file is { bytes, file or handle, name }"
      );
    }

    const name = fileName(value.name);

    if (!name) {
      throw bridgeError("bad-request", "name is not a usable file name");
    }

    const contentType = contentTypeOf(value.contentType);
    const sent =
      value.bytes === undefined ? undefined : uploadBytesOf(value.bytes);
    const given =
      value.file === undefined ? undefined : uploadFileOf(value.file);
    const ways = [sent, given, value.handle].filter(
      (way) => way !== undefined
    ).length;

    if (ways !== 1) {
      throw bridgeError(
        "bad-request",
        "a file needs one of bytes, a file or a handle"
      );
    }
    if (sent) checkUploadSize(sent.byteLength, limit);
    if (given) checkUploadSize(given.size, limit);

    return {
      contentType,
      ...(given && { given }),
      ...(value.handle !== undefined && { handle: value.handle }),
      index,
      name,
      ...(value.requestId !== undefined && {
        requestId: requestIdOf(value),
      }),
      ...(sent && { sent }),
    };
  });

const statForUpload = async (
  files: AutonomiUploadFiles,
  path: string
): Promise<UploadFileStats> => {
  let stats: undefined | UploadFileStats;

  try {
    stats = await files.stat(path);
  } catch {
    stats = undefined;
  }

  if (!stats || isNotThere(stats)) {
    throw bridgeError("not-found", `${basename(path)} does not exist`);
  }
  if (stats.isDirectory) {
    throw bridgeError("bad-request", `${basename(path)} is a folder`);
  }

  return stats;
};

const knownAddressOf = async (
  path: string,
  { modified, size }: Pick<UploadFileStats, "modified" | "size">,
  bytes?: Uint8Array
): Promise<string | undefined> => {
  const record = syncRecordOf(path);

  if (!record || isPrivateUpload(record) || record.size !== size) {
    return undefined;
  }
  if (record.mtimeMs === modified) return record.address;
  if (!bytes) return undefined;

  const hash = await blake3Hex(bytes).catch(() => "");

  if (hash !== record.blake3) return undefined;

  refreshSyncRecord(path, { blake3: hash, mtimeMs: modified, size }).catch(
    () => {
      // empty
    }
  );

  return record.address;
};

const readForUpload = async (
  files: AutonomiUploadFiles,
  path: string,
  maxBytes: number,
  before: UploadFileStats
): Promise<HandleFile> => {
  checkUploadSize(before.size, maxBytes);

  let bytes: Uint8Array;

  try {
    bytes = await files.readFile(path);
  } catch {
    throw bridgeError("not-found", `${basename(path)} could not be read`);
  }

  const after = await statForUpload(files, path);

  if (
    after.size !== before.size ||
    after.modified !== before.modified ||
    bytes.byteLength !== before.size
  ) {
    throw bridgeError("failed", CHANGED_WHILE_READ_TEXT);
  }

  return {
    bytes,
    file: { mtimeMs: before.modified, path, size: before.size },
  };
};

const fileStateOf =
  (files: AutonomiUploadFiles) =>
  async (path: string): Promise<FileState> => {
    const { isDirectory, modified, size } = await files.stat(path);

    return { isFile: () => !isDirectory, mtimeMs: modified, size };
  };

const untilAborted = <T>(
  promise: Promise<T>,
  signal: AbortSignal
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new Error("stopped"));

    if (signal.aborted) {
      onAbort();
      return;
    }

    signal.addEventListener("abort", onAbort, { once: true });
    promise
      .then((value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      })
      .catch((error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      });
  });

const uploadResult = (
  outcome: TrackedOutcome,
  size: number
): AutonomiUploadResult => {
  if (outcome.status === "uploaded") {
    if (isPrivateUpload(outcome)) {
      throw bridgeError("failed", PRIVATE_RESULT_TEXT);
    }

    return { address: outcome.address, size };
  }
  if (outcome.retained) throw bridgeError("retained", RETAINED_MESSAGE);

  throw outcome.status === "cancelled"
    ? bridgeError("cancelled", UPLOAD_CANCELLED_TEXT)
    : bridgeError("failed", outcome.text);
};

const uploadEvent = (
  requestId: string,
  phase: AutonomiProgressPhase,
  size: number,
  records?: UploadStep["records"]
): AutonomiProgressEvent =>
  records
    ? {
        loaded: Math.floor(
          (size * Math.min(records.done, records.total)) / records.total
        ),
        phase,
        requestId,
        total: size,
        type: "autonomi.progress",
      }
    : { phase, requestId, type: "autonomi.progress" };

const keepAddress = (
  stat: (path: string) => Promise<FileState>,
  upload: { contentType: string; file: OriginalFile; name: string },
  bytes: Uint8Array
): ((address: string) => void) => {
  const hashing = blake3Hex(bytes);

  hashing.catch(() => {
    // empty
  });

  return (address) => {
    keepUploadedFile({ ...upload, fs: { stat }, hashing }, { address }).then(
      (kept) => {
        if (kept.state === "kept") backUpAfterUploads();
      }
    );
  };
};

export const refuseWhenOff = (): void => {
  if (!autonomiAllowed()) throw bridgeError("denied", AUTONOMI_OFF_TEXT);
};

const ALWAYS = (): boolean => true;

const progressEvent = (
  requestId: string,
  progress: AutonomiProgress
): AutonomiProgressEvent =>
  progress.phase === "downloading"
    ? {
        loaded: progress.loaded,
        phase: "downloading",
        requestId,
        total: progress.total,
        type: "autonomi.progress",
      }
    : { phase: progress.phase, requestId, type: "autonomi.progress" };

export const createAutonomiBridge = ({
  identity,
  limits,
  send,
  signal,
  uploads,
}: AutonomiBridgeOptions): AutonomiBridge => {
  const running = new Map<
    string | symbol,
    { controller: AbortController; stoppable: () => boolean }
  >();

  signal.addEventListener(
    "abort",
    () => {
      for (const { controller } of running.values()) controller.abort();
    },
    { once: true }
  );

  const start = (
    requestId: string | undefined,
    stoppable = ALWAYS
  ): { end: () => void; signal: AbortSignal } => {
    if (requestId !== undefined && running.has(requestId)) {
      throw bridgeError(
        "bad-request",
        "requestId is that of a request still running"
      );
    }

    const key = requestId ?? Symbol("request");
    const controller = new AbortController();

    running.set(key, { controller, stoppable });

    return {
      end: () => {
        running.delete(key);
      },
      signal: controller.signal,
    };
  };

  const outcomeServices = (): Required<
    Pick<BridgeAutonomiServices, "acknowledge" | "outcomes">
  > => {
    const { acknowledge, outcomes } = uploads?.services ?? {};

    if (!acknowledge || !outcomes) {
      throw bridgeError(
        "unsupported",
        "upload outcomes are not kept for this app"
      );
    }

    return { acknowledge, outcomes };
  };

  const savePointer = async (
    params: unknown,
    update: boolean
  ): Promise<AutonomiOutcome> => {
    refuseWhenOff();

    const method = update
      ? "autonomi.pointer.update"
      : "autonomi.pointer.create";

    if (!uploads) {
      throw bridgeError(
        "unsupported",
        "saving to the Autonomi network is not available to this app"
      );
    }
    if (!isRecord(params)) {
      throw bridgeError("bad-request", `${method} needs { bytes, name }`);
    }

    const name = uploads.fileName(params.name);

    if (!name) {
      throw bridgeError("bad-request", "name is not a usable file name");
    }
    if (update && !isPointerId(params.id)) {
      throw bridgeError(
        "bad-request",
        "id must be the document's id that autonomi.pointer.create gave"
      );
    }

    const bytes = uploadBytesOf(params.bytes);

    checkUploadSize(bytes.byteLength, limits.autonomiUploadBytes);

    const reads = readsOf(identity);

    if (reads.pointing) {
      throw bridgeError(
        "busy",
        "an app may save one version to the Autonomi network at a time"
      );
    }

    const request = start(requestIdOf(params));
    const asked = new AbortController();

    reads.pointing = true;

    request.signal.addEventListener("abort", () => asked.abort(), {
      once: true,
    });

    try {
      if (!getCurrentUser()) {
        await (uploads.services.connectWallet ?? connectWallet)();
      }

      const saved = await saveAppPointerVersion({
        appId: identity,
        appName: uploads.appName,
        bytes: new Uint8Array(bytes),
        confirm: (question) =>
          uploads.services.askPrice(
            {
              appName: uploads.appName,
              cost: question.total,
              name,
              size: bytes.byteLength,
            },
            asked.signal
          ),
        contentType: contentTypeOf(params.contentType),
        ...(update && { id: params.id as string }),
        name,
        signal: request.signal,
      });

      return { result: saved };
    } catch (error) {
      if (isBridgeError(error)) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw bridgeError("cancelled", error.message);
      }
      throw bridgeError(
        "failed",
        error instanceof Error && error.message
          ? error.message
          : "The version was not saved."
      );
    } finally {
      reads.pointing = false;
      request.end();
    }
  };

  const uploadFiles = async (params: unknown): Promise<AutonomiOutcome> => {
    refuseWhenOff();

    if (!uploads) {
      throw bridgeError(
        "unsupported",
        "uploads to the Autonomi network are not available to this app"
      );
    }
    if (!isRecord(params) || !Array.isArray(params.files)) {
      throw bridgeError(
        "bad-request",
        "autonomi.uploadFiles needs { files: [{ bytes, file or handle, name }] }"
      );
    }

    const requestId = requestIdOf(params);
    const listed = params.files as unknown[];

    if (listed.length === 0 || listed.length > limits.autonomiUploadFiles) {
      throw bridgeError(
        "bad-request",
        `autonomi.uploadFiles takes 1 to ${limits.autonomiUploadFiles} files`
      );
    }

    const entries = listed.map((value, index) =>
      uploadFileEntryOf(
        value,
        index,
        uploads.fileName,
        limits.autonomiUploadBytes
      )
    );
    const named = entries
      .map((entry) => entry.requestId)
      .filter((id): id is string => id !== undefined);

    if (new Set(named).size !== named.length) {
      throw bridgeError("bad-request", "each file's requestId must be its own");
    }

    const sentBytes = entries.reduce(
      (sum, entry) => sum + (entry.sent?.byteLength ?? 0),
      0
    );

    if (sentBytes > limits.autonomiUploadBytes) {
      throw bridgeError(
        "too-large",
        `The files sent as bytes add up to more than ${uploadBoundText(limits.autonomiUploadBytes)}: send each as a File, or upload them in parts.`,
        sentBytes
      );
    }

    const reads = readsOf(identity);

    if (reads.uploading) {
      throw bridgeError(
        "busy",
        "an app may upload one file, or one set of files, to the Autonomi network at a time"
      );
    }

    const { appName, services } = uploads;
    let agreed = false;
    const request = start(requestId, () => !agreed);
    const results = new Map<number, AutonomiFileUploadResult>();
    const keepOutcome = (
      entry: UploadFileEntry,
      ending: Pick<UploadOutcome, "address" | "failure">,
      size: number
    ): void => {
      if (entry.requestId === undefined) return;

      try {
        services.recordOutcome?.({
          ...ending,
          at: Date.now(),
          name: entry.name,
          requestId: entry.requestId,
          size,
        });
      } catch (error) {
        console.error("An upload's outcome was not kept", error);
      }
    };
    const failFile = (
      entry: UploadFileEntry,
      code: BridgeErrorCode,
      message: string,
      size = 0
    ): void => {
      results.set(entry.index, { failure: { code, message } });
      keepOutcome(entry, { failure: { code, message } }, size);
    };
    const failRest = (code: BridgeErrorCode, message: string): void => {
      entries.forEach((entry) => {
        if (!results.has(entry.index)) failFile(entry, code, message);
      });
    };
    let lastEvent = "";
    const progress = (
      event: Omit<AutonomiProgressEvent, "requestId" | "type">
    ): void => {
      if (requestId === undefined) return;

      const said = `${event.phase} ${event.file ?? ""} ${event.loaded ?? ""}`;

      if (said === lastEvent) return;

      lastEvent = said;
      send({ ...event, requestId, type: "autonomi.progress" });
    };
    let withdraw: (() => void) | undefined;
    const onAbort = (): void => withdraw?.();
    const answered = (): AutonomiOutcome => {
      const result: AutonomiUploadFilesResult = {
        files: entries.map(
          (entry) =>
            results.get(entry.index) ?? {
              failure: { code: "failed", message: NOT_UPLOADED_TEXT },
            }
        ),
      };

      return { result };
    };

    reads.uploading = true;
    request.signal.addEventListener("abort", onAbort, { once: true });

    try {
      const batch: BatchUploadFile[] = [];
      const byKey = new Map<
        string,
        { entry: UploadFileEntry; keep?: (address: string) => void }
      >();
      let readBytes = sentBytes;
      let syncWaited = false;

      for (const entry of entries) {
        if (request.signal.aborted) break;

        const key = `file-${entry.index}`;
        const { contentType, name } = entry;

        if (entry.sent || entry.given) {
          const input =
            entry.given ??
            new Blob([entry.sent as BlobPart], { type: contentType });

          if (isRetainedUpload({ name, size: input.size })) {
            results.set(entry.index, {
              failure: { code: "retained", message: RETAINED_MESSAGE },
            });
          } else {
            batch.push({
              contentType,
              input,
              key,
              name,
              ...(entry.requestId !== undefined && {
                requestId: entry.requestId,
              }),
              visibility: "public",
            });
            byKey.set(key, { entry });
          }
        } else {
          try {
            // eslint-disable-next-line no-await-in-loop
            const opened = await uploads.openHandle(entry.handle);
            // eslint-disable-next-line no-await-in-loop
            const found = await statForUpload(opened.files, opened.path);

            if (!syncWaited) {
              syncWaited = true;
              // eslint-disable-next-line no-await-in-loop
              await untilAborted(
                whenSyncLoaded(limits.autonomiKnownWaitMs),
                request.signal
              ).catch(() => false);
            }

            // eslint-disable-next-line no-await-in-loop
            const knownAtOnce = await knownAddressOf(opened.path, found);

            if (knownAtOnce) {
              results.set(entry.index, {
                address: knownAtOnce,
                known: true,
                size: found.size,
              });
              keepOutcome(entry, { address: knownAtOnce }, found.size);
            } else if (
              isRetainedUpload({ name, path: opened.path, size: found.size })
            ) {
              results.set(entry.index, {
                failure: { code: "retained", message: RETAINED_MESSAGE },
              });
            } else if (readBytes + found.size > limits.autonomiUploadBytes) {
              failFile(
                entry,
                "too-large",
                `The files sent as bytes or read from the OS add up to more than ${uploadBoundText(limits.autonomiUploadBytes)} with this one: upload it on its own.`,
                found.size
              );
            } else {
              // eslint-disable-next-line no-await-in-loop
              const read = await readForUpload(
                opened.files,
                opened.path,
                limits.autonomiUploadBytes,
                found
              );

              readBytes += read.bytes.byteLength;

              // eslint-disable-next-line no-await-in-loop
              const known = await knownAddressOf(
                read.file.path,
                { modified: read.file.mtimeMs, size: read.file.size },
                read.bytes
              );

              if (known) {
                results.set(entry.index, {
                  address: known,
                  known: true,
                  size: read.file.size,
                });
                keepOutcome(entry, { address: known }, read.file.size);
              } else {
                batch.push({
                  contentType,
                  input: new Blob([read.bytes as BlobPart], {
                    type: contentType,
                  }),
                  key,
                  name,
                  path: read.file.path,
                  ...(entry.requestId !== undefined && {
                    requestId: entry.requestId,
                  }),
                  visibility: "public",
                });
                byKey.set(key, {
                  entry,
                  ...(services.canKeepRecord?.(read.file.path) !== false && {
                    keep: keepAddress(
                      fileStateOf(opened.files),
                      { contentType, file: read.file, name },
                      read.bytes
                    ),
                  }),
                });
              }
            }
          } catch (error) {
            if (!isBridgeError(error)) throw error;

            failFile(entry, error.bridgeCode, error.message);
          }
        }
      }

      if (request.signal.aborted) {
        failRest("cancelled", UPLOAD_CANCELLED_TEXT);

        return answered();
      }
      if (batch.length === 0) return answered();

      const size = batch.reduce((sum, file) => sum + file.input.size, 0);
      const several = `${batch.length} files`;

      if (warnsOfLargeUpload(size) && services.askLargeUpload) {
        const question = new AbortController();
        const goAhead = await untilAborted(
          services.askLargeUpload(
            {
              appName,
              name: batch.length === 1 ? batch[0].name : several,
              size,
            },
            question.signal
          ),
          request.signal
        ).catch(() => false);

        question.abort();

        if (!goAhead || request.signal.aborted) {
          failRest("cancelled", UPLOAD_CANCELLED_TEXT);

          return answered();
        }
      }

      if (!getCurrentUser()) {
        progress({ phase: "connecting-wallet" });

        try {
          await untilAborted(
            (services.connectWallet ?? connectWallet)(),
            request.signal
          );
        } catch (error) {
          if (!request.signal.aborted) {
            failRest("failed", connectFailureText(error));

            return answered();
          }
        }
      }
      if (request.signal.aborted) {
        failRest("cancelled", UPLOAD_CANCELLED_TEXT);

        return answered();
      }

      const settled = new Set<string>();
      const ended = await uploadBatch(
        batch,
        appName,
        {
          confirm: async (cost, files) => {
            progress({ phase: "awaitingConfirmation" });

            const question = new AbortController();
            const left = batch.filter((file) => !settled.has(file.key));

            withdraw = () => question.abort();

            try {
              const pay = await services.askPrice(
                {
                  appName,
                  cost,
                  files,
                  name: left.length === 1 ? left[0].name : `${files} files`,
                  size: left.reduce((sum, file) => sum + file.input.size, 0),
                },
                question.signal
              );

              if (pay) agreed = true;

              return pay;
            } catch {
              return false;
            } finally {
              withdraw = undefined;
            }
          },
          onFile: (key, outcome) => {
            const known = byKey.get(key);

            settled.add(key);
            if (!known) return;

            const { entry, keep } = known;

            if (outcome.status === "uploaded") {
              if (isPrivateUpload(outcome.uploaded)) {
                failFile(entry, "failed", PRIVATE_RESULT_TEXT, outcome.size);

                return;
              }

              results.set(entry.index, {
                address: outcome.uploaded.address,
                size: outcome.size,
              });
              keep?.(outcome.uploaded.address);

              return;
            }

            const input = batch.find((file) => file.key === key)?.input;

            if (outcome.status === "retained") {
              failFile(entry, "retained", RETAINED_MESSAGE, input?.size);
            } else {
              failFile(
                entry,
                outcome.status === "notUploaded" &&
                  outcome.text === CANCELLED_TEXT
                  ? "cancelled"
                  : "failed",
                outcome.text,
                input?.size
              );
            }
          },
          onPhase: (phase) => {
            if (phase.state === "staging") {
              const file = byKey.get(batch[phase.current - 1]?.key ?? "");

              progress({
                ...(file && { file: file.entry.index }),
                phase: "preparing",
              });
            } else if (phase.state === "storing") {
              progress({
                loaded: Math.floor(
                  (size * Math.min(phase.done, phase.total)) /
                    Math.max(1, phase.total)
                ),
                phase: "uploading",
                total: size,
              });
            } else {
              progress({
                phase:
                  phase.state === "asking"
                    ? "awaitingConfirmation"
                    : phase.state,
              });
            }
          },
        },
        request.signal,
        { answerOnRows: false, app: { identity } }
      );

      failRest("failed", ended.text ?? NOT_UPLOADED_TEXT);
      withdraw?.();

      return answered();
    } finally {
      request.signal.removeEventListener("abort", onAbort);
      reads.uploading = false;
      request.end();
    }
  };

  return {
    handlers: {
      "autonomi.ack": async (params) => {
        const requestId = requestIdOf(params);

        if (requestId === undefined) {
          throw bridgeError(
            "bad-request",
            "autonomi.ack needs the requestId of an upload"
          );
        }

        return { result: await outcomeServices().acknowledge(requestId) };
      },
      "autonomi.antFile": (params) => {
        const address = addressOf(params);
        const { name, size } = antFileOf(params);
        const buffer = ownBuffer(
          encodeManifest(singleFileManifest(name, size, address))
        );

        return { result: buffer, transfer: [buffer] };
      },
      "autonomi.cancel": (params) => {
        const requestId = requestIdOf(params);

        if (requestId === undefined) {
          throw bridgeError(
            "bad-request",
            "autonomi.cancel needs the requestId of a request"
          );
        }

        const request = running.get(requestId);

        if (!request?.stoppable()) return { result: false };

        request.controller.abort();

        return { result: true };
      },
      "autonomi.download": async (params) => {
        refuseWhenOff();

        const address = addressOf(params);
        const requestId = requestIdOf(params);
        const cap = capOf(params, limits.autonomiFileBytes);
        const reads = readsOf(identity);

        if (reads.downloads >= limits.autonomiDownloads) {
          throw bridgeError(
            "busy",
            `an app may download at most ${limits.autonomiDownloads} files from the Autonomi network at a time`
          );
        }
        if (reads.bytes + cap > limits.autonomiInFlightBytes) {
          throw bridgeError(
            "busy",
            `an app's downloads from the Autonomi network may add up to at most ${downloadBoundText(limits.autonomiInFlightBytes)} at a time`
          );
        }

        const request = start(requestId);
        let counted = cap;

        reads.downloads += 1;
        reads.bytes += counted;

        try {
          const bytes = await downloadFromAutonomi(address, {
            maxBytes: cap,
            onProgress: (progress) => {
              if (
                progress.phase === "downloading" &&
                progress.total < counted
              ) {
                reads.bytes -= counted - progress.total;
                counted = progress.total;
              }
              if (requestId !== undefined) {
                send(progressEvent(requestId, progress));
              }
            },
            signal: request.signal,
          });
          const buffer = ownBuffer(bytes);
          const result: AutonomiDownloadResult = {
            bytes: buffer,
            contentType: typeOf(bytes, bytes.byteLength),
            size: bytes.byteLength,
          };

          return { result, transfer: [buffer] };
        } catch (error) {
          throw readError(error);
        } finally {
          reads.downloads -= 1;
          reads.bytes -= counted;
          request.end();
        }
      },
      "autonomi.frame": async (params) => {
        refuseWhenOff();

        const address = addressOf(params);
        const requestId = requestIdOf(params);
        const { at, maxWidth } = frameOptionsOf(params);
        const reads = readsOf(identity);
        const counted = limits.autonomiFrameBytes;

        if (reads.frames > 0) {
          throw bridgeError(
            "busy",
            "an app may read one frame of a video from the Autonomi network at a time"
          );
        }
        if (reads.bytes + counted > limits.autonomiInFlightBytes) {
          throw bridgeError(
            "busy",
            `an app's downloads from the Autonomi network, a frame counted as ${downloadBoundText(counted)}, may add up to at most ${downloadBoundText(limits.autonomiInFlightBytes)} at a time`
          );
        }

        const request = start(requestId);

        reads.frames += 1;
        reads.bytes += counted;

        try {
          const frame = await captureAutonomiFrame(address, {
            at,
            maxWidth,
            onProgress:
              requestId === undefined
                ? undefined
                : (progress) => send(progressEvent(requestId, progress)),
            signal: request.signal,
          });
          const buffer = ownBuffer(frame.bytes);
          const result: AutonomiFrameResult = {
            bytes: buffer,
            contentType: frame.contentType,
            duration: frame.duration,
            height: frame.height,
            width: frame.width,
          };

          return { result, transfer: [buffer] };
        } catch (error) {
          throw frameError(error);
        } finally {
          reads.frames -= 1;
          reads.bytes -= counted;
          request.end();
        }
      },
      "autonomi.head": async (params) => {
        refuseWhenOff();

        const address = addressOf(params);
        const requestId = requestIdOf(params);
        const reads = readsOf(identity);

        if (reads.heads > 0) {
          throw bridgeError(
            "busy",
            "an app may read one file's head from the Autonomi network at a time"
          );
        }

        const request = start(requestId);

        reads.heads += 1;

        try {
          const { head, size } = await readAutonomiHead(address, {
            signal: request.signal,
          });
          const result: AutonomiHeadResult = {
            contentType: typeOf(head, size),
            size,
          };

          return { result };
        } catch (error) {
          throw readError(error);
        } finally {
          reads.heads -= 1;
          request.end();
        }
      },
      "autonomi.outcomes": async () => ({
        result: await outcomeServices().outcomes(),
      }),
      "autonomi.pointer.create": (params) => savePointer(params, false),
      "autonomi.pointer.resolve": async (params) => {
        refuseWhenOff();

        const address = addressOf(params);
        const request = start(requestIdOf(params));

        try {
          const target = await resolvePointerAddress(address, request.signal);

          if (!target) {
            throw bridgeError(
              "not-found",
              "no pointer is on the Autonomi network at that address"
            );
          }

          return { result: { address: target } };
        } catch (error) {
          if (isBridgeError(error)) throw error;
          throw readError(error);
        } finally {
          request.end();
        }
      },
      "autonomi.pointer.update": (params) => savePointer(params, true),
      "autonomi.upload": async (params) => {
        refuseWhenOff();

        if (!uploads) {
          throw bridgeError(
            "unsupported",
            "uploads to the Autonomi network are not available to this app"
          );
        }
        if (!isRecord(params)) {
          throw bridgeError(
            "bad-request",
            "autonomi.upload needs { bytes, file or handle, name }"
          );
        }

        const requestId = requestIdOf(params);
        const name = uploads.fileName(params.name);

        if (!name) {
          throw bridgeError("bad-request", "name is not a usable file name");
        }

        const contentType = contentTypeOf(params.contentType);
        const sent =
          params.bytes === undefined ? undefined : uploadBytesOf(params.bytes);
        const given =
          params.file === undefined ? undefined : uploadFileOf(params.file);
        const ways = [sent, given, params.handle].filter(
          (way) => way !== undefined
        ).length;

        if (ways !== 1) {
          throw bridgeError(
            "bad-request",
            "autonomi.upload needs one of bytes, a file or a handle"
          );
        }
        if (sent) checkUploadSize(sent.byteLength, limits.autonomiUploadBytes);
        if (given) checkUploadSize(given.size, limits.autonomiUploadBytes);

        const reads = readsOf(identity);

        if (reads.uploading) {
          throw bridgeError(
            "busy",
            "an app may upload one file to the Autonomi network at a time"
          );
        }

        let size = sent?.byteLength ?? given?.size ?? 0;
        const keepOutcome = (
          ending: Pick<UploadOutcome, "address" | "failure">
        ): void => {
          if (requestId === undefined) return;

          try {
            uploads.services.recordOutcome?.({
              ...ending,
              at: Date.now(),
              name,
              requestId,
              size,
            });
          } catch (error) {
            console.error("An upload's outcome was not kept", error);
          }
        };
        let agreed = false;
        const request = start(requestId, () => !agreed);
        let notStarted = false;
        let withdraw: (() => void) | undefined;
        let uploadId: string | undefined;
        let lastEvent = "";
        const progress = (
          phase: AutonomiProgressPhase,
          total: number,
          records?: UploadStep["records"]
        ): void => {
          if (requestId === undefined) return;

          const event = uploadEvent(requestId, phase, total, records);
          const said = `${phase} ${event.loaded ?? ""}`;

          if (said !== lastEvent) {
            lastEvent = said;
            send(event);
          }
        };
        const onAbort = (): void => {
          if (!agreed && uploadId !== undefined) cancelUpload(uploadId);
        };

        reads.uploading = true;
        request.signal.addEventListener("abort", onAbort, { once: true });

        try {
          const opened =
            sent || given ? undefined : await uploads.openHandle(params.handle);
          const found =
            opened && (await statForUpload(opened.files, opened.path));

          if (found) {
            await untilAborted(
              whenSyncLoaded(limits.autonomiKnownWaitMs),
              request.signal
            ).catch(() => false);
            if (request.signal.aborted) {
              throw bridgeError("cancelled", UPLOAD_CANCELLED_TEXT);
            }
          }

          const knownAtOnce =
            opened && found && (await knownAddressOf(opened.path, found));

          if (
            !knownAtOnce &&
            isRetainedUpload({
              name,
              path: opened?.path,
              size: found?.size ?? sent?.byteLength ?? given?.size ?? 0,
            })
          ) {
            notStarted = true;
            throw bridgeError("retained", RETAINED_MESSAGE);
          }
          const read =
            opened && found && !knownAtOnce
              ? await readForUpload(
                  opened.files,
                  opened.path,
                  limits.autonomiUploadBytes,
                  found
                )
              : undefined;
          const known =
            knownAtOnce ||
            (read &&
              (await knownAddressOf(
                read.file.path,
                { modified: read.file.mtimeMs, size: read.file.size },
                read.bytes
              )));

          if (known && found) {
            size = found.size;
            keepOutcome({ address: known });

            const result: AutonomiUploadResult = {
              address: known,
              known: true,
              size,
            };

            return { result };
          }

          const input =
            given ??
            new Blob([(sent ?? (read as HandleFile).bytes) as BlobPart], {
              type: contentType,
            });

          size = input.size;

          if (warnsOfLargeUpload(size) && uploads.services.askLargeUpload) {
            const question = new AbortController();
            const goAhead = await untilAborted(
              uploads.services.askLargeUpload(
                { appName: uploads.appName, name, size },
                question.signal
              ),
              request.signal
            ).catch(() => false);

            question.abort();

            if (!goAhead || request.signal.aborted) {
              throw bridgeError("cancelled", UPLOAD_CANCELLED_TEXT);
            }
          }

          if (!getCurrentUser()) {
            progress("connecting-wallet", size);

            try {
              await untilAborted(
                (uploads.services.connectWallet ?? connectWallet)(),
                request.signal
              );
            } catch (error) {
              if (!request.signal.aborted) {
                throw bridgeError("failed", connectFailureText(error));
              }
            }
          }
          if (request.signal.aborted) {
            throw bridgeError("cancelled", UPLOAD_CANCELLED_TEXT);
          }

          const file = { contentType, name };
          const keeps =
            read !== undefined &&
            uploads.services.canKeepRecord?.(read.file.path) !== false;
          const keepRecord =
            keeps && opened && read
              ? keepAddress(
                  fileStateOf(opened.files),
                  { ...file, file: read.file },
                  read.bytes
                )
              : undefined;
          const tracked = uploadTracked(
            input,
            read ? { ...file, path: read.file.path } : file,
            uploads.appName,
            {
              confirm: async (cost) => {
                progress("awaitingConfirmation", size);

                const question = new AbortController();

                withdraw = () => question.abort();

                try {
                  const pay = await uploads.services.askPrice(
                    { appName: uploads.appName, cost, name, size },
                    question.signal
                  );

                  agreed = pay;
                } catch {
                  agreed = false;
                } finally {
                  withdraw = undefined;
                }

                return agreed;
              },
              onStatus: (_text, _cancellable, { records, stage }) =>
                progress(stage, size, records),
            },
            {
              app: {
                identity,
                ...(requestId !== undefined && { requestId }),
              },
              onUploaded: (uploaded) => {
                if (isPrivateUpload(uploaded)) {
                  keepOutcome({
                    failure: { code: "failed", message: PRIVATE_RESULT_TEXT },
                  });

                  return;
                }

                keepOutcome({ address: uploaded.address });
                keepRecord?.(uploaded.address);
              },
            }
          );

          uploadId = tracked.id;

          const outcome = await tracked.outcome;

          withdraw?.();

          return { result: uploadResult(outcome, size) };
        } catch (error) {
          if (isBridgeError(error) && !notStarted) {
            keepOutcome({
              failure: { code: error.bridgeCode, message: error.message },
            });
          }

          throw error;
        } finally {
          request.signal.removeEventListener("abort", onAbort);
          reads.uploading = false;
          request.end();
        }
      },
      "autonomi.uploadFiles": uploadFiles,
    },
    track: start,
  };
};
