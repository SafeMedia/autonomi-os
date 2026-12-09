import {
  AUTONOMI_RANGE_ASK,
  AUTONOMI_STREAM_AWAKE_MESSAGE,
  AUTONOMI_STREAM_AWAKE_MS,
} from "utils/apps/autonomiFrameRanges";
import type * as AutonomiMedia from "utils/apps/autonomiMedia";
import {
  type AutonomiSaveStream,
  CANCELLED_MESSAGE,
  NOT_STARTED_MESSAGE,
  NOT_STREAMING_MESSAGE,
  openAutonomiSaveStream,
  SAVE_STREAM_ERROR_NAME,
  sizeMessage,
  STOPPED_MESSAGE,
  UNSUPPORTED_MESSAGE,
} from "utils/apps/autonomiSaveStream";
import type * as AutonomiSource from "utils/apps/autonomiSource";


const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const MIB = 1024 ** 2;
const SIZE = 2.5 * MIB;
const FILE = Uint8Array.from({ length: SIZE }, (_, index) => (index * 7) % 251);
const PIECE = 640 * 1024;
const OTHER_SESSION = "f".repeat(32);

const mockStreaming = jest.fn<
  Promise<"stream" | AutonomiMedia.NotStreamed>,
  []
>();
const mockRelease = jest.fn();
const mockClose = jest.fn();
const failingAt = new Map<number, Error>();
const streamStarts: number[] = [];
const cancelledStarts: number[] = [];
let readerSize: number;

type Piece = { done: boolean; value?: Uint8Array };

const fakeStream = (
  start: number,
  signal?: AbortSignal
): { getReader: () => unknown } => {
  let at = start;

  streamStarts.push(start);

  return {
    getReader: () => ({
      cancel: () => {
        cancelledStarts.push(start);

        return Promise.resolve();
      },
      read: (): Promise<Piece> => {
        if (signal?.aborted) {
          return Promise.reject(signal.reason as Error);
        }

        const failure = failingAt.get(at);

        if (failure) return Promise.reject(failure);
        if (at >= SIZE) return Promise.resolve({ done: true });

        const end = Math.min(SIZE, at + PIECE);
        const value = FILE.slice(at, end);

        at = end;

        return Promise.resolve({ done: false, value });
      },
    }),
  };
};

const fakeReader = (): unknown => ({
  close: mockClose,
  size: readerSize,
  stream: ({ signal, start = 0 }: { signal?: AbortSignal; start?: number }) =>
    fakeStream(start, signal),
});

const mockOpenFile = jest.fn(() => Promise.resolve(fakeReader()));

jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  leaseAutonomiClient: () =>
    Promise.resolve({
      client: { openFile: mockOpenFile },
      release: mockRelease,
      sdk: {},
    } as unknown as AutonomiSource.AutonomiClientLease),
}));
jest.mock<Partial<typeof AutonomiMedia>>("utils/apps/autonomiMedia", () => ({
  streamingIn: () => mockStreaming(),
}));

type FakeServiceWorkers = EventTarget & {
  controller: { postMessage: jest.Mock };
};

let serviceWorker: FakeServiceWorkers;

const ask = (
  sessionId: string,
  start: number,
  length: number,
  answers: unknown[]
): void => {
  const port = {
    postMessage: jest.fn((message: unknown) => {
      answers.push(message);
    }),
  };
  const event = new MessageEvent("message", {
    data: { length, sessionId, start, type: AUTONOMI_RANGE_ASK },
  });

  Object.defineProperty(event, "ports", { value: [port] });
  serviceWorker.dispatchEvent(event);
};

const settle = async (rounds = 40): Promise<void> => {
  for (let round = 0; round < rounds; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
};

const sessionOf = (stream: AutonomiSaveStream): string =>
  /__autonomi_stream\/([a-f0-9]{32})\/file/.exec(stream.url)?.[1] ?? "";

const bytesOf = (answer: unknown): Uint8Array =>
  new Uint8Array((answer as { bytes: ArrayBuffer }).bytes);

const okOf = (answer: unknown): unknown => (answer as { ok: unknown }).ok;

const open = (
  options: Partial<Parameters<typeof openAutonomiSaveStream>[1]> = {}
): Promise<AutonomiSaveStream> =>
  openAutonomiSaveStream(ADDRESS, {
    contentType: "application/zip",
    name: "demo-source.zip",
    size: SIZE,
    ...options,
  });

const endOf = (stream: AutonomiSaveStream): { ended?: string } => {
  const end: { ended?: string } = {};

  stream.served
    .then(() => {
      end.ended = "served";
    })
    .catch((error: Error) => {
      end.ended = error.message;
    });

  return end;
};

const downloadWhole = async (
  stream: AutonomiSaveStream,
  answers: unknown[]
): Promise<void> => {
  const session = sessionOf(stream);

  ask(session, 0, MIB, answers);
  await settle();
  ask(session, MIB, MIB, answers);
  await settle();
  ask(session, 2 * MIB, SIZE - 2 * MIB, answers);
  await settle();
};

describe("openAutonomiSaveStream", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    serviceWorker = Object.assign(new EventTarget(), {
      controller: { postMessage: jest.fn() },
    });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: serviceWorker,
    });
    readerSize = SIZE;
    failingAt.clear();
    streamStarts.length = 0;
    cancelledStarts.length = 0;
    mockStreaming.mockReset();
    mockStreaming.mockResolvedValue("stream");
    mockRelease.mockClear();
    mockClose.mockClear();
    mockOpenFile.mockClear();
    document.body.innerHTML = "";
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("refuses text that is not an address, before anything is leased", async () => {
    await expect(
      openAutonomiSaveStream("not an address", { name: "x.zip", size: 1 })
    ).rejects.toMatchObject({ reason: "invalid-address" });
    expect(mockOpenFile).not.toHaveBeenCalled();
  });

  it("refuses a page the worker does not control, and a browser that cannot stream, letting the client go", async () => {
    mockStreaming.mockResolvedValueOnce("uncontrolled");
    await expect(open()).rejects.toMatchObject({
      message: NOT_STREAMING_MESSAGE,
      name: SAVE_STREAM_ERROR_NAME,
    });
    mockStreaming.mockResolvedValueOnce("unsupported");
    await expect(open()).rejects.toMatchObject({
      message: UNSUPPORTED_MESSAGE,
    });
    expect(mockOpenFile).not.toHaveBeenCalled();
    expect(mockRelease).toHaveBeenCalledTimes(2);
  });

  it("refuses a file of another size than the one listed, closing the reader", async () => {
    readerSize = SIZE + 1;
    await expect(open()).rejects.toMatchObject({
      message: sizeMessage(SIZE + 1, SIZE),
      name: SAVE_STREAM_ERROR_NAME,
    });
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("serves the file at an address of the worker's, naming its size, type and name", async () => {
    const stream = await open();
    const url = new URL(stream.url);

    expect(sessionOf(stream)).toHaveLength(32);
    expect({
      name: url.searchParams.get("name"),
      pathname: url.pathname,
      size: url.searchParams.get("size"),
      type: url.searchParams.get("type"),
    }).toStrictEqual({
      name: "demo-source.zip",
      pathname: `/__autonomi_stream/${sessionOf(stream)}/file`,
      size: String(SIZE),
      type: "application/zip",
    });
    expect(stream.size).toBe(SIZE);
    stream.close();
  });

  it("begins the browser's download through a hidden frame at the stream's address, once", async () => {
    const stream = await open();

    stream.start();
    stream.start();

    const frames = [...document.querySelectorAll("iframe")];

    expect(frames).toHaveLength(1);
    expect({ hidden: frames[0].hidden, src: frames[0].src }).toStrictEqual({
      hidden: true,
      src: stream.url,
    });
    stream.close();
  });

  it("answers the worker's asks in order from one read, telling the progress", async () => {
    const progress: number[] = [];
    const stream = await open({
      onProgress: (served) => progress.push(served),
    });
    const answers: unknown[] = [];

    await downloadWhole(stream, answers);

    expect(answers.map(okOf)).toStrictEqual([true, true, true]);
    expect(answers.map(bytesOf)).toStrictEqual([
      FILE.slice(0, MIB),
      FILE.slice(MIB, 2 * MIB),
      FILE.slice(2 * MIB),
    ]);
    expect(streamStarts).toStrictEqual([0]);
    expect(progress).toStrictEqual([MIB, 2 * MIB, SIZE]);
  });

  it("leaves another stream's asks alone", async () => {
    const stream = await open();
    const answers: unknown[] = [];

    ask(OTHER_SESSION, 0, MIB, answers);
    await settle();

    expect(answers).toHaveLength(0);
    stream.close();
  });

  it("ends with the last block handed over, letting the reader, the client and the frame go", async () => {
    const stream = await open();
    const end = endOf(stream);

    stream.start();
    await downloadWhole(stream, []);

    expect(end.ended).toBe("served");
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("starts the read again where the browser asks elsewhere, as for a download it resumed", async () => {
    const stream = await open();
    const end = endOf(stream);
    const session = sessionOf(stream);
    const answers: unknown[] = [];

    ask(session, 0, MIB, answers);
    await settle();
    ask(session, 2 * MIB, SIZE - 2 * MIB, answers);
    await settle();

    expect(answers.map(bytesOf)).toStrictEqual([
      FILE.slice(0, MIB),
      FILE.slice(2 * MIB),
    ]);
    expect(streamStarts).toStrictEqual([0, 2 * MIB]);
    expect(cancelledStarts).toStrictEqual([0]);
    expect(end.ended).toBeUndefined();
    stream.close();
  });

  it("refuses a range outside the file, and the download ends", async () => {
    const stream = await open();
    const answers: unknown[] = [];

    ask(sessionOf(stream), SIZE - 10, 20, answers);
    await settle();

    expect(answers.map(okOf)).toStrictEqual([false]);
    await expect(stream.served).rejects.toMatchObject({
      name: SAVE_STREAM_ERROR_NAME,
    });
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("answers a read that fails with the failure, and the download ends with it", async () => {
    failingAt.set(2 * PIECE, new Error("the nodes went away"));

    const stream = await open();
    const session = sessionOf(stream);
    const answers: unknown[] = [];

    ask(session, 0, MIB, answers);
    await settle();
    ask(session, MIB, MIB, answers);
    await settle();

    expect(answers.map(okOf)).toStrictEqual([true, false]);
    await expect(stream.served).rejects.toBeInstanceOf(Error);
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("gives up a download whose first block the browser never asks for", async () => {
    const stream = await open({ firstAskMs: 1000 });
    const end = endOf(stream);

    stream.start();
    jest.advanceTimersByTime(999);
    await settle();
    expect(end.ended).toBeUndefined();
    jest.advanceTimersByTime(1);
    await settle();
    expect(end.ended).toBe(NOT_STARTED_MESSAGE);
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("gives up a download the browser asks for no more of (one cancelled in the browser)", async () => {
    const stream = await open({ idleMs: 5000 });
    const end = endOf(stream);
    const answers: unknown[] = [];

    stream.start();
    ask(sessionOf(stream), 0, MIB, answers);
    await settle();
    expect(answers).toHaveLength(1);
    jest.advanceTimersByTime(4999);
    await settle();
    expect(end.ended).toBeUndefined();
    jest.advanceTimersByTime(1);
    await settle();
    expect(end.ended).toBe(STOPPED_MESSAGE);
  });

  it("is cancelled with close(), which lets everything go and answers nothing after", async () => {
    const stream = await open();
    const answers: unknown[] = [];

    stream.start();
    stream.close();
    stream.close();
    await expect(stream.served).rejects.toMatchObject({
      message: CANCELLED_MESSAGE,
      name: "AbortError",
    });
    expect(document.querySelector("iframe")).toBeNull();
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);

    ask(sessionOf(stream), 0, MIB, answers);
    await settle();
    expect(answers).toHaveLength(0);
  });

  it("keeps the worker awake while the stream is open, as the SDK's media sources do", async () => {
    const stream = await open();

    jest.advanceTimersByTime(AUTONOMI_STREAM_AWAKE_MS * 2);
    expect(serviceWorker.controller.postMessage.mock.calls).toStrictEqual([
      [AUTONOMI_STREAM_AWAKE_MESSAGE],
      [AUTONOMI_STREAM_AWAKE_MESSAGE],
    ]);
    stream.close();
    jest.advanceTimersByTime(AUTONOMI_STREAM_AWAKE_MS * 2);
    expect(serviceWorker.controller.postMessage).toHaveBeenCalledTimes(2);
  });

  it("is cancelled while it opens by its signal", async () => {
    const controller = new AbortController();
    const opening = open({ signal: controller.signal });

    controller.abort();
    await expect(opening).rejects.toMatchObject({ name: "AbortError" });
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });
});
