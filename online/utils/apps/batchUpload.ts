import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { deleteStagedSession } from "ant-sdk-record-store";
import {
  loadStagedRecord,
  newStagingSessionId,
  openStagingSession,
  requestPersistentStaging,
  type StagedWindow,
  stagingBudget,
} from "ant-sdk-staging";
import { type AntCore, loadAntCore } from "utils/apps/antCore";
import {
  ANT_SYMBOL,
  CONFIRMING_TEXT,
  connectFailureText,
  CONNECTING_TEXT,
  formatAttos,
  OPENING_WALLET_TEXT,
  QUOTING_TEXT,
  REFUSED_TEXT,
  UNREACHABLE_TEXT,
  type UploadCost,
  uploadFailureText,
  UPLOADING_TEXT,
  type UploadVisibility,
} from "utils/apps/autonomiUpload";
import { isPrivateUpload, type UploadedFile } from "utils/apps/uploadedFile";
import {
  forgetLeftUpload,
  type JournalBatch,
  type JournalBatchFile,
  type JournalBatchRecord,
  type JournalEntry,
  journalUpload,
  leftBatches,
  type UploadJournal,
} from "utils/apps/uploadJournal";
import {
  askUploadPrice,
  discardUpload,
  finishUpload,
  leaveUploadAgain,
  restartLeftUpload,
  restartUpload,
  restoreLeftUpload,
  startTrackedUpload,
  updateUpload,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { connectWallet, getCurrentUser } from "utils/wallet";
import { createWalletPayment, isWalletRejection } from "utils/walletPayment";


export type BatchUploadFile = {
  contentType: string;
  input: Blob;
  key: string;
  name: string;
  path?: string;
  requestId?: string;
  visibility: UploadVisibility;
};

export type BatchUploadOptions = {
  answerOnRows?: boolean;
  app?: { identity: string };
};

export type BatchFileOutcome =
  | {
      contentType: string;
      path?: string;
      size: number;
      status: "uploaded";
      uploaded: UploadedFile;
    }
  | { status: "failed"; text: string }
  | { status: "notUploaded"; text: string }
  | { status: "retained"; text: string };

export type BatchUploadPhase =
  | { count: number; current: number; name: string; state: "staging" }
  | { done: number; state: "storing"; total: number }
  | { state: "asking" }
  | { state: "connecting" }
  | { state: "paying"; text: string }
  | { state: "quoting" };

type PhaseTold =
  | { state: "storing"; total: number }
  | Exclude<BatchUploadPhase, { state: "storing" }>;

export type BatchUploadCallbacks = {
  confirm: (
    cost: UploadCost,
    files: number,
    answered?: AbortSignal
  ) => Promise<boolean>;
  onFile: (key: string, outcome: BatchFileOutcome) => void;
  onPhase: (phase: BatchUploadPhase) => void;
};

export type BatchUploadEnd = {
  failed: number;
  notUploaded: number;
  retained: number;
  text?: string;
  transactionHashes: string[];
  uploaded: number;
};

export const DECLINED_REASON = "declined";
export const NO_STAGING_TEXT =
  "This browser cannot prepare uploads (it needs Web Workers and IndexedDB), so nothing was uploaded.";
export const STAGING_TEXT = (
  name: string,
  current: number,
  count: number
): string => `Preparing ${name} (${current} of ${count})…`;
export const RECORDS_GONE_TEXT =
  "The browser no longer holds the files' prepared records, so the batch cannot go on: upload the files again. What was paid for them stays paid.";
export const WAITING_RESUME_TEXT =
  "Paid for and not finished: press Resume to store the files.";
export const CANCELLED_TEXT = "Cancelled. Nothing was paid.";
export const DECLINED_MORE_TEXT = "Cancelled. Nothing more was paid.";
export const STOPPED_TEXT = "Stopped.";
export const NO_ADDRESS_TEXT = "The file's preparation gave no address.";
export const BATCH_COST_TEXT = (cost: UploadCost, files: number): string =>
  `Uploading ${files} files together costs ${cost.text}.`;
export const BATCH_RESUME_COST_TEXT = (cost: UploadCost): string =>
  `Finishing the batch costs ${cost.text} more.`;
export const NEW_PAYMENT_TEXT =
  "Finishing the batch needs a new payment: reload the OS, then press Resume in the Uploads window, which asks the price.";

type StagedRecord = JournalBatchRecord;

type PaymentNetwork = AntSdk.PaymentNetwork;
type CoreNetwork = {
  chain_id: number;
  payment_token_address: string;
  payment_vault_address: string;
};
type Hello = {
  capabilities?: unknown;
  endpoint?: { multiaddr?: unknown };
  payment?: Partial<CoreNetwork>;
};
type Quote = AntSdk.VerifiedStorageQuote;
type Receipt = AntSdk.PaymentReceipt;
type MerkleRequest = AntSdk.MerklePaymentRequest;
type Report = (message: string, details?: AntSdk.ProgressDetails) => void;
type PaymentCallback = (
  networkValue: unknown,
  value: unknown,
  persist: unknown
) => Promise<Receipt>;
type GlueClient = InstanceType<AntCore["glue"]["BrowserNetworkClient"]>;
type Connected = {
  client: GlueClient;
  core: CoreNetwork;
  network: PaymentNetwork;
};

const STORED_PATTERN =
  /^(?:Stored (?:new )?|Already present )record \d{1,9}\/(\d{1,9})/u;
const QUOTED_PATTERN = /^Quoted record \d{1,9}\/\d{1,9}/u;
const MISSING_RECORD_PATTERN = /Staged upload record .* is missing/u;

const cancelledError = (): Error =>
  Object.assign(new Error("cancelled"), { name: "AbortError" });

const evmAddress = (value: unknown): string =>
  typeof value === "string" ? value.toLowerCase() : "";

const coreNetworkOf = (network: PaymentNetwork): CoreNetwork => ({
  chain_id: network.chainId,
  payment_token_address: network.paymentTokenAddress,
  payment_vault_address: network.paymentVaultAddress,
});

const sameCoreNetwork = (value: unknown, expected: CoreNetwork): boolean =>
  typeof value === "object" &&
  value !== null &&
  (value as CoreNetwork).chain_id === expected.chain_id &&
  evmAddress((value as CoreNetwork).payment_token_address) ===
    evmAddress(expected.payment_token_address) &&
  evmAddress((value as CoreNetwork).payment_vault_address) ===
    evmAddress(expected.payment_vault_address);

const quoteTotal = (quotes: readonly Quote[]): bigint =>
  quotes.reduce((sum, { amount }) => {
    if (!/^\d+$/u.test(amount)) {
      throw new Error("A storage quote has an amount that is not a number");
    }

    return sum + BigInt(amount);
  }, 0n);

const checkReceipt = (
  receipt: Receipt,
  quotes: readonly Quote[],
  merkle?: MerkleRequest
): void => {
  if (!/^\d+$/u.test(receipt.totalAmount)) {
    throw new Error("The payment's receipt has no amount");
  }

  if (merkle) {
    if (
      BigInt(receipt.totalAmount) > BigInt(merkle.maximumAmount) ||
      !receipt.transactionHash
    ) {
      throw new Error(
        "The Merkle payment's receipt does not match the request"
      );
    }

    return;
  }

  if (BigInt(receipt.totalAmount) !== quoteTotal(quotes)) {
    throw new Error("The payment's receipt does not match the quotes");
  }

  if (
    quotes.length > 0 &&
    (typeof receipt.transactionHash !== "string" ||
      receipt.transactionHash.trim() === "")
  ) {
    throw new Error("The payment's receipt names no transaction");
  }
};

const persisted = async (
  persist: unknown,
  evidence: unknown
): Promise<void> => {
  if (typeof persist !== "function") return;

  try {
    await (persist as (evidence: unknown) => unknown)(evidence);
  } catch {
    // empty
  }
};

const connectClient = async (
  { glue, sdk }: AntCore,
  signal: AbortSignal
): Promise<Connected> => {
  const profile = await sdk.getNetworkDefaults({ signal });
  const network: PaymentNetwork = {
    chainId: profile.payment.chainId,
    paymentTokenAddress: profile.payment.paymentTokenAddress,
    paymentVaultAddress: profile.payment.paymentVaultAddress,
  };
  const core = coreNetworkOf(network);
  const endpoints = profile.seeds.map(
    (seed) => glue.parseWebRtcDirectMultiaddr(seed) as { multiaddr: string }
  );
  const client = new glue.BrowserNetworkClient(endpoints);
  const onAbort = (): void => client.close();

  signal.addEventListener("abort", onAbort, { once: true });

  try {
    const hello = (await client.connect(core)) as Hello;
    const seen = hello.endpoint?.multiaddr;
    const at =
      typeof seen === "string"
        ? (glue.parseWebRtcDirectMultiaddr(seen) as { multiaddr: string })
            .multiaddr
        : undefined;

    if (
      !endpoints.some(({ multiaddr }) => multiaddr === at) ||
      !Array.isArray(hello.capabilities) ||
      !hello.capabilities.includes("chunk_protocol") ||
      hello.payment?.chain_id !== core.chain_id ||
      evmAddress(hello.payment.payment_token_address) !==
        evmAddress(core.payment_token_address) ||
      evmAddress(hello.payment.payment_vault_address) !==
        evmAddress(core.payment_vault_address)
    ) {
      throw new Error(UNREACHABLE_TEXT);
    }

    return { client, core, network };
  } catch (error) {
    client.close();
    client.free();
    if (signal.aborted) throw cancelledError();

    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
};

const closed = new WeakSet<GlueClient>();
const closeClient = (connected: Connected | undefined): void => {
  if (connected && !closed.has(connected.client)) {
    closed.add(connected.client);
    connected.client.close();
  }
};
const disconnect = (connected: Connected | undefined): void => {
  if (!connected) return;

  closeClient(connected);
  connected.client.free();
};

const costOf = ({
  merkle,
  totalAmountAtto,
}: AntSdk.ManualPaymentRequest): UploadCost => ({
  atto: totalAmountAtto,
  text: `${merkle ? "up to " : ""}${formatAttos(totalAmountAtto)} ${ANT_SYMBOL}`,
});

const uploadedOf = (file: JournalBatchFile): undefined | UploadedFile => {
  if (file.visibility === "private") {
    return file.dataMap === undefined ? undefined : { dataMap: file.dataMap };
  }

  return file.address === undefined ? undefined : { address: file.address };
};

type PaymentRun = {
  core: CoreNetwork;
  journal: UploadJournal;
  network: PaymentNetwork;
  onSent: () => void;
  provider: AntSdk.PaymentProvider;
  report: Report;
  signal: AbortSignal;
};

const paymentCallbacks = ({
  core,
  journal,
  network,
  onSent,
  provider,
  report,
  signal,
}: PaymentRun): {
  payForMerkle: PaymentCallback;
  payForQuotes: PaymentCallback;
} => {
  const submitted = async (
    persist: unknown,
    submission: AntSdk.PaymentSubmission
  ): Promise<void> => {
    await persisted(persist, {
      totalAmount: submission.totalAmount,
      transactionHash: submission.transactionHash,
      walletAddress: submission.walletAddress,
    });
    onSent();
    journal.sent().catch(() => {
      // empty
    });
  };
  const payForQuotes: PaymentCallback = async (
    networkValue,
    quoteValue,
    persist
  ) => {
    if (signal.aborted) throw cancelledError();
    if (!sameCoreNetwork(networkValue, core)) {
      throw new Error("The network asked for a payment on another network");
    }

    const quotes = quoteValue as readonly Quote[];

    if (quotes.length === 0) return { totalAmount: "0" };

    const receipt = await provider.pay(network, quotes, {
      report,
      signal,
      submitted: (submission) => submitted(persist, submission),
    });

    checkReceipt(receipt, quotes);
    await persisted(persist, receipt);

    return receipt;
  };
  const payForMerkle: PaymentCallback = async (
    networkValue,
    requestValue,
    persist
  ) => {
    if (signal.aborted) throw cancelledError();
    if (!sameCoreNetwork(networkValue, core)) {
      throw new Error("The network asked for a payment on another network");
    }
    if (!provider.payMerkle) {
      throw new Error("The wallet's provider cannot make a Merkle payment");
    }

    const request = requestValue as MerkleRequest;
    const { glue } = await loadAntCore();
    const receipt = await provider.payMerkle(network, request, {
      decodeReceipt: (logs) =>
        glue.decodeMerklePaymentReceipt(
          request,
          network.paymentVaultAddress,
          logs
        ) as { totalAmount: string; winnerPoolHash: string },
      report,
      signal,
      submitted: (submission) => submitted(persist, submission),
    });

    checkReceipt(receipt, [], request);
    await persisted(persist, receipt);

    return receipt;
  };

  Object.assign(payForQuotes, {
    recover: (
      networkValue: unknown,
      quoteValue: unknown,
      _persist: unknown,
      attempt: unknown
    ): Promise<Receipt> => {
      if (!sameCoreNetwork(networkValue, core) || !provider.recover) {
        return Promise.reject(new Error("The payment's outcome is not known"));
      }

      return provider.recover(
        network,
        quoteValue as readonly Quote[],
        attempt,
        { report, signal }
      );
    },
  });
  Object.assign(payForMerkle, {
    recover: (
      networkValue: unknown,
      requestValue: unknown,
      _persist: unknown,
      attempt: unknown
    ): Promise<Receipt> => {
      if (!sameCoreNetwork(networkValue, core) || !provider.recoverMerkle) {
        return Promise.reject(
          new Error("The Merkle payment's outcome is not known")
        );
      }

      return provider.recoverMerkle(
        network,
        requestValue as MerkleRequest,
        attempt,
        { report, signal }
      );
    },
  });

  return { payForMerkle, payForQuotes };
};

const storeBatch = async (
  client: GlueClient,
  records: readonly StagedRecord[],
  run: PaymentRun,
  checkpoint: string | undefined,
  onCheckpoint: (value: string) => Promise<void>
): Promise<{ transactionHash?: string }> => {
  const { payForMerkle, payForQuotes } = paymentCallbacks(run);
  const load = (index: number): Promise<Uint8Array> => {
    const record = records[index];

    if (!record) {
      return Promise.reject(new Error(`No record ${index + 1} in the batch`));
    }

    return loadStagedRecord(
      record.sessionId,
      record.index,
      record.size,
      run.signal
    );
  };

  return (await client.uploadRecords(
    {
      records: records.map(({ address, size }) => ({ address, size })),
      total_records: records.length,
    },
    run.core,
    load,
    payForQuotes,
    run.report,
    checkpoint,
    onCheckpoint,
    "auto",
    payForMerkle
  )) as { transactionHash?: string };
};

const phaseOf = (
  message: string,
  details: AntSdk.ProgressDetails | undefined
): PhaseTold | undefined => {
  const stored = STORED_PATTERN.exec(message);

  if (stored) return { state: "storing", total: Number(stored[1]) };
  if (QUOTED_PATTERN.test(message)) return { state: "quoting" };
  if (details?.phase === "payment") return { state: "paying", text: message };

  return undefined;
};

type Items = ReadonlyMap<string, string>;

const newBatchId = (): string =>
  `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

type ItemsReport = Report & { restart: () => void };

const itemsReport = (
  items: Items,
  onPhase: (phase: BatchUploadPhase) => void
): ItemsReport => {
  let stored = 0;
  const report: Report = (message, details) => {
    const told = phaseOf(message, details);

    if (!told) return;

    if (told.state === "storing") stored = Math.min(stored + 1, told.total);

    const phase: BatchUploadPhase =
      told.state === "storing"
        ? { done: stored, state: "storing", total: told.total }
        : told;

    onPhase(phase);
    for (const id of items.values()) {
      if (phase.state === "storing") {
        updateUpload(id, {
          progress: { done: phase.done, total: phase.total },
          state: "uploading",
          statusText: `${UPLOADING_TEXT} (${phase.done} of ${phase.total} records)`,
        });
      } else if (phase.state === "paying") {
        updateUpload(id, { state: "paying", statusText: message });
      } else {
        updateUpload(id, { state: "quoting", statusText: QUOTING_TEXT });
      }
    }
  };

  return Object.assign(report, {
    restart: () => {
      stored = 0;
    },
  });
};

const forEachItem = (
  items: Items,
  keys: readonly string[] | undefined,
  act: (id: string, key: string) => void
): void => {
  for (const [key, id] of items) {
    if (!keys || keys.includes(key)) act(id, key);
  }
};

const keepAppOutcome = (
  identity: string,
  { name, requestId, size }: JournalBatchFile,
  address: string
): void => {
  if (requestId === undefined) return;

  import("utils/apps/packStore")
    .then(({ recordUploadOutcome }) =>
      recordUploadOutcome(identity, {
        address,
        at: Date.now(),
        name,
        requestId,
        size,
      })
    )
    .catch((error: unknown) => {
      console.error("An upload's outcome was not kept for its app", error);
    });
};

const settleFile = async (
  file: JournalBatchFile,
  id: string | undefined,
  onFile: BatchUploadCallbacks["onFile"],
  app?: string
): Promise<boolean> => {
  deleteStagedSession(file.sessionId).catch(() => {
    // empty
  });

  const uploaded = uploadedOf(file);

  if (uploaded && app !== undefined && !isPrivateUpload(uploaded)) {
    keepAppOutcome(app, file, uploaded.address);
  }
  if (uploaded) {
    onFile(file.key, {
      contentType: file.contentType,
      ...(file.path !== undefined && { path: file.path }),
      size: file.size,
      status: "uploaded",
      uploaded,
    });
    if (id) await finishUpload(id, { status: "uploaded", ...uploaded });

    return true;
  }

  onFile(file.key, { status: "failed", text: NO_ADDRESS_TEXT });
  if (id) await finishUpload(id, { status: "failed", text: NO_ADDRESS_TEXT });

  return false;
};

type Asked = { declined: boolean; failure?: unknown; walletError?: unknown };

const confirmingProvider = (
  sdkCore: AntCore,
  wallet: AntSdk.PaymentProvider,
  {
    asked,
    confirm,
    costText,
    items,
    journal,
    onAgreed,
    onPhase,
    signal,
  }: {
    asked: Asked;
    confirm: () => (cost: UploadCost) => Promise<boolean>;
    costText: (cost: UploadCost) => string;
    items: Items;
    journal: UploadJournal;
    onAgreed: () => void;
    onPhase: (phase: BatchUploadPhase) => void;
    signal: AbortSignal;
  }
): AntSdk.PaymentProvider =>
  sdkCore.sdk.createManualPaymentProvider({
    onRequest: (request) => {
      const cost = costOf(request);

      onPhase({ state: "asking" });
      forEachItem(items, undefined, (id) =>
        updateUpload(id, {
          cost,
          state: "awaitingConfirmation",
          statusText: costText(cost),
        })
      );
      confirm()(cost)
        .then(async (yes) => {
          if (!yes || signal.aborted) {
            if (!yes) Object.assign(asked, { declined: true });
            request.cancel(DECLINED_REASON);

            return;
          }

          onAgreed();
          onPhase({ state: "paying", text: OPENING_WALLET_TEXT });
          forEachItem(items, undefined, (id) =>
            updateUpload(id, {
              cancellable: false,
              state: "paying",
              statusText: OPENING_WALLET_TEXT,
            })
          );
          await journal.agreed(cost);
          request.pay().catch((error: unknown) => {
            Object.assign(asked, { walletError: error });
          });
        })
        .catch((error: unknown) => {
          Object.assign(asked, { failure: error });
          request.cancel(error);
        });
    },
    payment: wallet,
  });

let restored = false;
const left = new Map<string, { entry: JournalEntry; items: Items }>();
const leftByItem = new Map<string, string>();

const rememberLeft = (entry: JournalEntry, items: Items): void => {
  left.set(entry.id, { entry, items });
  for (const id of items.values()) leftByItem.set(id, entry.id);
};

const forgetLeft = (journalId: string): void => {
  const batch = left.get(journalId);

  if (!batch) return;

  left.delete(journalId);
  for (const id of batch.items.values()) leftByItem.delete(id);
};

const batchRecovery = {
  discard: () => Promise.resolve(),
} as unknown as AntSdk.UploadRecovery;

const discardLeft = (itemId: string): void => {
  const journalId = leftByItem.get(itemId);
  const batch = journalId === undefined ? undefined : left.get(journalId);

  if (!batch || journalId === undefined) return;

  forgetLeft(journalId);
  batch.entry.batch?.files.forEach((file) => {
    deleteStagedSession(file.sessionId).catch(() => {
      // empty
    });
  });
  batch.items.forEach((id) => {
    if (id !== itemId) discardUpload(id);
  });
  forgetLeftUpload(journalId);
};

export const isLeftBatchItem = (id: string): boolean => leftByItem.has(id);

export const resumeLeftBatch = async (
  itemId: string,
  { confirm, onFile, onPhase }: BatchUploadCallbacks
): Promise<BatchUploadEnd | undefined> => {
  const journalId = leftByItem.get(itemId);
  const batch = journalId === undefined ? undefined : left.get(journalId);
  const journalBatch = batch?.entry.batch;

  if (!batch || !journalBatch) return undefined;

  const { entry, items } = batch;
  const files = journalBatch.files.filter((file) => !file.stored);
  const restarted = [...items.values()]
    .map((id) => restartLeftUpload(id) ?? restartUpload(id))
    .filter(
      (signal): signal is { signal: AbortSignal } => signal !== undefined
    );

  if (restarted.length === 0) return undefined;

  const end: BatchUploadEnd = {
    failed: 0,
    notUploaded: 0,
    retained: 0,
    transactionHashes: [],
    uploaded: 0,
  };
  const controller = new AbortController();
  let agreed = false;
  let connected: Connected | undefined;
  const stop = (): void => {
    if (agreed) return;

    controller.abort(cancelledError());
    closeClient(connected);
  };

  restarted.forEach(({ signal }) =>
    signal.addEventListener("abort", stop, { once: true })
  );

  const journal = journalUpload({ ...entry });
  const asked: Asked = { declined: false };
  const report = itemsReport(items, onPhase);

  try {
    const sdkCore = await loadAntCore();

    onPhase({ state: "connecting" });
    forEachItem(items, undefined, (id) =>
      updateUpload(id, { statusText: CONNECTING_TEXT })
    );
    connected = await connectClient(sdkCore, controller.signal);

    const { client, core, network } = connected;
    const wallet = await createWalletPayment({
      paidSince: () => journal.current().agreedAt,
    });
    const provider = confirmingProvider(sdkCore, wallet, {
      asked,
      confirm: () => (cost) => confirm(cost, files.length),
      costText: BATCH_RESUME_COST_TEXT,
      items,
      journal,
      onAgreed: () => {
        agreed = true;
      },
      onPhase,
      signal: controller.signal,
    });
    report.restart();

    const result = await storeBatch(
      client,
      journalBatch.records,
      {
        core,
        journal,
        network,
        onSent: () =>
          forEachItem(items, undefined, (id) =>
            updateUpload(id, { statusText: CONFIRMING_TEXT })
          ),
        provider,
        report,
        signal: controller.signal,
      },
      entry.checkpoint,
      (value) => journal.checkpoint(value)
    );

    if (result.transactionHash) {
      end.transactionHashes.push(result.transactionHash);
    }

    forgetLeft(entry.id);
    for (const file of files) {
      // eslint-disable-next-line no-await-in-loop
      const settled = await settleFile(
        file,
        items.get(file.key),
        onFile,
        entry.app?.identity
      );

      if (settled) end.uploaded += 1;
      else end.failed += 1;
    }
    await journal.forget();

    return end;
  } catch (error) {
    const cancelled = controller.signal.aborted;
    const gone =
      error instanceof Error && MISSING_RECORD_PATTERN.test(error.message);
    const failure = asked.walletError ?? error;
    const text = gone
      ? RECORDS_GONE_TEXT
      : asked.failure instanceof Error &&
          asked.failure.message === NEW_PAYMENT_TEXT
        ? NEW_PAYMENT_TEXT
        : asked.declined
          ? DECLINED_MORE_TEXT
          : cancelled
            ? STOPPED_TEXT
            : isWalletRejection(failure)
              ? REFUSED_TEXT
              : uploadFailureText(failure);

    journal.release();
    end.retained += files.length;
    forEachItem(items, undefined, (id) =>
      leaveUploadAgain(
        id,
        gone ? RECORDS_GONE_TEXT : `${text} ${WAITING_RESUME_TEXT}`
      )
    );

    return { ...end, text };
  } finally {
    restarted.forEach(({ signal }) =>
      signal.removeEventListener("abort", stop)
    );
    disconnect(connected);
  }
};

export const uploadBatch = async (
  files: readonly BatchUploadFile[],
  source: string,
  { confirm, onFile, onPhase }: BatchUploadCallbacks,
  signal: AbortSignal,
  options?: BatchUploadOptions
): Promise<BatchUploadEnd> => {
  const { answerOnRows = true, app } = options ?? {};
  const end: BatchUploadEnd = {
    failed: 0,
    notUploaded: 0,
    retained: 0,
    transactionHashes: [],
    uploaded: 0,
  };
  const keys = files.map(({ key }) => key);
  const notUploaded = (which: readonly string[], text: string): void => {
    end.notUploaded += which.length;
    which.forEach((key) => onFile(key, { status: "notUploaded", text }));
  };

  if (files.length === 0) return end;

  if (!autonomiAllowed()) {
    notUploaded(keys, AUTONOMI_OFF_TEXT);

    return { ...end, text: AUTONOMI_OFF_TEXT };
  }

  if (!getCurrentUser()) {
    onPhase({ state: "connecting" });

    try {
      await connectWallet("payment");
    } catch (error) {
      const text = connectFailureText(error);

      notUploaded(keys, text);

      return { ...end, text };
    }
  }

  if (signal.aborted) {
    notUploaded(keys, CANCELLED_TEXT);

    return { ...end, text: CANCELLED_TEXT };
  }

  const controller = new AbortController();
  let agreed = false;
  let connected: Connected | undefined;
  const stop = (): void => {
    if (agreed) return;

    controller.abort(cancelledError());
    closeClient(connected);
  };
  const journalId = newBatchId();
  const started = files.map((file, index) => {
    const item = startTrackedUpload(
      {
        batch: { count: files.length, id: journalId, index },
        name: file.name,
        ...(file.path !== undefined && { path: file.path }),
        size: file.input.size,
        source,
      },
      {
        onDiscard: (id) => discardLeft(id),
        resume: (id) => {
          resumeLeftBatch(id, {
            confirm: () => Promise.reject(new Error(NEW_PAYMENT_TEXT)),
            onFile: () => {
              // empty
            },
            onPhase: () => {
              // empty
            },
          }).catch(() => {
            // empty
          });
        },
      }
    );

    item.signal.addEventListener("abort", stop, { once: true });

    return [file.key, item.id] as const;
  });
  const items: Items = new Map(started);

  signal.addEventListener("abort", stop, { once: true });

  const batchFiles: JournalBatchFile[] = files.map((file) => ({
    contentType: file.contentType,
    key: file.key,
    name: file.name,
    ...(file.path !== undefined && { path: file.path }),
    records: 0,
    ...(file.requestId !== undefined && { requestId: file.requestId }),
    sessionId: newStagingSessionId(),
    size: file.input.size,
    stored: false,
    visibility: file.visibility,
  }));
  const inputs = new Map(files.map((file) => [file.key, file.input]));
  const size = files.reduce((sum, file) => sum + file.input.size, 0);
  let pending: StagedRecord[] = [];
  const batchOf = (): JournalBatch => ({
    files: batchFiles.map((file) => ({ ...file })),
    records: pending.map((record) => ({ ...record })),
  });
  const journal = journalUpload({
    ...(app && { app: { identity: app.identity } }),
    batch: batchOf(),
    contentType: "application/octet-stream",
    id: journalId,
    name: `${files.length} files`,
    size,
    source,
    startedAt: Date.now(),
  });
  const report = itemsReport(items, onPhase);
  const sessions = new Set<string>();
  const deleteSessions = async (): Promise<void> => {
    await Promise.all(
      [...sessions].map((sessionId) =>
        deleteStagedSession(sessionId).catch(() => {
          // empty
        })
      )
    );
    sessions.clear();
  };
  let paid = false;
  const asked: Asked = { declined: false };

  try {
    const sdkCore = await loadAntCore();

    if (!sdkCore.sdk.getBrowserCapabilities().operations.uploadBlob.available) {
      throw new Error(NO_STAGING_TEXT);
    }

    onPhase({ state: "connecting" });
    forEachItem(items, undefined, (id) =>
      updateUpload(id, { state: "preparing", statusText: CONNECTING_TEXT })
    );
    connected = await connectClient(sdkCore, controller.signal);

    const { client, core, network } = connected;
    const wallet = await createWalletPayment({
      paidSince: () => journal.current().agreedAt,
    });
    const provider = confirmingProvider(sdkCore, wallet, {
      asked,
      confirm: () => (cost) => {
        const count = batchFiles.filter((file) => !file.stored).length;

        return answerOnRows
          ? askUploadPrice([...items.values()], (answered) =>
              confirm(cost, count, answered)
            )
          : confirm(cost, count);
      },
      costText: (cost) =>
        BATCH_COST_TEXT(cost, batchFiles.filter((file) => !file.stored).length),
      items,
      journal,
      onAgreed: () => {
        agreed = true;
      },
      onPhase,
      signal: controller.signal,
    });
    const run: PaymentRun = {
      core,
      journal,
      network,
      onSent: () => {
        paid = true;
        forEachItem(items, undefined, (id) =>
          updateUpload(id, { state: "paying", statusText: CONFIRMING_TEXT })
        );
      },
      provider,
      report,
      signal: controller.signal,
    };
    let inBatch = new Set<string>();
    let completing: JournalBatchFile[] = [];
    const storePending = async (): Promise<void> => {
      if (pending.length === 0) return;

      const records = pending;
      const done = completing;

      journal.replaceBatch(batchOf());
      forEachItem(items, undefined, (id) =>
        updateUpload(id, { state: "quoting", statusText: QUOTING_TEXT })
      );
      onPhase({ state: "quoting" });

      report.restart();

      const result = await storeBatch(
        client,
        records,
        run,
        undefined,
        (value) => journal.checkpoint(value)
      );

      pending = [];
      inBatch = new Set();
      completing = [];
      if (result.transactionHash) {
        end.transactionHashes.push(result.transactionHash);
      }

      for (const file of done) {
        file.stored = true;
        sessions.delete(file.sessionId);
        // eslint-disable-next-line no-await-in-loop
        const settled = await settleFile(
          file,
          items.get(file.key),
          onFile,
          app?.identity
        );

        if (settled) end.uploaded += 1;
        else end.failed += 1;
      }
    };

    await requestPersistentStaging();

    for (const [index, file] of batchFiles.entries()) {
      if (controller.signal.aborted) throw cancelledError();

      const input = inputs.get(file.key);

      if (!input) throw new Error(`No bytes for ${file.name}`);

      onPhase({
        count: batchFiles.length,
        current: index + 1,
        name: file.name,
        state: "staging",
      });
      forEachItem(items, undefined, (id) =>
        updateUpload(id, {
          state: "preparing",
          statusText: STAGING_TEXT(file.name, index + 1, batchFiles.length),
        })
      );

      const session = openStagingSession({
        blob: input,
        contentType: file.contentType,
        name: file.name,
        report: () => {
          // empty
        },
        sessionId: file.sessionId,
        skip: 0,
        withholdDataMap: file.visibility === "private",
      });

      sessions.add(file.sessionId);

      try {
        let complete = false;

        while (!complete) {
          // eslint-disable-next-line no-await-in-loop
          const budget = await stagingBudget();
          // eslint-disable-next-line no-await-in-loop
          const window: StagedWindow = await session.next(
            { bytes: budget },
            controller.signal
          );

          for (const [offset, record] of window.records.entries()) {
            const at = window.firstIndex + offset;

            file.records = at + 1;

            if (!inBatch.has(record.address)) {
              inBatch.add(record.address);
              pending.push({
                address: record.address,
                index: at,
                sessionId: file.sessionId,
                size: record.size,
              });
            }
          }

          if (window.file) {
            complete = true;

            if (file.visibility === "private") {
              if (!window.dataMap) {
                throw new Error(
                  "The private file's preparation gave no DataMap"
                );
              }

              file.dataMap = Buffer.from(window.dataMap).toString("base64");
            } else {
              file.address = window.file.address;
            }

            completing.push(file);
          } else {
            // eslint-disable-next-line no-await-in-loop
            await storePending();
          }
        }
      } finally {
        session.close();
      }
    }

    await storePending();
    await journal.forget();
    await deleteSessions();

    return end;
  } catch (error) {
    const cancelled = controller.signal.aborted || asked.declined;
    const failure = asked.walletError ?? error;
    const text = cancelled
      ? CANCELLED_TEXT
      : isWalletRejection(failure)
        ? REFUSED_TEXT
        : uploadFailureText(failure);
    const unfinished = batchFiles.filter((file) => !file.stored);
    const unfinishedKeys = unfinished.map(({ key }) => key);

    if (paid) {
      end.retained += unfinished.length;
      await journal.replaceBatch(batchOf());
      journal.release();
      unfinished.forEach((file) => {
        onFile(file.key, { status: "retained", text: WAITING_RESUME_TEXT });
      });
      rememberLeft(
        { ...journal.current(), batch: batchOf() },
        new Map(unfinished.map((file) => [file.key, items.get(file.key) ?? ""]))
      );
      forEachItem(items, unfinishedKeys, (id) =>
        finishUpload(id, {
          retained: batchRecovery,
          status: "failed",
          text: `${text} ${WAITING_RESUME_TEXT}`,
        })
      );
    } else {
      notUploaded(unfinishedKeys, text);
      await journal.forget();
      await deleteSessions();
      forEachItem(items, unfinishedKeys, (id) =>
        finishUpload(
          id,
          cancelled ? { status: "cancelled" } : { status: "failed", text }
        )
      );
    }

    return { ...end, text };
  } finally {
    signal.removeEventListener("abort", stop);
    disconnect(connected);
  }
};

export const restoreLeftBatches = (): Promise<void> =>
  (async () => {
    if (restored) return;

    restored = true;

    const entries = (await leftBatches()).filter(
      (entry) => entry.batch !== undefined
    );

    for (const entry of entries) {
      const { batch } = entry;
      const unfinished = (batch?.files ?? []).filter((file) => !file.stored);
      const items = new Map(
        unfinished.map((file, index) => [file.key, `${entry.id}:${index}`])
      );

      rememberLeft(entry, items);
      for (const [index, file] of unfinished.entries()) {
        restoreLeftUpload(
          {
            batch: { count: unfinished.length, id: entry.id, index },
            ...(entry.cost && { cost: entry.cost }),
            id: items.get(file.key) ?? "",
            name: file.name,
            ...(file.path !== undefined && { path: file.path }),
            size: file.size,
            source: entry.source,
            startedAt: entry.startedAt,
            statusText: WAITING_RESUME_TEXT,
          },
          { onDiscard: (id) => discardLeft(id) }
        );
      }
    }
  })().catch(() => {
    // empty
  });
