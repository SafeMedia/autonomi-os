import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  type FrameRangeResponder,
  frameRangeResponder,
  pipedRange,
} from "utils/apps/autonomiFrameRanges";
import {
  type AutonomiClientLease,
  autonomiDownloadError,
  type AutonomiFileRef,
  type AutonomiProgress,
  downloadFromAutonomi,
  invalidAutonomiAddressError,
  isAutonomiDownloadError,
  leaseAutonomiClient,
  normalizeAutonomiFileRef,
  toAutonomiReadError,
} from "utils/apps/autonomiSource";
import {
  gatewayDataUrl,
  gatewayHead,
  gatewayRange,
  helperAvailable,
  helperFailed,
  isGatewayError,
} from "utils/apps/helperGateway";
import { withBasePath } from "utils/basePath";
import { VIDEO_FALLBACK_MIME_TYPE } from "utils/constants";
import {
  MEDIA_SIGNATURE_BYTES,
  type MediaSignature,
  sniffMedia,
} from "utils/mediaSignature";


type Sdk = typeof AntSdk;

export const AUTONOMI_STREAM_MAX_BYTES = 8 * 1024 ** 3;
export const AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES = 256 * 1024 ** 2;
export const AUTONOMI_VIDEO_OPEN_TIMEOUT_MS = 2 * 60_000;
export const AUTONOMI_VIDEO_DOWNLOAD_TIMEOUT_MS = 30 * 60_000;
export const AUTONOMI_STREAM_CONTROL_TIMEOUT_MS = 5000;
export const AUTONOMI_HEAD_TIMEOUT_MS = 2 * 60_000;
export const AUTONOMI_STREAM_WORKER = "/autonomi-stream-sw.js";
export const AUTONOMI_VIDEO_ERROR_NAME = "AutonomiVideoError";
export const PRIVATE_FILE_NAME = "private-file";

const MIN_FILE_BYTES = 3;

const CANCELLED_MESSAGE = "Opening the video was cancelled";
const READ_CANCELLED_MESSAGE = "Reading the file was cancelled";
const NOT_MEDIA_MESSAGE =
  "The file at that address is not a video or sound file";
const TOO_LARGE_TO_STREAM_MESSAGE = `The video at that address is larger than ${AUTONOMI_STREAM_MAX_BYTES / 1024 ** 3} GB, too large to play here`;
const TOO_LARGE_TO_DOWNLOAD_MESSAGE =
  "This browser can only play that video after downloading all of it, and it is larger than 256 MB";
const NOT_STREAMING_IN_TAB_MESSAGE =
  "Streaming could not start in this tab. Reload the page and try again";

export type AutonomiMediaKind = "audio" | "video";

export type AutonomiVideoProgress =
  | { kind: AutonomiMediaKind; phase: "starting" }
  | { phase: "checking" }
  | (AutonomiProgress & { kind?: AutonomiMediaKind });

export type AutonomiVideo = {
  address?: string;
  close: () => void;
  file?: File;
  mime: string;
  name: string;
  playerType: string;
  size: number;
  src: string;
  streamed: boolean;
};

export type OpenAutonomiVideoOptions = {
  format?: MediaSignature;
  onProgress?: (progress: AutonomiVideoProgress) => void;
  signal?: AbortSignal;
};

export type NotStreamed = "decoder" | "uncontrolled" | "unsupported";

const videoError = (message: string, cause?: unknown): Error =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { name: AUTONOMI_VIDEO_ERROR_NAME }
  );

const cancelledError = (message = CANCELLED_MESSAGE): Error =>
  Object.assign(new Error(message), { name: "AbortError" });

const nameOf = (error: unknown): unknown =>
  typeof error === "object" && error !== null
    ? (error as { name?: unknown }).name
    : undefined;

const codeOf = (error: unknown): unknown =>
  typeof error === "object" && error !== null
    ? (error as { code?: unknown }).code
    : undefined;

export const isAutonomiVideoError = (error: unknown): error is Error =>
  error instanceof Error && error.name === AUTONOMI_VIDEO_ERROR_NAME;

export const openFailureText = (error: unknown): string => {
  if (nameOf(error) === "AbortError") return `${CANCELLED_MESSAGE}.`;

  const message = error instanceof Error ? error.message : "";

  return isAutonomiDownloadError(error) || isAutonomiVideoError(error)
    ? `${message}.`
    : `The video at that address cannot be opened: ${message || "unknown error"}.`;
};

const untilAborted = <T>(
  promise: Promise<T>,
  signal: AbortSignal,
  onLate?: (value: T) => void
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = (): void => {
      settled = true;
      reject(signal.reason as Error);
    };

    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });

    promise
      .then((value) => {
        signal.removeEventListener("abort", onAbort);

        if (settled) {
          onLate?.(value);
        } else {
          settled = true;
          resolve(value);
        }
      })
      .catch((error: Error) => {
        signal.removeEventListener("abort", onAbort);

        if (!settled) {
          settled = true;
          reject(error);
        }
      });
  });

const once = (action: () => void): (() => void) => {
  let done = false;

  return () => {
    if (done) return;

    done = true;

    try {
      action();
    } catch {
      // empty
    }
  };
};

const controlled = (
  serviceWorker: ServiceWorkerContainer,
  isStreamWorker: (worker?: null | ServiceWorker) => boolean,
  signal: AbortSignal
): Promise<boolean> =>
  new Promise((resolve, reject) => {
    const cleanups: (() => void)[] = [];
    const finish = (result: boolean | Error): void => {
      cleanups.forEach((cleanup) => cleanup());

      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const changed = (): void => {
      if (isStreamWorker(serviceWorker.controller)) finish(true);
    };
    const aborted = (): void => finish(signal.reason as Error);
    const timer = setTimeout(
      () => finish(false),
      AUTONOMI_STREAM_CONTROL_TIMEOUT_MS
    );

    serviceWorker.addEventListener("controllerchange", changed);
    signal.addEventListener("abort", aborted, { once: true });
    cleanups.push(
      () => clearTimeout(timer),
      () => serviceWorker.removeEventListener("controllerchange", changed),
      () => signal.removeEventListener("abort", aborted)
    );

    if (signal.aborted) aborted();
    else changed();
  });

export const streamingIn = async (
  sdk: Sdk,
  signal: AbortSignal
): Promise<"stream" | NotStreamed> => {
  const serviceWorker =
    "serviceWorker" in navigator ? navigator.serviceWorker : undefined;

  if (
    !serviceWorker ||
    !sdk.getBrowserCapabilities().operations.media.available
  ) {
    return "unsupported";
  }

  const script = new URL(
    withBasePath(AUTONOMI_STREAM_WORKER),
    window.location.href
  ).href;
  const scope = withBasePath("/");
  const isStreamWorker = (worker?: null | ServiceWorker): boolean =>
    worker?.scriptURL === script;

  if (isStreamWorker(serviceWorker.controller)) return "stream";

  try {
    const scopeUrl = new URL(scope, window.location.origin).href;
    const existing = (
      await untilAborted(serviceWorker.getRegistrations(), signal)
    ).find((registration) => registration.scope === scopeUrl);
    const newest =
      existing?.installing ?? existing?.waiting ?? existing?.active;

    if (newest && !isStreamWorker(newest)) return "unsupported";

    const registration =
      existing && newest
        ? existing
        : await untilAborted(serviceWorker.register(script, { scope }), signal);

    if (isStreamWorker(serviceWorker.controller)) return "stream";
    if (!registration.installing && !registration.waiting) {
      return "uncontrolled";
    }

    return (await controlled(serviceWorker, isStreamWorker, signal))
      ? "stream"
      : "uncontrolled";
  } catch (error) {
    if (signal.aborted) throw error;

    return "unsupported";
  }
};

const addressOf = (file: AutonomiFileRef): string | undefined =>
  typeof file === "string" ? file : undefined;

const fileName = (file: AutonomiFileRef): string =>
  typeof file === "string" ? file : PRIVATE_FILE_NAME;

const fileSize = async (
  client: AntSdk.AutonomiClient,
  file: AutonomiFileRef,
  signal: AbortSignal
): Promise<number> => {
  const reader = await untilAborted(
    client.openFile(file, { signal }),
    signal,
    (late) => late.close()
  );

  try {
    return reader.size;
  } finally {
    try {
      reader.close();
    } catch {
      // empty
    }
  }
};

export type AutonomiHead = {
  head: Uint8Array;
  size: number;
};

const readHead = async (
  client: AntSdk.AutonomiClient,
  file: AutonomiFileRef,
  signal: AbortSignal
): Promise<AutonomiHead> => {
  const reader = await untilAborted(
    client.openFile(file, { signal }),
    signal,
    (late) => late.close()
  );

  try {
    return {
      head: await untilAborted(
        reader.read(0, Math.min(MEDIA_SIGNATURE_BYTES, reader.size), {
          signal,
        }),
        signal
      ),
      size: reader.size,
    };
  } finally {
    try {
      reader.close();
    } catch {
      // empty
    }
  }
};

const tooLargeMessage = (
  size: number,
  format: MediaSignature,
  why: NotStreamed
): string => {
  if (size > AUTONOMI_STREAM_MAX_BYTES) return TOO_LARGE_TO_STREAM_MESSAGE;
  if (format.decoder) {
    return `The file at that address is ${format.description}, which plays here only after downloading all of it, and it is larger than 256 MB`;
  }

  return why === "uncontrolled"
    ? NOT_STREAMING_IN_TAB_MESSAGE
    : TOO_LARGE_TO_DOWNLOAD_MESSAGE;
};

const tooLargeError = (
  size: number,
  format: MediaSignature,
  why: NotStreamed,
  cause?: unknown
): Error =>
  Object.assign(videoError(tooLargeMessage(size, format, why), cause), {
    reason: "too-large",
    size,
  });

const closeMedia = (media: AntSdk.MediaSource): void => {
  try {
    media.close();
  } catch {
    // empty
  }
};

const streamSourceOf = async (
  { client }: AutonomiClientLease,
  file: AutonomiFileRef,
  signal: AbortSignal,
  primePlayback?: boolean
): Promise<AntSdk.MediaSource | undefined> => {
  try {
    return await untilAborted(
      client.createMediaSource(file, {
        ...(primePlayback === undefined ? {} : { primePlayback }),
        scope: withBasePath("/"),
        serviceWorkerUrl: withBasePath(AUTONOMI_STREAM_WORKER),
        signal,
      }),
      signal,
      (late) => late.close()
    );
  } catch (error) {
    if (signal.aborted || codeOf(error) !== "MEDIA_FAILED") throw error;

    return undefined;
  }
};

const mediaSourceOf = async (
  lease: AutonomiClientLease,
  file: AutonomiFileRef,
  signal: AbortSignal
): Promise<AntSdk.MediaSource | undefined> => {
  const media = await streamSourceOf(lease, file, signal, true);

  if (media) {
    if (media.file.size > AUTONOMI_STREAM_MAX_BYTES) {
      closeMedia(media);

      throw videoError(TOO_LARGE_TO_STREAM_MESSAGE);
    }

    return media;
  }

  const size = await fileSize(lease.client, file, signal);

  if (size > AUTONOMI_STREAM_MAX_BYTES) {
    throw videoError(TOO_LARGE_TO_STREAM_MESSAGE);
  }
  if (size < MIN_FILE_BYTES) throw videoError(NOT_MEDIA_MESSAGE);

  return undefined;
};

const streamHead = async (
  url: string,
  signal: AbortSignal
): Promise<Uint8Array | undefined> => {
  const response = await fetch(url, {
    cache: "no-store",
    headers: { Range: `bytes=0-${MEDIA_SIGNATURE_BYTES - 1}` },
    signal,
  });

  return response.status === 206
    ? new Uint8Array(await response.arrayBuffer())
    : undefined;
};

const workerAnswers = async (
  url: string,
  signal: AbortSignal
): Promise<boolean> =>
  (
    await fetch(url, {
      cache: "no-store",
      headers: { Range: "bytes=0-0" },
      method: "HEAD",
      signal,
    })
  ).status === 206;

const servedFormat = async (
  url: string,
  given: MediaSignature | undefined,
  signal: AbortSignal
): Promise<{ format?: MediaSignature } | undefined> => {
  if (given) {
    return (await workerAnswers(url, signal)) ? { format: given } : undefined;
  }

  const head = await streamHead(url, signal);

  return head && { format: sniffMedia(head) };
};

const letGoOf = (
  stream: AntSdk.MediaSource,
  lease: AutonomiClientLease
): (() => void) =>
  once(() => {
    try {
      stream.close();
    } finally {
      lease.release();
    }
  });

const mediaKind = (format: MediaSignature): AutonomiMediaKind =>
  format.kind === "audio" ? "audio" : "video";

const playable = (format?: MediaSignature): MediaSignature => {
  if (format?.kind === "audio" || format?.kind === "video") return format;

  throw videoError(
    format
      ? `The file at that address is ${format.description}, not a video`
      : NOT_MEDIA_MESSAGE
  );
};

const playerTypeOf = ({
  browserType,
  decoder,
  kind,
}: MediaSignature): string =>
  decoder || kind === "audio" ? VIDEO_FALLBACK_MIME_TYPE : browserType;

const displayName = (file: AutonomiFileRef, { ext }: MediaSignature): string =>
  typeof file === "string"
    ? `${file.slice(0, 8)}…${file.slice(-8)}${ext}`
    : `${PRIVATE_FILE_NAME}${ext}`;

const typedStreamUrl = (url: string, type: string, name: string): string => {
  const typed = new URL(url);

  typed.searchParams.set("type", type);
  typed.searchParams.set("name", name);

  return typed.href;
};

const wholeFileVideo = (
  file: AutonomiFileRef,
  format: MediaSignature,
  bytes: Uint8Array
): AutonomiVideo => {
  const whole = new File(
    [bytes as BlobPart],
    `${fileName(file)}${format.ext}`,
    {
      type: format.browserType,
    }
  );
  const src = URL.createObjectURL(whole);

  return {
    address: addressOf(file),
    close: once(() => URL.revokeObjectURL(src)),
    file: whole,
    mime: format.browserType,
    name: displayName(file, format),
    playerType: playerTypeOf(format),
    size: whole.size,
    src,
    streamed: false,
  };
};

const streamedVideo = (
  file: AutonomiFileRef,
  format: MediaSignature,
  stream: AntSdk.MediaSource,
  close: () => void
): AutonomiVideo => ({
  address: addressOf(file),
  close,
  mime: format.browserType,
  name: displayName(file, format),
  playerType: playerTypeOf(format),
  size: stream.file.size,
  src: typedStreamUrl(
    stream.url,
    format.browserType,
    `${fileName(file)}${format.ext}`
  ),
  streamed: true,
});

const downloadWhole = async (
  file: AutonomiFileRef,
  format: MediaSignature,
  why: NotStreamed,
  signal: AbortSignal,
  report: (progress: AutonomiVideoProgress) => void
): Promise<AutonomiVideo> => {
  let bytes: Uint8Array;

  try {
    bytes = await downloadFromAutonomi(file, {
      maxBytes: AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES,
      onProgress: (progress) => {
        if (progress.phase === "downloading") {
          report({ ...progress, kind: mediaKind(format) });
        }
      },
      signal,
      timeoutMs: AUTONOMI_VIDEO_DOWNLOAD_TIMEOUT_MS,
    });
  } catch (error) {
    if (isAutonomiDownloadError(error) && error.reason === "too-large") {
      const { size } = error as { size?: unknown };

      throw tooLargeError(
        typeof size === "number" ? size : AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES,
        format,
        why,
        error
      );
    }

    throw error;
  }

  report({ kind: mediaKind(format), phase: "starting" });

  return wholeFileVideo(file, format, bytes);
};

const helperReadError = (error: unknown): Error =>
  isGatewayError(error) && error.reason === "not-found"
    ? autonomiDownloadError("not-found", error)
    : autonomiDownloadError("timeout", error);

const headThroughHelper = async (
  address: string,
  signal: AbortSignal,
  { bytes = MEDIA_SIGNATURE_BYTES }: { bytes?: number } = {}
): Promise<AutonomiHead | undefined> => {
  try {
    const { size } = await gatewayHead(address, signal);
    const head =
      bytes > 0
        ? await gatewayRange(address, 0, Math.min(bytes, size), signal)
        : new Uint8Array(0);

    return { head, size };
  } catch (error) {
    if (signal.aborted) throw error;
    if (helperFailed(error)) return undefined;
    if (isGatewayError(error)) throw helperReadError(error);

    throw error;
  }
};

const helperVideo = (
  address: string,
  format: MediaSignature,
  size: number
): AutonomiVideo => ({
  address,
  close: () => {
    // empty
  },
  mime: format.browserType,
  name: displayName(address, format),
  playerType: playerTypeOf(format),
  size,
  src: gatewayDataUrl(address, {
    name: `${address}${format.ext}`,
    type: format.browserType,
  }),
  streamed: true,
});

const openThroughHelper = async (
  address: string,
  given: MediaSignature | undefined,
  report: (progress: AutonomiVideoProgress) => void,
  signal: AbortSignal
): Promise<AutonomiVideo | undefined> => {
  report({ phase: "locating" });

  const read = await headThroughHelper(address, signal, {
    bytes: given ? 0 : MEDIA_SIGNATURE_BYTES,
  });

  if (!read) return undefined;

  report({ phase: "checking" });

  const known = playable(given ?? sniffMedia(read.head));

  if (!known.decoder && read.size <= AUTONOMI_STREAM_MAX_BYTES) {
    report({ kind: mediaKind(known), phase: "starting" });

    return helperVideo(address, known, read.size);
  }
  if (read.size > AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES) {
    throw tooLargeError(read.size, known, "decoder");
  }

  return downloadWhole(address, known, "decoder", signal, report);
};

export const openAutonomiVideo = async (
  file: AutonomiFileRef,
  { format, onProgress, signal }: OpenAutonomiVideoOptions = {}
): Promise<AutonomiVideo> => {
  const normalized = normalizeAutonomiFileRef(file);

  if (!normalized) throw invalidAutonomiAddressError();
  if (signal?.aborted) throw cancelledError();

  const given =
    format?.kind === "audio" || format?.kind === "video" ? format : undefined;

  const operation = new AbortController();
  const timedOut = Object.assign(new Error("timed out"), {
    name: "TimeoutError",
  });
  const timer = setTimeout(
    () => operation.abort(timedOut),
    AUTONOMI_VIDEO_OPEN_TIMEOUT_MS
  );
  const onCancel = (): void => operation.abort(cancelledError());
  const report = (progress: AutonomiVideoProgress): void => {
    try {
      onProgress?.(progress);
    } catch {
      // empty
    }
  };
  let lease: AutonomiClientLease | undefined;
  let client: AntSdk.AutonomiClient | undefined;
  let media: AntSdk.MediaSource | undefined;

  signal?.addEventListener("abort", onCancel, { once: true });

  try {
    if (typeof normalized === "string" && (await helperAvailable())) {
      const video = await openThroughHelper(
        normalized,
        given,
        report,
        operation.signal
      );

      if (video) return video;
    }

    report({ phase: "connecting" });
    lease = await leaseAutonomiClient({ signal: operation.signal });
    ({ client } = lease);

    let why = await streamingIn(lease.sdk, operation.signal);
    let known: MediaSignature | undefined;

    if (why === "stream") {
      report({ phase: "locating" });
      media = await mediaSourceOf(lease, normalized, operation.signal);

      if (media) {
        report({ phase: "checking" });

        const served = await servedFormat(media.url, given, operation.signal);

        if (served) {
          known = playable(served.format);

          if (!known.decoder) {
            report({ kind: mediaKind(known), phase: "starting" });

            const stream = media;
            const held = lease;

            media = undefined;
            lease = undefined;

            return streamedVideo(
              normalized,
              known,
              stream,
              letGoOf(stream, held)
            );
          }
          if (media.file.size > AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES) {
            throw tooLargeError(media.file.size, known, "decoder");
          }
        }

        media.close();
        media = undefined;
      }

      why = known ? "decoder" : "uncontrolled";
    }

    if (!known && given) {
      report({ phase: "locating" });
      known = given;
    } else if (!known) {
      report({ phase: "locating" });

      const { head, size } = await readHead(
        lease.client,
        normalized,
        operation.signal
      );

      report({ phase: "checking" });
      known = playable(sniffMedia(head));

      if (size > AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES) {
        throw tooLargeError(size, known, why);
      }
    }

    lease.release();
    lease = undefined;
    clearTimeout(timer);

    return await downloadWhole(
      normalized,
      known,
      why,
      operation.signal,
      report
    );
  } catch (error) {
    try {
      media?.close();
    } catch {
      // empty
    }

    lease?.release();

    if (operation.signal.aborted) {
      throw operation.signal.reason === timedOut
        ? autonomiDownloadError("timeout", error)
        : cancelledError();
    }
    if (nameOf(error) === "AbortError") throw cancelledError();
    if (isAutonomiDownloadError(error) || isAutonomiVideoError(error)) {
      throw error;
    }

    throw toAutonomiReadError(error, client);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCancel);
  }
};

export type AutonomiStream = {
  close: () => void;
  head: Uint8Array;
  play: (format: MediaSignature) => AutonomiVideo;
  size: number;
};

export const openAutonomiStream = async (
  file: AutonomiFileRef,
  { signal }: { signal?: AbortSignal } = {}
): Promise<AutonomiStream | undefined> => {
  const normalized = normalizeAutonomiFileRef(file);

  if (!normalized) throw invalidAutonomiAddressError();
  if (signal?.aborted) throw cancelledError();

  const operation = new AbortController();
  const timedOut = Object.assign(new Error("timed out"), {
    name: "TimeoutError",
  });
  const timer = setTimeout(
    () => operation.abort(timedOut),
    AUTONOMI_VIDEO_OPEN_TIMEOUT_MS
  );
  const onCancel = (): void => operation.abort(cancelledError());
  let lease: AutonomiClientLease | undefined;
  let media: AntSdk.MediaSource | undefined;

  signal?.addEventListener("abort", onCancel, { once: true });

  try {
    if (typeof normalized === "string" && (await helperAvailable())) {
      const read = await headThroughHelper(normalized, operation.signal);

      if (read && read.size <= AUTONOMI_STREAM_MAX_BYTES) {
        const address = normalized;

        return {
          close: () => {
            // empty
          },
          head: read.head,
          play: (format) => helperVideo(address, playable(format), read.size),
          size: read.size,
        };
      }
      if (read) return undefined;
    }

    lease = await leaseAutonomiClient({ signal: operation.signal });

    if ((await streamingIn(lease.sdk, operation.signal)) !== "stream") {
      return undefined;
    }

    media = await streamSourceOf(lease, normalized, operation.signal);

    if (!media || media.file.size > AUTONOMI_STREAM_MAX_BYTES) return undefined;

    const head = await streamHead(media.url, operation.signal);

    if (!head) return undefined;

    const stream = media;
    const letGo = letGoOf(stream, lease);
    let played = false;

    media = undefined;
    lease = undefined;

    return {
      close: () => {
        if (!played) letGo();
      },
      head,
      play: (format) => {
        const known = playable(format);

        played = true;

        return streamedVideo(normalized, known, stream, letGo);
      },
      size: stream.file.size,
    };
  } catch (error) {
    if (operation.signal.aborted) {
      throw operation.signal.reason === timedOut
        ? autonomiDownloadError("timeout", error)
        : cancelledError();
    }
    if (nameOf(error) === "AbortError") throw cancelledError();
    if (isAutonomiDownloadError(error)) throw error;

    throw toAutonomiReadError(error, lease?.client);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCancel);

    try {
      media?.close();
    } catch {
      // empty
    }

    lease?.release();
  }
};

export const autonomiVideoFromBytes = (
  file: AutonomiFileRef,
  bytes: Uint8Array
): AutonomiVideo => {
  const normalized = normalizeAutonomiFileRef(file);

  if (!normalized) throw invalidAutonomiAddressError();

  return wholeFileVideo(
    normalized,
    playable(sniffMedia(bytes.subarray(0, MEDIA_SIGNATURE_BYTES))),
    bytes
  );
};

export const readAutonomiHead = async (
  file: AutonomiFileRef,
  { signal }: { signal?: AbortSignal } = {}
): Promise<AutonomiHead> => {
  const normalized = normalizeAutonomiFileRef(file);

  if (!normalized) throw invalidAutonomiAddressError();
  if (signal?.aborted) throw cancelledError(READ_CANCELLED_MESSAGE);

  const operation = new AbortController();
  const timedOut = Object.assign(new Error("timed out"), {
    name: "TimeoutError",
  });
  const timer = setTimeout(
    () => operation.abort(timedOut),
    AUTONOMI_HEAD_TIMEOUT_MS
  );
  const onCancel = (): void =>
    operation.abort(cancelledError(READ_CANCELLED_MESSAGE));
  let lease: AutonomiClientLease | undefined;

  signal?.addEventListener("abort", onCancel, { once: true });

  try {
    if (typeof normalized === "string" && (await helperAvailable())) {
      const read = await headThroughHelper(normalized, operation.signal);

      if (read) return read;
    }

    lease = await leaseAutonomiClient({ signal: operation.signal });

    return await readHead(lease.client, normalized, operation.signal);
  } catch (error) {
    if (operation.signal.aborted) {
      throw operation.signal.reason === timedOut
        ? autonomiDownloadError("timeout", error)
        : cancelledError(READ_CANCELLED_MESSAGE);
    }
    if (isAutonomiDownloadError(error)) throw error;

    throw toAutonomiReadError(error, lease?.client);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCancel);
    lease?.release();
  }
};

export const AUTONOMI_FRAME_TIMEOUT_MS = 60_000;
export const AUTONOMI_FRAME_DEFAULT_AT = 0.5;
export const AUTONOMI_FRAME_DEFAULT_MAX_WIDTH = 640;
export const AUTONOMI_FRAME_MAX_WIDTH = 1920;
export const AUTONOMI_FRAME_QUALITY = 0.82;
export const AUTONOMI_FRAME_END_MARGIN_SECONDS = 0.1;
export const AUTONOMI_FRAME_SETTLE_MS = 300;
export const AUTONOMI_FRAME_ERROR_NAME = "AutonomiFrameError";

const FRAME_CANCELLED_MESSAGE = "Reading the frame was cancelled";
const FRAME_TOO_LARGE_MESSAGE = `The video at that address is larger than ${AUTONOMI_STREAM_MAX_BYTES / 1024 ** 3} GB, too large to read a frame of here`;
const FRAME_NOT_VIDEO_MESSAGE = "The file at that address is not a video";
const FRAME_UNDECODABLE_MESSAGE =
  "No frame could be decoded from the file at that address";
const FRAME_NOT_STREAMED_MESSAGE =
  "This browser cannot stream from the Autonomi network here, so no frame can be read";
const MEDIA_ERR_NETWORK = 2;
const HAVE_CURRENT_DATA = 2;

export type AutonomiFrameFailure =
  "not-streamed" | "not-video" | "too-large" | "undecodable";

export type AutonomiFrameError = Error & {
  reason: AutonomiFrameFailure;
  size?: number;
};

export type AutonomiFrame = {
  bytes: Uint8Array;
  contentType: "image/jpeg";
  duration: number;
  height: number;
  width: number;
};

export type CaptureAutonomiFrameOptions = {
  at?: number;
  element?: HTMLVideoElement;
  maxWidth?: number;
  onProgress?: (progress: AutonomiProgress) => void;
  signal?: AbortSignal;
};

const frameFailure = (
  reason: AutonomiFrameFailure,
  message: string,
  { cause, size }: { cause?: unknown; size?: number } = {}
): AutonomiFrameError =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { name: AUTONOMI_FRAME_ERROR_NAME, reason },
    size === undefined ? {} : { size }
  );

export const isAutonomiFrameError = (
  error: unknown
): error is AutonomiFrameError =>
  error instanceof Error && error.name === AUTONOMI_FRAME_ERROR_NAME;

export const isFrameAt = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 1;

export const isFrameWidth = (value: unknown): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 1 &&
  (value as number) <= AUTONOMI_FRAME_MAX_WIDTH;

const notStreamedError = (why: NotStreamed): AutonomiFrameError =>
  frameFailure(
    "not-streamed",
    why === "uncontrolled"
      ? NOT_STREAMING_IN_TAB_MESSAGE
      : FRAME_NOT_STREAMED_MESSAGE
  );

const frameHeadOf = async (
  client: AntSdk.AutonomiClient,
  file: AutonomiFileRef,
  signal: AbortSignal
): Promise<AutonomiHead> => {
  const reader = await untilAborted(
    client.openFile(file, { signal }),
    signal,
    (late) => late.close()
  );

  try {
    const { size } = reader;

    if (size > AUTONOMI_STREAM_MAX_BYTES) {
      throw frameFailure("too-large", FRAME_TOO_LARGE_MESSAGE, { size });
    }
    if (size < MIN_FILE_BYTES) {
      throw frameFailure("not-video", FRAME_NOT_VIDEO_MESSAGE);
    }

    return {
      head: await untilAborted(
        pipedRange(reader, 0, Math.min(MEDIA_SIGNATURE_BYTES, size), signal),
        signal
      ),
      size,
    };
  } finally {
    try {
      reader.close();
    } catch {
      // empty
    }
  }
};

const framedFormat = (format?: MediaSignature): MediaSignature => {
  if (format?.kind !== "video") {
    throw frameFailure(
      "not-video",
      format
        ? `The file at that address is ${format.description}, not a video`
        : FRAME_NOT_VIDEO_MESSAGE
    );
  }
  if (format.decoder) {
    throw frameFailure("undecodable", FRAME_UNDECODABLE_MESSAGE);
  }

  return format;
};

const elementFailure = (element: HTMLVideoElement): Error =>
  element.error?.code === MEDIA_ERR_NETWORK
    ? autonomiDownloadError("failed")
    : frameFailure("undecodable", FRAME_UNDECODABLE_MESSAGE);

const elementEvent = (
  element: HTMLVideoElement,
  types: readonly string[],
  signal: AbortSignal,
  start: () => void
): Promise<void> =>
  new Promise((resolve, reject) => {
    const cleanups: (() => void)[] = [];
    let done = false;
    const finish = (error?: Error): void => {
      if (done) return;

      done = true;
      cleanups.forEach((cleanup) => cleanup());

      if (error) reject(error);
      else resolve();
    };
    const listen = (
      target: EventTarget,
      type: string,
      listener: () => void
    ): void => {
      target.addEventListener(type, listener);
      cleanups.push(() => target.removeEventListener(type, listener));
    };

    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }

    types.forEach((type) => listen(element, type, () => finish()));
    listen(element, "error", () => finish(elementFailure(element)));
    listen(signal, "abort", () => finish(signal.reason as Error));
    start();
  });

const frameDecoded = (
  element: HTMLVideoElement,
  signal: AbortSignal
): Promise<void> =>
  new Promise((resolve, reject) => {
    const cleanups: (() => void)[] = [];
    let done = false;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: Error): void => {
      if (done) return;

      done = true;
      cleanups.forEach((cleanup) => cleanup());

      if (error) reject(error);
      else resolve();
    };
    const callsBack = "requestVideoFrameCallback" in element;
    const hasData = (): boolean => element.readyState >= HAVE_CURRENT_DATA;
    const onData = (): void => {
      if (!hasData()) return;
      if (!callsBack) {
        finish();
      } else if (settle === undefined) {
        settle = setTimeout(() => finish(), AUTONOMI_FRAME_SETTLE_MS);
      }
    };
    const onError = (): void => finish(elementFailure(element));
    const onAbort = (): void => finish(signal.reason as Error);

    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }

    ["canplay", "loadeddata", "timeupdate"].forEach((type) => {
      element.addEventListener(type, onData);
      cleanups.push(() => element.removeEventListener(type, onData));
    });
    element.addEventListener("error", onError);
    signal.addEventListener("abort", onAbort, { once: true });
    cleanups.push(
      () => element.removeEventListener("error", onError),
      () => signal.removeEventListener("abort", onAbort),
      () => clearTimeout(settle)
    );

    if (callsBack) {
      const handle = element.requestVideoFrameCallback(() => finish());

      cleanups.push(() => element.cancelVideoFrameCallback(handle));
    }

    onData();
  });

const frameTime = (duration: number, at: number): number =>
  Math.max(
    0,
    Math.min(duration * at, duration - AUTONOMI_FRAME_END_MARGIN_SECONDS)
  );

const jpegOf = (canvas: HTMLCanvasElement): Promise<Blob | undefined> =>
  new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob?.type === "image/jpeg" ? blob : undefined),
      "image/jpeg",
      AUTONOMI_FRAME_QUALITY
    );
  });

const pictureOf = async (
  element: HTMLVideoElement,
  maxWidth: number
): Promise<Pick<AutonomiFrame, "bytes" | "height" | "width">> => {
  const { videoHeight, videoWidth } = element;

  if (!(videoWidth > 0 && videoHeight > 0)) {
    throw frameFailure("undecodable", FRAME_UNDECODABLE_MESSAGE);
  }

  const scale = Math.min(1, maxWidth / Math.max(videoWidth, videoHeight));
  const width = Math.max(1, Math.round(videoWidth * scale));
  const height = Math.max(1, Math.round(videoHeight * scale));
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");

    context?.drawImage(element, 0, 0, width, height);

    const jpeg = context ? await jpegOf(canvas) : undefined;

    if (!jpeg) throw frameFailure("undecodable", FRAME_UNDECODABLE_MESSAGE);

    return { bytes: new Uint8Array(await jpeg.arrayBuffer()), height, width };
  } catch (error) {
    throw isAutonomiFrameError(error)
      ? error
      : frameFailure("undecodable", FRAME_UNDECODABLE_MESSAGE, {
          cause: error,
        });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

const frameOf = async (
  element: HTMLVideoElement,
  src: string,
  { at, maxWidth }: { at: number; maxWidth: number },
  signal: AbortSignal
): Promise<AutonomiFrame> => {
  Object.assign(element, {
    crossOrigin: "anonymous",
    muted: true,
    playsInline: true,
    preload: "metadata",
  });
  element.setAttribute("playsinline", "");

  await elementEvent(element, ["loadedmetadata"], signal, () =>
    element.setAttribute("src", src)
  );

  const { duration } = element;
  const known = Number.isFinite(duration) && duration > 0;

  if (known) {
    await elementEvent(element, ["seeked"], signal, () =>
      Object.assign(element, { currentTime: frameTime(duration, at) })
    );
  } else if (element.readyState < HAVE_CURRENT_DATA) {
    await elementEvent(element, ["loadeddata"], signal, () =>
      Object.assign(element, { preload: "auto" })
    );
  }

  await frameDecoded(element, signal);

  return {
    ...(await untilAborted(pictureOf(element, maxWidth), signal)),
    contentType: "image/jpeg",
    duration: known ? duration : 0,
  };
};

const releaseElement = (element: HTMLVideoElement): void => {
  try {
    element.removeAttribute("src");
    element.load();
  } catch {
    // empty
  }
};

export const captureAutonomiFrame = async (
  file: AutonomiFileRef,
  {
    at = AUTONOMI_FRAME_DEFAULT_AT,
    element,
    maxWidth = AUTONOMI_FRAME_DEFAULT_MAX_WIDTH,
    onProgress,
    signal,
  }: CaptureAutonomiFrameOptions = {}
): Promise<AutonomiFrame> => {
  const normalized = normalizeAutonomiFileRef(file);

  if (!normalized) throw invalidAutonomiAddressError();
  if (!isFrameAt(at)) throw new TypeError("at must be a number from 0 to 1");
  if (!isFrameWidth(maxWidth)) {
    throw new TypeError(
      `maxWidth must be a whole number from 1 to ${AUTONOMI_FRAME_MAX_WIDTH}`
    );
  }
  if (signal?.aborted) throw cancelledError(FRAME_CANCELLED_MESSAGE);

  const operation = new AbortController();
  const timedOut = Object.assign(new Error("timed out"), {
    name: "TimeoutError",
  });
  const timer = setTimeout(
    () => operation.abort(timedOut),
    AUTONOMI_FRAME_TIMEOUT_MS
  );
  const onCancel = (): void =>
    operation.abort(cancelledError(FRAME_CANCELLED_MESSAGE));
  const report = (progress: AutonomiProgress): void => {
    try {
      onProgress?.(progress);
    } catch {
      // empty
    }
  };
  let lease: AutonomiClientLease | undefined;
  let stream: FrameRangeResponder | undefined;
  let video: HTMLVideoElement | undefined;

  signal?.addEventListener("abort", onCancel, { once: true });

  try {
    if (typeof normalized === "string" && (await helperAvailable())) {
      report({ phase: "locating" });

      const read = await headThroughHelper(normalized, operation.signal);

      if (read) {
        const format = framedFormat(sniffMedia(read.head));

        video = element ?? document.createElement("video");

        return await frameOf(
          video,
          gatewayDataUrl(normalized, { type: format.browserType }),
          { at, maxWidth },
          operation.signal
        );
      }
    }

    report({ phase: "connecting" });
    lease = await leaseAutonomiClient({ signal: operation.signal });

    const why = await streamingIn(lease.sdk, operation.signal);

    if (why !== "stream") throw notStreamedError(why);

    report({ phase: "locating" });

    const { head, size } = await frameHeadOf(
      lease.client,
      normalized,
      operation.signal
    );
    const format = framedFormat(sniffMedia(head));
    const limits = lease.sdk.SDK_LIMITS;

    stream = frameRangeResponder(lease.client, {
      contentType: format.browserType,
      file: normalized,
      maxRangeBytes: limits.maxRangeBytes,
      name: `${fileName(normalized)}${format.ext}`,
      primeHeadBytes: limits.mediaPrimeHeadBytes,
      primeTailBytes: limits.mediaPrimeTailBytes,
      size,
    });

    if (!(await workerAnswers(stream.url, operation.signal))) {
      throw notStreamedError("uncontrolled");
    }

    stream.prime();
    video = element ?? document.createElement("video");

    return await frameOf(video, stream.url, { at, maxWidth }, operation.signal);
  } catch (error) {
    if (operation.signal.aborted) {
      throw operation.signal.reason === timedOut
        ? autonomiDownloadError("timeout", error)
        : cancelledError(FRAME_CANCELLED_MESSAGE);
    }
    if (nameOf(error) === "AbortError") {
      throw cancelledError(FRAME_CANCELLED_MESSAGE);
    }
    if (isAutonomiDownloadError(error) || isAutonomiFrameError(error)) {
      throw error;
    }

    throw toAutonomiReadError(error, lease?.client);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCancel);
    if (video) releaseElement(video);
    stream?.close();
    lease?.release();
  }
};
