import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  AUTONOMI_HEAD_TIMEOUT_MS,
  AUTONOMI_STREAM_CONTROL_TIMEOUT_MS,
  AUTONOMI_STREAM_MAX_BYTES,
  AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES,
  AUTONOMI_VIDEO_DOWNLOAD_TIMEOUT_MS,
  AUTONOMI_VIDEO_OPEN_TIMEOUT_MS,
  type AutonomiStream,
  type AutonomiVideo,
  autonomiVideoFromBytes,
  type AutonomiVideoProgress,
  openAutonomiStream,
  openAutonomiVideo,
  openFailureText,
  PRIVATE_FILE_NAME,
  readAutonomiHead,
} from "utils/apps/autonomiMedia";
import {
  AUTONOMI_IDLE_CLOSE_MS,
  type AutonomiFileRef,
  closeAutonomiClient,
} from "utils/apps/autonomiSource";
import { type MediaSignature, sniffMedia } from "utils/mediaSignature";


type OperationOptions = { onProgress?: unknown; signal?: AbortSignal };
type MediaOptions = OperationOptions & {
  primePlayback?: boolean;
  scope?: string;
  serviceWorkerUrl?: string;
};
type FakeMedia = {
  close: jest.Mock<void, []>;
  file: { address: string; contentType: string; name: string; size: number };
  url: string;
};
type FakeReader = {
  close: jest.Mock<void, []>;
  read: jest.Mock<Promise<Uint8Array>, [number, number, OperationOptions?]>;
  size: number;
};
type FakeClient = {
  close: jest.Mock<void, []>;
  closed: boolean;
  createMediaSource: jest.Mock<
    Promise<FakeMedia>,
    [AutonomiFileRef, MediaOptions]
  >;
  download: jest.Mock<
    Promise<{ bytes: Uint8Array }>,
    [AutonomiFileRef, OperationOptions]
  >;
  medias: FakeMedia[];
  openFile: jest.Mock<Promise<FakeReader>, [AutonomiFileRef, OperationOptions]>;
};

const mockConnect = jest.fn<Promise<FakeClient>, [OperationOptions]>();
const mockMediaAvailable = jest.fn(() => true);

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
          media: { available: mockMediaAvailable(), missing: [] },
          read: { available: true, missing: [] },
        },
      }) as unknown as ReturnType<typeof AntSdk.getBrowserCapabilities>,
  }),
  { virtual: true }
);

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const DATA_MAP = Uint8Array.from({ length: 68 }, (_, index) => index);
const ORIGIN = window.location.origin;
const WORKER_SCRIPT = `${ORIGIN}/autonomi-stream-sw.js`;

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const MOV = fileOf(
  "0000001466747970717420200000020071742020000000087769646500005ff36d646174"
);
const MKV = fileOf(
  "1a45dfa3a34286810142f7810142f2810442f381084282886d6174726f736b6142878104428581021853806701000000"
);
const MP3 = fileOf(
  "49443304000000000023545353450000000f0000034c61766636322e31322e3130300000000000000000000000fffb40"
);
const AVI = fileOf(
  "5249464614000100415649204c495354ca2200006864726c61766968380000006a040100a86100000000000010090000"
);
const ZIP = fileOf(
  "504b0304140000000000169c475de64d66c00f0000000f000000090000006e6f"
);
const JPEG = fileOf(
  "ffd8ffe100984578696600004d4d002a000000080005011a0005000000010000004a011b000500000001000000520128"
);
const TEXT = Uint8Array.from(
  "just some text\n",
  (character) => character.codePointAt(0) ?? 0
);

const CANCELLED = {
  message: "Opening the video was cancelled",
  name: "AbortError",
};
const OVER_STREAM_BYTES = AUTONOMI_STREAM_MAX_BYTES + 1;
const TOO_LARGE_TO_STREAM =
  "The video at that address is larger than 8 GB, too large to play here";
const videoRefusal = (message: string): Record<string, unknown> => ({
  message,
  name: "AutonomiVideoError",
});
const downloadRefusal = (
  reason: string,
  message?: string
): Record<string, unknown> => ({
  name: "AutonomiDownloadError",
  reason,
  ...(message !== undefined && { message }),
});

const sdkError = (code: string, message: string, cause?: unknown): Error =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { code, name: "AutonomiError" }
  );

const abortedBy = (signal?: AbortSignal): Promise<never> =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    });
  });

const failureOf = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => new Error("resolved"),
    (error: unknown) => error
  );

const formatOf = (bytes: Uint8Array): MediaSignature => {
  const format = sniffMedia(bytes);

  if (!format) throw new Error("No format");

  return format;
};

const thrownBy = (call: () => unknown): unknown => {
  try {
    call();
  } catch (error) {
    return error;
  }

  return new Error("threw nothing");
};

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const worker = { answers: true, served: MP4, sessions: 0 };

const fakeMedia = (file: AutonomiFileRef, size: number): FakeMedia => {
  worker.sessions += 1;

  const address = typeof file === "string" ? file : "";
  const name = address ? `public-file-${address.slice(0, 16)}.bin` : "file";
  const url = new URL(
    `/__autonomi_stream/${worker.sessions.toString(16).padStart(32, "0")}/file`,
    ORIGIN
  );

  url.searchParams.set("size", String(size));
  url.searchParams.set("type", "application/octet-stream");
  url.searchParams.set("name", name);

  return {
    close: jest.fn<void, []>(),
    file: { address, contentType: "application/octet-stream", name, size },
    url: url.href,
  };
};

const readerOf = (content: Uint8Array, size = content.length): FakeReader => ({
  close: jest.fn<void, []>(),
  read: jest.fn((start: number, length: number) =>
    Promise.resolve(content.slice(start, start + length))
  ),
  size,
});

const fakeClient = ({
  content = MP4,
  size = content.length,
}: { content?: Uint8Array; size?: number } = {}): FakeClient => {
  const client: FakeClient = {
    close: jest.fn<void, []>(() => {
      client.closed = true;
    }),
    closed: false,
    createMediaSource: jest.fn(
      (file: AutonomiFileRef, _options: MediaOptions) => {
        const media = fakeMedia(file, size);

        client.medias.push(media);

        return Promise.resolve(media);
      }
    ),
    download: jest.fn((_file: AutonomiFileRef, _options: OperationOptions) =>
      Promise.resolve({ bytes: content })
    ),
    medias: [],
    openFile: jest.fn((_file: AutonomiFileRef, _options: OperationOptions) =>
      Promise.resolve(readerOf(content, size))
    ),
  };

  mockConnect.mockResolvedValueOnce(client);
  worker.served = content;

  return client;
};

const rangeOf = (init?: RequestInit): string =>
  (init?.headers as Record<string, string> | undefined)?.Range ?? "";

const mockFetch = jest.fn((_url: string, init?: RequestInit) => {
  if (init?.signal?.aborted) {
    return Promise.reject(
      Object.assign(new Error("aborted"), { name: "AbortError" })
    );
  }
  if (!worker.answers) {
    return Promise.resolve({
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      status: 404,
    } as Response);
  }

  const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(rangeOf(init)) ?? [];
  const bytes = worker.served.slice(Number(start), Number(end) + 1);

  return Promise.resolve({
    arrayBuffer: () => Promise.resolve(bytes.buffer),
    status: 206,
  } as Response);
});

const workerRequests = (): [string, string][] =>
  mockFetch.mock.calls.map(([, init]) => [
    init?.method ?? "GET",
    rangeOf(init),
  ]);

const rangeReads = async (client: FakeClient): Promise<number> =>
  (
    await Promise.all(
      client.openFile.mock.results.map(
        ({ value }) => value as Promise<FakeReader>
      )
    )
  ).reduce((count, reader) => count + reader.read.mock.calls.length, 0);

type FakeWorker = { scriptURL: string };
type FakeRegistration = {
  active?: FakeWorker;
  installing?: FakeWorker;
  scope: string;
  waiting?: FakeWorker;
};
type FakeServiceWorkers = EventTarget & {
  claims: boolean;
  controller?: FakeWorker;
  getRegistrations: jest.Mock<Promise<FakeRegistration[]>, []>;
  register: jest.Mock<
    Promise<FakeRegistration>,
    [string, RegistrationOptions?]
  >;
  registrations: FakeRegistration[];
};

const fakeServiceWorkers = (): FakeServiceWorkers => {
  const workers: FakeServiceWorkers = Object.assign(new EventTarget(), {
    claims: true,
    getRegistrations: jest.fn(() =>
      Promise.resolve([...workers.registrations])
    ),
    register: jest.fn((script: string, options?: RegistrationOptions) => {
      const registration: FakeRegistration = {
        installing: { scriptURL: script },
        scope: new URL(options?.scope ?? "/", ORIGIN).href,
      };
      const activate = (): void => {
        registration.active = registration.installing;
        registration.installing = undefined;
        workers.controller = registration.active;
        workers.dispatchEvent(new Event("controllerchange"));
      };

      workers.registrations.push(registration);
      if (workers.claims) setTimeout(activate, 50);

      return Promise.resolve(registration);
    }),
    registrations: [] as FakeRegistration[],
  });

  return workers;
};

let serviceWorkers: FakeServiceWorkers;

const setServiceWorkers = (value?: FakeServiceWorkers): void => {
  if (value) {
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value,
    });
  } else {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  }
};

const controlledPage = (): void => {
  serviceWorkers.registrations.push({
    active: { scriptURL: WORKER_SCRIPT },
    scope: `${ORIGIN}/`,
  });
  serviceWorkers.controller = { scriptURL: WORKER_SCRIPT };
};

const uncontrolledPage = (): void => {
  controlledPage();
  serviceWorkers.controller = undefined;
};

const opened: AutonomiVideo[] = [];

const open = async (
  options: Parameters<typeof openAutonomiVideo>[1] = {}
): Promise<AutonomiVideo> => {
  const video = await openAutonomiVideo(ADDRESS, options);

  opened.push(video);

  return video;
};

describe("opening a video from the Autonomi network", () => {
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
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:http://localhost/video"),
      revokeObjectURL: jest.fn(),
    });
  });

  beforeEach(() => {
    mockConnect.mockReset();
    mockFetch.mockClear();
    mockMediaAvailable.mockReturnValue(true);
    jest.mocked(URL.createObjectURL).mockClear();
    jest.mocked(URL.revokeObjectURL).mockClear();
    worker.answers = true;
    serviceWorkers = fakeServiceWorkers();
    setServiceWorkers(serviceWorkers);
  });

  afterEach(() => {
    opened.splice(0).forEach((video) => video.close());
    closeAutonomiClient();
    jest.useRealTimers();
  });

  describe("streaming", () => {
    it("registers the stream worker on first use and streams through it", async () => {
      const client = fakeClient();
      const progress: AutonomiVideoProgress[] = [];
      const video = await open({ onProgress: (step) => progress.push(step) });

      expect(serviceWorkers.register).toHaveBeenCalledWith(WORKER_SCRIPT, {
        scope: "/",
      });
      expect(client.createMediaSource).toHaveBeenCalledWith(
        ADDRESS,
        expect.objectContaining({
          scope: "/",
          serviceWorkerUrl: "/autonomi-stream-sw.js",
        })
      );
      expect(progress).toStrictEqual([
        { phase: "connecting" },
        { phase: "locating" },
        { phase: "checking" },
        { kind: "video", phase: "starting" },
      ]);
      expect(video).toMatchObject({
        address: ADDRESS,
        mime: "video/mp4",
        name: "711c7e20…0bb7078a.mp4",
        playerType: "video/mp4",
        size: MP4.length,
        streamed: true,
      });
      expect(video.file).toBeUndefined();
    });

    it("reads the first bytes through the worker, as a range", async () => {
      const client = fakeClient();

      await open();

      const [url, init] = mockFetch.mock.calls[0];

      expect(url).toBe(client.medias[0].url);
      expect(rangeOf(init)).toBe("bytes=0-4099");
    });

    it("asks the SDK to prime the source for the player, which a file opened by its address alone would not be", async () => {
      const client = fakeClient();

      await open();

      expect(client.medias[0].file.contentType).toBe(
        "application/octet-stream"
      );
      expect(client.createMediaSource.mock.calls[0][1].primePlayback).toBe(
        true
      );
    });

    it("gives the stream a type and a name the worker answers with", async () => {
      fakeClient();

      const { src } = await open();
      const url = new URL(src);

      expect(url.pathname).toMatch(/^\/__autonomi_stream\/[\da-f]{32}\/file$/);
      expect(url.searchParams.get("type")).toBe("video/mp4");
      expect(url.searchParams.get("name")).toBe(`${ADDRESS}.mp4`);
      expect(url.searchParams.get("size")).toBe(String(MP4.length));
    });

    it.each([
      ["QuickTime as MP4", MOV, "video/mp4", "video/mp4", ".mov"],
      ["Matroska as WebM", MKV, "video/webm", "video/webm", ".mkv"],
      [
        "MP3 as itself, to a player told video/mp4",
        MP3,
        "audio/mpeg",
        "video/mp4",
        ".mp3",
      ],
    ])("streams %s", async (_label, content, type, playerType, ext) => {
      fakeClient({ content });

      const video = await open();

      expect(new URL(video.src).searchParams.get("type")).toBe(type);
      expect(video.playerType).toBe(playerType);
      expect(video.name.endsWith(ext)).toBe(true);
    });

    it("uses the worker that controls the page already, registering nothing", async () => {
      controlledPage();
      fakeClient();

      await expect(open()).resolves.toMatchObject({ streamed: true });
      expect(serviceWorkers.register).not.toHaveBeenCalled();
    });

    it("streams a private file by its DataMap, which the media source is made with, named private-file", async () => {
      const client = fakeClient();
      const video = await openAutonomiVideo({ dataMap: DATA_MAP });

      opened.push(video);

      expect(client.createMediaSource.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(video).toMatchObject({
        address: undefined,
        name: `${PRIVATE_FILE_NAME}.mp4`,
        streamed: true,
      });
      expect(new URL(video.src).searchParams.get("name")).toBe(
        `${PRIVATE_FILE_NAME}.mp4`
      );
    });

    it("keeps the network client open while the video is, and lets it close after", async () => {
      jest.useFakeTimers();
      controlledPage();

      const client = fakeClient();
      const video = await open();

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS * 3);

      expect(client.close).not.toHaveBeenCalled();

      video.close();
      video.close();

      expect(client.medias[0].close).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

      expect(client.close).toHaveBeenCalledTimes(1);
    });
  });

  describe("downloading whole instead", () => {
    it("downloads at once in a tab the worker will not take over", async () => {
      uncontrolledPage();

      const client = fakeClient();
      const progress: string[] = [];
      const video = await open({
        onProgress: (step) => progress.push(step.phase),
      });

      expect(client.createMediaSource).not.toHaveBeenCalled();
      expect(client.download.mock.calls[0][0]).toBe(ADDRESS);
      expect(progress).toStrictEqual([
        "connecting",
        "locating",
        "checking",
        "downloading",
        "downloading",
        "starting",
      ]);
      expect(video).toMatchObject({
        mime: "video/mp4",
        src: "blob:http://localhost/video",
        streamed: false,
      });
    });

    it("downloads a private file whole by its DataMap, the first bytes and the download read by it, the File named private-file", async () => {
      uncontrolledPage();

      const client = fakeClient();
      const video = await openAutonomiVideo({ dataMap: DATA_MAP });

      opened.push(video);

      expect(client.openFile.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(client.download.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(video.file?.name).toBe(`${PRIVATE_FILE_NAME}.mp4`);
      expect(video).toMatchObject({ address: undefined, streamed: false });
    });

    it("waits only a few seconds for a new worker to take the page", async () => {
      jest.useFakeTimers();
      serviceWorkers.claims = false;

      const client = fakeClient();
      const opening = open();

      await jest.advanceTimersByTimeAsync(
        AUTONOMI_STREAM_CONTROL_TIMEOUT_MS - 1
      );

      expect(client.download).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);

      await expect(opening).resolves.toMatchObject({ streamed: false });
      expect(client.createMediaSource).not.toHaveBeenCalled();
    });

    it.each([
      [
        "another worker at the scope, which it leaves alone",
        () =>
          serviceWorkers.registrations.push({
            active: { scriptURL: `${ORIGIN}/other-sw.js` },
            scope: `${ORIGIN}/`,
          }),
      ],
      ["no service workers", () => setServiceWorkers()],
      [
        "an SDK that says the browser cannot stream",
        () => mockMediaAvailable.mockReturnValue(false),
      ],
      [
        "a worker that would not register",
        () =>
          serviceWorkers.register.mockRejectedValue(
            new DOMException("Not secure", "SecurityError")
          ),
      ],
    ])("downloads with %s", async (_label, arrange) => {
      arrange();

      const client = fakeClient();

      await expect(open()).resolves.toMatchObject({ streamed: false });
      expect(client.createMediaSource).not.toHaveBeenCalled();
      expect(client.download.mock.calls[0][1].signal).toBeInstanceOf(
        AbortSignal
      );
    });

    it("downloads when the worker does not answer after all, closing the stream", async () => {
      worker.answers = false;

      const client = fakeClient();

      await expect(open()).resolves.toMatchObject({ streamed: false });
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it("downloads when the SDK makes no media source of a file it could stream", async () => {
      const client = fakeClient();

      client.createMediaSource.mockRejectedValue(
        sdkError(
          "MEDIA_FAILED",
          "The media service worker did not take control of this page; reload once and retry"
        )
      );

      await expect(open()).resolves.toMatchObject({ streamed: false });
    });

    it("keeps the file alone for the player and the decoder, typed by its bytes", async () => {
      uncontrolledPage();
      fakeClient({ content: MKV });

      const video = await open();

      expect(video.file).toBeInstanceOf(File);
      expect(video.file).toMatchObject({
        name: `${ADDRESS}.mkv`,
        size: MKV.length,
        type: "video/webm",
      });
      expect(URL.createObjectURL).toHaveBeenCalledWith(video.file);
      expect(Object.keys(video)).not.toContain("bytes");

      video.close();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith(video.src);
    });

    it("downloads a format only the decoder plays, for the decoder", async () => {
      const client = fakeClient({ content: AVI });
      const video = await open();

      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
      expect(video).toMatchObject({
        name: "711c7e20…0bb7078a.avi",
        playerType: "video/mp4",
        streamed: false,
      });
      expect(video.file?.name).toBe(`${ADDRESS}.avi`);
    });

    it("reads the first bytes before downloading, then only the download's progress", async () => {
      uncontrolledPage();

      const client = fakeClient({ content: MKV });

      await open();

      const reader = await (client.openFile.mock.results[0]
        ?.value as Promise<FakeReader>);

      expect(reader.read).toHaveBeenCalledWith(0, 4100, expect.anything());
      expect(reader.close).toHaveBeenCalledTimes(1);
      expect(client.download).toHaveBeenCalledTimes(1);
    });
  });

  describe("refusals", () => {
    it("refuses an image, naming it, and lets go of the stream and the client", async () => {
      jest.useFakeTimers();

      const client = fakeClient({ content: JPEG });
      const failure = failureOf(open());

      await jest.advanceTimersByTimeAsync(100);

      await expect(failure).resolves.toMatchObject(
        videoRefusal("The file at that address is a JPEG image, not a video")
      );
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("refuses what is neither sound nor video", async () => {
      fakeClient({ content: TEXT });

      await expect(open()).rejects.toMatchObject(
        videoRefusal("The file at that address is not a video or sound file")
      );
    });

    it("refuses a file that is not a video before downloading it, in a tab that does not stream", async () => {
      uncontrolledPage();

      const client = fakeClient({ content: JPEG });

      await expect(open()).rejects.toMatchObject(
        videoRefusal("The file at that address is a JPEG image, not a video")
      );
      expect(client.download).not.toHaveBeenCalled();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it("refuses a file over 8 GiB, letting go at once of the media source the SDK makes of it", async () => {
      const client = fakeClient({ size: OVER_STREAM_BYTES });

      await expect(open()).rejects.toMatchObject(
        videoRefusal(TOO_LARGE_TO_STREAM)
      );
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
      expect(workerRequests()).toStrictEqual([]);
      expect(client.download).not.toHaveBeenCalled();
    });

    it("refuses a file over 8 GiB the SDK makes no media source of, by its size", async () => {
      const client = fakeClient({ size: OVER_STREAM_BYTES });

      client.createMediaSource.mockRejectedValue(
        sdkError(
          "MEDIA_FAILED",
          "The media service worker did not take control of this page; reload once and retry"
        )
      );

      await expect(open()).rejects.toMatchObject(
        videoRefusal(TOO_LARGE_TO_STREAM)
      );
      expect(client.download).not.toHaveBeenCalled();
    });

    it("refuses a format only the decoder plays above 256 MiB, without downloading it", async () => {
      const client = fakeClient({
        content: AVI,
        size: AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1,
      });

      await expect(open()).rejects.toMatchObject(
        videoRefusal(
          "The file at that address is an AVI video, which plays here only after downloading all of it, and it is larger than 256 MB"
        )
      );
      expect(client.download).not.toHaveBeenCalled();
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it.each([
      [
        "a format only the decoder plays, over 256 MiB",
        AVI,
        AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1,
        "The file at that address is an AVI video, which plays here only after downloading all of it, and it is larger than 256 MB",
      ],
      [
        "a file over 8 GiB, which a reload would not help",
        MP4,
        OVER_STREAM_BYTES,
        TOO_LARGE_TO_STREAM,
      ],
      [
        "an archive",
        ZIP,
        ZIP.length,
        "The file at that address is a ZIP archive, not a video",
      ],
    ])(
      "refuses %s in a tab that does not stream, without downloading it",
      async (_label, content, size, message) => {
        uncontrolledPage();

        const client = fakeClient({ content, size });

        await expect(open()).rejects.toMatchObject(videoRefusal(message));
        expect(client.download).not.toHaveBeenCalled();
      }
    );

    it("words a refusal by the size the download itself found", async () => {
      uncontrolledPage();

      const client = fakeClient({ size: OVER_STREAM_BYTES });

      client.openFile.mockResolvedValueOnce(readerOf(MP4));

      await expect(open()).rejects.toMatchObject(
        videoRefusal(TOO_LARGE_TO_STREAM)
      );
      expect(client.download).not.toHaveBeenCalled();
    });

    it("asks for a reload when a tab that would not stream meets a file over 256 MiB", async () => {
      uncontrolledPage();
      fakeClient({ size: AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1 });

      await expect(open()).rejects.toMatchObject(
        videoRefusal(
          "Streaming could not start in this tab. Reload the page and try again"
        )
      );
    });

    it("says a browser that cannot stream needs the whole file, over 256 MiB", async () => {
      setServiceWorkers();
      fakeClient({ size: AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1 });

      await expect(open()).rejects.toMatchObject(
        videoRefusal(
          "This browser can only play that video after downloading all of it, and it is larger than 256 MB"
        )
      );
    });

    it("refuses text that is not an address before connecting", async () => {
      await expect(openAutonomiVideo("not an address")).rejects.toMatchObject(
        downloadRefusal("invalid-address")
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it.each([
      [
        "opening a video",
        () => openAutonomiVideo({ dataMap: new Uint8Array(0) }),
      ],
      [
        "opening a stream",
        () => openAutonomiStream({ dataMap: new Uint8Array(0) }),
      ],
      [
        "reading the first bytes",
        () => readAutonomiHead({ dataMap: new Uint8Array(0) }),
      ],
    ])(
      "refuses an empty DataMap as it refuses text that is not an address, before connecting: %s",
      async (_what, read) => {
        await expect(read()).rejects.toMatchObject(
          downloadRefusal("invalid-address")
        );
        expect(mockConnect).not.toHaveBeenCalled();
      }
    );
  });

  describe("cancel and time limits", () => {
    it("does nothing when cancelled before it starts", async () => {
      const controller = new AbortController();

      controller.abort();

      await expect(
        openAutonomiVideo(ADDRESS, { signal: controller.signal })
      ).rejects.toMatchObject(CANCELLED);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("stops while connecting", async () => {
      const controller = new AbortController();

      mockConnect.mockImplementation(({ signal }) => abortedBy(signal));

      const failure = failureOf(open({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);
    });

    it("stops while waiting for the worker to take the page", async () => {
      jest.useFakeTimers();
      serviceWorkers.claims = false;

      const controller = new AbortController();
      const client = fakeClient();
      const failure = failureOf(open({ signal: controller.signal }));

      await jest.advanceTimersByTimeAsync(1000);
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);
      expect(client.createMediaSource).not.toHaveBeenCalled();
      expect(client.download).not.toHaveBeenCalled();
    });

    it("stops while finding the file, and closes a media source that comes late", async () => {
      const controller = new AbortController();
      const client = fakeClient();
      const late = fakeMedia(ADDRESS, MP4.length);
      let resolveMedia: ((media: FakeMedia) => void) | undefined;

      controlledPage();
      client.createMediaSource.mockImplementation(
        () =>
          new Promise<FakeMedia>((resolve) => {
            resolveMedia = resolve;
          })
      );

      const failure = failureOf(open({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);

      resolveMedia?.(late);
      await tick();

      expect(late.close).toHaveBeenCalledTimes(1);
    });

    it("stops while checking the first bytes, closing the stream", async () => {
      controlledPage();

      const controller = new AbortController();
      const client = fakeClient();

      mockFetch.mockImplementationOnce((_url, init) =>
        abortedBy(init?.signal ?? undefined)
      );

      const failure = failureOf(open({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it("stops while downloading", async () => {
      uncontrolledPage();

      const controller = new AbortController();
      const client = fakeClient();

      client.download.mockImplementation((_address, { signal }) =>
        abortedBy(signal)
      );

      const failure = failureOf(open({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);
      expect(client.download.mock.calls[0][1].signal?.aborted).toBe(true);
    });

    it("gives up on starting a stream after two minutes", async () => {
      jest.useFakeTimers();
      controlledPage();

      const client = fakeClient();

      client.createMediaSource.mockImplementation((_address, { signal }) =>
        abortedBy(signal)
      );

      const failure = failureOf(open());

      await jest.advanceTimersByTimeAsync(AUTONOMI_VIDEO_OPEN_TIMEOUT_MS);

      await expect(failure).resolves.toMatchObject(
        downloadRefusal(
          "timeout",
          "The Autonomi network took too long to answer"
        )
      );
    });

    it("gives a whole download its thirty minutes, not the open's two", async () => {
      jest.useFakeTimers();
      uncontrolledPage();

      const client = fakeClient();
      const download = Promise.withResolvers<{ bytes: Uint8Array }>();

      client.download.mockImplementation((_address, { signal }) =>
        Promise.race([download.promise, abortedBy(signal)])
      );

      const opening = open();

      await jest.advanceTimersByTimeAsync(
        AUTONOMI_VIDEO_DOWNLOAD_TIMEOUT_MS - 1
      );
      download.resolve({ bytes: MP4 });

      await expect(opening).resolves.toMatchObject({ streamed: false });
      expect(AUTONOMI_VIDEO_DOWNLOAD_TIMEOUT_MS).toBe(30 * 60_000);
    });

    it("gives up on a whole download after thirty minutes", async () => {
      jest.useFakeTimers();
      uncontrolledPage();

      const client = fakeClient();

      client.download.mockImplementation((_address, { signal }) =>
        abortedBy(signal)
      );

      const failure = failureOf(open());

      await jest.advanceTimersByTimeAsync(AUTONOMI_VIDEO_DOWNLOAD_TIMEOUT_MS);

      await expect(failure).resolves.toMatchObject(
        downloadRefusal(
          "timeout",
          "The Autonomi network took too long to answer"
        )
      );
    });

    it("stops while reading the first bytes before a download", async () => {
      uncontrolledPage();

      const controller = new AbortController();
      const client = fakeClient();
      const reader = readerOf(MP4);

      reader.read.mockImplementation((_start, _length, options) =>
        abortedBy(options?.signal)
      );
      client.openFile.mockResolvedValueOnce(reader);

      const failure = failureOf(open({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);
      expect(reader.close).toHaveBeenCalledTimes(1);
      expect(client.download).not.toHaveBeenCalled();
    });
  });

  describe("failures", () => {
    it("says when nothing is stored at the address", async () => {
      controlledPage();

      const client = fakeClient();

      client.createMediaSource.mockRejectedValue(
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file",
          new Error("record 711c not found")
        )
      );

      await expect(open()).rejects.toMatchObject(
        downloadRefusal("not-found", "Not found on the Autonomi network")
      );
    });

    it("says when the connection broke", async () => {
      controlledPage();

      const client = fakeClient();

      client.createMediaSource.mockRejectedValue(
        sdkError("CLIENT_CLOSED", "Autonomi client is closed")
      );

      await expect(open()).rejects.toMatchObject(
        downloadRefusal("unreachable", "Could not reach the Autonomi network")
      );
    });

    it("says when the network cannot be reached", async () => {
      mockConnect.mockRejectedValueOnce(
        sdkError(
          "CONNECTION_FAILED",
          "could not connect to any WebRtcDirect seed"
        )
      );

      await expect(open()).rejects.toMatchObject(
        downloadRefusal("unreachable", "Could not reach the Autonomi network")
      );
    });

    it("words every failure as a sentence for the player", async () => {
      fakeClient({ content: JPEG });

      const refused = await failureOf(open());

      expect(openFailureText(refused)).toBe(
        "The file at that address is a JPEG image, not a video."
      );
      expect(
        openFailureText(Object.assign(new Error("x"), { name: "AbortError" }))
      ).toBe("Opening the video was cancelled.");
      expect(
        openFailureText(
          downloadRefusal("unreachable", "Could not reach the Autonomi network")
        )
      ).toBe("The video at that address cannot be opened: unknown error.");
      expect(
        openFailureText(
          Object.assign(new Error("Could not reach the Autonomi network"), {
            name: "AutonomiDownloadError",
            reason: "unreachable",
          })
        )
      ).toBe("Could not reach the Autonomi network.");
      expect(openFailureText(new Error("boom"))).toBe(
        "The video at that address cannot be opened: boom."
      );
    });
  });

  describe("reading a file's first bytes", () => {
    it("reads the size and the first bytes, and nothing more", async () => {
      const client = fakeClient({ content: MP4, size: 54_900_000 });
      const { head, size } = await readAutonomiHead(ADDRESS.toUpperCase());

      expect(size).toBe(54_900_000);
      expect(head).toStrictEqual(MP4.slice(0, 4100));
      expect(client.openFile).toHaveBeenCalledWith(ADDRESS, expect.anything());
      expect(client.download).not.toHaveBeenCalled();
    });

    it("reads a private file's size and first bytes by its DataMap", async () => {
      const client = fakeClient({ content: MP4, size: 54_900_000 });
      const { head, size } = await readAutonomiHead({ dataMap: DATA_MAP });

      expect([head, size]).toStrictEqual([MP4.slice(0, 4100), 54_900_000]);
      expect(client.openFile.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
    });

    it("reads a file shorter than the head whole, and lets the reader go", async () => {
      const client = fakeClient({ content: TEXT });
      const { head } = await readAutonomiHead(ADDRESS);
      const reader = (await client.openFile.mock.results[0]
        .value) as FakeReader;

      expect(head).toStrictEqual(TEXT);
      expect(reader.read.mock.calls[0].slice(0, 2)).toStrictEqual([
        0,
        TEXT.length,
      ]);
      expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it("lets the network client close when idle after", async () => {
      jest.useFakeTimers();

      const client = fakeClient();

      await readAutonomiHead(ADDRESS);
      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("stops when its signal aborts", async () => {
      const client = fakeClient();
      const controller = new AbortController();

      client.openFile.mockImplementation((_address, { signal } = {}) =>
        abortedBy(signal)
      );

      const reading = failureOf(
        readAutonomiHead(ADDRESS, { signal: controller.signal })
      );

      await tick();
      controller.abort();

      await expect(reading).resolves.toMatchObject({
        message: "Reading the file was cancelled",
        name: "AbortError",
      });
    });

    it("gives up at its time limit", async () => {
      jest.useFakeTimers();

      const client = fakeClient();

      client.openFile.mockImplementation((_address, { signal } = {}) =>
        abortedBy(signal)
      );

      const reading = failureOf(readAutonomiHead(ADDRESS));

      await jest.advanceTimersByTimeAsync(AUTONOMI_HEAD_TIMEOUT_MS);

      await expect(reading).resolves.toMatchObject(downloadRefusal("timeout"));
    });

    it.each([
      [
        "nothing is stored at the address",
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file",
          new Error("record 711c not found")
        ),
        "not-found",
      ],
      [
        "the connection broke",
        sdkError("CLIENT_CLOSED", "Autonomi client is closed"),
        "unreachable",
      ],
    ])("says when %s", async (_label, error, reason) => {
      const client = fakeClient();

      client.openFile.mockRejectedValue(error);

      await expect(readAutonomiHead(ADDRESS)).rejects.toMatchObject(
        downloadRefusal(reason)
      );
    });

    it("asks nothing of the network for what is not an address", async () => {
      await expect(readAutonomiHead("not an address")).rejects.toMatchObject(
        downloadRefusal("invalid-address")
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  describe("a file downloaded whole already", () => {
    it("plays from memory, as a file downloaded here does, asking nothing of the network", () => {
      const video = autonomiVideoFromBytes(ADDRESS.toUpperCase(), MP3);

      opened.push(video);

      expect(video).toMatchObject({
        address: ADDRESS,
        mime: "audio/mpeg",
        name: "711c7e20…0bb7078a.mp3",
        playerType: "video/mp4",
        size: MP3.length,
        src: "blob:http://localhost/video",
        streamed: false,
      });
      expect(video.file).toMatchObject({
        name: `${ADDRESS}.mp3`,
        size: MP3.length,
        type: "audio/mpeg",
      });
      expect(URL.createObjectURL).toHaveBeenCalledWith(video.file);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("plays a private file from memory, named private-file, with no address to say", () => {
      const video = autonomiVideoFromBytes({ dataMap: DATA_MAP }, MP3);

      opened.push(video);

      expect(video).toMatchObject({
        address: undefined,
        mime: "audio/mpeg",
        name: `${PRIVATE_FILE_NAME}.mp3`,
        streamed: false,
      });
      expect(video.file?.name).toBe(`${PRIVATE_FILE_NAME}.mp3`);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("keeps a format only the decoder plays for the decoder, typed as the download's", () => {
      const video = autonomiVideoFromBytes(ADDRESS, AVI);

      opened.push(video);

      expect(video).toMatchObject({
        mime: "video/x-msvideo",
        name: "711c7e20…0bb7078a.avi",
        playerType: "video/mp4",
      });
      expect(video.file?.name).toBe(`${ADDRESS}.avi`);
    });

    it("lets go of its object URL once, however often it is closed", () => {
      const video = autonomiVideoFromBytes(ADDRESS, MP4);

      video.close();
      video.close();

      expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(video.src);
    });

    it.each([
      [
        "a picture, naming it",
        JPEG,
        "The file at that address is a JPEG image, not a video",
      ],
      ["text", TEXT, "The file at that address is not a video or sound file"],
    ])("refuses %s, making no object URL", (_label, bytes, message) => {
      expect(
        thrownBy(() => autonomiVideoFromBytes(ADDRESS, bytes))
      ).toMatchObject(videoRefusal(message));
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it("refuses what is not an address", () => {
      expect(
        thrownBy(() => autonomiVideoFromBytes("not an address", MP4))
      ).toMatchObject(downloadRefusal("invalid-address"));
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });
  });

  describe("a format the caller knows", () => {
    it("streams sound or video it is told the format of, asking the worker only whether it answers", async () => {
      controlledPage();

      const client = fakeClient({ content: MP4 });
      const video = await open({ format: sniffMedia(MP4) });

      expect(video).toMatchObject({ mime: "video/mp4", streamed: true });
      expect(workerRequests()).toStrictEqual([["HEAD", "bytes=0-0"]]);
      expect(client.openFile).not.toHaveBeenCalled();
      expect(new URL(video.src).searchParams.get("type")).toBe("video/mp4");
    });

    it("reads the first bytes and goes by them without a format, as the Video Player opens a file", async () => {
      controlledPage();
      fakeClient({ content: MP3 });

      const video = await open();

      expect(workerRequests()).toStrictEqual([["GET", "bytes=0-4099"]]);
      expect(video.mime).toBe("audio/mpeg");
    });

    it("downloads whole when the worker does not answer, reading no first bytes", async () => {
      controlledPage();
      worker.answers = false;

      const client = fakeClient({ content: MP4 });
      const video = await open({ format: sniffMedia(MP4) });

      expect(video.streamed).toBe(false);
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
      await expect(rangeReads(client)).resolves.toBe(0);
      expect(client.download).toHaveBeenCalledTimes(1);
    });

    it("downloads a format only the decoder plays whole, for the decoder, reading no first bytes", async () => {
      controlledPage();

      const client = fakeClient({ content: AVI });
      const video = await open({ format: sniffMedia(AVI) });

      expect(video).toMatchObject({
        name: "711c7e20…0bb7078a.avi",
        streamed: false,
      });
      expect(workerRequests()).toStrictEqual([["HEAD", "bytes=0-0"]]);
      await expect(rangeReads(client)).resolves.toBe(0);
    });

    it.each([
      [
        "a format only the decoder plays, over 256 MiB, as it streams",
        controlledPage,
        AVI,
        AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1,
        "The file at that address is an AVI video, which plays here only after downloading all of it, and it is larger than 256 MB",
      ],
      [
        "a file over 256 MiB in a tab that does not stream",
        uncontrolledPage,
        MP4,
        AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1,
        "Streaming could not start in this tab. Reload the page and try again",
      ],
      [
        "a file over 8 GiB in a tab that does not stream",
        uncontrolledPage,
        MP4,
        OVER_STREAM_BYTES,
        TOO_LARGE_TO_STREAM,
      ],
      [
        "a format only the decoder plays, over 256 MiB, in a tab that does not stream",
        uncontrolledPage,
        AVI,
        AUTONOMI_VIDEO_DOWNLOAD_MAX_BYTES + 1,
        "The file at that address is an AVI video, which plays here only after downloading all of it, and it is larger than 256 MB",
      ],
    ])(
      "refuses %s in the same words, reading no first bytes and downloading nothing",
      async (_label, arrange, content, size, message) => {
        arrange();

        const client = fakeClient({ content, size });

        await expect(
          open({ format: sniffMedia(content) })
        ).rejects.toMatchObject(videoRefusal(message));
        expect(workerRequests().map(([method]) => method)).not.toContain("GET");
        await expect(rangeReads(client)).resolves.toBe(0);
        expect(client.download).not.toHaveBeenCalled();
      }
    );

    it("refuses a file over 8 GiB as it streams, in the same words", async () => {
      controlledPage();

      const client = fakeClient({ size: OVER_STREAM_BYTES });

      await expect(open({ format: sniffMedia(MP4) })).rejects.toMatchObject(
        videoRefusal(TOO_LARGE_TO_STREAM)
      );
      expect(workerRequests()).toStrictEqual([]);
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it("takes no help from a format that is not sound or video: the first bytes are read, and they say it is a video", async () => {
      controlledPage();
      fakeClient({ content: MP4 });

      const video = await open({ format: sniffMedia(JPEG) });

      expect(video).toMatchObject({ mime: "video/mp4", streamed: true });
      expect(workerRequests()).toStrictEqual([["GET", "bytes=0-4099"]]);
    });

    it("refuses a picture it is told is a picture as it refuses one it is not told of", async () => {
      controlledPage();

      const client = fakeClient({ content: JPEG });

      await expect(open({ format: sniffMedia(JPEG) })).rejects.toMatchObject(
        videoRefusal("The file at that address is a JPEG image, not a video")
      );
      expect(workerRequests()).toStrictEqual([["GET", "bytes=0-4099"]]);
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });
  });

  describe("a stream opened before what it is, is known", () => {
    const streams: AutonomiStream[] = [];
    const openStream = async (
      options: { signal?: AbortSignal } = {}
    ): Promise<AutonomiStream | undefined> => {
      const stream = await openAutonomiStream(ADDRESS, options);

      if (stream) streams.push(stream);

      return stream;
    };

    afterEach(() => {
      streams.splice(0).forEach((stream) => stream.close());
    });

    it("opens the stream and reads the first bytes through it, deciding nothing", async () => {
      controlledPage();

      const client = fakeClient({ content: MP4, size: 54_900_000 });
      const stream = await openStream();

      expect(stream?.head).toStrictEqual(MP4.slice(0, 4100));
      expect(stream?.size).toBe(54_900_000);
      expect(workerRequests()).toStrictEqual([["GET", "bytes=0-4099"]]);
      expect(client.openFile).not.toHaveBeenCalled();
      expect(client.medias[0].close).not.toHaveBeenCalled();
    });

    it("leaves priming to the SDK's default: nothing is known of the file yet", async () => {
      controlledPage();

      const client = fakeClient({ content: MP4, size: 54_900_000 });

      await openStream();

      expect(client.createMediaSource.mock.calls[0][1]).not.toHaveProperty(
        "primePlayback"
      );
    });

    it("opens a private file's stream by its DataMap, and plays it named private-file", async () => {
      controlledPage();

      const client = fakeClient({ content: MP4, size: 54_900_000 });
      const stream = await openAutonomiStream({ dataMap: DATA_MAP });

      if (stream) streams.push(stream);

      const video = stream?.play(formatOf(MP4));

      if (video) opened.push(video);

      expect(client.createMediaSource.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(stream?.head).toStrictEqual(MP4.slice(0, 4100));
      expect(video).toMatchObject({
        address: undefined,
        name: `${PRIVATE_FILE_NAME}.mp4`,
        streamed: true,
      });
    });

    it("plays the stream as openAutonomiVideo gives one, asking nothing more of it", async () => {
      controlledPage();

      const client = fakeClient({ content: MP4, size: 54_900_000 });
      const video = (await openStream())?.play(formatOf(MP4));

      expect(video).toMatchObject({
        mime: "video/mp4",
        name: "711c7e20…0bb7078a.mp4",
        playerType: "video/mp4",
        size: 54_900_000,
        streamed: true,
      });
      expect(new URL(video?.src ?? "").searchParams.get("type")).toBe(
        "video/mp4"
      );
      expect(workerRequests()).toHaveLength(1);

      video?.close();

      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it("keeps the network client while the stream is held, and lets it close once the stream goes", async () => {
      jest.useFakeTimers();
      controlledPage();

      const client = fakeClient();
      const stream = await openStream();

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS * 3);

      expect(client.close).not.toHaveBeenCalled();

      stream?.close();
      stream?.close();

      expect(client.medias[0].close).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("leaves a stream it played to the video: closing the stream then does nothing", async () => {
      controlledPage();

      const client = fakeClient();
      const stream = await openStream();
      const video = stream?.play(formatOf(MP4));

      stream?.close();

      expect(client.medias[0].close).not.toHaveBeenCalled();

      video?.close();

      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it("refuses to play what is not sound or video, as openAutonomiVideo refuses it, and lets it be closed", async () => {
      controlledPage();

      const client = fakeClient({ content: JPEG });
      const stream = await openStream();

      expect(thrownBy(() => stream?.play(formatOf(JPEG)))).toMatchObject(
        videoRefusal("The file at that address is a JPEG image, not a video")
      );

      stream?.close();

      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["a browser without service workers", () => setServiceWorkers()],
      ["a page the worker does not control", () => uncontrolledPage()],
      [
        "a worker that does not answer after all",
        () => {
          controlledPage();
          worker.answers = false;
        },
      ],
      [
        "a file the SDK makes no media source of",
        (client: FakeClient) => {
          controlledPage();
          client.createMediaSource.mockRejectedValue(
            sdkError(
              "MEDIA_FAILED",
              "Media file size must be from 3 through 9007199254740991 bytes"
            )
          );
        },
      ],
      [
        "a file over 8 GiB, whose media source the SDK makes all the same",
        (client: FakeClient) => {
          controlledPage();
          client.createMediaSource.mockImplementation((address) => {
            const media = fakeMedia(address, OVER_STREAM_BYTES);

            client.medias.push(media);

            return Promise.resolve(media);
          });
        },
      ],
    ])(
      "resolves to nothing for %s, holding nothing",
      async (_label, arrange: (client: FakeClient) => void) => {
        jest.useFakeTimers();

        const client = fakeClient();

        arrange(client);

        await expect(openStream()).resolves.toBeUndefined();
        expect(
          client.medias.map((media) => media.close.mock.calls.length)
        ).toStrictEqual(client.medias.map(() => 1));

        await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

        expect(client.close).toHaveBeenCalledTimes(1);
      }
    );

    it("stops when its signal aborts, and closes a media source that comes late", async () => {
      const controller = new AbortController();
      const client = fakeClient();
      const late = fakeMedia(ADDRESS, MP4.length);
      let resolveMedia: ((media: FakeMedia) => void) | undefined;

      controlledPage();
      client.createMediaSource.mockImplementation(
        () =>
          new Promise<FakeMedia>((resolve) => {
            resolveMedia = resolve;
          })
      );

      const failure = failureOf(openStream({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);

      resolveMedia?.(late);
      await tick();

      expect(late.close).toHaveBeenCalledTimes(1);
    });

    it("stops while reading the first bytes, closing the stream", async () => {
      controlledPage();

      const controller = new AbortController();
      const client = fakeClient();

      mockFetch.mockImplementationOnce((_url, init) =>
        abortedBy(init?.signal ?? undefined)
      );

      const failure = failureOf(openStream({ signal: controller.signal }));

      await tick();
      controller.abort();

      await expect(failure).resolves.toMatchObject(CANCELLED);
      expect(client.medias[0].close).toHaveBeenCalledTimes(1);
    });

    it("gives up after two minutes", async () => {
      jest.useFakeTimers();
      controlledPage();

      const client = fakeClient();

      client.createMediaSource.mockImplementation((_address, { signal }) =>
        abortedBy(signal)
      );

      const failure = failureOf(openStream());

      await jest.advanceTimersByTimeAsync(AUTONOMI_VIDEO_OPEN_TIMEOUT_MS);

      await expect(failure).resolves.toMatchObject(
        downloadRefusal(
          "timeout",
          "The Autonomi network took too long to answer"
        )
      );
    });

    it("says when nothing is stored at the address", async () => {
      controlledPage();

      const client = fakeClient();

      client.createMediaSource.mockRejectedValue(
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file",
          new Error("record 711c not found")
        )
      );

      await expect(openStream()).rejects.toMatchObject(
        downloadRefusal("not-found", "Not found on the Autonomi network")
      );
    });

    it("asks nothing of the network for what is not an address", async () => {
      await expect(openAutonomiStream("not an address")).rejects.toMatchObject(
        downloadRefusal("invalid-address")
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });
});
