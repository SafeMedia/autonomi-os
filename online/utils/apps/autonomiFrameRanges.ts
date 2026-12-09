import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { type AutonomiFileRef } from "utils/apps/autonomiSource";
import { withBasePath } from "utils/basePath";


export const AUTONOMI_RANGE_ASK = "autonomi-file-range";
export const AUTONOMI_STREAM_AWAKE_MESSAGE = Object.freeze({
  type: "autonomi-stream-awake",
});
export const AUTONOMI_STREAM_AWAKE_MS = 10_000;

const STREAM_PATH = "__autonomi_stream";
const CLOSED_MESSAGE = "The stream of the frame was closed";
const OUTSIDE_MESSAGE = "The stream worker asked for a range outside the file";
const UNREAD_MESSAGE = "The range of the file could not be read";

export type FrameRangeOptions = {
  contentType: string;
  file: AutonomiFileRef;
  maxRangeBytes: number;
  name: string;
  primeHeadBytes: number;
  primeTailBytes: number;
  size: number;
};

export type FrameRangeResponder = {
  close: () => void;
  prime: () => void;
  url: string;
};

type RangeAsk = {
  length?: unknown;
  sessionId?: unknown;
  start?: unknown;
  type: typeof AUTONOMI_RANGE_ASK;
};

const isRangeAsk = (data: unknown): data is RangeAsk =>
  typeof data === "object" &&
  data !== null &&
  (data as { type?: unknown }).type === AUTONOMI_RANGE_ASK;

const newSession = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");

const joined = (parts: readonly Uint8Array[], length: number): Uint8Array => {
  if (parts.length === 1) return parts[0];

  const bytes = new Uint8Array(length);
  let offset = 0;

  parts.forEach((part) => {
    bytes.set(part, offset);
    offset += part.byteLength;
  });

  return bytes;
};

const ownBuffer = (bytes: Uint8Array): ArrayBuffer =>
  (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : new Uint8Array(bytes).buffer) as ArrayBuffer;

const failureText = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : UNREAD_MESSAGE;

const closeReader = (reader: AntSdk.PublicFileReader): void => {
  try {
    reader.close();
  } catch {
    // empty
  }
};

export const pipedRange = async (
  reader: AntSdk.PublicFileReader,
  start: number,
  end: number,
  signal?: AbortSignal
): Promise<Uint8Array> => {
  const parts: Uint8Array[] = [];
  let length = 0;

  await reader.pipeTo(
    new WritableStream<Uint8Array>({
      write: (chunk) => {
        parts.push(chunk);
        length += chunk.byteLength;
      },
    }),
    { end, signal, start }
  );

  if (length !== end - start) {
    throw new Error(
      `The range of the file came as ${length} bytes, not ${end - start}`
    );
  }

  return joined(parts, length);
};

export const frameRangeResponder = (
  client: AntSdk.AutonomiClient,
  {
    contentType,
    file,
    maxRangeBytes,
    name,
    primeHeadBytes,
    primeTailBytes,
    size,
  }: FrameRangeOptions
): FrameRangeResponder => {
  const { serviceWorker } = navigator;
  const session = newSession();
  const url = new URL(
    `${STREAM_PATH}/${session}/file`,
    new URL(withBasePath("/"), window.location.origin)
  );
  const reads = new AbortController();
  const readers = new Set<AntSdk.PublicFileReader>();
  let closed = false;

  url.searchParams.set("size", String(size));
  url.searchParams.set("type", contentType);
  url.searchParams.set("name", name);

  const readPiece = async (start: number, end: number): Promise<Uint8Array> => {
    const reader = await client.openFile(file, { signal: reads.signal });

    if (closed) {
      closeReader(reader);

      throw new Error(CLOSED_MESSAGE);
    }

    readers.add(reader);

    try {
      return await pipedRange(reader, start, end, reads.signal);
    } finally {
      readers.delete(reader);
      closeReader(reader);
    }
  };

  const readRange = async (start: number, end: number): Promise<Uint8Array> => {
    const parts: Uint8Array[] = [];

    for (let offset = start; offset < end; offset += maxRangeBytes) {
      const pieceEnd = Math.min(end, offset + maxRangeBytes);

      // eslint-disable-next-line no-await-in-loop
      parts.push(await readPiece(offset, pieceEnd));
    }

    return joined(parts, end - start);
  };

  const answer = async (
    port: MessagePort,
    { length, start }: RangeAsk
  ): Promise<void> => {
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
        throw new Error(OUTSIDE_MESSAGE);
      }

      const buffer = ownBuffer(await readRange(start, start + length));

      port.postMessage({ bytes: buffer, ok: true }, [buffer]);
    } catch (error) {
      try {
        port.postMessage({ error: failureText(error), ok: false });
      } catch {
        // empty
      }
    }
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    const { data } = event;

    if (closed || !isRangeAsk(data) || data.sessionId !== session) return;

    const [port] = event.ports;

    if (port) answer(port, data);
  };

  const keepAwake = setInterval(() => {
    try {
      serviceWorker.controller?.postMessage(AUTONOMI_STREAM_AWAKE_MESSAGE);
    } catch {
      // empty
    }
  }, AUTONOMI_STREAM_AWAKE_MS);

  const close = (): void => {
    if (closed) return;

    closed = true;
    clearInterval(keepAwake);
    serviceWorker.removeEventListener("message", onMessage);
    reads.abort(new Error(CLOSED_MESSAGE));
    readers.forEach(closeReader);
    readers.clear();
  };

  const prime = (): void => {
    if (closed) return;

    const headEnd = Math.min(size, primeHeadBytes);
    const tailStart = Math.max(headEnd, size - primeTailBytes);
    const primed = [readRange(0, headEnd)];

    if (tailStart < size) primed.push(readRange(tailStart, size));

    primed.forEach((read) => {
      read.catch(() => {
        // empty
      });
    });
  };

  serviceWorker.addEventListener("message", onMessage);

  return { close, prime, url: url.href };
};
