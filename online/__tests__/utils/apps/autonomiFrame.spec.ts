import { WritableStream as WebWritableStream } from "stream/web";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  AUTONOMI_RANGE_ASK,
  AUTONOMI_STREAM_AWAKE_MS,
} from "utils/apps/autonomiFrameRanges";
import {
  AUTONOMI_FRAME_SETTLE_MS,
  AUTONOMI_FRAME_TIMEOUT_MS,
  AUTONOMI_STREAM_MAX_BYTES,
  type AutonomiFrameFailure,
  captureAutonomiFrame,
  type CaptureAutonomiFrameOptions,
  PRIVATE_FILE_NAME,
} from "utils/apps/autonomiMedia";
import {
  AUTONOMI_IDLE_CLOSE_MS,
  type AutonomiFileRef,
  closeAutonomiClient,
} from "utils/apps/autonomiSource";


type OperationOptions = { signal?: AbortSignal };
type PipeOptions = { end: number; signal?: AbortSignal; start: number };
type FakeReader = {
  close: jest.Mock<void, []>;
  closed: boolean;
  pipes: [number, number][];
  pipeTo: jest.Mock<
    Promise<{ bytesWritten: number; hash: string }>,
    [WritableStream<Uint8Array>, PipeOptions]
  >;
  read: jest.Mock<Promise<Uint8Array>, [number, number]>;
  reading: boolean;
  size: number;
};
type FakeClient = {
  close: jest.Mock<void, []>;
  closed: boolean;
  createMediaSource: jest.Mock;
  failing: Map<number, Error>;
  held: Set<number>;
  openFile: jest.Mock<
    Promise<FakeReader>,
    [AutonomiFileRef, OperationOptions?]
  >;
  readers: FakeReader[];
};

const mockConnect = jest.fn<Promise<FakeClient>, [OperationOptions]>();

jest.mock<Partial<typeof AntSdk>>(
  "@withautonomi/ant-browser-sdk",
  () => ({
    AutonomiClient: {
      connect: (options: OperationOptions) => mockConnect(options),
    } as unknown as typeof AntSdk.AutonomiClient,
    getBrowserCapabilities: () =>
      ({
        operations: {
          download: { available: true, missing: [] },
          media: { available: true, missing: [] },
          read: { available: true, missing: [] },
        },
      }) as unknown as ReturnType<typeof AntSdk.getBrowserCapabilities>,
    SDK_LIMITS: {
      maxRangeBytes: 4 * 1024 ** 2,
      mediaPrimeHeadBytes: 1024 ** 2,
      mediaPrimeTailBytes: 64 * 1024,
    } as unknown as typeof AntSdk.SDK_LIMITS,
  }),
  { virtual: true }
);

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const ORIGIN = window.location.origin;
const WORKER_SCRIPT = `${ORIGIN}/autonomi-stream-sw.js`;
const MIB = 1024 ** 2;
const KIB = 1024;
const SIZE = 3 * MIB;
const CANCELLED = {
  message: "Reading the frame was cancelled",
  name: "AbortError",
};
const UNDECODABLE = "No frame could be decoded from the file at that address";

const fileOf = (head: string, size = SIZE): Uint8Array => {
  const bytes = Uint8Array.from({ length: size }, (_, index) => index % 251);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const MP3 = fileOf(
  "49443304000000000023545353450000000f0000034c61766636322e31322e3130300000000000000000000000fffb40",
  8000
);
const AVI = fileOf(
  "5249464614000100415649204c495354ca2200006864726c61766968380000006a040100a86100000000000010090000",
  8000
);
const JPEG = fileOf(
  "ffd8ffe100984578696600004d4d002a000000080005011a0005000000010000004a011b000500000001000000520128",
  8000
);
const PICTURE = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a]);
const MIDDLE = SIZE / 2;

const order: string[] = [];
const worker = { answers: true };

const later = (action: () => void): void => {
  setTimeout(action, 0);
};

type Answer = { bytes?: ArrayBuffer; error?: string; ok: boolean };

const askRange = (
  src: string,
  start: number,
  length: number
): Promise<Answer> =>
  new Promise<Answer>((resolve) => {
    const session =
      /\/__autonomi_stream\/([\da-f]{32})\/file$/.exec(
        new URL(src).pathname
      )?.[1] ?? "";

    navigator.serviceWorker.dispatchEvent(
      Object.assign(new Event("message"), {
        data: { length, sessionId: session, start, type: AUTONOMI_RANGE_ASK },
        ports: [{ postMessage: (answer: Answer) => resolve(answer) }],
      })
    );
  });

type FileShape = { duration: number; videoHeight: number; videoWidth: number };

class FakeVideo extends EventTarget {
  public readonly answers: Answer[] = [];

  public readonly attributes = new Map<string, string>();

  public crossOrigin = "";

  public duration = Number.NaN;

  public error?: { code: number };

  public readonly load = jest.fn(() => {
    order.push("emptied");
  });

  public metadata: "error" | "never" | FileShape = {
    duration: 200,
    videoHeight: 1080,
    videoWidth: 1920,
  };

  public muted = false;

  public playsInline = false;

  public readyState = 0;

  public seeked = 0;

  public seekEnds: "data" | "never" | "no-data" = "data";

  public readonly seeks: number[] = [];

  public readonly sources: string[] = [];

  public videoHeight = 0;

  public videoWidth = 0;

  private preloadValue = "";

  private time = 0;

  public get currentTime(): number {
    return this.time;
  }

  public set currentTime(value: number) {
    this.time = value;
    this.seeks.push(value);

    if (this.seekEnds !== "never") this.seekTo(value);
  }

  public get preload(): string {
    return this.preloadValue;
  }

  public set preload(value: string) {
    this.preloadValue = value;

    if (value === "auto" && this.attributes.has("src")) {
      later(() => {
        this.readyState = 2;
        this.fire("loadeddata");
      });
    }
  }

  public fire(type: string): void {
    this.dispatchEvent(new Event(type));
  }

  public removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  public setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);

    if (name === "src") {
      this.sources.push(value);
      later(() => this.loadMetadata());
    }
  }

  private async loadMetadata(): Promise<void> {
    const { metadata } = this;

    if (metadata === "never") return;
    if (metadata === "error") {
      this.error = { code: 4 };
      this.fire("error");
      return;
    }
    if (!(await this.read(0, Math.min(MIB, this.sizeOf())))) return;

    Object.assign(this, metadata);
    this.readyState = 1;
    this.fire("loadedmetadata");
  }

  private async seekTo(time: number): Promise<void> {
    const size = this.sizeOf();
    const start = Math.min(size - 1, Math.floor((size * time) / this.duration));

    if (!(await this.read(start, Math.min(MIB, size - start)))) return;

    if (this.seekEnds === "data") this.readyState = 4;
    this.seeked += 1;
    this.fire("seeked");
  }

  private async read(start: number, length: number): Promise<boolean> {
    const answer = await askRange(
      this.attributes.get("src") ?? "",
      start,
      length
    );

    this.answers.push(answer);

    if (!answer.ok) {
      this.error = { code: 2 };
      this.fire("error");
    }

    return answer.ok;
  }

  private sizeOf(): number {
    return Number(
      new URL(this.attributes.get("src") ?? ORIGIN).searchParams.get("size")
    );
  }
}

type PresentingVideo = FakeVideo & {
  callbacks: Map<number, () => void>;
  cancelVideoFrameCallback: (handle: number) => void;
  presents: boolean;
  requestVideoFrameCallback: (callback: () => void) => number;
};

const presentingVideo = (): PresentingVideo => {
  const callbacks = new Map<number, () => void>();
  let nextHandle = 1;
  const video: PresentingVideo = Object.assign(new FakeVideo(), {
    callbacks,
    cancelVideoFrameCallback: (handle: number): void => {
      callbacks.delete(handle);
    },
    presents: true,
    requestVideoFrameCallback: (callback: () => void): number => {
      const handle = nextHandle;

      nextHandle += 1;
      callbacks.set(handle, callback);

      if (video.presents) {
        later(() => {
          callbacks.get(handle)?.();
          callbacks.delete(handle);
        });
      }

      return handle;
    },
  });

  return video;
};

const encoded: {
  height: number;
  quality?: number;
  type?: string;
  width: number;
}[] = [];

const heldUntilStopped = (
  signal: AbortSignal | undefined,
  onStop: (stop: (error: Error) => void) => void
): Promise<never> =>
  new Promise<never>((_resolve, reject) => {
    onStop(reject);
    signal?.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    });
  });

const fakeReader = (
  content: Uint8Array,
  size: number,
  client: Pick<FakeClient, "failing" | "held">
): FakeReader => {
  let stop: ((error: Error) => void) | undefined;
  const reader: FakeReader = {
    close: jest.fn(() => {
      if (reader.reading) order.push("reader closed while reading");
      reader.closed = true;
      stop?.(new Error("The file reader was closed"));
    }),
    closed: false,
    pipes: [],
    pipeTo: jest.fn(async (destination, { end, signal, start }) => {
      reader.pipes.push([start, end]);
      reader.reading = true;

      try {
        if (client.held.has(start)) {
          await heldUntilStopped(signal, (reject) => {
            stop = reject;
          });
        }

        const failure = client.failing.get(start);

        if (failure) throw failure;

        const writer = destination.getWriter();

        await writer.write(content.slice(start, end));
        await writer.close();

        return { bytesWritten: end - start, hash: "" };
      } finally {
        reader.reading = false;
      }
    }),
    read: jest.fn<Promise<Uint8Array>, [number, number]>(() =>
      Promise.reject(new Error("A frame's ranges are read with pipeTo"))
    ),
    reading: false,
    size,
  };

  return reader;
};

const fakeClient = ({
  content = MP4,
  size = content.length,
}: { content?: Uint8Array; size?: number } = {}): FakeClient => {
  const client: FakeClient = {
    close: jest.fn<void, []>(() => {
      client.closed = true;
    }),
    closed: false,
    createMediaSource: jest.fn(),
    failing: new Map(),
    held: new Set(),
    openFile: jest.fn((_file: AutonomiFileRef, options?: OperationOptions) => {
      if (options?.signal?.aborted) {
        return Promise.reject(options.signal.reason as Error);
      }

      const reader = fakeReader(content, size, client);

      client.readers.push(reader);

      return Promise.resolve(reader);
    }),
    readers: [],
  };

  mockConnect.mockResolvedValueOnce(client);

  return client;
};

const mockFetch = jest.fn((_url: string, _init?: RequestInit) =>
  Promise.resolve({ status: worker.answers ? 206 : 404 } as Response)
);

const setServiceWorkers = (controls = true): void => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      controller: controls
        ? { postMessage: jest.fn(), scriptURL: WORKER_SCRIPT }
        : undefined,
      getRegistrations: () =>
        Promise.resolve([
          { active: { scriptURL: WORKER_SCRIPT }, scope: `${ORIGIN}/` },
        ]),
      register: jest.fn(),
    }),
  });
};

const capture = (
  video: FakeVideo,
  options: Omit<CaptureAutonomiFrameOptions, "element"> = {},
  file: AutonomiFileRef = ADDRESS
): Promise<Awaited<ReturnType<typeof captureAutonomiFrame>>> =>
  captureAutonomiFrame(file, {
    ...options,
    element: video as unknown as HTMLVideoElement,
  });

const failureOf = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => new Error("resolved"),
    (error: unknown) => error
  );

const waitFor = async (condition: () => boolean): Promise<void> => {
  for (let round = 0; round < 500 && !condition(); round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 2);
    });
  }

  if (!condition()) throw new Error("waited in vain");
};

const frameRefusal = (
  reason: AutonomiFrameFailure,
  message: string
): Record<string, unknown> => ({
  message,
  name: "AutonomiFrameError",
  reason,
});

const pipesOf = (client: FakeClient): [number, number][][] =>
  client.readers.map(({ pipes }) => pipes);

const readsAt = (client: FakeClient, start: number): boolean =>
  client.readers.some(
    ({ pipes, reading }) => reading && pipes.some(([from]) => from === start)
  );

describe("reading a frame of a video by streaming it", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "RTCPeerConnection", {
      configurable: true,
      value: jest.fn(),
      writable: true,
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: mockFetch,
      writable: true,
    });
    Object.defineProperty(globalThis, "WritableStream", {
      configurable: true,
      value: WebWritableStream,
      writable: true,
    });
    Object.assign(HTMLCanvasElement.prototype, {
      getContext: jest.fn(() => ({ drawImage: jest.fn() })),
      toBlob(
        this: HTMLCanvasElement,
        callback: BlobCallback,
        type?: string,
        quality?: number
      ) {
        encoded.push({ height: this.height, quality, type, width: this.width });
        later(() =>
          callback({
            arrayBuffer: () => Promise.resolve(Uint8Array.from(PICTURE).buffer),
            type: type ?? "image/png",
          } as unknown as Blob)
        );
      },
    });
  });

  beforeEach(() => {
    mockConnect.mockReset();
    mockFetch.mockClear();
    encoded.length = 0;
    order.length = 0;
    worker.answers = true;
    setServiceWorkers();
  });

  afterEach(() => {
    closeAutonomiClient();
    jest.useRealTimers();
  });

  afterAll(() => {
    Reflect.deleteProperty(globalThis, "WritableStream");
  });

  describe("the frame", () => {
    it("is read at the middle of the video, as a JPEG at most 640 pixels on its longest side, with the video's length", async () => {
      fakeClient();

      const video = presentingVideo();
      const frame = await capture(video);

      expect(video.seeks).toStrictEqual([100]);
      expect(encoded).toStrictEqual([
        { height: 360, quality: 0.82, type: "image/jpeg", width: 640 },
      ]);
      expect(frame).toStrictEqual({
        bytes: PICTURE,
        contentType: "image/jpeg",
        duration: 200,
        height: 360,
        width: 640,
      });
    });

    it("is read with an element muted and never shown, its metadata alone loaded first, from the stream worker's address for the file, typed as its format", async () => {
      fakeClient();

      const video = presentingVideo();

      await capture(video);

      const [source] = video.sources.map((src) => new URL(src));

      expect([
        video.muted,
        video.preload,
        video.crossOrigin,
        video.attributes.has("playsinline"),
      ]).toStrictEqual([true, "metadata", "anonymous", true]);
      expect(`${source.origin}${source.pathname}`).toMatch(
        new RegExp(`^${ORIGIN}/__autonomi_stream/[\\da-f]{32}/file$`, "u")
      );
      expect(Object.fromEntries(source.searchParams)).toStrictEqual({
        name: `${ADDRESS}.mp4`,
        size: String(SIZE),
        type: "video/mp4",
      });
      expect(
        mockFetch.mock.calls.map(([url, init]) => [
          url,
          init?.method,
          (init?.headers as Record<string, string> | undefined)?.Range,
        ])
      ).toStrictEqual([[video.sources[0], "HEAD", "bytes=0-0"]]);
      expect(video.load).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["the start", 0, 0],
      ["a quarter of it", 0.25, 50],
      ["its end, a tenth of a second before it", 1, 199.9],
    ])("is read at %s when `at` says", async (_where, at, seekedTo) => {
      fakeClient();

      const video = presentingVideo();

      await capture(video, { at });

      expect(video.seeks).toStrictEqual([seekedTo]);
    });

    it("is drawn at its own size when smaller than maxWidth, and a tall video by its height", async () => {
      fakeClient();

      const small = presentingVideo();
      const tall = presentingVideo();

      small.metadata = { duration: 10, videoHeight: 240, videoWidth: 320 };
      tall.metadata = { duration: 10, videoHeight: 1920, videoWidth: 1080 };

      const frames = [
        await capture(small, { maxWidth: 1920 }),
        await capture(tall, { maxWidth: 320 }),
      ];

      expect(frames.map(({ height, width }) => [width, height])).toStrictEqual([
        [320, 240],
        [180, 320],
      ]);
    });

    it("of a file that gives no length is its first, loaded with no seek, its length 0", async () => {
      fakeClient();

      const video = presentingVideo();

      video.metadata = {
        duration: Number.POSITIVE_INFINITY,
        videoHeight: 720,
        videoWidth: 1280,
      };

      const frame = await capture(video);

      expect([video.seeks, video.preload]).toStrictEqual([[], "auto"]);
      expect(frame).toMatchObject({ duration: 0, height: 360, width: 640 });
    });
  });

  describe("reading the file", () => {
    it("reads its first 4,100 bytes first, then its index ahead of the element, then each range the element asks for, every one by a reader of its own: opened, read once, closed", async () => {
      const client = fakeClient();

      await capture(presentingVideo());

      expect(pipesOf(client)).toStrictEqual([
        [[0, 4100]],
        [[0, MIB]],
        [[SIZE - 64 * KIB, SIZE]],
        [[0, MIB]],
        [[MIDDLE, MIDDLE + MIB]],
      ]);
      expect(client.readers.every(({ closed }) => closed)).toBe(true);
    });

    it("reads a private file by its DataMap: every reader opened with it, and the stream named private-file", async () => {
      const client = fakeClient();
      const video = presentingVideo();
      const dataMap = Uint8Array.from({ length: 68 }, (_, index) => index);

      await capture(video, {}, { dataMap });

      expect(client.openFile.mock.calls.map(([file]) => file)).toStrictEqual(
        Array.from({ length: 5 }, () => ({ dataMap }))
      );
      expect(new URL(video.sources[0]).searchParams.get("name")).toBe(
        `${PRIVATE_FILE_NAME}.mp4`
      );
      expect(encoded).toHaveLength(1);
    });

    it("answers the element's reads with the file's bytes, through no media source of the SDK's and no reader's read()", async () => {
      const client = fakeClient();
      const video = presentingVideo();

      await capture(video);

      expect(
        video.answers.map(({ bytes, ok }) => [ok, new Uint8Array(bytes ?? [])])
      ).toStrictEqual([
        [true, MP4.slice(0, MIB)],
        [true, MP4.slice(MIDDLE, MIDDLE + MIB)],
      ]);
      expect(client.createMediaSource).not.toHaveBeenCalled();
      expect(
        client.readers.some(({ read }) => read.mock.calls.length > 0)
      ).toBe(false);
    });

    it("keeps the stream worker awake while it reads, and no more once it is done", async () => {
      jest.useFakeTimers();
      fakeClient();

      const video = presentingVideo();
      const { controller } = navigator.serviceWorker as unknown as {
        controller: { postMessage: jest.Mock };
      };

      video.metadata = "never";

      const reading = failureOf(capture(video));

      await jest.advanceTimersByTimeAsync(2 * AUTONOMI_STREAM_AWAKE_MS + 10);

      const whileReading = controller.postMessage.mock.calls.length;

      await jest.advanceTimersByTimeAsync(AUTONOMI_FRAME_TIMEOUT_MS);
      await reading;

      const done = controller.postMessage.mock.calls.length;

      await jest.advanceTimersByTimeAsync(3 * AUTONOMI_STREAM_AWAKE_MS);

      expect([
        whileReading,
        controller.postMessage.mock.calls.length,
      ]).toStrictEqual([2, done]);
      expect(controller.postMessage).toHaveBeenLastCalledWith({
        type: "autonomi-stream-awake",
      });
    });
  });

  describe("waiting for the frame to be decoded", () => {
    it("waits, without the browser's frame callback, for the element to have the frame's data", async () => {
      fakeClient();

      const video = new FakeVideo();

      video.seekEnds = "no-data";

      const reading = capture(video);

      await waitFor(() => video.seeked === 1);

      const before = encoded.length;

      video.readyState = 3;
      video.fire("canplay");
      await reading;

      expect([before, encoded.length]).toStrictEqual([0, 1]);
    });

    it("draws a frame whose data the element has once a while has passed, where the browser presents none (a hidden tab)", async () => {
      jest.useFakeTimers();
      fakeClient();

      const video = presentingVideo();

      video.presents = false;

      const reading = capture(video);

      await jest.advanceTimersByTimeAsync(10);

      const before = encoded.length;

      await jest.advanceTimersByTimeAsync(AUTONOMI_FRAME_SETTLE_MS + 10);
      await reading;

      expect([before, encoded.length]).toStrictEqual([0, 1]);
      expect(video.callbacks.size).toBe(0);
    });
  });

  describe("letting go of the stream", () => {
    it("empties the element, then lets go of the stream at once once the picture is made, the reads under way stopped; the network client let go of", async () => {
      jest.useFakeTimers({ advanceTimers: true });

      const client = fakeClient();
      const video = presentingVideo();

      client.held.add(SIZE - 64 * KIB);
      await capture(video);

      expect(order).toStrictEqual(["emptied", "reader closed while reading"]);
      expect(video.attributes.has("src")).toBe(false);
      expect(client.readers.every(({ closed }) => closed)).toBe(true);

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("lets go of the stream as soon as the signal aborts, the element's read under way stopped, and rejects as cancelled", async () => {
      const client = fakeClient();
      const video = presentingVideo();
      const stop = new AbortController();

      client.held.add(MIDDLE);

      const reading = failureOf(capture(video, { signal: stop.signal }));

      await waitFor(() => readsAt(client, MIDDLE));
      stop.abort();

      await expect(reading).resolves.toMatchObject(CANCELLED);
      expect(order).toStrictEqual(["emptied", "reader closed while reading"]);
      expect(client.readers.every(({ closed }) => closed)).toBe(true);
      await waitFor(() => video.answers.length === 2);
      expect(video.answers[1]).toStrictEqual({
        error: "The stream of the frame was closed",
        ok: false,
      });
    });

    it("gives up after a minute as the network taking too long, letting go of the stream", async () => {
      jest.useFakeTimers();

      const client = fakeClient();
      const video = presentingVideo();

      video.metadata = "never";
      client.held.add(SIZE - 64 * KIB);

      const reading = failureOf(capture(video));

      await jest.advanceTimersByTimeAsync(AUTONOMI_FRAME_TIMEOUT_MS - 1);

      const before = order.length;

      await jest.advanceTimersByTimeAsync(1);

      expect([AUTONOMI_FRAME_TIMEOUT_MS, before]).toStrictEqual([60_000, 0]);
      await expect(reading).resolves.toMatchObject({
        message: "The Autonomi network took too long to answer",
        name: "AutonomiDownloadError",
        reason: "timeout",
      });
      expect(order).toStrictEqual(["emptied", "reader closed while reading"]);
    });

    it("asks nothing of the network for a signal aborted already", async () => {
      const video = presentingVideo();
      const stop = new AbortController();

      stop.abort();

      await expect(
        capture(video, { signal: stop.signal })
      ).rejects.toMatchObject(CANCELLED);
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  describe("what has no frame", () => {
    it("refuses a video over 8 GB with its size before anything of it is read, its reader closed", async () => {
      const size = AUTONOMI_STREAM_MAX_BYTES + 1;
      const client = fakeClient({ content: MP4.slice(0, 8000), size });
      const video = presentingVideo();

      await expect(capture(video)).rejects.toMatchObject({
        ...frameRefusal(
          "too-large",
          "The video at that address is larger than 8 GB, too large to read a frame of here"
        ),
        size,
      });
      expect(pipesOf(client)).toStrictEqual([[]]);
      expect(client.readers[0].closed).toBe(true);
      expect([mockFetch.mock.calls.length, video.sources]).toStrictEqual([
        0,
        [],
      ]);
    });

    it.each([
      [
        "a picture, named",
        JPEG,
        frameRefusal(
          "not-video",
          "The file at that address is a JPEG image, not a video"
        ),
      ],
      [
        "a sound file, named",
        MP3,
        frameRefusal(
          "not-video",
          "The file at that address is an MP3 sound file, not a video"
        ),
      ],
      [
        "a video only the OS's own decoder plays",
        AVI,
        frameRefusal("undecodable", UNDECODABLE),
      ],
    ])(
      "refuses %s from its first bytes, the element never given it, nothing more read",
      async (_what, content, refusal) => {
        const client = fakeClient({ content });
        const video = presentingVideo();

        await expect(capture(video)).rejects.toMatchObject(refusal);
        expect(video.sources).toStrictEqual([]);
        expect(pipesOf(client)).toStrictEqual([[[0, 4100]]]);
        expect(client.readers[0].closed).toBe(true);
      }
    );

    it("answers that no frame could be decoded when the browser cannot play the file, or it has no picture", async () => {
      fakeClient();

      const unplayable = presentingVideo();
      const silent = presentingVideo();

      unplayable.metadata = "error";
      silent.metadata = { duration: 30, videoHeight: 0, videoWidth: 0 };

      await expect(capture(unplayable)).rejects.toMatchObject(
        frameRefusal("undecodable", UNDECODABLE)
      );
      await expect(capture(silent)).rejects.toMatchObject(
        frameRefusal("undecodable", UNDECODABLE)
      );
    });

    it("answers a stream whose reads failed as a failed download", async () => {
      const client = fakeClient();
      const video = presentingVideo();

      client.failing.set(MIDDLE, new Error("Record not found"));

      await expect(capture(video)).rejects.toMatchObject({
        message: "The download from the Autonomi network failed",
        name: "AutonomiDownloadError",
        reason: "failed",
      });
      expect(video.answers[1]).toStrictEqual({
        error: "Record not found",
        ok: false,
      });
    });
  });

  describe("where the page cannot stream", () => {
    it("reads nothing in a tab the stream worker does not control, saying that a reload helps", async () => {
      setServiceWorkers(false);

      const client = fakeClient();

      await expect(capture(presentingVideo())).rejects.toMatchObject(
        frameRefusal(
          "not-streamed",
          "Streaming could not start in this tab. Reload the page and try again"
        )
      );
      expect(client.openFile).not.toHaveBeenCalled();
    });

    it("reads no more than the first bytes when the worker does not answer after all, the element never given the stream", async () => {
      worker.answers = false;

      const client = fakeClient();
      const video = presentingVideo();

      await expect(capture(video)).rejects.toMatchObject({
        name: "AutonomiFrameError",
        reason: "not-streamed",
      });
      expect(pipesOf(client)).toStrictEqual([[[0, 4100]]]);
      expect(video.sources).toStrictEqual([]);
    });
  });

  describe("its options", () => {
    it.each([
      ["an at below 0", { at: -0.1 }],
      ["an at above 1", { at: 1.5 }],
      ["an at that is no number", { at: Number.NaN }],
      ["a maxWidth of 0", { maxWidth: 0 }],
      ["a maxWidth over 1920", { maxWidth: 1921 }],
      ["a maxWidth not whole", { maxWidth: 320.5 }],
    ])("refuses %s, asking nothing of the network", async (_what, options) => {
      await expect(capture(presentingVideo(), options)).rejects.toBeInstanceOf(
        TypeError
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("refuses an empty DataMap as it refuses text that is not an address, asking nothing of the network", async () => {
      await expect(
        capture(presentingVideo(), {}, { dataMap: new Uint8Array(0) })
      ).rejects.toMatchObject({
        name: "AutonomiDownloadError",
        reason: "invalid-address",
      });
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("tells as it connects and finds the file", async () => {
      fakeClient();

      const progress: string[] = [];

      await capture(presentingVideo(), {
        onProgress: ({ phase }) => progress.push(phase),
      });

      expect(progress).toStrictEqual(["connecting", "locating"]);
    });
  });
});
