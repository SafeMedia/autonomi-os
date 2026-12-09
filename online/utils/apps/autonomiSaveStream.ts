import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  AUTONOMI_RANGE_ASK,
  AUTONOMI_STREAM_AWAKE_MESSAGE,
  AUTONOMI_STREAM_AWAKE_MS,
} from "utils/apps/autonomiFrameRanges";
import { streamingIn } from "utils/apps/autonomiMedia";
import {
  type AutonomiClientLease,
  autonomiDownloadError,
  invalidAutonomiAddressError,
  isAutonomiDownloadError,
  leaseAutonomiClient,
  normalizeAutonomiAddress,
  toAutonomiReadError,
} from "utils/apps/autonomiSource";
import {
  gatewayDataUrl,
  gatewayHead,
  helperAvailable,
  helperFailed,
  isGatewayError,
} from "utils/apps/helperGateway";
import { withBasePath } from "utils/basePath";


export const SAVE_STREAM_FIRST_ASK_MS = 30_000;
export const SAVE_STREAM_IDLE_MS = 2 * 60_000;
export const SAVE_STREAM_OPEN_TIMEOUT_MS = 2 * 60_000;
export const SAVE_STREAM_ERROR_NAME = "AutonomiSaveError";

export const NOT_STREAMING_MESSAGE =
  "This page cannot stream a download from the Autonomi network: reload the OS once and try again";
export const UNSUPPORTED_MESSAGE =
  "This browser cannot stream a download from the Autonomi network";
export const NOT_STARTED_MESSAGE =
  "The browser did not start the download; if Autonomi OS is open in another tab, close that tab and try again";
export const STOPPED_MESSAGE =
  "The browser asked for no more of the file for two minutes, so the download was given up (a download cancelled in the browser ends this way)";
export const CANCELLED_MESSAGE = "The download was cancelled";
const OUTSIDE_MESSAGE = "The stream worker asked for a range outside the file";
const SHORT_MESSAGE =
  "The file ended before the range the stream worker asked for";
const DEFAULT_CONTENT_TYPE = "application/octet-stream";
const STREAM_PATH = "__autonomi_stream";

export const sizeMessage = (found: number, listed: number): string =>
  `The file at that address is ${found.toLocaleString("en-US")} bytes, not the ${listed.toLocaleString("en-US")} bytes listed`;

export type SaveStreamOptions = {
  contentType?: string;
  firstAskMs?: number;
  idleMs?: number;
  name: string;
  onProgress?: (served: number) => void;
  signal?: AbortSignal;
  size: number;
};

export type AutonomiSaveStream = {
  close: () => void;
  served: Promise<void>;
  size: number;
  start: () => void;
  url: string;
};

type RangeAsk = {
  length?: unknown;
  sessionId?: unknown;
  start?: unknown;
  type: typeof AUTONOMI_RANGE_ASK;
};

type Source = {
  at: number;
  parts: Uint8Array[];
  partsLength: number;
  reader: ReadableStreamDefaultReader<Uint8Array>;
};

const saveError = (message: string, cause?: unknown): Error =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { name: SAVE_STREAM_ERROR_NAME }
  );

const cancelledError = (): Error =>
  Object.assign(new Error(CANCELLED_MESSAGE), { name: "AbortError" });

export const isAutonomiSaveError = (error: unknown): error is Error =>
  error instanceof Error && error.name === SAVE_STREAM_ERROR_NAME;

const isRangeAsk = (data: unknown): data is RangeAsk =>
  typeof data === "object" &&
  data !== null &&
  (data as { type?: unknown }).type === AUTONOMI_RANGE_ASK;

const newSession = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");

const failureText = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message
    : "The range of the file could not be read";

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

        if (settled) onLate?.(value);
        else {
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

const closeReader = (reader: AntSdk.PublicFileReader): void => {
  try {
    reader.close();
  } catch {
    // empty
  }
};

const serve = (
  lease: AutonomiClientLease,
  reader: AntSdk.PublicFileReader,
  {
    contentType = DEFAULT_CONTENT_TYPE,
    firstAskMs = SAVE_STREAM_FIRST_ASK_MS,
    idleMs = SAVE_STREAM_IDLE_MS,
    name,
    onProgress,
    size,
  }: SaveStreamOptions
): AutonomiSaveStream => {
  const { serviceWorker } = navigator;
  const session = newSession();
  const url = new URL(
    `${STREAM_PATH}/${session}/file`,
    new URL(withBasePath("/"), window.location.origin)
  );
  const stop = new AbortController();
  let settle: { reject: (error: Error) => void; resolve: () => void };
  const served = new Promise<void>((resolve, reject) => {
    settle = { reject, resolve };
  });
  let answering = Promise.resolve();
  let source: Source | undefined;
  let handed = 0;
  let ended = false;
  let frame: HTMLIFrameElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  url.searchParams.set("size", String(size));
  url.searchParams.set("type", contentType);
  url.searchParams.set("name", name);
  served.catch(() => {
    // empty
  });

  const report = (bytes: number): void => {
    try {
      onProgress?.(bytes);
    } catch {
      // empty
    }
  };

  const keepAwake = setInterval(() => {
    try {
      serviceWorker.controller?.postMessage(AUTONOMI_STREAM_AWAKE_MESSAGE);
    } catch {
      // empty
    }
  }, AUTONOMI_STREAM_AWAKE_MS);

  const letGo = (): void => {
    ended = true;
    clearInterval(keepAwake);
    if (timer !== undefined) clearTimeout(timer);
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    serviceWorker.removeEventListener("message", onMessage);
    stop.abort(cancelledError());
    source?.reader.cancel().catch(() => {
      // empty
    });
    source = undefined;
    closeReader(reader);
    lease.release();
    frame?.remove();
    frame = undefined;
  };

  const fail = (error: Error): void => {
    if (ended) return;

    letGo();
    settle.reject(error);
  };

  const finish = (): void => {
    if (ended) return;

    letGo();
    settle.resolve();
  };

  const expect = (ms: number, message: string): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => fail(saveError(message)), ms);
  };

  const sourceAt = async (start: number): Promise<Source> => {
    if (source && source.at === start) return source;

    await source?.reader.cancel().catch(() => {
      // empty
    });
    source = {
      at: start,
      parts: [],
      partsLength: 0,
      reader: reader.stream({ signal: stop.signal, start }).getReader(),
    };

    return source;
  };

  const bytesFor = async (
    start: number,
    length: number
  ): Promise<Uint8Array> => {
    const from = await sourceAt(start);

    while (from.partsLength < length) {
      // eslint-disable-next-line no-await-in-loop
      const { done, value } = await from.reader.read();

      if (done) throw saveError(SHORT_MESSAGE);

      from.parts.push(value);
      from.partsLength += value.byteLength;
    }

    const block = new Uint8Array(length);
    let filled = 0;

    while (filled < length) {
      const [part] = from.parts;
      const take = Math.min(part.byteLength, length - filled);

      block.set(part.subarray(0, take), filled);
      filled += take;
      if (take === part.byteLength) from.parts.shift();
      else from.parts[0] = part.subarray(take);
    }

    from.partsLength -= length;
    from.at = start + length;

    return block;
  };

  const answer = async (
    port: MessagePort,
    { length, start }: RangeAsk
  ): Promise<void> => {
    if (ended) return;

    try {
      if (
        typeof start !== "number" ||
        typeof length !== "number" ||
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(length) ||
        start < 0 ||
        length < 0 ||
        start + length > size
      ) {
        throw saveError(OUTSIDE_MESSAGE);
      }

      const block = await bytesFor(start, length);

      if (ended) return;

      port.postMessage({ bytes: block.buffer, ok: true }, [block.buffer]);
      if (start <= handed) handed = Math.max(handed, start + length);
      report(handed);

      if (handed >= size) finish();
      else expect(idleMs, STOPPED_MESSAGE);
    } catch (error) {
      try {
        port.postMessage({ error: failureText(error), ok: false });
      } catch {
        // empty
      }

      if (!ended) {
        fail(
          isAutonomiSaveError(error) || isAutonomiDownloadError(error)
            ? error
            : toAutonomiReadError(error, lease.client)
        );
      }
    }
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    const { data } = event;

    if (ended || !isRangeAsk(data) || data.sessionId !== session) return;

    const [port] = event.ports;

    if (!port) return;

    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    answering = answering.then(() => answer(port, data));
  };

  serviceWorker.addEventListener("message", onMessage);

  return {
    close: () => fail(cancelledError()),
    served,
    size,
    start: () => {
      if (ended || frame) return;

      frame = document.createElement("iframe");
      frame.hidden = true;
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      frame.src = url.href;
      document.body.append(frame);
      expect(firstAskMs, NOT_STARTED_MESSAGE);
    },
    url: url.href,
  };
};

const saveThroughHelper = async (
  address: string,
  {
    contentType = DEFAULT_CONTENT_TYPE,
    name,
    onProgress,
    size,
  }: SaveStreamOptions,
  signal: AbortSignal
): Promise<AutonomiSaveStream | undefined> => {
  let found: number;

  try {
    ({ size: found } = await gatewayHead(address, signal));
  } catch (error) {
    if (signal.aborted) throw error;
    if (helperFailed(error)) return undefined;
    if (isGatewayError(error)) {
      throw error.reason === "not-found"
        ? autonomiDownloadError("not-found", error)
        : autonomiDownloadError("timeout", error);
    }

    throw error;
  }

  if (found !== size) throw saveError(sizeMessage(found, size));

  const url = gatewayDataUrl(address, { name, type: contentType });
  let frame: HTMLIFrameElement | undefined;
  let started = false;
  let closed = false;
  let settle: (() => void) | undefined;
  let fail: ((error: Error) => void) | undefined;
  const served = new Promise<void>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });

  served.catch(() => {
    // empty
  });

  return {
    close: () => {
      if (closed) return;

      closed = true;
      frame?.remove();
      frame = undefined;
      fail?.(cancelledError());
    },
    served,
    size: found,
    start: () => {
      if (started || closed) return;

      started = true;
      frame = document.createElement("iframe");
      frame.hidden = true;
      frame.src = url;
      document.body.append(frame);
      onProgress?.(found);
      settle?.();
    },
    url,
  };
};

export const openAutonomiSaveStream = async (
  address: string,
  options: SaveStreamOptions
): Promise<AutonomiSaveStream> => {
  const normalized = normalizeAutonomiAddress(address);
  const { signal, size } = options;

  if (!normalized) throw invalidAutonomiAddressError();
  if (signal?.aborted) throw cancelledError();

  const operation = new AbortController();
  const timedOut = Object.assign(new Error("timed out"), {
    name: "TimeoutError",
  });
  const timer = setTimeout(
    () => operation.abort(timedOut),
    SAVE_STREAM_OPEN_TIMEOUT_MS
  );
  const onCancel = (): void => operation.abort(cancelledError());
  let lease: AutonomiClientLease | undefined;
  let reader: AntSdk.PublicFileReader | undefined;

  signal?.addEventListener("abort", onCancel, { once: true });

  try {
    if (await helperAvailable()) {
      const stream = await saveThroughHelper(
        normalized,
        options,
        operation.signal
      );

      if (stream) return stream;
    }

    lease = await leaseAutonomiClient({ signal: operation.signal });

    const streaming = await streamingIn(lease.sdk, operation.signal);

    if (streaming !== "stream") {
      throw saveError(
        streaming === "uncontrolled"
          ? NOT_STREAMING_MESSAGE
          : UNSUPPORTED_MESSAGE
      );
    }

    reader = await untilAborted(
      lease.client.openFile(normalized, { signal: operation.signal }),
      operation.signal,
      (late) => late.close()
    );

    if (reader.size !== size) throw saveError(sizeMessage(reader.size, size));

    const stream = serve(lease, reader, options);

    lease = undefined;
    reader = undefined;

    return stream;
  } catch (error) {
    if (operation.signal.aborted) {
      throw operation.signal.reason === timedOut
        ? autonomiDownloadError("timeout", error)
        : cancelledError();
    }
    if (isAutonomiDownloadError(error) || isAutonomiSaveError(error)) {
      throw error;
    }

    throw toAutonomiReadError(error, lease?.client);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onCancel);
    if (reader) closeReader(reader);
    lease?.release();
  }
};
