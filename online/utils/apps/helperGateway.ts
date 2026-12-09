import { withBasePath } from "utils/basePath";


export const HELPER_NAME = "autonomi-os";
export const HELPER_PORT = "27156";
export const HELPER_STATUS_PATH = "/__helper/status";
export const GATEWAY_DATA_PATH = "/__autonomi/data/";
export const GATEWAY_POINTER_PATH = "/__autonomi/pointer/";
export const GATEWAY_RESOLVE_PATH = "/__autonomi/resolve/";
export const HELPER_PROBE_TIMEOUT_MS = 3000;
export const GATEWAY_ERROR_NAME = "HelperGatewayError";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]", "localhost"]);
const ADDRESS_PATTERN = /^[\da-f]{64}$/;

export type GatewayFailure =
  "failed" | "not-found" | "timeout" | "too-large" | "unreachable";

export type GatewayError = Error & {
  reason: GatewayFailure;
  size?: number;
  status?: number;
};

export type GatewayPointer = {
  counter: string;
  kind: string;
  target: string;
};

export type GatewayTarget = Pick<GatewayPointer, "kind" | "target">;

export type GatewayDownloadOptions = {
  maxBytes: number;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
};

export type PageLocation = Pick<Location, "hostname" | "port">;

export const gatewayError = (
  reason: GatewayFailure,
  message: string,
  {
    cause,
    size,
    status,
  }: { cause?: unknown; size?: number; status?: number } = {}
): GatewayError =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    {
      name: GATEWAY_ERROR_NAME,
      reason,
      ...(size === undefined ? {} : { size }),
      ...(status === undefined ? {} : { status }),
    }
  );

export const isGatewayError = (error: unknown): error is GatewayError =>
  error instanceof Error && error.name === GATEWAY_ERROR_NAME;

export const helperFailed = (error: unknown): boolean =>
  isGatewayError(error) &&
  (error.reason === "unreachable" || error.reason === "failed");

export const helperPage = (location?: PageLocation): boolean => {
  const at =
    location ?? (typeof window === "object" ? window.location : undefined);

  return Boolean(
    at && LOOPBACK_HOSTS.has(at.hostname) && at.port === HELPER_PORT
  );
};

let probe: Promise<boolean> | undefined;

const probeHelper = async (): Promise<boolean> => {
  try {
    const response = await fetch(withBasePath(HELPER_STATUS_PATH), {
      cache: "no-store",
      signal: AbortSignal.timeout(HELPER_PROBE_TIMEOUT_MS),
    });

    if (!response.ok) return false;

    const status = (await response.json()) as { name?: unknown } | undefined;

    return status?.name === HELPER_NAME;
  } catch {
    return false;
  }
};

export const helperAvailable = (location?: PageLocation): Promise<boolean> => {
  if (!helperPage(location)) return Promise.resolve(false);

  probe ??= probeHelper();

  return probe;
};

export const resetHelperGateway = (): void => {
  probe = undefined;
};

export const gatewayDataUrl = (
  address: string,
  { name, type }: { name?: string; type?: string } = {}
): string => {
  const params = new URLSearchParams();

  if (type) params.set("type", type);
  if (name) params.set("name", name);

  const query = params.toString();

  return withBasePath(
    `${GATEWAY_DATA_PATH}${address}${query ? `?${query}` : ""}`
  );
};

const failureOf = (status: number): GatewayFailure => {
  if (status === 404) return "not-found";
  if (status === 504) return "unreachable";
  if (status === 413) return "too-large";

  return "failed";
};

const responseError = async (response: Response): Promise<GatewayError> => {
  let text = "";

  try {
    text = (await response.text()).trim();
  } catch {
    // empty
  }

  return gatewayError(
    failureOf(response.status),
    text || `The helper answered ${response.status}`,
    { status: response.status }
  );
};

const nameOf = (error: unknown): unknown =>
  typeof error === "object" && error !== null
    ? (error as { name?: unknown }).name
    : undefined;

const fetchGateway = async (
  url: string,
  init: RequestInit
): Promise<Response> => {
  try {
    return await fetch(url, { cache: "no-store", ...init });
  } catch (error) {
    if (nameOf(error) === "AbortError" || nameOf(error) === "TimeoutError") {
      throw error;
    }

    throw gatewayError("unreachable", "The helper could not be reached", {
      cause: error,
    });
  }
};

const sizeOf = (response: Response): number => {
  const size = Number(response.headers.get("content-length"));

  if (!Number.isSafeInteger(size) || size < 0) {
    throw gatewayError("failed", "The helper gave no size for the file", {
      status: response.status,
    });
  }

  return size;
};

const checkedAddress = (address: string): string => {
  if (!ADDRESS_PATTERN.test(address)) {
    throw gatewayError("not-found", "That is not an Autonomi address");
  }

  return address;
};

export const gatewayHead = async (
  address: string,
  signal?: AbortSignal
): Promise<{ size: number }> => {
  const response = await fetchGateway(gatewayDataUrl(checkedAddress(address)), {
    method: "HEAD",
    signal,
  });

  if (!response.ok) throw await responseError(response);

  return { size: sizeOf(response) };
};

export const gatewayRange = async (
  address: string,
  start: number,
  end: number,
  signal?: AbortSignal
): Promise<Uint8Array> => {
  if (end <= start) return new Uint8Array(0);

  const response = await fetchGateway(gatewayDataUrl(checkedAddress(address)), {
    headers: { Range: `bytes=${start}-${end - 1}` },
    signal,
  });

  if (!response.ok) throw await responseError(response);

  const bytes = new Uint8Array(await response.arrayBuffer());

  if (response.status === 200 && bytes.byteLength > end - start) {
    return bytes.slice(start, end);
  }
  if (bytes.byteLength !== end - start) {
    throw gatewayError(
      "failed",
      `The range of the file came as ${bytes.byteLength} bytes, not ${end - start}`,
      { status: response.status }
    );
  }

  return bytes;
};

export const gatewayDownload = async (
  address: string,
  { maxBytes, onProgress, signal }: GatewayDownloadOptions
): Promise<Uint8Array> => {
  const response = await fetchGateway(gatewayDataUrl(checkedAddress(address)), {
    signal,
  });

  if (!response.ok) throw await responseError(response);

  const total = sizeOf(response);

  if (total > maxBytes) {
    throw gatewayError(
      "too-large",
      `The file at that address is ${total} bytes`,
      { size: total, status: response.status }
    );
  }

  onProgress?.(0, total);

  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());

    if (bytes.byteLength !== total) {
      throw gatewayError(
        "failed",
        `The download came as ${bytes.byteLength} bytes, not ${total}`
      );
    }

    onProgress?.(total, total);

    return bytes;
  }

  const reader = response.body.getReader();
  const bytes = new Uint8Array(total);
  let loaded = 0;

  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();

    if (done) break;
    if (loaded + value.byteLength > total) {
      throw gatewayError(
        "failed",
        "The download came with more bytes than the file's size"
      );
    }

    bytes.set(value, loaded);
    loaded += value.byteLength;
    onProgress?.(loaded, total);
  }

  if (loaded !== total) {
    throw gatewayError(
      "failed",
      `The download came as ${loaded} bytes, not ${total}`
    );
  }

  return bytes;
};

const isTarget = (value: unknown): value is GatewayTarget =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as GatewayTarget).kind === "string" &&
  typeof (value as GatewayTarget).target === "string" &&
  ADDRESS_PATTERN.test((value as GatewayTarget).target);

export const gatewayPointer = async (
  address: string,
  signal?: AbortSignal
): Promise<GatewayPointer | undefined> => {
  const response = await fetchGateway(
    withBasePath(`${GATEWAY_POINTER_PATH}${checkedAddress(address)}`),
    { signal }
  );

  if (response.status === 404) return undefined;
  if (!response.ok) throw await responseError(response);

  const data = (await response.json()) as unknown;
  const { counter } = data as { counter?: unknown };

  if (!isTarget(data) || typeof counter !== "number") {
    throw gatewayError("failed", "The helper's answer is not a pointer");
  }

  return { counter: String(counter), kind: data.kind, target: data.target };
};

export const gatewayResolve = async (
  address: string,
  signal?: AbortSignal
): Promise<GatewayTarget | undefined> => {
  const response = await fetchGateway(
    withBasePath(`${GATEWAY_RESOLVE_PATH}${checkedAddress(address)}`),
    { signal }
  );

  if (response.status === 404) return undefined;
  if (!response.ok) throw await responseError(response);

  const data = (await response.json()) as unknown;

  if (!isTarget(data)) {
    throw gatewayError("failed", "The helper's answer is not a target");
  }

  return { kind: data.kind, target: data.target };
};
