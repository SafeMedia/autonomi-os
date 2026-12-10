import { basename, dirname } from "path";
import { blake3 } from "@noble/hashes/blake3";
import { bytesToHex } from "@noble/hashes/utils";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as ReactModule from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AutonomiAddFile, {
  COMPUTER_TEXT,
  SAVE_ANT_TEXT,
  SAVING_TEXT,
} from "components/apps/AutonomiAddFile";
import {
  ADD_FILE_SOURCE,
  ALREADY_LISTED_TEXT,
  ANT_LATER_TEXT,
  APP_DATA_TEXT,
  BATCH_QUESTION_TEXT,
  CHANGED_SINCE_CHOSEN_TEXT,
  CHANGED_WHILE_READ_TEXT,
  contentTypeOf,
  COPY_ALL_TEXT,
  COPY_LINK_TEXT,
  DROP_NOTE,
  DROP_TEXT,
  dropEffectFor,
  EMPTY_FILE_TEXT,
  FILE_GONE_TEXT,
  FOLDER_TEXT,
  IN_ARCHIVE_TEXT,
  IN_ARCHIVE_UPLOADED_TEXT,
  KEPT_IN_OS_TEXT,
  NO_ADDRESSES_TEXT,
  NO_NAME_TEXT,
  NOT_CHECKED_TEXT,
  NOT_KEPT_TEXT,
  NOT_SAVED_TEXT,
  OS_DOCUMENT_TEXT,
  PRIVATE_ANT_TEXT,
  PRIVATE_BEFORE_TEXT,
  PRIVATE_LINK_NOTE,
  PRIVATE_LINK_TEXT,
  PRIVATE_UPLOADED_TEXT,
  PUBLIC_BEFORE_TEXT,
  publicBeforeFilesText,
  SAVE_ALL_ANT_TEXT,
  SHARE_HINT_FILES_TEXT,
  SHARE_HINT_TEXT,
  STORED_NOTE,
  TOO_LARGE_TEXT,
  TOO_SMALL_TEXT,
  UNREADABLE_FILE_TEXT,
  UPLOAD_ALL_TEXT,
  UPLOADED_PRIVATE_DONE_TEXT,
  UPLOADED_PUBLIC_DONE_TEXT,
  VISIBILITY_NOTES,
} from "components/apps/AutonomiAddFile/functions";
import {
  ADD_FILE_WINDOW,
  KEY_IN_BROWSER_TEXT,
  KEY_IN_SNAPSHOT_TEXT,
  KEY_ON_COMPUTER_TEXT,
  KEYS_IN_BROWSER_TEXT,
} from "components/apps/AutonomiAddFile/SnapshotNote";
import type * as BackUpAfterUploadsModule from "components/apps/FilesToUpdate/backUpAfterUploads";
import { endText } from "components/apps/FilesToUpdate/batch";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as UseFilePickerModule from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as FileSystemContext from "contexts/fileSystem";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import { CONNECT_WALLET_TEXT } from "hooks/useAutonomiUploadFlow";
import {
  BACK_UP_NOW_LABEL,
  FINISHING_LABEL,
  UPDATE_SNAPSHOT_LABEL,
} from "hooks/useListBackup";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import type * as AntCoreModule from "utils/apps/antCore";
import {
  decodeManifest,
  encodeDataMap,
  encodeManifest,
  singleFileManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import { manifestBytesOf } from "utils/apps/autonomiLinks";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  answerListBackup,
  LIST_BACKUPS_KEY,
  listBackupSnapshot,
  resetListBackup,
  startListBackup,
} from "utils/apps/backUpList";
import { CANCELLED_TEXT as BATCH_CANCELLED_TEXT } from "utils/apps/batchUpload";
import {
  AUTONOMI_SYNC_RECORDS,
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  syncRecordOf,
} from "utils/apps/fileSync";
import type * as ListBackupModule from "utils/apps/listBackup";
import type * as ListKeyModule from "utils/apps/listKey";
import { type ListKeys } from "utils/apps/listKey";
import type * as ListPointerModule from "utils/apps/listPointer";
import {
  BACKUP_NOTE,
  type BackupQuestion,
  backupQuestionText,
  CANCELLED_TEXT,
  type PublishCallbacks,
  type PublishOutcome,
} from "utils/apps/listPointer";
import {
  type AntFilesStorage,
  type KeptAntFile,
  setAntFilesStorage,
} from "utils/apps/privateAntFiles";
import { uploadedFileOfSource } from "utils/apps/uploadedFile";
import { type JournalEntry, setJournalStore } from "utils/apps/uploadJournal";
import {
  answerUpload,
  resetUploads,
  resumeUpload,
  setUploadsStorage,
  type UploadItem,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { DESKTOP_PATH } from "utils/constants";
import { loadSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";
import { AUTH_CHANGE_EVENT } from "utils/wallet";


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
type PendingPick = {
  options: FilePickerOptions;
  resolve: (paths: null | string[]) => void;
};

// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;
const USER = `0x${"5".repeat(40)}`;
const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const DATA_MAP = encodeDataMap({
  chunks: Uint8Array.from({ length: 68 }, (_, index) => index),
  kind: "embedded",
});
const DATA_MAP_TEXT = Buffer.from(DATA_MAP).toString("base64");
const TRANSACTION = `0x${"f".repeat(64)}`;
const DOCUMENTS = "/Users/Public/Documents";
const PICTURES = "/Users/Public/Pictures";
const OS_FILE = `${DOCUMENTS}/report.pdf`;
const OS_BYTES = Buffer.from("%PDF-1.7 a report");
const OS_HASH = bytesToHex(blake3(new Uint8Array(OS_BYTES)));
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
const PRICE_TEXT = `Uploading costs 0.0003 ANT. ${VISIBILITY_NOTES.public}PayCancel`;
const PRIVATE_PRICE_TEXT = `Uploading costs 0.0003 ANT. ${VISIBILITY_NOTES.private}PayCancel`;

const LIST_KEYS: ListKeys = {
  listKey: {} as unknown as CryptoKey,
  ownerSeed: new Uint8Array(32),
  pointerAddress: "c".repeat(64),
  wallet: USER,
};
const SNAPSHOT_QUESTION: BackupQuestion = {
  kind: "backup",
  list: { atto: "4", text: "4 attos" },
  pointer: { atto: "1", text: "1 atto" },
  total: { atto: "5", text: "5 attos" },
};

const mockOpen = jest.fn();
let mockProcess: { autonomiFolder?: string; url?: string };
let mockMounts: Record<string, { getName: () => string }>;
const mockOsFiles = new Map<string, Buffer>();
const mockFolders = new Set([DESKTOP_PATH, DOCUMENTS, PICTURES]);
const mockTimes = new Map<string, number>();
const mockClock = { now: 1_760_000_000_000 };
const mockFsLog: string[] = [];

const mockPutFile = (path: string, data: Buffer | string): void => {
  mockClock.now += 1;
  mockOsFiles.set(path, Buffer.from(data));
  mockTimes.set(path, mockClock.now);
};
let mockAntFiles: "garbled" | "normal" | "unwritable";
let mockRecordsUnwritable: boolean;
const mockUpdateFolder = jest.fn(
  (_folder: string, _newFile?: string, _oldFile?: string) => Promise.resolve()
);
const mockWriteFile = jest.fn(
  (path: string, data: Buffer | string, overwrite = false) => {
    mockFsLog.push(`write ${path}`);

    if (mockAntFiles === "unwritable" && path.endsWith(".ant")) {
      return Promise.reject(new Error("The storage is full"));
    }

    if (mockOsFiles.has(path) && !overwrite) {
      return Promise.reject(
        Object.assign(new Error("EEXIST"), { code: "EEXIST" })
      );
    }

    mockPutFile(path, data);

    return Promise.resolve(true);
  }
);
const mockReadFile = jest.fn((path: string) => {
  mockFsLog.push(`read ${path}`);

  if (mockAntFiles === "garbled" && path.endsWith(".ant")) {
    return Promise.resolve(Buffer.from("garbled"));
  }

  return Promise.resolve(mockOsFiles.get(path) ?? Buffer.from(""));
});
const mockDeletePath = jest.fn((path: string) => {
  mockFsLog.push(`delete ${path}`);

  return Promise.resolve(mockOsFiles.delete(path) || mockFolders.delete(path));
});
const mockUnlink = jest.fn((path: string) => {
  mockFsLog.push(`delete ${path}`);

  return Promise.resolve(mockOsFiles.delete(path));
});
const mockExists = jest.fn((path: string) =>
  Promise.resolve(mockOsFiles.has(path) || mockFolders.has(path))
);
const mockStat = jest.fn((path: string) => {
  const file = mockOsFiles.get(path);

  mockFsLog.push(`stat ${path}`);

  return Promise.resolve({
    isDirectory: () => mockFolders.has(path),
    isFile: () => !mockFolders.has(path),
    mtimeMs: mockTimes.get(path) ?? 0,
    size: file ? file.length : mockFolders.has(path) ? 4096 : -1,
  });
});
const mockPicks: PendingPick[] = [];
const mockPickFile = jest.fn(
  (options: FilePickerOptions) =>
    new Promise<null | string[]>((resolve) => {
      mockPicks.push({ options, resolve });
    })
);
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

const mockCorePaymentError = (error: unknown): Error =>
  new Error(
    `payment error: ${error instanceof Error ? error.message : String(error)}`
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
    mockStored.push(String(options.name));

    return {
      file:
        options.visibility === "private"
          ? { dataMap: DATA_MAP, name: options.name }
          : { address: ADDRESS, name: options.name },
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

const mockBackUpAfterUploads = jest.fn<undefined, []>();
const mockDeriveListKeys = jest.fn(() => Promise.resolve(LIST_KEYS));
const mockBuildList = jest.fn((_antFiles?: readonly KeptAntFile[]) =>
  Promise.resolve(Uint8Array.from([1, 2, 3]))
);
const mockSnapshotHold: { until?: Promise<void> } = {};
const mockPublishList = jest.fn(
  async (
    _bytes: Uint8Array,
    _keys: ListKeys,
    { confirm }: PublishCallbacks
  ): Promise<PublishOutcome> => {
    if (!(await confirm(SNAPSHOT_QUESTION))) {
      return { paid: false, status: "cancelled", text: CANCELLED_TEXT };
    }

    await mockSnapshotHold.until;

    return { counter: "1", listAddress: "e".repeat(64), status: "published" };
  }
);

jest.mock<Partial<typeof BackUpAfterUploadsModule>>(
  "components/apps/FilesToUpdate/backUpAfterUploads",
  () => ({ backUpAfterUploads: () => mockBackUpAfterUploads() })
);
jest.mock<Partial<typeof ListKeyModule>>("utils/apps/listKey", () => ({
  ...jest.requireActual<typeof ListKeyModule>("utils/apps/listKey"),
  deriveListKeys: () => mockDeriveListKeys(),
}));
jest.mock<Partial<typeof ListPointerModule>>("utils/apps/listPointer", () => ({
  ...jest.requireActual<typeof ListPointerModule>("utils/apps/listPointer"),
  publishList: (bytes, keys, callbacks) =>
    mockPublishList(bytes, keys, callbacks),
  // eslint-disable-next-line unicorn/no-null -- the pointer module's answer for no snapshot yet
  readListAddress: () => Promise.resolve(null),
}));
jest.mock<Partial<typeof ListBackupModule>>("utils/apps/listBackup", () => ({
  ...jest.requireActual<typeof ListBackupModule>("utils/apps/listBackup"),
  buildListPayload: (_records, _keys, _savedAt, antFiles) =>
    mockBuildList(antFiles),
}));
const mockProcessListeners = new Set<() => void>();

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    jest.requireActual<typeof ReactModule>("react").useSyncExternalStore(
      (listener: () => void) => {
        mockProcessListeners.add(listener);

        return () => mockProcessListeners.delete(listener);
      },
      () => mockProcess
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      deletePath: mockDeletePath,
      exists: mockExists,
      readFile: mockReadFile,
      stat: mockStat,
      unlink: mockUnlink,
      updateFolder: mockUpdateFolder,
      writeFile: mockWriteFile,
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
  useRootFs: () =>
    ({
      mntMap: mockMounts,
      mountList: Object.keys(mockMounts),
    }) as unknown as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof UseFilePickerModule>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: () => mockPickFile,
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
  getWalletProvider: () => ({ request: mockWalletRequest }),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  leaseAutonomiClient: (() =>
    mockLease()) as unknown as typeof AutonomiSource.leaseAutonomiClient,
}));

const bytesOf = (blob: Blob): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () =>
      resolve(Buffer.from(reader.result as ArrayBuffer))
    );
    reader.addEventListener("error", () => reject(reader.error as Error));
    // oxlint-disable-next-line unicorn/prefer-blob-reading-methods -- jsdom's Blob has no arrayBuffer()
    reader.readAsArrayBuffer(blob);
  });

const SEED =
  "/ip4/203.0.113.1/udp/4001/webrtc-direct/certhash/uEi/p2p/12D3KooW";
const mockStaged = new Map<string, Uint8Array>();
const mockStoredRecords: string[] = [];
let mockSessions: number;
const mockAddressOf = (name: string): string =>
  Buffer.from(name).toString("hex").padEnd(64, "0").slice(0, 64);
const mockStagingSession = (options: {
  blob: Blob;
  contentType: string;
  name: string;
  sessionId: string;
  withholdDataMap: boolean;
}): { close: () => void; next: () => Promise<unknown> } => ({
  close: () => {
    // empty
  },
  next: async () => {
    const content = await bytesOf(options.blob);

    mockStaged.set(`${options.sessionId}:0`, new Uint8Array(content));

    return {
      file: {
        address: ADDRESS,
        blake3: "",
        chunks: [],
        content_type: options.contentType,
        data_map_size: 0,
        name: options.name,
        records: [],
        size: content.length,
      },
      firstIndex: 0,
      records: [{ address: mockAddressOf(options.name), size: content.length }],
      ...(options.withholdDataMap ? { dataMap: DATA_MAP } : {}),
    };
  },
});

class MockGlueClient {
  private readonly ending = new AbortController();

  public connect(core: unknown): Promise<unknown> {
    return Promise.resolve({
      capabilities: ["chunk_protocol"],
      endpoint: { multiaddr: SEED },
      payment: core,
    });
  }

  public close(): void {
    this.ending.abort(new Error("WebRTC client pool closed"));
  }

  public free(): void {
    // empty
  }

  public async uploadRecords(
    batch: { records: { address: string; size: number }[] },
    core: unknown,
    load: (index: number) => Promise<Uint8Array>,
    payForQuotes: (
      network: unknown,
      quotes: unknown,
      persist: unknown
    ) => Promise<{ totalAmount: string; transactionHash?: string }>,
    report: (message: string, details?: { phase: string }) => void,
    _checkpoint: unknown,
    onCheckpoint: (value: string) => Promise<void>
  ): Promise<unknown> {
    report("Quoted record 1/2", { phase: "preparing" });
    await mockPause("quoting", this.ending.signal);
    if (this.ending.signal.aborted) throw this.ending.signal.reason;
    await onCheckpoint("batch-checkpoint");

    let receipt: Awaited<ReturnType<typeof payForQuotes>>;

    try {
      receipt = await payForQuotes(core, QUOTES, () => Promise.resolve());
    } catch (error) {
      throw mockCorePaymentError(error);
    }

    for (const [index, record] of batch.records.entries()) {
      // eslint-disable-next-line no-await-in-loop
      const bytes = await load(index);

      if (bytes.length !== record.size) {
        throw new Error("The record read back wrong");
      }

      mockStoredRecords.push(record.address);
      report(`Stored new record ${index + 1}/${batch.records.length}`, {
        phase: "uploading",
      });
    }

    return {
      paymentMode: "single",
      replicas: 5,
      storageCostAtto: receipt.totalAmount,
      transactionHash: receipt.transactionHash,
    };
  }
}

jest.mock(
  "ant-sdk-staging",
  () => ({
    loadStagedRecord: (sessionId: string, index: number) => {
      const content = mockStaged.get(`${sessionId}:${index}`);

      return content
        ? Promise.resolve(content)
        : Promise.reject(
            new Error(`Staged upload record ${index + 1} is missing`)
          );
    },
    newStagingSessionId: () => `session-${(mockSessions += 1)}`,
    openStagingSession: (options: Parameters<typeof mockStagingSession>[0]) =>
      mockStagingSession(options),
    requestPersistentStaging: () => Promise.resolve(),
    stagingBudget: () => Promise.resolve(Number.POSITIVE_INFINITY),
  }),
  { virtual: true }
);
jest.mock(
  "ant-sdk-record-store",
  () => ({
    deleteStagedSession: (sessionId: string) => {
      for (const key of mockStaged.keys()) {
        if (key.startsWith(`${sessionId}:`)) mockStaged.delete(key);
      }

      return Promise.resolve();
    },
  }),
  { virtual: true }
);
jest.mock<Partial<typeof AntCoreModule>>("utils/apps/antCore", () => ({
  ...jest.requireActual<typeof AntCoreModule>("utils/apps/antCore"),
  loadAntCore: (() =>
    Promise.resolve({
      glue: {
        BrowserNetworkClient: MockGlueClient,
        decodeMerklePaymentReceipt: () => ({
          totalAmount: "0",
          winnerPoolHash: "",
        }),
        encryptPublicFile: () => ({}),
        initSync: () => true,
        parseWebRtcDirectMultiaddr: (seed: string) => ({ multiaddr: seed }),
        pointerAddress: () => "",
      },
      sdk: {
        createManualPaymentProvider: mockManualPayment,
        getBrowserCapabilities: () => ({
          features: {},
          operations: {
            media: { available: false, missing: [] },
            uploadBlob: { available: true, missing: [] },
          },
        }),
        getNetworkDefaults: () =>
          Promise.resolve({
            id: "mainnet",
            payment: NETWORK,
            rpcUrl: "",
            seeds: [SEED],
          }),
        initializeWasm: () => Promise.resolve(),
      },
    })) as unknown as typeof AntCoreModule.loadAntCore,
}));
const mockJournalEntries = new Map<string, JournalEntry>();
const mockJournalStore = {
  delete: (id: string) => {
    mockJournalEntries.delete(id);

    return Promise.resolve();
  },
  entries: () => Promise.resolve([...mockJournalEntries.values()]),
  put: (entry: JournalEntry) => {
    mockJournalEntries.set(entry.id, entry);

    return Promise.resolve();
  },
};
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

const settle = async (): Promise<void> => {
  for (let round = 0; round < 10; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (
  process: {
    autonomiFolder?: string;
    autonomiVisibility?: "private" | "public";
    url?: string;
  } = {}
): Promise<void> => {
  mockProcess = process;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AutonomiAddFile id="AutonomiAddFile" />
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

const findButton = (text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === text
  );

const button = (text: string): HTMLButtonElement => {
  const match = findButton(text);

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

const field = (text: string): HTMLInputElement => {
  const label = [...container.querySelectorAll("label")].find(
    (element) => element.textContent === text
  );
  const input = label
    ? container.querySelector(`[id="${label.htmlFor}"]`)
    : undefined;

  if (!(input instanceof HTMLInputElement)) throw new Error(`No field ${text}`);

  return input;
};

const type = async (input: HTMLInputElement, value: string): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

const text = (selector: string): string =>
  container.querySelector(selector)?.textContent?.trim() ?? "";

const statusLine = (): string => text(".status");

const detail = (term: string): string => {
  const dt = [...container.querySelectorAll("dt")].find(
    (element) => element.textContent === term
  );

  return dt?.nextElementSibling?.textContent?.trim() ?? "";
};

const chooseOnComputer = async (file: File): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>("input[type=file]");

  if (!input) throw new Error("No chooser");

  act(() => {
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const chooseOnComputerMany = async (files: File[]): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>("input[type=file]");

  if (!input) throw new Error("No chooser");

  act(() => {
    Object.defineProperty(input, "files", {
      configurable: true,
      value: files,
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const removeListed = async (name: string): Promise<void> => {
  const remove = container.querySelector<HTMLButtonElement>(
    `button[aria-label="Remove ${name}"]`
  );

  if (!remove) throw new Error(`No Remove for ${name}`);

  await click(remove);
};

const photo = (): File =>
  new File(["hello world"], "photo.jpg", { type: "image/jpeg" });
const second = (): File =>
  new File(["another one"], "second.txt", { type: "text/plain" });

const rowNames = (): string[] =>
  [...container.querySelectorAll(".files li .name")].map(
    (element) => element.textContent ?? ""
  );
const rowStates = (): string[] =>
  [...container.querySelectorAll(".files li")].map((row) =>
    [...row.querySelectorAll(".state")]
      .map((element) => element.textContent)
      .join(" | ")
  );
const rowAddresses = (): string[] =>
  [...container.querySelectorAll<HTMLInputElement>(".files li .address")].map(
    ({ value }) => value
  );
const settleBatch = async (): Promise<void> => {
  for (let round = 0; round < 12; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await settle();
  }
};

const laidOut = (): jest.Mock => {
  const page = container.firstElementChild;
  const status = container.querySelector(".status");
  const scrollTo = jest.fn();

  if (!(page instanceof HTMLElement) || !status) {
    throw new Error("No page or status");
  }

  Object.assign(page, {
    getBoundingClientRect: () => ({ bottom: 600, top: 0 }),
    scrollTo,
  });
  Object.defineProperty(page, "scrollTop", {
    configurable: true,
    value: 40,
  });
  Object.assign(status, {
    getBoundingClientRect: () => ({ bottom: 820, top: 700 }),
  });

  return scrollTo;
};

const dropZone = (): HTMLElement => {
  const zone = container.querySelector<HTMLElement>(".drop-zone");

  if (!zone) throw new Error("No drop area");

  return zone;
};

const dragEvent = (
  name: string,
  { effectAllowed = "all", files = [], folder = false, paths }: DragCarries = {}
): Event => {
  const event = new Event(name, { bubbles: true, cancelable: true });

  Object.defineProperty(event, "dataTransfer", {
    value: {
      dropEffect: "none",
      effectAllowed,
      files,
      getData: (format: string) =>
        format === "application/json" && paths ? JSON.stringify(paths) : "",
      items: files.map((file) => ({
        getAsFile: () => file,
        kind: "file",
        webkitGetAsEntry: () => ({ isDirectory: folder }),
      })),
    },
  });

  return event;
};

type DragCarries = {
  effectAllowed?: string;
  files?: File[];
  folder?: boolean;
  paths?: string[];
};

const dropEffectOf = (event: Event): string =>
  (event as Event & { dataTransfer: { dropEffect: string } }).dataTransfer
    .dropEffect;

const dropOn = async (carries: DragCarries): Promise<void> => {
  act(() => {
    dropZone().dispatchEvent(dragEvent("drop", carries));
  });
  await settle();
};

const pickerAnswers = async (paths: null | string[]): Promise<void> => {
  const pending = mockPicks.shift();

  if (!pending) throw new Error("No file picker open");

  act(() => pending.resolve(paths));
  await settle();
};

const chooseInOs = async (path: string): Promise<void> => {
  await click(button("Choose files in this OS"));
  await pickerAnswers([path]);
};

const antPaths = (): string[] =>
  [...mockOsFiles.keys()].filter((path) => path.endsWith(".ant"));

const copyLinks = (): HTMLButtonElement[] =>
  [...container.querySelectorAll("button")].filter(
    (element) => element.textContent?.trim() === COPY_LINK_TEXT
  );

const deletes = (): string[] =>
  mockFsLog.filter((entry) => entry.startsWith("delete"));

const letGo = async (name: string): Promise<void> => {
  const resume = mockWaiting.get(name);

  if (!resume) throw new Error(`The upload does not wait at ${name}`);

  mockWaiting.delete(name);
  act(() => resume());
  await settle();
};

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  const resolvers: (() => void)[] = [];
  const promise = new Promise<void>((resolve) => {
    resolvers.push(resolve);
  });

  return { promise, resolve: () => resolvers.forEach((end) => end()) };
};

const ANT_INDEX = "/Users/Public/AppData/Ant/index.sqlite";
const APP_OWN = "/AppData/demo-app/notes.json";

const dropped = async (path: string): Promise<void> => {
  mockProcess = { ...mockProcess, url: path };
  act(() => mockProcessListeners.forEach((listener) => listener()));
  await settle();
};

const uploadOsFile = async (plan: Plan = {}): Promise<void> => {
  mockPlan = plan;
  mockPutFile(OS_FILE, OS_BYTES);
  await render({ url: OS_FILE });
  await click(button("Upload to Autonomi"));
};

const uploadComputerFile = async (plan: Plan = {}): Promise<void> => {
  mockPlan = plan;
  await render({ autonomiFolder: DESKTOP_PATH });
  await chooseOnComputer(photo());
  await click(button("Upload to Autonomi"));
};

const twoComputerFiles = async (): Promise<void> => {
  await render({ autonomiFolder: DESKTOP_PATH });
  await chooseOnComputerMany([photo(), second()]);
};

const uploadOsFilePrivately = async (plan: Plan = {}): Promise<void> => {
  mockPlan = plan;
  mockPutFile(OS_FILE, OS_BYTES);
  await render({ url: OS_FILE });
  await click(field("Private"));
  await click(button("Upload to Autonomi"));
};

const storeItem = (): undefined | UploadItem =>
  uploadsSnapshot().current[0] ?? uploadsSnapshot().earlier[0];

const saveAnt = async (): Promise<void> => {
  await click(button(SAVE_ANT_TEXT));
};

const antBytesOf = (name: string, size: number): Buffer =>
  Buffer.from(encodeManifest(singleFileManifest(name, size, ADDRESS)));

const snapshotQuestion = (): HTMLElement | null =>
  container.querySelector("[role=group][aria-label=Confirm]");

const answerSnapshot = async (answer: "Cancel" | "Pay"): Promise<void> => {
  const match = [
    ...(snapshotQuestion()?.querySelectorAll("button") ?? []),
  ].find((element) => element.textContent?.trim() === answer);

  if (!match) throw new Error(`No ${answer} in the question`);

  await click(match);
};

const layerFolders = (): Set<string> => {
  const folders = new Set(mockFolders);

  for (const path of [...mockOsFiles.keys(), ...mockFolders]) {
    for (let at = dirname(path); at !== "/"; at = dirname(at)) {
      folders.add(at);
    }
  }

  return folders;
};

const writableLayer = {
  readdir: (
    folder: string,
    callback: (error?: Error, names?: string[]) => void
  ): void =>
    callback(undefined, [
      ...new Set(
        [...mockOsFiles.keys(), ...layerFolders()]
          .filter((path) => dirname(path) === folder)
          .map((path) => basename(path))
      ),
    ]),
  stat: (
    path: string,
    _isLstat: boolean,
    callback: (error?: Error, stats?: object) => void
  ): void => {
    const file = mockOsFiles.get(path);

    callback(undefined, {
      isDirectory: () => layerFolders().has(path),
      isFile: () => file !== undefined,
      size: file?.length ?? -1,
    });
  },
};

const antFilesStorage = (): AntFilesStorage => ({
  readFile: (path) => {
    const bytes = mockOsFiles.get(path);

    return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(path));
  },
  rootFs: {
    _getFs: () => ({
      fs: {
        getOverlayedFileSystems: () => ({
          readable: writableLayer,
          writable: writableLayer,
        }),
      },
    }),
    mntMap: mockMounts,
  } as unknown as RootFileSystem,
});

const recordOtherUpload = (): Promise<boolean> =>
  recordUploaded({
    address: ADDRESS,
    blake3: OS_HASH,
    contentType: "application/pdf",
    mtimeMs: 1,
    name: "report.pdf",
    path: OS_FILE,
    size: OS_BYTES.length,
    uploadedAt: 1,
  });

const snapshotNoted = (wallet: string, readAt?: number): void =>
  localStorage.setItem(
    LIST_BACKUPS_KEY,
    JSON.stringify({
      [wallet]: {
        at: 1,
        files: 1,
        listAddress: "d".repeat(64),
        pointerAddress: "c".repeat(64),
        ...(readAt !== undefined && { readAt }),
      },
    })
  );

describe("the Add files to Autonomi window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    container = document.createElement("div");
    mockMounts = {};
    mockAntFiles = "normal";
    mockRecordsUnwritable = false;
    mockCurrentUser = USER;
    mockPlan = {};
    mockSnapshotHold.until = undefined;
    mockStaged.clear();
    mockStoredRecords.length = 0;
    mockSessions = 0;
    mockJournalEntries.clear();
    setJournalStore(mockJournalStore);
    loadSettings({ newUploads: "public" });
    resetListBackup();
    localStorage.removeItem(LIST_BACKUPS_KEY);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: mockWriteText },
    });
    setUploadsStorage({
      exists: (path) => Promise.resolve(mockOsFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        Promise.resolve(mockOsFiles.get(path) ?? Buffer.from("")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockPutFile(path, Buffer.from(data));

        return Promise.resolve(true);
      },
    });
    setSyncStorage({
      exists: (path) =>
        Promise.resolve(mockOsFiles.has(path) || mockFolders.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) => {
        const bytes = mockOsFiles.get(path);

        return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(path));
      },
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        if (mockRecordsUnwritable) {
          return Promise.reject(new Error("The storage is full"));
        }

        mockPutFile(path, Buffer.from(data));

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
  });

  afterEach(async () => {
    if (mounted) closeWindow();
    await settle();
    setJournalStore();
    container.remove();
    mockOsFiles.clear();
    mockTimes.clear();
    mockFolders.clear();
    [DESKTOP_PATH, DOCUMENTS, PICTURES].forEach((folder) =>
      mockFolders.add(folder)
    );
    mockFsLog.length = 0;
    mockPicks.length = 0;
    mockStored.length = 0;
    mockWaiting.clear();
    mockRecovery.payments.length = 0;
    mockAdapterOptions = undefined;
    resetUploads();
    resetSyncRecords();
    sessionStorage.clear();
    loadSettings({});
    jest.clearAllMocks();
  });

  describe("as an app", () => {
    it("is a window of 500 by 620 with its own icon, opened from menus only", () => {
      expect(processDirectory.AutonomiAddFile).toMatchObject({
        defaultSize: { height: 620, width: 500 },
        icon: "/System/Icons/autonomi_add_file.webp",
        title: "Add files to Autonomi",
      });
      expect(processDirectory.AutonomiAddFile.singleton).toBeUndefined();
    });
  });

  describe("choosing a file", () => {
    it("offers a file of this computer or of the OS, side by side, and nothing to upload yet", async () => {
      await render({ autonomiFolder: DESKTOP_PATH });

      const row = button("Choose files on this computer").parentElement;

      expect([...(row?.children ?? [])]).toStrictEqual([
        button("Choose files on this computer"),
        button("Choose files in this OS"),
      ]);
      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(container.querySelector("dl")).toBeNull();
    });

    it("opens the browser's own chooser for a file of this computer", async () => {
      const opened = jest
        .spyOn(HTMLInputElement.prototype, "click")
        .mockReturnValue(undefined);

      await render();
      await click(button("Choose files on this computer"));

      expect(opened).toHaveBeenCalledTimes(1);
      expect(opened.mock.contexts[0]).toBe(
        container.querySelector("input[type=file]")
      );
      opened.mockRestore();
    });

    it("shows the file of this computer chosen: its name, size and where from", async () => {
      await render();
      await chooseOnComputer(photo());

      expect(text(".chosen .name")).toBe("photo.jpg");
      expect(text(".chosen .size")).toBe("11 bytes");
      expect(text(".chosen .from")).toBe(COMPUTER_TEXT);
      expect(
        container.querySelector<HTMLElement>(".chosen img")?.dataset.src
      ).toBe("/System/Icons/photo.webp");
    });

    it("asks the OS's file picker, in open mode, for a file of the OS", async () => {
      await render({ autonomiFolder: PICTURES });
      await click(button("Choose files in this OS"));

      expect(mockPicks[0].options).toMatchObject({
        directory: PICTURES,
        mode: "open",
      });

      mockPutFile(OS_FILE, OS_BYTES);
      await pickerAnswers([OS_FILE]);

      expect(text(".chosen .name")).toBe("report.pdf");
      expect(text(".chosen .from")).toBe(OS_FILE);
    });

    it("keeps what was chosen when the picker is cancelled, and adds another chosen to the list", async () => {
      await render();
      await chooseOnComputer(photo());
      await click(button("Choose files in this OS"));
      await pickerAnswers(CANCELLED);

      expect(text(".chosen .name")).toBe("photo.jpg");

      mockPutFile(OS_FILE, OS_BYTES);
      await click(button("Choose files in this OS"));
      await pickerAnswers([OS_FILE]);

      expect(mockPicks).toHaveLength(0);
      expect(text(".chosen .name")).toBe("");
      expect(rowNames()).toStrictEqual(["photo.jpg", "report.pdf"]);
    });

    it("has the file of the OS it was opened with already chosen", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });

      expect(text(".chosen .name")).toBe("report.pdf");
      expect(text(".chosen .size")).toBe(`${OS_BYTES.length} bytes`);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("ignores a file picked in the OS once an upload has started", async () => {
      const other = `${PICTURES}/other.txt`;

      mockPutFile(OS_FILE, OS_BYTES);
      mockPutFile(other, Buffer.from("another file"));
      await render({ url: OS_FILE });
      await click(button("Choose files in this OS"));
      await click(button("Upload to Autonomi"));
      await pickerAnswers([other]);

      expect(text(".chosen .name")).toBe("report.pdf");
      expect(statusLine()).toBe(PRICE_TEXT);

      await click(button("Pay"));

      expect(mockClient.upload.mock.calls[0][1]).toMatchObject({
        name: "report.pdf",
      });
      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
      expect(syncRecordOf(other)).toBeUndefined();
    });

    it("ignores a file of this computer chosen while an upload runs", async () => {
      await uploadOsFile();
      await chooseOnComputer(photo());

      expect(text(".chosen .name")).toBe("report.pdf");
      expect(statusLine()).toBe(PRICE_TEXT);
    });

    it("says so when the file of the OS cannot be read", async () => {
      await render({ url: `${DOCUMENTS}/gone.txt` });

      expect(text("[role=alert]")).toBe(UNREADABLE_FILE_TEXT);
      expect(button("Upload to Autonomi").disabled).toBe(true);
    });
  });

  describe("dropping a file", () => {
    it("has a drop area holding the choices, which says what it takes", async () => {
      await render();

      expect([
        text(".drop-zone .drop-text"),
        text(".drop-zone .note"),
        dropZone().contains(button("Choose files on this computer")),
        dropZone().contains(button("Choose files in this OS")),
      ]).toStrictEqual([DROP_TEXT, DROP_NOTE, true, true]);
    });

    it("shows a drag over it as one it takes, until the drag leaves", async () => {
      await render();
      act(() => {
        dropZone().dispatchEvent(dragEvent("dragover", { files: [photo()] }));
      });

      const { over } = dropZone().dataset;

      act(() => {
        dropZone().dispatchEvent(dragEvent("dragleave"));
      });

      expect([over, dropZone().dataset.over]).toStrictEqual([
        "true",
        undefined,
      ]);
    });

    it("asks a drag for an effect it allows: a copy of files of this computer, the move the OS's own drag of its files allows alone", async () => {
      await render();

      const asked = ["all", "move"].map((effectAllowed) => {
        const event = dragEvent("dragover", {
          effectAllowed,
          files: [photo()],
        });

        act(() => {
          dropZone().dispatchEvent(event);
        });

        return dropEffectOf(event);
      });

      expect(asked).toStrictEqual(["copy", "move"]);
      expect(
        [
          "copy",
          "copyLink",
          "copyMove",
          "uninitialized",
          "linkMove",
          "link",
        ].map(dropEffectFor)
      ).toStrictEqual(["copy", "copy", "copy", "copy", "move", "link"]);
    });

    it("takes a file of this computer dropped on it as the browser's chooser gives one: nothing is written to the OS", async () => {
      await render({ autonomiFolder: DESKTOP_PATH });
      await dropOn({ files: [photo()] });

      expect([
        text(".chosen .name"),
        text(".chosen .from"),
        button("Upload to Autonomi").disabled,
        mockWriteFile.mock.calls.length,
      ]).toStrictEqual(["photo.jpg", COMPUTER_TEXT, false, 0]);
    });

    it("takes a file dragged from the OS's desktop or File Explorer, by its path", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render();
      await dropOn({ paths: [OS_FILE] });

      expect([text(".chosen .name"), text(".chosen .from")]).toStrictEqual([
        "report.pdf",
        OS_FILE,
      ]);
    });

    it("lists several dropped at once, of this computer or of the OS, with their size together", async () => {
      const other = `${PICTURES}/other.txt`;

      mockPutFile(OS_FILE, OS_BYTES);
      mockPutFile(other, Buffer.from("another file"));
      await render();
      await dropOn({ files: [photo(), second()] });

      const fromComputer = rowNames();

      await dropOn({ paths: [OS_FILE, other] });

      expect(fromComputer).toStrictEqual(["photo.jpg", "second.txt"]);
      expect(rowNames()).toStrictEqual([
        "photo.jpg",
        "second.txt",
        "report.pdf",
        "other.txt",
      ]);
      expect(text(".files-head .count")).toMatch(/^4 files, .+ together$/);
      expect(text("[role=alert]")).toBe("");
    });

    it("leaves folders dropped with files out, and says so", async () => {
      await render();
      await dropOn({
        files: [photo(), new File([], "Holiday")],
        folder: true,
      });

      expect(rowNames()).toStrictEqual([]);
      expect(text("[role=alert]")).toBe(FOLDER_TEXT);
    });

    it("refuses a folder, of this computer or of the OS, saying so", async () => {
      await render();
      await dropOn({ files: [new File([], "Holiday")], folder: true });

      const fromComputer = [text("[role=alert]"), text(".chosen .name")];

      await dropOn({ paths: [PICTURES] });

      expect([
        fromComputer,
        [text("[role=alert]"), text(".chosen .name")],
      ]).toStrictEqual([
        [FOLDER_TEXT, ""],
        [FOLDER_TEXT, ""],
      ]);
    });

    it("ignores a drop while an upload runs", async () => {
      await uploadOsFile();
      await dropOn({ files: [photo()] });

      expect([text(".chosen .name"), statusLine()]).toStrictEqual([
        "report.pdf",
        PRICE_TEXT,
      ]);
    });
  });

  describe("several files", () => {
    it("lists them with their size together; Remove takes one out, back to one file's details, and Remove all the rest", async () => {
      await twoComputerFiles();

      expect(rowNames()).toStrictEqual(["photo.jpg", "second.txt"]);
      expect(text(".files-head .count")).toBe("2 files, 22 bytes together");

      await removeListed("photo.jpg");

      expect([text(".chosen .name"), rowNames()]).toStrictEqual([
        "second.txt",
        [],
      ]);

      await removeListed("second.txt");

      expect([
        text(".chosen .name"),
        button("Upload to Autonomi").disabled,
      ]).toStrictEqual(["", true]);
    });

    it("does not list the same file twice, and says so", async () => {
      const file = photo();

      await render();
      await chooseOnComputer(file);
      await chooseOnComputer(file);

      expect(text(".chosen .name")).toBe("photo.jpg");
      expect(rowNames()).toStrictEqual([]);
      expect(text("[role=alert]")).toBe(ALREADY_LISTED_TEXT(1));
    });

    it("uploads them as one batch: prepared, priced together, the price put once, and nothing paid before Pay", async () => {
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStoredRecords).toStrictEqual([]);
      expect(text("[role=group][aria-label=Confirm] p")).toBe(
        BATCH_QUESTION_TEXT("0.0003 ANT", 2)
      );
    });

    it("pays once for all of them, stores every record, then shows each file's address, which Copy all addresses copies as a list", async () => {
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Pay");
      await settleBatch();

      expect([
        mockWalletPay.mock.calls.length,
        mockStoredRecords,
      ]).toStrictEqual([
        1,
        [mockAddressOf("photo.jpg"), mockAddressOf("second.txt")],
      ]);
      expect([rowStates(), rowAddresses()]).toStrictEqual([
        ["Uploaded.", "Uploaded."],
        [ADDRESS, ADDRESS],
      ]);
      expect(statusLine()).toBe(
        `${endText({ failed: 0, notUploaded: 0, retained: 0, uploaded: 2 })}${COPY_ALL_TEXT}${SAVE_ALL_ANT_TEXT}`
      );

      await click(button(COPY_ALL_TEXT));

      expect(mockWriteText).toHaveBeenCalledWith(
        `photo.jpg\t${ADDRESS}\nsecond.txt\t${ADDRESS}`
      );
      expect(
        uploadsSnapshot()
          .earlier.map(({ name, state }) => `${name} ${state}`)
          .sort()
      ).toStrictEqual(["photo.jpg uploaded", "second.txt uploaded"]);
    });

    it("pays nothing when the price is declined, says so on each row, and lets the prepared records go", async () => {
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Cancel");
      await settleBatch();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStoredRecords).toStrictEqual([]);
      expect(rowStates()).toStrictEqual([
        BATCH_CANCELLED_TEXT,
        BATCH_CANCELLED_TEXT,
      ]);
      expect([mockStaged.size, mockJournalEntries.size]).toStrictEqual([0, 0]);
    });

    it("saves the Autonomi file of each private file of this computer as soon as it is uploaded, as nothing else holds its key", async () => {
      await twoComputerFiles();
      await click(field("Private"));
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Pay");
      await settleBatch();

      expect(antPaths().sort()).toStrictEqual([
        `${DESKTOP_PATH}/photo.jpg.ant`,
        `${DESKTOP_PATH}/second.txt.ant`,
      ]);
      expect(rowAddresses()).toStrictEqual([]);
      expect(
        rowStates().every((state) => state.includes(PRIVATE_UPLOADED_TEXT))
      ).toBe(true);
      expect([
        findButton(COPY_ALL_TEXT),
        statusLine().includes(NO_ADDRESSES_TEXT),
      ]).toStrictEqual([undefined, true]);
    });

    it("copies one private file's link from its row, the bytes of its Autonomi file, for that file alone", async () => {
      await twoComputerFiles();
      await click(field("Private"));
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Pay");
      await settleBatch();

      expect(copyLinks()).toHaveLength(2);

      await click(copyLinks()[0]);

      expect(mockWriteText).toHaveBeenCalledTimes(1);
      expect(manifestBytesOf(mockWriteText.mock.calls[0][0])).toStrictEqual(
        new Uint8Array(
          mockOsFiles.get(`${DESKTOP_PATH}/photo.jpg.ant`) as Buffer
        )
      );
      expect([copyLinks().length, findButton("Copied")]).toStrictEqual([
        1,
        expect.anything(),
      ]);
    });

    it("keeps the record of a file of the OS among them and backs the list up once; Save Autonomi files writes the others' .ant files beside it", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      await chooseOnComputer(photo());

      expect(rowNames()).toStrictEqual(["report.pdf", "photo.jpg"]);

      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Pay");
      await settleBatch();

      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
      expect(mockBackUpAfterUploads).toHaveBeenCalledTimes(1);

      await click(button(SAVE_ALL_ANT_TEXT));

      expect(antPaths()).toStrictEqual([`${DOCUMENTS}/photo.jpg.ant`]);
      expect(findButton(SAVE_ALL_ANT_TEXT)).toBeUndefined();
    });

    it("stops a batch closed before its price is agreed to, with nothing paid and nothing kept", async () => {
      mockPlan = { pauses: ["quoting"] };
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();

      closeWindow();
      await settleBatch();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStoredRecords).toStrictEqual([]);
      expect([mockStaged.size, mockJournalEntries.size]).toStrictEqual([0, 0]);
    });
  });

  describe("the price, in view and on the upload's row", () => {
    it("scrolls the page down to one file's price and its Pay as they come", async () => {
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseOnComputer(photo());

      const scrollTo = laidOut();

      await click(button("Upload to Autonomi"));

      expect(statusLine()).toBe(PRICE_TEXT);
      expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: 272 });
    });

    it("scrolls the page down to a batch's price and its Pay as they come", async () => {
      await twoComputerFiles();

      const scrollTo = laidOut();

      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();

      expect(snapshotQuestion()).not.toBeNull();
      expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: 272 });
    });

    it("pays one file's price from its row in the upload widget, and takes its own question down", async () => {
      await uploadComputerFile();

      const item = storeItem();

      act(() => answerUpload(item?.id ?? "", true));
      await settleBatch();

      expect([
        item?.answerable,
        findButton("Pay"),
        mockWalletPay.mock.calls.length,
      ]).toStrictEqual([true, undefined, 1]);
    });

    it("pays a batch's price from its row in the upload widget, and takes its own question down", async () => {
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();

      const row = uploadsSnapshot().current.find(
        ({ answerable }) => answerable
      );

      act(() => answerUpload(row?.id ?? "", true));
      await settleBatch();

      expect([
        Boolean(snapshotQuestion()),
        mockWalletPay.mock.calls.length,
        rowStates(),
      ]).toStrictEqual([false, 1, ["Uploaded.", "Uploaded."]]);
    });
  });

  describe("data the OS keeps for itself (AppData)", () => {
    it.each([ANT_INDEX, APP_OWN])(
      "refuses %s handed to the window, saying why, unread",
      async (path) => {
        mockPutFile(path, Buffer.from("SQLite format 3"));
        await render({ url: path });

        expect(text("[role=alert]")).toBe(APP_DATA_TEXT);
        expect(container.querySelector(".chosen")).toBeNull();
        expect(button("Upload to Autonomi").disabled).toBe(true);
        expect(mockFsLog.filter((entry) => entry.endsWith(path))).toStrictEqual(
          []
        );
      }
    );

    it("refuses the OS's own record of its uploads, which holds private files' keys, unread", async () => {
      mockPutFile(AUTONOMI_SYNC_RECORDS, Buffer.from("[]\n"));
      await render({ url: AUTONOMI_SYNC_RECORDS });

      expect(text("[role=alert]")).toBe(OS_DOCUMENT_TEXT);
      expect(container.querySelector(".chosen")).toBeNull();
      expect(button("Upload to Autonomi").disabled).toBe(true);
    });

    it("refuses a file of AppData dropped on the window, the file chosen before kept", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      mockPutFile(ANT_INDEX, Buffer.from("SQLite format 3"));
      await render({ url: OS_FILE });
      await dropped(ANT_INDEX);

      expect(text("[role=alert]")).toBe(APP_DATA_TEXT);
      expect(text(".chosen .name")).toBe("report.pdf");
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("refuses a file of AppData the OS's picker answers with", async () => {
      mockPutFile(APP_OWN, Buffer.from('{"a": 1}'));
      await render();
      await chooseInOs(APP_OWN);

      expect(text("[role=alert]")).toBe(APP_DATA_TEXT);
      expect(button("Upload to Autonomi").disabled).toBe(true);
    });

    it("neither opens the picker in a folder of AppData it was opened for, nor saves an Autonomi file there", async () => {
      await render({ autonomiFolder: "/Users/Public/AppData/Ant" });
      await click(button("Choose files in this OS"));
      await pickerAnswers(CANCELLED);
      await chooseOnComputer(photo());

      expect(mockPicks).toStrictEqual([]);
      expect(mockPickFile.mock.calls[0][0].directory).toBeUndefined();
      expect(detail("After the upload")).toBe(
        ANT_LATER_TEXT("photo.jpg.ant", DESKTOP_PATH, "public")
      );
    });

    it("uploads nothing of AppData, and asks no price", async () => {
      mockPutFile(ANT_INDEX, Buffer.from("SQLite format 3"));
      await render({ url: ANT_INDEX });
      await click(button("Upload to Autonomi"));

      expect(mockClient.upload).not.toHaveBeenCalled();
      expect(statusLine()).toBe("");
      expect(uploadsSnapshot().current).toStrictEqual([]);
    });
  });

  describe("the details", () => {
    it("are the file's name, its type from the browser, its size, and Private or Public, with what the choice means", async () => {
      await render();
      await chooseOnComputer(photo());

      expect(field("Name").value).toBe("photo.jpg");
      expect(field("Type").value).toBe("image/jpeg");
      expect(detail("Size")).toBe("11 bytes (11 bytes)");
      expect(detail("Visibility")).toBe(
        `PrivatePublic${VISIBILITY_NOTES.public}`
      );
    });

    it("offer Private and Public, Public chosen as new uploads go up public, saying under them what the choice made means, and how to share a private one", async () => {
      await render();
      await chooseOnComputer(photo());

      expect(field("Public").checked).toBe(true);
      expect(field("Private").checked).toBe(false);

      await click(field("Private"));

      expect(field("Private").checked).toBe(true);
      expect(field("Public").checked).toBe(false);
      expect(detail("Visibility")).toBe(
        `PrivatePublic${VISIBILITY_NOTES.private}${SHARE_HINT_TEXT}`
      );
    });

    it("say, once Private is chosen, that the OS keeps the file's key where it keeps a public file's address, for the next file too", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      await click(field("Private"));

      expect(text(".stored")).toBe(STORED_NOTE("private"));
      expect(detail("After the upload")).toBe(KEPT_IN_OS_TEXT("private"));
      expect(KEPT_IN_OS_TEXT("private")).toBe(
        "The file stays where it is; its key is kept in the OS."
      );

      await removeListed("report.pdf");
      await chooseOnComputer(photo());

      expect(field("Private").checked).toBe(true);
      expect(detail("After the upload")).toBe(
        ANT_LATER_TEXT("photo.jpg.ant", DOCUMENTS, "private")
      );
    });

    it("lock the choice while an upload runs, as the name and type are", async () => {
      await uploadOsFile();

      expect(field("Public").disabled).toBe(true);
      expect(field("Private").disabled).toBe(true);
      expect(field("Name").disabled).toBe(true);

      await click(button("Cancel"));

      expect(field("Private").disabled).toBe(false);
    });

    it("take the type of a file of the OS from its extension, offering common types", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });

      const list = container.querySelector(
        `[id="${field("Type").getAttribute("list") ?? ""}"]`
      );

      expect(field("Type").value).toBe("application/pdf");
      expect(list?.querySelectorAll("option").length).toBeGreaterThan(10);
    });

    it("type Markdown as Markdown and .bin as bytes, before the browser's type and the OS's", () => {
      expect(
        [
          contentTypeOf("notes.md"),
          contentTypeOf("NOTES.MD", "text/plain"),
          contentTypeOf("notes.markdown"),
          contentTypeOf("data.bin", "application/macbinary"),
        ].join(" ")
      ).toBe(
        "text/markdown text/markdown text/markdown application/octet-stream"
      );
      expect(contentTypeOf("photo.png", "image/x-png")).toBe("image/x-png");
      expect(contentTypeOf("notes.txt")).toBe("text/plain");
      expect(contentTypeOf("data.xyz")).toBe("application/octet-stream");
    });

    it("type a Markdown file of the OS as Markdown, and a .bin of this computer as bytes", async () => {
      mockPutFile(`${DOCUMENTS}/notes.md`, Buffer.from("# Notes"));
      await render({ url: `${DOCUMENTS}/notes.md` });

      expect(field("Type").value).toBe("text/markdown");

      await removeListed("notes.md");
      await chooseOnComputer(
        new File(["bytes"], "data.bin", { type: "application/macbinary" })
      );

      expect(field("Type").value).toBe("application/octet-stream");
    });

    it("say plainly what Autonomi keeps of the file", async () => {
      await render();
      await chooseOnComputer(photo());

      expect(text(".stored")).toBe(STORED_NOTE("public"));
      expect(STORED_NOTE("public")).toBe(
        "The network keeps only the file's bytes; the OS keeps its name and size with its address."
      );
    });

    it("type a file the OS knows no type of as bytes", async () => {
      mockPutFile(`${DOCUMENTS}/data.xyz`, OS_BYTES);
      await render({ url: `${DOCUMENTS}/data.xyz` });

      expect(field("Type").value).toBe("application/octet-stream");
    });

    it("say where Save Autonomi file saves a file of this computer's: the folder the window is for, else the Desktop", async () => {
      await render({ autonomiFolder: PICTURES });
      await chooseOnComputer(photo());

      expect(detail("After the upload")).toBe(
        `Its address can be saved as photo.jpg.ant in ${PICTURES} once it is uploaded.`
      );

      closeWindow();
      container.remove();
      await render();
      await chooseOnComputer(photo());

      expect(detail("After the upload")).toBe(
        ANT_LATER_TEXT("photo.jpg.ant", DESKTOP_PATH, "public")
      );
    });

    it("say that a file of the OS stays where it is, its address kept in the OS", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });

      expect(detail("After the upload")).toBe(KEPT_IN_OS_TEXT("public"));
      expect(KEPT_IN_OS_TEXT("public")).toBe(
        "The file stays where it is; its address is kept in the OS."
      );
    });

    it("repair a name that breaks the portable rules, and say how", async () => {
      await render();
      await chooseOnComputer(photo());
      await type(field("Name"), "notes:v2.txt");

      expect(text(".hint")).toBe(
        "Saved as notes_v2.txt: a name cannot hold :."
      );
      expect(detail("After the upload")).toBe(
        ANT_LATER_TEXT("notes_v2.txt.ant", DESKTOP_PATH, "public")
      );
    });

    it("keep a name of nothing usable from being uploaded", async () => {
      await render();
      await chooseOnComputer(photo());
      await type(field("Name"), "...");

      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(text(".upload > .note")).toBe(NO_NAME_TEXT);
    });
  });

  describe("who may read it, until the user chooses", () => {
    it("starts a new file on Private, as new uploads go up at first, saying Public is the one to share by a link", async () => {
      loadSettings({});
      await render();
      await chooseOnComputer(photo());

      expect([field("Private").checked, field("Public").checked]).toStrictEqual(
        [true, false]
      );
      expect(detail("Visibility")).toBe(
        `PrivatePublic${VISIBILITY_NOTES.private}${SHARE_HINT_TEXT}`
      );
      expect(SHARE_HINT_TEXT).toBe("To share it by a link, choose Public.");
    });

    it("starts a new file on Public when new uploads go up public", async () => {
      await render();
      await chooseOnComputer(photo());

      expect(field("Public").checked).toBe(true);
      expect(detail("Visibility")).toBe(
        `PrivatePublic${VISIBILITY_NOTES.public}`
      );
    });

    it("starts a file of the OS uploaded public before on Public, though new uploads go up private; Private then says the version uploaded then stays public", async () => {
      loadSettings({});
      await recordOtherUpload();
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });

      const started = field("Public").checked;

      await click(field("Private"));

      expect(started).toBe(true);
      expect(detail("Visibility")).toBe(
        `PrivatePublic${VISIBILITY_NOTES.private}${PUBLIC_BEFORE_TEXT}`
      );
    });

    it("starts a file of the OS uploaded public before on Private when new versions of public files go up private", async () => {
      loadSettings({ publicFileNewVersions: "private" });
      await recordOtherUpload();
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });

      expect(field("Private").checked).toBe(true);
      expect(container.textContent).toContain(PUBLIC_BEFORE_TEXT);
    });

    it("starts as its opener asks: Public for a file made to be shared, though new uploads go up private", async () => {
      loadSettings({});
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ autonomiVisibility: "public", url: OS_FILE });

      expect(field("Public").checked).toBe(true);
    });

    it("keeps the choice made from one file to the next, and lets a file uploaded before start as it went", async () => {
      loadSettings({});
      await render();
      await chooseOnComputer(photo());
      await click(field("Public"));
      await removeListed("photo.jpg");
      await chooseOnComputer(second());

      const kept = field("Public").checked;

      await removeListed("second.txt");
      await recordOtherUpload();
      mockPutFile(OS_FILE, OS_BYTES);
      await chooseInOs(OS_FILE);

      expect([kept, field("Public").checked]).toStrictEqual([true, true]);
    });

    it("starts several files on Private, saying how to share them, and how many were uploaded public before", async () => {
      loadSettings({});
      await recordOtherUpload();
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      await chooseOnComputer(photo());

      expect(field("Private").checked).toBe(true);
      expect(detail("Visibility")).toContain(publicBeforeFilesText(1));

      await removeListed("report.pdf");
      await chooseOnComputer(second());

      expect(detail("Visibility")).toBe(
        `PrivatePublic${VISIBILITY_NOTES.private}${SHARE_HINT_FILES_TEXT}`
      );
      expect(publicBeforeFilesText(2)).toBe(
        "2 of them were uploaded as public files before: Private makes their new versions private, and the ones uploaded then stay public."
      );
    });

    it("says, once several files went up private, that their keys are in this browser only until the OS snapshot is saved, with Save OS Snapshot", async () => {
      loadSettings({});
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Pay");
      await settleBatch();

      expect(antPaths()).toHaveLength(2);
      expect(statusLine()).toContain(KEYS_IN_BROWSER_TEXT);
      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(false);
      expect(text(".keep-key")).toContain(KEYS_IN_BROWSER_TEXT);
    });

    it("says nothing of keys once several files went up public", async () => {
      await twoComputerFiles();
      await click(button(UPLOAD_ALL_TEXT(2)));
      await settleBatch();
      await answerSnapshot("Pay");
      await settleBatch();

      expect(statusLine()).not.toContain(KEYS_IN_BROWSER_TEXT);
      expect(container.querySelector(".keep-key")).toBeNull();
    });
  });

  describe("the size guard", () => {
    it.each([
      ["an empty file", 0, EMPTY_FILE_TEXT],
      ["a file of 2 bytes", 2, TOO_SMALL_TEXT],
      ["a file over 1 GB", 1_000_000_001, TOO_LARGE_TEXT],
    ])(
      "keeps %s from being uploaded, saying why",
      async (_label, size, why) => {
        const file = new File(["abc"], "big.bin");

        Object.defineProperty(file, "size", { value: size });
        await render();
        await chooseOnComputer(file);

        expect(button("Upload to Autonomi").disabled).toBe(true);
        expect(text(".upload > .note")).toBe(why);
      }
    );
  });

  describe("uploading", () => {
    it("connects a wallet first when none is", async () => {
      mockCurrentUser = "";
      await uploadComputerFile();

      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
      expect(mockConnectWallet.mock.invocationCallOrder[0]).toBeLessThan(
        mockLease.mock.invocationCallOrder[0]
      );
      expect(statusLine()).toBe(PRICE_TEXT);
    });

    it("uploads nothing when no wallet is connected, and says why", async () => {
      mockCurrentUser = "";
      mockConnectWallet.mockRejectedValueOnce(
        new Error("The connection request was rejected.", {
          cause: { code: 4001 },
        })
      );
      await uploadComputerFile();

      expect(statusLine()).toBe(CONNECT_WALLET_TEXT);
      expect(mockLease).not.toHaveBeenCalled();
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });

    it("shows the price, the file public for good, with Pay and Cancel, before anything is paid", async () => {
      await uploadComputerFile();

      expect(statusLine()).toBe(PRICE_TEXT);
      expect(button("Pay").title).toBe("300000000000000 attos");
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockStored).toStrictEqual([]);
    });

    it("pays nothing, and keeps no record or Autonomi file, when the price is cancelled", async () => {
      await uploadOsFile();
      await click(button("Cancel"));

      expect(statusLine()).toBe("Upload cancelled. Nothing was paid.");
      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(antPaths()).toStrictEqual([]);
      expect(syncRecordOf(OS_FILE)).toBeUndefined();
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
    });

    it("uploads the file of this computer itself, by its name and type, public unless told otherwise", async () => {
      await uploadComputerFile();

      const [[input, options]] = mockClient.upload.mock.calls;

      expect(input).toBeInstanceOf(File);
      expect((input as File).name).toBe("photo.jpg");
      expect(options).toMatchObject({
        contentType: "image/jpeg",
        name: "photo.jpg",
        visibility: "public",
      });
    });

    it("uploads a private file when Private is chosen, saying what that means at the price", async () => {
      await uploadOsFilePrivately();

      expect(statusLine()).toBe(PRIVATE_PRICE_TEXT);

      await click(button("Pay"));

      expect(mockClient.upload.mock.calls[0][1]).toMatchObject({
        name: "report.pdf",
        visibility: "private",
      });
      expect(storeItem()).toMatchObject({ private: true, state: "uploaded" });
      expect(storeItem()?.address).toBeUndefined();
    });

    it("uploads the bytes of a file of the OS, by the name and type given", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      await type(field("Name"), "Annual report.pdf");
      await type(field("Type"), "application/x-report");
      await click(button("Upload to Autonomi"));

      const [[input, options]] = mockClient.upload.mock.calls;

      await expect(bytesOf(input)).resolves.toStrictEqual(OS_BYTES);
      expect(options).toMatchObject({
        contentType: "application/x-report",
        name: "Annual report.pdf",
      });
    });

    it("is an item of the uploads store, as Add files to Autonomi's", async () => {
      await uploadComputerFile();

      expect(storeItem()).toMatchObject({
        name: "photo.jpg",
        size: 11,
        source: ADD_FILE_SOURCE,
        state: "awaitingConfirmation",
      });
      expect(storeItem()?.path).toBeUndefined();
    });

    it("is listed in the uploads store with where a file of the OS is", async () => {
      await uploadOsFile();
      await click(button("Pay"));

      expect(storeItem()).toMatchObject({
        name: "report.pdf",
        path: OS_FILE,
        state: "uploaded",
      });
    });

    it("shows each step with Cancel, and a bar of the records stored", async () => {
      await uploadComputerFile({ pauses: ["storing"] });
      await click(button("Pay"));

      const bar = container.querySelector<HTMLProgressElement>("progress");

      expect(statusLine()).toBe("Uploading: 1 of 2 records stored…Cancel");
      expect(bar?.max).toBe(2);
      expect(bar?.value).toBe(1);
      expect(button("Upload to Autonomi").disabled).toBe(true);
    });

    it("says why it failed and keeps the file of the OS", async () => {
      await uploadOsFile({
        failAfterPayment: Object.assign(
          new Error("File upload failed: no peers"),
          {
            code: "UPLOAD_FAILED",
          }
        ),
      });
      await click(button("Pay"));

      expect(statusLine()).toBe(
        "The upload failed: no peers. The payment went out: Resume tries again with it.ResumeDiscard"
      );
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(
        mockFsLog.filter((entry) => entry.startsWith("write"))
      ).toStrictEqual([]);
    });
  });

  describe("once uploaded", () => {
    it("turns Upload to Autonomi off once the file went up private, and on again when Public is chosen, for a public copy", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));

      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(container.textContent).toContain(UPLOADED_PRIVATE_DONE_TEXT);

      await click(field("Public"));

      expect(button("Upload to Autonomi").disabled).toBe(false);
      expect(container.textContent).not.toContain(UPLOADED_PRIVATE_DONE_TEXT);
    });

    it("keeps Upload to Autonomi off once the file went up public, whichever is chosen, as nothing would change", async () => {
      await uploadComputerFile();
      await click(button("Pay"));

      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(container.textContent).toContain(UPLOADED_PUBLIC_DONE_TEXT);

      await click(field("Private"));

      expect(button("Upload to Autonomi").disabled).toBe(true);
      expect(container.textContent).toContain(UPLOADED_PUBLIC_DONE_TEXT);
    });

    it("shows the address, to select, with Copy and Open", async () => {
      await uploadComputerFile();
      await click(button("Pay"));

      const address =
        container.querySelector<HTMLInputElement>("input.address");

      expect(statusLine()).toContain("Uploaded. Address:CopyOpen");
      expect(address?.value).toBe(ADDRESS);
      expect(address?.readOnly).toBe(true);
    });

    it("copies the address and opens it in the Autonomi Browser", async () => {
      await uploadComputerFile();
      await click(button("Pay"));
      await click(button("Copy"));
      await click(button("Open"));

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(findButton("Copied")).toBeDefined();
      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
        url: ADDRESS,
      });
    });

    it("saves no Autonomi file of a file of this computer until Save Autonomi file, which saves it in the window's folder", async () => {
      await uploadComputerFile();
      await click(button("Pay"));

      expect(antPaths()).toStrictEqual([]);

      await saveAnt();

      expect(mockOsFiles.get(`${DESKTOP_PATH}/photo.jpg.ant`)).toStrictEqual(
        antBytesOf("photo.jpg", 11)
      );
      expect(mockUpdateFolder).toHaveBeenCalledWith(
        DESKTOP_PATH,
        "photo.jpg.ant"
      );
      expect(statusLine()).toContain(
        `Saved photo.jpg.ant in ${DESKTOP_PATH}. Open folder`
      );
    });

    it("saves the Autonomi file of a private file of this computer as soon as it is uploaded, its key having no other home", async () => {
      mockPlan = {};
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseOnComputer(photo());
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      const ant = mockOsFiles.get(`${DESKTOP_PATH}/photo.jpg.ant`);

      expect(ant).toBeDefined();
      expect(
        decodeManifest(Uint8Array.from(ant ?? [])).entries[0]
      ).toMatchObject({ path: "photo.jpg", source: { kind: "embedded" } });
      expect(statusLine()).toContain(
        `Saved photo.jpg.ant in ${DESKTOP_PATH}. Open folder`
      );
    });

    it("chooses Private for a file of the OS uploaded private before, and says why", async () => {
      await recordUploaded({
        blake3: "ab".repeat(32),
        contentType: "application/pdf",
        dataMap: Buffer.from(
          encodeDataMap({ chunks: new Uint8Array(68), kind: "embedded" })
        ).toString("base64"),
        mtimeMs: 0,
        name: "report.pdf",
        path: OS_FILE,
        size: OS_BYTES.length,
        uploadedAt: 1,
      });
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });

      expect(field("Private").checked).toBe(true);
      expect(container.textContent).toContain(PRIVATE_BEFORE_TEXT);
    });

    it("says a private file was uploaded, with no address, and offers its private link and its Autonomi file, which hold its key", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));

      const link = container.querySelector<HTMLInputElement>(
        'input[aria-label="Private link"]'
      );

      expect(statusLine()).toContain(
        `${PRIVATE_UPLOADED_TEXT}${PRIVATE_ANT_TEXT}${PRIVATE_LINK_TEXT}CopyOpen${PRIVATE_LINK_NOTE}`
      );
      expect(
        container.querySelector('input[aria-label="Autonomi address"]')
      ).toBeNull();
      expect([
        link?.readOnly,
        link?.value.startsWith("ant://manifest/"),
      ]).toStrictEqual([true, true]);
      expect(
        decodeManifest(manifestBytesOf(link?.value) as Uint8Array).entries
      ).toMatchObject([
        {
          path: "report.pdf",
          size: OS_BYTES.length,
          source: { kind: "embedded" },
        },
      ]);
      expect(button(SAVE_ANT_TEXT).title).toBe(
        "Save a small file (.ant) that holds this file's key"
      );
    });

    it("copies a private file's link, which carries the bytes of its Autonomi file, and opens it in the Autonomi Browser", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));

      const link = container.querySelector<HTMLInputElement>(
        'input[aria-label="Private link"]'
      )?.value;

      await click(button("Copy"));
      await click(button("Open"));
      await saveAnt();

      expect(mockWriteText).toHaveBeenCalledWith(link);
      expect(findButton("Copied")).toBeDefined();
      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", { url: link });
      expect(antPaths()).toHaveLength(1);
      expect(
        new Uint8Array(mockOsFiles.get(antPaths()[0]) as Buffer)
      ).toStrictEqual(manifestBytesOf(link));
    });

    it("keeps a private file of the OS where it is, its key in its record in place of an address", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));

      const { uploadedAt = 0, ...kept } = syncRecordOf(OS_FILE) ?? {};

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(kept).toStrictEqual({
        blake3: OS_HASH,
        contentType: "application/pdf",
        dataMap: DATA_MAP_TEXT,
        mtimeMs: mockTimes.get(OS_FILE),
        name: "report.pdf",
        path: OS_FILE,
        size: OS_BYTES.length,
      });
      expect(uploadedAt).toBeGreaterThan(0);
      expect(mockOsFiles.get(AUTONOMI_SYNC_RECORDS)?.toString()).toContain(
        `"path":"${OS_FILE}","dataMap":"${DATA_MAP_TEXT}"`
      );
      expect(mockBackUpAfterUploads).toHaveBeenCalledTimes(1);
    });

    it("saves the Autonomi file of a private file as an entry of its key, named by the file, which reads back as the upload", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await saveAnt();

      const manifest = decodeManifest(
        mockOsFiles.get(`${DOCUMENTS}/report.pdf.ant`) ?? Buffer.from("")
      );
      const source = singleSourceOf(manifest);

      expect(
        manifest.entries.map(({ path, size }) => [path, size])
      ).toStrictEqual([["report.pdf", OS_BYTES.length]]);
      expect(source?.kind).toBe("embedded");
      expect(source && uploadedFileOfSource(source)).toStrictEqual({
        dataMap: DATA_MAP_TEXT,
      });
      expect(statusLine()).toContain(
        `Saved report.pdf.ant in ${DOCUMENTS}. Open folder`
      );
    });

    it("says when the key could not be kept with the file: save the Autonomi file", async () => {
      mockRecordsUnwritable = true;
      await uploadOsFilePrivately();
      await click(button("Pay"));

      expect(text("[role=alert]")).toBe(NOT_KEPT_TEXT("private"));
      expect(NOT_KEPT_TEXT("private")).toBe(
        "Its key could not be kept with the file: save the Autonomi file."
      );
      expect(findButton(SAVE_ANT_TEXT)).toBeDefined();
    });

    it("keeps no record of a file of this computer: it is not in the OS", async () => {
      await uploadComputerFile();
      await click(button("Pay"));

      expect(mockOsFiles.has(AUTONOMI_SYNC_RECORDS)).toBe(false);
      expect(findButton(SAVE_ANT_TEXT)).toBeDefined();
      expect(mockBackUpAfterUploads).not.toHaveBeenCalled();
    });

    it("asks for the list's backup once the record of a file of the OS is kept", async () => {
      await uploadOsFile();
      await click(button("Pay"));

      expect(mockBackUpAfterUploads).toHaveBeenCalledTimes(1);
      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
    });

    it("opens the folder of the Autonomi file in File Explorer", async () => {
      await uploadComputerFile();
      await click(button("Pay"));
      await saveAnt();
      await click(button("Open folder"));

      expect(mockOpen).toHaveBeenCalledWith("FileExplorer", {
        url: DESKTOP_PATH,
      });
    });

    it("keeps a file of the OS where it is, never deleted, its address kept in its record", async () => {
      const before = Date.now();

      await uploadOsFile();
      await click(button("Pay"));

      const { uploadedAt = 0, ...kept } = syncRecordOf(OS_FILE) ?? {};

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(deletes()).toStrictEqual([]);
      expect(kept).toStrictEqual({
        address: ADDRESS,
        blake3: OS_HASH,
        contentType: "application/pdf",
        mtimeMs: mockTimes.get(OS_FILE),
        name: "report.pdf",
        path: OS_FILE,
        size: OS_BYTES.length,
      });
      expect(uploadedAt).toBeGreaterThanOrEqual(before);
      expect(mockOsFiles.get(AUTONOMI_SYNC_RECORDS)?.toString()).toContain(
        `"path":"${OS_FILE}","address":"${ADDRESS}","blake3":"${OS_HASH}"`
      );
    });

    it("keeps the record under the name and type given", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      await type(field("Name"), "Annual report.pdf");
      await type(field("Type"), "application/x-report");
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      expect(syncRecordOf(OS_FILE)).toMatchObject({
        contentType: "application/x-report",
        name: "Annual report.pdf",
        path: OS_FILE,
      });
    });

    it("offers Save Autonomi file for a file of the OS too, which saves it beside the file", async () => {
      await uploadOsFile();
      await click(button("Pay"));
      await saveAnt();

      expect(mockOsFiles.get(`${DOCUMENTS}/report.pdf.ant`)).toStrictEqual(
        antBytesOf("report.pdf", OS_BYTES.length)
      );
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(deletes()).toStrictEqual([]);
    });

    it("says when the address could not be kept with the file", async () => {
      mockRecordsUnwritable = true;
      await uploadOsFile();
      await click(button("Pay"));

      expect(text("[role=alert]")).toBe(NOT_KEPT_TEXT("public"));
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(mockBackUpAfterUploads).not.toHaveBeenCalled();
    });

    it("says why Save Autonomi file saved nothing, offering it again, the file of the OS untouched", async () => {
      mockAntFiles = "unwritable";
      await uploadOsFile();
      await click(button("Pay"));
      await saveAnt();

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(text("[role=alert]")).toBe(NOT_SAVED_TEXT);
      expect(NOT_SAVED_TEXT).toBe("The Autonomi file could not be saved.");
      expect(findButton(SAVE_ANT_TEXT)).toBeDefined();
      expect(deletes()).toStrictEqual([]);
    });

    it("says when the Autonomi file does not read back as saved", async () => {
      mockAntFiles = "garbled";
      await uploadOsFile();
      await click(button("Pay"));
      await saveAnt();

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(text("[role=alert]")).toBe(NOT_CHECKED_TEXT);
      expect(NOT_CHECKED_TEXT).toBe(
        "The Autonomi file did not read back as it was saved."
      );
      expect(deletes()).toStrictEqual([]);
    });

    it("numbers the Autonomi file as the OS numbers copies when one of its name is there", async () => {
      mockPutFile(`${DESKTOP_PATH}/photo.jpg.ant`, Buffer.from("earlier"));
      mockPutFile(`${DESKTOP_PATH}/photo (1).jpg.ant`, Buffer.from("earlier"));
      await uploadComputerFile();
      await click(button("Pay"));
      await saveAnt();

      expect(mockOsFiles.get(`${DESKTOP_PATH}/photo.jpg.ant`)).toStrictEqual(
        Buffer.from("earlier")
      );
      expect(
        mockOsFiles.get(`${DESKTOP_PATH}/photo (2).jpg.ant`)
      ).toStrictEqual(antBytesOf("photo.jpg", 11));
      expect(statusLine()).toContain(
        `Saved photo (2).jpg.ant in ${DESKTOP_PATH}.`
      );
    });

    it("numbers the first copy of its name 1, as the OS does", async () => {
      mockPutFile(`${DESKTOP_PATH}/photo.jpg.ant`, Buffer.from("earlier"));
      await uploadComputerFile();
      await click(button("Pay"));
      await saveAnt();

      expect(
        mockOsFiles.get(`${DESKTOP_PATH}/photo (1).jpg.ant`)
      ).toStrictEqual(antBytesOf("photo.jpg", 11));
    });

    it("shows that the Autonomi file is being saved until it is", async () => {
      const saving = deferred();

      await uploadComputerFile();
      await click(button("Pay"));
      mockExists.mockReturnValueOnce(saving.promise.then(() => false));
      await saveAnt();

      expect(statusLine()).toContain(SAVING_TEXT);

      act(() => saving.resolve());
      await settle();

      expect(statusLine()).not.toContain(SAVING_TEXT);
    });
  });

  describe("a file of the OS uploaded", () => {
    const EDITED = Buffer.from("%PDF-1.7 the report, edited");

    it("is not uploaded when it changes while it is read", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      mockReadFile.mockImplementationOnce((path: string) => {
        const bytes = mockOsFiles.get(path) ?? Buffer.from("");

        mockPutFile(path, Buffer.from("%PDF-1.7 A REPORT"));

        return Promise.resolve(bytes);
      });
      await click(button("Upload to Autonomi"));

      expect(text("[role=alert]")).toBe(CHANGED_WHILE_READ_TEXT);
      expect(mockClient.upload).not.toHaveBeenCalled();
      expect(storeItem()).toBeUndefined();
    });

    it("is not uploaded when it changed since it was chosen, until its new size is seen", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      mockPutFile(OS_FILE, EDITED);
      await click(button("Upload to Autonomi"));

      expect(text("[role=alert]")).toBe(CHANGED_SINCE_CHOSEN_TEXT);
      expect(text(".chosen .size")).toBe(`${EDITED.length} bytes`);
      expect(mockClient.upload).not.toHaveBeenCalled();

      await click(button("Upload to Autonomi"));

      expect(statusLine()).toBe(PRICE_TEXT);
    });

    it("edited after Pay, before the upload ended, stays as edited, its record of the bytes uploaded", async () => {
      await uploadOsFile({ pauses: ["storing"] });

      const readAt = mockTimes.get(OS_FILE);

      await click(button("Pay"));
      mockPutFile(OS_FILE, EDITED);
      await letGo("storing");

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(EDITED);
      expect(deletes()).toStrictEqual([]);
      expect(syncRecordOf(OS_FILE)).toMatchObject({
        blake3: OS_HASH,
        mtimeMs: readAt,
        size: OS_BYTES.length,
      });
    });

    it("saved again at the same size meanwhile, keeps the time it was read in its record", async () => {
      await uploadOsFile({ pauses: ["storing"] });

      const readAt = mockTimes.get(OS_FILE);

      await click(button("Pay"));
      mockPutFile(OS_FILE, Buffer.from("%PDF-1.7 A REPORT"));
      await letGo("storing");

      expect(syncRecordOf(OS_FILE)?.mtimeMs).toBe(readAt);
      expect(mockTimes.get(OS_FILE)).not.toBe(readAt);
      expect(deletes()).toStrictEqual([]);
    });

    it("replaced meanwhile by another file, leaves that file, with the record of what was uploaded", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      mockOsFiles.delete(OS_FILE);
      mockPutFile(OS_FILE, Buffer.from("another file entirely"));
      await letGo("storing");

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(
        Buffer.from("another file entirely")
      );
      expect(deletes()).toStrictEqual([]);
      expect(syncRecordOf(OS_FILE)?.blake3).toBe(OS_HASH);
    });

    it("replaced meanwhile by a folder, leaves the folder, and keeps no record there", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      mockOsFiles.delete(OS_FILE);
      mockFolders.add(OS_FILE);
      await letGo("storing");

      expect(mockFolders.has(OS_FILE)).toBe(true);
      expect(deletes()).toStrictEqual([]);
      expect(syncRecordOf(OS_FILE)).toBeUndefined();
      expect(statusLine()).toContain(FILE_GONE_TEXT("public"));
    });

    it("deleted meanwhile, gets no record, and the window says so", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      mockOsFiles.delete(OS_FILE);
      await letGo("storing");

      expect(syncRecordOf(OS_FILE)).toBeUndefined();
      expect(text("[role=alert]")).toBe(FILE_GONE_TEXT("public"));
      expect(antPaths()).toStrictEqual([]);
    });

    it("changed while a paid upload waited for Resume, stays as changed, its record of the bytes uploaded", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      await click(button("Cancel"));
      mockPutFile(OS_FILE, EDITED);
      mockPlan = {};
      await click(button("Resume"));

      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(EDITED);
      expect(deletes()).toStrictEqual([]);
      expect(syncRecordOf(OS_FILE)?.blake3).toBe(OS_HASH);
    });
  });

  describe("where Save Autonomi file saves, and which file gets a record", () => {
    const DESKTOP_NOTES = `${DESKTOP_PATH}/notes.txt`;
    const BEACH = `${PICTURES}/beach.png`;
    const ARCHIVE = `${DOCUMENTS}/archive.zip`;
    const INNER = `${ARCHIVE}/inner.txt`;

    it("in a window for the Desktop (Add file), a file of the OS from Documents gets its record, and its Autonomi file beside it", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseInOs(OS_FILE);

      expect(detail("After the upload")).toBe(KEPT_IN_OS_TEXT("public"));

      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await saveAnt();

      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
      expect(antPaths()).toStrictEqual([`${DOCUMENTS}/report.pdf.ant`]);
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
    });

    it("in a window for the Desktop (Add file), a file of the Desktop itself gets its Autonomi file beside it", async () => {
      mockPutFile(DESKTOP_NOTES, Buffer.from("some notes"));
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseInOs(DESKTOP_NOTES);
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await saveAnt();

      expect(mockOsFiles.get(`${DESKTOP_PATH}/notes.txt.ant`)).toStrictEqual(
        antBytesOf("notes.txt", 10)
      );
      expect(mockOsFiles.has(DESKTOP_NOTES)).toBe(true);
      expect(syncRecordOf(DESKTOP_NOTES)?.address).toBe(ADDRESS);
    });

    it("keeps the file the window was opened with (Upload File), whatever folder it is for; its Autonomi file goes beside it", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ autonomiFolder: PICTURES, url: OS_FILE });
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await saveAnt();

      expect(antPaths()).toStrictEqual([`${DOCUMENTS}/report.pdf.ant`]);
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
    });

    it("gives another file of the OS chosen in an Upload File window the record, and its Autonomi file beside it", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      mockPutFile(BEACH, Buffer.from("a picture"));
      await render({ url: OS_FILE });
      await removeListed("report.pdf");
      await chooseInOs(BEACH);
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await saveAnt();

      expect(antPaths()).toStrictEqual([`${PICTURES}/beach.png.ant`]);
      expect(syncRecordOf(BEACH)?.address).toBe(ADDRESS);
      expect(syncRecordOf(OS_FILE)).toBeUndefined();
      expect(mockOsFiles.has(OS_FILE)).toBe(true);
    });

    it("saves the Autonomi file of a file of this computer chosen in an Upload File window beside the first", async () => {
      mockPutFile(OS_FILE, OS_BYTES);
      await render({ url: OS_FILE });
      await removeListed("report.pdf");
      await chooseOnComputer(photo());

      expect(detail("After the upload")).toBe(
        ANT_LATER_TEXT("photo.jpg.ant", DOCUMENTS, "public")
      );
    });

    it("keeps no record of a file of a read-only folder (a mounted .zip) the window was opened with; its Autonomi file goes to the Desktop", async () => {
      mockMounts = { [ARCHIVE]: { getName: () => "ZipFS" } };
      mockPutFile(INNER, Buffer.from("inside the zip"));
      await render({ url: INNER });
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await saveAnt();

      expect(syncRecordOf(INNER)).toBeUndefined();
      expect(antPaths()).toStrictEqual([`${DESKTOP_PATH}/inner.txt.ant`]);
      expect(mockOsFiles.has(INNER)).toBe(true);
      expect(deletes()).toStrictEqual([]);
    });

    it("says of a file inside a mounted .zip that the OS cannot keep its address, before the upload and once it is done, above Save Autonomi file", async () => {
      mockMounts = { [ARCHIVE]: { getName: () => "ZipFS" } };
      mockPutFile(INNER, Buffer.from("inside the zip"));
      await render({ url: INNER });

      expect(detail("After the upload")).toBe(IN_ARCHIVE_TEXT("public"));

      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      expect(statusLine()).toContain(IN_ARCHIVE_UPLOADED_TEXT("public"));
      expect(findButton(SAVE_ANT_TEXT)).toBeDefined();
      expect(syncRecordOf(INNER)).toBeUndefined();
    });

    it("says of a private file inside a mounted .zip that the OS cannot keep its key, before the upload and once it is done", async () => {
      mockMounts = { [ARCHIVE]: { getName: () => "ZipFS" } };
      mockPutFile(INNER, Buffer.from("inside the zip"));
      await render({ url: INNER });
      await click(field("Private"));

      expect(detail("After the upload")).toBe(IN_ARCHIVE_TEXT("private"));

      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      expect(statusLine()).toContain(IN_ARCHIVE_UPLOADED_TEXT("private"));
      expect(IN_ARCHIVE_UPLOADED_TEXT("private")).toContain(
        "cannot keep its key"
      );
      expect(syncRecordOf(INNER)).toBeUndefined();
    });

    it("never writes into a mounted .zip: the Autonomi file of a file of one goes to the window's folder", async () => {
      mockMounts = { [ARCHIVE]: { getName: () => "ZipFS" } };
      mockPutFile(INNER, Buffer.from("inside the zip"));
      await render({ autonomiFolder: DOCUMENTS });
      await chooseInOs(INNER);
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await saveAnt();

      expect(antPaths()).toStrictEqual([`${DOCUMENTS}/inner.txt.ant`]);
    });
  });

  describe("closing the window", () => {
    it("keeps the record all the same once the upload was paid for", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      closeWindow();
      await letGo("storing");

      expect(syncRecordOf(OS_FILE)).toMatchObject({
        address: ADDRESS,
        blake3: OS_HASH,
      });
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(antPaths()).toStrictEqual([]);
    });

    it("at the price pays nothing, and the file of the OS stays, with no record", async () => {
      await uploadOsFile();
      closeWindow();
      await settle();

      expect(mockWalletPay).not.toHaveBeenCalled();
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
      expect(storeItem()?.state).toBe("cancelled");
      expect(syncRecordOf(OS_FILE)).toBeUndefined();
    });
  });

  describe("a paid upload that stopped", () => {
    it("is finished with Resume, its record kept and the file where it is", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      await click(button("Cancel"));
      mockPlan = {};
      await click(button("Resume"));

      expect(mockWalletPay).toHaveBeenCalledTimes(1);
      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
    });

    it("stopped, then the window closed: Resume from the Uploads window keeps its record", async () => {
      await uploadOsFile({ pauses: ["storing"] });
      await click(button("Pay"));
      await click(button("Cancel"));
      closeWindow();
      mockPlan = {};
      act(() => resumeUpload(storeItem()?.id ?? ""));
      await settle();

      expect(storeItem()?.state).toBe("uploaded");
      expect(syncRecordOf(OS_FILE)?.blake3).toBe(OS_HASH);
      expect(mockOsFiles.get(OS_FILE)).toStrictEqual(OS_BYTES);
    });

    it("failed after the window closed: Resume from the Uploads window uploads a file of this computer, which gets no record", async () => {
      await uploadComputerFile({
        failAfterPayment: Object.assign(
          new Error("File upload failed: no peers"),
          { code: "UPLOAD_FAILED" }
        ),
        pauses: ["storing"],
      });
      await click(button("Pay"));
      closeWindow();
      await letGo("storing");
      mockPlan = {};
      act(() => resumeUpload(storeItem()?.id ?? ""));
      await settle();

      expect(storeItem()?.state).toBe("uploaded");
      expect(mockOsFiles.has(AUTONOMI_SYNC_RECORDS)).toBe(false);
      expect(antPaths()).toStrictEqual([]);
    });

    it("offers Save Autonomi file once resumed with the window open, which saves one", async () => {
      await uploadComputerFile({ pauses: ["storing"] });
      await click(button("Pay"));
      await click(button("Cancel"));
      mockPlan = {};
      await click(button("Resume"));
      await saveAnt();

      expect(antPaths()).toStrictEqual([`${DESKTOP_PATH}/photo.jpg.ant`]);
    });

    it("is finished from the Uploads window through this one, which then offers Save Autonomi file", async () => {
      await uploadComputerFile({ pauses: ["storing"] });
      await click(button("Pay"));
      await click(button("Cancel"));
      mockPlan = {};
      act(() => resumeUpload(storeItem()?.id ?? ""));
      await settle();

      expect(storeItem()?.state).toBe("uploaded");
      expect(findButton(SAVE_ANT_TEXT)).toBeDefined();
    });

    it("keeps a new upload waiting until it is resumed or discarded", async () => {
      await uploadComputerFile({ pauses: ["storing"] });
      await click(button("Pay"));
      await click(button("Cancel"));

      expect(button("Upload to Autonomi").disabled).toBe(true);

      await click(button("Discard"));

      expect(mockRecovery.discard).toHaveBeenCalledTimes(1);
      expect(button("Upload to Autonomi").disabled).toBe(false);
    });
  });

  describe("the key of a private upload, and the OS snapshot", () => {
    const KEPT_AT = 1_770_000_000_000;
    const ARCHIVE = `${DOCUMENTS}/keys.zip`;
    const INNER = `${ARCHIVE}/inner.txt`;
    let clock: jest.SpyInstance<number, []> | undefined;

    const timeIs = (time: number): void => {
      clock?.mockRestore();
      clock = jest.spyOn(Date, "now").mockReturnValue(time);
    };

    afterEach(() => {
      clock?.mockRestore();
      clock = undefined;
      setAntFilesStorage();
    });

    it("is said to be in this browser alone once a private file of the OS has its record, with Save OS Snapshot; not at the price", async () => {
      await uploadOsFilePrivately();

      const atPrice = statusLine();

      await click(button("Pay"));

      expect(atPrice).not.toContain(KEY_IN_BROWSER_TEXT);
      expect(syncRecordOf(OS_FILE)?.dataMap).toBe(DATA_MAP_TEXT);
      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(false);
    });

    it("is said to be in this browser alone once the Autonomi file of a private file of this computer is saved, as soon as it is uploaded", async () => {
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseOnComputer(photo());
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      expect(antPaths()).toStrictEqual([`${DESKTOP_PATH}/photo.jpg.ant`]);
      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
      expect(findButton(BACK_UP_NOW_LABEL)).toBeDefined();
    });

    it("is said to be in this browser alone once the Autonomi file of a private file inside a mounted .zip is saved, which has no record", async () => {
      mockMounts = { [ARCHIVE]: { getName: () => "ZipFS" } };
      mockPutFile(INNER, Buffer.from("inside the zip"));
      await render({ url: INNER });
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      expect(syncRecordOf(INNER)).toBeUndefined();
      expect(antPaths()).toStrictEqual([`${DESKTOP_PATH}/inner.txt.ant`]);
      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
    });

    it("is not said while the key is kept nowhere: once Save Autonomi file keeps it, it is", async () => {
      mockRecordsUnwritable = true;
      await uploadOsFilePrivately();
      await click(button("Pay"));

      const unkept = statusLine();

      await saveAnt();

      expect(unkept).not.toContain(KEY_IN_BROWSER_TEXT);
      expect(antPaths()).toStrictEqual([`${DOCUMENTS}/report.pdf.ant`]);
      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
    });

    it("is not said when the Autonomi file of a private file of this computer could not be saved", async () => {
      mockAntFiles = "unwritable";
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseOnComputer(photo());
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      expect(findButton(SAVE_ANT_TEXT)).toBeDefined();
      expect(statusLine()).not.toContain(KEY_IN_BROWSER_TEXT);
      expect(findButton(BACK_UP_NOW_LABEL)).toBeUndefined();
    });

    it("is not said of a public file of the OS, its address kept and its Autonomi file saved, a snapshot noted or not", async () => {
      snapshotNoted(USER, 8.64e15);
      await uploadOsFile();
      await click(button("Pay"));

      const kept = statusLine();

      await saveAnt();

      expect(syncRecordOf(OS_FILE)?.address).toBe(ADDRESS);
      expect(
        [kept, statusLine()].flatMap((line) => [
          line.includes(KEY_IN_BROWSER_TEXT),
          line.includes(KEY_IN_SNAPSHOT_TEXT),
        ])
      ).toStrictEqual([false, false, false, false]);
      expect(findButton(UPDATE_SNAPSHOT_LABEL)).toBeUndefined();
    });

    it("is not said of a public file of this computer once its Autonomi file is saved", async () => {
      await uploadComputerFile();
      await click(button("Pay"));
      await saveAnt();

      expect(antPaths()).toStrictEqual([`${DESKTOP_PATH}/photo.jpg.ant`]);
      expect(statusLine()).not.toContain(KEY_IN_BROWSER_TEXT);
      expect(findButton(BACK_UP_NOW_LABEL)).toBeUndefined();
    });

    it("goes into the OS snapshot with Save OS Snapshot, started from this window, its price asked here with Pay and Cancel, nothing paid before Pay", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));

      expect(listBackupSnapshot()).toMatchObject({
        backups: {},
        running: true,
        startedBy: ADD_FILE_WINDOW,
      });
      expect(mockDeriveListKeys).toHaveBeenCalledTimes(1);
      expect(snapshotQuestion()?.textContent).toBe(
        `${backupQuestionText(SNAPSHOT_QUESTION)}${BACKUP_NOTE}PayCancel`
      );
      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(true);
    });

    it("is said to be in the OS snapshot once Pay saves it", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Pay");

      expect(mockPublishList).toHaveBeenCalledTimes(1);
      expect(listBackupSnapshot().backups[USER]?.files).toBe(1);
      expect(statusLine()).toContain(KEY_IN_SNAPSHOT_TEXT);
      expect(statusLine()).not.toContain(KEY_IN_BROWSER_TEXT);
      expect(findButton(UPDATE_SNAPSHOT_LABEL)).toBeUndefined();
    });

    it("goes into the OS snapshot with the Autonomi file of a private file of this computer, which is then said to be there", async () => {
      setAntFilesStorage(antFilesStorage());
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseOnComputer(photo());
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Pay");

      expect(
        mockBuildList.mock.calls
          .at(-1)?.[0]
          ?.map(({ bytes, path }) => [
            path,
            Buffer.from(bytes).equals(
              mockOsFiles.get(`${DESKTOP_PATH}/photo.jpg.ant`) ??
                Buffer.from("")
            ),
          ])
      ).toStrictEqual([[`${DESKTOP_PATH}/photo.jpg.ant`, true]]);
      expect(statusLine()).toContain(KEY_IN_SNAPSHOT_TEXT);
    });

    it("is said to be on the computer when its Autonomi file went to a folder mapped in from the computer, which the snapshot passes by: no snapshot offered, and none says it holds the key", async () => {
      const mapped = `${DESKTOP_PATH}/Mapped`;

      mockMounts = { [mapped]: { getName: () => "FileSystemAccess" } };
      mockFolders.add(mapped);
      setAntFilesStorage(antFilesStorage());
      await recordOtherUpload();
      await render({ autonomiFolder: mapped });
      await chooseOnComputer(photo());
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));

      const onComputer = statusLine();
      const offered = [
        findButton(BACK_UP_NOW_LABEL),
        findButton(UPDATE_SNAPSHOT_LABEL),
      ];

      act(() => startListBackup("Settings"));
      await settle();
      act(() => answerListBackup(true));
      await settle();

      expect(antPaths()).toStrictEqual([`${mapped}/photo.jpg.ant`]);
      expect(onComputer).toContain(KEY_ON_COMPUTER_TEXT);
      expect(offered).toStrictEqual([undefined, undefined]);
      expect(mockBuildList.mock.calls.at(-1)?.[0]).toStrictEqual([]);
      expect([
        statusLine().includes(KEY_ON_COMPUTER_TEXT),
        statusLine().includes(KEY_IN_SNAPSHOT_TEXT),
      ]).toStrictEqual([true, false]);
    });

    it("is said to be in this browser alone after a snapshot that left its Autonomi file out", async () => {
      await recordOtherUpload();
      await render({ autonomiFolder: DESKTOP_PATH });
      await chooseOnComputer(photo());
      await click(field("Private"));
      await click(button("Upload to Autonomi"));
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Pay");

      expect(listBackupSnapshot().backups[USER]?.files).toBe(1);
      expect(listBackupSnapshot().included?.antPaths.size).toBe(0);
      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
      expect(statusLine()).not.toContain(KEY_IN_SNAPSHOT_TEXT);
    });

    it("stays in this browser alone when the price is cancelled: nothing saved, Save OS Snapshot offered again", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Cancel");

      expect(statusLine()).toContain(
        `${KEY_IN_BROWSER_TEXT}${BACK_UP_NOW_LABEL}${CANCELLED_TEXT}`
      );
      expect(snapshotQuestion()).toBeNull();
      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(false);
      expect(listBackupSnapshot().backups).toStrictEqual({});
    });

    it("stays in this browser alone when Cancel stops the snapshot before its price: nothing asked", async () => {
      const keys = deferred();

      mockDeriveListKeys.mockImplementationOnce(async () => {
        await keys.promise;

        return LIST_KEYS;
      });
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await click(button("Cancel"));
      keys.resolve();
      await settle();

      expect(mockPublishList).not.toHaveBeenCalled();
      expect(statusLine()).toContain(
        `${KEY_IN_BROWSER_TEXT}${BACK_UP_NOW_LABEL}${CANCELLED_TEXT}`
      );
    });

    it("waits on Finishing… once Pay is answered, until the snapshot is saved", async () => {
      const saved = deferred();

      mockSnapshotHold.until = saved.promise;
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Pay");

      const finishing = button(FINISHING_LABEL).disabled;

      saved.resolve();
      await settle();

      expect(finishing).toBe(true);
      expect(statusLine()).toContain(KEY_IN_SNAPSHOT_TEXT);
    });

    it.each([
      [
        "before the key was kept",
        KEPT_AT - 1,
        KEY_IN_BROWSER_TEXT,
        UPDATE_SNAPSHOT_LABEL,
      ],
      ["as the key was kept", KEPT_AT, KEY_IN_SNAPSHOT_TEXT, undefined],
      ["after the key was kept", KEPT_AT + 1, KEY_IN_SNAPSHOT_TEXT, undefined],
    ])(
      "is said where it is by the snapshot saved in this page, which read what this browser holds %s",
      async (_when, readAt, says, label) => {
        timeIs(KEPT_AT);
        await uploadOsFilePrivately();
        await click(button("Pay"));
        timeIs(readAt);
        await click(button(BACK_UP_NOW_LABEL));
        await answerSnapshot("Pay");

        expect(listBackupSnapshot().included?.readAt).toBe(readAt);
        expect(statusLine()).toContain(says);
        expect(findButton(UPDATE_SNAPSHOT_LABEL)?.textContent).toBe(label);
      }
    );

    it("is said to be in this browser alone by a snapshot noted before this page, however late it read what it holds", async () => {
      snapshotNoted(USER, 8.64e15);
      await uploadOsFilePrivately();
      await click(button("Pay"));

      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
      expect(findButton(UPDATE_SNAPSHOT_LABEL)).toBeDefined();
    });

    it("is said to be in this browser alone once another wallet is connected than the one whose snapshot holds it", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Pay");

      const saved = statusLine();

      mockCurrentUser = `0x${"9".repeat(40)}`;
      act(() => {
        window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
      });
      await settle();

      expect(saved).toContain(KEY_IN_SNAPSHOT_TEXT);
      expect(statusLine()).toContain(KEY_IN_BROWSER_TEXT);
      expect(findButton(BACK_UP_NOW_LABEL)).toBeDefined();
    });

    it("keeps the time the key was first kept: its Autonomi file saved later changes nothing", async () => {
      timeIs(KEPT_AT);
      await uploadOsFilePrivately();
      await click(button("Pay"));
      await click(button(BACK_UP_NOW_LABEL));
      await answerSnapshot("Pay");

      const kept = statusLine();

      timeIs(KEPT_AT + 60_000);
      await saveAnt();

      expect(kept).toContain(KEY_IN_SNAPSHOT_TEXT);
      expect(antPaths()).toStrictEqual([`${DOCUMENTS}/report.pdf.ant`]);
      expect(statusLine()).toContain(KEY_IN_SNAPSHOT_TEXT);
    });

    it("shows neither the price nor the sentences of a snapshot started elsewhere, its Save OS Snapshot waiting meanwhile", async () => {
      await uploadOsFilePrivately();
      await click(button("Pay"));
      act(() => startListBackup("Settings"));
      await settle();

      expect(listBackupSnapshot().question).toStrictEqual(SNAPSHOT_QUESTION);
      expect(snapshotQuestion()).toBeNull();
      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(true);
    });
  });
});
