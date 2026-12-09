import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as BackUpAfterUploadsModule from "components/apps/FilesToUpdate/backUpAfterUploads";
import { CHUNK_RECORD_LENGTH, encodeDataMap } from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import {
  type AutonomiPriceQuestion,
  PRIVATE_RESULT_TEXT,
  RETAINED_MESSAGE,
} from "utils/apps/bridgeAutonomi";
import {
  type BridgeFileSystem,
  type BridgeHost,
  type BridgeHostCallbacks,
  type BridgeLimits,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import {
  createFileHandleTable,
  type FileHandleTable,
} from "utils/apps/fileHandles";
import {
  AUTONOMI_SYNC_RECORDS,
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
  syncRecordOf,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { createFolderHandleTable } from "utils/apps/folderGrants";
import type * as LargeUploads from "utils/apps/largeUploads";
import { type LargeUploadQuestion } from "utils/apps/largeUploads";
import {
  type AppManifest,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import {
  type AutonomiProgressEvent,
  type BridgeErrorDetails,
  type BridgeResponse,
  type PortMessage,
  type UploadOutcome,
} from "utils/apps/protocol";
import { privateUploadOf, type UploadedFile } from "utils/apps/uploadedFile";
import {
  cancelUpload,
  resetUploads,
  resumeUpload,
  setUploadsStorage,
  type UploadItem,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";


type FakeRecovery = {
  discard: jest.Mock<Promise<void>, []>;
  payments: { receipt: { totalAmount: string; transactionHash: string } }[];
  pendingPayments: unknown[];
  settled: Promise<void>;
};
type Plan = {
  failAfterPayment?: Error;
  pauses?: ("quoting" | "storing")[];
  privateResult?: boolean;
};
type Quote = AntSdk.VerifiedStorageQuote;

const USER = `0x${"5".repeat(40)}`;
const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const TRANSACTION = `0x${"f".repeat(64)}`;
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42_161,
  paymentTokenAddress: `0x${"1".repeat(40)}`,
  paymentVaultAddress: `0x${"2".repeat(40)}`,
};
const QUOTES: Quote[] = ["100000000000000", "200000000000000"].map(
  (amount, index) => ({
    amount,
    quote: {},
    quoteHash: String(index).repeat(64),
    rewardsAddress: `0x${String(index + 3).repeat(40)}`,
  })
);
const COST = { atto: "300000000000000", text: "0.0003 ANT" };
const CANCELLED = {
  code: "cancelled",
  message: "Cancelled. Nothing was paid.",
};
const OS_FOLDER = "/Users/Public/Documents";
const OS_FILE = `${OS_FOLDER}/notes.txt`;
const OS_TEXT = "Notes kept on the OS.";
const OS_TIME = 1_700_000_000_000;
const DATA_MAP_BYTES = encodeDataMap({
  chunks: new Uint8Array(CHUNK_RECORD_LENGTH),
  kind: "embedded",
});
const DATA_MAP = privateUploadOf(DATA_MAP_BYTES).dataMap;

const mockFiles = new Map<string, string>();
let mockCurrentUser: string;
const mockConnectWallet = jest.fn(() => Promise.resolve(USER));
const mockWalletRequest = jest.fn(({ method }: { method: string }) =>
  method === "eth_chainId"
    ? Promise.resolve("0xa4b1")
    : Promise.reject(new Error(`Not asked for: ${method}`))
);
let mockPlan: Plan;
const mockWaiting = new Map<string, () => void>();
const mockRecovery: FakeRecovery = {
  discard: jest.fn(() => Promise.resolve()),
  payments: [],
  pendingPayments: [],
  settled: Promise.resolve(),
};
let mockAdapterOptions:
  | { getSigner: (network: AntSdk.PaymentNetwork) => Promise<unknown> }
  | undefined;
const mockBackUpAfterUploads = jest.fn<undefined, []>();

const mockPause = (name: string, signal?: AbortSignal): Promise<void> =>
  mockPlan.pauses?.includes(name as never)
    ? new Promise<void>((resolve, reject) => {
        mockWaiting.set(name, resolve);
        signal?.addEventListener(
          "abort",
          () => reject(signal.reason as Error),
          { once: true }
        );
      })
    : Promise.resolve();

const mockWalletPay = jest.fn(
  async (
    network: AntSdk.PaymentNetwork,
    quotes: readonly Quote[],
    context: AntSdk.PaymentContext
  ): Promise<AntSdk.PaymentReceipt> => {
    await mockAdapterOptions?.getSigner(network);
    context.report("Submitting one payment for 2 storage quote(s)", {
      phase: "payment",
    });
    context.submitted({} as AntSdk.PaymentSubmission);

    return {
      totalAmount: quotes
        .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
        .toString(),
      transactionHash: TRANSACTION,
    };
  }
);

const mockManualPayment = ({
  onRequest,
  payment,
}: AntSdk.ManualPaymentOptions): AntSdk.PaymentProvider => ({
  pay: (network, quotes, context) =>
    new Promise((resolve, reject) => {
      let status: AntSdk.ManualPaymentStatus = "pending";
      const request = {
        cancel: (reason?: unknown) => {
          if (status !== "pending") return false;
          status = "cancelled";
          reject(new Error(String(reason)));
          return true;
        },
        network,
        pay: () => {
          if (status !== "pending" || !payment) {
            return Promise.reject(new Error("Not pending"));
          }
          status = "paying";
          const paid = payment.pay(network, quotes, context);
          paid.then(resolve).catch(reject);
          return paid;
        },
        quotes,
        status,
        totalAmountAtto: quotes
          .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
          .toString(),
      } as AntSdk.ManualPaymentRequest;

      context.signal?.addEventListener(
        "abort",
        () => request.cancel(context.signal?.reason),
        { once: true }
      );
      onRequest(request);
    }),
});

const mockSdkUpload = async (
  options: AntSdk.UploadOptions
): Promise<AntSdk.UploadResult> => {
  const emit = (message: string, phase: AntSdk.ProgressPhase): void =>
    options.onProgress?.({
      message,
      operation: "upload",
      operationId: "op-1",
      phase,
      status: "running",
    });
  const context: AntSdk.PaymentContext = {
    report: (message, details) => emit(message, details?.phase ?? "payment"),
    signal: options.signal,
    submitted: () => options.onPaymentSubmitted?.({} as AntSdk.PendingPayment),
  };
  const waitFor = <T>(promise: Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      options.signal?.addEventListener(
        "abort",
        () => reject(options.signal?.reason as Error),
        { once: true }
      );
      promise.then(resolve).catch(reject);
    });

  try {
    emit("Quoted record 1/2", "preparing");
    await mockPause("quoting", options.signal);
    emit("Quoted record 2/2", "preparing");
    emit("Waiting for storage payment", "payment");

    const receipt = await waitFor(
      options.payment?.pay(NETWORK, QUOTES, context) ??
        Promise.reject(new Error("No payment provider"))
    );

    mockRecovery.payments.push({
      receipt: {
        totalAmount: receipt.totalAmount,
        transactionHash: TRANSACTION,
      },
    });
    emit("Storage payment confirmed", "uploading");
    emit("Stored new record 1/2", "uploading");
    await mockPause("storing", options.signal);
    if (mockPlan.failAfterPayment) throw mockPlan.failAfterPayment;
    emit("Stored new record 2/2", "uploading");

    return {
      file: mockPlan.privateResult
        ? { dataMap: DATA_MAP_BYTES, name: "notes.txt" }
        : { address: ADDRESS, name: "notes.txt" },
      paymentMode: "single",
      payments: [],
      records: 2,
      storageCostAtto: COST.atto,
    } as unknown as AntSdk.UploadResult;
  } catch (error) {
    const cancelled = Boolean(options.signal?.aborted);

    options.onProgress?.({
      error,
      message: "",
      operation: "upload",
      operationId: "op-1",
      phase: "uploading",
      recovery: mockRecovery as unknown as AntSdk.UploadRecovery,
      status: cancelled ? "cancelled" : "failed",
    });

    if (cancelled) throw error;

    throw Object.assign(new Error((error as Error).message, { cause: error }), {
      code: (error as { code?: string }).code ?? "PAYMENT_FAILED",
      name: "UploadError",
      recovery: mockRecovery,
    });
  }
};

const mockClient = {
  resumeUpload: jest.fn(() =>
    Promise.resolve({
      file: { address: ADDRESS, name: "notes.txt" },
      paymentMode: "single",
      payments: [],
      records: 2,
      storageCostAtto: COST.atto,
    } as unknown as AntSdk.UploadResult)
  ),
  upload: jest.fn((_input: Blob, options: AntSdk.UploadOptions) =>
    mockSdkUpload(options)
  ),
};
const mockLease = jest.fn(() =>
  Promise.resolve({
    client: mockClient,
    release: jest.fn(),
    sdk: {
      createManualPaymentProvider: mockManualPayment,
      getBrowserCapabilities: () => ({
        operations: { uploadBlob: { available: true, missing: [] } },
      }),
    },
  })
);

jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
  getCurrentUser: () => mockCurrentUser,
  getWalletProvider: () => ({ request: mockWalletRequest }),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  leaseAutonomiClient: (() =>
    mockLease()) as unknown as typeof AutonomiSource.leaseAutonomiClient,
}));
jest.mock(
  "@withautonomi/ant-browser-sdk/ethers",
  () => ({
    createEthersPaymentProvider: (options: typeof mockAdapterOptions) => {
      mockAdapterOptions = options;

      return { pay: mockWalletPay };
    },
  }),
  { virtual: true }
);
jest.mock(
  "ethers",
  () => ({
    BrowserProvider: jest.fn(() => ({
      getSigner: () => Promise.resolve({ getAddress: () => USER }),
    })),
  }),
  { virtual: true }
);
const mockDevice = { largeOnPhone: false };

jest.mock<Partial<typeof LargeUploads>>("utils/apps/largeUploads", () => ({
  ...jest.requireActual<typeof LargeUploads>("utils/apps/largeUploads"),
  warnsOfLargeUpload: () => mockDevice.largeOnPhone,
}));
jest.mock<Partial<typeof BackUpAfterUploadsModule>>(
  "components/apps/FilesToUpdate/backUpAfterUploads",
  () => ({ backUpAfterUploads: () => mockBackUpAfterUploads() })
);

const MANIFEST = ((): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "tube-app",
    name: "Tube App",
    permissions: [
      { key: "autonomi.upload" },
      { key: "files" },
      { key: "files.folder" },
    ],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
})();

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
  for (let round = 0; round < 400 && !condition(); round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }

  if (!condition()) throw new Error("waited in vain");
};

const osFiles = new Map<
  string,
  { size?: number; text: string; time: number }
>();
const osFolders = new Set<string>();
const unreadable = new Set<string>();
let readInstead: string | undefined;
let afterRead: ((path: string) => void) | undefined;

const fileSystem: BridgeFileSystem = {
  deletePath: () => Promise.resolve(false),
  exists: (path) => Promise.resolve(osFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readdir: () => Promise.resolve([]),
  readFile: (path) => {
    const file = osFiles.get(path);

    if (unreadable.has(path)) {
      return Promise.reject(new Error(`${path} cannot be read`));
    }
    if (!file) return Promise.resolve(new Uint8Array());

    const bytes = Uint8Array.from(Buffer.from(readInstead ?? file.text));
    const changing = afterRead;

    readInstead = undefined;
    afterRead = undefined;
    changing?.(path);

    return Promise.resolve(bytes);
  },
  stat: (path) => {
    const file = osFiles.get(path);

    if (osFolders.has(path)) {
      return Promise.resolve({ isDirectory: true, modified: 0, size: 0 });
    }

    return Promise.resolve(
      file
        ? {
            isDirectory: false,
            modified: file.time,
            size: file.size ?? Buffer.byteLength(file.text),
          }
        : { isDirectory: false, modified: 0, size: -1 }
    );
  },
  writeFile: () => Promise.resolve(false),
};

const mockAsk = jest.fn<
  Promise<boolean>,
  [AutonomiPriceQuestion, AbortSignal]
>();

const openUntilTakenBack = (
  _question: AutonomiPriceQuestion,
  signal: AbortSignal
): Promise<boolean> =>
  new Promise((resolve) => {
    signal.addEventListener("abort", () => resolve(false), { once: true });
  });

type Harness = {
  callbacks: jest.Mocked<BridgeHostCallbacks>;
  events: () => AutonomiProgressEvent[];
  handles: FileHandleTable;
  host: BridgeHost;
  request: (method: string, params?: unknown) => Promise<BridgeResponse>;
  responseTo: (id: number) => Promise<BridgeResponse>;
  sendRequest: (method: string, params?: unknown) => number;
};

const hosts: BridgeHost[] = [];

type OutcomeServices = {
  acknowledge?: (requestId: string) => Promise<boolean>;
  outcomes?: () => Promise<UploadOutcome[]>;
  recordOutcome?: (outcome: UploadOutcome) => void;
};

const createHarness = ({
  askLargeUpload,
  canKeepRecord,
  connectWallet,
  folders = [],
  grants = { "autonomi.upload": true, files: true },
  limits,
  outcomes = {},
  withServices = true,
}: {
  askLargeUpload?: (
    question: LargeUploadQuestion,
    signal: AbortSignal
  ) => Promise<boolean>;
  canKeepRecord?: (path: string) => boolean;
  connectWallet?: () => Promise<string>;
  folders?: string[];
  grants?: Grants;
  limits?: Partial<BridgeLimits>;
  outcomes?: OutcomeServices;
  withServices?: boolean;
} = {}): Harness => {
  const app = new FakePort();
  const os = new FakePort();
  const handles = createFileHandleTable();
  const callbacks: jest.Mocked<BridgeHostCallbacks> = {
    close: jest.fn(),
    setPeekImage: jest.fn(),
    setTitle: jest.fn(),
    terminate: jest.fn(),
  };

  app.other = os;
  os.other = app;

  const host = createBridgeHost({
    app: { grants, identity: MANIFEST.id, manifest: MANIFEST },
    callbacks,
    limits,
    osOrigin: "https://os.example",
    port: os as unknown as MessagePort,
    services: {
      ...(withServices && {
        autonomi: {
          ...(askLargeUpload && { askLargeUpload }),
          askPrice: mockAsk,
          canKeepRecord,
          ...(connectWallet && { connectWallet }),
          ...outcomes,
        },
      }),
      fileHandles: handles,
      files: fileSystem,
      folderHandles: createFolderHandleTable(),
      folders: {
        grant: () => Promise.resolve(),
        granted: () => Promise.resolve([...folders]),
        isMounted: () => false,
      },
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
  const find = (id: number): BridgeResponse | undefined =>
    os.sent
      .map(({ message }) => message as PortMessage)
      .find(
        (message): message is BridgeResponse =>
          message.type === "response" && message.id === id
      );
  const responseTo = async (id: number): Promise<BridgeResponse> => {
    await waitFor(() => find(id) !== undefined);

    return find(id) as BridgeResponse;
  };

  hosts.push(host);

  return {
    callbacks,
    events: () =>
      os.sent
        .map(({ message }) => message as PortMessage)
        .filter(
          (message): message is AutonomiProgressEvent =>
            message.type === "autonomi.progress"
        ),
    handles,
    host,
    request: (method, params) => responseTo(sendRequest(method, params)),
    responseTo,
    sendRequest,
  };
};

const errorOf = (response: BridgeResponse): BridgeErrorDetails | undefined =>
  "error" in response ? response.error : undefined;

const resultOf = (response: BridgeResponse): unknown =>
  "result" in response ? response.result : undefined;

const textBytes = (text = "hello, Autonomi"): ArrayBuffer =>
  Uint8Array.from(Buffer.from(text)).buffer;

const upload = (
  extra: Record<string, unknown> = {}
): Record<string, unknown> => ({
  bytes: textBytes(),
  contentType: "text/plain",
  name: "notes.txt",
  ...extra,
});

const clip = (): Blob =>
  new Blob(["a video the user chose on the phone"], { type: "video/mp4" });

const storeItem = (): undefined | UploadItem =>
  uploadsSnapshot().current[0] ?? uploadsSnapshot().earlier[0];

const letGo = (name: string): void => {
  const resume = mockWaiting.get(name);

  if (!resume) throw new Error(`The upload does not wait at ${name}`);

  mockWaiting.delete(name);
  resume();
};

describe("the Autonomi network for sandboxed apps: uploads", () => {
  beforeEach(async () => {
    mockCurrentUser = USER;
    mockPlan = {};
    readInstead = undefined;
    afterRead = undefined;
    mockAsk.mockResolvedValue(true);
    osFiles.set(OS_FILE, { text: OS_TEXT, time: OS_TIME });
    osFolders.add(OS_FOLDER);
    setUploadsStorage({
      exists: (path) => Promise.resolve(mockFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        Promise.resolve(Buffer.from(mockFiles.get(path) ?? "")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockFiles.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    setSyncStorage({
      exists: (path) => Promise.resolve(mockFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) => {
        const text = mockFiles.get(path);

        return text === undefined
          ? Promise.reject(new Error(path))
          : Promise.resolve(Buffer.from(text));
      },
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockFiles.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
  });

  afterEach(async () => {
    hosts.splice(0).forEach((host) => host.dispose());
    await tick(10);
    mockFiles.clear();
    osFiles.clear();
    osFolders.clear();
    unreadable.clear();
    mockWaiting.clear();
    mockRecovery.payments.length = 0;
    mockAdapterOptions = undefined;
    mockDevice.largeOnPhone = false;
    resetUploads();
    resetSyncRecords();
    sessionStorage.clear();
    jest.clearAllMocks();
  });

  it("asks the price in the OS's own dialog before anything is paid, then uploads and answers the address and size", async () => {
    const { events, request } = createHarness();
    const response = await request("autonomi.upload", upload());

    expect(mockAsk).toHaveBeenCalledWith(
      { appName: "Tube App", cost: COST, name: "notes.txt", size: 15 },
      expect.any(AbortSignal)
    );
    expect(mockAsk.mock.invocationCallOrder[0]).toBeLessThan(
      mockWalletPay.mock.invocationCallOrder[0]
    );
    expect(resultOf(response)).toStrictEqual({ address: ADDRESS, size: 15 });
    expect(storeItem()).toMatchObject({
      address: ADDRESS,
      cost: COST,
      name: "notes.txt",
      source: "Tube App",
      state: "uploaded",
    });
    expect(events()).toStrictEqual([]);
  });

  it("tells the app the upload's steps under its requestId, never the price", async () => {
    const { events, request } = createHarness();

    await request("autonomi.upload", upload({ requestId: "up-1" }));

    expect(
      events().map(({ loaded, phase, total }) => [phase, loaded, total])
    ).toStrictEqual([
      ["preparing", undefined, undefined],
      ["quoting", undefined, undefined],
      ["awaitingConfirmation", undefined, undefined],
      ["paying", undefined, undefined],
      ["uploading", undefined, undefined],
      ["uploading", 7, 15],
      ["uploading", 15, 15],
    ]);
    expect(events().every(({ requestId }) => requestId === "up-1")).toBe(true);
  });

  it("refuses under Connections set to none with the code denied and the OS's sentence: no wallet, no price, no lease", async () => {
    loadSettings({ connections: "none" });

    try {
      const { request } = createHarness();

      expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual(
        {
          code: "denied",
          message: AUTONOMI_OFF_TEXT,
        }
      );
      expect(mockConnectWallet).not.toHaveBeenCalled();
      expect(mockAsk).not.toHaveBeenCalled();
      expect(mockLease).not.toHaveBeenCalled();
    } finally {
      resetSettings();
    }
  });

  it("pays nothing when the user cancels at the price", async () => {
    mockAsk.mockResolvedValueOnce(false);

    const { request } = createHarness();

    expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual(
      CANCELLED
    );
    expect(mockWalletPay).not.toHaveBeenCalled();
    expect(storeItem()).toMatchObject({ cost: undefined, state: "cancelled" });
  });

  it("takes the price back and pays nothing when the app cancels while it is on show", async () => {
    mockAsk.mockImplementationOnce(openUntilTakenBack);

    const { request, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.upload", upload({ requestId: "up-2" }));

    await waitFor(() => mockAsk.mock.calls.length === 1);

    expect(
      resultOf(await request("autonomi.cancel", { requestId: "up-2" }))
    ).toBe(true);
    expect(errorOf(await responseTo(id))).toStrictEqual(CANCELLED);
    expect(mockAsk.mock.calls[0][1].aborted).toBe(true);
    expect(mockWalletPay).not.toHaveBeenCalled();
  });

  it("leaves an upload the user agreed to pay for to finish: the app's cancel no longer stops it", async () => {
    mockPlan = { pauses: ["storing"] };

    const { request, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.upload", upload({ requestId: "up-3" }));

    await waitFor(() => mockWaiting.has("storing"));

    expect(
      resultOf(await request("autonomi.cancel", { requestId: "up-3" }))
    ).toBe(false);

    letGo("storing");

    expect(resultOf(await responseTo(id))).toStrictEqual({
      address: ADDRESS,
      size: 15,
    });
  });

  it("connects a wallet first when none is, the app hearing so, then uploads", async () => {
    mockCurrentUser = "";

    const { events, request } = createHarness();
    const response = await request(
      "autonomi.upload",
      upload({ requestId: "up-4" })
    );

    expect(events()[0]).toStrictEqual({
      phase: "connecting-wallet",
      requestId: "up-4",
      type: "autonomi.progress",
    });
    expect(mockConnectWallet.mock.invocationCallOrder[0]).toBeLessThan(
      mockLease.mock.invocationCallOrder[0]
    );
    expect(resultOf(response)).toMatchObject({ address: ADDRESS });
  });

  it("connects the wallet the OS's way when the OS gives one (its window leaves full screen first)", async () => {
    mockCurrentUser = "";

    const connectWallet = jest.fn(() => Promise.resolve(USER));
    const { request } = createHarness({ connectWallet });
    const response = await request("autonomi.upload", upload());

    expect(connectWallet).toHaveBeenCalledTimes(1);
    expect(mockConnectWallet).not.toHaveBeenCalled();
    expect(resultOf(response)).toMatchObject({ address: ADDRESS });
  });

  it("says why when no wallet could be connected, and uploads nothing", async () => {
    mockCurrentUser = "";
    mockConnectWallet.mockRejectedValueOnce(
      new Error("Could not connect to the wallet.")
    );

    const { request } = createHarness();

    expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual({
      code: "failed",
      message:
        "Connect a wallet to pay for the upload. Could not connect to the wallet.",
    });
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("answers a failure before any payment in the OS's words", async () => {
    mockLease.mockRejectedValueOnce(autonomiDownloadError("unreachable"));

    const { request } = createHarness();

    expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual({
      code: "failed",
      message: "Could not reach the Autonomi network.",
    });
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it("leaves a paid upload that failed in the uploads store for Resume, and says so", async () => {
    mockPlan = {
      failAfterPayment: Object.assign(new Error("The node went away"), {
        code: "CONNECTION_FAILED",
      }),
    };

    const { request } = createHarness();

    expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual({
      code: "retained",
      message: RETAINED_MESSAGE,
    });
    expect(RETAINED_MESSAGE).toBe(
      "It was paid for: Resume it in the Uploads window."
    );
    expect(storeItem()).toMatchObject({
      source: "Tube App",
      state: "retained",
    });
  });

  it("refuses another upload of the same bytes while a paid one waits for Resume, asking no price and keeping nothing of it", async () => {
    mockPlan = {
      failAfterPayment: Object.assign(new Error("The node went away"), {
        code: "CONNECTION_FAILED",
      }),
    };

    const mockKept = jest.fn<undefined, [UploadOutcome]>();
    const { request } = createHarness({
      outcomes: { recordOutcome: mockKept },
    });

    await request("autonomi.upload", upload({ requestId: "up-1" }));
    mockPlan = {};

    expect(
      errorOf(await request("autonomi.upload", upload({ requestId: "up-2" })))
    ).toStrictEqual({ code: "retained", message: RETAINED_MESSAGE });
    expect(mockAsk).toHaveBeenCalledTimes(1);
    expect(mockKept.mock.calls.map(([kept]) => kept.requestId)).toStrictEqual([
      "up-1",
    ]);
    expect(
      resultOf(await request("autonomi.upload", upload({ name: "other.txt" })))
    ).toStrictEqual({ address: ADDRESS, size: 15 });
  });

  it("refuses another upload of the same file of the OS while a paid one waits for Resume, before reading it", async () => {
    mockPlan = {
      failAfterPayment: Object.assign(new Error("The node went away"), {
        code: "CONNECTION_FAILED",
      }),
    };

    const { handles, request } = createHarness();
    const handle = handles.create(OS_FILE, { writable: false });

    await request("autonomi.upload", { handle, name: "notes.txt" });
    mockPlan = {};

    const reads = jest.spyOn(fileSystem, "readFile");

    expect(
      errorOf(await request("autonomi.upload", { handle, name: "renamed.txt" }))
    ).toStrictEqual({ code: "retained", message: RETAINED_MESSAGE });
    expect(reads).not.toHaveBeenCalled();
    expect(mockAsk).toHaveBeenCalledTimes(1);
    reads.mockRestore();
  });

  it("uploads a file of the OS the app holds a handle to, read by the OS, and keeps its address in its sync record", async () => {
    const { handles, request } = createHarness();
    const handle = handles.create(OS_FILE, { writable: false });
    const response = await request("autonomi.upload", {
      contentType: "Text/Plain",
      handle,
      name: "notes.txt",
    });

    expect(resultOf(response)).toStrictEqual({ address: ADDRESS, size: 21 });
    expect(storeItem()).toMatchObject({ path: OS_FILE, size: 21 });

    await waitFor(() => syncRecordOf(OS_FILE) !== undefined);

    expect(syncRecordOf(OS_FILE)).toMatchObject({
      address: ADDRESS,
      blake3: await blake3Hex(Buffer.from(OS_TEXT)),
      contentType: "text/plain",
      mtimeMs: OS_TIME,
      name: "notes.txt",
      path: OS_FILE,
      size: 21,
    });
    expect(mockBackUpAfterUploads).toHaveBeenCalledTimes(1);
  });

  it("uploads a file of a folder the user granted, by the handle the folder gave, and keeps its address", async () => {
    const { handles, request } = createHarness({
      folders: [OS_FOLDER],
      grants: { "autonomi.upload": true, "files.folder": true },
    });
    const handle = handles.create(OS_FILE, {
      folder: OS_FOLDER,
      writable: true,
    });
    const response = await request("autonomi.upload", {
      handle,
      name: "notes.txt",
    });

    expect(resultOf(response)).toStrictEqual({ address: ADDRESS, size: 21 });

    await waitFor(() => syncRecordOf(OS_FILE) !== undefined);

    expect(syncRecordOf(OS_FILE)).toMatchObject({
      address: ADDRESS,
      path: OS_FILE,
    });
  });

  it("uploads nothing by a folder's file handle once the folder is no longer granted", async () => {
    const { handles, request } = createHarness({
      grants: { "autonomi.upload": true, "files.folder": true },
    });
    const handle = handles.create(OS_FILE, {
      folder: OS_FOLDER,
      writable: true,
    });

    expect(
      errorOf(await request("autonomi.upload", { handle, name: "notes.txt" }))
        ?.code
    ).toBe("denied");
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("keeps no address with a file the OS cannot keep one with (inside an archive)", async () => {
    const { handles, request } = createHarness({ canKeepRecord: () => false });
    const handle = handles.create(OS_FILE, { writable: false });

    expect(
      resultOf(await request("autonomi.upload", { handle, name: "notes.txt" }))
    ).toMatchObject({ address: ADDRESS });

    await tick(20);

    expect(syncRecordOf(OS_FILE)).toBeUndefined();
    expect(mockClient.upload.mock.calls[0][1]).toMatchObject({
      contentType: "application/octet-stream",
    });
  });

  it.each([
    [
      "a file that changed while it was read",
      OS_FILE,
      (): void => {
        readInstead = "Other notes";
      },
      {
        code: "failed",
        message:
          "The file changed while it was being read, so nothing was uploaded.",
      },
    ],
    [
      "a file whose time changed while it was read",
      OS_FILE,
      (): void => {
        afterRead = (path) => osFiles.set(path, { text: OS_TEXT, time: 1 });
      },
      {
        code: "failed",
        message:
          "The file changed while it was being read, so nothing was uploaded.",
      },
    ],
    [
      "a file that grew as it was read",
      OS_FILE,
      (): void => {
        afterRead = (path) =>
          osFiles.set(path, { text: `${OS_TEXT}!`, time: OS_TIME });
      },
      {
        code: "failed",
        message:
          "The file changed while it was being read, so nothing was uploaded.",
      },
    ],
    [
      "a file that is no longer there",
      OS_FILE,
      (): void => {
        osFiles.clear();
      },
      { code: "not-found", message: "notes.txt does not exist" },
    ],
    [
      "a file that cannot be read",
      OS_FILE,
      (): void => {
        unreadable.add(OS_FILE);
      },
      { code: "not-found", message: "notes.txt could not be read" },
    ],
    [
      "a folder",
      OS_FOLDER,
      (): void => undefined,
      { code: "bad-request", message: "Documents is a folder" },
    ],
  ])("uploads nothing for %s", async (_label, path, arrange, error) => {
    const { handles, request } = createHarness();
    const handle = handles.create(path, { writable: false });

    arrange();

    expect(
      errorOf(await request("autonomi.upload", { handle, name: "notes.txt" }))
    ).toStrictEqual(error);
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("reads a file only through a handle the app holds, with the files permission", async () => {
    const unknown = createHarness();

    expect(
      errorOf(
        await unknown.request("autonomi.upload", {
          handle: "not-a-handle",
          name: "notes.txt",
        })
      )?.code
    ).toBe("not-found");

    const withoutFiles = createHarness({ grants: { "autonomi.upload": true } });
    const handle = withoutFiles.handles.create(OS_FILE, { writable: false });

    expect(
      errorOf(
        await withoutFiles.request("autonomi.upload", {
          handle,
          name: "notes.txt",
        })
      )
    ).toStrictEqual({
      code: "denied",
      message: 'autonomi.upload needs the "files" permission',
    });
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("uploads one file of an app at a time, its windows together: the next is busy until it ends", async () => {
    mockAsk.mockImplementationOnce(openUntilTakenBack);

    const first = createHarness();
    const second = createHarness();
    const id = first.sendRequest("autonomi.upload", upload({ requestId: "a" }));

    await waitFor(() => mockAsk.mock.calls.length === 1);

    expect(
      errorOf(await second.request("autonomi.upload", upload()))
    ).toStrictEqual({
      code: "busy",
      message: "an app may upload one file to the Autonomi network at a time",
    });

    await first.request("autonomi.cancel", { requestId: "a" });
    await first.responseTo(id);

    expect(
      resultOf(await second.request("autonomi.upload", upload()))
    ).toMatchObject({ address: ADDRESS });
  });

  it("denies uploads without the autonomi.upload permission, and has none without the OS's dialog", async () => {
    const denied = createHarness({ grants: { files: true } });

    expect(
      errorOf(await denied.request("autonomi.upload", upload()))
    ).toStrictEqual({
      code: "denied",
      message: 'autonomi.upload needs the "autonomi.upload" permission',
    });

    const without = createHarness({ withServices: false });

    expect(
      errorOf(await without.request("autonomi.upload", upload()))?.code
    ).toBe("unsupported");
    expect(mockLease).not.toHaveBeenCalled();
  });

  it.each([
    ["neither bytes nor a handle", { bytes: undefined }, "bad-request"],
    ["both bytes and a handle", { handle: "h" }, "bad-request"],
    ["bytes that are text", { bytes: "hello" }, "bad-request"],
    [
      "bytes as a list of numbers",
      { bytes: [104, 101, 108, 108] },
      "bad-request",
    ],
    ["no name", { name: undefined }, "bad-request"],
    ["a name that is a path to nowhere", { name: "../" }, "bad-request"],
    ["a type that is not a MIME type", { contentType: "text" }, "bad-request"],
    [
      "a type with parameters",
      { contentType: "text/plain; a=b" },
      "bad-request",
    ],
    ["fewer than 3 bytes", { bytes: textBytes("hi") }, "bad-request"],
    ["a bad requestId", { requestId: "a b" }, "bad-request"],
  ])("refuses an upload with %s", async (_label, extra, code) => {
    const { request } = createHarness();

    expect(errorOf(await request("autonomi.upload", upload(extra)))?.code).toBe(
      code
    );
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("refuses a file over the upload bound with its size", async () => {
    const { request } = createHarness({ limits: { autonomiUploadBytes: 10 } });

    expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual({
      code: "too-large",
      message:
        "This file is larger than 10 bytes, more than can be uploaded from here.",
      size: 15,
    });
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("declines the price on show and stops the upload when the app's window goes", async () => {
    mockAsk.mockImplementationOnce(openUntilTakenBack);

    const { host, sendRequest } = createHarness();

    sendRequest("autonomi.upload", upload());
    await waitFor(() => mockAsk.mock.calls.length === 1);
    host.dispose();
    await waitFor(() => storeItem()?.state === "cancelled");

    expect(mockAsk.mock.calls[0][1].aborted).toBe(true);
    expect(mockWalletPay).not.toHaveBeenCalled();
  });

  it("lets an upload agreed to finish after the app's window has gone, keeping its file's address", async () => {
    mockPlan = { pauses: ["storing"] };

    const { handles, host, sendRequest } = createHarness();
    const handle = handles.create(OS_FILE, { writable: false });

    sendRequest("autonomi.upload", { handle, name: "notes.txt" });
    await waitFor(() => mockWaiting.has("storing"));
    host.dispose();
    letGo("storing");
    await waitFor(() => syncRecordOf(OS_FILE) !== undefined);

    expect(storeItem()).toMatchObject({ address: ADDRESS, state: "uploaded" });
    expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
  });

  describe("a File or Blob the app sends", () => {
    it("is uploaded as it is, never read here, and answered with its size", async () => {
      const file = clip();
      const { request } = createHarness();
      const response = await request("autonomi.upload", {
        contentType: "video/mp4",
        file,
        name: "clip.mp4",
      });

      expect(mockClient.upload.mock.calls[0][0]).toBe(file);
      expect(mockClient.upload.mock.calls[0][1]).toMatchObject({
        contentType: "video/mp4",
        name: "clip.mp4",
      });
      expect(mockAsk).toHaveBeenCalledWith(
        expect.objectContaining({ name: "clip.mp4", size: file.size }),
        expect.any(AbortSignal)
      );
      expect(resultOf(response)).toStrictEqual({
        address: ADDRESS,
        size: file.size,
      });
    });

    it.each<[string, Record<string, unknown>]>([
      ["with bytes beside it", { bytes: textBytes() }],
      ["with a handle beside it", { handle: "h" }],
      ["that is not a File or a Blob", { file: "a video" }],
    ])("is refused %s", async (_case, extra) => {
      const { request } = createHarness();
      const response = await request("autonomi.upload", {
        file: clip(),
        name: "clip.mp4",
        ...extra,
      });

      expect(errorOf(response)?.code).toBe("bad-request");
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("is refused over the upload bound, with its size", async () => {
      const file = clip();
      const { request } = createHarness({ limits: { autonomiUploadBytes: 8 } });

      expect(
        errorOf(await request("autonomi.upload", { file, name: "clip.mp4" }))
      ).toMatchObject({ code: "too-large", size: file.size });
    });
  });

  describe("a large upload on a phone or tablet", () => {
    beforeEach(() => {
      mockDevice.largeOnPhone = true;
      mockCurrentUser = "";
    });

    it("is asked about first, before a wallet or a price: Cancel there ends it with nothing paid", async () => {
      const askLargeUpload = jest.fn(() => Promise.resolve(false));
      const { request } = createHarness({ askLargeUpload });

      expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual(
        CANCELLED
      );
      expect(askLargeUpload).toHaveBeenCalledWith(
        { appName: "Tube App", name: "notes.txt", size: 15 },
        expect.any(AbortSignal)
      );
      expect(mockConnectWallet).not.toHaveBeenCalled();
      expect(mockAsk).not.toHaveBeenCalled();
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("goes ahead after Upload anyway: the wallet, the price and the upload come after", async () => {
      const askLargeUpload = jest.fn(() => Promise.resolve(true));
      const { request } = createHarness({ askLargeUpload });
      const response = await request("autonomi.upload", upload());

      expect(resultOf(response)).toMatchObject({ address: ADDRESS });
      expect(askLargeUpload.mock.invocationCallOrder[0]).toBeLessThan(
        mockConnectWallet.mock.invocationCallOrder[0]
      );
      expect(mockAsk).toHaveBeenCalledTimes(1);
    });

    it("is not asked about on a computer, nor where the OS has no such question", async () => {
      const askLargeUpload = jest.fn(() => Promise.resolve(false));

      mockDevice.largeOnPhone = false;

      expect(
        resultOf(
          await createHarness({ askLargeUpload }).request(
            "autonomi.upload",
            upload()
          )
        )
      ).toMatchObject({ address: ADDRESS });
      expect(askLargeUpload).not.toHaveBeenCalled();

      mockDevice.largeOnPhone = true;

      expect(
        resultOf(await createHarness().request("autonomi.upload", upload()))
      ).toMatchObject({ address: ADDRESS });
    });

    it("takes the question back when the app cancels while it is on show", async () => {
      const askLargeUpload = jest.fn(
        (_question: LargeUploadQuestion, signal: AbortSignal) =>
          new Promise<boolean>((resolve) => {
            signal.addEventListener("abort", () => resolve(false), {
              once: true,
            });
          })
      );
      const { request, responseTo, sendRequest } = createHarness({
        askLargeUpload,
      });
      const id = sendRequest("autonomi.upload", upload({ requestId: "up-l" }));

      await waitFor(() => askLargeUpload.mock.calls.length === 1);
      await request("autonomi.cancel", { requestId: "up-l" });

      expect(errorOf(await responseTo(id))).toStrictEqual(CANCELLED);
      expect(askLargeUpload.mock.calls[0][1].aborted).toBe(true);
      expect(mockConnectWallet).not.toHaveBeenCalled();
    });
  });

  describe("a file of the OS uploaded before, as it is now", () => {
    const BEFORE = "d".repeat(64);
    const PUBLIC_BEFORE: UploadedFile = { address: BEFORE };
    const mockKept = jest.fn<undefined, [UploadOutcome]>();
    const recordAs = async (
      fields: Partial<Omit<SyncRecord, "address" | "dataMap">>,
      uploaded: UploadedFile = PUBLIC_BEFORE
    ): Promise<void> => {
      await recordUploaded({
        ...uploaded,
        blake3: await blake3Hex(Buffer.from(OS_TEXT)),
        contentType: "text/plain",
        mtimeMs: OS_TIME,
        name: "notes.txt",
        path: OS_FILE,
        size: 21,
        uploadedAt: 1,
        ...fields,
      });
    };
    const uploadByHandle = async (
      extra: Record<string, unknown> = {}
    ): Promise<BridgeResponse> => {
      const { handles, request } = createHarness({
        outcomes: { recordOutcome: mockKept },
      });
      const handle = handles.create(OS_FILE, { writable: false });

      return request("autonomi.upload", {
        handle,
        name: "notes.txt",
        ...extra,
      });
    };

    it("gets its address again at once, by its record's size and time: nothing read, asked or paid", async () => {
      await recordAs({});

      const reads = jest.spyOn(fileSystem, "readFile");

      expect(resultOf(await uploadByHandle())).toStrictEqual({
        address: BEFORE,
        known: true,
        size: 21,
      });
      expect(reads).not.toHaveBeenCalled();
      expect(mockAsk).not.toHaveBeenCalled();
      expect(mockLease).not.toHaveBeenCalled();
      reads.mockRestore();
    });

    it("gets it by the BLAKE3 of its bytes when only its time changed, the record taking the time", async () => {
      await recordAs({ mtimeMs: 5 });

      expect(resultOf(await uploadByHandle())).toStrictEqual({
        address: BEFORE,
        known: true,
        size: 21,
      });

      await waitFor(() => syncRecordOf(OS_FILE)?.mtimeMs === OS_TIME);

      expect(mockAsk).not.toHaveBeenCalled();
    });

    it("is uploaded as any file when its bytes are not those of its record", async () => {
      await recordAs({ blake3: "e".repeat(64), mtimeMs: 5 });

      expect(resultOf(await uploadByHandle())).toStrictEqual({
        address: ADDRESS,
        size: 21,
      });
      expect(mockAsk).toHaveBeenCalledTimes(1);
    });

    it("is uploaded as any file when its record is of another size", async () => {
      await recordAs({ size: 20 });

      expect(resultOf(await uploadByHandle())).toStrictEqual({
        address: ADDRESS,
        size: 21,
      });
    });

    it("waits for the records to be read at the page's start before deciding it was not uploaded before", async () => {
      await recordAs({});

      const text = mockFiles.get(AUTONOMI_SYNC_RECORDS) ?? "";
      const gate: { open?: () => void } = {};
      const opened = new Promise<void>((resolve) => {
        gate.open = resolve;
      });

      resetSyncRecords();
      setSyncStorage({
        exists: () => Promise.resolve(true),
        mkdirRecursive: () => Promise.resolve(),
        readFile: async () => {
          await opened;

          return Buffer.from(text);
        },
        updateFolder: () => Promise.resolve(),
        writeFile: () => Promise.resolve(true),
      });

      const loading = loadSyncRecords();
      const { handles, responseTo, sendRequest } = createHarness();
      const id = sendRequest("autonomi.upload", {
        handle: handles.create(OS_FILE, { writable: false }),
        name: "notes.txt",
      });

      await tick(30);

      const askedMeanwhile = mockAsk.mock.calls.length;

      gate.open?.();
      await loading;

      expect(askedMeanwhile).toBe(0);
      expect(resultOf(await responseTo(id))).toStrictEqual({
        address: BEFORE,
        known: true,
        size: 21,
      });
      expect(mockAsk).not.toHaveBeenCalled();
    });

    it("waits for the records a while at most, then uploads it as any file", async () => {
      await recordAs({});
      resetSyncRecords();

      const { handles, request } = createHarness({
        limits: { autonomiKnownWaitMs: 30 },
      });

      expect(
        resultOf(
          await request("autonomi.upload", {
            handle: handles.create(OS_FILE, { writable: false }),
            name: "notes.txt",
          })
        )
      ).toStrictEqual({ address: ADDRESS, size: 21 });
      expect(mockAsk).toHaveBeenCalledTimes(1);
    });

    it("keeps the address as the upload's outcome, for the app", async () => {
      await recordAs({});
      await uploadByHandle({ requestId: "up-k" });

      expect(mockKept).toHaveBeenCalledWith(
        expect.objectContaining({ address: BEFORE, requestId: "up-k" })
      );
    });

    it("is uploaded as any file, public, when its record is of a private upload: the app gets no key, and the record becomes the public upload's", async () => {
      await recordAs({}, { dataMap: DATA_MAP });

      expect(resultOf(await uploadByHandle())).toStrictEqual({
        address: ADDRESS,
        size: 21,
      });
      expect(mockAsk).toHaveBeenCalledTimes(1);
      expect(mockClient.upload.mock.calls[0]?.[1]).not.toHaveProperty(
        "visibility"
      );

      await waitFor(() => syncRecordOf(OS_FILE)?.address === ADDRESS);

      expect(syncRecordOf(OS_FILE)?.dataMap).toBeUndefined();
    });
  });

  it("uploads every file public, asking no visibility of the network: a private file's key is never an app's", async () => {
    const { request } = createHarness();

    expect(resultOf(await request("autonomi.upload", upload()))).toStrictEqual({
      address: ADDRESS,
      size: 15,
    });
    expect(mockClient.upload.mock.calls[0]?.[1]).not.toHaveProperty(
      "visibility"
    );
  });

  it("answers a failure, keeping no key, when the network ends an upload as a private file, which an app is never given", async () => {
    mockPlan.privateResult = true;

    const mockKept = jest.fn<undefined, [UploadOutcome]>();
    const { handles, request } = createHarness({
      outcomes: { recordOutcome: mockKept },
    });
    const response = await request("autonomi.upload", {
      handle: handles.create(OS_FILE, { writable: false }),
      name: "notes.txt",
      requestId: "up-p",
    });

    expect(errorOf(response)).toStrictEqual({
      code: "failed",
      message: PRIVATE_RESULT_TEXT,
    });
    expect(mockKept).toHaveBeenCalledWith(
      expect.objectContaining({
        failure: { code: "failed", message: PRIVATE_RESULT_TEXT },
        requestId: "up-p",
      })
    );
    expect(
      mockKept.mock.calls.every(([outcome]) => outcome.address === undefined)
    ).toBe(true);

    await tick(10);

    expect(syncRecordOf(OS_FILE)).toBeUndefined();
    expect(JSON.stringify(mockKept.mock.calls)).not.toContain(DATA_MAP);
  });

  describe("how an upload ended, kept for the app", () => {
    const mockRecord = jest.fn<undefined, [UploadOutcome]>();
    const recorded = (): UploadOutcome[] =>
      mockRecord.mock.calls.map(([outcome]) => outcome);

    it("keeps an upload's address under its requestId", async () => {
      const { request } = createHarness({
        outcomes: { recordOutcome: mockRecord },
      });

      await request("autonomi.upload", upload({ requestId: "up-1" }));

      const [kept] = recorded();

      expect(recorded()).toHaveLength(1);
      expect(kept).toStrictEqual({
        address: ADDRESS,
        at: kept.at,
        name: "notes.txt",
        requestId: "up-1",
        size: 15,
      });
      expect(Math.abs(Date.now() - kept.at)).toBeLessThan(60_000);
    });

    it("keeps why an upload was not made: cancelled at the price", async () => {
      mockAsk.mockResolvedValueOnce(false);

      const { request } = createHarness({
        outcomes: { recordOutcome: mockRecord },
      });

      await request("autonomi.upload", upload({ requestId: "up-2" }));

      expect(recorded()).toStrictEqual([
        expect.objectContaining({ failure: CANCELLED, requestId: "up-2" }),
      ]);
    });

    it("keeps the address of an upload agreed to that ends after its window has gone", async () => {
      mockPlan = { pauses: ["storing"] };

      const { host, sendRequest } = createHarness({
        outcomes: { recordOutcome: mockRecord },
      });

      sendRequest("autonomi.upload", upload({ requestId: "up-3" }));
      await waitFor(() => mockWaiting.has("storing"));
      host.dispose();
      letGo("storing");
      await waitFor(() => mockRecord.mock.calls.length > 0);

      expect(recorded()).toStrictEqual([
        expect.objectContaining({ address: ADDRESS, requestId: "up-3" }),
      ]);
    });

    it("keeps a paid upload kept for Resume as retained, then its address once resumed", async () => {
      mockPlan = {
        failAfterPayment: Object.assign(new Error("The node went away"), {
          code: "CONNECTION_FAILED",
        }),
      };

      const { request } = createHarness({
        outcomes: { recordOutcome: mockRecord },
      });

      await request("autonomi.upload", upload({ requestId: "up-4" }));
      resumeUpload(storeItem()?.id ?? "");
      await waitFor(() => mockRecord.mock.calls.length === 2);

      expect(recorded()).toStrictEqual([
        expect.objectContaining({
          failure: { code: "retained", message: RETAINED_MESSAGE },
          requestId: "up-4",
        }),
        expect.objectContaining({ address: ADDRESS, requestId: "up-4" }),
      ]);
    });

    it("keeps nothing for an upload that names no requestId", async () => {
      const { request } = createHarness({
        outcomes: { recordOutcome: mockRecord },
      });

      await request("autonomi.upload", upload());

      expect(mockRecord).not.toHaveBeenCalled();
    });

    it("gives the app its outcomes, and forgets one it acknowledges", async () => {
      const kept: UploadOutcome = {
        address: ADDRESS,
        at: 1,
        name: "notes.txt",
        requestId: "up-5",
        size: 15,
      };
      const acknowledge = jest.fn(() => Promise.resolve(true));
      const { request } = createHarness({
        outcomes: { acknowledge, outcomes: () => Promise.resolve([kept]) },
      });

      expect(resultOf(await request("autonomi.outcomes"))).toStrictEqual([
        kept,
      ]);
      expect(
        resultOf(await request("autonomi.ack", { requestId: "up-5" }))
      ).toBe(true);
      expect(acknowledge).toHaveBeenCalledWith("up-5");
      expect(errorOf(await request("autonomi.ack", {}))?.code).toBe(
        "bad-request"
      );
    });

    it("gives outcomes only to an app that may upload, and only where the OS keeps them", async () => {
      const outcomes = {
        acknowledge: () => Promise.resolve(true),
        outcomes: () => Promise.resolve([]),
      };
      const denied = createHarness({ grants: { files: true }, outcomes });
      const unkept = createHarness();

      expect(errorOf(await denied.request("autonomi.outcomes"))?.code).toBe(
        "denied"
      );
      expect(errorOf(await unkept.request("autonomi.outcomes"))?.code).toBe(
        "unsupported"
      );
    });
  });

  it("lets an upload's bytes take its message past the message cap, one such message at a time", async () => {
    mockAsk.mockImplementationOnce(openUntilTakenBack);

    const { callbacks, sendRequest } = createHarness({
      limits: { autonomiUploadBytes: 1000, maxMessageBytes: 256 },
    });
    const big = { ...upload(), bytes: textBytes("x".repeat(500)) };

    sendRequest("autonomi.upload", big);
    await waitFor(() => mockAsk.mock.calls.length === 1);

    expect(callbacks.terminate).not.toHaveBeenCalled();

    sendRequest("autonomi.upload", big);
    await waitFor(() => callbacks.terminate.mock.calls.length === 1);

    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");
  });

  it("lets the next upload's bytes past the cap once the last such message is answered", async () => {
    const { callbacks, request } = createHarness({
      limits: { autonomiUploadBytes: 1000, maxMessageBytes: 256 },
    });
    const big = { ...upload(), bytes: textBytes("x".repeat(500)) };

    expect(resultOf(await request("autonomi.upload", big))).toMatchObject({
      size: 500,
    });
    expect(resultOf(await request("autonomi.upload", big))).toMatchObject({
      size: 500,
    });
    expect(callbacks.terminate).not.toHaveBeenCalled();
  });

  it("lets an upload's File or Blob take its message past the cap, as its bytes do", async () => {
    const { callbacks, request } = createHarness({
      limits: { autonomiUploadBytes: 1000, maxMessageBytes: 256 },
    });
    const file = new Blob(["x".repeat(500)], { type: "video/mp4" });

    expect(
      resultOf(
        await request("autonomi.upload", {
          contentType: "video/mp4",
          file,
          name: "clip.mp4",
        })
      )
    ).toMatchObject({ size: 500 });
    expect(callbacks.terminate).not.toHaveBeenCalled();
  });

  it("lets no File or Blob past the cap for a method that takes its file as bytes", async () => {
    const { callbacks, sendRequest } = createHarness({
      limits: { autonomiUploadBytes: 1000, maxMessageBytes: 256 },
    });

    sendRequest("autonomi.pointer.create", {
      bytes: new Blob(["x".repeat(500)]),
      name: "catalog.json",
    });
    await waitFor(() => callbacks.terminate.mock.calls.length === 1);

    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");
  });

  it("allows no other message past the cap, even for an app that may upload", async () => {
    const { callbacks, sendRequest } = createHarness({
      limits: { autonomiUploadBytes: 1000, maxMessageBytes: 256 },
    });

    sendRequest("window.setTitle", { title: "x".repeat(200) });
    await waitFor(() => callbacks.terminate.mock.calls.length === 1);

    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");
  });

  it("allows no message past the cap for an app that may not upload", async () => {
    const { callbacks, sendRequest } = createHarness({
      grants: { files: true },
      limits: { autonomiUploadBytes: 1000, maxMessageBytes: 256 },
    });

    sendRequest("autonomi.upload", {
      ...upload(),
      bytes: textBytes("x".repeat(500)),
    });
    await waitFor(() => callbacks.terminate.mock.calls.length === 1);

    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");
  });

  it("takes the price back when the upload ends otherwise, its Cancel pressed in the Uploads window, and says nothing after", async () => {
    mockAsk.mockImplementationOnce(openUntilTakenBack);

    const { events, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.upload", upload({ requestId: "up-5" }));

    await waitFor(() => mockAsk.mock.calls.length === 1);
    cancelUpload(storeItem()?.id ?? "");

    expect(errorOf(await responseTo(id))).toStrictEqual(CANCELLED);
    expect(mockAsk.mock.calls[0][1].aborted).toBe(true);

    const said = events().length;

    await tick(20);

    expect(events()).toHaveLength(said);
  });

  it("never pays for an upload the app cancelled, even when the dialog answers Pay after", async () => {
    mockAsk.mockImplementationOnce(
      (_question, signal) =>
        new Promise((resolve) => {
          signal.addEventListener("abort", () => resolve(true), { once: true });
        })
    );

    const { request, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.upload", upload({ requestId: "up-6" }));

    await waitFor(() => mockAsk.mock.calls.length === 1);
    await request("autonomi.cancel", { requestId: "up-6" });

    expect(errorOf(await responseTo(id))).toStrictEqual(CANCELLED);
    expect(mockWalletPay).not.toHaveBeenCalled();
  });

  it("pays nothing when the OS's dialog could not ask", async () => {
    mockAsk.mockRejectedValueOnce(new Error("No window could open"));

    const { request } = createHarness();

    expect(errorOf(await request("autonomi.upload", upload()))).toStrictEqual(
      CANCELLED
    );
    expect(mockWalletPay).not.toHaveBeenCalled();
  });

  it("stops an upload the app cancels before its price, nothing paid", async () => {
    mockPlan = { pauses: ["quoting"] };

    const { request, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.upload", upload({ requestId: "up-7" }));

    await waitFor(() => mockWaiting.has("quoting"));
    await request("autonomi.cancel", { requestId: "up-7" });

    expect(errorOf(await responseTo(id))).toStrictEqual(CANCELLED);
    expect(mockAsk).not.toHaveBeenCalled();
    expect(storeItem()).toMatchObject({ state: "cancelled" });
  });

  it("stops waiting for the wallet when the app cancels, and uploads nothing", async () => {
    mockCurrentUser = "";
    mockConnectWallet.mockReturnValueOnce(
      new Promise(() => {
        // empty
      })
    );

    const { request, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.upload", upload({ requestId: "up-8" }));

    await waitFor(() => mockConnectWallet.mock.calls.length === 1);
    await request("autonomi.cancel", { requestId: "up-8" });

    expect(errorOf(await responseTo(id))).toStrictEqual(CANCELLED);
    expect(mockLease).not.toHaveBeenCalled();
  });

  it("refuses a file of the OS over 1 GB with its size, before reading it", async () => {
    const huge = `${OS_FOLDER}/huge.bin`;

    osFiles.set(huge, { size: 1_000_000_001, text: "", time: OS_TIME });

    const { handles, request } = createHarness();
    const handle = handles.create(huge, { writable: false });
    const read = jest.spyOn(fileSystem, "readFile");

    expect(
      errorOf(await request("autonomi.upload", { handle, name: "huge.bin" }))
    ).toStrictEqual({
      code: "too-large",
      message:
        "This file is larger than 1 GB, more than can be uploaded from here.",
      size: 1_000_000_001,
    });
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });
});
