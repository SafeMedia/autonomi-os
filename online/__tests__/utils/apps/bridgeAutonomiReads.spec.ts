import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  decodeManifest,
  encodeManifest,
  portableAntName,
  publicAddressOf,
  singleFileManifest,
} from "utils/apps/antManifest";
import {
  AUTONOMI_DOWNLOAD_TIMEOUT_MS,
  AUTONOMI_IDLE_CLOSE_MS,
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


type SdkEvent = Record<string, unknown>;
type OperationOptions = {
  maxMemoryBytes?: number;
  onProgress?: (event: SdkEvent) => void;
  signal?: AbortSignal;
};
type FakeReader = {
  close: jest.Mock<void, []>;
  read: jest.Mock<Promise<Uint8Array>, [number, number, OperationOptions]>;
  size: number;
};
type FakeClient = {
  close: jest.Mock<void, []>;
  closed: boolean;
  download: jest.Mock<
    Promise<{ bytes: Uint8Array }>,
    [string, OperationOptions]
  >;
  openFile: jest.Mock<Promise<FakeReader>, [string, OperationOptions]>;
};
type FakeFile = {
  busy?: boolean;
  content: Uint8Array;
  events?: SdkEvent[];
  hold?: Promise<void>;
  holdOpen?: Promise<void>;
  overBudget?: boolean;
  size?: number;
};

const mockConnect = jest.fn<Promise<FakeClient>, [OperationOptions]>();
const mockCapabilities = jest.fn(() => ({
  operations: {
    download: { available: true, missing: [] as string[] },
    read: { available: true, missing: [] as string[] },
  },
}));

jest.mock<Partial<typeof AntSdk>>(
  "@withautonomi/ant-browser-sdk",
  () => ({
    AutonomiClient: {
      connect: (options: OperationOptions) => mockConnect(options),
    } as unknown as typeof AntSdk.AutonomiClient,
    getBrowserCapabilities: () =>
      mockCapabilities() as unknown as ReturnType<
        typeof AntSdk.getBrowserCapabilities
      >,
  }),
  { virtual: true }
);

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const OTHER =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const THIRD =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const MB = 1024 * 1024;
const INVALID_MESSAGE =
  "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f)";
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
const FakePeerConnection = jest.fn();

const pngFile = (length = 1000): Uint8Array =>
  Uint8Array.from({ length }, (_, index) =>
    index < 8 ? [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][index] : 0
  );

const plainFile = (length: number): Uint8Array =>
  Uint8Array.from({ length }, (_, index) => index % 251);

const mockFiles = new Map<string, FakeFile>();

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

const fakeClient = (): FakeClient => {
  const client: FakeClient = {
    close: jest.fn<void, []>(() => {
      client.closed = true;
    }),
    closed: false,
    download: jest.fn<
      Promise<{ bytes: Uint8Array }>,
      [string, OperationOptions]
    >(async (address, { onProgress, signal }) => {
      const file = fileAt(address);

      if (file.overBudget || file.busy) {
        throw Object.assign(
          new Error(
            file.busy
              ? `Public file download failed: the nodes that may hold chunk ${address} are busy; try again shortly`
              : "Public file download failed: file exceeds the download memory budget"
          ),
          { code: "DOWNLOAD_FAILED", name: "AutonomiError" }
        );
      }

      for (const event of file.events ?? []) onProgress?.(event);
      if (file.hold) await heldUntil(file.hold, signal);

      return { bytes: file.content };
    }),
    openFile: jest.fn<Promise<FakeReader>, [string, OperationOptions]>(
      async (address, { signal }) => {
        const file = fileAt(address);

        if (file.holdOpen) await heldUntil(file.holdOpen, signal);

        return {
          close: jest.fn<void, []>(),
          read: jest.fn<
            Promise<Uint8Array>,
            [number, number, OperationOptions]
          >((start, length) =>
            Promise.resolve(file.content.slice(start, start + length))
          ),
          size: file.size ?? file.content.length,
        };
      }
    ),
  };

  return client;
};

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  const settle: { resolve?: () => void } = {};
  const promise = new Promise<void>((resolve) => {
    settle.resolve = resolve;
  });

  return { promise, resolve: () => settle.resolve?.() };
};

const chunkEvent = (done: number, total: number): SdkEvent => ({
  message: `Downloaded chunk ${done}/${total}`,
  operation: "download",
  operationId: "op-1",
  phase: "downloading",
  status: "running",
});

class FakePort extends EventTarget {
  public closed = false;

  public other?: FakePort;

  public sent: { message: unknown; transfer: Transferable[] }[] = [];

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

  public started = false;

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

describe("the Autonomi network for sandboxed apps: reads", () => {
  let client: FakeClient;

  beforeAll(() => {
    Object.defineProperty(globalThis, "RTCPeerConnection", {
      configurable: true,
      value: FakePeerConnection,
      writable: true,
    });
  });

  beforeEach(() => {
    mockFiles.clear();
    client = fakeClient();
    mockConnect.mockReset();
    mockConnect.mockResolvedValue(client);
  });

  afterEach(() => {
    hosts.splice(0).forEach((host) => host.dispose());
    closeAutonomiClient();
    jest.useRealTimers();
  });

  afterAll(() => {
    if (rtcDescriptor) {
      Object.defineProperty(globalThis, "RTCPeerConnection", rtcDescriptor);
    } else {
      delete (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection;
    }
  });

  describe("under Connections", () => {
    afterEach(() => {
      resetSettings();
    });

    it("refuses head and download under none with the code denied and the OS's sentence, reaching nothing", async () => {
      mockFiles.set(ADDRESS, { content: pngFile() });
      loadSettings({ connections: "none" });

      const { request } = createHarness();
      const download = errorOf(
        await request("autonomi.download", { address: ADDRESS })
      );
      const head = errorOf(
        await request("autonomi.head", { address: ADDRESS })
      );

      expect(download).toStrictEqual({
        code: "denied",
        message: AUTONOMI_OFF_TEXT,
      });
      expect(head).toStrictEqual(download);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("reads as before under autonomi", async () => {
      mockFiles.set(ADDRESS, { content: pngFile() });
      loadSettings({ connections: "autonomi" });

      const { request } = createHarness();

      expect(
        resultOf(await request("autonomi.download", { address: ADDRESS }))
      ).toMatchObject({ contentType: "image/png", size: 1000 });
    });
  });

  describe("autonomi.download", () => {
    it("downloads a file whole and hands its bytes over transferred, with its size and type", async () => {
      const content = pngFile();

      mockFiles.set(ADDRESS, { content });

      const { os, request } = createHarness();
      const response = await request("autonomi.download", {
        address: ADDRESS.toUpperCase(),
      });

      expect(resultOf(response)).toStrictEqual({
        bytes: content.buffer,
        contentType: "image/png",
        size: 1000,
      });
      expect((resultOf(response) as { bytes: unknown }).bytes).toBe(
        content.buffer
      );
      expect(os.sent.at(-1)?.transfer).toStrictEqual([content.buffer]);
      expect(client.download.mock.calls[0][0]).toBe(ADDRESS);
    });

    it("tells the app how its download goes under its requestId, and says nothing without one", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(1000),
        events: [chunkEvent(1, 2), chunkEvent(2, 2)],
      });

      const { events, request } = createHarness();

      await request("autonomi.download", {
        address: ADDRESS,
        requestId: "v-1",
      });

      expect(events()).toStrictEqual([
        { phase: "connecting", requestId: "v-1", type: "autonomi.progress" },
        { phase: "locating", requestId: "v-1", type: "autonomi.progress" },
        ...[0, 500, 1000].map((loaded) => ({
          loaded,
          phase: "downloading",
          requestId: "v-1",
          total: 1000,
          type: "autonomi.progress",
        })),
      ]);

      await request("autonomi.download", { address: ADDRESS });

      expect(events()).toHaveLength(5);
    });

    it("stops a download the app cancels by its requestId, and says whether one was running", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(100),
        hold: deferred().promise,
      });

      const { request, responseTo, sendRequest } = createHarness();
      const id = sendRequest("autonomi.download", {
        address: ADDRESS,
        requestId: "r1",
      });

      await waitFor(() => client.download.mock.calls.length === 1);

      expect(
        resultOf(await request("autonomi.cancel", { requestId: "r1" }))
      ).toBe(true);
      expect(errorOf(await responseTo(id))).toStrictEqual({
        code: "cancelled",
        message: "The download was cancelled",
      });
      expect(client.download.mock.calls[0][1].signal?.aborted).toBe(true);
      expect(
        resultOf(await request("autonomi.cancel", { requestId: "r1" }))
      ).toBe(false);
    });

    it("refuses a file over 1 GB with its size before fetching any of it, and maxBytes only lowers the cap", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(10),
        size: 1_000_000_001,
      });
      mockFiles.set(OTHER, { content: plainFile(20) });

      const { request } = createHarness();

      expect(
        errorOf(
          await request("autonomi.download", {
            address: ADDRESS,
            maxBytes: 2048 * MB,
          })
        )
      ).toStrictEqual({
        code: "too-large",
        message:
          "The file at that address is larger than 1 GB, too large to download here",
        size: 1_000_000_001,
      });
      expect(
        errorOf(
          await request("autonomi.download", { address: OTHER, maxBytes: 10 })
        )
      ).toStrictEqual({
        code: "too-large",
        message:
          "The file at that address is larger than 10 bytes, too large to download here",
        size: 20,
      });
      expect(client.download).not.toHaveBeenCalled();
    });

    it("gives the SDK the app's cap as its memory budget, and words the SDK's refusal over it as too-large, with the file's size", async () => {
      mockFiles.set(ADDRESS, { content: plainFile(100) });
      mockFiles.set(OTHER, { content: plainFile(20), overBudget: true });

      const { request } = createHarness();

      await request("autonomi.download", { address: ADDRESS, maxBytes: 4096 });

      expect(client.download.mock.calls[0][1].maxMemoryBytes).toBe(4096);
      expect(
        errorOf(await request("autonomi.download", { address: OTHER }))
      ).toStrictEqual({
        code: "too-large",
        message:
          "The file at that address is larger than 1 GB, too large to download here",
        size: 20,
      });
    });

    it("answers a download whose nodes are busy as unreachable, saying to try again shortly", async () => {
      mockFiles.set(ADDRESS, { busy: true, content: plainFile(100) });

      const { request } = createHarness();

      expect(
        errorOf(await request("autonomi.download", { address: ADDRESS }))
      ).toStrictEqual({
        code: "unreachable",
        message:
          "The nodes that hold that file on the Autonomi network are busy; try again shortly",
      });
    });

    it("runs two downloads of an app at a time, its windows together: the next is busy until one ends", async () => {
      const hold = deferred();

      mockFiles.set(ADDRESS, { content: plainFile(100), hold: hold.promise });
      mockFiles.set(OTHER, { content: plainFile(30) });

      const first = createHarness();
      const second = createHarness();
      const held = [
        first.sendRequest("autonomi.download", { address: ADDRESS }),
        second.sendRequest("autonomi.download", { address: ADDRESS }),
      ];

      await waitFor(() => client.download.mock.calls.length === 2);

      expect(
        errorOf(await first.request("autonomi.download", { address: OTHER }))
      ).toStrictEqual({
        code: "busy",
        message:
          "an app may download at most 2 files from the Autonomi network at a time",
      });

      hold.resolve();
      await first.responseTo(held[0]);
      await second.responseTo(held[1]);

      expect(
        resultOf(await second.request("autonomi.download", { address: OTHER }))
      ).toMatchObject({ size: 30 });
    });

    it("keeps what an app's downloads hold within its bound, each counted at its cap until its size is known", async () => {
      const open = deferred();

      mockFiles.set(ADDRESS, {
        content: plainFile(40),
        hold: deferred().promise,
        holdOpen: open.promise,
      });
      mockFiles.set(OTHER, { content: plainFile(30) });
      mockFiles.set(THIRD, { content: plainFile(90) });

      const { request, sendRequest } = createHarness({
        limits: { autonomiFileBytes: 100, autonomiInFlightBytes: 150 },
      });

      sendRequest("autonomi.download", { address: ADDRESS });
      await waitFor(() => client.openFile.mock.calls.length === 1);

      expect(
        errorOf(
          await request("autonomi.download", { address: OTHER, maxBytes: 60 })
        )?.code
      ).toBe("busy");
      expect(
        resultOf(
          await request("autonomi.download", { address: OTHER, maxBytes: 50 })
        )
      ).toMatchObject({ size: 30 });

      open.resolve();
      await waitFor(() => client.download.mock.calls.length === 2);

      expect(
        resultOf(await request("autonomi.download", { address: THIRD }))
      ).toMatchObject({ size: 90 });
    });

    it("takes one download of up to 1 GB beside a smaller one, not two of 1 GB whose sizes are not known yet", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(40),
        hold: deferred().promise,
        holdOpen: deferred().promise,
      });
      mockFiles.set(OTHER, { content: plainFile(30) });

      const { request, sendRequest } = createHarness();

      sendRequest("autonomi.download", { address: ADDRESS });
      await waitFor(() => client.openFile.mock.calls.length === 1);

      expect([
        BRIDGE_LIMITS.autonomiFileBytes,
        BRIDGE_LIMITS.autonomiInFlightBytes,
      ]).toStrictEqual([1_000_000_000, 1_500_000_000]);
      expect(
        errorOf(await request("autonomi.download", { address: OTHER }))
      ).toStrictEqual({
        code: "busy",
        message:
          "an app's downloads from the Autonomi network may add up to at most 1.5 GB at a time",
      });
      expect(
        resultOf(
          await request("autonomi.download", {
            address: OTHER,
            maxBytes: 256 * MB,
          })
        )
      ).toMatchObject({ size: 30 });
    });

    it.each([
      ["a 0x in front", `0x${ADDRESS}`],
      ["63 digits", ADDRESS.slice(1)],
      ["a space around it", ` ${ADDRESS}`],
      ["a link", `autonomi://${ADDRESS}`],
      ["a number", 42],
      ["nothing", undefined],
    ])(
      "refuses %s as invalid, before reaching the network",
      async (_label, address) => {
        const { request } = createHarness();

        expect(
          errorOf(await request("autonomi.download", { address }))
        ).toStrictEqual({ code: "invalid", message: INVALID_MESSAGE });
        expect(errorOf(await request("autonomi.head", { address }))?.code).toBe(
          "invalid"
        );
        expect(mockConnect).not.toHaveBeenCalled();
      }
    );

    it.each([
      ["a requestId with a space", { requestId: "has space" }],
      ["a requestId of 65 characters", { requestId: "x".repeat(65) }],
      ["a requestId that is a number", { requestId: 7 }],
      ["maxBytes of 0", { maxBytes: 0 }],
      ["maxBytes that is not whole", { maxBytes: 1.5 }],
      ["maxBytes as text", { maxBytes: "10" }],
    ])("refuses %s", async (_label, extra) => {
      mockFiles.set(ADDRESS, { content: plainFile(10) });

      const { request } = createHarness();

      expect(
        errorOf(
          await request("autonomi.download", { address: ADDRESS, ...extra })
        )?.code
      ).toBe("bad-request");
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("refuses a requestId of a request still running, and a cancel without one", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(100),
        hold: deferred().promise,
      });

      const { request, sendRequest } = createHarness();

      sendRequest("autonomi.download", { address: ADDRESS, requestId: "same" });
      await waitFor(() => client.download.mock.calls.length === 1);

      expect(
        errorOf(
          await request("autonomi.head", {
            address: ADDRESS,
            requestId: "same",
          })
        )
      ).toStrictEqual({
        code: "bad-request",
        message: "requestId is that of a request still running",
      });
      expect(errorOf(await request("autonomi.cancel", {}))?.code).toBe(
        "bad-request"
      );
    });

    it.each([
      [
        "nothing stored there",
        (): void => undefined,
        "not-found",
        "Not found on the Autonomi network",
      ],
      [
        "no connection",
        (): void => {
          mockConnect.mockRejectedValueOnce(new Error("WebRTC dial failed"));
        },
        "unreachable",
        "Could not reach the Autonomi network",
      ],
      [
        "a browser that cannot reach it",
        (): void => {
          mockCapabilities.mockReturnValueOnce({
            operations: {
              download: { available: false, missing: ["webrtc"] },
              read: { available: false, missing: ["webrtc"] },
            },
          });
        },
        "unreachable",
        "This browser cannot connect to the Autonomi network",
      ],
      [
        "a failure of another kind",
        (): void => {
          mockFiles.set(ADDRESS, { content: plainFile(10) });
          client.download.mockRejectedValueOnce(new Error("Bad record"));
        },
        "failed",
        "The download from the Autonomi network failed",
      ],
    ])(
      "answers %s in the OS's words",
      async (_label, arrange, code, message) => {
        arrange();

        const { request } = createHarness();

        expect(
          errorOf(await request("autonomi.download", { address: ADDRESS }))
        ).toStrictEqual({ code, message });
      }
    );

    it("answers a download that takes too long as unreachable, in the OS's words", async () => {
      jest.useFakeTimers({ advanceTimers: true });
      mockFiles.set(ADDRESS, {
        content: plainFile(10),
        hold: deferred().promise,
      });

      const { responseTo, sendRequest } = createHarness();
      const id = sendRequest("autonomi.download", { address: ADDRESS });

      await waitFor(() => client.download.mock.calls.length === 1);
      jest.advanceTimersByTime(AUTONOMI_DOWNLOAD_TIMEOUT_MS);

      expect(errorOf(await responseTo(id))).toStrictEqual({
        code: "unreachable",
        message: "The Autonomi network took too long to answer",
      });
    });

    it("denies the reads without the autonomi.read permission", async () => {
      mockFiles.set(ADDRESS, { content: plainFile(10) });

      const { request } = createHarness({ grants: {} });

      expect(
        errorOf(await request("autonomi.download", { address: ADDRESS }))
      ).toStrictEqual({
        code: "denied",
        message: 'autonomi.download needs the "autonomi.read" permission',
      });
      expect(errorOf(await request("autonomi.head", ADDRESS))?.code).toBe(
        "denied"
      );
      expect(
        resultOf(await request("autonomi.cancel", { requestId: "r" }))
      ).toBe(false);
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  describe("autonomi.head", () => {
    it("reads a file's size and type from its head through the OS's one client, one head read of an app at a time", async () => {
      const open = deferred();

      mockFiles.set(ADDRESS, { content: pngFile(), size: 5 * MB });
      mockFiles.set(OTHER, { content: plainFile(100), holdOpen: open.promise });

      const { request, responseTo, sendRequest } = createHarness();

      expect(resultOf(await request("autonomi.head", ADDRESS))).toStrictEqual({
        contentType: "image/png",
        size: 5 * MB,
      });

      const held = sendRequest("autonomi.head", { address: OTHER });

      await waitFor(() => client.openFile.mock.calls.length === 2);

      expect(
        errorOf(await request("autonomi.head", { address: ADDRESS }))?.code
      ).toBe("busy");

      open.resolve();

      expect(resultOf(await responseTo(held))).toStrictEqual({
        contentType: "application/octet-stream",
        size: 100,
      });
      expect(mockConnect).toHaveBeenCalledTimes(1);
    });
  });

  describe("autonomi.antFile", () => {
    const params = { address: ADDRESS, name: "Talks.autotube.json", size: 1 };

    it("writes the Autonomi file of a public file as the Add file window writes one, transferred, asking nothing of the network", async () => {
      const { os, request } = createHarness();
      const bytes = resultOf(
        await request("autonomi.antFile", {
          address: ADDRESS.toUpperCase(),
          name: "Talks.autotube.json",
          size: 12_345,
        })
      ) as ArrayBuffer;

      expect(new Uint8Array(bytes)).toStrictEqual(
        encodeManifest(
          singleFileManifest("Talks.autotube.json", 12_345, ADDRESS)
        )
      );
      expect(publicAddressOf(decodeManifest(new Uint8Array(bytes)))).toBe(
        ADDRESS
      );
      expect(os.sent.at(-1)?.transfer).toStrictEqual([bytes]);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("names its entry by the portable rules", async () => {
      const { request } = createHarness();
      const bytes = resultOf(
        await request("autonomi.antFile", { ...params, name: "a/b:c?.json" })
      ) as ArrayBuffer;

      expect(decodeManifest(new Uint8Array(bytes)).entries).toStrictEqual([
        {
          path: portableAntName("a/b:c?.json"),
          size: 1,
          source: { address: ADDRESS, kind: "public" },
        },
      ]);
    });

    it.each([
      ["no address", { name: "a.json", size: 1 }, "invalid"],
      ["a link", { ...params, address: `autonomi://${ADDRESS}` }, "invalid"],
      ["no name", { address: ADDRESS, size: 1 }, "bad-request"],
      ["an empty name", { ...params, name: "" }, "bad-request"],
      ["a name too long", { ...params, name: "x".repeat(1025) }, "bad-request"],
      ["a size below 0", { ...params, size: -1 }, "bad-request"],
      ["a size not whole", { ...params, size: 1.5 }, "bad-request"],
      ["a size as text", { ...params, size: "1" }, "bad-request"],
    ])("refuses %s", async (_what, given, code) => {
      const { request } = createHarness();

      expect(errorOf(await request("autonomi.antFile", given))?.code).toBe(
        code
      );
    });

    it("is denied without the autonomi.read permission", async () => {
      const { request } = createHarness({ grants: {} });

      expect(errorOf(await request("autonomi.antFile", params))).toStrictEqual({
        code: "denied",
        message: 'autonomi.antFile needs the "autonomi.read" permission',
      });
    });
  });

  describe("the app's window going", () => {
    it("stops what the app has running and lets go of the OS's client", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(100),
        hold: deferred().promise,
      });
      mockFiles.set(OTHER, {
        content: plainFile(100),
        holdOpen: deferred().promise,
      });

      const { host, sendRequest } = createHarness();

      sendRequest("autonomi.download", { address: ADDRESS, requestId: "d" });
      sendRequest("autonomi.head", { address: OTHER });
      await waitFor(
        () =>
          client.download.mock.calls.length === 1 &&
          client.openFile.mock.calls.length === 2
      );

      const timers = jest.spyOn(globalThis, "setTimeout");
      const letGo = (): boolean =>
        timers.mock.calls.some(([, delay]) => delay === AUTONOMI_IDLE_CLOSE_MS);

      host.dispose();
      await waitFor(letGo);

      const released = letGo();

      timers.mockRestore();

      expect(client.download.mock.calls[0][1].signal?.aborted).toBe(true);
      expect(client.openFile.mock.calls[1][1].signal?.aborted).toBe(true);
      expect(released).toBe(true);
    });

    it("frees the app's bounds: a new window of it downloads at once", async () => {
      mockFiles.set(ADDRESS, {
        content: plainFile(100),
        hold: deferred().promise,
      });
      mockFiles.set(OTHER, { content: plainFile(30) });

      const closing = createHarness();

      closing.sendRequest("autonomi.download", { address: ADDRESS });
      closing.sendRequest("autonomi.download", { address: ADDRESS });
      await waitFor(() => client.download.mock.calls.length === 2);
      closing.host.dispose();

      const { request } = createHarness();

      expect(
        resultOf(await request("autonomi.download", { address: OTHER }))
      ).toMatchObject({ size: 30 });
    });
  });
});
