import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as AutonomiMedia from "utils/apps/autonomiMedia";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import {
  type BridgeHost,
  type BridgeLimits,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import {
  MEDIA_ELEMENT_CLASS,
  MEDIA_PLAYS_WAITING_MAX,
  type MediaSurface,
} from "utils/apps/bridgeMedia";
import {
  type AppManifest,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import {
  type AutonomiProgressEvent,
  type BridgeErrorDetails,
  type BridgeResponse,
  type MediaEvent,
  type MediaOpenResult,
  type MediaState,
  type PortMessage,
} from "utils/apps/protocol";


type OperationOptions = { signal?: AbortSignal };
type Open = typeof AutonomiMedia.openAutonomiVideo;
type Video = Awaited<ReturnType<Open>>;

const mockOpen = jest.fn<ReturnType<Open>, Parameters<Open>>();

jest.mock<typeof AutonomiMedia>("utils/apps/autonomiMedia", () => ({
  ...jest.requireActual<typeof AutonomiMedia>("utils/apps/autonomiMedia"),
  openAutonomiVideo: (...args: Parameters<Open>) => mockOpen(...args),
}));

jest.mock<Partial<typeof AntSdk>>(
  "@withautonomi/ant-browser-sdk",
  () => ({
    AutonomiClient: {
      connect: (_options: OperationOptions) =>
        Promise.reject(new Error("No network in tests")),
    } as unknown as typeof AntSdk.AutonomiClient,
    getBrowserCapabilities: () =>
      ({
        operations: {
          download: { available: true, missing: [] },
          read: { available: true, missing: [] },
        },
      }) as unknown as ReturnType<typeof AntSdk.getBrowserCapabilities>,
  }),
  { virtual: true }
);

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const OTHER =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const STREAM_URL = "https://os.example/__autonomi_stream/s1/file?size=3";
const MANIFEST = ((): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "tube-app",
    name: "Tube App",
    permissions: [{ key: "autonomi.read" }, { key: "fullscreen" }],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
})();
const PICTURE = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a];

const mockPlay = jest.fn(() => Promise.resolve());
const notAllowed = (): Error =>
  Object.assign(new Error("play() failed"), { name: "NotAllowedError" });
const mockPause = jest.fn();
const mockLoad = jest.fn();
const mockDrawImage = jest.fn();
let canvasWrites: boolean;

const videoOf = (overrides: Partial<Video> = {}): Video => ({
  address: ADDRESS,
  close: jest.fn(),
  mime: "video/mp4",
  name: "711c7e20….mp4",
  playerType: "video/mp4",
  size: 3,
  src: STREAM_URL,
  streamed: true,
  ...overrides,
});

const deferred = <T>(): {
  promise: Promise<T>;
  reject: (error: unknown) => void;
  resolve: (value: T) => void;
} => {
  const settle: {
    reject?: (error: unknown) => void;
    resolve?: (value: T) => void;
  } = {};
  const promise = new Promise<T>((resolve, reject) => {
    settle.resolve = resolve;
    settle.reject = reject;
  });

  return {
    promise,
    reject: (error) => settle.reject?.(error),
    resolve: (value) => settle.resolve?.(value),
  };
};

const opensWhen = (hold: Promise<Video>): void => {
  mockOpen.mockImplementation(
    (_address, { signal } = {}) =>
      new Promise((resolve, reject) => {
        const cancelled = (): void =>
          reject(
            Object.assign(new Error("Opening the video was cancelled"), {
              name: "AbortError",
            })
          );

        if (signal?.aborted) {
          cancelled();
          return;
        }

        signal?.addEventListener("abort", cancelled, { once: true });
        hold.then(resolve).catch(reject);
      })
  );
};

class FakePort extends EventTarget {
  public closed = false;

  public other?: FakePort;

  public sent: { message: unknown; transfer: Transferable[] }[] = [];

  public started = false;

  public close(): void {
    this.closed = true;
  }

  public postMessage(message: unknown, transfer: Transferable[] = []): void {
    if (this.closed) throw new Error("port is closed");

    this.sent.push({ message, transfer });

    const { other } = this;

    if (other && !other.closed) {
      setTimeout(() => {
        other.dispatchEvent(new MessageEvent("message", { data: message }));
      }, 0);
    }
  }

  public start(): void {
    this.started = true;
  }
}

const tick = (ms = 2): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const waitFor = async (condition: () => boolean): Promise<void> => {
  for (let round = 0; round < 200 && !condition(); round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }

  if (!condition()) throw new Error("waited in vain");
};

type Harness = {
  element: () => HTMLVideoElement | undefined;
  events: () => (AutonomiProgressEvent | MediaEvent)[];
  host: BridgeHost;
  layer: HTMLDivElement;
  os: FakePort;
  request: (method: string, params?: unknown) => Promise<BridgeResponse>;
  responseTo: (id: number) => Promise<BridgeResponse>;
  sendRequest: (method: string, params?: unknown) => number;
  surface: MediaSurface & {
    askToPlay: jest.Mock;
    attach: jest.Mock;
    detach: jest.Mock;
  };
};

const hosts: BridgeHost[] = [];

const createHarness = ({
  grants = { "autonomi.read": true },
  limits,
  withSurface = true,
}: {
  grants?: Grants;
  limits?: Partial<BridgeLimits>;
  withSurface?: boolean;
} = {}): Harness => {
  const app = new FakePort();
  const os = new FakePort();
  const layer = document.createElement("div");
  const surface = {
    askToPlay: jest.fn(),
    attach: jest.fn((element: HTMLVideoElement) => layer.append(element)),
    detach: jest.fn((element: HTMLVideoElement) => element.remove()),
  };

  app.other = os;
  os.other = app;
  document.body.append(layer);

  const host = createBridgeHost({
    app: { grants, identity: MANIFEST.id, manifest: MANIFEST },
    callbacks: {
      close: jest.fn(),
      setPeekImage: jest.fn(),
      setTitle: jest.fn(),
      terminate: jest.fn(),
    },
    limits,
    osOrigin: "https://os.example",
    port: os as unknown as MessagePort,
    services: {
      ...(withSurface && { media: surface }),
      readPackFile: () => Promise.resolve(undefined),
      storage: {
        get: () => Promise.resolve(undefined),
        keys: () => Promise.resolve([]),
        remove: () => Promise.resolve(0),
        set: () => Promise.resolve(0),
        size: () => Promise.resolve(0),
      },
    },
    ui: {
      alert: jest.fn(),
      confirm: jest.fn(() => true),
      hasUserActivation: () => true,
      openUrl: jest.fn(),
      prompt: jest.fn(() => ""),
      saveFile: jest.fn(),
      writeClipboard: () => Promise.resolve(),
    },
  });
  let nextId = 1;
  const sendRequest = (method: string, params?: unknown): number => {
    const id = nextId;

    nextId += 1;
    app.postMessage({ id, method, params, type: "request" });

    return id;
  };
  const responseTo = async (id: number): Promise<BridgeResponse> => {
    const find = (): BridgeResponse | undefined =>
      os.sent
        .map(({ message }) => message as PortMessage)
        .find(
          (message): message is BridgeResponse =>
            message.type === "response" && message.id === id
        );

    await waitFor(() => find() !== undefined);

    return find() as BridgeResponse;
  };

  hosts.push(host);

  return {
    element: () => layer.querySelector("video") ?? undefined,
    events: () =>
      os.sent
        .map(({ message }) => message as PortMessage)
        .filter(
          (message): message is AutonomiProgressEvent | MediaEvent =>
            message.type === "autonomi.progress" ||
            message.type === "media.event"
        ),
    host,
    layer,
    os,
    request: (method, params) => responseTo(sendRequest(method, params)),
    responseTo,
    sendRequest,
    surface,
  };
};

const errorOf = (response: BridgeResponse): BridgeErrorDetails | undefined =>
  "error" in response ? response.error : undefined;

const resultOf = (response: BridgeResponse): unknown =>
  "result" in response ? response.result : undefined;

const mediaState = (
  element: HTMLVideoElement,
  values: Partial<{
    currentTime: number;
    duration: number;
    paused: boolean;
    playbackRate: number;
    videoHeight: number;
    videoWidth: number;
  }>
): void => {
  Object.entries(values).forEach(([name, value]) =>
    Object.defineProperty(element, name, {
      configurable: true,
      value,
      writable: true,
    })
  );
};

const opened = async (
  harness: Harness,
  params?: Record<string, unknown>
): Promise<{ element: HTMLVideoElement; id: string }> => {
  const response = await harness.request(
    "media.open",
    params ?? { address: ADDRESS }
  );
  const { id } = resultOf(response) as { id: string };
  const element = harness.element();

  if (!element) throw new Error("No element on the surface");

  return { element, id };
};

describe("the files the OS plays for a sandboxed app (media.*)", () => {
  beforeAll(() => {
    Object.assign(HTMLMediaElement.prototype, {
      load: mockLoad,
      pause: mockPause,
      play: mockPlay,
    });
    Object.assign(HTMLCanvasElement.prototype, {
      getContext: jest.fn(() => ({ drawImage: mockDrawImage })),
      toBlob: jest.fn((callback: (blob: Blob | null) => void, type: string) => {
        callback(
          canvasWrites
            ? new Blob([Uint8Array.from(PICTURE)], { type })
            :
              // eslint-disable-next-line unicorn/no-null
              null
        );
      }),
    });
    if (typeof Blob.prototype.arrayBuffer !== "function") {
      Object.assign(Blob.prototype, {
        arrayBuffer(this: Blob): Promise<ArrayBuffer> {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.addEventListener("load", () =>
              resolve(reader.result as ArrayBuffer)
            );
            reader.addEventListener("error", () =>
              reject(reader.error ?? new Error("The Blob could not be read"))
            );
            // eslint-disable-next-line unicorn/prefer-blob-reading-methods
            reader.readAsArrayBuffer(this);
          });
        },
      });
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    canvasWrites = true;
    mockPlay.mockResolvedValue(undefined);
    mockOpen.mockResolvedValue(videoOf());
  });

  afterEach(() => {
    hosts.splice(0).forEach((host) => host.dispose());
    document.body.innerHTML = "";
  });

  it("opens a file in an element of the OS's own over the frame, hidden until placed, telling the app what it is", async () => {
    const harness = createHarness();
    const response = await harness.request("media.open", {
      address: ADDRESS,
      requestId: "open-1",
    });
    const element = harness.element();

    expect(resultOf(response)).toStrictEqual({
      id: "m1",
      kind: "video",
      mime: "video/mp4",
      size: 3,
      streamed: true,
    });
    expect(mockOpen.mock.calls.map(([address]) => address)).toStrictEqual([
      ADDRESS,
    ]);
    expect(harness.surface.attach).toHaveBeenCalledTimes(1);
    expect([
      element?.className,
      element?.controls,
      element?.getAttribute("controlslist"),
      element?.style.display,
      element?.getAttribute("src"),
    ]).toStrictEqual([
      MEDIA_ELEMENT_CLASS,
      true,
      "nodownload noremoteplayback",
      "none",
      STREAM_URL,
    ]);
  });

  it("tells the app how the open gets on, as a download's progress, under its requestId", async () => {
    const hold = deferred<Video>();

    opensWhen(hold.promise);

    const harness = createHarness();
    const id = harness.sendRequest("media.open", {
      address: ADDRESS,
      requestId: "open-1",
    });

    await waitFor(() => mockOpen.mock.calls.length === 1);

    const { onProgress } = mockOpen.mock.calls[0][1] ?? {};

    onProgress?.({ phase: "connecting" });
    onProgress?.({ phase: "locating" });
    onProgress?.({ phase: "checking" });
    onProgress?.({ loaded: 1, phase: "downloading", total: 3 });
    onProgress?.({ kind: "video", phase: "starting" });
    hold.resolve(videoOf({ streamed: false }));

    const response = await harness.responseTo(id);

    expect(resultOf(response)).toMatchObject({ streamed: false });
    expect(
      harness.events().filter((event) => event.type === "autonomi.progress")
    ).toStrictEqual([
      { phase: "connecting", requestId: "open-1", type: "autonomi.progress" },
      { phase: "locating", requestId: "open-1", type: "autonomi.progress" },
      {
        loaded: 1,
        phase: "downloading",
        requestId: "open-1",
        total: 3,
        type: "autonomi.progress",
      },
    ]);
  });

  it("places the element where the app says, in the frame's own pixels, and hides it for null", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);

    const placed = await harness.request("media.place", {
      id,
      rect: { height: 360, width: 640, x: 24.5, y: 100 },
    });

    expect(resultOf(placed)).toStrictEqual({ ok: true });
    expect(element.style.display).toBe("block");
    expect([
      element.style.left,
      element.style.top,
      element.style.width,
      element.style.height,
    ]).toStrictEqual(["24.5px", "100px", "640px", "360px"]);

    // eslint-disable-next-line unicorn/no-null
    await harness.request("media.place", { id, rect: null });

    expect(element.style.display).toBe("none");

    const refusals = await Promise.all([
      harness.request("media.place", { id, rect: { x: 1, y: 2 } }),
      harness.request("media.place", {
        id,
        rect: { height: -1, width: 1, x: 0, y: 0 },
      }),
      harness.request("media.place", {
        id,
        rect: { height: 1, width: 1, x: 40_000, y: 0 },
      }),
      harness.request("media.place", { id }),
    ]);

    expect(refusals.map((response) => errorOf(response)?.code)).toStrictEqual([
      "bad-request",
      "bad-request",
      "bad-request",
      "bad-request",
    ]);
  });

  it("plays, pauses, seeks and sets the element as the app asks, saying whether it plays", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);

    mediaState(element, { currentTime: 0, playbackRate: 1 });

    const played = await harness.request("media.play", { id });

    expect([resultOf(played), mockPlay.mock.calls.length]).toStrictEqual([
      { playing: true },
      1,
    ]);

    mockPlay.mockRejectedValueOnce(
      Object.assign(new Error("play() failed"), { name: "NotAllowedError" })
    );

    const refused = await harness.request("media.play", { id });

    expect(resultOf(refused)).toStrictEqual({ playing: false });

    await harness.request("media.pause", { id });

    expect(mockPause).toHaveBeenCalledTimes(1);

    await harness.request("media.seek", { id, time: 12.5 });
    await harness.request("media.set", {
      id,
      muted: true,
      rate: 1.5,
      volume: 0.25,
    });

    expect([
      element.currentTime,
      element.muted,
      element.volume,
      element.playbackRate,
    ]).toStrictEqual([12.5, true, 0.25, 1.5]);

    const refusals = await Promise.all([
      harness.request("media.seek", { id, time: -1 }),
      harness.request("media.seek", { id, time: "12" }),
      harness.request("media.set", { id, volume: 2 }),
      harness.request("media.set", { id, rate: 10 }),
      harness.request("media.set", { id, muted: "yes" }),
    ]);

    expect(refusals.map((response) => errorOf(response)?.code)).toStrictEqual([
      "bad-request",
      "bad-request",
      "bad-request",
      "bad-request",
      "bad-request",
    ]);
  });

  it("asks the OS for a click on its page when the browser will not play the element on the app's word", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);

    mockPlay.mockRejectedValueOnce(notAllowed());

    expect(resultOf(await harness.request("media.play", { id }))).toStrictEqual(
      { playing: false }
    );
    expect(harness.surface.askToPlay.mock.calls).toStrictEqual([[element]]);

    mockPlay.mockRejectedValueOnce(
      Object.assign(new Error("aborted"), { name: "AbortError" })
    );
    await harness.request("media.play", { id });

    expect(harness.surface.askToPlay).toHaveBeenCalledTimes(1);

    let refuse: ((error: Error) => void) | undefined;

    mockPlay.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = reject;
        })
    );

    const playing = harness.sendRequest("media.play", { id });

    await waitFor(() => mockPlay.mock.calls.length === 3);
    await harness.request("media.close", { id });
    refuse?.(notAllowed());

    expect(resultOf(await harness.responseTo(playing))).toStrictEqual({
      playing: false,
    });
    expect(harness.surface.askToPlay).toHaveBeenCalledTimes(1);
  });

  it("asks the OS for that click when the browser pauses an element whose sound the app turned on", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);
    let pausesForSound = true;

    mediaState(element, { paused: false });
    Object.defineProperty(element, "muted", {
      configurable: true,
      get: () => false,
      set: (muted: boolean) => {
        if (!muted && pausesForSound) mediaState(element, { paused: true });
      },
    });
    await harness.request("media.set", { id, muted: false });

    expect(harness.surface.askToPlay.mock.calls).toStrictEqual([[element]]);

    pausesForSound = false;
    mediaState(element, { paused: false });
    await harness.request("media.set", { id, muted: false });
    await harness.request("media.set", { id, volume: 0.5 });

    expect(harness.surface.askToPlay).toHaveBeenCalledTimes(1);
  });

  it("answers a play once it plays, the app's other requests answered meanwhile, with a few plays waiting at most", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);
    const starts: (() => void)[] = [];

    mockPlay.mockImplementation(() => {
      const started = new Promise<void>((resolve) => {
        starts.push(resolve);
      });

      return started;
    });
    mediaState(element, { paused: false });

    const plays = Array.from({ length: MEDIA_PLAYS_WAITING_MAX }, () =>
      harness.sendRequest("media.play", { id })
    );

    await waitFor(() => starts.length === MEDIA_PLAYS_WAITING_MAX);

    const [state, paused, sought, over] = await Promise.all([
      harness.request("media.state", { id }),
      harness.request("media.pause", { id }),
      harness.request("media.seek", { id, time: 3 }),
      harness.request("media.play", { id }),
    ]);

    expect([
      (resultOf(state) as MediaState).paused,
      resultOf(paused),
      resultOf(sought),
      errorOf(over)?.code,
    ]).toStrictEqual([false, { ok: true }, { ok: true }, "busy"]);

    starts.forEach((start) => start());

    const answers = await Promise.all(
      plays.map((play) => harness.responseTo(play))
    );

    expect(answers.map(resultOf)).toStrictEqual(
      plays.map(() => ({ playing: true }))
    );
  });

  it("tells the app what the element does, each event with the element's state, which media.state gives too", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);

    mediaState(element, {
      currentTime: 4,
      duration: 120,
      paused: false,
      videoHeight: 720,
      videoWidth: 1280,
    });
    element.dispatchEvent(new Event("loadedmetadata"));
    element.dispatchEvent(new Event("timeupdate"));
    element.dispatchEvent(new Event("emptied"));

    await waitFor(() => harness.events().length === 2);

    const state: MediaState = {
      buffered: 0,
      currentTime: 4,
      duration: 120,
      ended: false,
      fullscreen: false,
      muted: false,
      paused: false,
      rate: 1,
      videoHeight: 720,
      videoWidth: 1280,
      volume: 1,
    };

    expect(harness.events()).toStrictEqual([
      { id, name: "loadedmetadata", state, type: "media.event" },
      { id, name: "timeupdate", state, type: "media.event" },
    ]);

    const asked = await harness.request("media.state", { id });

    expect(resultOf(asked)).toStrictEqual(state);
  });

  it("shows the element full screen at media.fullscreen, back at false, the other way when told neither, and says whether it is", async () => {
    const harness = createHarness({
      grants: { "autonomi.read": true, fullscreen: true },
    });
    const { id } = resultOf(
      await harness.request("media.open", { address: ADDRESS })
    ) as MediaOpenResult;
    const element = harness.element() as HTMLVideoElement;
    const shown = (on: boolean): void => {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        // eslint-disable-next-line unicorn/no-null
        value: on ? element : null,
      });
    };
    const requestFullscreen = jest.fn(() => {
      shown(true);

      return Promise.resolve();
    });

    Object.assign(element, { requestFullscreen });
    Object.assign(document, {
      exitFullscreen: () => {
        shown(false);

        return Promise.resolve();
      },
    });

    const answers = [
      await harness.request("media.fullscreen", { id, on: true }),
      await harness.request("media.fullscreen", { id }),
      await harness.request("media.fullscreen", { id }),
      await harness.request("media.fullscreen", { id, on: false }),
    ];
    const bad = await harness.request("media.fullscreen", { id, on: "yes" });

    shown(false);

    expect(answers.map((answer) => resultOf(answer))).toStrictEqual([
      { fullscreen: true },
      { fullscreen: false },
      { fullscreen: true },
      { fullscreen: false },
    ]);
    expect(requestFullscreen).toHaveBeenCalledTimes(2);
    expect(errorOf(bad)?.code).toBe("bad-request");
  });

  it("refuses media.fullscreen to an app without the fullscreen permission", async () => {
    const harness = createHarness();
    const { id } = resultOf(
      await harness.request("media.open", { address: ADDRESS })
    ) as MediaOpenResult;
    const response = await harness.request("media.fullscreen", {
      id,
      on: true,
    });

    expect(errorOf(response)).toStrictEqual({
      code: "denied",
      message: 'media.fullscreen needs the "fullscreen" permission',
    });
  });

  it("gives a picture of the frame the element shows, as large as the app asks, moved to the app", async () => {
    const harness = createHarness();
    const { element, id } = await opened(harness);

    const early = await harness.request("media.frame", { id });

    expect(errorOf(early)?.code).toBe("failed");

    mediaState(element, { videoHeight: 720, videoWidth: 1280 });

    const sent = harness.sendRequest("media.frame", { id, maxWidth: 320 });
    const response = await harness.responseTo(sent);
    const result = resultOf(response) as {
      bytes: ArrayBuffer;
      contentType: string;
      height: number;
      width: number;
    };

    expect([
      result.contentType,
      result.width,
      result.height,
      [...new Uint8Array(result.bytes)],
    ]).toStrictEqual(["image/jpeg", 320, 180, PICTURE]);
    expect(mockDrawImage).toHaveBeenCalledWith(element, 0, 0, 320, 180);
    expect(
      harness.os.sent.find(
        ({ message }) => (message as BridgeResponse).id === sent
      )?.transfer
    ).toStrictEqual([result.bytes]);

    const tooWide = await harness.request("media.frame", {
      id,
      maxWidth: 4000,
    });

    canvasWrites = false;

    const unwritten = await harness.request("media.frame", { id });

    expect([errorOf(tooWide)?.code, errorOf(unwritten)?.code]).toStrictEqual([
      "bad-request",
      "failed",
    ]);
  });

  it("lets the file go with media.close, the element emptied and taken away, and refuses an id it does not know", async () => {
    const video = videoOf();

    mockOpen.mockResolvedValue(video);

    const harness = createHarness();
    const { element, id } = await opened(harness);

    element.dispatchEvent(new Event("playing"));
    await waitFor(() => harness.events().length === 1);

    const closed = await harness.request("media.close", { id });

    expect(resultOf(closed)).toStrictEqual({ ok: true });
    expect([
      harness.surface.detach.mock.calls,
      harness.element(),
      element.hasAttribute("src"),
      mockLoad.mock.calls.length,
      jest.mocked(video.close).mock.calls.length,
    ]).toStrictEqual([[[element]], undefined, false, 1, 1]);

    element.dispatchEvent(new Event("ended"));
    await tick(5);

    expect(harness.events()).toHaveLength(1);

    const refusals = await Promise.all([
      harness.request("media.state", { id }),
      harness.request("media.close", { id: "m9" }),
      harness.request("media.play", { id: "../etc" }),
      harness.request("media.pause", {}),
    ]);

    expect(refusals.map((response) => errorOf(response)?.code)).toStrictEqual([
      "not-found",
      "not-found",
      "bad-request",
      "bad-request",
    ]);
  });

  it("has an app open at most two files at a time, across its windows, each with an id of its own", async () => {
    const harness = createHarness();
    const other = createHarness();
    const first = await opened(harness);
    const second = await opened(other, { address: OTHER });
    const third = await harness.request("media.open", { address: ADDRESS });

    expect([first.id, second.id]).toStrictEqual(["m1", "m1"]);
    expect(errorOf(third)).toStrictEqual({
      code: "busy",
      message:
        "an app may have at most 2 files from the Autonomi network open for playing at a time",
    });
    expect(mockOpen).toHaveBeenCalledTimes(2);

    await other.request("media.close", { id: second.id });

    const again = await harness.request("media.open", { address: OTHER });

    expect(resultOf(again)).toMatchObject({ id: "m2" });
  });

  it("refuses an app without autonomi.read, one the OS has no surface for, and an address that is none", async () => {
    const denied = createHarness({ grants: {} });
    const surfaceless = createHarness({ withSurface: false });
    const harness = createHarness();

    const responses = await Promise.all([
      denied.request("media.open", { address: ADDRESS }),
      surfaceless.request("media.open", { address: ADDRESS }),
      harness.request("media.open", { address: "not-an-address" }),
      denied.request("media.state", { id: "m1" }),
    ]);

    expect(responses.map((response) => errorOf(response)?.code)).toStrictEqual([
      "denied",
      "unsupported",
      "invalid",
      "denied",
    ]);
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("stops an open with autonomi.cancel, keeping nothing of it, and refuses a requestId still running", async () => {
    const hold = deferred<Video>();

    opensWhen(hold.promise);

    const harness = createHarness();
    const id = harness.sendRequest("media.open", {
      address: ADDRESS,
      requestId: "open-1",
    });

    await waitFor(() => mockOpen.mock.calls.length === 1);

    const twice = await harness.request("media.open", {
      address: OTHER,
      requestId: "open-1",
    });

    expect(errorOf(twice)?.code).toBe("bad-request");

    const cancelled = await harness.request("autonomi.cancel", {
      requestId: "open-1",
    });

    expect(resultOf(cancelled)).toBe(true);

    const response = await harness.responseTo(id);

    expect(errorOf(response)).toStrictEqual({
      code: "cancelled",
      message: "Opening the video was cancelled",
    });
    expect(harness.surface.attach).not.toHaveBeenCalled();

    hold.resolve(videoOf());
    mockOpen.mockResolvedValue(videoOf());

    const opens = await Promise.all([
      harness.request("media.open", { address: ADDRESS }),
      harness.request("media.open", { address: OTHER }),
    ]);

    expect(opens.map((open) => errorOf(open))).toStrictEqual([
      undefined,
      undefined,
    ]);
  });

  it("refuses a file the OS cannot play, in the Video Player's own words: too large with its size, or a read's failure", async () => {
    const harness = createHarness();

    mockOpen.mockRejectedValueOnce(
      Object.assign(
        new Error(
          "The video at that address is larger than 8 GB, too large to play here"
        ),
        { name: "AutonomiVideoError", reason: "too-large", size: 9e9 }
      )
    );
    mockOpen.mockRejectedValueOnce(
      Object.assign(
        new Error("The file at that address is not a video or sound file"),
        { name: "AutonomiVideoError" }
      )
    );
    mockOpen.mockRejectedValueOnce(autonomiDownloadError("not-found"));

    const tooLarge = await harness.request("media.open", { address: ADDRESS });
    const notMedia = await harness.request("media.open", { address: ADDRESS });
    const notFound = await harness.request("media.open", { address: ADDRESS });

    expect(errorOf(tooLarge)).toStrictEqual({
      code: "too-large",
      message:
        "The video at that address is larger than 8 GB, too large to play here",
      size: 9e9,
    });
    expect(errorOf(notMedia)).toStrictEqual({
      code: "failed",
      message: "The file at that address is not a video or sound file",
    });
    expect(errorOf(notFound)?.code).toBe("not-found");
    expect(harness.surface.attach).not.toHaveBeenCalled();

    const opens = await Promise.all([
      harness.request("media.open", { address: ADDRESS }),
      harness.request("media.open", { address: OTHER }),
    ]);

    expect(opens.map((open) => errorOf(open))).toStrictEqual([
      undefined,
      undefined,
    ]);
  });

  it("lets every file go when the window goes", async () => {
    const video = videoOf();

    mockOpen.mockResolvedValue(video);

    const harness = createHarness();
    const { element } = await opened(harness);

    harness.host.dispose();

    expect(harness.surface.detach).toHaveBeenCalledWith(element);
    expect(video.close).toHaveBeenCalledTimes(1);
    expect(harness.element()).toBeUndefined();

    const next = createHarness();
    const opens = await Promise.all([
      next.request("media.open", { address: ADDRESS }),
      next.request("media.open", { address: OTHER }),
    ]);

    expect(opens.map((open) => errorOf(open))).toStrictEqual([
      undefined,
      undefined,
    ]);
  });
});
