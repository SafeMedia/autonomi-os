import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as AntCoreModule from "utils/apps/antCore";
import {
  type BatchFileOutcome,
  type BatchUploadFile,
  type BatchUploadOptions,
  type BatchUploadPhase,
  CANCELLED_TEXT,
  DECLINED_MORE_TEXT,
  isLeftBatchItem,
  NEW_PAYMENT_TEXT,
  RECORDS_GONE_TEXT,
  restoreLeftBatches,
  resumeLeftBatch,
  uploadBatch,
  WAITING_RESUME_TEXT,
} from "utils/apps/batchUpload";
import type * as PackStore from "utils/apps/packStore";
import { type UploadOutcome } from "utils/apps/protocol";
import { type JournalEntry, setJournalStore } from "utils/apps/uploadJournal";
import {
  answerUpload,
  discardUpload,
  paidOnRow,
  resetUploads,
  resumeUpload,
  setUploadsStorage,
  subscribeUploads,
  uploadsSnapshot,
} from "utils/apps/uploads";
import type * as Wallet from "utils/wallet";
import type * as WalletPayment from "utils/walletPayment";


const ADDRESS = `${"ab".repeat(31)}cd`;
const DATA_MAP = Uint8Array.from([1, 2, 3, 4]);
const TRANSACTION = `0x${"f".repeat(64)}`;
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42_161,
  paymentTokenAddress: `0x${"1".repeat(40)}`,
  paymentVaultAddress: `0x${"2".repeat(40)}`,
};
const SEED =
  "/ip4/203.0.113.1/udp/4001/webrtc-direct/certhash/uEi/p2p/12D3KooW";
const QUOTES: AntSdk.VerifiedStorageQuote[] = [
  {
    amount: "100",
    quote: {},
    quoteHash: "1".repeat(64),
    rewardsAddress: `0x${"3".repeat(40)}`,
  },
  {
    amount: "200",
    quote: {},
    quoteHash: "2".repeat(64),
    rewardsAddress: `0x${"4".repeat(40)}`,
  },
];

type Plan = {
  askAgainOnResume?: boolean;
  budget?: number;
  failStoring?: number;
  refuse?: boolean;
  storeOrder?: "reversed";
};

let mockPlan: Plan;
const mockStaged = new Map<string, Uint8Array>();
const mockStoredRecords: string[] = [];
const mockPayments: string[][] = [];
let mockSessions: number;
let mockCurrentUser: string;
const mockJournalEntries = new Map<string, JournalEntry>();
const mockClosed: string[] = [];
const mockHistory = new Map<string, Buffer>();
const mockAppOutcomes: [string, UploadOutcome][] = [];

const mockRecordsOf = (
  name: string,
  bytes: Uint8Array
): { address: string; content: Uint8Array }[] => {
  const records = [];

  for (let at = 0; at < bytes.length; at += 4) {
    records.push({
      address: Buffer.from(`${name}:${at}`)
        .toString("hex")
        .padEnd(64, "0")
        .slice(0, 64),
      content: bytes.slice(at, at + 4),
    });
  }

  return records;
};

const bytesOf = (blob: Blob): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () =>
      resolve(new Uint8Array(reader.result as ArrayBuffer))
    );
    reader.addEventListener("error", () => reject(reader.error as Error));
    // oxlint-disable-next-line unicorn/prefer-blob-reading-methods -- jsdom's Blob has no arrayBuffer()
    reader.readAsArrayBuffer(blob);
  });

const mockStagingSession = (options: {
  blob: Blob;
  contentType: string;
  name: string;
  sessionId: string;
  withholdDataMap: boolean;
}): {
  close: () => void;
  next: (limit: { bytes: number }) => Promise<unknown>;
} => {
  let records: { address: string; content: Uint8Array }[] | undefined;
  let next = 0;

  return {
    close: () => {
      mockClosed.push(options.sessionId);
    },
    next: async (limit) => {
      records ??= mockRecordsOf(options.name, await bytesOf(options.blob));

      const firstIndex = next;
      const window: { address: string; size: number }[] = [];
      let bytes = 0;

      while (next < records.length) {
        const record = records[next];

        if (window.length > 0 && bytes + record.content.length > limit.bytes) {
          break;
        }

        mockStaged.set(`${options.sessionId}:${next}`, record.content);
        window.push({ address: record.address, size: record.content.length });
        bytes += record.content.length;
        next += 1;
      }

      const complete = next >= records.length;

      return {
        firstIndex,
        records: window,
        ...(complete && {
          file: {
            address: ADDRESS,
            blake3: "",
            chunks: [],
            content_type: options.contentType,
            data_map_size: 0,
            name: options.name,
            records: [],
            size: records.reduce(
              (sum, record) => sum + record.content.length,
              0
            ),
          },
        }),
        ...(complete && options.withholdDataMap ? { dataMap: DATA_MAP } : {}),
      };
    },
  };
};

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
      let status = "pending";
      const request = {
        cancel: (reason?: unknown) => {
          if (status !== "pending") return false;
          status = "cancelled";
          reject(reason instanceof Error ? reason : new Error(String(reason)));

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
      } as unknown as AntSdk.ManualPaymentRequest;

      onRequest(request);
    }),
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
    checkpoint: unknown,
    onCheckpoint: (value: string) => Promise<void>
  ): Promise<unknown> {
    report("Quoted record 1/1", { phase: "preparing" });
    if (this.ending.signal.aborted) throw this.ending.signal.reason;
    await onCheckpoint(`checkpoint-${mockPayments.length + 1}`);

    let receipt: { totalAmount: string; transactionHash?: string };

    try {
      receipt =
        checkpoint && !mockPlan.askAgainOnResume
          ? { totalAmount: "300", transactionHash: TRANSACTION }
          : await payForQuotes(core, QUOTES, () => Promise.resolve());
    } catch (error) {
      throw mockCorePaymentError(error);
    }

    const order = [...batch.records.entries()];

    if (mockPlan.storeOrder === "reversed") order.reverse();
    for (const [index, record] of order) {
      if (mockPlan.failStoring === index) {
        throw new Error("The network lost the record");
      }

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

const mockWalletPay = jest.fn(
  (
    _network: AntSdk.PaymentNetwork,
    quotes: readonly AntSdk.VerifiedStorageQuote[],
    context: AntSdk.PaymentContext
  ): Promise<AntSdk.PaymentReceipt> => {
    if (mockPlan.refuse) {
      return Promise.reject(
        Object.assign(new Error("User rejected the request"), { code: 4001 })
      );
    }

    mockPayments.push(quotes.map(({ quoteHash }) => quoteHash));
    context.submitted({
      totalAmount: "300",
      transactionHash: TRANSACTION,
      wait: () =>
        Promise.resolve({
          receipt: { totalAmount: "300", transactionHash: TRANSACTION },
          status: "confirmed",
        }),
    });

    return Promise.resolve({
      totalAmount: "300",
      transactionHash: TRANSACTION,
    });
  }
);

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
    stagingBudget: () =>
      Promise.resolve(mockPlan.budget ?? Number.POSITIVE_INFINITY),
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
jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  recordUploadOutcome: (identity: string, outcome: UploadOutcome) => {
    mockAppOutcomes.push([identity, outcome]);

    return Promise.resolve(true);
  },
}));
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => Promise.resolve(mockCurrentUser),
  getCurrentUser: () => mockCurrentUser,
}));
jest.mock<Partial<typeof WalletPayment>>("utils/walletPayment", () => ({
  ...jest.requireActual<typeof WalletPayment>("utils/walletPayment"),
  createWalletPayment: () => Promise.resolve({ pay: mockWalletPay }),
}));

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

const settle = async (rounds = 12): Promise<void> => {
  for (let round = 0; round < rounds; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
};

const file = (
  name: string,
  text: string,
  visibility: "private" | "public" = "public"
): BatchUploadFile => ({
  contentType: "text/plain",
  input: new Blob([text], { type: "text/plain" }),
  key: name,
  name,
  visibility,
});

type Told = { files: [string, BatchFileOutcome][]; phases: BatchUploadPhase[] };

const run = async (
  files: BatchUploadFile[],
  answer:
    | ((cost: { text: string }, answered?: AbortSignal) => Promise<boolean>)
    | boolean = true,
  signal = new AbortController().signal,
  options?: BatchUploadOptions
): Promise<{
  asked: string[];
  end: Awaited<ReturnType<typeof uploadBatch>>;
  told: Told;
}> => {
  const told: Told = { files: [], phases: [] };
  const asked: string[] = [];
  const end = await uploadBatch(
    files,
    "Add files to Autonomi",
    {
      confirm: (cost, count, answered) => {
        asked.push(`${cost.text} for ${count}`);

        return typeof answer === "function"
          ? answer(cost, answered)
          : Promise.resolve(answer);
      },
      onFile: (key, outcome) => told.files.push([key, outcome]),
      onPhase: (phase) => told.phases.push(phase),
    },
    signal,
    options
  );

  return { asked, end, told };
};

const currentItems = (): string[] =>
  uploadsSnapshot()
    .current.map(
      ({ left, name, state }) => `${name} ${state}${left ? " left" : ""}`
    )
    .sort();
const earlierItems = (): string[] =>
  uploadsSnapshot()
    .earlier.map(
      ({ address, name, private: isPrivate, state }) =>
        `${name} ${state}${address ? ` ${address}` : ""}${isPrivate ? " private" : ""}`
    )
    .sort();

describe("several files for one payment", () => {
  beforeEach(() => {
    mockPlan = {};
    mockStaged.clear();
    mockStoredRecords.length = 0;
    mockPayments.length = 0;
    mockClosed.length = 0;
    mockJournalEntries.clear();
    mockAppOutcomes.length = 0;
    mockSessions = 0;
    mockCurrentUser = `0x${"5".repeat(40)}`;
    setJournalStore(mockJournalStore);
    resetUploads();
    mockHistory.clear();
    setUploadsStorage({
      exists: (path) => Promise.resolve(mockHistory.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        Promise.resolve(mockHistory.get(path) ?? Buffer.from("")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockHistory.set(path, Buffer.from(data));

        return Promise.resolve(true);
      },
    });
  });

  afterEach(() => {
    setJournalStore();
    jest.clearAllMocks();
  });

  it("prepares every file, pays once for all their records, stores them in order and tells of each file with its address", async () => {
    const { asked, end, told } = await run([
      file("a.txt", "12345678"),
      file("b.txt", "abcd"),
    ]);

    expect(asked).toStrictEqual(["0.0000000000000003 ANT for 2"]);
    expect(mockPayments).toHaveLength(1);
    expect(mockStoredRecords).toHaveLength(3);
    expect(
      told.files.map(
        ([key, outcome]) =>
          `${key} ${outcome.status}${"uploaded" in outcome ? ` ${outcome.uploaded.address}` : ""}`
      )
    ).toStrictEqual([`a.txt uploaded ${ADDRESS}`, `b.txt uploaded ${ADDRESS}`]);
    expect([end.uploaded, end.transactionHashes, earlierItems()]).toStrictEqual(
      [
        2,
        [TRANSACTION],
        [`a.txt uploaded ${ADDRESS}`, `b.txt uploaded ${ADDRESS}`],
      ]
    );
  });

  it("counts the records stored as the network tells of them, whatever their order, so that the bar only grows; the items are one batch, in file order", async () => {
    mockPlan = { storeOrder: "reversed" };

    const files = [
      file("a.txt", "1234"),
      file("b.txt", "abcd"),
      file("c.txt", "wxyz"),
    ];
    const seen: { count: number; id: string; index: number }[] = [];
    const unsubscribe = subscribeUploads(() => {
      uploadsSnapshot().current.forEach(({ batch }) => {
        if (batch && !seen.some(({ index }) => index === batch.index)) {
          seen.push(batch);
        }
      });
    });
    const { told } = await run(files);

    unsubscribe();
    expect(
      told.phases.flatMap((phase) =>
        phase.state === "storing" ? [`${phase.done}/${phase.total}`] : []
      )
    ).toStrictEqual(["1/3", "2/3", "3/3"]);
    expect(new Set(seen.map(({ id }) => id)).size).toBe(1);
    expect(
      seen.map(({ count, index }) => `${index} of ${count}`).sort()
    ).toStrictEqual(["0 of 3", "1 of 3", "2 of 3"]);
    expect(uploadsSnapshot().earlier.map(({ batch }) => batch)).toStrictEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("lets the files' rows answer its price: a row's Pay pays once for all of them, takes the window's question down and says it is paying", async () => {
    const taken: AbortSignal[] = [];
    const { end, told } = await run(
      [file("a.txt", "1234"), file("b.txt", "abcd")],
      (_cost, answered) => {
        if (answered) taken.push(answered);

        const row = uploadsSnapshot().current.find(
          ({ answerable }) => answerable
        );

        if (row) answerUpload(row.id, true);

        return new Promise<boolean>(() => {
          // empty
        });
      }
    );

    expect([
      end.uploaded,
      mockPayments.length,
      taken.map(paidOnRow),
      told.phases.find(({ state }) => state === "paying"),
    ]).toStrictEqual([
      2,
      1,
      [true],
      { state: "paying", text: "Opening your wallet…" },
    ]);
  });

  it("asks an app's batch's price in its own question alone, no Pay on its files' rows, with the app named in its journal", async () => {
    const rows: boolean[] = [];
    const journaled: (JournalEntry["app"] | string[])[] = [];

    await run(
      [
        { ...file("a.txt", "1234"), requestId: "song-1" },
        { ...file("b.txt", "abcd"), requestId: "song-2" },
      ],
      (_cost, answered) => {
        const [entry] = mockJournalEntries.values();

        rows.push(
          ...uploadsSnapshot().current.map(({ answerable }) =>
            Boolean(answerable)
          )
        );
        journaled.push(
          entry?.app,
          entry?.batch?.files.map(({ requestId }) => requestId ?? "") ?? []
        );
        rows.push(answered !== undefined);

        return Promise.resolve(true);
      },
      undefined,
      { answerOnRows: false, app: { identity: "app-tube" } }
    );

    expect(rows).toStrictEqual([false, false, false]);
    expect(journaled).toStrictEqual([
      { identity: "app-tube" },
      ["song-1", "song-2"],
    ]);
  });

  it("keeps an app's file's outcome under its requestId once uploaded, its address and size", async () => {
    await run(
      [
        { ...file("a.txt", "1234"), requestId: "song-1" },
        file("b.txt", "abcd"),
      ],
      true,
      undefined,
      { answerOnRows: false, app: { identity: "app-tube" } }
    );
    await settle();

    expect(
      mockAppOutcomes.map(([identity, { address, name, requestId, size }]) => ({
        address,
        identity,
        name,
        requestId,
        size,
      }))
    ).toStrictEqual([
      {
        address: ADDRESS,
        identity: "app-tube",
        name: "a.txt",
        requestId: "song-1",
        size: 4,
      },
    ]);
  });

  it("keeps an app's file's outcome when a Resume finishes its paid batch, the app open or not", async () => {
    mockPlan = { failStoring: 1 };
    await run(
      [
        { ...file("a.txt", "1234"), requestId: "song-1" },
        { ...file("b.txt", "5678"), requestId: "song-2" },
      ],
      true,
      undefined,
      { answerOnRows: false, app: { identity: "app-tube" } }
    );

    expect(mockAppOutcomes).toHaveLength(0);

    mockPlan = {};

    const [first] = uploadsSnapshot().current;

    await resumeLeftBatch(first.id, {
      confirm: () => Promise.resolve(true),
      onFile: () => {
        // empty
      },
      onPhase: () => {
        // empty
      },
    });
    await settle();

    expect(
      mockAppOutcomes.map(
        ([identity, { requestId }]) => `${identity} ${requestId}`
      )
    ).toStrictEqual(["app-tube song-1", "app-tube song-2"]);
  });

  it("stores a record two files share once, and lets the prepared records and the journal go once they are stored", async () => {
    const { end } = await run([
      file("same.txt", "12345678"),
      file("same.txt", "12345678"),
    ]);

    expect(mockStoredRecords).toHaveLength(2);
    expect(end.uploaded).toBe(2);
    expect([mockStaged.size, mockJournalEntries.size]).toStrictEqual([0, 0]);
  });

  it("withholds a private file's DataMap, which it tells as the file's key, and stores its other records", async () => {
    const { told } = await run([file("secret.txt", "12345678", "private")]);

    expect(mockStoredRecords).toHaveLength(2);
    expect(told.files).toStrictEqual([
      [
        "secret.txt",
        {
          contentType: "text/plain",
          size: 8,
          status: "uploaded",
          uploaded: { dataMap: Buffer.from(DATA_MAP).toString("base64") },
        },
      ],
    ]);
    expect(earlierItems()).toStrictEqual(["secret.txt uploaded private"]);
  });

  it("pays once per batch when the browser's storage holds only part of the files: a window cut short goes up before the rest", async () => {
    mockPlan = { budget: 8 };

    const { asked, end } = await run([
      file("a.txt", "123456789012"),
      file("b.txt", "abcd"),
    ]);

    expect(asked).toHaveLength(2);
    expect(mockPayments).toHaveLength(2);
    expect([
      mockStoredRecords.length,
      end.uploaded,
      end.transactionHashes,
    ]).toStrictEqual([4, 2, [TRANSACTION, TRANSACTION]]);
  });

  it("pays nothing and keeps nothing when the price is declined: the items end cancelled, the prepared records and the journal go", async () => {
    const { end, told } = await run(
      [file("a.txt", "1234"), file("b.txt", "5678")],
      false
    );

    expect(mockPayments).toHaveLength(0);
    expect(
      told.files.map(
        ([key, outcome]) =>
          `${key} ${outcome.status} ${"text" in outcome ? outcome.text : ""}`
      )
    ).toStrictEqual([
      `a.txt notUploaded ${CANCELLED_TEXT}`,
      `b.txt notUploaded ${CANCELLED_TEXT}`,
    ]);
    expect([
      end.notUploaded,
      end.text,
      mockStaged.size,
      mockJournalEntries.size,
    ]).toStrictEqual([2, CANCELLED_TEXT, 0, 0]);
    expect(earlierItems()).toStrictEqual([
      "a.txt cancelled",
      "b.txt cancelled",
    ]);
  });

  it("says the wallet refused, with nothing paid", async () => {
    mockPlan = { refuse: true };

    const { end } = await run([file("a.txt", "1234")]);

    expect(end.notUploaded).toBe(1);
    expect(end.text).toBe("The wallet refused the payment.");
    expect(mockJournalEntries.size).toBe(0);
  });

  it("keeps a paid batch that failed while storing: its files wait for Resume, their records and journal kept; Resume finishes it from them without paying again", async () => {
    mockPlan = { failStoring: 1 };

    const told: Told = { files: [], phases: [] };
    const { end } = await run([file("a.txt", "1234"), file("b.txt", "5678")]);

    expect([end.retained, mockPayments.length, mockStaged.size]).toStrictEqual([
      2, 1, 2,
    ]);
    expect(currentItems()).toStrictEqual(["a.txt retained", "b.txt retained"]);

    const [first] = uploadsSnapshot().current;

    expect(isLeftBatchItem(first.id)).toBe(true);

    mockPlan = {};

    const resumed = await resumeLeftBatch(first.id, {
      confirm: () => Promise.resolve(true),
      onFile: (key, outcome) => told.files.push([key, outcome]),
      onPhase: () => {
        // empty
      },
    });
    await settle();

    expect([
      resumed?.uploaded,
      mockPayments.length,
      told.files.map(([key]) => key),
    ]).toStrictEqual([2, 1, ["a.txt", "b.txt"]]);
  });

  it("leaves a paid batch waiting for Resume again when the new price its Resume asks is declined: nothing more is paid", async () => {
    mockPlan = { failStoring: 0 };
    await run([file("a.txt", "1234")]);

    const [item] = uploadsSnapshot().current;

    mockPlan = { askAgainOnResume: true };
    mockPayments.length = 0;

    const resumed = await resumeLeftBatch(item.id, {
      confirm: () => Promise.resolve(false),
      onFile: () => {
        // empty
      },
      onPhase: () => {
        // empty
      },
    });

    expect([resumed?.text, mockPayments.length]).toStrictEqual([
      DECLINED_MORE_TEXT,
      0,
    ]);
    expect(
      uploadsSnapshot().current.map(
        ({ state, statusText }) => `${state}: ${statusText}`
      )
    ).toStrictEqual([`retained: ${DECLINED_MORE_TEXT} ${WAITING_RESUME_TEXT}`]);
  });

  it("takes a Resume from the uploads store itself with what was paid alone, and says a new payment is asked in the Uploads window", async () => {
    mockPlan = { failStoring: 0 };
    await run([file("a.txt", "1234")]);

    const [item] = uploadsSnapshot().current;

    mockPlan = { askAgainOnResume: true };
    mockPayments.length = 0;
    resumeUpload(item.id);
    await settle(20);

    expect(mockPayments).toHaveLength(0);
    expect(
      uploadsSnapshot().current.map(
        ({ state, statusText }) => `${state}: ${statusText}`
      )
    ).toStrictEqual([`retained: ${NEW_PAYMENT_TEXT} ${WAITING_RESUME_TEXT}`]);
  });

  it("brings a batch a closed page left back as uploads waiting for Resume, one per file not stored, and Discard on one drops the batch", async () => {
    mockJournalEntries.set("batch-1", {
      batch: {
        files: [
          {
            address: ADDRESS,
            contentType: "text/plain",
            key: "a.txt",
            name: "a.txt",
            records: 1,
            sessionId: "s-a",
            size: 4,
            stored: true,
            visibility: "public",
          },
          {
            address: ADDRESS,
            contentType: "text/plain",
            key: "b.txt",
            name: "b.txt",
            records: 1,
            sessionId: "s-b",
            size: 4,
            stored: false,
            visibility: "public",
          },
          {
            address: ADDRESS,
            contentType: "text/plain",
            key: "c.txt",
            name: "c.txt",
            records: 1,
            sessionId: "s-c",
            size: 4,
            stored: false,
            visibility: "public",
          },
        ],
        records: [
          { address: "b".repeat(64), index: 0, sessionId: "s-b", size: 4 },
          { address: "c".repeat(64), index: 0, sessionId: "s-c", size: 4 },
        ],
      },
      checkpoint: "checkpoint-left",
      contentType: "application/octet-stream",
      id: "batch-1",
      name: "3 files",
      payment: "sent",
      size: 12,
      source: "Add files to Autonomi",
      startedAt: 1,
    });
    mockStaged.set("s-b:0", Uint8Array.from([1, 2, 3, 4]));
    mockStaged.set("s-c:0", Uint8Array.from([5, 6, 7, 8]));
    await restoreLeftBatches();

    expect(currentItems()).toStrictEqual([
      "b.txt retained left",
      "c.txt retained left",
    ]);

    const [b] = uploadsSnapshot().current;

    discardUpload(b.id);
    await settle();

    expect([
      uploadsSnapshot().current,
      mockJournalEntries.size,
      mockStaged.size,
    ]).toStrictEqual([[], 0, 0]);
  });

  it("says when the prepared records of a left batch are gone, and leaves its files waiting", async () => {
    mockPlan = { failStoring: 0 };
    await run([file("a.txt", "1234")]);
    mockStaged.clear();
    mockPlan = {};

    const [item] = uploadsSnapshot().current;
    const resumed = await resumeLeftBatch(item.id, {
      confirm: () => Promise.resolve(true),
      onFile: () => {
        // empty
      },
      onPhase: () => {
        // empty
      },
    });

    expect(resumed?.text).toBe(RECORDS_GONE_TEXT);
    expect(
      uploadsSnapshot().current.map(({ statusText }) => statusText)
    ).toStrictEqual([RECORDS_GONE_TEXT]);
  });
});
