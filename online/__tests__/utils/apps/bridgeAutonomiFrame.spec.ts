import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as AutonomiMedia from "utils/apps/autonomiMedia";
import {
  autonomiDownloadError,
  closeAutonomiClient,
} from "utils/apps/autonomiSource";
import {
  type BridgeHost,
  type BridgeLimits,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import {
  type AppManifest,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import {
  type AutonomiProgressEvent,
  BRIDGE_LIMITS,
  type BridgeErrorDetails,
  type BridgeResponse,
  type PortMessage,
} from "utils/apps/protocol";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";


type OperationOptions = {
  maxMemoryBytes?: number;
  onProgress?: (event: Record<string, unknown>) => void;
  signal?: AbortSignal;
};
type FakeFile = {
  content: Uint8Array;
  holdOpen?: Promise<void>;
};
type Capture = typeof AutonomiMedia.captureAutonomiFrame;

const mockCapture = jest.fn<ReturnType<Capture>, Parameters<Capture>>();
const mockConnect = jest.fn<Promise<unknown>, [OperationOptions]>();

jest.mock<typeof AutonomiMedia>("utils/apps/autonomiMedia", () => ({
  ...jest.requireActual<typeof AutonomiMedia>("utils/apps/autonomiMedia"),
  captureAutonomiFrame: (...args: Parameters<Capture>) => mockCapture(...args),
}));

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
const THIRD =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const UNDECODABLE = "No frame could be decoded from the file at that address";
const FRAME_BUSY =
  "an app may read one frame of a video from the Autonomi network at a time";
const MANIFEST = ((): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "tube-app",
    name: "Tube App",
    permissions: [{ key: "autonomi.read" }],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
})();
const PICTURE = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a];

const mockFiles = new Map<string, FakeFile>();
const mockOpened = jest.fn<void, [string]>();

const heldUntil = (hold: Promise<void>, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason as Error);
      return;
    }

    signal?.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    });
    hold.then(resolve).catch(reject);
  });

const fileAt = (address: string): FakeFile => {
  const file = mockFiles.get(address);

  if (!file) throw new Error("Record not found on the network");

  return file;
};

const fakeClient = (): Record<string, unknown> => ({
  close: jest.fn(),
  closed: false,
  download: jest.fn((address: string) =>
    Promise.resolve({ bytes: fileAt(address).content })
  ),
  openFile: jest.fn(async (address: string, { signal }: OperationOptions) => {
    const file = fileAt(address);

    mockOpened(address);
    if (file.holdOpen) await heldUntil(file.holdOpen, signal);

    return { close: jest.fn(), size: file.content.length };
  }),
});

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  const settle: { resolve?: () => void } = {};
  const promise = new Promise<void>((resolve) => {
    settle.resolve = resolve;
  });

  return { promise, resolve: () => settle.resolve?.() };
};

const frameRead = (): Awaited<ReturnType<Capture>> => ({
  bytes: Uint8Array.from(PICTURE),
  contentType: "image/jpeg",
  duration: 200,
  height: 360,
  width: 640,
});

const cancelled = (): Error =>
  Object.assign(new Error("Reading the frame was cancelled"), {
    name: "AbortError",
  });

const readsUntil = (hold: Promise<void>): void => {
  mockCapture.mockImplementation((_address, { signal } = {}) =>
    heldUntil(hold, signal).then(frameRead, () => {
      throw cancelled();
    })
  );
};

const frameFailure = (
  reason: AutonomiMedia.AutonomiFrameFailure,
  message: string,
  size?: number
): Error =>
  Object.assign(new Error(message), {
    name: "AutonomiFrameError",
    reason,
    ...(size !== undefined && { size }),
  });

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
  events: () => AutonomiProgressEvent[];
  host: BridgeHost;
  os: FakePort;
  request: (method: string, params?: unknown) => Promise<BridgeResponse>;
  responseTo: (id: number) => Promise<BridgeResponse>;
  sendRequest: (method: string, params?: unknown) => number;
};

const hosts: BridgeHost[] = [];

const createHarness = ({
  grants = { "autonomi.read": true },
  limits,
}: { grants?: Grants; limits?: Partial<BridgeLimits> } = {}): Harness => {
  const app = new FakePort();
  const os = new FakePort();

  app.other = os;
  os.other = app;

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
    events: () =>
      os.sent
        .map(({ message }) => message as PortMessage)
        .filter(
          (message): message is AutonomiProgressEvent =>
            message.type === "autonomi.progress"
        ),
    host,
    os,
    request: (method, params) => responseTo(sendRequest(method, params)),
    responseTo,
    sendRequest,
  };
};

const errorOf = (response: BridgeResponse): BridgeErrorDetails | undefined =>
  "error" in response ? response.error : undefined;

const resultOf = (response: BridgeResponse): unknown =>
  "result" in response ? response.result : undefined;

const rtcDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "RTCPeerConnection"
);

describe("the Autonomi network for sandboxed apps: a frame of a video", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "RTCPeerConnection", {
      configurable: true,
      value: jest.fn(),
      writable: true,
    });
  });

  beforeEach(() => {
    mockFiles.clear();
    mockConnect.mockReset();
    mockConnect.mockResolvedValue(fakeClient());
    mockCapture.mockReset();
    mockCapture.mockResolvedValue(frameRead());
    mockOpened.mockClear();
  });

  afterEach(() => {
    hosts.splice(0).forEach((host) => host.dispose());
    closeAutonomiClient();
  });

  afterAll(() => {
    if (rtcDescriptor) {
      Object.defineProperty(globalThis, "RTCPeerConnection", rtcDescriptor);
    } else {
      delete (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection;
    }
  });

  describe("reading it", () => {
    it("reads the frame at the middle, at most 640 pixels on its longest side, and hands the JPEG over transferred, with its size and the video's length", async () => {
      const { os, request } = createHarness();
      const response = await request("autonomi.frame", { address: ADDRESS });
      const result = resultOf(response) as { bytes: ArrayBuffer };

      expect(result).toStrictEqual({
        bytes: Uint8Array.from(PICTURE).buffer,
        contentType: "image/jpeg",
        duration: 200,
        height: 360,
        width: 640,
      });
      expect(os.sent.at(-1)?.transfer).toStrictEqual([result.bytes]);
      expect(mockCapture.mock.calls[0][0]).toBe(ADDRESS);
      expect(mockCapture.mock.calls[0][1]).toMatchObject({
        at: 0.5,
        maxWidth: 640,
      });
    });

    it("reads it where the app says, at the size it says", async () => {
      const { request } = createHarness();

      await request("autonomi.frame", {
        address: ADDRESS,
        at: 0.25,
        maxWidth: 1920,
      });
      await request("autonomi.frame", { address: ADDRESS, at: 0, maxWidth: 1 });

      expect(
        mockCapture.mock.calls.map(([, { at, maxWidth } = {}]) => [
          at,
          maxWidth,
        ])
      ).toStrictEqual([
        [0.25, 1920],
        [0, 1],
      ]);
    });

    it("tells the app how it goes under its requestId, and says nothing without one", async () => {
      mockCapture.mockImplementation((_address, { onProgress } = {}) => {
        onProgress?.({ phase: "connecting" });
        onProgress?.({ phase: "locating" });

        return Promise.resolve(frameRead());
      });

      const { events, request } = createHarness();

      await request("autonomi.frame", { address: ADDRESS, requestId: "f-1" });
      await request("autonomi.frame", { address: ADDRESS });

      expect(events()).toStrictEqual([
        { phase: "connecting", requestId: "f-1", type: "autonomi.progress" },
        { phase: "locating", requestId: "f-1", type: "autonomi.progress" },
      ]);
    });
  });

  describe("what it refuses", () => {
    it.each([
      ["an at below 0", { at: -0.01 }],
      ["an at above 1", { at: 1.01 }],
      ["an at as text", { at: "0.5" }],
      ["a maxWidth of 0", { maxWidth: 0 }],
      ["a maxWidth over 1920", { maxWidth: 1921 }],
      ["a maxWidth not whole", { maxWidth: 640.5 }],
      ["a maxWidth as text", { maxWidth: "640" }],
      ["a requestId with a space", { requestId: "has space" }],
    ])("refuses %s as bad-request, reading nothing", async (_label, extra) => {
      const { request } = createHarness();

      expect(
        errorOf(await request("autonomi.frame", { address: ADDRESS, ...extra }))
          ?.code
      ).toBe("bad-request");
      expect(mockCapture).not.toHaveBeenCalled();
    });

    it("says what at and maxWidth must be", async () => {
      const { request } = createHarness();

      expect(
        errorOf(await request("autonomi.frame", { address: ADDRESS, at: 2 }))
      ).toStrictEqual({
        code: "bad-request",
        message:
          "at must be a number from 0 to 1: the place in the video, as a share of its length",
      });
      expect(
        errorOf(
          await request("autonomi.frame", { address: ADDRESS, maxWidth: 4096 })
        )
      ).toStrictEqual({
        code: "bad-request",
        message: "maxWidth must be a whole number of pixels from 1 to 1920",
      });
    });

    it("refuses what is not an address as invalid", async () => {
      const { request } = createHarness();

      expect(
        errorOf(
          await request("autonomi.frame", { address: `autonomi://${ADDRESS}` })
        )?.code
      ).toBe("invalid");
      expect(mockCapture).not.toHaveBeenCalled();
    });

    it("is denied without the autonomi.read permission", async () => {
      const { request } = createHarness({ grants: {} });

      expect(
        errorOf(await request("autonomi.frame", { address: ADDRESS }))
      ).toStrictEqual({
        code: "denied",
        message: 'autonomi.frame needs the "autonomi.read" permission',
      });
      expect(mockCapture).not.toHaveBeenCalled();
    });

    it("is refused under Connections none with the code denied and the OS's sentence, reaching nothing", async () => {
      loadSettings({ connections: "none" });

      try {
        const { request } = createHarness();

        expect(
          errorOf(await request("autonomi.frame", { address: ADDRESS }))
        ).toStrictEqual({ code: "denied", message: AUTONOMI_OFF_TEXT });
        expect(mockCapture).not.toHaveBeenCalled();
      } finally {
        resetSettings();
      }
    });
  });

  describe("its bounds", () => {
    it("reads one frame of an app at a time, its windows together: the next is busy until it ends", async () => {
      const hold = deferred();

      readsUntil(hold.promise);

      const first = createHarness();
      const second = createHarness();
      const held = first.sendRequest("autonomi.frame", { address: ADDRESS });

      await waitFor(() => mockCapture.mock.calls.length === 1);

      expect(
        errorOf(await second.request("autonomi.frame", { address: OTHER }))
      ).toStrictEqual({ code: "busy", message: FRAME_BUSY });

      hold.resolve();
      await first.responseTo(held);

      expect(
        resultOf(await second.request("autonomi.frame", { address: OTHER }))
      ).toMatchObject({ contentType: "image/jpeg" });
    });

    it("counts a frame as 64 MiB among what the app's downloads may add up to while it runs, and no more once it ends", async () => {
      const hold = deferred();

      readsUntil(hold.promise);
      mockFiles.set(OTHER, { content: new Uint8Array(30) });

      const { request, responseTo, sendRequest } = createHarness({
        limits: {
          autonomiFileBytes: 100,
          autonomiFrameBytes: 60,
          autonomiInFlightBytes: 150,
        },
      });
      const held = sendRequest("autonomi.frame", { address: ADDRESS });

      await waitFor(() => mockCapture.mock.calls.length === 1);

      const whileRead = [
        errorOf(await request("autonomi.download", { address: OTHER }))?.code,
        resultOf(
          await request("autonomi.download", { address: OTHER, maxBytes: 90 })
        ),
      ];

      hold.resolve();
      await responseTo(held);

      expect(BRIDGE_LIMITS.autonomiFrameBytes).toBe(64 * 1024 ** 2);
      expect(whileRead).toMatchObject(["busy", { size: 30 }]);
      expect(
        resultOf(await request("autonomi.download", { address: OTHER }))
      ).toMatchObject({ size: 30 });
    });

    it("is busy while the app's downloads leave no room for it, saying so", async () => {
      mockFiles.set(OTHER, {
        content: new Uint8Array(30),
        holdOpen: deferred().promise,
      });
      mockFiles.set(THIRD, {
        content: new Uint8Array(30),
        holdOpen: deferred().promise,
      });

      const { request, sendRequest } = createHarness();

      sendRequest("autonomi.download", { address: OTHER });
      sendRequest("autonomi.download", {
        address: THIRD,
        maxBytes: 450_000_000,
      });
      await waitFor(() => mockOpened.mock.calls.length === 2);

      expect(
        errorOf(await request("autonomi.frame", { address: ADDRESS }))
      ).toStrictEqual({
        code: "busy",
        message:
          "an app's downloads from the Autonomi network, a frame counted as 64 MB, may add up to at most 1.5 GB at a time",
      });
      expect(mockCapture).not.toHaveBeenCalled();
    });
  });

  describe("stopping it", () => {
    it("stops a frame the app cancels by its requestId, and says whether one was running", async () => {
      readsUntil(deferred().promise);

      const { request, responseTo, sendRequest } = createHarness();
      const id = sendRequest("autonomi.frame", {
        address: ADDRESS,
        requestId: "f1",
      });

      await waitFor(() => mockCapture.mock.calls.length === 1);

      expect(
        resultOf(await request("autonomi.cancel", { requestId: "f1" }))
      ).toBe(true);
      expect(errorOf(await responseTo(id))).toStrictEqual({
        code: "cancelled",
        message: "Reading the frame was cancelled",
      });
      expect(mockCapture.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(
        resultOf(await request("autonomi.cancel", { requestId: "f1" }))
      ).toBe(false);
    });

    it("stops the frame when the app's window goes, and frees the app's bound: a new window reads one at once", async () => {
      readsUntil(deferred().promise);

      const closing = createHarness();

      closing.sendRequest("autonomi.frame", { address: ADDRESS });
      await waitFor(() => mockCapture.mock.calls.length === 1);
      closing.host.dispose();

      mockCapture.mockResolvedValue(frameRead());

      const { request } = createHarness();

      expect(mockCapture.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(
        resultOf(await request("autonomi.frame", { address: OTHER }))
      ).toMatchObject({ width: 640 });
    });
  });

  describe("its failures", () => {
    it.each([
      [
        "a video over the OS's bound for a stream, with its size",
        frameFailure(
          "too-large",
          "The video at that address is larger than 8 GB, too large to read a frame of here",
          9_000_000_000
        ),
        {
          code: "too-large",
          message:
            "The video at that address is larger than 8 GB, too large to read a frame of here",
          size: 9_000_000_000,
        },
      ],
      [
        "a file the browser cannot play",
        frameFailure("undecodable", UNDECODABLE),
        { code: "failed", message: UNDECODABLE },
      ],
      [
        "a file that is no video",
        frameFailure(
          "not-video",
          "The file at that address is a JPEG image, not a video"
        ),
        {
          code: "failed",
          message: "The file at that address is a JPEG image, not a video",
        },
      ],
      [
        "an OS page that cannot stream",
        frameFailure(
          "not-streamed",
          "Streaming could not start in this tab. Reload the page and try again"
        ),
        {
          code: "unsupported",
          message:
            "Streaming could not start in this tab. Reload the page and try again",
        },
      ],
      [
        "nothing stored there",
        autonomiDownloadError("not-found"),
        { code: "not-found", message: "Not found on the Autonomi network" },
      ],
      [
        "a read that took too long",
        autonomiDownloadError("timeout"),
        {
          code: "unreachable",
          message: "The Autonomi network took too long to answer",
        },
      ],
      [
        "the nodes that hold it busy",
        autonomiDownloadError("busy"),
        {
          code: "unreachable",
          message:
            "The nodes that hold that file on the Autonomi network are busy; try again shortly",
        },
      ],
      [
        "a failure of another kind",
        new Error("canvas exploded"),
        {
          code: "failed",
          message: "The download from the Autonomi network failed",
        },
      ],
    ])("answers %s in the OS's words", async (_label, failure, answer) => {
      mockCapture.mockRejectedValue(failure);

      const { request } = createHarness();

      expect(
        errorOf(await request("autonomi.frame", { address: ADDRESS }))
      ).toStrictEqual(answer);
    });
  });
});
