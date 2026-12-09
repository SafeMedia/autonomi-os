import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as ProcessContext from "contexts/process";
import useAutonomiUploadFlow, {
  type AutonomiUploadFlow,
  CANCELLED_TEXT,
  CONNECT_WALLET_TEXT,
  CONNECTING_WALLET_TEXT,
  COPY_REFUSED_TEXT,
  DISCARDED_TEXT,
  LARGE_UPLOAD_QUESTION_TEXT,
  NOT_RECORDED_TEXT,
  PRIVATE_NOT_RECORDED_TEXT,
  RESUME_PAID_TEXT,
  STOPPED_PAID_TEXT,
} from "hooks/useAutonomiUploadFlow";
import { encodeDataMap } from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import type * as LargeUploads from "utils/apps/largeUploads";
import {
  answerUpload,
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
  pauses?: ("quoting" | "storing" | "wallet")[];
};
type Quote = AntSdk.VerifiedStorageQuote;

const USER = `0x${"5".repeat(40)}`;
const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const DATA_MAP = encodeDataMap({
  chunks: Uint8Array.from({ length: 68 }, (_, index) => index),
  kind: "embedded",
});
const DATA_MAP_TEXT = Buffer.from(DATA_MAP).toString("base64");
const TRANSACTION = `0x${"f".repeat(64)}`;
const SOURCE = "A test window";
const FILE = { contentType: "text/plain", name: "notes.txt" };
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

const mockOpen = jest.fn();
const mockFiles = new Map<string, string>();
const mockWriteFile = jest.fn((path: string, data: Buffer | string) => {
  mockFiles.set(path, data.toString());

  return Promise.resolve(true);
});
let mockCurrentUser: string;
const mockConnectWallet = jest.fn(() => Promise.resolve(USER));
const mockWalletRequest = jest.fn(({ method }: { method: string }) =>
  method === "eth_chainId"
    ? Promise.resolve("0xa4b1")
    : Promise.reject(new Error(`Not asked for: ${method}`))
);
let mockPlan: Plan;
const mockWaiting = new Map<string, () => void>();
const mockRelease = jest.fn();
const mockRecovery: FakeRecovery = {
  discard: jest.fn(() => Promise.resolve()),
  payments: [],
  pendingPayments: [],
  settled: Promise.resolve(),
};
const mockStored: string[] = [];
let mockAdapterOptions:
  | { getSigner: (network: AntSdk.PaymentNetwork) => Promise<unknown> }
  | undefined;
const mockWriteText = jest.fn((_text: string) => Promise.resolve());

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
    await mockPause("wallet", context.signal);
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
  options: AntSdk.UploadOptions,
  resume = false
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
  const waitFor = <T,>(promise: Promise<T>): Promise<T> =>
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
    if (resume && mockRecovery.payments.length > 0) {
      emit("Reusing a confirmed storage payment", "uploading");
    } else {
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
    }

    emit("Stored new record 1/2", "uploading");
    await mockPause("storing", options.signal);
    if (mockPlan.failAfterPayment) throw mockPlan.failAfterPayment;
    emit("Stored new record 2/2", "uploading");
    mockStored.push(FILE.name);

    return {
      file:
        options.visibility === "private"
          ? { dataMap: DATA_MAP, name: FILE.name }
          : { address: ADDRESS, name: FILE.name },
      paymentMode: "single",
      payments: [],
      records: 2,
      storageCostAtto: "300000000000000",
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
  resumeUpload: jest.fn((_recovery: unknown, options: AntSdk.UploadOptions) =>
    mockSdkUpload(options, true)
  ),
  upload: jest.fn((_input: Blob, options: AntSdk.UploadOptions) =>
    mockSdkUpload(options)
  ),
};
const mockLease = jest.fn(() =>
  Promise.resolve({
    client: mockClient,
    release: mockRelease,
    sdk: {
      createManualPaymentProvider: mockManualPayment,
      getBrowserCapabilities: () => ({
        operations: { uploadBlob: { available: true, missing: [] } },
      }),
    },
  })
);

const mockDevice = { largeOnPhone: false };

jest.mock<Partial<typeof LargeUploads>>("utils/apps/largeUploads", () => ({
  ...jest.requireActual<typeof LargeUploads>("utils/apps/largeUploads"),
  warnsOfLargeUpload: () => mockDevice.largeOnPhone,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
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

let container: HTMLDivElement;
let root: Root;
let mounted: boolean;
let flow: AutonomiUploadFlow;

const Window: FC = () => {
  const current = useAutonomiUploadFlow();

  useEffect(() => {
    flow = current;
  }, [current]);

  return <span hidden />;
};

const settle = async (): Promise<void> => {
  for (let round = 0; round < 8; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<Window />));
  mounted = true;
  await settle();
};

const closeWindow = (): void => {
  act(() => root.unmount());
  mounted = false;
};

const press = async (action: () => unknown): Promise<void> => {
  act(() => {
    action();
  });
  await settle();
};

const letGo = async (name: string): Promise<void> => {
  const resume = mockWaiting.get(name);

  if (!resume) throw new Error(`The upload does not wait at ${name}`);

  mockWaiting.delete(name);
  act(() => resume());
  await settle();
};

const onUploaded = jest.fn();

const startUpload = async (plan: Plan = {}): Promise<void> => {
  mockPlan = plan;
  await render();
  await press(() =>
    flow.start(new Blob(["hello"], { type: "text/plain" }), FILE, SOURCE, {
      onUploaded,
    })
  );
};

const uploadAndPay = async (plan: Plan = {}): Promise<void> => {
  await startUpload(plan);
  await press(() => flow.pay());
};

const uploadPrivatelyAndPay = async (): Promise<void> => {
  mockPlan = {};
  await render();
  await press(() =>
    flow.start(
      new Blob(["hello"], { type: "text/plain" }),
      { ...FILE, visibility: "private" },
      SOURCE,
      { onUploaded }
    )
  );
  await press(() => flow.pay());
};

const holdPaidUpload = async (): Promise<void> => {
  await uploadAndPay({ pauses: ["storing"] });
  await press(() => flow.cancel());
};

const storeItem = (): undefined | UploadItem =>
  uploadsSnapshot().current[0] ?? uploadsSnapshot().earlier[0];

const question = (): {
  answer: (yes: boolean) => void;
  large?: boolean;
  name: string;
  signal: AbortSignal;
} =>
  (
    mockOpen.mock.calls.at(-1) as [
      string,
      {
        autonomiPrice: {
          answer: (yes: boolean) => void;
          large?: boolean;
          name: string;
          signal: AbortSignal;
        };
      },
    ]
  )[1].autonomiPrice;

describe("the shared upload flow of a window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockCurrentUser = USER;
    mockPlan = {};
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: mockWriteText },
    });
    setUploadsStorage({
      exists: (path) => Promise.resolve(mockFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        Promise.resolve(Buffer.from(mockFiles.get(path) ?? "")),
      updateFolder: () => Promise.resolve(),
      writeFile: mockWriteFile,
    });
  });

  afterEach(async () => {
    if (mounted) closeWindow();
    await settle();
    container.remove();
    mockFiles.clear();
    mockStored.length = 0;
    mockWaiting.clear();
    mockRecovery.payments.length = 0;
    mockAdapterOptions = undefined;
    mockDevice.largeOnPhone = false;
    resetUploads();
    sessionStorage.clear();
    jest.clearAllMocks();
  });

  describe("a large upload on a phone or tablet", () => {
    beforeEach(() => {
      mockDevice.largeOnPhone = true;
      mockCurrentUser = "";
    });

    it("is asked about first, in the OS's dialog, before the wallet: Cancel there ends it with nothing paid", async () => {
      await startUpload();

      expect(flow.status).toStrictEqual({
        cancellable: false,
        state: "uploading",
        text: LARGE_UPLOAD_QUESTION_TEXT,
      });
      expect(question()).toMatchObject({
        appName: SOURCE,
        large: true,
        name: "notes.txt",
        size: 5,
      });
      expect(mockConnectWallet).not.toHaveBeenCalled();

      await press(() => question().answer(false));

      expect([flow.status, flow.busy]).toStrictEqual([
        { state: "cancelled", text: CANCELLED_TEXT },
        false,
      ]);
      expect([
        mockConnectWallet.mock.calls.length,
        mockLease.mock.calls.length,
      ]).toStrictEqual([0, 0]);
    });

    it("goes on to the wallet and the price after Upload anyway", async () => {
      await startUpload();
      await press(() => question().answer(true));

      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
      expect(flow.status.state).toBe("awaitingConfirmation");
    });

    it("takes the question back when the window closes on it", async () => {
      await startUpload();
      closeWindow();
      await settle();

      expect(question().signal.aborted).toBe(true);
      expect(mockConnectWallet).not.toHaveBeenCalled();
    });

    it("is not asked about on a computer", async () => {
      mockDevice.largeOnPhone = false;
      await startUpload();

      expect(mockOpen).not.toHaveBeenCalled();
      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
    });
  });

  describe("starting", () => {
    it("is idle, nothing busy or held, before anything is asked", async () => {
      await render();

      expect(flow.status).toStrictEqual({ state: "idle" });
      expect(flow.busy).toBe(false);
      expect(flow.held).toBe(false);
    });

    it("connects a wallet first when none is, with no Cancel meanwhile", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockReturnValueOnce(
        new Promise(() => {
          // empty
        })
      );
      await startUpload();

      expect(flow.status).toStrictEqual({
        state: "connectingWallet",
        text: CONNECTING_WALLET_TEXT,
      });
      expect(flow.busy).toBe(true);
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("goes on to the price once the wallet is connected", async () => {
      mockCurrentUser = "";
      await startUpload();

      expect(mockConnectWallet.mock.invocationCallOrder[0]).toBeLessThan(
        mockLease.mock.invocationCallOrder[0]
      );
      expect(flow.status.state).toBe("awaitingConfirmation");
    });

    it("starts nothing when the window closed while the wallet asked to connect", async () => {
      const wallet: { answer?: (user: string) => void } = {};

      mockCurrentUser = "";
      mockConnectWallet.mockReturnValueOnce(
        new Promise((resolve) => {
          wallet.answer = resolve;
        })
      );
      await startUpload();
      closeWindow();
      await press(() => wallet.answer?.(USER));

      expect(mockLease).not.toHaveBeenCalled();
      expect(mockClient.upload).not.toHaveBeenCalled();
      expect(uploadsSnapshot().current).toStrictEqual([]);
      expect(uploadsSnapshot().earlier).toStrictEqual([]);
    });

    it("asks nothing of the wallet or the network under Connections set to none, and says why", async () => {
      mockCurrentUser = "";
      loadSettings({ connections: "none" });

      try {
        await startUpload();

        expect(flow.status).toStrictEqual({
          state: "failed",
          text: AUTONOMI_OFF_TEXT,
        });
        expect(flow.busy).toBe(false);
        expect(mockConnectWallet).not.toHaveBeenCalled();
        expect(mockLease).not.toHaveBeenCalled();
        expect(uploadsSnapshot().current).toStrictEqual([]);
      } finally {
        act(() => resetSettings());
      }
    });

    it("uploads nothing when no wallet is connected, and says why", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockRejectedValueOnce(
        new Error("The connection request was rejected.", {
          cause: { code: 4001 },
        })
      );
      await startUpload();

      expect(flow.status).toStrictEqual({
        state: "failed",
        text: CONNECT_WALLET_TEXT,
      });
      expect(flow.busy).toBe(false);
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("uploads the file given, by its name and type, as the source's item in the uploads store", async () => {
      await startUpload();

      expect(mockClient.upload.mock.calls[0][1]).toMatchObject(FILE);
      expect(storeItem()).toMatchObject({
        name: FILE.name,
        size: 5,
        source: SOURCE,
        state: "awaitingConfirmation",
      });
    });

    it("starts nothing more while an upload runs", async () => {
      await startUpload();
      await press(() =>
        flow.start(new Blob(["again"]), FILE, SOURCE, { onUploaded })
      );

      expect(mockClient.upload).toHaveBeenCalledTimes(1);
      expect(uploadsSnapshot().current).toHaveLength(1);
    });
  });

  describe("the price", () => {
    it("is on show before the wallet is asked for anything", async () => {
      await startUpload();

      expect(flow.status).toStrictEqual({
        cost: { atto: "300000000000000", text: "0.0003 ANT" },
        state: "awaitingConfirmation",
      });
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
    });

    it("declined pays nothing and uploads nothing", async () => {
      await startUpload();
      await press(() => flow.decline());

      expect(flow.status).toStrictEqual({
        state: "cancelled",
        text: CANCELLED_TEXT,
      });
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
      expect(mockRelease).toHaveBeenCalledTimes(1);
    });

    it("agreed has the wallet pay it, and the file is uploaded", async () => {
      await uploadAndPay();

      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(mockStored).toStrictEqual([FILE.name]);
      expect(flow.status).toStrictEqual({
        address: ADDRESS,
        copied: false,
        note: undefined,
        state: "uploaded",
      });
      expect(flow.busy).toBe(false);
    });

    it("is offered on the upload's row too, whose Pay pays it as the window's would: the file is uploaded", async () => {
      await startUpload();

      const item = storeItem();

      await press(() => answerUpload(item?.id ?? "", true));

      expect([
        item?.answerable,
        mockWalletPay.mock.calls.length,
        mockStored,
        flow.status.state,
      ]).toStrictEqual([true, 1, [FILE.name], "uploaded"]);
    });

    it("paid on the upload's row, lets the upload finish once the window closes", async () => {
      await startUpload({ pauses: ["storing"] });
      await press(() => answerUpload(storeItem()?.id ?? "", true));
      closeWindow();
      await letGo("storing");

      expect([mockStored, storeItem()?.state]).toStrictEqual([
        [FILE.name],
        "uploaded",
      ]);
    });

    it("declined on the upload's row pays nothing and uploads nothing", async () => {
      await startUpload();
      await press(() => answerUpload(storeItem()?.id ?? "", false));

      expect([
        flow.status,
        mockWalletPay.mock.calls.length,
        mockStored,
      ]).toStrictEqual([{ state: "cancelled", text: CANCELLED_TEXT }, 0, []]);
    });

    it("is declined when the window closes on it: nothing is paid", async () => {
      await startUpload();
      closeWindow();
      await settle();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
      expect(storeItem()?.state).toBe("cancelled");
    });
  });

  describe("an upload under way", () => {
    it("says each step, with Cancel while it can stop it", async () => {
      await uploadAndPay({ pauses: ["wallet", "storing"] });

      expect(flow.status).toStrictEqual({
        cancellable: true,
        state: "uploading",
        text: "Approve the payment in your wallet…",
      });

      await letGo("wallet");

      expect(flow.status).toStrictEqual({
        cancellable: true,
        state: "uploading",
        text: "Uploading: 1 of 2 records stored…",
      });
    });

    it("gives the records stored of the total, from its item in the uploads store", async () => {
      await uploadAndPay({ pauses: ["storing"] });

      expect(flow.progress).toStrictEqual({ done: 1, total: 2 });

      await letGo("storing");

      expect(flow.progress).toBeUndefined();
    });

    it("stops with Cancel before the payment, nothing paid", async () => {
      await startUpload({ pauses: ["quoting"] });
      await press(() => flow.cancel());

      expect(flow.status).toStrictEqual({
        state: "cancelled",
        text: CANCELLED_TEXT,
      });
      expect(mockWalletPay).not.toHaveBeenCalled();
    });
  });

  describe("once uploaded", () => {
    it("does what the window asked with the address", async () => {
      await uploadAndPay();

      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({ address: ADDRESS });
    });

    it("uploads a private file when told, and tells where it is read from by its DataMap", async () => {
      await uploadPrivatelyAndPay();

      expect(mockClient.upload.mock.calls[0][1]).toMatchObject({
        visibility: "private",
      });
      expect(flow.status).toStrictEqual({
        copied: false,
        dataMap: DATA_MAP_TEXT,
        note: undefined,
        state: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledWith({ dataMap: DATA_MAP_TEXT });
      expect(storeItem()).toMatchObject({ private: true, state: "uploaded" });
    });

    it("copies and opens nothing for a private file, which has no address", async () => {
      await uploadPrivatelyAndPay();
      await press(() => flow.copyAddress());
      await press(() => flow.openInBrowser());

      expect(mockWriteText).not.toHaveBeenCalled();
      expect(mockOpen).not.toHaveBeenCalled();
      expect(flow.status).toMatchObject({ copied: false, state: "uploaded" });
    });

    it("notes when a private upload could not be added to the uploads record, with no address to keep", async () => {
      mockWriteFile.mockRejectedValueOnce(new Error("The storage is full"));
      await uploadPrivatelyAndPay();

      expect(flow.status).toMatchObject({
        dataMap: DATA_MAP_TEXT,
        note: PRIVATE_NOT_RECORDED_TEXT,
      });
    });

    it("does it even when the window closed once the upload was paid for", async () => {
      await uploadAndPay({ pauses: ["storing"] });
      closeWindow();
      await letGo("storing");

      expect(mockStored).toStrictEqual([FILE.name]);
      expect(onUploaded).toHaveBeenCalledWith({ address: ADDRESS });
    });

    it("copies the address, or says copying was refused", async () => {
      await uploadAndPay();
      await press(() => flow.copyAddress());

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(flow.status).toMatchObject({ copied: true, state: "uploaded" });

      mockWriteText.mockRejectedValueOnce(new Error("NotAllowedError"));
      await press(() => flow.copyAddress());

      expect(flow.status).toMatchObject({ note: COPY_REFUSED_TEXT });
    });

    it("opens the address in the Autonomi Browser", async () => {
      await uploadAndPay();
      await press(() => flow.openInBrowser());

      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
        url: ADDRESS,
      });
    });

    it("notes when the address could not be added to the uploads record", async () => {
      mockWriteFile.mockRejectedValueOnce(new Error("The storage is full"));
      await uploadAndPay();

      expect(flow.status).toMatchObject({
        address: ADDRESS,
        note: NOT_RECORDED_TEXT,
      });
    });

    it("is cleared by reset, which leaves an upload under way alone", async () => {
      await uploadAndPay();
      await press(() => flow.reset());

      expect(flow.status).toStrictEqual({ state: "idle" });

      await press(() => flow.start(new Blob(["more"]), FILE, SOURCE));
      await press(() => flow.reset());

      expect(flow.status.state).toBe("awaitingConfirmation");
    });
  });

  describe("a paid upload that stopped", () => {
    it("is held for Resume or Discard when stopped with Cancel", async () => {
      await holdPaidUpload();

      expect(flow.status).toStrictEqual({
        state: "retained",
        text: STOPPED_PAID_TEXT,
      });
      expect(flow.held).toBe(true);
      expect(flow.busy).toBe(false);
      expect(mockRecovery.discard).not.toHaveBeenCalled();
    });

    it("is held with the network's reason when it fails after the payment", async () => {
      await uploadAndPay({
        failAfterPayment: Object.assign(
          new Error("File upload failed: no peers"),
          { code: "UPLOAD_FAILED" }
        ),
      });

      expect(flow.status).toStrictEqual({
        state: "retained",
        text: `The upload failed: no peers. ${RESUME_PAID_TEXT}`,
      });
    });

    it("finishes with Resume, with that payment, and its address is acted on", async () => {
      await holdPaidUpload();
      mockPlan = {};
      await press(() => flow.resume());

      expect(mockClient.resumeUpload.mock.calls[0][0]).toBe(mockRecovery);
      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(flow.status).toMatchObject({
        address: ADDRESS,
        state: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledWith({ address: ADDRESS });
    });

    it("is resumed through the window from the Uploads window", async () => {
      await holdPaidUpload();
      mockPlan = {};
      await press(() => resumeUpload(storeItem()?.id ?? ""));

      expect(flow.status).toMatchObject({
        address: ADDRESS,
        state: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({ address: ADDRESS });
    });

    it("has its address acted on once, Resumed in the window", async () => {
      await holdPaidUpload();
      mockPlan = {};
      await press(() => flow.resume());

      expect(onUploaded).toHaveBeenCalledTimes(1);
    });

    it("stopped, then the window closed: the Uploads window's Resume still acts on its address", async () => {
      await holdPaidUpload();
      closeWindow();
      mockPlan = {};
      await press(() => resumeUpload(storeItem()?.id ?? ""));

      expect(storeItem()).toMatchObject({
        address: ADDRESS,
        state: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({ address: ADDRESS });
    });

    it("failed after the window closed: the Uploads window's Resume still acts on its address", async () => {
      await uploadAndPay({
        failAfterPayment: Object.assign(
          new Error("File upload failed: no peers"),
          { code: "UPLOAD_FAILED" }
        ),
        pauses: ["storing"],
      });
      closeWindow();
      await letGo("storing");

      expect(storeItem()?.state).toBe("retained");

      mockPlan = {};
      await press(() => resumeUpload(storeItem()?.id ?? ""));

      expect(storeItem()).toMatchObject({
        address: ADDRESS,
        state: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledTimes(1);
    });

    it("is let go with Discard, its payment not refunded", async () => {
      await holdPaidUpload();
      await press(() => flow.discard());

      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(flow.status).toStrictEqual({
        state: "cancelled",
        text: DISCARDED_TEXT,
      });
      expect(flow.held).toBe(false);
    });

    it("keeps a new upload waiting until it is resumed or discarded", async () => {
      await holdPaidUpload();
      await press(() => flow.start(new Blob(["new"]), FILE, SOURCE));

      expect(mockClient.upload).toHaveBeenCalledTimes(1);
      expect(flow.status.state).toBe("retained");
    });

    it("stays in the uploads store when the window closes", async () => {
      await holdPaidUpload();
      closeWindow();
      await settle();

      expect(storeItem()?.state).toBe("retained");
      expect(mockRecovery.discard).not.toHaveBeenCalled();
    });
  });
});
