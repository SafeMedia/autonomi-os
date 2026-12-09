import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { renderMarkdown } from "components/apps/Marked/functions";
import { encodeDataMap } from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import {
  APPROVE_LIMIT_TEXT,
  APPROVE_PAYMENT_TEXT,
  AUTONOMI_UPLOADS_RECORD,
  CONFIRMING_TEXT,
  CONNECTING_TEXT,
  FINISHING_TEXT,
  formatAttos,
  leftUploadText,
  NEW_PAYMENT_TEXT,
  newUploadProgress,
  NO_FEE_TEXT,
  NO_PAYMENT_FOUND_TEXT,
  NO_UPLOADS_TEXT,
  notTheFileText,
  OPENING_WALLET_TEXT,
  PAYMENT_FAILED_TEXT,
  PAYMENT_UNKNOWN_TEXT,
  PREPARING_TEXT,
  QUOTING_TEXT,
  REFUSED_TEXT,
  restoreLeftUploads,
  resumeAutonomiUpload,
  resumeLeftUpload,
  resumeTracked,
  STOPPING_IN_WALLET_TEXT,
  STOPPING_TEXT,
  type TrackedUpload,
  UNREACHABLE_TEXT,
  type UploadCost,
  uploadFailureText,
  type UploadFileDetails,
  UPLOADING_TEXT,
  type UploadOutcome,
  type UploadProgress,
  uploadProgressStatus,
  uploadProgressText,
  uploadRecordText,
  uploadToAutonomi,
  uploadTracked,
  VERIFYING_TEXT,
} from "utils/apps/autonomiUpload";
import type * as PackStore from "utils/apps/packStore";
import { type UploadedFile } from "utils/apps/uploadedFile";
import {
  type JournalEntry,
  type JournalStore,
  setJournalStore,
} from "utils/apps/uploadJournal";
import {
  cancelUpload,
  discardUpload,
  resetUploads,
  resumeUpload,
  setUploadsStorage,
  subscribeUploads,
  UPLOAD_CANCELLED_TEXT,
  UPLOAD_STOPPED_PAID_TEXT,
  type UploadItem,
  uploadsSnapshot,
  type UploadsStorage,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";
import type * as WalletPayment from "utils/walletPayment";


type Quote = AntSdk.VerifiedStorageQuote;
type ProgressFields = Partial<AntSdk.ProgressEvent> & { message: string };
type UploadOptions = AntSdk.UploadOptions;
type FakeRecovery = {
  discard: jest.Mock<Promise<void>, []>;
  payments: { receipt: { totalAmount: string; transactionHash?: string } }[];
  pendingPayments: unknown[];
  settled: Promise<void>;
};
type Plan = {
  cannotUpload?: boolean;
  checkpoints?: boolean;
  dataMap?: Uint8Array;
  failAfterPayment?: Error;
  failBeforePayment?: Error;
  merkle?: boolean;
  quotes?: Quote[];
  reusesPayment?: boolean;
  stall?: Promise<void>;
  walletRefuses?: boolean;
  walletSendsTwice?: boolean;
  walletWaits?: boolean;
};

const ADDRESS = "AB".repeat(32);
const NETWORK: AntSdk.PaymentNetwork = {
  chainId: 42161,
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
const TRANSACTION = `0x${"f".repeat(64)}`;
const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
  type: "image/png",
});
const FILE = { contentType: "image/png", name: "stable-diffusion.png" };
const PRIVATE_FILE: UploadFileDetails = { ...FILE, visibility: "private" };
const DATA_MAP = encodeDataMap({
  chunks: new Uint8Array(68).fill(0x22),
  kind: "embedded",
});
const DATA_MAP_TEXT = Buffer.from(DATA_MAP).toString("base64");

const mockLease = jest.fn();
const mockCreateWalletPayment = jest.fn();
const mockRecordUploadOutcome = jest.fn<
  Promise<boolean>,
  Parameters<typeof PackStore.recordUploadOutcome>
>(() => Promise.resolve(true));

jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  recordUploadOutcome: (
    ...args: Parameters<typeof PackStore.recordUploadOutcome>
  ) => mockRecordUploadOutcome(...args),
}));

jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  leaseAutonomiClient: (options?: { signal?: AbortSignal }) =>
    mockLease(options) as ReturnType<typeof AutonomiSource.leaseAutonomiClient>,
}));
jest.mock<Partial<typeof WalletPayment>>("utils/walletPayment", () => ({
  ...jest.requireActual<typeof WalletPayment>("utils/walletPayment"),
  createWalletPayment: (options?: WalletPayment.WalletPaymentOptions) =>
    mockCreateWalletPayment(options) as ReturnType<
      typeof WalletPayment.createWalletPayment
    >,
}));

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const sdkError = (code: string, message: string, cause?: unknown): Error =>
  Object.assign(
    new Error(message, cause === undefined ? undefined : { cause }),
    { code, name: "AutonomiError" }
  );

const fakeRecovery = (paid = false): FakeRecovery => ({
  discard: jest.fn(() => Promise.resolve()),
  payments: paid
    ? [{ receipt: { totalAmount: "1", transactionHash: TRANSACTION } }]
    : [],
  pendingPayments: [],
  settled: Promise.resolve(),
});

const forever = <T = void>(): Promise<T> =>
  new Promise<T>(() => {
    // empty
  });

const fakeWallet = (
  waits = false,
  refuses: () => boolean = () => false,
  submissions = 1
): {
  pay: jest.Mock;
  provider: AntSdk.PaymentProvider;
} => {
  const pay = jest.fn(
    (
      _network: AntSdk.PaymentNetwork,
      quotes: readonly Quote[],
      context: AntSdk.PaymentContext
    ) => {
      context.report("Submitting one payment for 2 storage quote(s)", {
        phase: "payment",
      });

      if (waits) return forever<AntSdk.PaymentReceipt>();
      if (refuses()) {
        return Promise.reject(
          Object.assign(new Error("user rejected action"), {
            code: "ACTION_REJECTED",
          })
        );
      }

      for (let sent = 0; sent < submissions; sent += 1) {
        context.submitted({} as AntSdk.PaymentSubmission);
      }

      return Promise.resolve({
        totalAmount: quotes
          .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
          .toString(),
        transactionHash: TRANSACTION,
      });
    }
  );

  return {
    pay,
    provider: {
      pay,
      payMerkle: jest.fn(() =>
        Promise.resolve({
          totalAmount: "5",
          transactionHash: TRANSACTION,
          winnerPoolHash: "pool",
        })
      ),
    },
  };
};

const fakeManualPayment = ({
  onRequest,
  payment,
}: AntSdk.ManualPaymentOptions): AntSdk.PaymentProvider => {
  const review = (
    quotes: readonly Quote[],
    context: AntSdk.PaymentContext,
    submit: (wallet: AntSdk.PaymentProvider) => Promise<AntSdk.PaymentReceipt>,
    merkle?: AntSdk.MerklePaymentRequest
  ): Promise<AntSdk.PaymentReceipt> =>
    new Promise((resolve, reject) => {
      let status: AntSdk.ManualPaymentStatus = "pending";
      const request: AntSdk.ManualPaymentRequest = {
        cancel: (reason?: unknown) => {
          if (status !== "pending") return false;
          status = "cancelled";
          reject(reason instanceof Error ? reason : new Error(String(reason)));
          return true;
        },
        network: NETWORK,
        pay: (wallet = payment) => {
          if (status !== "pending" || !wallet) {
            return Promise.reject(new Error("Not pending"));
          }
          status = "paying";
          const paid = submit(wallet);
          paid.then(resolve).catch(reject);
          return paid;
        },
        quotes,
        get status() {
          return status;
        },
        totalAmountAtto: merkle
          ? merkle.maximumAmount
          : quotes
              .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
              .toString(),
        ...(merkle ? { merkle } : {}),
      };

      context.signal?.addEventListener(
        "abort",
        () => request.cancel(context.signal?.reason),
        { once: true }
      );
      onRequest(request);
    });

  return {
    pay: (network, quotes, context) =>
      quotes.length === 0
        ? Promise.resolve({ totalAmount: "0" })
        : review(quotes, context, (wallet) =>
            wallet.pay(network, quotes, context)
          ),
    payMerkle: (network, request, context) =>
      review(
        [],
        context,
        (wallet) =>
          wallet.payMerkle?.(network, request, context) ??
          Promise.reject(new Error("No payMerkle")),
        request
      ) as Promise<AntSdk.MerklePaymentReceipt>,
  };
};

const untilAborted = <T>(
  promise: Promise<T>,
  signal?: AbortSignal
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason as Error), {
      once: true,
    });
    promise.then(resolve).catch(reject);
  });

const payFor = async (
  plan: Plan,
  options: UploadOptions,
  context: AntSdk.PaymentContext
): Promise<void> => {
  options.onProgress?.({
    message: "Waiting for storage payment",
    operation: "upload",
    operationId: "op-1",
    phase: "payment",
    status: "running",
  });

  const pending = plan.merkle
    ? options.payment?.payMerkle?.(
        NETWORK,
        {
          calldata: "0x",
          depth: 1,
          maximumAmount: "7000000000000000",
          poolHashes: [],
          timestamp: 1,
        },
        {
          ...context,
          decodeReceipt: () => ({
            totalAmount: "5",
            winnerPoolHash: "pool",
          }),
        }
      )
    : options.payment?.pay(NETWORK, plan.quotes ?? QUOTES, context);

  await untilAborted(Promise.resolve(pending), options.signal);
  options.onProgress?.({
    message: "Storage payment confirmed",
    operation: "upload",
    operationId: "op-1",
    phase: "uploading",
    status: "running",
  });
};

const sdkUpload =
  (plan: Plan, recovery: FakeRecovery) =>
  async (options: UploadOptions): Promise<AntSdk.UploadResult> => {
    const emit = (fields: ProgressFields): void =>
      options.onProgress?.({
        operation: "upload",
        operationId: "op-1",
        phase: "preparing",
        status: "running",
        ...fields,
      } as AntSdk.ProgressEvent);
    const context: AntSdk.PaymentContext = {
      report: (message, details) => emit({ message, ...details }),
      signal: options.signal,
      submitted: () =>
        options.onPaymentSubmitted?.({} as AntSdk.PendingPayment),
    };

    try {
      emit({ message: "Preparing stable-diffusion.png" });
      emit({ message: "Quoted record 1/2" });
      emit({ message: "Quoted record 2/2" });
      if (plan.failBeforePayment) throw plan.failBeforePayment;
      if (plan.checkpoints) await options.onCheckpoint?.("before-payment");
      if (plan.reusesPayment) {
        emit({
          message: "Reusing a confirmed storage payment",
          phase: "uploading",
        });
      } else {
        await payFor(plan, options, context);
      }
      if (plan.checkpoints) await options.onCheckpoint?.("proofs");
      if (plan.stall) await untilAborted(plan.stall, options.signal);
      if (plan.failAfterPayment) throw plan.failAfterPayment;
      emit({ message: "Stored new record 1/2", phase: "uploading" });
      emit({ message: "Stored new record 2/2", phase: "uploading" });

      return {
        file: plan.dataMap
          ? { dataMap: plan.dataMap, name: "stable-diffusion.png" }
          : { address: ADDRESS, name: "stable-diffusion.png" },
        paymentMode: "single",
        payments: [],
        records: 2,
        storageCostAtto: "300000000000000",
      } as unknown as AntSdk.UploadResult;
    } catch (error) {
      const cancelled = Boolean(options.signal?.aborted);

      emit({
        error,
        message: "",
        recovery: recovery as unknown as AntSdk.UploadRecovery,
        status: cancelled ? "cancelled" : "failed",
      });

      if (cancelled) throw error;

      throw Object.assign(
        new Error((error as Error).message, { cause: error }),
        {
          code: (error as { code?: string }).code ?? "UPLOAD_FAILED",
          name: "UploadError",
          recovery,
        }
      );
    }
  };

type Harness = {
  client: {
    resumeUpload: jest.Mock;
    upload: jest.Mock<Promise<AntSdk.UploadResult>, [Blob, UploadOptions]>;
  };
  confirm: jest.Mock<Promise<boolean>, [UploadCost]>;
  costs: { answer: (pay: boolean) => void; cost: UploadCost }[];
  recovery: FakeRecovery;
  release: jest.Mock;
  statuses: string[];
  wallet: ReturnType<typeof fakeWallet>;
};

const setUp = (plan: Plan = {}, recovery = fakeRecovery()): Harness => {
  const wallet = fakeWallet(
    plan.walletWaits,
    () => Boolean(plan.walletRefuses),
    plan.walletSendsTwice ? 2 : 1
  );
  const release = jest.fn();
  const run = sdkUpload(plan, recovery);
  const client = {
    resumeUpload: jest.fn((_recovery: unknown, options: UploadOptions) =>
      run(options)
    ),
    upload: jest.fn((_input: Blob, options: UploadOptions) => run(options)),
  };
  const costs: Harness["costs"] = [];
  const confirm = jest.fn(
    (cost: UploadCost) =>
      new Promise<boolean>((resolve) => {
        costs.push({ answer: resolve, cost });
      })
  );

  mockCreateWalletPayment.mockResolvedValue(wallet.provider);
  mockLease.mockResolvedValue({
    client,
    release,
    sdk: {
      createManualPaymentProvider: fakeManualPayment,
      getBrowserCapabilities: () => ({
        operations: {
          uploadBlob: plan.cannotUpload
            ? { available: false, missing: ["indexedDb"] }
            : { available: true, missing: [] },
        },
      }),
    },
  });

  return { client, confirm, costs, recovery, release, statuses: [], wallet };
};

const upload = (
  harness: Harness,
  signal = new AbortController().signal,
  file: UploadFileDetails = FILE
): Promise<UploadOutcome> =>
  uploadToAutonomi(PNG, file, {
    confirm: harness.confirm,
    onStatus: (text) => harness.statuses.push(text),
    signal,
  });

const untilAsked = async (harness: Harness): Promise<void> => {
  for (let round = 0; round < 20 && harness.costs.length === 0; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }
};

const answerPrice = async (harness: Harness, pay: boolean): Promise<void> => {
  await untilAsked(harness);

  const asked = harness.costs.shift();

  if (!asked) throw new Error("The price was never asked about");

  asked.answer(pay);
};

const refusal = (reason: string): Error =>
  Object.assign(new Error("x"), { name: "AutonomiDownloadError", reason });

const event = (fields: ProgressFields): AntSdk.ProgressEvent =>
  ({
    operation: "upload",
    operationId: "op-1",
    phase: "preparing",
    status: "running",
    ...fields,
  }) as AntSdk.ProgressEvent;

const fakeStorage = (files: Map<string, string>): UploadsStorage => ({
  exists: (path) =>
    Promise.resolve(files.has(path) || path === "/Users/Public/Documents"),
  mkdirRecursive: () => Promise.resolve(),
  readFile: (path) => Promise.resolve(Buffer.from(files.get(path) ?? "")),
  updateFolder: () => Promise.resolve(),
  writeFile: (path, data) => {
    files.set(path, data.toString());

    return Promise.resolve(true);
  },
});

const track = (
  harness: Harness,
  onStatus?: (text: string, cancellable: boolean) => void,
  onUploaded?: (uploaded: UploadedFile) => void,
  file: UploadFileDetails = FILE
): TrackedUpload =>
  uploadTracked(
    PNG,
    file,
    "Paint",
    { confirm: harness.confirm, onStatus },
    { onUploaded }
  );

const firstCurrent = (): undefined | UploadItem => uploadsSnapshot().current[0];
const firstEarlier = (): undefined | UploadItem => uploadsSnapshot().earlier[0];

const until = async (check: () => boolean): Promise<void> => {
  for (let round = 0; round < 30 && !check(); round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }
};

const retainedUpload = async (
  plan: Plan
): Promise<{ harness: Harness; id: string }> => {
  const harness = setUp(plan, fakeRecovery(true));
  const { id, outcome } = track(harness);

  await answerPrice(harness, true);
  await outcome;

  return { harness, id };
};

const FAILED_AFTER_PAYMENT = (): Plan => ({
  failAfterPayment: sdkError("UPLOAD_FAILED", "File upload failed: no peers"),
});

describe("uploads to the Autonomi network", () => {
  afterEach(() => {
    jest.clearAllMocks();
    mockLease.mockReset();
    mockCreateWalletPayment.mockReset();
  });

  describe("an amount in attos, as ANT", () => {
    it("shows whole tokens and fractions without trailing zeros", () => {
      expect(formatAttos(0n)).toBe("0");
      expect(formatAttos(10n ** 18n)).toBe("1");
      expect(formatAttos("1500000000000000000")).toBe("1.5");
      expect(formatAttos("500000000000000000")).toBe("0.5");
      expect(formatAttos("300000000000000")).toBe("0.0003");
    });

    it("keeps six significant digits of a small amount, rounded up", () => {
      expect(formatAttos(123_456_789n)).toBe("0.000000000123457");
      expect(formatAttos(1n)).toBe("0.000000000000000001");
      expect(formatAttos("1234567890123456")).toBe("0.00123457");
      expect(formatAttos("999999999999999999")).toBe("1");
    });

    it("keeps six decimals from one token up, rounded up", () => {
      expect(formatAttos(10n ** 18n + 1n)).toBe("1.000001");
      expect(formatAttos("12345678901234567890")).toBe("12.345679");
      expect(formatAttos(25n * 10n ** 18n)).toBe("25");
    });

    it("refuses what is not an amount", () => {
      expect(() => formatAttos(-1n)).toThrow(RangeError);
      expect(() => formatAttos("1.5")).toThrow(SyntaxError);
      expect(() => formatAttos("ANT")).toThrow(SyntaxError);
    });
  });

  describe("the record of uploads", () => {
    const date = new Date(Date.UTC(2026, 9, 11, 1, 2, 3, 456));
    const line = String.raw`- 2026-10-11T01:02:03Z ${ADDRESS} stable\-diffusion\.png
`;

    const shown = (name: string): { html: string; text: string } => {
      const page = document.createElement("article");

      page.innerHTML = renderMarkdown(
        uploadRecordText("", date, ADDRESS, name)
      ).html;

      return { html: page.innerHTML, text: page.textContent ?? "" };
    };

    beforeAll(() => {
      window.marked = jest.requireActual<Window["marked"]>(
        "public/Program Files/Marked/marked.min.js"
      );
      window.DOMPurify = jest.requireActual<Window["DOMPurify"]>(
        "public/Program Files/Marked/purify.min.js"
      );
    });

    it("keeps a name as text in Marked: no link, image, HTML or entity can come of it", () => {
      const names = [
        "![x](https://e/x.png) <img src=x> [a](b)",
        "holiday ![](https&#58;&#47;&#47;t.example&#47;p.gif).jpg",
        "[Refund](https&#58;//t.example/r) <https://t.example/a>",
        "mail me@t.example or https://t.example/b or www.t.example",
        "<script>alert(1)</script> &amp; `code` *em* \\ end",
      ];
      const madeSomething = names.filter((name) =>
        /<(?:a|img|script|code|em)\b/i.test(shown(name).html)
      );
      const changed = names.filter((name) => !shown(name).text.includes(name));

      expect(madeSomething).toStrictEqual([]);
      expect(changed).toStrictEqual([]);
    });

    it("keeps an upload on one line of its own, whatever its name holds", () => {
      expect(uploadRecordText("", date, ADDRESS, "a\nb\r\n# c\u0000d")).toBe(
        String.raw`# Autonomi uploads

- 2026-10-11T01:02:03Z ${ADDRESS} a b  \# c d
`
      );
    });

    it("starts with a heading, then a line per upload: UTC date, address, name", () => {
      expect(uploadRecordText("", date, ADDRESS, "stable-diffusion.png")).toBe(
        `# Autonomi uploads\n\n${line}`
      );
    });

    it("gets each new upload at its end, on a line of its own", () => {
      expect(
        uploadRecordText(
          "# Mine\n\n- a\n",
          date,
          ADDRESS,
          "stable-diffusion.png"
        )
      ).toBe(`# Mine\n\n- a\n${line}`);
      expect(
        uploadRecordText("- a", date, ADDRESS, "stable-diffusion.png")
      ).toBe(`- a\n${line}`);
    });
  });

  describe("the status sentence of a progress event", () => {
    let progress: UploadProgress;

    const quoted = (message: string): string | undefined =>
      uploadProgressText(event({ message }), progress);
    const uploading = (fields: ProgressFields): string | undefined =>
      uploadProgressText(event({ phase: "uploading", ...fields }), progress);

    beforeEach(() => {
      progress = newUploadProgress();
    });

    it("says what the network is doing before the price is known", () => {
      expect(
        uploadProgressText(
          event({ message: "x", phase: "connecting" }),
          progress
        )
      ).toBe(CONNECTING_TEXT);
      expect(
        uploadProgressText(event({ message: "Self-encrypting" }), progress)
      ).toBe(QUOTING_TEXT);
      expect(
        uploadProgressText(
          event({
            completed: 1,
            message: "",
            phase: "staging",
            unit: "records",
          }),
          progress
        )
      ).toBe(QUOTING_TEXT);
    });

    it("counts the records quoted, each once, in any order", () => {
      expect(quoted("Quoted record 2/3")).toBe(
        "Getting the price: 1 of 3 records quoted…"
      );
      expect(quoted("Quoted record 2/3")).toBe(
        "Getting the price: 1 of 3 records quoted…"
      );
      expect(quoted("Quoted record 0/3")).toBe(
        "Getting the price: 2 of 3 records quoted…"
      );
    });

    it("leaves the price on show until it is agreed to, then follows the wallet", () => {
      const payment = event({ message: "Waiting", phase: "payment" });

      expect(uploadProgressText(payment, progress)).toBeUndefined();

      progress.payment = "agreed";

      expect(uploadProgressText(payment, progress)).toBe(APPROVE_PAYMENT_TEXT);
      expect(
        uploadProgressText(event({ message: "x", phase: "approval" }), progress)
      ).toBe(APPROVE_LIMIT_TEXT);

      progress.payment = "sent";

      expect(uploadProgressText(payment, progress)).toBe(CONFIRMING_TEXT);
    });

    it("counts the records stored, each once, from their text or their counts", () => {
      expect(uploading({ message: "Stored new record 1/3" })).toBe(
        "Uploading: 1 of 3 records stored…"
      );
      expect(uploading({ message: "Confirmed available record 1/3" })).toBe(
        "Uploading: 1 of 3 records stored…"
      );
      expect(uploading({ message: "Already present record 2/3" })).toBe(
        "Uploading: 2 of 3 records stored…"
      );
      expect(
        uploading({
          completed: 3,
          message: "Confirmed available record",
          total: 3,
          unit: "records",
        })
      ).toBe("Uploading: 3 of 3 records stored…");
      expect(
        uploading({ message: "Storage payment confirmed" })
      ).toBeUndefined();
    });

    it("says when the upload is verified and finishing, and nothing for its end", () => {
      expect(
        uploadProgressText(
          event({ message: "Verifying stored records", phase: "uploading" }),
          progress
        )
      ).toBe(VERIFYING_TEXT);
      expect(
        uploadProgressText(event({ message: "x", phase: "complete" }), progress)
      ).toBe(FINISHING_TEXT);
      expect(
        uploadProgressText(
          event({ message: "x", phase: "complete", status: "succeeded" }),
          progress
        )
      ).toBeUndefined();
    });
  });

  describe("the sentence for a failure", () => {
    it("says the wallet refused, however the refusal is wrapped", () => {
      const rejected = Object.assign(new Error("user rejected action"), {
        code: "ACTION_REJECTED",
      });

      expect(uploadFailureText({ code: 4001, message: "User denied" })).toBe(
        REFUSED_TEXT
      );
      expect(
        uploadFailureText(
          sdkError("PAYMENT_FAILED", "Storage payment failed: x", rejected)
        )
      ).toBe(REFUSED_TEXT);
    });

    it("never quotes the wallet's error, which may carry the transaction", () => {
      const walletError = Object.assign(
        new Error('execution reverted (transaction={ "data": "0xdeadbeef" })'),
        { code: "CALL_EXCEPTION" }
      );
      const text = uploadFailureText(
        sdkError(
          "PAYMENT_FAILED",
          `Storage payment failed: ${walletError.message}`,
          walletError
        )
      );

      expect(text).toBe(PAYMENT_FAILED_TEXT);
      expect(text).not.toContain("0xdeadbeef");
    });

    it("says a payment whose transaction is known nowhere was not paid again, in the OS's words", () => {
      expect(
        uploadFailureText(
          sdkError(
            "UPLOAD_FAILED",
            "File upload failed: payment error: Payment outcome unknown: journal contains no valid transaction hash"
          )
        )
      ).toBe(PAYMENT_UNKNOWN_TEXT);
    });

    it("says a wallet step that was not taken in its own words", () => {
      const step = Object.assign(
        new Error("Switch the wallet to Arbitrum One, then try again."),
        { name: "WalletStepError" }
      );

      expect(uploadFailureText(sdkError("PAYMENT_FAILED", "x", step))).toBe(
        "Switch the wallet to Arbitrum One, then try again."
      );
    });

    it("says the network could not be reached, or the browser cannot upload", () => {
      expect(uploadFailureText(refusal("unreachable"))).toBe(UNREACHABLE_TEXT);
      expect(uploadFailureText(refusal("unsupported"))).toBe(NO_UPLOADS_TEXT);
      expect(uploadFailureText(sdkError("CONNECTION_FAILED", "x"))).toBe(
        UNREACHABLE_TEXT
      );
      expect(
        uploadFailureText(
          new DOMException("The Autonomi client was closed", "AbortError")
        )
      ).toBe(UNREACHABLE_TEXT);
    });

    it("says the wallet lacks the fee", () => {
      expect(
        uploadFailureText(
          sdkError("PAYMENT_FAILED", "x", { code: "INSUFFICIENT_FUNDS" })
        )
      ).toBe(NO_FEE_TEXT);
    });

    it("gives the network's reason for anything else, as a short sentence", () => {
      expect(
        uploadFailureText(
          sdkError(
            "UPLOAD_FAILED",
            "File upload failed: Quote collection timed out after 30s"
          )
        )
      ).toBe("The upload failed: Quote collection timed out after 30s.");
      expect(
        uploadFailureText(
          sdkError("UPLOAD_FAILED", `File upload failed: ${"x".repeat(500)}`)
        )
      ).toHaveLength("The upload failed: ".length + 200);
    });
  });

  describe("an upload", () => {
    it("asks about the price before the wallet is asked to pay, and pays on yes", async () => {
      const harness = setUp();
      const outcome = upload(harness);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        address: ADDRESS.toLowerCase(),
        status: "uploaded",
      });
      expect(harness.confirm).toHaveBeenCalledWith({
        atto: "300000000000000",
        text: "0.0003 ANT",
      });
      expect(harness.wallet.pay).toHaveBeenCalledTimes(1);
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("goes up public unless told private, which it tells the network", async () => {
      const harness = setUp({ quotes: [] });

      await upload(harness);
      await upload(harness, undefined, PRIVATE_FILE);

      expect(harness.client.upload.mock.calls[0][1]).not.toHaveProperty(
        "visibility"
      );
      expect(harness.client.upload).toHaveBeenLastCalledWith(
        PNG,
        expect.objectContaining({
          contentType: "image/png",
          name: "stable-diffusion.png",
          visibility: "private",
        })
      );
    });

    it("ends with a private file's DataMap, in base64, in place of an address", async () => {
      const harness = setUp({ dataMap: DATA_MAP });
      const outcome = upload(harness, undefined, PRIVATE_FILE);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        dataMap: DATA_MAP_TEXT,
        status: "uploaded",
      });
    });

    it("fails, saying so, when the network gives no DataMap for a private file", async () => {
      const harness = setUp({ dataMap: new Uint8Array() });
      const outcome = upload(harness, undefined, PRIVATE_FILE);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        status: "failed",
        text: "The upload failed: the network gave no DataMap for the file.",
      });
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("holds the payment until the price is answered", async () => {
      const harness = setUp();
      const outcome = upload(harness);

      for (let round = 0; round < 10; round += 1) {
        // eslint-disable-next-line no-await-in-loop
        await tick();
      }

      expect(harness.costs).toHaveLength(1);
      expect(harness.wallet.pay).not.toHaveBeenCalled();

      await answerPrice(harness, true);
      await outcome;

      expect(harness.wallet.pay).toHaveBeenCalledTimes(1);
    });

    it("pays nothing and stores nothing when the price is declined", async () => {
      const harness = setUp();
      const outcome = upload(harness);

      await answerPrice(harness, false);

      await expect(outcome).resolves.toStrictEqual({
        retained: undefined,
        status: "cancelled",
      });
      expect(harness.wallet.pay).not.toHaveBeenCalled();
      expect(harness.statuses).not.toContain(
        "Uploading: 1 of 2 records stored…"
      );
      expect(harness.recovery.discard).toHaveBeenCalledTimes(1);
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("says each step, from connecting to storing", async () => {
      const harness = setUp();
      const outcome = upload(harness);

      await answerPrice(harness, true);
      await outcome;

      expect(harness.statuses).toStrictEqual([
        PREPARING_TEXT,
        CONNECTING_TEXT,
        QUOTING_TEXT,
        "Getting the price: 1 of 2 records quoted…",
        "Getting the price: 2 of 2 records quoted…",
        OPENING_WALLET_TEXT,
        APPROVE_PAYMENT_TEXT,
        CONFIRMING_TEXT,
        UPLOADING_TEXT,
        "Uploading: 1 of 2 records stored…",
        "Uploading: 2 of 2 records stored…",
      ]);
    });

    it("asks about a Merkle payment's most", async () => {
      const harness = setUp({ merkle: true });
      const outcome = upload(harness);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toMatchObject({ status: "uploaded" });
      expect(harness.confirm).toHaveBeenCalledWith({
        atto: "7000000000000000",
        text: "up to 0.007 ANT",
      });
    });

    it("asks nothing when there is nothing to pay", async () => {
      const harness = setUp({ quotes: [] });

      await expect(upload(harness)).resolves.toMatchObject({
        status: "uploaded",
      });
      expect(harness.confirm).not.toHaveBeenCalled();
      expect(harness.wallet.pay).not.toHaveBeenCalled();
    });

    it("makes the wallet's payment for each upload alone", async () => {
      const harness = setUp({ quotes: [] });

      await upload(harness);
      await upload(harness);

      expect(mockCreateWalletPayment).toHaveBeenCalledTimes(2);
    });

    it("stops while the price is asked: nothing paid, the input let go", async () => {
      const harness = setUp();
      const controller = new AbortController();
      const outcome = upload(harness, controller.signal);

      await untilAsked(harness);
      controller.abort();

      await expect(outcome).resolves.toStrictEqual({
        retained: undefined,
        status: "cancelled",
      });
      expect(harness.wallet.pay).not.toHaveBeenCalled();
      expect(harness.recovery.discard).toHaveBeenCalledTimes(1);
      expect(harness.statuses).toContain(STOPPING_TEXT);
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("asks the user to refuse in the wallet when stopped while it asks to pay", async () => {
      const harness = setUp({ walletWaits: true });
      const controller = new AbortController();
      const outcome = upload(harness, controller.signal);

      await answerPrice(harness, true);
      await tick();
      controller.abort();

      await expect(outcome).resolves.toMatchObject({ status: "cancelled" });
      expect(harness.statuses).toContain(STOPPING_IN_WALLET_TEXT);
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("keeps a paid upload that is stopped, for a Resume", async () => {
      const harness = setUp({ stall: forever() }, fakeRecovery(true));
      const controller = new AbortController();
      const outcome = upload(harness, controller.signal);

      await answerPrice(harness, true);
      await tick();
      controller.abort();

      await expect(outcome).resolves.toStrictEqual({
        retained: harness.recovery,
        status: "cancelled",
      });
      expect(harness.recovery.discard).not.toHaveBeenCalled();
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("keeps a paid upload that fails, for a Resume, and says why", async () => {
      const harness = setUp(
        {
          failAfterPayment: sdkError(
            "UPLOAD_FAILED",
            "File upload failed: no peers"
          ),
        },
        fakeRecovery(true)
      );
      const outcome = upload(harness);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        retained: harness.recovery,
        status: "failed",
        text: "The upload failed: no peers.",
      });
      expect(harness.recovery.discard).not.toHaveBeenCalled();
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("lets go of an unpaid upload that fails, and says why", async () => {
      const harness = setUp({
        failBeforePayment: sdkError(
          "LOOKUP_FAILED",
          "Closest-node lookup failed"
        ),
      });

      await expect(upload(harness)).resolves.toStrictEqual({
        retained: undefined,
        status: "failed",
        text: UNREACHABLE_TEXT,
      });
      expect(harness.recovery.discard).toHaveBeenCalledTimes(1);
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("counts a payment sent but not yet confirmed as paid", async () => {
      const recovery = { ...fakeRecovery(), pendingPayments: [{}] };
      const harness = setUp(
        { failAfterPayment: sdkError("PAYMENT_UNRESOLVED", "x") },
        recovery
      );
      const outcome = upload(harness);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toMatchObject({ retained: recovery });
      expect(recovery.discard).not.toHaveBeenCalled();
    });

    it("says so when the network cannot be reached, with no lease to release", async () => {
      const harness = setUp();

      mockLease.mockRejectedValueOnce(refusal("unreachable"));

      await expect(upload(harness)).resolves.toStrictEqual({
        status: "failed",
        text: UNREACHABLE_TEXT,
      });
      expect(harness.client.upload).not.toHaveBeenCalled();
      expect(harness.release).not.toHaveBeenCalled();
    });

    it("says so when this browser cannot upload, and releases the lease", async () => {
      const harness = setUp({ cannotUpload: true });

      await expect(upload(harness)).resolves.toStrictEqual({
        status: "failed",
        text: NO_UPLOADS_TEXT,
      });
      expect(harness.client.upload).not.toHaveBeenCalled();
      expect(harness.release).toHaveBeenCalledTimes(1);
    });

    it("takes no lease when the wallet's payment cannot be made", async () => {
      const harness = setUp();

      mockCreateWalletPayment.mockReset();
      mockCreateWalletPayment.mockRejectedValueOnce(
        new Error("Ethers v6 could not be loaded")
      );

      await expect(upload(harness)).resolves.toStrictEqual({
        status: "failed",
        text: "The upload failed: Ethers v6 could not be loaded.",
      });
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("finishes a retained upload with Resume, asking about anything new to pay", async () => {
      const harness = setUp();
      const retained = fakeRecovery(true) as unknown as AntSdk.UploadRecovery;
      const outcome = resumeAutonomiUpload(retained, {
        confirm: harness.confirm,
        onStatus: (text) => harness.statuses.push(text),
        signal: new AbortController().signal,
      });

      await answerPrice(harness, true);

      await expect(outcome).resolves.toMatchObject({ status: "uploaded" });
      expect(harness.client.resumeUpload).toHaveBeenCalledWith(
        retained,
        expect.objectContaining({ payment: expect.anything() as unknown })
      );
      expect(harness.client.upload).not.toHaveBeenCalled();
      expect(harness.release).toHaveBeenCalledTimes(1);
    });
  });
  describe("under Connections set to none", () => {
    beforeEach(() => {
      loadSettings({ connections: "none" });
    });

    afterEach(() => {
      resetSettings();
    });

    it("asks nothing of the wallet and takes no lease, saying why", async () => {
      const harness = setUp();

      await expect(upload(harness)).resolves.toStrictEqual({
        status: "failed",
        text: AUTONOMI_OFF_TEXT,
      });
      expect(mockCreateWalletPayment).not.toHaveBeenCalled();
      expect(mockLease).not.toHaveBeenCalled();
      expect(harness.confirm).not.toHaveBeenCalled();
    });

    it("hands a Resume's input back as it came, still paid for", async () => {
      const harness = setUp();
      const retained = fakeRecovery(true) as unknown as AntSdk.UploadRecovery;

      await expect(
        resumeAutonomiUpload(retained, {
          confirm: harness.confirm,
          onStatus: (text) => harness.statuses.push(text),
          signal: new AbortController().signal,
        })
      ).resolves.toStrictEqual({
        retained,
        status: "failed",
        text: AUTONOMI_OFF_TEXT,
      });
      expect(mockLease).not.toHaveBeenCalled();
    });

    it("says why when the network refused for this reason", () => {
      expect(uploadFailureText(autonomiDownloadError("off"))).toBe(
        AUTONOMI_OFF_TEXT
      );
    });
  });

  describe("where an upload is, with each sentence", () => {
    it("is its stage, and its records while storing", () => {
      const progress = newUploadProgress();
      const stepOf = (fields: ProgressFields): unknown =>
        uploadProgressStatus(event(fields), progress)?.step;

      expect(stepOf({ message: "x", phase: "connecting" })).toStrictEqual({
        stage: "preparing",
      });
      expect(stepOf({ message: "Quoted record 1/2" })).toStrictEqual({
        stage: "quoting",
      });
      expect(stepOf({ message: "x", phase: "approval" })).toStrictEqual({
        stage: "paying",
      });
      expect(
        stepOf({ message: "Stored new record 1/3", phase: "uploading" })
      ).toStrictEqual({ records: { done: 1, total: 3 }, stage: "uploading" });
      expect(
        stepOf({ message: "Verifying stored records", phase: "uploading" })
      ).toStrictEqual({ stage: "verifying" });
    });

    it("goes to the caller with the sentence", async () => {
      const harness = setUp();
      const steps: unknown[] = [];
      const outcome = uploadToAutonomi(PNG, FILE, {
        confirm: harness.confirm,
        onStatus: (text, step) => steps.push([text, step]),
        signal: new AbortController().signal,
      });

      await answerPrice(harness, true);
      await outcome;

      expect(steps.slice(0, 2)).toStrictEqual([
        [PREPARING_TEXT, { stage: "preparing" }],
        [CONNECTING_TEXT, { stage: "preparing" }],
      ]);
      expect(steps).toContainEqual([OPENING_WALLET_TEXT, { stage: "paying" }]);
      expect(steps.at(-1)).toStrictEqual([
        "Uploading: 2 of 2 records stored…",
        { records: { done: 2, total: 2 }, stage: "uploading" },
      ]);
    });
  });

  describe("a tracked upload", () => {
    afterEach(() => {
      resetUploads();
    });

    it("is in the uploads store from its start: its name, size and app", async () => {
      const harness = setUp();
      const { id, outcome } = track(harness);

      expect(uploadsSnapshot().current).toStrictEqual([
        expect.objectContaining({
          id,
          name: "stable-diffusion.png",
          size: PNG.size,
          source: "Paint",
          state: "preparing",
        }),
      ]);

      await answerPrice(harness, false);
      await outcome;
    });

    it("goes through each stage, counting the records stored", async () => {
      const harness = setUp();
      const states: string[] = [];
      const records: string[] = [];
      const unsubscribe = subscribeUploads(() => {
        const item = firstCurrent();
        const stored = item?.progress
          ? `${item.progress.done}/${item.progress.total}`
          : undefined;

        if (item && states.at(-1) !== item.state) states.push(item.state);
        if (stored && records.at(-1) !== stored) records.push(stored);
      });
      const { outcome } = track(harness);

      await answerPrice(harness, true);
      await outcome;
      unsubscribe();

      expect(states).toStrictEqual([
        "preparing",
        "quoting",
        "awaitingConfirmation",
        "paying",
        "uploading",
      ]);
      expect(records).toStrictEqual(["1/2", "2/2"]);
    });

    it("waits for the app's answer to the price, Cancel still possible", async () => {
      const harness = setUp();
      const { outcome } = track(harness);

      await untilAsked(harness);

      expect(firstCurrent()).toMatchObject({
        cancellable: true,
        state: "awaitingConfirmation",
        statusText:
          "Uploading costs 0.0003 ANT: waiting for your answer in Paint.",
      });
      expect(firstCurrent()?.cost).toBeUndefined();

      await answerPrice(harness, false);
      await outcome;
    });

    it("ends uploaded with its address, the price agreed to and its line in the record", async () => {
      const files = new Map<string, string>();
      const harness = setUp();

      setUploadsStorage(fakeStorage(files));

      const { outcome } = track(harness);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        address: ADDRESS.toLowerCase(),
        recorded: true,
        status: "uploaded",
      });
      expect(firstEarlier()).toMatchObject({
        address: ADDRESS.toLowerCase(),
        cost: { atto: "300000000000000", text: "0.0003 ANT" },
        state: "uploaded",
      });
      expect(files.get(AUTONOMI_UPLOADS_RECORD)).toContain(
        String.raw`${ADDRESS.toLowerCase()} stable\-diffusion\.png`
      );
    });

    it("is stopped by the store's Cancel while the price is asked: nothing paid", async () => {
      const harness = setUp();
      const { id, outcome } = track(harness);

      await untilAsked(harness);
      cancelUpload(id);

      await expect(outcome).resolves.toStrictEqual({
        retained: false,
        status: "cancelled",
      });
      expect(harness.wallet.pay).not.toHaveBeenCalled();
      expect(firstEarlier()).toMatchObject({
        state: "cancelled",
        statusText: UPLOAD_CANCELLED_TEXT,
      });
      expect(firstEarlier()?.cost).toBeUndefined();
    });

    it("tells its app each sentence, when Cancel no longer can, and where the upload is", async () => {
      const harness = setUp();
      const onStatus = jest.fn();
      const { outcome } = track(harness, onStatus);

      await answerPrice(harness, false);
      await outcome;

      expect(onStatus.mock.calls[0]).toStrictEqual([
        PREPARING_TEXT,
        true,
        { stage: "preparing" },
      ]);
      expect(onStatus.mock.calls.at(-1)).toStrictEqual([
        STOPPING_TEXT,
        false,
        { stage: "quoting" },
      ]);
    });

    it("keeps a paid upload that fails in the store, and tells its app it is kept", async () => {
      const harness = setUp(FAILED_AFTER_PAYMENT(), fakeRecovery(true));
      const { outcome } = track(harness);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        retained: true,
        status: "failed",
        text: "The upload failed: no peers.",
      });
      expect(firstCurrent()?.state).toBe("retained");
      expect(harness.recovery.discard).not.toHaveBeenCalled();
    });

    it("resumes under the same item from the kept input, a new price added to the cost", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const { harness, id } = await retainedUpload(plan);

      delete plan.failAfterPayment;

      const resumed = resumeTracked(id, { confirm: harness.confirm });

      await answerPrice(harness, true);

      await expect(resumed?.outcome).resolves.toMatchObject({
        status: "uploaded",
      });
      expect(resumed?.id).toBe(id);
      expect(harness.client.resumeUpload).toHaveBeenCalledWith(
        harness.recovery,
        expect.anything()
      );
      expect(firstEarlier()).toMatchObject({
        cost: { atto: "600000000000000", text: "0.0006 ANT" },
        id,
      });
    });

    it("is resumed by the store where no app holds it, with what was paid", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const { harness, id } = await retainedUpload(plan);

      delete plan.failAfterPayment;
      plan.reusesPayment = true;
      resumeUpload(id);
      await until(() => firstEarlier() !== undefined);

      expect(firstEarlier()).toMatchObject({ id, state: "uploaded" });
      expect(harness.confirm).toHaveBeenCalledTimes(1);
      expect(harness.wallet.pay).toHaveBeenCalledTimes(1);
    });

    it("does what its app asked with the address once, when it is uploaded", async () => {
      const harness = setUp();
      const onUploaded = jest.fn();
      const { outcome } = track(harness, undefined, onUploaded);

      await answerPrice(harness, true);
      await outcome;

      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({
        address: ADDRESS.toLowerCase(),
      });
    });

    it("does what its app asked once a Resume by the store uploads it, and not before", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const harness = setUp(plan, fakeRecovery(true));
      const onUploaded = jest.fn();
      const { id, outcome } = track(harness, undefined, onUploaded);

      await answerPrice(harness, true);
      await outcome;

      expect(onUploaded).not.toHaveBeenCalled();

      delete plan.failAfterPayment;
      plan.reusesPayment = true;
      resumeUpload(id);
      await until(() => firstEarlier() !== undefined);

      expect(firstEarlier()).toMatchObject({ id, state: "uploaded" });
      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({
        address: ADDRESS.toLowerCase(),
      });
    });

    it("does what its app asked with the DataMap of a private file, and ends with it", async () => {
      const files = new Map<string, string>();
      const harness = setUp({ dataMap: DATA_MAP });
      const onUploaded = jest.fn();

      setUploadsStorage(fakeStorage(files));

      const { outcome } = track(harness, undefined, onUploaded, PRIVATE_FILE);

      await answerPrice(harness, true);

      await expect(outcome).resolves.toStrictEqual({
        dataMap: DATA_MAP_TEXT,
        recorded: true,
        status: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({ dataMap: DATA_MAP_TEXT });
      expect(firstEarlier()).toMatchObject({
        private: true,
        state: "uploaded",
      });
      expect(firstEarlier()).not.toHaveProperty("address");
    });

    it("keeps nothing of a private file's DataMap in the store's files: its line in the record says private", async () => {
      const files = new Map<string, string>();
      const harness = setUp({ dataMap: DATA_MAP });

      setUploadsStorage(fakeStorage(files));

      const { outcome } = track(harness, undefined, undefined, PRIVATE_FILE);

      await answerPrice(harness, true);
      await outcome;

      expect(files.get(AUTONOMI_UPLOADS_RECORD)).toContain(
        String.raw`Z private stable\-diffusion\.png`
      );
      expect([...files.values()].join("\n")).not.toContain(DATA_MAP_TEXT);
    });

    it("does what its app asked with the DataMap once a Resume uploads a private file", async () => {
      const plan: Plan = { ...FAILED_AFTER_PAYMENT(), dataMap: DATA_MAP };
      const harness = setUp(plan, fakeRecovery(true));
      const onUploaded = jest.fn();
      const { id, outcome } = track(
        harness,
        undefined,
        onUploaded,
        PRIVATE_FILE
      );

      await answerPrice(harness, true);
      await outcome;

      delete plan.failAfterPayment;

      const resumed = resumeTracked(id, { confirm: harness.confirm });

      await answerPrice(harness, true);

      await expect(resumed?.outcome).resolves.toStrictEqual({
        dataMap: DATA_MAP_TEXT,
        recorded: false,
        status: "uploaded",
      });
      expect(onUploaded).toHaveBeenCalledTimes(1);
      expect(onUploaded).toHaveBeenCalledWith({ dataMap: DATA_MAP_TEXT });
      expect(firstEarlier()).toMatchObject({
        id,
        private: true,
        state: "uploaded",
      });
    });

    it("never does what its app asked when the paid upload is discarded", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const harness = setUp(plan, fakeRecovery(true));
      const onUploaded = jest.fn();
      const { id, outcome } = track(harness, undefined, onUploaded);

      await answerPrice(harness, true);
      await outcome;
      discardUpload(id);
      await until(() => firstEarlier() !== undefined);

      expect(firstEarlier()).toMatchObject({ id, state: "cancelled" });
      expect(onUploaded).not.toHaveBeenCalled();
    });

    it("declines a new price when the store resumes it, paying nothing more", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const { harness, id } = await retainedUpload(plan);

      delete plan.failAfterPayment;
      resumeUpload(id);
      await until(() => firstCurrent()?.statusText === NEW_PAYMENT_TEXT);

      expect(firstCurrent()).toMatchObject({ id, state: "retained" });
      expect(firstCurrent()?.statusText).toBe(NEW_PAYMENT_TEXT);
      expect(harness.wallet.pay).toHaveBeenCalledTimes(1);
      expect(harness.recovery.discard).not.toHaveBeenCalled();
    });

    it("keeps a paid upload whose Resume cannot reach the network, for another Resume", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const { harness, id } = await retainedUpload(plan);

      delete plan.failAfterPayment;
      mockLease.mockRejectedValueOnce(refusal("unreachable"));

      await expect(
        resumeTracked(id, { confirm: harness.confirm })?.outcome
      ).resolves.toStrictEqual({
        retained: true,
        status: "failed",
        text: UNREACHABLE_TEXT,
      });
      expect(firstCurrent()).toMatchObject({
        cost: { atto: "300000000000000", text: "0.0003 ANT" },
        id,
        state: "retained",
      });
      expect(harness.recovery.discard).not.toHaveBeenCalled();

      const again = resumeTracked(id, { confirm: harness.confirm });

      await answerPrice(harness, true);
      await again?.outcome;

      expect(harness.client.resumeUpload).toHaveBeenCalledWith(
        harness.recovery,
        expect.anything()
      );
    });

    it("keeps a paid upload whose Resume is cancelled while connecting", async () => {
      const { harness, id } = await retainedUpload(FAILED_AFTER_PAYMENT());

      mockLease.mockImplementationOnce(
        (options?: { signal?: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () =>
              reject(
                Object.assign(new Error("The download was cancelled"), {
                  name: "AbortError",
                })
              )
            );
          })
      );

      const resumed = resumeTracked(id, { confirm: harness.confirm });

      await tick();
      cancelUpload(id);

      await expect(resumed?.outcome).resolves.toStrictEqual({
        retained: true,
        status: "cancelled",
      });
      expect(firstCurrent()).toMatchObject({
        id,
        state: "retained",
        statusText: UPLOAD_STOPPED_PAID_TEXT,
      });
      expect(firstEarlier()).toBeUndefined();
      expect(harness.recovery.discard).not.toHaveBeenCalled();
    });

    it("keeps a paid upload whose Resume cannot load the wallet's payment", async () => {
      const { harness, id } = await retainedUpload(FAILED_AFTER_PAYMENT());

      mockCreateWalletPayment.mockRejectedValueOnce(
        new Error("Ethers v6 could not be loaded")
      );

      await expect(
        resumeTracked(id, { confirm: harness.confirm })?.outcome
      ).resolves.toMatchObject({ retained: true, status: "failed" });
      expect(firstCurrent()?.state).toBe("retained");
      expect(harness.recovery.discard).not.toHaveBeenCalled();
    });

    it("counts a price once the wallet has sent its payment, not once it is agreed", async () => {
      const harness = setUp({ walletWaits: true });
      const { id, outcome } = track(harness);

      await answerPrice(harness, true);
      await tick();

      expect(firstCurrent()?.state).toBe("paying");
      expect(firstCurrent()?.cost).toBeUndefined();

      cancelUpload(id);
      await outcome;

      expect(firstEarlier()?.cost).toBeUndefined();
    });

    it("counts a price once, however often the wallet says it sent the payment", async () => {
      const harness = setUp({ walletSendsTwice: true });
      const { outcome } = track(harness);

      await answerPrice(harness, true);
      await outcome;

      expect(firstEarlier()?.cost).toStrictEqual({
        atto: "300000000000000",
        text: "0.0003 ANT",
      });
    });

    it("does not add a Resume's price the wallet refused to what was paid", async () => {
      const plan = FAILED_AFTER_PAYMENT();
      const { harness, id } = await retainedUpload(plan);

      delete plan.failAfterPayment;
      plan.walletRefuses = true;

      const resumed = resumeTracked(id, { confirm: harness.confirm });

      await answerPrice(harness, true);

      await expect(resumed?.outcome).resolves.toMatchObject({
        retained: true,
        status: "failed",
      });
      expect(firstCurrent()?.cost).toStrictEqual({
        atto: "300000000000000",
        text: "0.0003 ANT",
      });
    });

    it("is not resumed unless it waits for Resume", () => {
      expect(
        resumeTracked("not-there", { confirm: jest.fn() })
      ).toBeUndefined();
    });
  });
});

describe("the journal of tracked uploads", () => {
  const journal = new Map<string, JournalEntry>();
  const memory: JournalStore = {
    delete: jest.fn((id: string) => {
      journal.delete(id);

      return Promise.resolve();
    }),
    entries: () => Promise.resolve([...journal.values()]),
    put: jest.fn((entry: JournalEntry) => {
      journal.set(entry.id, { ...entry });

      return Promise.resolve();
    }),
  };
  const LEFT: JournalEntry = {
    app: { identity: "tube-app", requestId: "up-9" },
    checkpoint: "proofs",
    contentType: "image/png",
    id: "left-1",
    name: "stable-diffusion.png",
    payment: "sent",
    size: PNG.size,
    source: "Tube App",
    startedAt: 1_700_000_000_000,
  };

  beforeEach(() => {
    setJournalStore(memory);
  });

  afterEach(() => {
    journal.clear();
    resetUploads();
    setJournalStore();
    jest.clearAllMocks();
    mockLease.mockReset();
    mockCreateWalletPayment.mockReset();
  });

  it("keeps a public upload's checkpoints, Pay before the wallet is asked, then forgets it once uploaded", async () => {
    const harness = setUp({ checkpoints: true });
    const { id, outcome } = track(harness);

    await untilAsked(harness);

    expect(journal.get(id)).toMatchObject({
      checkpoint: "before-payment",
      name: "stable-diffusion.png",
      payment: "unpaid",
      size: PNG.size,
      source: "Paint",
    });

    await answerPrice(harness, true);
    await until(() => harness.wallet.pay.mock.calls.length > 0);

    const agreedWrite = jest
      .mocked(memory.put)
      .mock.calls.findIndex(
        ([entry]: [JournalEntry]) => entry.payment === "agreed"
      );

    expect(agreedWrite).toBeGreaterThan(-1);
    expect(
      jest.mocked(memory.put).mock.invocationCallOrder[agreedWrite]
    ).toBeLessThan(harness.wallet.pay.mock.invocationCallOrder[0]);

    await expect(outcome).resolves.toMatchObject({ status: "uploaded" });
    await until(() => !journal.has(id));

    expect(journal.has(id)).toBe(false);
  });

  it("keeps a paid upload that failed, for a Resume after a reload, and forgets one declined at the price", async () => {
    const paid = setUp(
      { ...FAILED_AFTER_PAYMENT(), checkpoints: true },
      fakeRecovery(true)
    );
    const failed = track(paid);

    await answerPrice(paid, true);
    await failed.outcome;

    expect(journal.get(failed.id)).toMatchObject({
      checkpoint: "proofs",
      payment: "sent",
    });

    const declined = setUp({ checkpoints: true });
    const cancelled = track(declined);

    await answerPrice(declined, false);
    await cancelled.outcome;
    await until(() => !journal.has(cancelled.id));

    expect(journal.has(cancelled.id)).toBe(false);
  });

  it("keeps nothing of a private upload, whose key only its window holds", async () => {
    const harness = setUp({ checkpoints: true, dataMap: DATA_MAP });
    const { outcome } = track(harness, undefined, undefined, PRIVATE_FILE);

    await answerPrice(harness, true);
    await outcome;

    expect(memory.put).not.toHaveBeenCalled();
  });

  it("brings back at a new start the paid upload a closed page left, waiting for Resume, and refuses another file for it", async () => {
    journal.set(LEFT.id, LEFT);
    await restoreLeftUploads();

    expect(firstCurrent()).toMatchObject({
      id: "left-1",
      left: true,
      name: "stable-diffusion.png",
      source: "Tube App",
      state: "retained",
      statusText: leftUploadText(LEFT),
    });

    const harness = setUp({ checkpoints: true, reusesPayment: true });

    expect(
      resumeLeftUpload("left-1", new Blob(["another file"]), {
        confirm: harness.confirm,
      })
    ).toStrictEqual({ refused: notTheFileText(LEFT) });
  });

  it("finishes it with its file chosen again, from its checkpoint, paying nothing more, and tells its app its address", async () => {
    setUploadsStorage(fakeStorage(new Map()));
    journal.set(LEFT.id, LEFT);
    await restoreLeftUploads();

    const harness = setUp({ checkpoints: true, reusesPayment: true });
    const onUploaded = jest.fn();
    const resumed = resumeLeftUpload("left-1", PNG, {
      confirm: harness.confirm,
      onUploaded,
    });

    if (!resumed || "refused" in resumed) throw new Error("Not resumed");

    await expect(resumed.outcome).resolves.toMatchObject({
      address: ADDRESS.toLowerCase(),
      status: "uploaded",
    });
    expect([
      harness.client.upload.mock.calls[0][1].checkpoint,
      harness.confirm.mock.calls.length,
    ]).toStrictEqual(["proofs", 0]);
    expect(onUploaded).toHaveBeenCalledWith(
      { address: ADDRESS.toLowerCase() },
      { contentType: "image/png", name: "stable-diffusion.png" }
    );
    expect([
      firstEarlier()?.state,
      firstEarlier()?.address,
      "left" in (firstEarlier() ?? {}),
    ]).toStrictEqual(["uploaded", ADDRESS.toLowerCase(), false]);
    await until(
      () =>
        mockRecordUploadOutcome.mock.calls.length > 0 && !journal.has("left-1")
    );
    expect([
      mockRecordUploadOutcome.mock.calls,
      journal.has("left-1"),
    ]).toStrictEqual([
      [
        [
          "tube-app",
          {
            address: ADDRESS.toLowerCase(),
            at: expect.any(Number) as number,
            name: "stable-diffusion.png",
            requestId: "up-9",
            size: PNG.size,
          },
        ],
      ],
      false,
    ]);
  });

  it("leaves it waiting again, saying why, when its Resume cannot go on from its checkpoint", async () => {
    journal.set(LEFT.id, LEFT);
    await restoreLeftUploads();

    const harness = setUp({
      failBeforePayment: sdkError(
        "PAYMENT_UNRESOLVED",
        "Payment outcome unknown: journal contains no valid transaction hash"
      ),
    });
    const resumed = resumeLeftUpload("left-1", PNG, {
      confirm: harness.confirm,
    });

    if (!resumed || "refused" in resumed) throw new Error("Not resumed");

    await expect(resumed.outcome).resolves.toMatchObject({
      retained: true,
      status: "failed",
    });
    expect(firstCurrent()).toMatchObject({
      left: true,
      state: "retained",
      statusText: `${PAYMENT_UNKNOWN_TEXT} ${leftUploadText(LEFT)}`,
    });
    expect(journal.get("left-1")).toMatchObject({ checkpoint: "proofs" });
  });

  it("says, of one whose payment the wallet was asked for and that is found nowhere, that nothing was paid if the wallet shows nothing", async () => {
    journal.set(LEFT.id, { ...LEFT, payment: "agreed" });
    await restoreLeftUploads();

    const harness = setUp({
      failBeforePayment: sdkError(
        "PAYMENT_UNRESOLVED",
        "Payment outcome unknown: journal contains no valid transaction hash"
      ),
    });
    const resumed = resumeLeftUpload("left-1", PNG, {
      confirm: harness.confirm,
    });

    if (!resumed || "refused" in resumed) throw new Error("Not resumed");

    await resumed.outcome;

    expect(firstCurrent()).toMatchObject({
      left: true,
      state: "retained",
      statusText: NO_PAYMENT_FOUND_TEXT,
    });
    expect(harness.confirm).not.toHaveBeenCalled();
  });

  it("forgets one discarded, its payment not refunded", async () => {
    journal.set(LEFT.id, LEFT);
    await restoreLeftUploads();
    discardUpload("left-1");
    await until(() => !journal.has("left-1"));

    expect(journal.has("left-1")).toBe(false);
    expect(firstEarlier()).toMatchObject({
      id: "left-1",
      state: "cancelled",
      statusText: "Discarded; a payment that went out for it is not refunded.",
    });
    expect(uploadsSnapshot().current).toStrictEqual([]);
  });
});
