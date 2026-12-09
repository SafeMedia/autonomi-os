import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { encodeDataMap } from "utils/apps/antManifest";
import {
  AUTONOMI_CONNECT_TIMEOUT_MS,
  AUTONOMI_DOWNLOAD_ERROR_NAME,
  AUTONOMI_IDLE_CLOSE_MS,
  autonomiDownloadError,
  type AutonomiFileRef,
  type AutonomiProgress,
  closeAutonomiClient,
  downloadFromAutonomi,
  invalidAutonomiAddressError,
  isAutonomiAddress,
  isAutonomiDownloadError,
  isPrivateFileRef,
  leaseAutonomiClient,
  MAX_AUTONOMI_DOWNLOAD_BYTES,
  normalizeAutonomiAddress,
  normalizeAutonomiFileRef,
  toAutonomiReadError,
} from "utils/apps/autonomiSource";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


type SdkEvent = Record<string, unknown>;
type OperationOptions = {
  maxMemoryBytes?: number;
  network?: string;
  onProgress?: (event: SdkEvent) => void;
  signal?: AbortSignal;
};
type DownloadResult = { bytes: Uint8Array };
type FakeReader = { close: jest.Mock<void, []>; size: number };
type FakeClient = {
  close: jest.Mock<void, []>;
  closed: boolean;
  download: jest.Mock<
    Promise<DownloadResult>,
    [AutonomiFileRef, OperationOptions]
  >;
  openFile: jest.Mock<Promise<FakeReader>, [AutonomiFileRef, OperationOptions]>;
  reader: FakeReader;
};

const SDK_MODULE = "@withautonomi/ant-browser-sdk";
const mockConnect = jest.fn<Promise<FakeClient>, [OperationOptions]>();
const mockCapabilities = jest.fn(() => ({
  operations: {
    download: { available: true, missing: [] as string[] },
    read: { available: true, missing: [] as string[] },
  },
}));
const mockSdkFactory = (): Partial<typeof AntSdk> => ({
  AutonomiClient: {
    connect: (options: OperationOptions) => mockConnect(options),
  } as unknown as typeof AntSdk.AutonomiClient,
  getBrowserCapabilities: () =>
    mockCapabilities() as unknown as ReturnType<
      typeof AntSdk.getBrowserCapabilities
    >,
});

jest.mock<Partial<typeof AntSdk>>(
  "@withautonomi/ant-browser-sdk",
  () => mockSdkFactory(),
  { virtual: true }
);

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const DATA_MAP = encodeDataMap({
  chunks: new Uint8Array(68).fill(0x11),
  kind: "embedded",
});
const CONTENT = Uint8Array.from({ length: 1000 }, (_, index) => index % 251);
const UNREACHABLE = "Could not reach the Autonomi network";
const BUSY =
  "The nodes that hold that file on the Autonomi network are busy; try again shortly";
const NOT_FOUND = "Not found on the Autonomi network";
const FAILED = "The download from the Autonomi network failed";
const CANCELLED = { message: "The download was cancelled", name: "AbortError" };
const FakePeerConnection = jest.fn();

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

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const sdkEvent = (fields: SdkEvent): SdkEvent => ({
  message: "",
  operation: "download",
  operationId: "op-1",
  phase: "downloading",
  status: "running",
  ...fields,
});

const failureOf = (promise: Promise<unknown>): Promise<unknown> =>
  promise.then(
    () => new Error("resolved"),
    (error: unknown) => error
  );

const fakeClient = ({
  content = CONTENT,
  size = content.length,
}: { content?: Uint8Array; size?: number } = {}): FakeClient => {
  const reader: FakeReader = { close: jest.fn<void, []>(), size };
  const client: FakeClient = {
    close: jest.fn<void, []>(() => {
      client.closed = true;
    }),
    closed: false,
    download: jest.fn<
      Promise<DownloadResult>,
      [AutonomiFileRef, OperationOptions]
    >(() => Promise.resolve({ bytes: content })),
    openFile: jest.fn<Promise<FakeReader>, [AutonomiFileRef, OperationOptions]>(
      () => Promise.resolve(reader)
    ),
    reader,
  };

  return client;
};

const connectTo = (client: FakeClient): void => {
  mockConnect.mockResolvedValueOnce(client);
};

const refusal = (
  reason: string,
  message?: string
): Record<string, unknown> => ({
  name: AUTONOMI_DOWNLOAD_ERROR_NAME,
  reason,
  ...(message !== undefined && { message }),
});

const rtcDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "RTCPeerConnection"
);

const setRtc = (value: unknown): void => {
  Object.defineProperty(globalThis, "RTCPeerConnection", {
    configurable: true,
    value,
    writable: true,
  });
};

describe("downloads from the Autonomi network", () => {
  beforeAll(() => {
    setRtc(FakePeerConnection);
  });

  beforeEach(() => {
    mockConnect.mockReset();
    mockCapabilities.mockClear();
  });

  afterEach(() => {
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

  describe("addresses", () => {
    it.each([
      ["lower case", ADDRESS],
      ["upper case", ADDRESS.toUpperCase()],
      ["a 0x prefix", `0x${ADDRESS}`],
      ["a 0X prefix and upper case", `0X${ADDRESS.toUpperCase()}`],
      ["spaces and a line break around it", `  ${ADDRESS}\n`],
    ])("normalizeAutonomiAddress takes %s", (_label, value) => {
      expect(normalizeAutonomiAddress(value)).toBe(ADDRESS);
    });

    it.each([
      ["63 digits", ADDRESS.slice(1)],
      ["65 digits", `${ADDRESS}0`],
      ["a letter past f", `${ADDRESS.slice(1)}g`],
      ["colons", ADDRESS.replace(/(..)(?!$)/g, "$1:")],
      ["a space inside", `${ADDRESS.slice(0, 32)} ${ADDRESS.slice(32)}`],
      ["a URL around it", `https://example.com/${ADDRESS}`],
      ["a number", 42],
      ["nothing", undefined],
      ["a very long text", "a".repeat(300)],
    ])("normalizeAutonomiAddress refuses %s", (_label, value) => {
      expect(normalizeAutonomiAddress(value)).toBeUndefined();
    });

    it("isAutonomiAddress takes only the normalised form", () => {
      expect(isAutonomiAddress(ADDRESS)).toBe(true);
      expect(isAutonomiAddress(ADDRESS.toUpperCase())).toBe(false);
      expect(isAutonomiAddress(`0x${ADDRESS}`)).toBe(false);
      expect(isAutonomiAddress(7)).toBe(false);
    });

    it("names the refusal of text that is not an address plainly", () => {
      const error = invalidAutonomiAddressError();

      expect(isAutonomiDownloadError(error)).toBe(true);
      expect(error).toMatchObject(
        refusal(
          "invalid-address",
          "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f)"
        )
      );
      expect(isAutonomiDownloadError(new Error("x"))).toBe(false);
    });

    it("refuses an address before loading anything", async () => {
      await expect(
        downloadFromAutonomi("not an address")
      ).rejects.toMatchObject(refusal("invalid-address"));
      expect(mockConnect).not.toHaveBeenCalled();
      expect(mockCapabilities).not.toHaveBeenCalled();
    });

    it("normalizeAutonomiFileRef takes an address as normalizeAutonomiAddress does, and a DataMap as it is", () => {
      expect(normalizeAutonomiFileRef(` 0x${ADDRESS.toUpperCase()} `)).toBe(
        ADDRESS
      );
      expect(normalizeAutonomiFileRef({ dataMap: DATA_MAP })).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(normalizeAutonomiFileRef("not an address")).toBeUndefined();
      expect(
        normalizeAutonomiFileRef({ dataMap: new Uint8Array(0) })
      ).toBeUndefined();
      expect([
        isPrivateFileRef({ dataMap: DATA_MAP }),
        isPrivateFileRef(ADDRESS),
        isPrivateFileRef({ dataMap: "not bytes" }),
      ]).toStrictEqual([true, false, false]);
    });

    it("refuses an empty DataMap as it refuses text that is not an address, before loading anything", async () => {
      await expect(
        downloadFromAutonomi({ dataMap: new Uint8Array(0) })
      ).rejects.toMatchObject(refusal("invalid-address"));
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  describe("downloading", () => {
    it("downloads the file at an address", async () => {
      const client = fakeClient();

      connectTo(client);

      await expect(
        downloadFromAutonomi(` 0x${ADDRESS.toUpperCase()} `)
      ).resolves.toStrictEqual(CONTENT);
      expect(client.openFile.mock.calls[0][0]).toBe(ADDRESS);
      expect(client.download.mock.calls[0][0]).toBe(ADDRESS);
      expect(client.reader.close).toHaveBeenCalledTimes(1);
    });

    it("downloads a private file by its DataMap, which openFile and download are given as the SDK takes it", async () => {
      const client = fakeClient();

      connectTo(client);

      await expect(
        downloadFromAutonomi({ dataMap: DATA_MAP })
      ).resolves.toStrictEqual(CONTENT);
      expect(client.openFile.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(client.download.mock.calls[0][0]).toStrictEqual({
        dataMap: DATA_MAP,
      });
    });

    it("connects with the mainnet defaults and passes its own signals", async () => {
      const client = fakeClient();

      connectTo(client);
      await downloadFromAutonomi(ADDRESS);

      expect(mockConnect.mock.calls[0][0].network).toBe("mainnet");
      expect(mockConnect.mock.calls[0][0].signal).toBeInstanceOf(AbortSignal);
      expect(client.openFile.mock.calls[0][1].signal).toBeInstanceOf(
        AbortSignal
      );
      expect(client.download.mock.calls[0][1].signal).toBeInstanceOf(
        AbortSignal
      );
    });

    it("shares one client between downloads", async () => {
      const client = fakeClient();

      connectTo(client);
      await downloadFromAutonomi(ADDRESS);
      await downloadFromAutonomi(ADDRESS);

      expect(mockConnect).toHaveBeenCalledTimes(1);
      expect(client.download).toHaveBeenCalledTimes(2);
    });

    it("reports connecting, locating and the bytes received", async () => {
      const client = fakeClient({ content: new Uint8Array(400) });
      const progress: AutonomiProgress[] = [];

      client.download.mockImplementation((_address, { onProgress }) => {
        onProgress?.(sdkEvent({ phase: "lookup" }));
        onProgress?.(sdkEvent({ completed: 1, total: 4, unit: "records" }));
        onProgress?.(sdkEvent({ completed: 3, total: 4, unit: "records" }));
        onProgress?.(sdkEvent({ completed: 2, total: 4, unit: "records" }));
        onProgress?.(sdkEvent({ completed: 400, total: 400, unit: "bytes" }));
        onProgress?.(
          sdkEvent({ completed: 400, status: "succeeded", unit: "bytes" })
        );

        return Promise.resolve({ bytes: new Uint8Array(400) });
      });
      connectTo(client);
      await downloadFromAutonomi(ADDRESS, {
        onProgress: (update) => progress.push(update),
      });

      expect(progress).toStrictEqual([
        { phase: "connecting" },
        { phase: "locating" },
        { loaded: 0, phase: "downloading", total: 400 },
        { loaded: 100, phase: "downloading", total: 400 },
        { loaded: 300, phase: "downloading", total: 400 },
        { loaded: 400, phase: "downloading", total: 400 },
      ]);
    });

    it("reads the chunk messages the SDK sends without counts", async () => {
      const client = fakeClient({ content: new Uint8Array(300) });
      const loaded: number[] = [];

      client.download.mockImplementation((_address, { onProgress }) => {
        onProgress?.(sdkEvent({ message: "Fetching public DataMap 711c" }));
        onProgress?.(
          sdkEvent({ message: "Verified public DataMap (329 bytes)" })
        );
        onProgress?.(sdkEvent({ message: "Downloaded chunk 0/3" }));
        onProgress?.(sdkEvent({ message: "Downloaded chunk 1/3" }));
        onProgress?.(sdkEvent({ message: "Downloaded chunk 2/3" }));
        onProgress?.(sdkEvent({ message: "Downloaded chunk 9/x" }));
        onProgress?.(
          sdkEvent({
            completed: 300,
            phase: "complete",
            total: 300,
            unit: "bytes",
          })
        );

        return Promise.resolve({ bytes: new Uint8Array(300) });
      });
      connectTo(client);
      await downloadFromAutonomi(ADDRESS, {
        onProgress: (update) => {
          if (update.phase === "downloading") loaded.push(update.loaded);
        },
      });

      expect(loaded).toStrictEqual([0, 100, 200, 300]);
    });

    it("is not stopped by a progress listener that throws", async () => {
      connectTo(fakeClient());

      await expect(
        downloadFromAutonomi(ADDRESS, {
          onProgress: () => {
            throw new Error("listener bug");
          },
        })
      ).resolves.toStrictEqual(CONTENT);
    });

    it("gives back bytes in a buffer of their own", async () => {
      const client = fakeClient();
      const larger = new Uint8Array(3000);

      larger.set(CONTENT, 1000);
      client.download.mockResolvedValue({
        bytes: larger.subarray(1000, 2000),
      });
      connectTo(client);

      const bytes = await downloadFromAutonomi(ADDRESS);

      expect(bytes).toStrictEqual(CONTENT);
      expect(bytes.buffer.byteLength).toBe(CONTENT.length);
    });
  });

  describe("the size cap", () => {
    it("refuses a file above 2 GiB before fetching its content", async () => {
      const client = fakeClient({ size: MAX_AUTONOMI_DOWNLOAD_BYTES + 1 });

      connectTo(client);

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal(
          "too-large",
          "The file at that address is larger than 2 GB, too large to download here"
        )
      );
      expect(client.download).not.toHaveBeenCalled();
      expect(client.reader.close).toHaveBeenCalledTimes(1);
    });

    it("takes a lower cap", async () => {
      const client = fakeClient({ size: 1001 });

      connectTo(client);

      await expect(
        downloadFromAutonomi(ADDRESS, { maxBytes: 1000 })
      ).rejects.toMatchObject({
        ...refusal(
          "too-large",
          "The file at that address is larger than 1000 bytes, too large to download here"
        ),
        size: 1001,
      });
      expect(client.download).not.toHaveBeenCalled();
    });

    it("refuses bytes over the cap even when the size said otherwise", async () => {
      connectTo(fakeClient({ content: new Uint8Array(2000), size: 10 }));

      await expect(
        downloadFromAutonomi(ADDRESS, { maxBytes: 1000 })
      ).rejects.toMatchObject({ ...refusal("too-large"), size: 2000 });
    });

    it("gives the SDK the cap as its memory budget, whose default (1,000,000,000) would refuse files the cap takes", async () => {
      const client = fakeClient();

      connectTo(client);
      await downloadFromAutonomi(ADDRESS);
      await downloadFromAutonomi(ADDRESS, { maxBytes: 5000 });

      expect(
        client.download.mock.calls.map(([, options]) => options.maxMemoryBytes)
      ).toStrictEqual([MAX_AUTONOMI_DOWNLOAD_BYTES, 5000]);
    });

    it("words the SDK's own refusal of a file over that budget as the cap's, with the file's size", async () => {
      const client = fakeClient({ size: 900 });
      const core = "file exceeds the download memory budget; 900 > 800";
      const sdkRefusal = sdkError(
        "DOWNLOAD_FAILED",
        `Public file download failed: ${core}`,
        core
      );

      client.download.mockRejectedValue(sdkRefusal);
      connectTo(client);

      await expect(
        downloadFromAutonomi(ADDRESS, { maxBytes: 1000 })
      ).rejects.toMatchObject({
        ...refusal(
          "too-large",
          "The file at that address is larger than 1000 bytes, too large to download here"
        ),
        cause: sdkRefusal,
        size: 900,
      });
    });

    it("refuses bytes that do not match the file's size", async () => {
      connectTo(fakeClient({ content: CONTENT.subarray(1), size: 1000 }));

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal(
          "failed",
          "The download from the Autonomi network did not match the file's size"
        )
      );
    });

    it.each([
      ["a cap of 0", { maxBytes: 0 }],
      ["a cap above 2 GiB", { maxBytes: MAX_AUTONOMI_DOWNLOAD_BYTES + 1 }],
      ["a cap that is not whole", { maxBytes: 1.5 }],
      ["a time limit under a second", { timeoutMs: 10 }],
      ["a time limit that is not a number", { timeoutMs: Number.NaN }],
      ["a connect limit under a second", { connectTimeoutMs: 10 }],
      [
        "a connect limit over the shared connection's",
        { connectTimeoutMs: AUTONOMI_CONNECT_TIMEOUT_MS + 1 },
      ],
      ["a connect limit that is not whole", { connectTimeoutMs: 1500.5 }],
    ])("refuses %s", async (_label, options) => {
      await expect(downloadFromAutonomi(ADDRESS, options)).rejects.toThrow(
        TypeError
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  describe("cancel and time limits", () => {
    it("does nothing when cancelled before it starts", async () => {
      const controller = new AbortController();

      controller.abort();

      await expect(
        downloadFromAutonomi(ADDRESS, { signal: controller.signal })
      ).rejects.toMatchObject(CANCELLED);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("stops a download in progress when cancelled", async () => {
      const client = fakeClient();
      const controller = new AbortController();

      client.download.mockImplementation((_address, { signal }) =>
        abortedBy(signal)
      );
      connectTo(client);

      const downloading = downloadFromAutonomi(ADDRESS, {
        signal: controller.signal,
      });

      await tick();
      controller.abort();

      await expect(downloading).rejects.toMatchObject(CANCELLED);
      expect(client.download.mock.calls[0][1].signal?.aborted).toBe(true);
    });

    it("gives up after its time limit", async () => {
      jest.useFakeTimers();

      const client = fakeClient();

      client.download.mockImplementation((_address, { signal }) =>
        abortedBy(signal)
      );
      connectTo(client);

      const failure = failureOf(
        downloadFromAutonomi(ADDRESS, { timeoutMs: 5000 })
      );

      await jest.advanceTimersByTimeAsync(5000);

      await expect(failure).resolves.toMatchObject(
        refusal("timeout", "The Autonomi network took too long to answer")
      );
      expect(client.download.mock.calls[0][1].signal?.aborted).toBe(true);
    });

    it("counts a connection that takes too long as unreachable", async () => {
      jest.useFakeTimers();
      mockConnect.mockImplementation(({ signal }) => abortedBy(signal));

      const failure = failureOf(downloadFromAutonomi(ADDRESS));

      await jest.advanceTimersByTimeAsync(AUTONOMI_CONNECT_TIMEOUT_MS);

      await expect(failure).resolves.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );
    });

    it("stops waiting for a connection after its own shorter connect limit", async () => {
      jest.useFakeTimers();
      mockConnect.mockImplementation(({ signal }) => abortedBy(signal));

      const failure = failureOf(
        downloadFromAutonomi(ADDRESS, { connectTimeoutMs: 20_000 })
      );

      await jest.advanceTimersByTimeAsync(20_000);

      await expect(failure).resolves.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );
      expect(mockConnect.mock.calls[0][0].signal?.aborted).toBe(false);
    });

    it("leaves the shared connection to downloads without the shorter limit", async () => {
      jest.useFakeTimers();

      let connected: ((client: FakeClient) => void) | undefined;

      mockConnect.mockImplementation(
        () =>
          new Promise<FakeClient>((resolve) => {
            connected = resolve;
          })
      );

      const impatient = failureOf(
        downloadFromAutonomi(ADDRESS, { connectTimeoutMs: 1000 })
      );
      const patient = downloadFromAutonomi(ADDRESS);

      await jest.advanceTimersByTimeAsync(1000);
      await expect(impatient).resolves.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );

      connected?.(fakeClient());

      await expect(patient).resolves.toStrictEqual(CONTENT);
      expect(mockConnect).toHaveBeenCalledTimes(1);
    });

    it("does not cut short a download that connected in time", async () => {
      jest.useFakeTimers();

      const client = fakeClient();
      let finish: ((result: DownloadResult) => void) | undefined;

      client.download.mockImplementation(
        () =>
          new Promise<DownloadResult>((resolve) => {
            finish = resolve;
          })
      );
      connectTo(client);

      const downloading = downloadFromAutonomi(ADDRESS, {
        connectTimeoutMs: 1000,
      });

      await jest.advanceTimersByTimeAsync(5000);
      finish?.({ bytes: CONTENT });

      await expect(downloading).resolves.toStrictEqual(CONTENT);
      expect(client.download.mock.calls[0][1].signal?.aborted).toBe(false);
    });
  });

  describe("failures", () => {
    it("cannot reach the network when connecting fails, and connects again next time", async () => {
      mockConnect.mockRejectedValueOnce(
        sdkError(
          "CONNECTION_FAILED",
          "Could not connect to Autonomi: WebRTC connection/authentication setup timed out"
        )
      );

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );

      connectTo(fakeClient());

      await expect(downloadFromAutonomi(ADDRESS)).resolves.toStrictEqual(
        CONTENT
      );
      expect(mockConnect).toHaveBeenCalledTimes(2);
    });

    it("names a browser whose WebAssembly core cannot start", async () => {
      mockConnect.mockRejectedValueOnce(
        sdkError("INITIALIZATION_FAILED", "Could not initialize the core")
      );

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal(
          "unsupported",
          "This browser cannot connect to the Autonomi network"
        )
      );
    });

    it.each([
      [
        "a record no node holds",
        sdkError(
          "DOWNLOAD_FAILED",
          "Public file download failed: Chunk not found for hash: ab12"
        ),
        "not-found",
        NOT_FOUND,
      ],
      [
        "a DataMap no node holds, said in the cause",
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file",
          new Error("not found: DataMap address")
        ),
        "not-found",
        NOT_FOUND,
      ],
      [
        "the SDK refusing the address",
        sdkError("INVALID_SOURCE", "Invalid public file address"),
        "invalid-address",
        undefined,
      ],
      [
        "a session that broke",
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file: WebRTC session unavailable"
        ),
        "unreachable",
        UNREACHABLE,
      ],
      [
        "nodes too busy to answer, which the core waited out (SDK 0.1.5)",
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file",
          new Error(
            `the nodes that may hold chunk ${ADDRESS} are busy; try again shortly`
          )
        ),
        "busy",
        BUSY,
      ],
      [
        "anything else",
        sdkError(
          "OPEN_FILE_FAILED",
          "Could not open the public file: DataMap chunk indices must be contiguous"
        ),
        "failed",
        FAILED,
      ],
      ["a bare string", "boom", "failed", FAILED],
    ])("maps %s", async (_label, failure, reason, message) => {
      const client = fakeClient();

      client.openFile.mockRejectedValue(failure);
      connectTo(client);

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal(reason, message)
      );
    });

    it("says the nodes are busy when the download meets them so, and a reader's read the same", async () => {
      const client = fakeClient();
      const busy = sdkError(
        "DOWNLOAD_FAILED",
        `Public file download failed: the nodes that may hold chunk ${ADDRESS} are busy; try again shortly`
      );

      client.download.mockRejectedValue(busy);
      connectTo(client);

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject({
        ...refusal("busy", BUSY),
        cause: busy,
      });
      expect(toAutonomiReadError(busy)).toMatchObject(refusal("busy", BUSY));
    });

    it("keeps the SDK's error as the cause", async () => {
      const client = fakeClient();
      const failure = sdkError(
        "DOWNLOAD_FAILED",
        "Public file download failed"
      );

      client.download.mockRejectedValue(failure);
      connectTo(client);

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject({
        cause: failure,
        reason: "failed",
      });
    });

    it("drops a client the SDK reports closed and connects again", async () => {
      const first = fakeClient();

      first.download.mockRejectedValue(
        sdkError("CLIENT_CLOSED", "Autonomi client is closed")
      );
      connectTo(first);
      connectTo(fakeClient());

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );
      await expect(downloadFromAutonomi(ADDRESS)).resolves.toStrictEqual(
        CONTENT
      );
      expect(first.close).toHaveBeenCalledTimes(1);
      expect(mockConnect).toHaveBeenCalledTimes(2);
    });

    it("does not load the SDK in a browser without WebRTC", async () => {
      setRtc(undefined);

      try {
        await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
          refusal("unsupported")
        );
        expect(mockCapabilities).not.toHaveBeenCalled();
        expect(mockConnect).not.toHaveBeenCalled();
      } finally {
        setRtc(FakePeerConnection);
      }
    });

    it("follows the SDK's own report of what the browser lacks", async () => {
      mockCapabilities.mockReturnValueOnce({
        operations: {
          download: { available: false, missing: ["webRtc"] },
          read: { available: false, missing: ["webRtc"] },
        },
      });

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal("unsupported")
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });
  });

  describe("the shared client", () => {
    it("is closed after idle minutes and connected again when needed", async () => {
      jest.useFakeTimers();

      const first = fakeClient();

      connectTo(first);
      await downloadFromAutonomi(ADDRESS);
      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS - 1);

      expect(first.close).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);

      expect(first.close).toHaveBeenCalledTimes(1);

      connectTo(fakeClient());

      await expect(downloadFromAutonomi(ADDRESS)).resolves.toStrictEqual(
        CONTENT
      );
      expect(mockConnect).toHaveBeenCalledTimes(2);
    });

    it("stays open while a download runs", async () => {
      jest.useFakeTimers();

      const client = fakeClient();
      const download = Promise.withResolvers<DownloadResult>();

      client.download.mockReturnValue(download.promise);
      connectTo(client);

      const downloading = downloadFromAutonomi(ADDRESS, {
        timeoutMs: 60 * 60_000,
      });

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS * 2);

      expect(client.close).not.toHaveBeenCalled();

      download.resolve({ bytes: CONTENT });

      await expect(downloading).resolves.toStrictEqual(CONTENT);
    });

    it("closes at once when asked", async () => {
      const client = fakeClient();

      connectTo(client);
      await downloadFromAutonomi(ADDRESS);
      closeAutonomiClient();
      await tick();

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("stops connecting once every caller has given up, and not before", async () => {
      const pending = Promise.withResolvers<FakeClient>();
      let connectSignal: AbortSignal | undefined;

      mockConnect.mockImplementation(({ signal }) => {
        connectSignal = signal;

        return pending.promise;
      });

      const first = new AbortController();
      const second = new AbortController();
      const downloading = downloadFromAutonomi(ADDRESS, {
        signal: first.signal,
      });
      const leasing = leaseAutonomiClient({ signal: second.signal });

      await tick();
      first.abort();
      await expect(downloading).rejects.toMatchObject(CANCELLED);

      expect(connectSignal?.aborted).toBe(false);

      second.abort();
      await expect(leasing).rejects.toMatchObject(CANCELLED);

      expect(connectSignal?.aborted).toBe(true);
      expect(mockConnect).toHaveBeenCalledTimes(1);
    });
  });

  describe("leases on the shared client", () => {
    it("holds the client past the idle time, and lets it close after", async () => {
      jest.useFakeTimers();

      const client = fakeClient();

      connectTo(client);

      const lease = await leaseAutonomiClient();

      expect(lease.client).toBe(client);

      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS * 3);

      expect(client.close).not.toHaveBeenCalled();

      lease.release();
      lease.release();
      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS - 1);

      expect(client.close).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("shares the client with downloads", async () => {
      connectTo(fakeClient());

      const lease = await leaseAutonomiClient();

      await expect(downloadFromAutonomi(ADDRESS)).resolves.toStrictEqual(
        CONTENT
      );
      expect(mockConnect).toHaveBeenCalledTimes(1);

      lease.release();
    });

    it("keeps a leased client open when a download finds the connection broken", async () => {
      const first = fakeClient();
      const second = fakeClient();

      first.download.mockRejectedValue(
        sdkError(
          "CONNECTION_FAILED",
          "could not connect to any WebRtcDirect seed"
        )
      );
      connectTo(first);

      const lease = await leaseAutonomiClient();

      await expect(downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );

      connectTo(second);

      await expect(downloadFromAutonomi(ADDRESS)).resolves.toStrictEqual(
        CONTENT
      );
      expect(mockConnect).toHaveBeenCalledTimes(2);
      expect(first.close).not.toHaveBeenCalled();

      lease.release();
      await tick();

      expect(first.close).toHaveBeenCalledTimes(1);
    });

    it("waits for every lease before a forgotten client closes", async () => {
      const client = fakeClient();

      connectTo(client);

      const [one, two] = await Promise.all([
        leaseAutonomiClient(),
        leaseAutonomiClient(),
      ]);

      toAutonomiReadError(
        sdkError("CLIENT_CLOSED", "Autonomi client is closed"),
        client as unknown as AntSdk.AutonomiClient
      );
      one.release();
      await tick();

      expect(client.close).not.toHaveBeenCalled();

      two.release();
      await tick();

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("refuses at once when cancelled before it starts", async () => {
      const controller = new AbortController();

      controller.abort();

      await expect(
        leaseAutonomiClient({ signal: controller.signal })
      ).rejects.toMatchObject(CANCELLED);
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("stops waiting when cancelled while connecting, and holds nothing", async () => {
      jest.useFakeTimers();

      const connecting = Promise.withResolvers<FakeClient>();
      const controller = new AbortController();
      const client = fakeClient();

      mockConnect.mockReturnValue(connecting.promise);

      const leasing = failureOf(
        leaseAutonomiClient({ signal: controller.signal })
      );

      await jest.advanceTimersByTimeAsync(10);
      controller.abort();

      await expect(leasing).resolves.toMatchObject(CANCELLED);

      connecting.resolve(client);
      await jest.advanceTimersByTimeAsync(AUTONOMI_IDLE_CLOSE_MS);

      expect(client.close).toHaveBeenCalledTimes(1);
    });

    it("cannot reach the network when connecting fails", async () => {
      mockConnect.mockRejectedValueOnce(
        sdkError("CONNECTION_FAILED", "WebRTC connection timed out")
      );

      await expect(leaseAutonomiClient()).rejects.toMatchObject(
        refusal("unreachable", UNREACHABLE)
      );
    });

    it("follows the SDK's report that the browser cannot read", async () => {
      mockCapabilities.mockReturnValueOnce({
        operations: {
          download: { available: true, missing: [] },
          read: { available: false, missing: ["webAssembly"] },
        },
      });

      await expect(leaseAutonomiClient()).rejects.toMatchObject(
        refusal("unsupported")
      );
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("words reading failures and its own errors as a download's", async () => {
      const client = fakeClient();

      connectTo(client);

      const lease = await leaseAutonomiClient();

      expect(
        toAutonomiReadError(
          sdkError(
            "OPEN_FILE_FAILED",
            "Could not open the public file",
            new Error("record ab12 not found")
          ),
          lease.client
        )
      ).toMatchObject(refusal("not-found", NOT_FOUND));
      expect(
        toAutonomiReadError(new Error("chunk indices must be contiguous"))
      ).toMatchObject(refusal("failed", FAILED));
      expect(autonomiDownloadError("timeout")).toMatchObject(
        refusal("timeout", "The Autonomi network took too long to answer")
      );
      expect(client.close).not.toHaveBeenCalled();

      lease.release();
    });
  });

  describe("under Connections", () => {
    afterEach(() => {
      resetSettings();
    });

    it("refuses a download and a lease under none before the SDK is loaded or a client connected, saying why", async () => {
      loadSettings({ connections: "none" });

      const download = failureOf(downloadFromAutonomi(ADDRESS));
      const lease = failureOf(leaseAutonomiClient());

      await expect(download).resolves.toMatchObject(
        refusal("off", AUTONOMI_OFF_TEXT.replace(/\.$/, ""))
      );
      await expect(lease).resolves.toMatchObject(refusal("off"));
      expect(mockCapabilities).not.toHaveBeenCalled();
      expect(mockConnect).not.toHaveBeenCalled();
    });

    it("downloads and leases as before under autonomi", async () => {
      loadSettings({ connections: "autonomi" });
      connectTo(fakeClient());

      await expect(downloadFromAutonomi(ADDRESS)).resolves.toStrictEqual(
        CONTENT
      );

      const lease = await leaseAutonomiClient();

      expect(mockConnect).toHaveBeenCalledTimes(1);

      lease.release();
    });

    it("closes the shared client at once as Connections are set to none, unless something holds it", async () => {
      loadSettings({});

      const idle = fakeClient();

      connectTo(idle);
      await downloadFromAutonomi(ADDRESS);
      setSetting("connections", "none");
      await tick();

      const closedWhenIdle = idle.close.mock.calls.length;

      setSetting("connections", "all");

      const held = fakeClient();

      connectTo(held);

      const lease = await leaseAutonomiClient();

      setSetting("connections", "none");
      await tick();

      expect(closedWhenIdle).toBe(1);
      expect(held.close).not.toHaveBeenCalled();

      lease.release();
    });
  });

  describe("loading the SDK", () => {
    it("says so when the SDK cannot be loaded", async () => {
      jest.resetModules();
      jest.doMock(
        SDK_MODULE,
        () => {
          throw new Error("Loading chunk 812 failed");
        },
        { virtual: true }
      );

      try {
        const fresh = await import("utils/apps/autonomiSource");

        await expect(fresh.downloadFromAutonomi(ADDRESS)).rejects.toMatchObject(
          refusal("unsupported", "The Autonomi client could not be loaded")
        );
        expect(mockConnect).not.toHaveBeenCalled();
      } finally {
        jest.doMock(SDK_MODULE, mockSdkFactory, { virtual: true });
      }
    });
  });
});
