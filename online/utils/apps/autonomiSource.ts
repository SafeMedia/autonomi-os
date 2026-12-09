import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  gatewayDownload,
  helperAvailable,
  helperFailed,
  isGatewayError,
} from "utils/apps/helperGateway";
import {
  AUTONOMI_OFF_TEXT,
  autonomiAllowed,
  subscribeConnections,
} from "utils/connections";


type Sdk = typeof AntSdk;
type AutonomiClient = AntSdk.AutonomiClient;
type SdkProgressEvent = AntSdk.ProgressEvent;

export const AUTONOMI_DOWNLOAD_ERROR_NAME = "AutonomiDownloadError";
export const MAX_AUTONOMI_DOWNLOAD_BYTES = 2 * 1024 ** 3;
export const AUTONOMI_CONNECT_TIMEOUT_MS = 60_000;
export const AUTONOMI_DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
export const AUTONOMI_IDLE_CLOSE_MS = 5 * 60_000;

const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const HEX_PREFIX_PATTERN = /^0x/i;
const MAX_ADDRESS_INPUT_LENGTH = 256;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 60 * 60_000;
const MAX_CAUSE_DEPTH = 5;
const BYTES_PER_MB = 1024 ** 2;
const BYTES_PER_GB = 1024 ** 3;
const DECIMAL_GB = 1_000_000_000;
const NOT_FOUND_PATTERN = /\bnot found\b|\babsent\b/i;
const UNREACHABLE_PATTERN =
  /webrtc|timed out|no peers|pool is closed|session (?:closed|unavailable)|connect/i;
const OVER_BUDGET_PATTERN = /download memory budget/i;
const BUSY_PATTERN = /\bare busy\b/i;

export type AutonomiDownloadFailure =
  | "busy"
  | "failed"
  | "invalid-address"
  | "not-found"
  | "off"
  | "timeout"
  | "too-large"
  | "unreachable"
  | "unsupported";

export type AutonomiProgress =
  | { loaded: number; phase: "downloading"; total: number }
  | { phase: "connecting" }
  | { phase: "locating" };

export type AutonomiDownloadOptions = {
  connectTimeoutMs?: number;
  maxBytes?: number;
  onProgress?: (progress: AutonomiProgress) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
};

const MESSAGES: Record<AutonomiDownloadFailure, string> = {
  busy: "The nodes that hold that file on the Autonomi network are busy; try again shortly",
  failed: "The download from the Autonomi network failed",
  "invalid-address":
    "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f)",
  "not-found": "Not found on the Autonomi network",
  off: AUTONOMI_OFF_TEXT.replace(/\.$/, ""),
  timeout: "The Autonomi network took too long to answer",
  "too-large": "The file at that address is too large to download here",
  unreachable: "Could not reach the Autonomi network",
  unsupported: "This browser cannot connect to the Autonomi network",
};
const LOAD_FAILED_MESSAGE = "The Autonomi client could not be loaded";
const CANCELLED_MESSAGE = "The download was cancelled";

type Stage = "connect" | "download" | "load";

const downloadError = (
  reason: AutonomiDownloadFailure,
  message = MESSAGES[reason],
  cause?: unknown
): Error & { reason: AutonomiDownloadFailure } =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { name: AUTONOMI_DOWNLOAD_ERROR_NAME, reason }
  );

const cancelledError = (): Error =>
  Object.assign(new Error(CANCELLED_MESSAGE), { name: "AbortError" });

export const invalidAutonomiAddressError = (): Error =>
  downloadError("invalid-address");

export const autonomiDownloadError = (
  reason: AutonomiDownloadFailure,
  cause?: unknown
): Error => downloadError(reason, undefined, cause);

export const isAutonomiDownloadError = (
  error: unknown
): error is Error & { reason: AutonomiDownloadFailure } =>
  error instanceof Error && error.name === AUTONOMI_DOWNLOAD_ERROR_NAME;

export type PrivateFileRef = { dataMap: Uint8Array };

export type AutonomiFileRef = PrivateFileRef | string;

export const isPrivateFileRef = (file: unknown): file is PrivateFileRef =>
  typeof file === "object" &&
  file !== null &&
  (file as PrivateFileRef).dataMap instanceof Uint8Array;

export const normalizeAutonomiAddress = (
  value: unknown
): string | undefined => {
  if (typeof value !== "string" || value.length > MAX_ADDRESS_INPUT_LENGTH) {
    return undefined;
  }

  const hex = value.trim().replace(HEX_PREFIX_PATTERN, "").toLowerCase();

  return ADDRESS_PATTERN.test(hex) ? hex : undefined;
};

export const isAutonomiAddress = (value: unknown): value is string =>
  typeof value === "string" && ADDRESS_PATTERN.test(value);

export const normalizeAutonomiFileRef = (
  file: unknown
): AutonomiFileRef | undefined => {
  if (isPrivateFileRef(file)) {
    return file.dataMap.length > 0 ? { dataMap: file.dataMap } : undefined;
  }

  return normalizeAutonomiAddress(file);
};

const formatCap = (bytes: number): string => {
  if (bytes >= BYTES_PER_GB && bytes % BYTES_PER_GB === 0) {
    return `${bytes / BYTES_PER_GB} GB`;
  }
  if (bytes >= DECIMAL_GB && bytes % DECIMAL_GB === 0) {
    return `${bytes / DECIMAL_GB} GB`;
  }

  return bytes >= BYTES_PER_MB
    ? `${Math.floor(bytes / BYTES_PER_MB)} MB`
    : `${bytes} bytes`;
};

const tooLargeError = (cap: number, size: number, cause?: unknown): Error =>
  Object.assign(
    downloadError(
      "too-large",
      `The file at that address is larger than ${formatCap(cap)}, too large to download here`,
      cause
    ),
    { size }
  );

type ErrorLike = {
  cause?: unknown;
  code?: unknown;
  message?: unknown;
  name?: unknown;
};

const errorName = (error: unknown): string | undefined =>
  typeof error === "object" &&
  error !== null &&
  typeof (error as ErrorLike).name === "string"
    ? ((error as ErrorLike).name as string)
    : undefined;

const errorDetails = (error: unknown): { code?: string; text: string } => {
  const messages: string[] = [];
  let code: string | undefined;
  let current = error;

  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (typeof current === "string") {
      messages.push(current);
      break;
    }
    if (typeof current !== "object" || current === null) break;

    const { cause, code: errorCode, message } = current as ErrorLike;

    if (typeof message === "string") messages.push(message);
    if (code === undefined && typeof errorCode === "string") code = errorCode;

    current = cause;
  }

  return { code, text: messages.join(" | ") };
};

const browserCanConnect = (): boolean => {
  try {
    return (
      typeof window === "object" &&
      typeof WebAssembly === "object" &&
      typeof WebAssembly.compile === "function" &&
      typeof RTCPeerConnection === "function" &&
      typeof crypto === "object" &&
      typeof crypto.getRandomValues === "function" &&
      typeof Blob === "function"
    );
  } catch {
    return false;
  }
};

let sdkLoading: Promise<Sdk> | undefined;
let sharedClient: Promise<AutonomiClient> | undefined;
let connectedClient: AutonomiClient | undefined;
let activeDownloads = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
const leases = new Map<AutonomiClient, number>();

const loadSdk = (): Promise<Sdk> => {
  if (!sdkLoading) {
    const loading = import("@withautonomi/ant-browser-sdk");

    sdkLoading = loading;
    loading.catch(() => {
      if (sdkLoading === loading) sdkLoading = undefined;
    });
  }

  return sdkLoading;
};

const closeQuietly = (client: Promise<AutonomiClient>): void => {
  client
    .then((connected) => {
      try {
        connected.close();
      } catch {
        // empty
      }
    })
    .catch(() => {
      // empty
    });
};

const clearIdleTimer = (): void => {
  if (idleTimer !== undefined) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }
};

export const closeAutonomiClient = (): void => {
  clearIdleTimer();

  const client = sharedClient;

  sharedClient = undefined;
  connectedClient = undefined;
  if (client) closeQuietly(client);
};

subscribeConnections(() => {
  if (!autonomiAllowed() && activeDownloads === 0) closeAutonomiClient();
});

type Connecting = {
  controller: AbortController;
  promise: Promise<AutonomiClient>;
  waiting: number;
};

let connecting: Connecting | undefined;

const connectionAbandoned = (): Error =>
  Object.assign(new Error("every caller gave up"), { name: "AbortError" });

const connectSharedClient = (
  sdk: Sdk,
  signal?: AbortSignal
): Promise<AutonomiClient> => {
  if (!sharedClient && signal?.aborted) throw cancelledError();

  if (!sharedClient) {
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        controller.abort(
          Object.assign(new Error("connecting timed out"), {
            name: "TimeoutError",
          })
        ),
      AUTONOMI_CONNECT_TIMEOUT_MS
    );
    const promise = sdk.AutonomiClient.connect({
      network: "mainnet",
      signal: controller.signal,
    });
    const attempt: Connecting = { controller, promise, waiting: 0 };

    sharedClient = promise;
    connecting = attempt;
    promise
      .then((client) => {
        clearTimeout(timer);
        if (sharedClient === promise) connectedClient = client;
      })
      .catch(() => {
        clearTimeout(timer);
        if (sharedClient === promise) sharedClient = undefined;
      })
      .finally(() => {
        if (connecting === attempt) connecting = undefined;
      });
  }

  const attempt = connecting;

  if (attempt && attempt.promise === sharedClient) {
    attempt.waiting += 1;

    const withdraw = (): void => {
      attempt.waiting -= 1;
      if (attempt.waiting === 0 && connecting === attempt) {
        attempt.controller.abort(connectionAbandoned());
      }
    };
    const onAbort = (): void => {
      if ((signal?.reason as Error | undefined)?.name === "AbortError") {
        withdraw();
      }
    };

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
      attempt.promise
        .finally(() => signal.removeEventListener("abort", onAbort))
        .catch(() => {
          // empty
        });
    } else {
      attempt.promise.finally(withdraw).catch(() => {
        // empty
      });
    }
  }

  return sharedClient;
};

const dropSharedClient = (client: AutonomiClient): void => {
  if (connectedClient !== client) return;

  if (leases.has(client)) {
    clearIdleTimer();
    sharedClient = undefined;
    connectedClient = undefined;
  } else {
    closeAutonomiClient();
  }
};

const untilAborted = <T>(
  promise: Promise<T>,
  signal: AbortSignal
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason as Error);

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
      .catch((error: Error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      });
  });

const holdClient = (): void => {
  activeDownloads += 1;
  clearIdleTimer();
};

const releaseClient = (): void => {
  activeDownloads = Math.max(0, activeDownloads - 1);

  if (activeDownloads === 0 && sharedClient && idleTimer === undefined) {
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (activeDownloads === 0) closeAutonomiClient();
    }, AUTONOMI_IDLE_CLOSE_MS);
  }
};

const endLease = (client: AutonomiClient): void => {
  const count = (leases.get(client) ?? 1) - 1;

  if (count > 0) {
    leases.set(client, count);
  } else {
    leases.delete(client);

    if (connectedClient !== client && !client.closed) {
      closeQuietly(Promise.resolve(client));
    }
  }

  releaseClient();
};

const CHUNK_MESSAGE_PATTERN = /^Downloaded chunk (\d{1,9})\/(\d{1,9})$/;

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const loadedFrom = (
  event: SdkProgressEvent,
  size: number
): number | undefined => {
  const { message, status, unit } = event;
  let { completed, total } = event;
  let unitOf = unit;

  if (status !== "running" && status !== "succeeded") return undefined;
  if (!isCount(completed)) {
    const chunks = CHUNK_MESSAGE_PATTERN.exec(message);

    if (!chunks) return undefined;

    completed = Number(chunks[1]);
    total = Number(chunks[2]);
    unitOf = "records";
  }
  if (unitOf === "bytes") return Math.min(completed, size);
  if (unitOf === "records" && isCount(total) && total > 0) {
    return Math.floor((size * Math.min(completed, total)) / total);
  }

  return undefined;
};

const verifiedSize = async (
  client: AutonomiClient,
  file: AutonomiFileRef,
  signal: AbortSignal
): Promise<number> => {
  const reader = await client.openFile(file, { signal });

  try {
    const { size } = reader;

    if (!Number.isSafeInteger(size) || size < 0) {
      throw downloadError("failed", "The Autonomi network gave a wrong size");
    }

    return size;
  } finally {
    try {
      reader.close();
    } catch {
      // empty
    }
  }
};

const toDownloadError = (
  error: unknown,
  stage: Stage,
  client?: AutonomiClient
): Error => {
  if (isAutonomiDownloadError(error)) return error;

  if (stage === "load") {
    return downloadError("unsupported", LOAD_FAILED_MESSAGE, error);
  }

  const { code, text } = errorDetails(error);

  if (stage === "connect") {
    return code === "INITIALIZATION_FAILED"
      ? downloadError("unsupported", undefined, error)
      : downloadError("unreachable", undefined, error);
  }

  if (
    code === "CLIENT_CLOSED" ||
    code === "CONNECTION_FAILED" ||
    code === "NETWORK_MISMATCH" ||
    errorName(error) === "AbortError"
  ) {
    if (client) dropSharedClient(client);

    return downloadError("unreachable", undefined, error);
  }
  if (code === "INVALID_SOURCE") {
    return downloadError("invalid-address", undefined, error);
  }
  if (BUSY_PATTERN.test(text)) {
    return downloadError("busy", undefined, error);
  }
  if (NOT_FOUND_PATTERN.test(text)) {
    return downloadError("not-found", undefined, error);
  }
  if (UNREACHABLE_PATTERN.test(text)) {
    return downloadError("unreachable", undefined, error);
  }

  return downloadError("failed", undefined, error);
};

export const toAutonomiReadError = (
  error: unknown,
  client?: AutonomiClient
): Error => toDownloadError(error, "download", client);

const checkedCap = (maxBytes: number | undefined): number => {
  if (maxBytes === undefined) return MAX_AUTONOMI_DOWNLOAD_BYTES;
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > MAX_AUTONOMI_DOWNLOAD_BYTES
  ) {
    throw new TypeError(
      `maxBytes must be an integer from 1 to ${MAX_AUTONOMI_DOWNLOAD_BYTES}`
    );
  }

  return maxBytes;
};

const checkedTimeout = (timeoutMs: number | undefined): number => {
  if (timeoutMs === undefined) return AUTONOMI_DOWNLOAD_TIMEOUT_MS;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < MIN_TIMEOUT_MS ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    throw new TypeError(
      `timeoutMs must be an integer from ${MIN_TIMEOUT_MS} to ${MAX_TIMEOUT_MS}`
    );
  }

  return timeoutMs;
};

const checkedConnectTimeout = (
  connectTimeoutMs: number | undefined
): number | undefined => {
  if (connectTimeoutMs === undefined) return undefined;
  if (
    !Number.isSafeInteger(connectTimeoutMs) ||
    connectTimeoutMs < MIN_TIMEOUT_MS ||
    connectTimeoutMs > AUTONOMI_CONNECT_TIMEOUT_MS
  ) {
    throw new TypeError(
      `connectTimeoutMs must be an integer from ${MIN_TIMEOUT_MS} to ${AUTONOMI_CONNECT_TIMEOUT_MS}`
    );
  }

  return connectTimeoutMs;
};

export type AutonomiClientLease = {
  client: AutonomiClient;
  release: () => void;
  sdk: Sdk;
};

export const leaseAutonomiClient = async ({
  signal,
}: { signal?: AbortSignal } = {}): Promise<AutonomiClientLease> => {
  if (signal?.aborted) throw cancelledError();
  if (!autonomiAllowed()) throw downloadError("off");
  if (!browserCanConnect()) throw downloadError("unsupported");

  const waitFor = <T>(promise: Promise<T>): Promise<T> =>
    signal ? untilAborted(promise, signal) : promise;
  let stage: Stage = "load";

  holdClient();

  try {
    const sdk = await waitFor(loadSdk());

    if (!sdk.getBrowserCapabilities().operations.read.available) {
      throw downloadError("unsupported");
    }

    stage = "connect";

    let client = await waitFor(connectSharedClient(sdk, signal));

    if (client.closed) {
      dropSharedClient(client);
      client = await waitFor(connectSharedClient(sdk, signal));
    }

    const leased = client;
    let released = false;

    leases.set(leased, (leases.get(leased) ?? 0) + 1);

    return {
      client: leased,
      release: () => {
        if (!released) {
          released = true;
          endLease(leased);
        }
      },
      sdk,
    };
  } catch (error) {
    releaseClient();

    if (signal?.aborted) throw cancelledError();

    throw toDownloadError(error, stage);
  }
};

const ownBytes = (bytes: Uint8Array): Uint8Array =>
  bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes
    : new Uint8Array(bytes);

const downloadThroughHelper = async (
  address: string,
  cap: number,
  report: (progress: AutonomiProgress) => void,
  signal: AbortSignal
): Promise<Uint8Array | undefined> => {
  try {
    report({ phase: "locating" });

    const bytes = await gatewayDownload(address, {
      maxBytes: cap,
      onProgress: (loaded, total) =>
        report({ loaded, phase: "downloading", total }),
      signal,
    });

    return ownBytes(bytes);
  } catch (error) {
    if (signal.aborted) throw error;
    if (helperFailed(error)) return undefined;
    if (isGatewayError(error)) {
      if (error.reason === "too-large") {
        throw tooLargeError(cap, error.size ?? cap, error);
      }

      throw downloadError(
        error.reason === "not-found" ? "not-found" : "timeout",
        undefined,
        error
      );
    }

    throw error;
  }
};

export const downloadFromAutonomi = async (
  file: AutonomiFileRef,
  {
    connectTimeoutMs,
    maxBytes,
    onProgress,
    signal,
    timeoutMs,
  }: AutonomiDownloadOptions = {}
): Promise<Uint8Array> => {
  const normalized = normalizeAutonomiFileRef(file);

  if (!normalized) throw downloadError("invalid-address");

  const cap = checkedCap(maxBytes);
  const limit = checkedTimeout(timeoutMs);
  const connectLimit = checkedConnectTimeout(connectTimeoutMs);

  if (signal?.aborted) throw cancelledError();
  if (!autonomiAllowed()) throw downloadError("off");
  if (!browserCanConnect()) throw downloadError("unsupported");

  const operation = new AbortController();
  const timedOut = Object.assign(new Error("timed out"), {
    name: "TimeoutError",
  });
  const notConnected = Object.assign(new Error("connecting timed out"), {
    name: "TimeoutError",
  });
  const timer = setTimeout(() => operation.abort(timedOut), limit);
  const connectTimer =
    connectLimit === undefined
      ? undefined
      : setTimeout(() => operation.abort(notConnected), connectLimit);
  const onCancel = (): void => operation.abort(cancelledError());
  const report = (progress: AutonomiProgress): void => {
    try {
      onProgress?.(progress);
    } catch {
      // empty
    }
  };
  let stage: Stage = "load";
  let client: AutonomiClient | undefined;
  let knownSize: number | undefined;

  signal?.addEventListener("abort", onCancel, { once: true });
  holdClient();

  try {
    if (typeof normalized === "string" && (await helperAvailable())) {
      report({ phase: "connecting" });

      const bytes = await downloadThroughHelper(
        normalized,
        cap,
        report,
        operation.signal
      );

      if (bytes) return bytes;
    }

    report({ phase: "connecting" });

    const sdk = await untilAborted(loadSdk(), operation.signal);

    if (!sdk.getBrowserCapabilities().operations.download.available) {
      throw downloadError("unsupported");
    }

    stage = "connect";
    client = await untilAborted(
      connectSharedClient(sdk, operation.signal),
      operation.signal
    );

    if (client.closed) {
      dropSharedClient(client);
      client = await untilAborted(
        connectSharedClient(sdk, operation.signal),
        operation.signal
      );
    }

    clearTimeout(connectTimer);
    stage = "download";
    report({ phase: "locating" });

    const size = await verifiedSize(client, normalized, operation.signal);

    knownSize = size;
    if (size > cap) throw tooLargeError(cap, size);

    let loaded = 0;

    report({ loaded, phase: "downloading", total: size });

    const { bytes } = await client.download(normalized, {
      maxMemoryBytes: cap,
      onProgress: (event) => {
        const received = loadedFrom(event, size);

        if (received !== undefined && received > loaded) {
          loaded = received;
          report({ loaded, phase: "downloading", total: size });
        }
      },
      signal: operation.signal,
    });

    if (!(bytes instanceof Uint8Array)) throw downloadError("failed");
    if (bytes.byteLength > cap) throw tooLargeError(cap, bytes.byteLength);
    if (bytes.byteLength !== size) {
      throw downloadError(
        "failed",
        "The download from the Autonomi network did not match the file's size"
      );
    }
    if (loaded < size) {
      report({ loaded: size, phase: "downloading", total: size });
    }

    return ownBytes(bytes);
  } catch (error) {
    if (operation.signal.aborted) {
      if (operation.signal.reason === notConnected) {
        throw downloadError("unreachable", undefined, error);
      }

      throw operation.signal.reason === timedOut
        ? downloadError("timeout", undefined, error)
        : cancelledError();
    }
    if (
      knownSize !== undefined &&
      !isAutonomiDownloadError(error) &&
      OVER_BUDGET_PATTERN.test(errorDetails(error).text)
    ) {
      throw tooLargeError(cap, knownSize, error);
    }

    throw toDownloadError(error, stage, client);
  } finally {
    clearTimeout(timer);
    clearTimeout(connectTimer);
    signal?.removeEventListener("abort", onCancel);
    releaseClient();
  }
};
