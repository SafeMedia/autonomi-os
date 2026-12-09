import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as AntCoreModule from "utils/apps/antCore";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import type * as AutonomiUpload from "utils/apps/autonomiUpload";
import {
  CONNECTING_TEXT,
  switchChainText,
  type TrackedCallbacks,
  type TrackedOutcome,
  UNREACHABLE_TEXT,
  type UploadCost,
} from "utils/apps/autonomiUpload";
import { type ListKeys } from "utils/apps/listKey";
import {
  ACCOUNT_CHANGED_TEXT,
  type BackupQuestion,
  backupQuestionText,
  type BackupStep,
  CANCELLED_TEXT,
  fileSaveTexts,
  KEPT_NOT_STORED_TEXT,
  type KeptPointerState,
  keptPointerStates,
  LIST_BACKUP_SOURCE,
  LIST_FILE_NAME,
  LIST_ONLY_TEXT,
  LIST_PAID_LIST_KEY,
  LIST_POINTER_PAID_KEY,
  PAID_IN_PAGE_TEXT,
  PAID_NOT_KEPT_TEXT,
  PAID_NOT_STORED_TEXT,
  POINTER_UNKNOWN_TEXT,
  PRICE_TIME_LIMIT_TEXT,
  PRICING_TEXT,
  publishList,
  type PublishOutcome,
  READING_POINTER_TEXT,
  readListAddress,
  resetListPointer,
  type SaveTexts,
  SENT_NOT_CONFIRMED_TEXT,
  SNAPSHOT_TEXTS,
  storeKeptPointerStates,
  storeKeptStatesOf,
  STORING_AGAIN_TEXT,
  WRITING_POINTER_TEXT,
} from "utils/apps/listPointer";
import type * as Uploads from "utils/apps/uploads";
import { loadSettings, resetSettings } from "utils/settings";
import { CURRENT_USER_KEY } from "utils/wallet";
import type * as WalletPayment from "utils/walletPayment";


type Quote = AntSdk.VerifiedStorageQuote;
type FakePointer = { counter: bigint; kind: string; target: string };
type FakeJournal = {
  paid?: { proof: string; receipt: unknown; record: string };
  prepared: { address: string; counter: string; target: string };
  quotes: Quote[];
  submissions: string[];
};

const WALLET = `0x${"ab".repeat(20)}`;
const OTHER_WALLET = `0x${"cd".repeat(20)}`;
const SEED = new Uint8Array(32).fill(5);
const POINTER = bytesToHex(sha256(SEED));
const OLD_LIST = "1".repeat(64);
const LIST = "2a".repeat(32);
const SEEDS = ["/seed/a", "/seed/b"];
const TOKEN = `0x${"Aa".repeat(20)}`;
const VAULT = `0x${"Bb".repeat(20)}`;
const CORE_NETWORK = {
  chain_id: 42_161,
  payment_token_address: TOKEN.toLowerCase(),
  payment_vault_address: VAULT.toLowerCase(),
};
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42_161,
  paymentTokenAddress: TOKEN,
  paymentVaultAddress: VAULT,
};
const LIST_PRICE = "4000";
const POINTER_PRICE = "1000";
const BYTES = Uint8Array.from(Buffer.from("the list's bytes"));
const TRANSACTION = `0x${"f".repeat(64)}`;
const DAY_MS = 24 * 60 * 60_000;

const mockEvents: string[] = [];
const mockPayments: string[] = [];
const mockPointers = new Map<string, FakePointer>();
const mockClients: FakeClient[] = [];
const mockLeases = { released: 0, taken: 0 };
const mockPlan: {
  deaf?: boolean;
  hello?: Record<string, unknown>;
  hold?: {
    at: "list" | "price" | "quote" | "store";
    until: () => Promise<void>;
  };
  listAddress?: string;
  listFailsAfterPayment?: boolean;
  listRequote?: string;
  payNetwork?: Record<string, unknown>;
  pointerPrices: string[];
  priceSentences?: { text: string; waitMs: number }[];
  receiptFails: boolean;
  recoverFails: boolean;
  storeFails: number;
  storePaidFails: number;
  storePaidFailure?: string;
} = {
  pointerPrices: [],
  receiptFails: false,
  recoverFails: false,
  storeFails: 0,
  storePaidFails: 0,
};
const mockUploads: { file: unknown; input: Blob; source: string }[] = [];
const mockCancelled: string[] = [];

const mockRecord = (
  address: string,
  counter: bigint,
  target: string
): Uint8Array =>
  Uint8Array.from(
    Buffer.from(
      JSON.stringify({ address, counter: counter.toString(), target })
    )
  );

const mockServed = (address: string): unknown => {
  const pointer = mockPointers.get(address);

  return pointer
    ? {
        address,
        counter: pointer.counter.toString(),
        kind: pointer.kind,
        kindTag: 0,
        stateId: "0".repeat(64),
        target: pointer.target,
      }
    : // eslint-disable-next-line unicorn/no-null -- the core's answer for none
      null;
};

const mockStore = (
  address: string,
  counter: bigint,
  target: string
): string | undefined => {
  const served = mockPointers.get(address);

  if (served && served.counter >= counter) {
    return `the pointer moved while this update was in flight; the network now holds state ${served.counter}`;
  }

  mockPointers.set(address, { counter, kind: "chunk", target });

  return undefined;
};

const mockStorePaidFailure = (): string | undefined => {
  if (mockPlan.storePaidFails === 0) return undefined;

  mockPlan.storePaidFails -= 1;

  return mockPlan.storePaidFailure ?? "the nodes did not answer";
};

class FakeClient {
  public readonly endpoints: unknown;

  public readonly close = jest.fn();

  public readonly free = jest.fn();

  public readonly connect = jest.fn((expected: unknown) => {
    mockEvents.push(`connect ${JSON.stringify(expected)}`);

    return Promise.resolve(
      mockPlan.hello ?? {
        capabilities: ["chunk_protocol"],
        endpoint: { multiaddr: SEEDS[0] },
        payment: {
          chain_id: 42_161,
          payment_token_address: TOKEN,
          payment_vault_address: VAULT,
        },
      }
    );
  });

  public readonly getPointer = jest.fn((address: string) => {
    mockEvents.push("getPointer");

    return Promise.resolve(mockServed(address));
  });

  public readonly resolvePointer = jest.fn((address: string) => {
    let at = address;

    for (let hops = 0; hops < 8; hops += 1) {
      const pointer = mockPointers.get(at);

      if (pointer?.kind !== "pointer") {
        return Promise.resolve({
          kind: pointer?.kind ?? "unknown",
          kindTag: 0,
          target: pointer?.target ?? "",
        });
      }

      at = pointer.target;
    }

    return Promise.reject(new Error("too long a chain"));
  });

  public readonly storePaidPointer = jest.fn(
    (record: Uint8Array, _proof: Uint8Array, network: unknown) => {
      mockEvents.push(`storePaidPointer ${JSON.stringify(network)}`);

      const failure = mockStorePaidFailure();
      const { address, counter, target } = JSON.parse(
        Buffer.from(record).toString()
      ) as { address: string; counter: string; target: string };
      const overtaken =
        failure === undefined
          ? mockStore(address, BigInt(counter), target)
          : undefined;

      if (failure ?? overtaken) {
        // eslint-disable-next-line prefer-promise-reject-errors -- as the transport does
        return Promise.reject(failure ?? overtaken);
      }

      return Promise.resolve(mockServed(address));
    }
  );

  public constructor(endpoints: unknown) {
    this.endpoints = endpoints;
    mockClients.push(this);
  }
}

const mockPointerError = (cause: unknown, checkpoint?: string): Error =>
  Object.assign(
    new Error(
      `Pointer operation failed: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause }
    ),
    { checkpoint, code: "POINTER_FAILED", name: "PointerError" }
  );

const mockPaid = (
  journal: FakeJournal,
  receipt: unknown
): NonNullable<FakeJournal["paid"]> => ({
  proof: "AQID",
  receipt,
  record: Buffer.from(JSON.stringify(journal.prepared)).toString("base64"),
});

const mockWritePointer = async (
  write: "create" | "update",
  {
    kind,
    onCheckpoint,
    ownerSeed,
    payment,
    signal,
    target,
  }: AntSdk.PointerWriteOptions
): Promise<unknown> => {
  const address = bytesToHex(sha256(ownerSeed));
  const served = mockPointers.get(address);

  mockEvents.push(`${write} ${target} ${kind} seed ${bytesToHex(ownerSeed)}`);

  if (!payment) throw new Error("Pointer writes require a PaymentProvider");
  if (write === "create" && served) {
    throw mockPointerError(`pointer ${address} already exists`);
  }

  const counter = served ? served.counter + 1n : 0n;
  const amount =
    (mockPlan.pointerPrices.length > 1
      ? mockPlan.pointerPrices.shift()
      : mockPlan.pointerPrices[0]) ?? POINTER_PRICE;

  if (mockPlan.hold?.at === "quote") await mockPlan.hold.until();
  if (signal?.aborted) throw mockPointerError("payment was not submitted");

  const journal: FakeJournal = {
    prepared: { address, counter: counter.toString(), target },
    quotes: [
      {
        amount,
        quote: {},
        quoteHash: "0".repeat(64),
        rewardsAddress: `0x${"3".repeat(40)}`,
      },
    ],
    submissions: [],
  };
  const checkpoint = (): string => JSON.stringify(journal);

  await onCheckpoint(checkpoint());

  if (signal?.aborted) throw mockPointerError("payment was not submitted");

  let receipt: unknown;

  try {
    receipt = await payment.pay(
      (mockPlan.payNetwork ?? NETWORK) as AntSdk.PaymentNetwork,
      journal.quotes,
      {
        report: () => {
          // empty
        },
        signal,
        submitted: async ({ transactionHash }) => {
          journal.submissions.push(transactionHash);
          await onCheckpoint(checkpoint());
        },
      }
    );
  } catch (error) {
    throw mockPointerError(error, checkpoint());
  }

  journal.paid = mockPaid(journal, receipt);
  await onCheckpoint(checkpoint());

  if (mockPlan.hold?.at === "store") await mockPlan.hold.until();
  if (mockPlan.storeFails > 0) {
    mockPlan.storeFails -= 1;

    throw mockPointerError("the nodes did not store the record", checkpoint());
  }

  const overtaken = mockStore(address, counter, target);

  if (overtaken) throw mockPointerError(overtaken, checkpoint());

  return { pointer: mockServed(address), storageCostAtto: amount };
};

const mockResumePointer = async (
  checkpoint: string,
  { onCheckpoint, payment, signal }: AntSdk.PointerRecoveryOptions
): Promise<unknown> => {
  const journal = JSON.parse(checkpoint) as FakeJournal;

  mockEvents.push("resumePointer");

  if (!journal.paid) {
    if (!payment?.recover) {
      throw mockPointerError(
        Object.assign(
          new Error(
            "Observe the original pointer payment with a PaymentProvider that implements recover(); do not submit a fresh payment"
          ),
          { code: "PAYMENT_UNRESOLVED" }
        ),
        checkpoint
      );
    }

    let receipt: unknown;

    try {
      receipt = await payment.recover(
        NETWORK,
        journal.quotes,
        { submissions: journal.submissions },
        {
          report: () => {
            // empty
          },
          signal,
        }
      );
    } catch (error) {
      throw mockPointerError(error, checkpoint);
    }

    journal.paid = mockPaid(journal, receipt);
    await onCheckpoint(JSON.stringify(journal));
  }

  const failure = mockStorePaidFailure();

  if (failure) throw mockPointerError(failure, JSON.stringify(journal));

  const { address, counter, target } = journal.prepared;
  const overtaken = mockStore(address, BigInt(counter), target);

  if (overtaken) throw mockPointerError(overtaken, JSON.stringify(journal));

  return mockServed(address);
};

const fakeAutonomiClient = (): {
  connection: { paymentNetwork: AntSdk.PaymentNetwork };
  createPointer: jest.Mock<Promise<unknown>, [AntSdk.PointerWriteOptions]>;
  resumePointer: jest.Mock<
    Promise<unknown>,
    [string, AntSdk.PointerRecoveryOptions]
  >;
  updatePointer: jest.Mock<Promise<unknown>, [AntSdk.PointerWriteOptions]>;
} => ({
  connection: { paymentNetwork: NETWORK },
  createPointer: jest.fn((options: AntSdk.PointerWriteOptions) =>
    mockWritePointer("create", options)
  ),
  resumePointer: jest.fn(
    (checkpoint: string, options: AntSdk.PointerRecoveryOptions) =>
      mockResumePointer(checkpoint, options)
  ),
  updatePointer: jest.fn((options: AntSdk.PointerWriteOptions) =>
    mockWritePointer("update", options)
  ),
});

let mockAutonomi: ReturnType<typeof fakeAutonomiClient>;

const mockGetNetworkDefaults = jest.fn(() =>
  Promise.resolve({
    id: "mainnet",
    payment: {
      chainId: 42_161,
      paymentTokenAddress: TOKEN,
      paymentVaultAddress: VAULT,
    },
    rpcUrl: "",
    seeds: SEEDS,
  })
);

jest.mock<Partial<typeof AntCoreModule>>("utils/apps/antCore", () => ({
  ...jest.requireActual<typeof AntCoreModule>("utils/apps/antCore"),
  loadAntCore: (() =>
    Promise.resolve({
      glue: {
        BrowserNetworkClient: FakeClient,
        encryptPublicFile: () => ({ address: mockPlan.listAddress ?? LIST }),
        parseWebRtcDirectMultiaddr: (seed: string) => ({ multiaddr: seed }),
      },
      sdk: { getNetworkDefaults: mockGetNetworkDefaults },
    })) as unknown as typeof AntCoreModule.loadAntCore,
}));

jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  leaseAutonomiClient: (() => {
    mockLeases.taken += 1;

    return Promise.resolve({
      client: mockAutonomi,
      release: () => {
        mockLeases.released += 1;
      },
      sdk: {},
    });
  }) as unknown as typeof AutonomiSource.leaseAutonomiClient,
}));

const sumOf = (quotes: readonly Quote[]): string =>
  quotes.reduce((sum, { amount }) => sum + BigInt(amount), 0n).toString();

const mockWalletPay = jest.fn(
  async (
    _network: AntSdk.PaymentNetwork,
    quotes: readonly Quote[],
    context?: AntSdk.PaymentContext
  ): Promise<AntSdk.PaymentReceipt> => {
    const totalAmount = sumOf(quotes);

    mockEvents.push(`wallet pays ${totalAmount}`);
    mockPayments.push(totalAmount);
    await context?.submitted({
      totalAmount,
      transactionHash: TRANSACTION,
      wait: () =>
        Promise.resolve({
          receipt: { totalAmount, transactionHash: TRANSACTION },
          status: "confirmed",
        }),
    });

    if (mockPlan.receiptFails) {
      throw new Error("The payment's receipt did not come");
    }

    return { totalAmount, transactionHash: TRANSACTION };
  }
);

const mockWalletRecover = jest.fn(
  (
    _network: AntSdk.PaymentNetwork,
    quotes: readonly Quote[]
  ): Promise<AntSdk.PaymentReceipt> => {
    mockEvents.push("wallet confirms");

    return mockPlan.recoverFails
      ? Promise.reject(
          new Error(
            "Payment is unconfirmed or does not cover the prepared intent; no new transaction was sent"
          )
        )
      : Promise.resolve({
          totalAmount: sumOf(quotes),
          transactionHash: TRANSACTION,
        });
  }
);

jest.mock<Partial<typeof WalletPayment>>("utils/walletPayment", () => ({
  ...jest.requireActual<typeof WalletPayment>("utils/walletPayment"),
  createWalletPayment: () =>
    Promise.resolve({
      pay: mockWalletPay,
      recover: mockWalletRecover,
    }),
}));

const mockCancelling = new Map<string, () => void>();

const mockUploadTracked = (
  input: Blob,
  file: unknown,
  source: string,
  { confirm, onStatus }: TrackedCallbacks
): { id: string; outcome: Promise<TrackedOutcome> } => {
  const id = `upload-${mockUploads.length}`;
  const cancelled = new Promise<"cancelled">((resolve) => {
    mockCancelling.set(id, () => resolve("cancelled"));
  });

  mockUploads.push({ file, input, source });

  const run = async (): Promise<TrackedOutcome> => {
    const cost: UploadCost = { atto: LIST_PRICE, text: `${LIST_PRICE} attos` };

    for (const { text, waitMs } of mockPlan.priceSentences ?? []) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
      onStatus?.(text, true, { stage: "quoting" });
    }

    if (mockPlan.hold?.at === "price") {
      if (mockPlan.deaf) {
        await mockPlan.hold.until();

        if (mockCancelled.includes(id)) {
          onStatus?.("Stopping…", false, { stage: "quoting" });

          return { retained: false, status: "cancelled" };
        }
      } else {
        await Promise.race([mockPlan.hold.until(), cancelled]);
      }
    }

    const answer = await Promise.race([confirm(cost), cancelled]);

    if (answer !== true) return { retained: false, status: "cancelled" };

    mockEvents.push(`list paid ${LIST_PRICE}`);
    mockPayments.push(LIST_PRICE);

    if (mockPlan.listRequote) {
      const again = await confirm({
        atto: mockPlan.listRequote,
        text: `${mockPlan.listRequote} attos`,
      });

      if (!again) return { retained: true, status: "cancelled" };

      mockPayments.push(mockPlan.listRequote);
    }

    if (mockPlan.hold?.at === "list") await mockPlan.hold.until();

    if (mockPlan.listFailsAfterPayment) {
      return {
        retained: true,
        status: "failed",
        text: "The upload failed: gone.",
      };
    }

    return { address: LIST, recorded: true, status: "uploaded" };
  };

  return { id, outcome: run() };
};
jest.mock<Partial<typeof AutonomiUpload>>("utils/apps/autonomiUpload", () => ({
  ...jest.requireActual<typeof AutonomiUpload>("utils/apps/autonomiUpload"),
  uploadTracked: (...args: Parameters<typeof mockUploadTracked>) =>
    mockUploadTracked(...args),
}));
jest.mock<Partial<typeof Uploads>>("utils/apps/uploads", () => ({
  ...jest.requireActual<typeof Uploads>("utils/apps/uploads"),
  cancelUpload: (id: string) => {
    mockCancelled.push(id);
    mockCancelling.get(id)?.();
  },
}));

const keys = (): ListKeys => ({
  listKey: {} as CryptoKey,
  ownerSeed: Uint8Array.from(SEED),
  pointerAddress: POINTER,
  wallet: WALLET,
});

type Run = {
  outcome: PublishOutcome;
  questions: BackupQuestion[];
  statuses: string[];
};

const RECORDS_HASH = "5e".repeat(32);

const backUp = async (
  answers: boolean[] = [true],
  {
    controller = new AbortController(),
    onQuestion,
    recordsHash = RECORDS_HASH,
    texts,
    withKeys = keys(),
  }: {
    controller?: AbortController;
    onQuestion?: () => void;
    recordsHash?: string;
    texts?: SaveTexts;
    withKeys?: ListKeys;
  } = {}
): Promise<Run> => {
  const questions: BackupQuestion[] = [];
  const statuses: string[] = [];
  const left = [...answers];
  const outcome = await publishList(
    BYTES,
    withKeys,
    {
      confirm: (question) => {
        questions.push(question);
        mockEvents.push(`asked ${question.kind} ${question.total.atto}`);
        onQuestion?.();

        return Promise.resolve(
          (left.length > 1 ? left.shift() : left[0]) ?? false
        );
      },
      onStatus: (text) => statuses.push(text),
      signal: controller.signal,
    },
    { files: 2, recordsHash, ...(texts && { texts }) }
  );

  return { outcome, questions, statuses };
};

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  const settle: { resolve?: () => void } = {};
  const promise = new Promise<void>((resolve) => {
    settle.resolve = resolve;
  });

  return { promise, resolve: () => settle.resolve?.() };
};

const kept = (): Record<string, Record<string, unknown>> =>
  JSON.parse(localStorage.getItem(LIST_POINTER_PAID_KEY) ?? "{}") as Record<
    string,
    Record<string, unknown>
  >;

const journalOf = (state?: KeptPointerState): FakeJournal | undefined =>
  state && "checkpoint" in state
    ? (JSON.parse(state.checkpoint) as FakeJournal)
    : undefined;

const blobBytes = (blob: Blob): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () =>
      resolve(Buffer.from(reader.result as ArrayBuffer))
    );
    reader.addEventListener("error", () =>
      reject(new Error("The Blob could not be read"))
    );
    // eslint-disable-next-line unicorn/prefer-blob-reading-methods -- jsdom's Blob has none
    reader.readAsArrayBuffer(blob);
  });

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const refusePointerPayment = (): void => {
  mockWalletPay.mockRejectedValueOnce(
    Object.assign(new Error("User rejected the request."), { code: 4001 })
  );
};

const paidLists = (): Record<string, Record<string, unknown>> =>
  JSON.parse(localStorage.getItem(LIST_PAID_LIST_KEY) ?? "{}") as Record<
    string,
    Record<string, unknown>
  >;

const keepPaid = (
  counter: string,
  signed: bigint,
  { paidAt = Date.now(), target = LIST } = {}
): void => {
  localStorage.setItem(
    LIST_POINTER_PAID_KEY,
    JSON.stringify({
      [`${POINTER}:${counter}`]: {
        counter,
        files: 2,
        paidAt,
        pointer: POINTER,
        proof: Buffer.from([1, 2, 3]).toString("base64"),
        record: Buffer.from(mockRecord(POINTER, signed, target)).toString(
          "base64"
        ),
        target,
        wallet: WALLET,
      },
    })
  );
};

const keepWrite = (
  stage: "asked" | "paid" | "sent",
  { paidAt = Date.now() } = {}
): void => {
  const journal: FakeJournal = {
    prepared: { address: POINTER, counter: "0", target: LIST },
    quotes: [
      {
        amount: POINTER_PRICE,
        quote: {},
        quoteHash: "0".repeat(64),
        rewardsAddress: `0x${"3".repeat(40)}`,
      },
    ],
    submissions: stage === "asked" ? [] : [TRANSACTION],
    ...(stage === "paid" && {
      paid: { proof: "AQID", receipt: {}, record: "" },
    }),
  };

  localStorage.setItem(
    LIST_POINTER_PAID_KEY,
    JSON.stringify({
      [`${POINTER}:0`]: {
        checkpoint: JSON.stringify(journal),
        counter: "0",
        files: 2,
        paidAt,
        pointer: POINTER,
        stage,
        target: LIST,
        wallet: WALLET,
      },
    })
  );
};

describe("the file list's pointer", () => {
  beforeEach(() => {
    resetListPointer();
    localStorage.clear();
    localStorage.setItem(CURRENT_USER_KEY, WALLET);
    mockEvents.length = 0;
    mockPayments.length = 0;
    mockPointers.clear();
    mockClients.length = 0;
    mockUploads.length = 0;
    mockCancelled.length = 0;
    mockCancelling.clear();
    mockAutonomi = fakeAutonomiClient();
    Object.assign(mockLeases, { released: 0, taken: 0 });
    Object.assign(mockPlan, {
      deaf: false,
      hello: undefined,
      hold: undefined,
      listAddress: undefined,
      listFailsAfterPayment: false,
      listRequote: undefined,
      payNetwork: undefined,
      pointerPrices: [],
      priceSentences: undefined,
      receiptFails: false,
      recoverFails: false,
      storeFails: 0,
      storePaidFails: 0,
      storePaidFailure: undefined,
    });
    mockWalletPay.mockClear();
    mockWalletRecover.mockClear();
  });

  describe("read", () => {
    it("is null where the network holds no pointer, and the client is closed and freed", async () => {
      await expect(readListAddress(POINTER)).resolves.toBeNull();
      await tick();

      expect(mockClients).toHaveLength(1);
      expect(mockClients[0].close).toHaveBeenCalledTimes(1);
      expect(mockClients[0].free).toHaveBeenCalledTimes(1);
      expect(mockLeases.taken).toBe(0);
    });

    it("is the target of a pointer to a chunk, in lower case", async () => {
      mockPointers.set(POINTER, {
        counter: 3n,
        kind: "chunk",
        target: LIST.toUpperCase(),
      });

      await expect(readListAddress(POINTER)).resolves.toBe(LIST);
      expect(mockClients[0].resolvePointer).not.toHaveBeenCalled();
    });

    it("follows a chain of pointers to its end, and refuses an end it does not read", async () => {
      const middle = "9".repeat(64);

      mockPointers.set(POINTER, {
        counter: 0n,
        kind: "pointer",
        target: middle,
      });
      mockPointers.set(middle, { counter: 0n, kind: "chunk", target: LIST });

      await expect(readListAddress(POINTER)).resolves.toBe(LIST);

      mockPointers.set(middle, { counter: 1n, kind: "graph", target: LIST });

      await expect(readListAddress(POINTER)).rejects.toThrow(
        POINTER_UNKNOWN_TEXT
      );
    });

    it("connects to the SDK's mainnet seeds, expecting its payment network", async () => {
      await readListAddress(POINTER);

      expect(mockClients[0].endpoints).toStrictEqual(
        SEEDS.map((multiaddr) => ({ multiaddr }))
      );
      expect(mockClients[0].connect).toHaveBeenCalledWith(CORE_NETWORK);
    });

    it("refuses a first answer from outside the seeds, without the storage protocol, or of another payment network", async () => {
      const hellos = [
        {
          capabilities: ["chunk_protocol"],
          endpoint: { multiaddr: "/elsewhere" },
          payment: CORE_NETWORK,
        },
        {
          capabilities: [],
          endpoint: { multiaddr: SEEDS[1] },
          payment: CORE_NETWORK,
        },
        {
          capabilities: ["chunk_protocol"],
          endpoint: { multiaddr: SEEDS[1] },
          payment: { ...CORE_NETWORK, chain_id: 1 },
        },
      ];
      const errors: string[] = [];

      for (const hello of hellos) {
        mockPlan.hello = hello;
        errors.push(
          // eslint-disable-next-line no-await-in-loop
          await readListAddress(POINTER).then(
            String,
            (error: Error) => error.message
          )
        );
      }

      expect(errors).toStrictEqual(hellos.map(() => UNREACHABLE_TEXT));
      expect(mockEvents.filter((event) => event === "getPointer")).toHaveLength(
        0
      );
    });
  });

  describe("a backup", () => {
    it("asks once, with the list's price and the pointer's, before anything is paid", async () => {
      const { outcome, questions } = await backUp();

      expect(questions).toStrictEqual([
        {
          kind: "backup",
          list: { atto: LIST_PRICE, text: `${LIST_PRICE} attos` },
          pointer: { atto: POINTER_PRICE, text: "0.000000000000001 ANT" },
          total: { atto: "5000", text: "0.000000000000005 ANT" },
        },
      ]);
      expect(backupQuestionText(questions[0])).toBe(
        "Saving the OS snapshot costs about 0.000000000000005 ANT: 4000 attos for the snapshot and 0.000000000000001 ANT for its pointer. Pay and save?"
      );
      expect(
        mockEvents.findIndex((event) => event.startsWith("asked"))
      ).toBeLessThan(
        mockEvents.findIndex(
          (event) => event.includes("pays") || event.includes("paid")
        )
      );
      expect(outcome).toStrictEqual({
        counter: "0",
        listAddress: LIST,
        status: "published",
      });
    });

    it("prices the pointer by a write stopped at its payment, then uploads the list, then creates the pointer to it", async () => {
      await backUp();

      expect(
        mockEvents.filter((event) => !event.startsWith("connect"))
      ).toStrictEqual([
        "getPointer",
        `create ${LIST} chunk seed ${bytesToHex(SEED)}`,
        `asked backup 5000`,
        `list paid ${LIST_PRICE}`,
        `create ${LIST} chunk seed ${bytesToHex(SEED)}`,
        `wallet pays ${POINTER_PRICE}`,
      ]);
      expect(mockPayments).toStrictEqual([LIST_PRICE, POINTER_PRICE]);
      expect(mockPointers.get(POINTER)).toStrictEqual({
        counter: 0n,
        kind: "chunk",
        target: LIST,
      });
    });

    it("writes through the SDK's own pointer writes on the OS's shared client, the read through the glue", async () => {
      await backUp();
      await tick();

      expect(mockAutonomi.createPointer).toHaveBeenCalledTimes(2);
      expect(mockAutonomi.createPointer.mock.calls[1][0]).toMatchObject({
        kind: "chunk",
        target: LIST,
      });
      expect(mockClients[0].getPointer).toHaveBeenCalledTimes(1);
      expect(mockLeases).toStrictEqual({ released: 1, taken: 1 });
    });

    it("uploads the list through the OS's uploads, as the OS snapshot", async () => {
      await backUp();

      const [{ file, input, source }] = mockUploads;

      expect(source).toBe(LIST_BACKUP_SOURCE);
      expect(file).toStrictEqual({
        contentType: "application/octet-stream",
        name: LIST_FILE_NAME,
      });
      expect((await blobBytes(input)).equals(Buffer.from(BYTES))).toBe(true);
    });

    it("changes a pointer there is, one past its counter", async () => {
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });

      const { outcome } = await backUp();

      expect(mockAutonomi.updatePointer).toHaveBeenCalledTimes(2);
      expect(mockAutonomi.createPointer).not.toHaveBeenCalled();
      expect(outcome).toStrictEqual({
        counter: "7",
        listAddress: LIST,
        status: "published",
      });
    });

    it("points at the list's address as uploaded", async () => {
      mockPlan.listAddress = "3".repeat(64);

      await backUp();

      expect(mockPointers.get(POINTER)?.target).toBe(LIST);
    });

    it("keeps nothing while it only asks the price: the wallet is not asked yet", async () => {
      let whileAsked: Record<string, unknown> = { asked: "not yet" };
      let walletAsked = -1;

      await backUp([true], {
        onQuestion: () => {
          whileAsked = kept();
          walletAsked = mockWalletPay.mock.calls.length;
        },
      });

      expect(whileAsked).toStrictEqual({});
      expect(walletAsked).toBe(0);
    });

    it("declined, pays nothing, changes nothing and keeps nothing", async () => {
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });

      const { outcome } = await backUp([false]);

      expect(outcome).toStrictEqual({
        paid: false,
        status: "cancelled",
        text: CANCELLED_TEXT,
      });
      expect(mockPayments).toStrictEqual([]);
      expect(mockPointers.get(POINTER)).toStrictEqual({
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });
      expect(localStorage.getItem(LIST_POINTER_PAID_KEY)).toBeNull();
      expect(mockAutonomi.resumePointer).not.toHaveBeenCalled();
    });
  });

  describe("the pointer's price, asked again", () => {
    it("is paid without a question up to a tenth above what was agreed", async () => {
      mockPlan.pointerPrices = [POINTER_PRICE, "1500"];

      const { outcome, questions } = await backUp();

      expect(questions).toHaveLength(1);
      expect(mockPayments).toStrictEqual([LIST_PRICE, "1500"]);
      expect(outcome.status).toBe("published");
    });

    it("of the list's upload asked again (a requote) is asked about above a tenth", async () => {
      mockPlan.listRequote = "600";

      const { questions } = await backUp([true, false]);

      expect(questions.map(({ kind }) => kind)).toStrictEqual([
        "backup",
        "more",
      ]);
      expect(questions[1].total.atto).toBe("5600");
      expect(mockPayments).toStrictEqual([LIST_PRICE]);
    });

    it("is asked about above that, and declined, the pointer is not paid and nothing is kept", async () => {
      mockPlan.pointerPrices = [POINTER_PRICE, "1501"];

      const { outcome, questions } = await backUp([true, false]);

      expect(questions.map(({ kind }) => kind)).toStrictEqual([
        "backup",
        "more",
      ]);
      expect(questions[1].total.atto).toBe("5501");
      expect(mockPayments).toStrictEqual([LIST_PRICE]);
      expect(outcome).toStrictEqual({
        paid: true,
        status: "cancelled",
        text: LIST_ONLY_TEXT,
      });
      expect(keptPointerStates()).toStrictEqual([]);
    });
  });

  describe("a pointer state being paid for", () => {
    it("is kept from the moment the wallet is asked, through its transaction sent, to its payment, until it is stored", async () => {
      const stages: unknown[] = [];

      mockWalletPay.mockImplementationOnce(
        async (_network, quotes, context) => {
          stages.push(kept()[`${POINTER}:0`]?.stage);
          await context?.submitted({
            totalAmount: sumOf(quotes),
            transactionHash: TRANSACTION,
            wait: () => Promise.reject(new Error("not watched")),
          });
          stages.push(kept()[`${POINTER}:0`]?.stage);
          mockPayments.push(sumOf(quotes));

          return { totalAmount: sumOf(quotes), transactionHash: TRANSACTION };
        }
      );
      mockPlan.hold = {
        at: "store",
        until: () => {
          stages.push(kept()[`${POINTER}:0`]?.stage);

          return Promise.resolve();
        },
      };

      const { outcome } = await backUp();

      expect(stages).toStrictEqual(["asked", "sent", "paid"]);
      expect(outcome.status).toBe("published");
      expect(localStorage.getItem(LIST_POINTER_PAID_KEY)).toBeNull();
    });

    it("is kept with the SDK's checkpoint, its counter and its list, and no key material", async () => {
      let whilePaid: Record<string, Record<string, unknown>> = {};

      mockPlan.hold = {
        at: "store",
        until: () => {
          whilePaid = kept();

          return Promise.resolve();
        },
      };

      await backUp();

      expect(Object.keys(whilePaid)).toStrictEqual([`${POINTER}:0`]);
      expect(whilePaid[`${POINTER}:0`]).toMatchObject({
        counter: "0",
        files: 2,
        pointer: POINTER,
        stage: "paid",
        target: LIST,
        wallet: WALLET,
      });
      expect(
        (
          JSON.parse(
            whilePaid[`${POINTER}:0`].checkpoint as string
          ) as FakeJournal
        ).submissions
      ).toStrictEqual([TRANSACTION]);
      expect(JSON.stringify(whilePaid)).not.toContain(bytesToHex(SEED));
    });

    it("whose wallet refuses keeps nothing: nothing was sent", async () => {
      refusePointerPayment();

      const { outcome } = await backUp();

      expect(outcome).toMatchObject({ paid: true, status: "failed" });
      expect(keptPointerStates()).toStrictEqual([]);
      expect(localStorage.getItem(LIST_POINTER_PAID_KEY)).toBeNull();
    });

    it("that fails to store is stored at the next backup, from its checkpoint, without paying for it again", async () => {
      mockPlan.storeFails = 1;

      const first = await backUp();

      expect(first.outcome).toStrictEqual({
        paid: true,
        status: "failed",
        text: PAID_NOT_STORED_TEXT,
      });
      expect(keptPointerStates(POINTER)).toHaveLength(1);

      mockPayments.length = 0;

      const second = await backUp();

      expect([
        mockAutonomi.resumePointer.mock.calls.length,
        mockWalletRecover.mock.calls.length,
      ]).toStrictEqual([1, 0]);
      expect(mockPayments).toStrictEqual([LIST_PRICE, POINTER_PRICE]);
      expect(second.outcome).toStrictEqual({
        counter: "1",
        listAddress: LIST,
        status: "published",
      });
    });

    it("is not stored as the OS starts under Connections set to none: no session is opened, the state stays kept", async () => {
      mockPlan.storeFails = 1;
      await backUp();
      mockGetNetworkDefaults.mockClear();
      loadSettings({ connections: "none" });

      try {
        await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
        expect(mockGetNetworkDefaults).not.toHaveBeenCalled();
        expect(keptPointerStates()).toHaveLength(1);
      } finally {
        resetSettings();
      }
    });

    it("is stored as the OS starts, without paying; one the network has overtaken is dropped", async () => {
      mockPlan.storeFails = 1;
      await backUp();
      mockPayments.length = 0;

      const stored = await storeKeptPointerStates();

      expect(
        stored.map(({ counter, target }) => [counter, target])
      ).toStrictEqual([["0", LIST]]);
      expect(mockPayments).toStrictEqual([]);
      expect(mockPointers.get(POINTER)).toStrictEqual({
        counter: 0n,
        kind: "chunk",
        target: LIST,
      });
      expect(keptPointerStates()).toStrictEqual([]);
    });

    it("that the browser will not keep is resumed again in the page; failing that, the user is told to keep the page", async () => {
      resetListPointer({ retryWaits: [0, 0, 0] });

      const setItem = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("QuotaExceededError");
        });

      try {
        mockPlan.storeFails = 1;
        mockPlan.storePaidFails = 3;

        const { outcome, statuses } = await backUp();

        expect(outcome).toStrictEqual({
          paid: true,
          status: "failed",
          text: PAID_IN_PAGE_TEXT,
        });
        expect(PAID_IN_PAGE_TEXT).not.toBe(PAID_NOT_STORED_TEXT);
        expect(mockAutonomi.resumePointer).toHaveBeenCalledTimes(3);
        expect(statuses).toContain(STORING_AGAIN_TEXT);
        expect(keptPointerStates(POINTER)).toHaveLength(1);
      } finally {
        setItem.mockRestore();
      }
    });

    it("that the browser will not keep is published once a try again in the page stores it", async () => {
      resetListPointer({ retryWaits: [0, 0, 0] });

      const setItem = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("QuotaExceededError");
        });

      try {
        mockPlan.storeFails = 1;
        mockPlan.storePaidFails = 1;

        const { outcome } = await backUp();

        expect(outcome).toStrictEqual({
          counter: "0",
          listAddress: LIST,
          status: "published",
        });
        expect(mockAutonomi.resumePointer).toHaveBeenCalledTimes(2);
        expect(keptPointerStates(POINTER)).toStrictEqual([]);
      } finally {
        setItem.mockRestore();
      }
    });

    it("that the browser will not keep, overtaken meanwhile, says its payment is lost rather than to keep the page", async () => {
      resetListPointer({ retryWaits: [0, 0, 0] });

      const setItem = jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("QuotaExceededError");
        });

      try {
        mockPlan.storeFails = 1;
        mockPlan.hold = {
          at: "store",
          until: () => {
            mockPointers.set(POINTER, {
              counter: 5n,
              kind: "chunk",
              target: OLD_LIST,
            });

            return Promise.resolve();
          },
        };

        const { outcome } = await backUp();

        expect(outcome).toStrictEqual({
          paid: true,
          status: "failed",
          text: PAID_NOT_KEPT_TEXT,
        });
        expect(keptPointerStates(POINTER)).toStrictEqual([]);
      } finally {
        setItem.mockRestore();
      }
    });

    it("of a change is kept under one past the network's counter", async () => {
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });
      mockPlan.storeFails = 1;

      await backUp();

      expect(
        keptPointerStates(POINTER).map(({ counter }) => counter)
      ).toStrictEqual(["7"]);
    });

    it("is stored for a backup before it reads the list: resumed, nothing paid, written or asked", async () => {
      mockPlan.storeFails = 1;
      await backUp();
      mockPayments.length = 0;
      mockEvents.length = 0;

      const stored = await storeKeptStatesOf(POINTER);

      expect(stored.map(({ target }) => target)).toStrictEqual([LIST]);
      expect(mockAutonomi.resumePointer).toHaveBeenCalledTimes(1);
      expect(
        mockEvents.filter((event) =>
          /^(?:asked|create|update|wallet|list paid)/.test(event)
        )
      ).toStrictEqual([]);
      expect(mockPayments).toStrictEqual([]);
      expect(keptPointerStates(POINTER)).toStrictEqual([]);
    });

    it("is not asked of the network for a backup when none is kept for its pointer", async () => {
      await expect(storeKeptStatesOf(POINTER)).resolves.toStrictEqual([]);
      expect(mockClients).toHaveLength(0);
      expect(mockLeases.taken).toBe(0);
    });

    it("asks nothing of the network as the OS starts when none is kept", async () => {
      await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
      expect(mockClients).toHaveLength(0);
      expect(mockLeases.taken).toBe(0);
    });

    it("is let go of once the core says the network holds a later state: tried first, not judged by its counter", async () => {
      mockPlan.storeFails = 1;
      await backUp();
      mockPointers.set(POINTER, {
        counter: 4n,
        kind: "chunk",
        target: OLD_LIST,
      });

      await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
      expect(mockAutonomi.resumePointer).toHaveBeenCalledTimes(1);
      expect(keptPointerStates()).toStrictEqual([]);
    });

    it("that cannot be stored stops the next backup before anything is asked or paid", async () => {
      mockPlan.storeFails = 1;
      await backUp();
      mockPayments.length = 0;
      mockPlan.storePaidFails = 1;

      const { outcome, questions } = await backUp();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: KEPT_NOT_STORED_TEXT,
      });
      expect(questions).toStrictEqual([]);
      expect(mockPayments).toStrictEqual([]);
      expect(keptPointerStates(POINTER)).toHaveLength(1);
    });

    it("whose wallet was asked but sent nothing, kept by a page lost meanwhile, is let go of untried: there is nothing to resume", async () => {
      keepWrite("asked");

      await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
      expect(mockAutonomi.resumePointer).not.toHaveBeenCalled();
      expect(keptPointerStates()).toStrictEqual([]);
    });

    it("that cannot be stored a day after it was paid for is let go of: the network takes a payment for a day", async () => {
      keepWrite("paid", { paidAt: Date.now() - DAY_MS - 1000 });
      mockPlan.storePaidFails = 1;

      await expect(storeKeptStatesOf(POINTER)).resolves.toStrictEqual([]);
      expect(mockAutonomi.resumePointer).toHaveBeenCalledTimes(1);
      expect(keptPointerStates()).toStrictEqual([]);
    });
  });

  describe("a payment sent whose receipt never came", () => {
    it("is said so, kept as sent, and left to a backup as the OS starts: the wallet is not asked then", async () => {
      mockPlan.receiptFails = true;

      const { outcome } = await backUp();

      expect(outcome).toStrictEqual({
        paid: true,
        status: "failed",
        text: SENT_NOT_CONFIRMED_TEXT,
      });
      expect(
        keptPointerStates(POINTER).map((state) =>
          "stage" in state ? state.stage : undefined
        )
      ).toStrictEqual(["sent"]);
      expect(journalOf(keptPointerStates(POINTER)[0])?.paid).toBeUndefined();
      await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
      expect(mockAutonomi.resumePointer).not.toHaveBeenCalled();
    });

    it("is confirmed by the wallet at the next backup and its state stored, nothing paid again", async () => {
      mockPlan.receiptFails = true;
      await backUp();
      mockPlan.receiptFails = false;
      mockPayments.length = 0;

      const stored = await storeKeptStatesOf(POINTER);

      expect(stored.map(({ target }) => target)).toStrictEqual([LIST]);
      expect(mockWalletRecover).toHaveBeenCalledTimes(1);
      expect(mockPayments).toStrictEqual([]);
      expect(mockPointers.get(POINTER)?.target).toBe(LIST);
      expect(keptPointerStates()).toStrictEqual([]);
    });

    it("that the wallet cannot confirm stops the next backup, and is let go of a day after it was sent", async () => {
      mockPlan.receiptFails = true;
      await backUp();
      mockPlan.recoverFails = true;

      await expect(storeKeptStatesOf(POINTER)).rejects.toThrow(/unconfirmed/);
      expect(keptPointerStates()).toHaveLength(1);

      const now = jest
        .spyOn(Date, "now")
        .mockReturnValue(Date.now() + DAY_MS + 1000);

      try {
        await expect(storeKeptStatesOf(POINTER)).resolves.toStrictEqual([]);
        expect(keptPointerStates()).toStrictEqual([]);
      } finally {
        now.mockRestore();
      }
    });
  });

  describe("a pointer state kept by an OS on SDK 0.1.1", () => {
    it("whose kept counter the network serves already, but signed one later (another tab wrote meanwhile), is stored, not dropped", async () => {
      keepPaid("6", 7n);
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });

      const stored = await storeKeptPointerStates();

      expect(stored.map(({ counter }) => counter)).toStrictEqual(["6"]);
      expect(mockPointers.get(POINTER)).toStrictEqual({
        counter: 7n,
        kind: "chunk",
        target: LIST,
      });
      expect(keptPointerStates()).toStrictEqual([]);
      expect(mockAutonomi.resumePointer).not.toHaveBeenCalled();
    });

    it("is stored by the glue's storePaidPointer, as it was", async () => {
      keepPaid("0", 0n);

      await expect(storeKeptStatesOf(POINTER)).resolves.toHaveLength(1);
      expect(mockClients[0].storePaidPointer).toHaveBeenCalledWith(
        mockRecord(POINTER, 0n, LIST),
        Uint8Array.from([1, 2, 3]),
        CORE_NETWORK
      );
    });

    it("is kept when its store fails for another reason, whatever its counter", async () => {
      keepPaid("6", 7n);
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });
      mockPlan.storePaidFails = 1;

      await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
      expect(keptPointerStates().map(({ counter }) => counter)).toStrictEqual([
        "6",
      ]);
    });

    it("is let go of once the core says the network no longer takes its payment", async () => {
      keepPaid("0", 0n);
      mockPlan.storePaidFails = 1;
      mockPlan.storePaidFailure =
        "the store was refused (the paid proof holds a quote older than storers accept, by this device's clock)";

      await expect(storeKeptStatesOf(POINTER)).resolves.toStrictEqual([]);
      expect(keptPointerStates()).toStrictEqual([]);
    });

    it("is let go of when its store fails over a day after it was paid for", async () => {
      keepPaid("0", 0n, { paidAt: Date.now() - DAY_MS - 1000 });
      mockPlan.storePaidFails = 1;

      await expect(storeKeptPointerStates()).resolves.toStrictEqual([]);
      expect(keptPointerStates()).toStrictEqual([]);
    });

    it("is let go of, unstored, once the pointer names its list already", async () => {
      keepPaid("6", 7n);
      mockPointers.set(POINTER, { counter: 9n, kind: "chunk", target: LIST });

      const stored = await storeKeptPointerStates();

      expect(stored.map(({ target }) => target)).toStrictEqual([LIST]);
      expect(mockClients[0].storePaidPointer).not.toHaveBeenCalled();
      expect(keptPointerStates()).toStrictEqual([]);
    });
  });

  describe("the price step's time limit", () => {
    it("stops the save when the network gives no price for the list in time: its upload cancelled, nothing paid, and the sentence says to try again", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });

      const held = deferred();

      mockPlan.hold = { at: "price", until: () => held.promise };

      const { outcome, questions, statuses } = await backUp([true]);

      held.resolve();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: PRICE_TIME_LIMIT_TEXT,
      });
      expect(questions).toStrictEqual([]);
      expect(mockCancelled).toStrictEqual(["upload-0"]);
      expect(mockPayments).toStrictEqual([]);
      expect(statuses).toContain(PRICING_TEXT);
    });

    it("ends the save at once though the list's upload is slow to see its stop, and says nothing of it after", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });

      const held = deferred();

      mockPlan.deaf = true;
      mockPlan.hold = { at: "price", until: () => held.promise };

      const { outcome, statuses } = await backUp([true]);

      held.resolve();
      await tick();
      await tick();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: PRICE_TIME_LIMIT_TEXT,
      });
      expect(mockCancelled).toStrictEqual(["upload-0"]);
      expect(statuses).not.toContain("Stopping…");
      expect(mockPayments).toStrictEqual([]);
    });

    it("does not cut short a price that keeps answering: each record quoted starts the clock again", async () => {
      resetListPointer({ priceTimeLimitMs: 40 });
      mockPlan.priceSentences = [1, 2, 3, 4, 5].map((record) => ({
        text: `Getting the price: ${record} of 5 records quoted…`,
        waitMs: 20,
      }));

      const { outcome, questions } = await backUp([true]);

      expect(outcome).toMatchObject({ status: "published" });
      expect(questions).toHaveLength(1);
    });

    it("pauses the clock while the wallet asks the user to switch chains", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });
      mockPlan.priceSentences = [
        { text: switchChainText("Arbitrum One"), waitMs: 0 },
        { text: "Getting the price: 1 of 1 records quoted…", waitMs: 90 },
      ];

      const { outcome } = await backUp([true]);

      expect(outcome).toMatchObject({ status: "published" });
    });

    it("stops a price that goes silent for that long, after the answers before", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });
      mockPlan.priceSentences = [
        { text: "Getting the price: 1 of 2 records quoted…", waitMs: 10 },
        { text: "Getting the price: 2 of 2 records quoted…", waitMs: 120 },
      ];

      const { outcome, questions } = await backUp([true]);

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: PRICE_TIME_LIMIT_TEXT,
      });
      expect(questions).toStrictEqual([]);
    });

    it("stops it while the pointer's price is awaited too: the client closed, nothing written or paid", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });

      const held = deferred();

      mockPlan.hold = { at: "quote", until: () => held.promise };

      const { outcome, questions } = await backUp([true]);

      held.resolve();
      await tick();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: PRICE_TIME_LIMIT_TEXT,
      });
      expect(questions).toStrictEqual([]);
      expect(mockClients[0].close.mock.calls.length).toBeGreaterThan(0);
      expect(mockPayments).toStrictEqual([]);
      expect(mockPointers.get(POINTER)).toBeUndefined();
    });

    it("does not run while the price is on show: the user may take their time", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });

      const outcome = await publishList(
        BYTES,
        keys(),
        {
          confirm: async () => {
            await sleep(90);

            return true;
          },
          onStatus: () => {
            // empty
          },
          signal: new AbortController().signal,
        },
        { files: 2 }
      );

      expect(outcome).toMatchObject({ status: "published" });
      expect(mockPayments).toStrictEqual([LIST_PRICE, POINTER_PRICE]);
    });

    it("names the step each sentence belongs to: connect, price, then the pointer's", async () => {
      const steps: [string, BackupStep | undefined][] = [];
      const outcome = await publishList(
        BYTES,
        keys(),
        {
          askedIn: "the Settings window",
          confirm: () => Promise.resolve(true),
          onStatus: (text, step) => {
            steps.push([text, step]);
          },
          signal: new AbortController().signal,
        },
        { files: 2 }
      );

      expect(outcome).toMatchObject({ status: "published" });
      expect(steps.slice(0, 4)).toStrictEqual([
        [CONNECTING_TEXT, "connect"],
        [READING_POINTER_TEXT, "connect"],
        [PRICING_TEXT, "price"],
        [WRITING_POINTER_TEXT, "pointer"],
      ]);
      expect(steps.slice(4).every(([, step]) => step === "pointer")).toBe(true);
    });
  });

  describe("cancel", () => {
    it("before the price is agreed stops the backup: the client closed, nothing paid", async () => {
      const controller = new AbortController();
      const held = deferred();

      mockPlan.hold = { at: "quote", until: () => held.promise };

      const running = backUp([true], { controller });

      while (mockAutonomi.createPointer.mock.calls.length === 0) {
        // eslint-disable-next-line no-await-in-loop
        await tick();
      }

      controller.abort();

      const closed = mockClients[0].close.mock.calls.length;
      const { outcome } = await running;

      held.resolve();
      await tick();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "cancelled",
        text: CANCELLED_TEXT,
      });
      expect(closed).toBeGreaterThan(0);
      expect(mockAutonomi.createPointer.mock.calls[0][0].signal?.aborted).toBe(
        true
      );
      expect(mockPayments).toStrictEqual([]);
    });

    it("before the list's price stops its upload", async () => {
      const controller = new AbortController();
      const held = deferred();

      mockPlan.hold = { at: "price", until: () => held.promise };

      const running = backUp([true], { controller });

      while (mockUploads.length === 0) {
        // eslint-disable-next-line no-await-in-loop
        await tick();
      }

      controller.abort();

      const { outcome } = await running;

      held.resolve();

      expect(mockCancelled).toStrictEqual(["upload-0"]);
      expect(outcome).toStrictEqual({
        paid: false,
        status: "cancelled",
        text: CANCELLED_TEXT,
      });
      expect(mockPayments).toStrictEqual([]);
    });

    it("once the pointer's payment is agreed, lets the write finish", async () => {
      const controller = new AbortController();
      const held = deferred();

      mockPlan.hold = { at: "store", until: () => held.promise };

      const running = backUp([true], { controller });

      while (!mockEvents.some((event) => event.startsWith("wallet pays"))) {
        // eslint-disable-next-line no-await-in-loop
        await tick();
      }

      controller.abort();
      held.resolve();

      const { outcome } = await running;

      expect(outcome.status).toBe("published");
      expect(mockPointers.get(POINTER)?.target).toBe(LIST);
    });
  });

  describe("once Pay is answered", () => {
    it("lets the list's upload and the pointer's write finish, whatever Cancel says, the client left open", async () => {
      const controller = new AbortController();
      const held = deferred();

      mockPlan.hold = { at: "list", until: () => held.promise };

      const running = backUp([true], { controller });

      while (!mockEvents.includes(`list paid ${LIST_PRICE}`)) {
        // eslint-disable-next-line no-await-in-loop
        await tick();
      }

      controller.abort();
      held.resolve();

      const { outcome } = await running;

      await tick();

      expect(outcome).toStrictEqual({
        counter: "0",
        listAddress: LIST,
        status: "published",
      });
      expect(mockPayments).toStrictEqual([LIST_PRICE, POINTER_PRICE]);
      expect(mockClients[0].close).toHaveBeenCalledTimes(1);
      expect(mockAutonomi.createPointer.mock.calls[1][0].signal?.aborted).toBe(
        false
      );
    });
  });

  describe("a list paid for whose pointer was not changed", () => {
    it("is kept, by its pointer, with the hash of its records and no key material", async () => {
      refusePointerPayment();

      const { outcome } = await backUp();

      expect(outcome).toMatchObject({ paid: true, status: "failed" });
      expect(paidLists()).toStrictEqual({
        [POINTER]: {
          files: 2,
          listAddress: LIST,
          paidAt: expect.any(Number) as number,
          pointer: POINTER,
          recordsHash: RECORDS_HASH,
          wallet: WALLET,
        },
      });
      expect(localStorage.getItem(LIST_PAID_LIST_KEY)).not.toContain(
        bytesToHex(SEED)
      );
    });

    it("is pointed at by the next backup of the same records: no new upload, the pointer's price alone, then let go of", async () => {
      refusePointerPayment();
      await backUp();
      mockPayments.length = 0;

      const { outcome, questions } = await backUp();

      expect(mockUploads).toHaveLength(1);
      expect(questions).toMatchObject([
        { kind: "pointer", total: { atto: POINTER_PRICE } },
      ]);
      expect(outcome).toStrictEqual({
        counter: "0",
        listAddress: LIST,
        status: "published",
      });
      expect(mockPayments).toStrictEqual([POINTER_PRICE]);
      expect(paidLists()).toStrictEqual({});
    });

    it("is not pointed at by a backup of other records, which uploads its own list", async () => {
      refusePointerPayment();
      await backUp();

      const { questions } = await backUp([true], {
        recordsHash: "6f".repeat(32),
      });

      expect(mockUploads).toHaveLength(2);
      expect(questions).toMatchObject([{ kind: "backup" }]);
    });

    it("says so in the question asked for it", () => {
      expect(
        backupQuestionText({
          kind: "pointer",
          pointer: { atto: "1000", text: "1 ANT" },
          total: { atto: "1000", text: "1 ANT" },
        })
      ).toBe(
        "The snapshot was uploaded and paid for by an earlier save. Pointing its pointer at it costs about 1 ANT. Pay and save?"
      );
    });
  });

  describe("safety", () => {
    it("stops before the pointer's payment when the wallet's account changes", async () => {
      mockPlan.hold = {
        at: "list",
        until: () => {
          localStorage.setItem(CURRENT_USER_KEY, OTHER_WALLET);

          return Promise.resolve();
        },
      };

      const { outcome } = await backUp();

      expect(outcome).toStrictEqual({
        paid: true,
        status: "failed",
        text: `${ACCOUNT_CHANGED_TEXT} ${LIST_ONLY_TEXT}`,
      });
      expect(mockPayments).toStrictEqual([LIST_PRICE]);
    });

    it("makes nothing with the keys of an account no longer connected", async () => {
      localStorage.setItem(CURRENT_USER_KEY, OTHER_WALLET);

      const { outcome } = await backUp();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: ACCOUNT_CHANGED_TEXT,
      });
      expect(mockClients).toHaveLength(0);
      expect(mockLeases.taken).toBe(0);
    });

    it("signs with a copy of the seed, zeroed after: keys let go of meanwhile change nothing", async () => {
      const withKeys = keys();
      const running = backUp([true], { withKeys });

      withKeys.ownerSeed.fill(0);

      const { outcome } = await running;
      const seeds = mockAutonomi.createPointer.mock.calls.map(
        ([{ ownerSeed }]) => ownerSeed
      );

      expect(outcome.status).toBe("published");
      expect(mockEvents).toContain(
        `create ${LIST} chunk seed ${bytesToHex(SEED)}`
      );
      expect(seeds.every((seed) => seed.every((byte) => byte === 0))).toBe(
        true
      );
    });

    it("pays only on the payment network it connected to", async () => {
      mockPlan.payNetwork = {
        ...NETWORK,
        paymentVaultAddress: `0x${"9".repeat(40)}`,
      };

      const { outcome } = await backUp();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: "The network asked to be paid on another payment network, so nothing was paid.",
      });
      expect(mockPayments).toStrictEqual([]);
      expect(mockPointers.has(POINTER)).toBe(false);
    });

    it("words a write's failure without the SDK's own context, and says nothing was paid", async () => {
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });
      mockAutonomi.updatePointer.mockRejectedValueOnce(
        mockPointerError("no close group answered; payment was not submitted")
      );

      const { outcome } = await backUp();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: "The OS snapshot could not be saved: no close group answered; payment was not submitted. Nothing was paid.",
      });
    });

    it("closes and frees the client, and lets go of the shared one, once the backup is over, whatever its end", async () => {
      await backUp([false]);
      await backUp([true]);
      await tick();

      expect(
        mockClients.map(({ close }) => close.mock.calls.length)
      ).toStrictEqual([1, 1]);
      expect(
        mockClients.map(({ free }) => free.mock.calls.length)
      ).toStrictEqual([1, 1]);
      expect(mockLeases).toStrictEqual({ released: 2, taken: 2 });
    });
  });

  describe("an app's file at its lasting address", () => {
    const CAT = fileSaveTexts("cat.png");

    it("has a sentence for every one of the snapshot's, each naming the file and none the snapshot or its list", () => {
      expect(Object.keys(CAT).toSorted()).toStrictEqual(
        Object.keys(SNAPSHOT_TEXTS).toSorted()
      );
      expect(
        Object.values(CAT).filter(
          (text) => !text.includes("cat.png") || /snapshot|list/i.test(text)
        )
      ).toStrictEqual([]);
    });

    it("declined, says the file was not saved and nothing paid, and each step names the file", async () => {
      mockPointers.set(POINTER, {
        counter: 6n,
        kind: "chunk",
        target: OLD_LIST,
      });

      const { outcome, statuses } = await backUp([false], { texts: CAT });

      expect(outcome).toStrictEqual({
        paid: false,
        status: "cancelled",
        text: "Saving cat.png was cancelled. Nothing was paid.",
      });
      expect(statuses).toStrictEqual(
        expect.arrayContaining([CAT.readingPointer, CAT.pricing])
      );
      expect(statuses.filter((text) => /snapshot/i.test(text))).toStrictEqual(
        []
      );
      expect(mockPayments).toStrictEqual([]);
    });

    it("stopped by the price's time limit, says so of the file", async () => {
      resetListPointer({ priceTimeLimitMs: 30 });

      const held = deferred();

      mockPlan.hold = { at: "price", until: () => held.promise };

      const { outcome } = await backUp([true], { texts: CAT });

      held.resolve();

      expect(outcome).toStrictEqual({
        paid: false,
        status: "failed",
        text: "The network gave no answer for two minutes while the price was asked, so cat.png was not saved. Nothing was paid. Try again.",
      });
      expect(mockPayments).toStrictEqual([]);
    });
  });
});
