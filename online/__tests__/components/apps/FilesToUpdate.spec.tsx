import { readFileSync } from "fs";
import { basename, join } from "path";
import { blake3 } from "@noble/hashes/blake3";
import { bytesToHex } from "@noble/hashes/utils";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  EMPTY_FILE_TEXT,
  PUBLIC_NOTE,
} from "components/apps/AutonomiAddFile/functions";
import FilesToUpdate, {
  BACK_LABEL,
  BACK_TO_LIST_LABEL,
  EMPTY_TEXT,
  FIND_LABEL,
  GROUP_PRIVATE_LABEL,
  groupHeading,
  INTRO_TEXT,
  LEFT_OUT_TEXT,
  LOOKING_TEXT,
  NEXT_LABEL,
  noMatchText,
  notListedNote,
  notListedText,
  PAGE_SIZE,
  pageText,
  PREVIOUS_LABEL,
  PRIVATE_BEFORE_TEXT,
  PRIVATE_FILES_LABEL,
  PRIVATE_FILES_TEXT,
  PUT_ALL_BACK_LABEL,
  REMOVE_SELECTED_LABEL,
  REMOVED_EMPTY_TEXT,
  removedFilesLabel,
  removedText,
  removeLabel,
  SNAPSHOT_EMPTY_TEXT,
  SNAPSHOT_INTRO_TEXT,
  SNAPSHOT_NOT_SAVED_TEXT,
  SNAPSHOT_PRIVATE_NOTE,
  SNAPSHOT_SAVE_LABEL,
  SNAPSHOT_UPLOAD_ALL_LABEL,
  SNAPSHOT_UPLOAD_SELECTED_LABEL,
  STATE_TEXTS,
  UNDO_LABEL,
} from "components/apps/FilesToUpdate";
import type * as BackUpAfterUploadsModule from "components/apps/FilesToUpdate/backUpAfterUploads";
import {
  DECLINED_TEXT,
  FILES_TO_UPDATE_SOURCE,
  MIXED_FILES_NOTE,
  NOT_STARTED_TEXT,
  PRIVATE_FILE_NOTE,
  PRIVATE_FILES_NOTE,
  PUBLIC_ALREADY_TEXT,
  PUBLIC_FILES_NOTE,
  questionNote,
  REASK_NOTE,
  RESUME_IN_UPLOADS_TEXT,
  runBatch,
  STOPPED_TEXT,
  UPLOADING_ELSEWHERE_TEXT,
} from "components/apps/FilesToUpdate/batch";
import {
  chooseInFilesToUpdate,
  takeFilesToChoose,
} from "components/apps/FilesToUpdate/filesToChoose";
import type * as UseOpenUploadsModule from "components/apps/Uploads/useOpenUploads";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import {
  CANCELLED_TEXT,
  CONNECT_WALLET_TEXT,
} from "hooks/useAutonomiUploadFlow";
import { BACK_UP_NOW_LABEL } from "hooks/useListBackup";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { CHUNK_RECORD_LENGTH, encodeDataMap } from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { UNREACHABLE_TEXT } from "utils/apps/autonomiUpload";
import type * as BackUpListModule from "utils/apps/backUpList";
import { type ListBackupSnapshot } from "utils/apps/backUpList";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  subscribeSync,
  syncRecordOf,
} from "utils/apps/fileSync";
import type * as PendingSync from "utils/apps/pendingSync";
import { type PendingFile, type PendingSnapshot } from "utils/apps/pendingSync";
import { privateUploadOf } from "utils/apps/uploadedFile";
import {
  discardUpload,
  resetUploads,
  resumeUpload,
  setUploadsStorage,
  startTrackedUpload,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";


type FakeRecovery = {
  discard: jest.Mock<Promise<void>, []>;
  name: string;
  payments: { receipt: { totalAmount: string; transactionHash: string } }[];
  pendingPayments: unknown[];
  settled: Promise<void>;
  visibility?: AntSdk.UploadVisibility;
};

const USER = `0x${"5".repeat(40)}`;
const TRANSACTION = `0x${"f".repeat(64)}`;
const DESKTOP = "/Users/Public/Desktop";
const DOCS = "/Users/Public/Documents";
const NOTES = `${DESKTOP}/notes.txt`;
const REPORT = `${DOCS}/report.pdf`;
const A = `${DOCS}/a.txt`;
const B = `${DOCS}/b.txt`;
const C = `${DOCS}/c.txt`;
const PRICE = "300000000000000";
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42_161,
  paymentTokenAddress: `0x${"1".repeat(40)}`,
  paymentVaultAddress: `0x${"2".repeat(40)}`,
};

const addressOf = (name: string): string =>
  bytesToHex(blake3(new Uint8Array(Buffer.from(name))));

const dataMapOf = (name: string): Uint8Array =>
  encodeDataMap({
    chunks: Uint8Array.from(Buffer.alloc(CHUNK_RECORD_LENGTH, name)),
    kind: "embedded",
  });

const dataMapTextOf = (name: string): string =>
  privateUploadOf(dataMapOf(name)).dataMap;

const mockProcess: { snapshot?: boolean; url?: string } = {};
const mockOpen = jest.fn();
const mockSetUrl = jest.fn();
const mockArgument = jest.fn<void, [id: string, name: string, value: unknown]>(
  (_id, name, value) => {
    if (name === "snapshot") mockProcess.snapshot = Boolean(value);
  }
);
const mockOpenUploads = jest.fn();
const mockStartListBackup = jest.fn<void, [startedBy: string]>();
const mockBackupStore: {
  listeners: Set<() => void>;
  state: ListBackupSnapshot;
} = {
  listeners: new Set(),
  state: { agreed: false, backups: {}, running: false },
};
const mockFiles = new Map<string, { bytes: Buffer; mtimeMs: number }>();
const mockClock = { now: 1_760_000_000_000 };
const mockListeners = new Set<() => void>();
let mockPending: PendingSnapshot;
const mockLookAgainAt = jest.fn();
const mockRestorePending = jest.fn();
const mockScanPendingFiles = jest.fn(() => Promise.resolve());
let mockCurrentUser: string;
const mockConnectWallet = jest.fn(() => Promise.resolve(USER));
const mockPrices = new Map<string, string[]>();
const mockFailing = new Map<string, "afterPayment" | "unreachable">();
const mockPauses = new Set<string>();
const mockWaiting = new Map<string, () => void>();
const mockPayments: string[] = [];
const mockStored: string[] = [];
const mockUploadCalls: string[] = [];
let mockAdapterOptions:
  | { getSigner: (network: AntSdk.PaymentNetwork) => Promise<unknown> }
  | undefined;

const mockPublishPending = (next: Partial<PendingSnapshot>): void => {
  mockPending = { ...mockPending, ...next };
  mockListeners.forEach((listener) => listener());
};

const mockPublishBackup = (next: Partial<ListBackupSnapshot>): void => {
  mockBackupStore.state = { ...mockBackupStore.state, ...next };
  mockBackupStore.listeners.forEach((listener) => listener());
};

const mockStat = jest.fn((path: string) => {
  const file = mockFiles.get(path);

  return Promise.resolve({
    isDirectory: () => false,
    isFile: () => true,
    mtimeMs: file?.mtimeMs ?? 0,
    size: file ? file.bytes.length : -1,
  });
});
const mockReadFile = jest.fn((path: string) =>
  Promise.resolve(mockFiles.get(path)?.bytes ?? Buffer.from(""))
);

const mockPause = (name: string, signal?: AbortSignal): Promise<void> =>
  mockPauses.has(name)
    ? new Promise<void>((resolve, reject) => {
        mockWaiting.set(name, resolve);
        signal?.addEventListener(
          "abort",
          () => reject(signal.reason as Error),
          { once: true }
        );
      })
    : Promise.resolve();

const mockPriceOf = (name: string): string => {
  const prices = mockPrices.get(name) ?? [];

  return (prices.length > 1 ? prices.shift() : prices[0]) ?? PRICE;
};

const mockWalletPay = jest.fn(
  async (
    network: AntSdk.PaymentNetwork,
    quotes: readonly AntSdk.VerifiedStorageQuote[],
    context: AntSdk.PaymentContext
  ): Promise<AntSdk.PaymentReceipt> => {
    await mockAdapterOptions?.getSigner(network);
    context.submitted({} as AntSdk.PaymentSubmission);

    const totalAmount = quotes
      .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
      .toString();

    mockPayments.push(totalAmount);

    return { totalAmount, transactionHash: TRANSACTION };
  }
);

const mockManualPayment = ({
  onRequest,
  payment,
}: AntSdk.ManualPaymentOptions): AntSdk.PaymentProvider => ({
  pay: (network, quotes, context) =>
    new Promise((resolve, reject) => {
      if (quotes.length === 0) {
        resolve({ totalAmount: "0" });
        return;
      }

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
  const name = String(options.name);
  const recovery: FakeRecovery = {
    discard: jest.fn(() => Promise.resolve()),
    name,
    payments: [],
    pendingPayments: [],
    settled: Promise.resolve(),
    visibility: options.visibility,
  };
  const emit = (message: string, phase: AntSdk.ProgressPhase): void =>
    options.onProgress?.({
      message,
      operation: "upload",
      operationId: `op-${name}`,
      phase,
      status: "running",
    });
  const context: AntSdk.PaymentContext = {
    report: (message, details) => emit(message, details?.phase ?? "payment"),
    signal: options.signal,
    submitted: () => options.onPaymentSubmitted?.({} as AntSdk.PendingPayment),
  };

  mockUploadCalls.push(name);

  try {
    emit("Quoted record 1/2", "preparing");
    await mockPause(`quote:${name}`, options.signal);
    if (mockFailing.get(name) === "unreachable") {
      throw Object.assign(new Error("connection failed"), {
        code: "CONNECTION_FAILED",
      });
    }
    emit("Waiting for storage payment", "payment");

    const price = mockPriceOf(name);
    const quotes =
      price === "stored"
        ? []
        : [
            {
              amount: price,
              quote: {},
              quoteHash: "0".repeat(64),
              rewardsAddress: `0x${"3".repeat(40)}`,
            },
          ];
    const receipt = await (options.payment?.pay(NETWORK, quotes, context) ??
      Promise.reject(new Error("No payment provider")));

    recovery.payments.push({
      receipt: {
        totalAmount: receipt.totalAmount,
        transactionHash: TRANSACTION,
      },
    });
    emit("Stored new record 1/2", "uploading");
    await mockPause(`store:${name}`, options.signal);
    if (mockFailing.get(name) === "afterPayment") {
      throw Object.assign(new Error("the nodes went away"), {
        code: "STORE_FAILED",
      });
    }
    emit("Stored new record 2/2", "uploading");
    mockStored.push(name);

    return {
      file:
        options.visibility === "private"
          ? { dataMap: dataMapOf(name), name }
          : { address: addressOf(name), name },
      paymentMode: "single",
      payments: [],
      records: 2,
      storageCostAtto: receipt.totalAmount,
    } as unknown as AntSdk.UploadResult;
  } catch (error) {
    const cancelled = Boolean(options.signal?.aborted);

    options.onProgress?.({
      error,
      message: "",
      operation: "upload",
      operationId: `op-${name}`,
      phase: "uploading",
      recovery: recovery as unknown as AntSdk.UploadRecovery,
      status: cancelled ? "cancelled" : "failed",
    });

    if (cancelled) throw error;

    throw Object.assign(new Error((error as Error).message, { cause: error }), {
      code: (error as { code?: string }).code ?? "PAYMENT_FAILED",
      name: "UploadError",
      recovery,
    });
  }
};

const mockSdkResume = async (
  { name, visibility }: FakeRecovery,
  options: AntSdk.UploadOptions
): Promise<AntSdk.UploadResult> => {
  options.onProgress?.({
    message: "Reusing a confirmed storage payment",
    operation: "upload",
    operationId: `op-${name}`,
    phase: "uploading",
    status: "running",
  });
  await mockPause(`resume:${name}`, options.signal);
  mockStored.push(name);

  return {
    file:
      visibility === "private"
        ? { dataMap: dataMapOf(name), name }
        : { address: addressOf(name), name },
    paymentMode: "single",
    payments: [],
    records: 2,
    storageCostAtto: "0",
  } as unknown as AntSdk.UploadResult;
};

const mockClient = {
  resumeUpload: jest.fn(
    (recovery: FakeRecovery, options: AntSdk.UploadOptions) =>
      mockSdkResume(recovery, options)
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

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    mockProcess as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      argument: mockArgument,
      open: mockOpen,
      url: mockSetUrl,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof BackUpListModule>>("utils/apps/backUpList", () => ({
  ...jest.requireActual<typeof BackUpListModule>("utils/apps/backUpList"),
  listBackupSnapshot: () => mockBackupStore.state,
  serverListBackupSnapshot: () => mockBackupStore.state,
  startListBackup: (startedBy: string) => mockStartListBackup(startedBy),
  subscribeListBackup: (listener: () => void) => {
    mockBackupStore.listeners.add(listener);

    return () => {
      mockBackupStore.listeners.delete(listener);
    };
  },
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: mockReadFile,
      stat: mockStat,
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
const mockBackupSaw: (string | undefined)[][] = [];

jest.mock<Partial<typeof BackUpAfterUploadsModule>>(
  "components/apps/FilesToUpdate/backUpAfterUploads",
  () => ({
    backUpAfterUploads: () => {
      mockBackupSaw.push(
        [NOTES, REPORT].map((path) => syncRecordOf(path)?.address)
      );
    },
  })
);
jest.mock<Partial<typeof PendingSync>>("utils/apps/pendingSync", () => {
  const { changedFilesOf, sameFiles } = jest.requireActual<typeof PendingSync>(
    "utils/apps/pendingSync"
  );

  return {
    changedFilesOf,
    lookAgainAt: (path: string) => {
      mockLookAgainAt(path);
    },
    pendingFileOf: (path: string) =>
      mockPending.files.find((file) => file.path === path),
    pendingSettled: () => Promise.resolve(),
    pendingSnapshot: () => mockPending,
    removeFromPending: (paths: readonly string[]) => {
      mockPublishPending({
        files: mockPending.files.filter(({ path }) => !paths.includes(path)),
        removed: [...mockPending.removed, ...paths].sort(),
      });

      return [...paths];
    },
    restorePending: (paths: readonly string[]) => {
      mockRestorePending(paths);
      mockPublishPending({
        removed: mockPending.removed.filter((path) => !paths.includes(path)),
      });
    },
    sameFiles,
    scanPendingFiles: () => mockScanPendingFiles(),
    serverPendingSnapshot: () => mockPending,
    subscribePending: (listener: () => void) => {
      mockListeners.add(listener);

      return () => {
        mockListeners.delete(listener);
      };
    },
  };
});
jest.mock<Partial<typeof UseOpenUploadsModule>>(
  "components/apps/Uploads/useOpenUploads",
  () => ({
    __esModule: true,
    default: () => mockOpenUploads,
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-src={src} />,
}));
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
  getCurrentUser: () => mockCurrentUser,
  getWalletProvider: () => ({
    request: ({ method }: { method: string }) =>
      method === "eth_chainId"
        ? Promise.resolve("0xa4b1")
        : Promise.reject(new Error(`Not asked for: ${method}`)),
  }),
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
let unsubscribeRecords: (() => void) | undefined;

const putFile = (path: string, text: string): void => {
  mockClock.now += 1000;
  mockFiles.set(path, { bytes: Buffer.from(text), mtimeMs: mockClock.now });
};

const listFiles = (
  ...files: [path: string, state?: PendingFile["state"]][]
): void => {
  mockPublishPending({
    files: files
      .map(([path, state = "changed"]) => {
        const file = mockFiles.get(path);

        return {
          mtimeMs: file?.mtimeMs ?? 0,
          path,
          size: file?.bytes.length ?? 0,
          state,
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs),
  });
};

const dropUploaded = (): void => {
  const files = mockPending.files.filter(({ path }) => {
    const record = syncRecordOf(path);
    const file = mockFiles.get(path);

    return !(
      record &&
      file &&
      record.size === file.bytes.length &&
      record.mtimeMs === file.mtimeMs
    );
  });

  if (files.length !== mockPending.files.length) {
    act(() => mockPublishPending({ files }));
  }
};

const settle = async (rounds = 40): Promise<void> => {
  for (let round = 0; round < rounds; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (
  process: { snapshot?: boolean; url?: string } = {}
): Promise<void> => {
  mockProcess.snapshot = process.snapshot;
  mockProcess.url = process.url;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <FilesToUpdate id="FilesToUpdate" />
      </ThemeProvider>
    )
  );
  mounted = true;
  await settle();
};

const closeWindow = (): void => {
  act(() => root.unmount());
  mounted = false;
};

const button = (
  text: string,
  within: Element = container
): HTMLButtonElement => {
  const match = [...within.querySelectorAll("button")].find(
    (element) =>
      element.textContent?.trim() === text ||
      element.getAttribute("aria-label") === text
  );

  if (!match) throw new Error(`No button "${text}"`);

  return match;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const rows = (): HTMLLIElement[] => [
  ...container.querySelectorAll<HTMLLIElement>("li.file"),
];

const names = (): string[] =>
  rows().map((row) => row.querySelector(".name")?.textContent ?? "");

const rowOf = (path: string): HTMLLIElement => {
  const row = rows().find((element) => element.dataset.path === path);

  if (!row) throw new Error(`No row for ${path}`);

  return row;
};

const statusOf = (path: string): string =>
  rowOf(path).querySelector(".status")?.textContent ?? "";

const boxOf = (path: string): HTMLInputElement =>
  rowOf(path).querySelector("input") as HTMLInputElement;

const footerStatus = (): string =>
  container.querySelector("footer [role=status]")?.textContent ?? "";

const question = (): string =>
  container.querySelector(".question p")?.textContent ?? "";

const ended = (): string =>
  container.querySelector("footer .ended")?.textContent ?? "";

const leaveOut = (
  ...files: [path: string, state?: PendingFile["state"]][]
): void => {
  mockPublishPending({
    leftOut: files.map(([path, state = "changed"]) => {
      const file = mockFiles.get(path);

      return {
        mtimeMs: file?.mtimeMs ?? 0,
        path,
        size: file?.bytes.length ?? 0,
        state,
      };
    }),
  });
};

const intro = (): string =>
  container.querySelector("header .intro")?.textContent ?? "";

const groupHeadings = (): string[] =>
  [...container.querySelectorAll(".group-head .heading")].map(
    ({ textContent }) => textContent ?? ""
  );

const groupBoxes = (): HTMLInputElement[] => [
  ...container.querySelectorAll<HTMLInputElement>(".group-head input"),
];

const pillsOf = (): (string | undefined)[] =>
  rows().map(
    (row) =>
      row.querySelector<HTMLInputElement>(".pills input:checked")?.value ??
      undefined
  );

const pillOf = (path: string, choice: "private" | "public"): HTMLInputElement =>
  rowOf(path).querySelector(
    `.pills input[value=${choice}]`
  ) as HTMLInputElement;

const fileN = (n: number): string =>
  `${DOCS}/file-${String(n).padStart(2, "0")}.txt`;

const manyFiles = (
  count: number,
  state?: PendingFile["state"],
  others: [path: string, state?: PendingFile["state"]][] = []
): void => {
  const paths = Array.from({ length: count }, (_, index) => fileN(index + 1));

  paths.forEach((path, index) => putFile(path, `text ${index + 1}`));
  listFiles(
    ...paths.map((path): [path: string, state?: PendingFile["state"]] =>
      state ? [path, state] : [path]
    ),
    ...others
  );
};

const pagerText = (): string | undefined =>
  container.querySelector(".pager span")?.textContent ?? undefined;

const findBox = (): HTMLInputElement => {
  const box = container.querySelector<HTMLInputElement>(".all .find");

  if (!box) throw new Error("No Find box");

  return box;
};

const typeInto = async (
  input: HTMLInputElement,
  text: string
): Promise<void> => {
  const { set } =
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value") ?? {};

  act(() => {
    set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle(2);
};

const privateBox = (): HTMLInputElement => {
  const box = container.querySelector<HTMLInputElement>(
    "footer .visibility input"
  );

  if (!box) throw new Error("No box to upload as private files");

  return box;
};

const uploadedAs = (): (string | undefined)[] =>
  mockClient.upload.mock.calls.map(([, options]) => options.visibility);

const privateRecordOf = async (path: string): Promise<void> => {
  await recordUploaded({
    blake3: "1".repeat(64),
    contentType: "text/plain",
    dataMap: dataMapTextOf(`old ${basename(path)}`),
    mtimeMs: 1,
    name: basename(path),
    path,
    size: 1,
    uploadedAt: 1,
  });
};

const letGo = async (gate: string): Promise<void> => {
  const resume = mockWaiting.get(gate);

  if (!resume) throw new Error(`No upload waits at ${gate}`);

  mockWaiting.delete(gate);
  act(() => resume());
  await settle();
};

const threeFiles = (): void => {
  putFile(C, "ccc");
  putFile(B, "bbb bbb bbb");
  putFile(A, "aaa aaa");
  mockPrices.set("a.txt", ["100000000000000"]);
  mockPrices.set("b.txt", ["200000000000000"]);
  mockPrices.set("c.txt", ["300000000000000"]);
  listFiles([A], [B], [C]);
};

const twoKinds = (): void => {
  putFile(REPORT, "%PDF report");
  putFile(NOTES, "my notes");
  listFiles([NOTES, "notUploaded"], [REPORT]);
};

const uploadedBy = (): [string, string | undefined][] =>
  mockClient.upload.mock.calls.map(([, options]) => [
    String(options.name),
    options.visibility,
  ]);

describe("the Files to update window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    mockPending = {
      files: [],
      leftOut: [],
      partial: false,
      removed: [],
      scanned: true,
      scanning: false,
    };
    mockCurrentUser = USER;

    const history = new Map<string, string>();

    setUploadsStorage({
      exists: (path) => Promise.resolve(history.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        history.has(path)
          ? Promise.resolve(Buffer.from(history.get(path) ?? ""))
          : Promise.reject(new Error("ENOENT")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        history.set(path, data.toString());

        return Promise.resolve(true);
      },
    });

    const records = new Map<string, string>();

    setSyncStorage({
      exists: (path) => Promise.resolve(records.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        records.has(path)
          ? Promise.resolve(Buffer.from(records.get(path) ?? ""))
          : Promise.reject(new Error("ENOENT")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        records.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
    unsubscribeRecords = subscribeSync(dropUploaded);
  });

  afterEach(async () => {
    if (mounted) closeWindow();
    await settle(5);
    container?.remove();
    unsubscribeRecords?.();
    mockFiles.clear();
    mockPrices.clear();
    mockFailing.clear();
    mockPauses.clear();
    mockWaiting.clear();
    mockPayments.length = 0;
    mockStored.length = 0;
    mockUploadCalls.length = 0;
    mockListeners.clear();
    mockAdapterOptions = undefined;
    mockBackupSaw.length = 0;
    mockBackupStore.listeners.clear();
    mockBackupStore.state = { agreed: false, backups: {}, running: false };
    takeFilesToChoose();
    resetUploads();
    resetSyncRecords();
    sessionStorage.clear();
    jest.clearAllMocks();
  });

  describe("as an app", () => {
    it("is a single window of 560 by 480, titled Files to update, with the changed file's badge for its icon", () => {
      expect(processDirectory.FilesToUpdate).toMatchObject({
        defaultSize: { height: 480, width: 560 },
        icon: "/System/Icons/files_to_update.webp",
        singleton: true,
        title: "Files to update",
      });
    });
  });

  describe("its header", () => {
    it("leads its header with Autonomi's mark, as Autonomi draws it, at 20 px, before its words: as the taskbar's warning shows it", async () => {
      await render();

      const officialMark = readFileSync(
        join(process.cwd(), "icons/custom/autonomi_official_mark.svg"),
        "utf8"
      );
      const mark = container.querySelector("header")?.firstElementChild;

      expect([
        mark?.tagName.toLowerCase(),
        mark?.nextElementSibling?.textContent,
      ]).toStrictEqual(["svg", INTRO_TEXT]);
      expect(officialMark).toContain(
        ` d="${mark?.querySelector("path")?.getAttribute("d") ?? "none"}"`
      );
      expect([
        mark?.getAttribute("viewBox"),
        mark?.getAttribute("fill"),
        mark?.getAttribute("width"),
        mark?.getAttribute("height"),
        mark?.getAttribute("aria-hidden"),
      ]).toStrictEqual([
        /viewBox="([^"]+)"/.exec(officialMark)?.[1],
        "#FF3355",
        "20",
        "20",
        "true",
      ]);
    });
  });

  describe("its list", () => {
    it("gives what follows its header its own height, not the window's", async () => {
      await render();

      const css = [...document.querySelectorAll("style")]
        .map(({ textContent }) => textContent)
        .join("\n");

      expect(css).toMatch(/>\s*header\s*\+\s*\*\s*\{\s*height:\s*auto;?\s*\}/);
    });

    it("has the files changed since their upload, the newest first, each with its icon, name, folder and size, all chosen", async () => {
      putFile(REPORT, "%PDF report");
      putFile(NOTES, "my notes");
      listFiles([NOTES], [REPORT]);
      await render();

      expect([intro(), INTRO_TEXT]).toStrictEqual([
        INTRO_TEXT,
        "Files you uploaded that have changed since: the Autonomi network holds older copies.",
      ]);
      expect(names()).toStrictEqual(["notes.txt", "report.pdf"]);
      expect(
        [".folder", ".size"].map(
          (part) => rowOf(REPORT).querySelector(part)?.textContent
        )
      ).toStrictEqual([DOCS, "11 bytes"]);
      expect([
        rows().map((row) => row.querySelector(".state") ?? undefined),
        rows().map((row) => row.querySelector("input")?.checked),
      ]).toStrictEqual([
        [undefined, undefined],
        [true, true],
      ]);
      expect(rowOf(NOTES).querySelector("img")?.dataset.src).toMatch(/\.webp$/);
    });

    it("lists no file only in this OS (made, dropped in or extracted here): nothing to update, it keeps its badge for the OS snapshot's save", async () => {
      putFile(REPORT, "%PDF report");
      putFile(NOTES, "my notes");
      listFiles([NOTES, "notUploaded"], [REPORT]);
      await render();

      expect(names()).toStrictEqual(["report.pdf"]);
      expect(footerStatus()).toBe("1 file, 11 bytes");

      act(() => listFiles([NOTES, "notUploaded"]));

      expect(names()).toStrictEqual([]);
      expect(container.querySelector(".empty")?.textContent).toBe(EMPTY_TEXT);
      expect(button("Upload all").disabled).toBe(true);
    });

    it("says it is looking until the first look ends, then that no file has changed since its upload", async () => {
      mockPending = { ...mockPending, scanned: false, scanning: true };
      await render();

      expect(container.querySelector(".empty")?.textContent).toBe(LOOKING_TEXT);
      expect(LOOKING_TEXT).toBe(
        "Looking for files changed since their upload…"
      );

      act(() => mockPublishPending({ scanned: true, scanning: false }));

      expect(container.querySelector(".empty")?.textContent).toBe(EMPTY_TEXT);
      expect(EMPTY_TEXT).toBe("No file has changed since its upload.");
      expect(button("Upload all").disabled).toBe(true);
    });

    it("lists a file the network does not take, which cannot be chosen, and says why", async () => {
      putFile(NOTES, "my notes");
      putFile(`${DESKTOP}/empty.txt`, "");
      listFiles([NOTES], [`${DESKTOP}/empty.txt`]);
      await render();

      expect(boxOf(`${DESKTOP}/empty.txt`).disabled).toBe(true);
      expect(boxOf(`${DESKTOP}/empty.txt`).checked).toBe(false);
      expect(statusOf(`${DESKTOP}/empty.txt`)).toBe(EMPTY_FILE_TEXT);
      expect(button("Upload empty.txt").disabled).toBe(true);
      expect(footerStatus()).toBe("1 file, 8 bytes");
    });

    it("has a file being uploaded elsewhere not to be chosen, and says where", async () => {
      putFile(NOTES, "my notes");
      putFile(REPORT, "%PDF report");
      listFiles([NOTES], [REPORT]);
      startTrackedUpload({
        name: "notes.txt",
        path: NOTES,
        size: 8,
        source: "Add files to Autonomi",
      });
      await render();

      expect(boxOf(NOTES).disabled).toBe(true);
      expect(statusOf(NOTES)).toBe(
        "Add files to Autonomi: Preparing the upload…"
      );
      expect(footerStatus()).toBe("1 file, 11 bytes");
    });

    it("has Upload selected, with the size of the files chosen, once one is left out; Select all takes all again", async () => {
      putFile(NOTES, "my notes");
      putFile(REPORT, "%PDF report");
      listFiles([NOTES], [REPORT]);
      await render();

      expect(footerStatus()).toBe("2 files, 19 bytes");

      await click(boxOf(REPORT));

      expect(button("Upload selected").disabled).toBe(false);
      expect(footerStatus()).toBe("1 file, 8 bytes");

      await click(container.querySelector(".all input") as Element);

      expect(button("Upload all").disabled).toBe(false);
    });

    it("has a trash button on each row that takes that file off the list, says so, and can be undone", async () => {
      putFile(NOTES, "my notes");
      putFile(REPORT, "%PDF report");
      listFiles([NOTES], [REPORT]);
      await render();
      await click(
        rowOf(REPORT).querySelector(
          `button[aria-label="${removeLabel("report.pdf")}"]`
        ) as Element
      );

      expect(rows().map(({ dataset }) => dataset.path)).toStrictEqual([NOTES]);
      expect(container.querySelector(".notes")?.textContent).toContain(
        removedText([REPORT])
      );

      await click(button(UNDO_LABEL));

      expect(mockRestorePending).toHaveBeenCalledWith([REPORT]);
    });

    it("has Back beside Undo, which takes the note away and leaves the list as it is", async () => {
      putFile(NOTES, "my notes");
      putFile(REPORT, "%PDF report");
      listFiles([NOTES], [REPORT]);
      await render();
      await click(
        rowOf(REPORT).querySelector(
          `button[aria-label="${removeLabel("report.pdf")}"]`
        ) as Element
      );
      await click(button(BACK_LABEL));

      expect(container.querySelector(".notes")?.textContent).not.toContain(
        removedText([REPORT])
      );
      expect(rows().map(({ dataset }) => dataset.path)).toStrictEqual([NOTES]);
      expect(mockRestorePending).not.toHaveBeenCalled();
    });

    it("has Remove Selected over the list, which takes the checked files off it, and only those", async () => {
      threeFiles();
      await render();
      await click(boxOf(B));
      await click(button(REMOVE_SELECTED_LABEL));

      expect(rows().map(({ dataset }) => dataset.path)).toStrictEqual([B]);
      expect(container.querySelector(".notes")?.textContent).toContain(
        removedText([A, C])
      );
    });

    it("shows the files removed once all are, under Removed files, where Put back asks for one again and Back to the list returns", async () => {
      threeFiles();
      await render();
      await click(button(REMOVE_SELECTED_LABEL));

      expect(container.querySelector(".empty")?.textContent).toBe(
        REMOVED_EMPTY_TEXT
      );

      await click(button(removedFilesLabel(3)));

      expect(
        [...container.querySelectorAll("li.removed")].map(
          (row) => (row as HTMLElement).dataset.path
        )
      ).toStrictEqual([A, B, C]);

      await click(
        container.querySelector(
          `li.removed[data-path="${B}"] button`
        ) as Element
      );

      expect(mockRestorePending).toHaveBeenCalledWith([B]);

      await click(button(BACK_TO_LIST_LABEL));

      expect(button(removedFilesLabel(2)).disabled).toBe(false);
    });

    it("stays on the list when a file is removed after Put all back emptied the files removed", async () => {
      threeFiles();
      await render();
      await click(
        rowOf(A).querySelector(
          `button[aria-label="${removeLabel("a.txt")}"]`
        ) as Element
      );
      await click(button(removedFilesLabel(1)));
      await click(button(PUT_ALL_BACK_LABEL));
      await click(
        rowOf(B).querySelector(
          `button[aria-label="${removeLabel("b.txt")}"]`
        ) as Element
      );

      expect(container.querySelector("li.removed")).toBeNull();
      expect(rows().map(({ dataset }) => dataset.path)).toStrictEqual([C]);
    });

    it("has Refresh read the records again and look through the files again", async () => {
      await render();
      await click(button("Refresh"));

      expect(mockScanPendingFiles).toHaveBeenCalledTimes(1);
    });

    it("opened with a file's path, has that file chosen alone, looked at again, and takes no path again", async () => {
      putFile(NOTES, "my notes");
      putFile(REPORT, "%PDF report");
      listFiles([NOTES], [REPORT]);
      await render({ url: REPORT });

      expect(boxOf(REPORT).checked).toBe(true);
      expect(boxOf(NOTES).checked).toBe(false);
      expect(mockLookAgainAt).toHaveBeenCalledWith(REPORT);
      expect(mockSetUrl).toHaveBeenCalledWith("FilesToUpdate", "");
      expect(document.activeElement).toBe(boxOf(REPORT));
    });

    it("opened with a file that is not listed, says so", async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render({ url: REPORT });

      expect(container.querySelector(".notes [role=alert]")?.textContent).toBe(
        notListedText(REPORT)
      );
      expect(boxOf(NOTES).checked).toBe(true);
    });

    it("opened for files handed over (a notice that gathers them), has exactly those chosen, each looked at again", async () => {
      threeFiles();
      chooseInFilesToUpdate([A, C]);
      await render();

      expect([A, B, C].map((path) => boxOf(path).checked)).toStrictEqual([
        true,
        false,
        true,
      ]);
      expect(mockLookAgainAt.mock.calls).toStrictEqual([[A], [C]]);
      expect(takeFilesToChoose()).toBeUndefined();
    });

    it("takes files handed over while it is open, and says which are not listed", async () => {
      threeFiles();
      await render();
      act(() => chooseInFilesToUpdate([B, NOTES, REPORT]));
      await settle();

      expect([A, B, C].map((path) => boxOf(path).checked)).toStrictEqual([
        false,
        true,
        false,
      ]);
      expect(container.querySelector(".notes [role=alert]")?.textContent).toBe(
        notListedNote([NOTES, REPORT])
      );
    });
  });

  describe("uploading one file", () => {
    beforeEach(async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();
      await click(button("Upload notes.txt"));
    });

    it("asks at the file's own price, with no price asked before, and pays nothing before Pay", () => {
      expect(question()).toBe(
        "Upload notes.txt for 0.0003 ANT? Your wallet will confirm the payment."
      );
      expect(mockUploadCalls).toStrictEqual(["notes.txt"]);
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(uploadsSnapshot().current[0]?.state).toBe("awaitingConfirmation");
      expect(button("Pay").title).toBe(`${PRICE} attos`);
    });

    it("on Pay, uploads it, keeps its address in its sync record, and the row leaves the list", async () => {
      await click(button("Pay"));

      expect(mockPayments).toStrictEqual([PRICE]);
      expect(syncRecordOf(NOTES)).toMatchObject({
        address: addressOf("notes.txt"),
        blake3: bytesToHex(blake3(new Uint8Array(Buffer.from("my notes")))),
        mtimeMs: mockFiles.get(NOTES)?.mtimeMs,
        size: 8,
      });
      expect(names()).toStrictEqual([]);
      expect(uploadsSnapshot().earlier[0]).toMatchObject({
        path: NOTES,
        source: FILES_TO_UPDATE_SOURCE,
        state: "uploaded",
      });
      expect(ended()).toBe("1 uploaded.");
    });

    it("on Cancel, pays nothing and uploads nothing", async () => {
      await click(button("Cancel"));

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(syncRecordOf(NOTES)).toBeUndefined();
      expect(statusOf(NOTES)).toBe(DECLINED_TEXT);
      expect(ended()).toBe(`${CANCELLED_TEXT} 1 not uploaded.`);
    });

    it("once uploaded, asks once for the list's backup, the file's record written by then", async () => {
      await click(button("Pay"));

      expect(mockBackupSaw).toStrictEqual([
        [addressOf("notes.txt"), undefined],
      ]);
    });

    it("asks for no backup when nothing was uploaded", async () => {
      await click(button("Cancel"));

      expect(mockBackupSaw).toStrictEqual([]);
    });

    it("paid, failed, then finished by Resume after the batch ended: asks for the list's backup then, its record written", async () => {
      mockFailing.set("notes.txt", "afterPayment");
      await click(button("Pay"));
      expect(mockBackupSaw).toStrictEqual([]);

      mockFailing.clear();
      closeWindow();
      act(() => resumeUpload(uploadsSnapshot().current[0]?.id ?? ""));
      await settle();

      expect(syncRecordOf(NOTES)?.address).toBe(addressOf("notes.txt"));
      expect(mockBackupSaw).toStrictEqual([
        [addressOf("notes.txt"), undefined],
      ]);
    });
  });

  describe("a batch's end", () => {
    it("comes at once under Connections set to none: no wallet asked, nothing priced, each file not uploaded, saying why", async () => {
      putFile(NOTES, "my notes");
      loadSettings({ connections: "none" });

      const said: unknown[] = [];

      try {
        const end = await runBatch(
          [NOTES],
          { readFile: mockReadFile, stat: mockStat },
          {
            ask: () => Promise.resolve(true),
            onPhase: () => {
              // empty
            },
            onRow: (path, row) => said.push([path, row]),
          },
          new AbortController().signal
        );

        expect(end).toStrictEqual({
          failed: 0,
          notUploaded: 1,
          retained: 0,
          text: AUTONOMI_OFF_TEXT,
          uploaded: 0,
        });
        expect(said).toStrictEqual([
          [NOTES, { state: "notUploaded", text: AUTONOMI_OFF_TEXT }],
        ]);
        expect(mockConnectWallet).not.toHaveBeenCalled();
        expect(mockLease).not.toHaveBeenCalled();
      } finally {
        resetSettings();
      }
    });

    it("comes once the records of the files it uploaded are written", async () => {
      let stats = 0;
      const stat = (path: string): ReturnType<typeof mockStat> => {
        stats += 1;

        return stats === 3
          ? new Promise((resolve) => {
              setTimeout(() => resolve(mockStat(path)), 30);
            })
          : mockStat(path);
      };

      putFile(NOTES, "my notes");

      const end = await runBatch(
        [NOTES],
        { readFile: mockReadFile, stat },
        {
          ask: () => Promise.resolve(true),
          onPhase: () => {
            // empty
          },
          onRow: () => {
            // empty
          },
        },
        new AbortController().signal
      );

      expect(end.uploaded).toBe(1);
      expect(syncRecordOf(NOTES)?.address).toBe(addressOf("notes.txt"));
    });

    it("tells its caller each file uploaded, with where it is read from (its address), its type and size", async () => {
      putFile(NOTES, "my notes");

      const told: unknown[] = [];

      await runBatch(
        [NOTES],
        { readFile: mockReadFile, stat: mockStat },
        {
          ask: () => Promise.resolve(true),
          onPhase: () => {
            // empty
          },
          onRow: () => {
            // empty
          },
          onUploaded: (path, details) => told.push([path, details]),
        },
        new AbortController().signal
      );

      expect(told).toStrictEqual([
        [
          NOTES,
          {
            contentType: "text/plain",
            size: 8,
            uploaded: { address: addressOf("notes.txt") },
          },
        ],
      ]);
    });

    it("tells its caller a file uploaded private by its DataMap", async () => {
      putFile(NOTES, "my notes");

      const told: unknown[] = [];

      await runBatch(
        [NOTES],
        { readFile: mockReadFile, stat: mockStat },
        {
          ask: () => Promise.resolve(true),
          onPhase: () => {
            // empty
          },
          onRow: () => {
            // empty
          },
          onUploaded: (path, details) => told.push([path, details]),
        },
        new AbortController().signal,
        { visibility: "private" }
      );

      expect(told).toStrictEqual([
        [
          NOTES,
          {
            contentType: "text/plain",
            size: 8,
            uploaded: { dataMap: dataMapTextOf("notes.txt") },
          },
        ],
      ]);
    });

    it("asks for the list's backup when a file of it was finished by Resume meanwhile, though it uploaded none", async () => {
      putFile(REPORT, "%PDF report");
      putFile(NOTES, "my notes");
      listFiles([NOTES], [REPORT]);
      mockFailing.set("notes.txt", "afterPayment");
      await render();
      await click(button("Upload all"));
      mockPauses.add("quote:report.pdf");
      await click(button("Pay"));
      act(() =>
        resumeUpload(
          uploadsSnapshot().current.find(({ path }) => path === NOTES)?.id ?? ""
        )
      );
      await settle();
      mockFailing.set("report.pdf", "unreachable");
      await letGo("quote:report.pdf");

      expect(ended()).toBe("1 failed, 1 paid and waiting for Resume.");
      expect(mockBackupSaw).toStrictEqual([
        [addressOf("notes.txt"), undefined],
      ]);
    });
  });

  describe("the wallet", () => {
    it("is connected first when none is", async () => {
      mockCurrentUser = "";
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();
      await click(button("Upload notes.txt"));

      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
      expect(question()).toContain("Upload notes.txt for 0.0003 ANT?");
    });

    it("refused, ends it before anything is asked of the network", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockRejectedValueOnce(new Error("User rejected"));
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();
      await click(button("Upload all"));

      expect(ended()).toBe(`${CONNECT_WALLET_TEXT} User rejected`);
      expect(mockUploadCalls).toStrictEqual([]);
    });
  });

  describe("upload all", () => {
    it("prices the files one after another with a running total, paying nothing and making no upload item", async () => {
      threeFiles();
      mockPauses.add("quote:c.txt");
      await render();
      await click(button("Upload all"));

      expect(footerStatus()).toBe("2 of 3 priced: 0.0003 ANT so far");
      expect(statusOf(A)).toBe("0.0001 ANT");
      expect(statusOf(C)).toBe("Getting the price…");
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(uploadsSnapshot().current).toStrictEqual([]);
    });

    it("asks once, with the total, once all are priced", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));

      expect(question()).toBe(
        "Upload 3 files for about 0.0006 ANT? Each file is a separate payment your wallet will confirm."
      );
      expect(container.querySelector(".question")?.textContent).toContain(
        REASK_NOTE
      );
      expect(button("Pay").title).toBe("600000000000000 attos");
      expect(mockWalletPay).not.toHaveBeenCalled();
    });

    it("on Pay, uploads each file in turn, each its own payment and upload item, without asking again", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      await click(button("Pay"));

      expect(mockPayments).toStrictEqual([
        "100000000000000",
        "200000000000000",
        "300000000000000",
      ]);
      expect(mockStored).toStrictEqual(["a.txt", "b.txt", "c.txt"]);
      expect(
        uploadsSnapshot().earlier.map(({ path, source }) => [path, source])
      ).toStrictEqual([C, B, A].map((path) => [path, FILES_TO_UPDATE_SOURCE]));
      expect(
        [A, B, C].map((path) => syncRecordOf(path)?.address)
      ).toStrictEqual(["a.txt", "b.txt", "c.txt"].map(addressOf));
      expect(ended()).toBe("3 uploaded.");
    });

    it("says why a file failed, and goes on with the rest", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      mockFailing.set("b.txt", "unreachable");
      await click(button("Pay"));

      expect(names()).toStrictEqual(["b.txt"]);
      expect(statusOf(B)).toBe(`Failed: ${UNREACHABLE_TEXT}`);
      expect(mockStored).toStrictEqual(["a.txt", "c.txt"]);
      expect(ended()).toBe("2 uploaded, 1 failed.");
    });

    it("as Upload selected, prices and asks for the files chosen alone", async () => {
      threeFiles();
      await render();
      await click(boxOf(B));
      await click(button("Upload selected"));

      expect(mockUploadCalls).toStrictEqual(["a.txt", "c.txt"]);
      expect(question()).toContain("Upload 2 files for about 0.0004 ANT?");
    });

    it("leaves out of the question a file that cannot be read for its price", async () => {
      threeFiles();
      await render();
      mockFiles.delete(B);
      await click(button("Upload all"));

      expect(statusOf(B)).toBe("Failed: The file could not be read.");
      expect(question()).toContain("Upload 2 files for about 0.0004 ANT?");
    });

    it("takes a file whose bytes are all on the network already as free, and uploads it with no payment", async () => {
      threeFiles();
      mockPrices.set("b.txt", ["stored"]);
      await render();
      await click(button("Upload all"));

      expect(statusOf(B)).toBe("0 ANT");
      expect(question()).toContain("Upload 3 files for about 0.0004 ANT?");

      await click(button("Pay"));

      expect(mockPayments).toStrictEqual([
        "100000000000000",
        "300000000000000",
      ]);
      expect(syncRecordOf(B)?.address).toBe(addressOf("b.txt"));
      expect(ended()).toBe("3 uploaded.");
    });

    it("asks of one file in the singular when the others could not be priced", async () => {
      threeFiles();
      mockFailing.set("a.txt", "unreachable");
      mockFailing.set("c.txt", "unreachable");
      await render();
      await click(button("Upload all"));

      expect(question()).toBe(
        "Upload 1 file for about 0.0002 ANT? Your wallet will confirm the payment."
      );
      expect(statusOf(A)).toBe(`Failed: ${UNREACHABLE_TEXT}`);
    });

    it("pays a price asked again without a question while the total stays within a tenth above the one agreed", async () => {
      threeFiles();
      mockPrices.set("a.txt", ["100000000000000", "150000000000000"]);
      await render();
      await click(button("Upload all"));
      await click(button("Pay"));

      expect(mockPayments).toStrictEqual([
        "150000000000000",
        "200000000000000",
        "300000000000000",
      ]);
      expect(question()).toBe("");
      expect(ended()).toBe("3 uploaded.");
    });

    it("asks again, with the new total, when it is more than a tenth above the one agreed; Cancel then pays nothing more", async () => {
      threeFiles();
      mockPrices.set("a.txt", ["100000000000000", "200000000000000"]);
      await render();
      await click(button("Upload all"));
      await click(button("Pay"));

      expect(question()).toBe(
        "The price has gone up: the 3 files left now cost about 0.0007 ANT, 0.0007 ANT in all where about 0.0006 ANT was agreed. Each file is a separate payment your wallet will confirm."
      );

      await click(button("Cancel"));

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect([A, B, C].map(statusOf)).toStrictEqual([
        DECLINED_TEXT,
        NOT_STARTED_TEXT,
        NOT_STARTED_TEXT,
      ]);
      expect(ended()).toBe(`${CANCELLED_TEXT} 3 not uploaded.`);
    });

    it("goes on with the new total once it is agreed to", async () => {
      threeFiles();
      mockPrices.set("a.txt", ["100000000000000", "200000000000000"]);
      await render();
      await click(button("Upload all"));
      await click(button("Pay"));
      await click(button("Pay"));

      expect(mockPayments).toHaveLength(3);
      expect(ended()).toBe("3 uploaded.");
    });

    it("on Cancel while prices are asked, stops there: nothing is paid and no upload is made", async () => {
      threeFiles();
      mockPauses.add("quote:b.txt");
      await render();
      await click(button("Upload all"));
      await click(button("Cancel"));

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(uploadsSnapshot().current).toStrictEqual([]);
      expect(uploadsSnapshot().earlier).toStrictEqual([]);
      expect(statusOf(C)).toBe(NOT_STARTED_TEXT);
      expect(ended()).toBe(`${CANCELLED_TEXT} 2 not uploaded.`);
    });

    it("on Cancel once a file is paid for, lets it finish and starts no other", async () => {
      threeFiles();
      mockPauses.add("store:a.txt");
      await render();
      await click(button("Upload all"));
      await click(button("Pay"));
      await click(button("Cancel"));
      await letGo("store:a.txt");

      expect(mockStored).toStrictEqual(["a.txt"]);
      expect(mockPayments).toStrictEqual(["100000000000000"]);
      expect([B, C].map(statusOf)).toStrictEqual([
        NOT_STARTED_TEXT,
        NOT_STARTED_TEXT,
      ]);
      expect(ended()).toBe(`${STOPPED_TEXT} 1 uploaded, 2 not uploaded.`);
    });

    it("on Cancel before a file's price is agreed to, stops that file, paying nothing for it", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      mockPauses.add("quote:b.txt");
      await click(button("Pay"));
      await click(button("Cancel"));

      expect(mockPayments).toStrictEqual(["100000000000000"]);
      expect(statusOf(B)).toBe(DECLINED_TEXT);
      expect(statusOf(C)).toBe(NOT_STARTED_TEXT);
      expect(ended()).toBe(`${STOPPED_TEXT} 1 uploaded, 2 not uploaded.`);
    });

    it("has a paid file that fails wait for Resume in the Uploads window", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      mockFailing.set("b.txt", "afterPayment");
      await click(button("Pay"));

      expect(statusOf(B)).toBe(
        `The upload failed: the nodes went away. ${RESUME_IN_UPLOADS_TEXT}Open Uploads`
      );
      expect(uploadsSnapshot().current[0]).toMatchObject({
        path: B,
        state: "retained",
      });

      await click(button("Open Uploads"));

      expect(mockOpenUploads).toHaveBeenCalledTimes(1);
      expect(ended()).toBe("2 uploaded, 1 paid and waiting for Resume.");
    });

    it("drops a paid file's Resume line once its upload is discarded in the Uploads window: it can be chosen again", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      mockFailing.set("b.txt", "afterPayment");
      await click(button("Pay"));

      expect(statusOf(B)).toContain(RESUME_IN_UPLOADS_TEXT);

      act(() => discardUpload(uploadsSnapshot().current[0]?.id ?? ""));
      await settle();

      expect(statusOf(B)).toBe("");
      expect(boxOf(B).disabled).toBe(false);
    });

    it("says what the Uploads window's Resume of a paid file is doing, not that it waits for one", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      mockFailing.set("b.txt", "afterPayment");
      await click(button("Pay"));
      mockPauses.add("resume:b.txt");
      act(() => resumeUpload(uploadsSnapshot().current[0]?.id ?? ""));
      await settle();

      expect(statusOf(B)).not.toContain(RESUME_IN_UPLOADS_TEXT);
      expect(statusOf(B)).toMatch(/^Files to update: /);

      await letGo("resume:b.txt");

      expect(syncRecordOf(B)?.address).toBe(addressOf("b.txt"));
    });

    it("does not upload again a file uploaded meanwhile", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      await act(() =>
        recordUploaded({
          address: addressOf("elsewhere"),
          blake3: "12".repeat(32),
          contentType: "text/plain",
          mtimeMs: mockFiles.get(B)?.mtimeMs ?? 0,
          name: "b.txt",
          path: B,
          size: mockFiles.get(B)?.bytes.length ?? 0,
          uploadedAt: Date.now(),
        })
      );
      await click(button("Pay"));

      expect(mockStored).toStrictEqual(["a.txt", "c.txt"]);
      expect(syncRecordOf(B)?.address).toBe(addressOf("elsewhere"));
      expect(ended()).toBe("2 uploaded, 1 not uploaded.");
    });

    it("passes by a file whose upload began elsewhere meanwhile, not to pay for it twice", async () => {
      threeFiles();
      await render();
      await click(button("Upload all"));
      act(() => {
        startTrackedUpload({
          name: "b.txt",
          path: B,
          size: 11,
          source: "Add files to Autonomi",
        });
      });
      await click(button("Pay"));

      expect(mockStored).toStrictEqual(["a.txt", "c.txt"]);
      expect(mockPayments).toHaveLength(2);
      expect(statusOf(B)).toBe(UPLOADING_ELSEWHERE_TEXT);
      expect(ended()).toBe("2 uploaded, 1 not uploaded.");
    });

    it("is cancelled when the window closes: nothing more is asked or paid", async () => {
      threeFiles();
      mockPauses.add("quote:b.txt");
      await render();
      await click(button("Upload all"));
      closeWindow();
      mockWaiting.get("quote:b.txt")?.();
      await settle();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockUploadCalls).toStrictEqual(["a.txt", "b.txt"]);
      expect(uploadsSnapshot().current).toStrictEqual([]);
    });
  });

  describe("names and types", () => {
    it("uploads a file under its own name, and keeps the name of its record with it", async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();
      await click(button("Upload notes.txt"));
      await click(button("Pay"));

      expect(mockClient.upload.mock.calls[0]?.[1]).toMatchObject({
        contentType: "text/plain",
        name: "notes.txt",
      });
      expect(syncRecordOf(NOTES)?.name).toBe(basename(NOTES));
    });
  });

  describe("private files", () => {
    it("has an All private box, off at first, which says what each row's Public and Private mean, and each row's pills on Public", async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();

      expect([privateBox().checked, pillsOf()]).toStrictEqual([
        false,
        ["public"],
      ]);
      expect(container.querySelector("footer .visibility")?.textContent).toBe(
        `${PRIVATE_FILES_LABEL}${PRIVATE_FILES_TEXT}`
      );
      expect([PRIVATE_FILES_LABEL, PRIVATE_FILES_TEXT]).toStrictEqual([
        "All private",
        "Each row says how its file goes up. Private: only whoever holds the file's key can open it; the OS keeps the key with the file. Public: anyone with the file's address can open it. A file uploaded as private before stays private.",
      ]);
    });

    it("has the box as the setting says new versions of public files go up: checked once private was chosen, every row on Private", async () => {
      loadSettings({ publicFileNewVersions: "private" });

      try {
        putFile(NOTES, "my notes");
        listFiles([NOTES]);
        await render();

        expect([privateBox().checked, pillsOf()]).toStrictEqual([
          true,
          ["private"],
        ]);

        await click(privateBox());

        expect([privateBox().checked, pillsOf()]).toStrictEqual([
          false,
          ["public"],
        ]);
      } finally {
        resetSettings();
      }
    });

    it("lets a row's pills set its file alone: the box then shows the mix, and setting the box again takes every row with it", async () => {
      putFile(REPORT, "%PDF report");
      putFile(NOTES, "my notes");
      listFiles([NOTES], [REPORT]);
      await render();
      await click(pillOf(NOTES, "private"));

      expect([
        pillsOf(),
        privateBox().checked,
        privateBox().indeterminate,
      ]).toStrictEqual([["private", "public"], false, true]);

      await click(button("Upload all"));
      await click(button("Pay"));

      expect(uploadedBy()).toStrictEqual([
        ["notes.txt", "private"],
        ["report.pdf", "public"],
        ["notes.txt", "private"],
        ["report.pdf", "public"],
      ]);
    });

    it("takes a row set once it is set again by the box: All private checked puts every row on Private", async () => {
      putFile(REPORT, "%PDF report");
      putFile(NOTES, "my notes");
      listFiles([NOTES], [REPORT]);
      await render();
      await click(pillOf(NOTES, "private"));
      await click(privateBox());

      expect([pillsOf(), privateBox().checked]).toStrictEqual([
        ["private", "private"],
        true,
      ]);

      await click(pillOf(REPORT, "public"));

      expect([
        pillsOf(),
        privateBox().checked,
        privateBox().indeterminate,
      ]).toStrictEqual([["private", "public"], false, true]);
    });

    it("with the box on, uploads a file private and keeps its DataMap in its record, in place of an address", async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();
      await click(privateBox());
      await click(button("Upload notes.txt"));
      await click(button("Pay"));

      expect(uploadedAs()).toStrictEqual(["private"]);
      expect(syncRecordOf(NOTES)).toMatchObject({
        dataMap: dataMapTextOf("notes.txt"),
        size: 8,
      });
      expect(syncRecordOf(NOTES)?.address).toBeUndefined();
      expect(uploadsSnapshot().earlier[0]).toMatchObject({
        path: NOTES,
        private: true,
        state: "uploaded",
      });
      expect(names()).toStrictEqual([]);
    });

    it("says in the question what a private file is", async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES]);
      await render();
      await click(privateBox());
      await click(button("Upload notes.txt"));

      expect(container.querySelector(".question .note")?.textContent).toBe(
        PRIVATE_FILE_NOTE
      );
    });

    it("puts every row on Private while the box is on, and back on Public once it is off", async () => {
      putFile(REPORT, "%PDF report");
      putFile(NOTES, "my notes");
      listFiles([NOTES], [REPORT]);
      await render();
      await click(privateBox());

      expect(pillsOf()).toStrictEqual(["private", "private"]);

      await click(privateBox());

      expect(pillsOf()).toStrictEqual(["public", "public"]);
    });

    it("uploads a file private again whatever is chosen, when its record says its last upload was: its pills are locked on Private and say why", async () => {
      putFile(NOTES, "my notes");
      await privateRecordOf(NOTES);
      listFiles([NOTES]);
      await render();

      const pills = rowOf(NOTES).querySelector(".pills");

      expect([
        pillsOf(),
        pillOf(NOTES, "public").disabled,
        pills?.getAttribute("title"),
        pills?.classList.contains("locked"),
      ]).toStrictEqual([["private"], true, PRIVATE_BEFORE_TEXT, true]);

      await click(button("Upload notes.txt"));
      await click(button("Pay"));

      expect(uploadedAs()).toStrictEqual(["private"]);
      expect(syncRecordOf(NOTES)?.dataMap).toBe(dataMapTextOf("notes.txt"));
      expect(mockPayments).toStrictEqual([PRICE]);
    });

    it("with the box on, prices and uploads every file of Upload all private, the question saying so", async () => {
      threeFiles();
      await render();
      await click(privateBox());
      await click(button("Upload all"));

      expect(uploadedAs()).toStrictEqual(["private", "private", "private"]);
      expect(container.querySelector(".question .note")?.textContent).toBe(
        PRIVATE_FILES_NOTE
      );

      await click(button("Pay"));

      expect(uploadedAs().slice(3)).toStrictEqual([
        "private",
        "private",
        "private",
      ]);
      expect(
        [A, B, C].map((path) => syncRecordOf(path)?.dataMap)
      ).toStrictEqual(["a.txt", "b.txt", "c.txt"].map(dataMapTextOf));
    });

    it("with the box off, uploads private only the files uploaded private before, the question saying some are", async () => {
      threeFiles();
      await privateRecordOf(A);
      await render();
      await click(button("Upload all"));

      expect(container.querySelector(".question .note")?.textContent).toBe(
        MIXED_FILES_NOTE
      );

      await click(button("Pay"));

      expect(
        mockClient.upload.mock.calls.map(([, options]) => [
          options.name,
          options.visibility,
        ])
      ).toStrictEqual([
        ["a.txt", "private"],
        ["b.txt", "public"],
        ["c.txt", "public"],
        ["a.txt", "private"],
        ["b.txt", "public"],
        ["c.txt", "public"],
      ]);
      expect(syncRecordOf(A)?.dataMap).toBe(dataMapTextOf("a.txt"));
      expect(syncRecordOf(B)).toMatchObject({ address: addressOf("b.txt") });
    });
  });

  describe("pages and the Find box", () => {
    it("pages a list of more than fifty files, fifty a page, under a bar that says which are on show: Next and Previous turn it, and Select all takes every page", async () => {
      manyFiles(PAGE_SIZE + 1);
      await render();

      expect([rows().length, pagerText(), names()[0]]).toStrictEqual([
        PAGE_SIZE,
        "1–50 of 51",
        "file-51.txt",
      ]);
      await click(button(NEXT_LABEL));
      expect([names(), pagerText(), button(NEXT_LABEL).disabled]).toStrictEqual(
        [["file-01.txt"], "51–51 of 51", true]
      );
      await click(container.querySelector(".all input") as Element);
      expect([boxOf(fileN(1)).checked, pageText(2, 312)]).toStrictEqual([
        false,
        "101–150 of 312",
      ]);
      await click(button(PREVIOUS_LABEL));
      expect([
        rows().length,
        boxOf(fileN(51)).checked,
        boxOf(fileN(2)).checked,
      ]).toStrictEqual([PAGE_SIZE, false, false]);
    });

    it("shows no bar for a page of files or fewer, and a list that shrinks stays on a page with rows", async () => {
      manyFiles(PAGE_SIZE + 1);
      await render();
      await click(button(NEXT_LABEL));
      await click(button(removeLabel("file-01.txt")));

      expect([pagerText(), rows().length, names()[0]]).toStrictEqual([
        undefined,
        PAGE_SIZE,
        "file-51.txt",
      ]);
    });

    it("pages each group of the snapshot's save on its own, and the files removed from the list", async () => {
      putFile(REPORT, "%PDF report");
      manyFiles(PAGE_SIZE + 1, "notUploaded", [[REPORT]]);
      await render({ snapshot: true });

      expect([
        groupHeadings(),
        rows().length,
        [...container.querySelectorAll(".pager span")].map(
          ({ textContent }) => textContent
        ),
      ]).toStrictEqual([
        ["Not known to be on the network (51)", "Changed since upload (1)"],
        PAGE_SIZE + 1,
        ["1–50 of 51"],
      ]);
      await click(button(NEXT_LABEL));
      expect(names()).toStrictEqual(["file-01.txt", "report.pdf"]);
      await click(button(PREVIOUS_LABEL));
      await click(button(REMOVE_SELECTED_LABEL));
      await click(button(removedFilesLabel(PAGE_SIZE + 2)));
      expect([rows().length, pagerText()]).toStrictEqual([
        PAGE_SIZE,
        "1–50 of 52",
      ]);
      await click(button(NEXT_LABEL));
      expect(rows()).toHaveLength(2);
    });

    it("finds files by name or folder from eleven files on: the files found are shown, Select all and Remove Selected act on them, and no match says so", async () => {
      putFile(NOTES, "my notes");
      manyFiles(11, undefined, [[NOTES]]);
      await render();
      await typeInto(findBox(), "Desktop");

      expect([names(), findBox().placeholder]).toStrictEqual([
        ["notes.txt"],
        FIND_LABEL,
      ]);
      await click(container.querySelector(".all input") as Element);
      await typeInto(findBox(), "file-1");
      expect([
        names(),
        container.querySelector<HTMLInputElement>(".all input")?.checked,
      ]).toStrictEqual([["file-11.txt", "file-10.txt"], true]);
      await click(button(REMOVE_SELECTED_LABEL));
      await typeInto(findBox(), "zzz");
      expect(container.querySelector(".empty")?.textContent).toBe(
        noMatchText("zzz")
      );
      await typeInto(findBox(), "");
      expect([
        names().length,
        boxOf(NOTES).checked,
        mockPending.removed,
      ]).toStrictEqual([10, false, [fileN(10), fileN(11)]]);
    });

    it("has the All private box set the files found alone while the Find box filters the list", async () => {
      putFile(NOTES, "my notes");
      manyFiles(11, undefined, [[NOTES]]);
      await render();
      await typeInto(findBox(), "notes");
      await click(privateBox());
      await typeInto(findBox(), "");

      expect([
        pillsOf().filter((pill) => pill === "private").length,
        pillOf(NOTES, "private").checked,
        privateBox().checked,
      ]).toStrictEqual([1, true, false]);
    });

    it("shows files handed over to be chosen on their page, the Find box cleared, the first one's box focused", async () => {
      manyFiles(PAGE_SIZE + 1);
      await render();
      await typeInto(findBox(), "zzz");
      act(() => chooseInFilesToUpdate([fileN(1)]));
      await settle();

      expect([
        findBox().value,
        names(),
        pagerText(),
        document.activeElement === boxOf(fileN(1)),
      ]).toStrictEqual(["", ["file-01.txt"], "51–51 of 51", true]);
    });
  });

  describe("saving the OS snapshot", () => {
    it("opened to save the snapshot (its argument, taken off the process), lists every file not on the network as it is, all checked, the newest first, under an intro that says what happens", async () => {
      twoKinds();
      await render({ snapshot: true });

      expect(mockArgument).toHaveBeenCalledWith(
        "FilesToUpdate",
        "snapshot",
        undefined
      );
      expect([intro(), SNAPSHOT_INTRO_TEXT]).toStrictEqual([
        SNAPSHOT_INTRO_TEXT,
        "Your OS snapshot is the list of your files, kept with your wallet, so that you can get them back in another browser. Files already on the Autonomi network are only listed. The files below are not known to be on the network: when you press the button, the network says which are there already (they cost nothing) and what uploading the rest costs; you see the price before you pay.",
      ]);
      expect([
        names(),
        rows().map((row) => row.querySelector("input")?.checked),
      ]).toStrictEqual([
        ["notes.txt", "report.pdf"],
        [true, true],
      ]);
      expect([footerStatus(), STATE_TEXTS.notUploaded]).toStrictEqual([
        "2 files, 19 bytes",
        "Not known to be on the network",
      ]);
    });

    it("lists the files in two groups, each under its heading with a count and its own box that has its files go up private: the files only in this OS checked, the changed ones as the setting says", async () => {
      twoKinds();
      await render({ snapshot: true });

      expect(groupHeadings()).toStrictEqual([
        "Not known to be on the network (1)",
        "Changed since upload (1)",
      ]);
      expect(groupHeading("changed", 2)).toBe("Changed since upload (2)");
      expect(
        [...container.querySelectorAll(".group-head label")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([GROUP_PRIVATE_LABEL, GROUP_PRIVATE_LABEL]);
      expect(GROUP_PRIVATE_LABEL).toBe("All private");
      expect(groupBoxes().map((box) => box.checked)).toStrictEqual([
        true,
        false,
      ]);
    });

    it("starts the box of the files only in this OS as the setting says new uploads go up: unchecked when they go up public", async () => {
      loadSettings({ newUploads: "public" });

      try {
        twoKinds();
        await render({ snapshot: true });

        expect(groupBoxes().map((box) => box.checked)).toStrictEqual([
          false,
          false,
        ]);
      } finally {
        resetSettings();
      }
    });

    it("has its bottom button read Upload all and save the snapshot", async () => {
      twoKinds();
      await render({ snapshot: true });

      expect(button(SNAPSHOT_UPLOAD_ALL_LABEL).disabled).toBe(false);
      expect(SNAPSHOT_UPLOAD_ALL_LABEL).toBe(
        "Upload all and save the snapshot"
      );
    });

    it("has a file only in this OS (its group's box checked) and a changed file uploaded private before on Private, the others on Public, no Upload of a row's own, and a note under the groups in the box's place", async () => {
      threeFiles();
      putFile(NOTES, "my notes");
      await privateRecordOf(A);
      listFiles([NOTES, "notUploaded"], [A], [B], [C]);
      await render({ snapshot: true });

      expect(
        rows().map((row) => [
          row.querySelector(".name")?.textContent,
          row.querySelector<HTMLInputElement>(".pills input:checked")?.value,
        ])
      ).toStrictEqual([
        ["notes.txt", "private"],
        ["a.txt", "private"],
        ["b.txt", "public"],
        ["c.txt", "public"],
      ]);
      expect(
        container.querySelectorAll('.file button[aria-label^="Upload "]')
      ).toHaveLength(0);
      expect(container.querySelector("footer .visibility")).toBeNull();
      expect(
        container.querySelector("footer .snapshot-note")?.textContent
      ).toBe(SNAPSHOT_PRIVATE_NOTE);
      expect(SNAPSHOT_PRIVATE_NOTE).toBe(
        "Private: only you can open the file. The OS keeps its key, and your snapshot keeps it too. Public: anyone with the file's address can open it, and a public snapshot you share lists it. A file uploaded as private before stays private."
      );
    });

    it("has the changed group's box make every file of it private, and the local group's unchecked make those public; the batch follows each", async () => {
      twoKinds();
      await render({ snapshot: true });
      await click(groupBoxes()[1]);

      const bothPrivate = pillsOf();

      await click(groupBoxes()[0]);

      expect([bothPrivate, pillsOf()]).toStrictEqual([
        ["private", "private"],
        ["public", "private"],
      ]);

      await click(button(SNAPSHOT_UPLOAD_ALL_LABEL));

      expect(container.querySelector(".question .note")?.textContent).toBe(
        MIXED_FILES_NOTE
      );

      await click(button("Pay"));

      expect(uploadedBy()).toStrictEqual([
        ["notes.txt", "public"],
        ["report.pdf", "private"],
        ["notes.txt", "public"],
        ["report.pdf", "private"],
      ]);
      expect(syncRecordOf(NOTES)).toMatchObject({
        address: addressOf("notes.txt"),
      });
      expect(syncRecordOf(REPORT)?.dataMap).toBe(dataMapTextOf("report.pdf"));
    });

    it("has the changed group's box start as the setting says new versions of public files go up", async () => {
      loadSettings({ publicFileNewVersions: "private" });

      try {
        twoKinds();
        await render({ snapshot: true });

        expect(groupBoxes().map((box) => box.checked)).toStrictEqual([
          true,
          true,
        ]);
        expect(pillsOf()).toStrictEqual(["private", "private"]);
      } finally {
        resetSettings();
      }
    });

    it("lists the files removed from the list earlier in their group, unchecked, each saying so and without a trash button", async () => {
      twoKinds();
      putFile(A, "aaa aaa");
      leaveOut([A]);
      await render({ snapshot: true });

      expect(groupHeadings()).toStrictEqual([
        "Not known to be on the network (1)",
        "Changed since upload (2)",
      ]);
      expect([names(), boxOf(A).checked]).toStrictEqual([
        ["notes.txt", "report.pdf", "a.txt"],
        false,
      ]);
      expect([statusOf(A), LEFT_OUT_TEXT]).toStrictEqual([
        LEFT_OUT_TEXT,
        "Left out of Files to update earlier",
      ]);
      expect(rowOf(A).querySelector("button.trash")).toBeNull();
      expect(rowOf(REPORT).querySelector("button.trash")).not.toBeNull();
    });

    it("uploads a file removed earlier once it is checked, with the rest: the button says Upload selected… until then", async () => {
      twoKinds();
      putFile(A, "aaa aaa");
      leaveOut([A]);
      await render({ snapshot: true });

      expect(button(SNAPSHOT_UPLOAD_SELECTED_LABEL).disabled).toBe(false);

      await click(boxOf(A));
      await click(button(SNAPSHOT_UPLOAD_ALL_LABEL));
      await click(button("Pay"));

      expect(mockStored).toStrictEqual(["notes.txt", "report.pdf", "a.txt"]);
      expect(mockStartListBackup).toHaveBeenCalledTimes(1);
    });

    it("uploads each group as its box says at first, the files only in this OS private and the changed ones public, priced and asked once, then saves the file list once: the setting's backup after uploads is not run for this batch", async () => {
      loadSettings({ backUpListAfterUpload: true });

      try {
        twoKinds();
        await render({ snapshot: true });
        await click(button(SNAPSHOT_UPLOAD_ALL_LABEL));

        expect([
          question(),
          container.querySelector(".question .note")?.textContent,
          mockStartListBackup.mock.calls.length,
        ]).toStrictEqual([
          "Upload 2 files for about 0.0006 ANT? Each file is a separate payment your wallet will confirm.",
          MIXED_FILES_NOTE,
          0,
        ]);

        await click(button("Pay"));

        expect(uploadedBy()).toStrictEqual([
          ["notes.txt", "public"],
          ["notes.txt", "private"],
          ["report.pdf", "public"],
          ["notes.txt", "private"],
          ["report.pdf", "public"],
        ]);
        expect([
          syncRecordOf(NOTES)?.dataMap,
          syncRecordOf(REPORT)?.address,
        ]).toStrictEqual([dataMapTextOf("notes.txt"), addressOf("report.pdf")]);
        expect([mockStartListBackup.mock.calls, mockBackupSaw]).toStrictEqual([
          [["FilesToUpdate"]],
          [],
        ]);
        expect([ended(), names()]).toStrictEqual(["2 uploaded.", []]);
      } finally {
        resetSettings();
      }
    });

    it("records a file only in this OS that the network holds already as a public file when its price is asked, free, its row saying so, and asks for the rest alone", async () => {
      twoKinds();
      mockPrices.set("notes.txt", ["stored"]);
      await render({ snapshot: true });
      await click(button(SNAPSHOT_UPLOAD_ALL_LABEL));

      expect([
        names(),
        syncRecordOf(NOTES)?.address,
        syncRecordOf(NOTES)?.dataMap,
        PUBLIC_ALREADY_TEXT,
      ]).toStrictEqual([
        ["report.pdf"],
        addressOf("notes.txt"),
        undefined,
        "Already on the Autonomi network as a public file: nothing to pay.",
      ]);
      expect(question()).toBe(
        "Upload 1 file for about 0.0003 ANT? Your wallet will confirm the payment."
      );

      await click(button("Pay"));

      expect([
        uploadedBy(),
        ended(),
        mockStartListBackup.mock.calls.length,
      ]).toStrictEqual([
        [
          ["notes.txt", "public"],
          ["report.pdf", "public"],
          ["report.pdf", "public"],
        ],
        "2 uploaded.",
        1,
      ]);
    });

    it("leaves a file unchecked as it is, off the network: Upload selected and save the snapshot uploads the rest, then saves the list", async () => {
      twoKinds();
      await render({ snapshot: true });
      await click(boxOf(NOTES));

      expect(SNAPSHOT_UPLOAD_SELECTED_LABEL).toBe(
        "Upload selected and save the snapshot"
      );

      await click(button(SNAPSHOT_UPLOAD_SELECTED_LABEL));
      await click(button("Pay"));

      expect(mockStored).toStrictEqual(["report.pdf"]);
      expect(syncRecordOf(NOTES)).toBeUndefined();
      expect(mockStartListBackup).toHaveBeenCalledTimes(1);
      expect(names()).toStrictEqual(["notes.txt"]);
    });

    it("saves the file list at once when nothing is checked, and when nothing is left to upload", async () => {
      twoKinds();
      await render({ snapshot: true });
      await click(container.querySelector(".all input") as Element);

      expect([
        button(SNAPSHOT_SAVE_LABEL).disabled,
        SNAPSHOT_SAVE_LABEL,
      ]).toStrictEqual([false, "Save the snapshot"]);

      await click(button(SNAPSHOT_SAVE_LABEL));

      expect([
        mockUploadCalls,
        mockStartListBackup.mock.calls.length,
      ]).toStrictEqual([[], 1]);

      act(() => mockPublishPending({ files: [] }));

      expect([
        container.querySelector(".empty")?.textContent,
        SNAPSHOT_EMPTY_TEXT,
      ]).toStrictEqual([
        SNAPSHOT_EMPTY_TEXT,
        "Nothing to upload: every file is on the Autonomi network as it is.",
      ]);

      await click(button(SNAPSHOT_SAVE_LABEL));

      expect(mockStartListBackup).toHaveBeenCalledTimes(2);
    });

    it("cancelled, saves nothing: it says so, and keeps its button", async () => {
      twoKinds();
      await render({ snapshot: true });
      await click(button(SNAPSHOT_UPLOAD_ALL_LABEL));
      await click(button("Cancel"));

      expect(mockStartListBackup).not.toHaveBeenCalled();
      expect(ended()).toBe(
        `${CANCELLED_TEXT} 2 not uploaded. ${SNAPSHOT_NOT_SAVED_TEXT}`
      );
      expect(SNAPSHOT_NOT_SAVED_TEXT).toBe("The OS snapshot was not saved.");
      expect(button(SNAPSHOT_UPLOAD_ALL_LABEL).disabled).toBe(false);
      expect(intro()).toBe(SNAPSHOT_INTRO_TEXT);
    });

    it("waits for a backup under way from elsewhere to end before it saves the list, once", async () => {
      twoKinds();
      await render({ snapshot: true });
      await click(button(SNAPSHOT_UPLOAD_ALL_LABEL));
      act(() => mockPublishBackup({ running: true, startedBy: "Settings" }));
      await click(button("Pay"));

      expect(ended()).toBe("2 uploaded.");
      expect(mockStartListBackup).not.toHaveBeenCalled();

      act(() => mockPublishBackup({ running: false, startedBy: undefined }));

      expect(mockStartListBackup).toHaveBeenCalledTimes(1);
    });

    it("from Save OS Snapshot in its header, turns into the snapshot's save while files are not on the network, and saves the list at once when all are; Back to the list leaves it", async () => {
      putFile(NOTES, "my notes");
      listFiles([NOTES, "notUploaded"]);
      await render();

      expect(container.querySelector(".empty")?.textContent).toBe(EMPTY_TEXT);

      await click(button(BACK_UP_NOW_LABEL));

      expect([
        intro(),
        names(),
        mockStartListBackup.mock.calls.length,
      ]).toStrictEqual([SNAPSHOT_INTRO_TEXT, ["notes.txt"], 0]);

      await click(button(BACK_TO_LIST_LABEL));

      expect([intro(), names()]).toStrictEqual([INTRO_TEXT, []]);

      act(() => mockPublishPending({ files: [] }));
      await click(button(BACK_UP_NOW_LABEL));

      expect(mockStartListBackup.mock.calls).toStrictEqual([["FilesToUpdate"]]);
      expect(intro()).toBe(INTRO_TEXT);
    });

    it("told to save the snapshot while it runs (its argument set on it), turns into the snapshot's save", async () => {
      twoKinds();
      await render();

      expect(names()).toStrictEqual(["report.pdf"]);

      mockProcess.snapshot = true;
      act(() => mockPublishPending({}));
      await settle();

      expect([names(), intro()]).toStrictEqual([
        ["notes.txt", "report.pdf"],
        SNAPSHOT_INTRO_TEXT,
      ]);
      expect(mockArgument).toHaveBeenCalledWith(
        "FilesToUpdate",
        "snapshot",
        undefined
      );
    });

    it("handed files to choose while saving the snapshot, goes back to the list with those chosen", async () => {
      twoKinds();
      await render({ snapshot: true });
      act(() => chooseInFilesToUpdate([REPORT]));
      await settle();

      expect([intro(), names(), boxOf(REPORT).checked]).toStrictEqual([
        INTRO_TEXT,
        ["report.pdf"],
        true,
      ]);
    });
  });

  describe("private files' notes", () => {
    it("says in the question's note who will read the files: anyone, the holders of their keys, or some of each", () => {
      const cost = { atto: PRICE, text: "0.0003 ANT" };

      expect(
        questionNote({ cost, kind: "one", name: "a.txt", visibility: "public" })
      ).toBe(PUBLIC_NOTE);
      expect(
        questionNote({
          cost,
          kind: "one",
          name: "a.txt",
          visibility: "private",
        })
      ).toBe(PRIVATE_FILE_NOTE);
      expect(
        questionNote({ count: 3, kind: "all", privateCount: 0, total: PRICE })
      ).toBe(PUBLIC_FILES_NOTE);
      expect(
        questionNote({ count: 3, kind: "all", privateCount: 3, total: PRICE })
      ).toBe(PRIVATE_FILES_NOTE);
      expect(
        questionNote({
          agreed: PRICE,
          count: 2,
          kind: "more",
          left: PRICE,
          privateCount: 1,
          total: PRICE,
        })
      ).toBe(MIXED_FILES_NOTE);
    });
  });
});
