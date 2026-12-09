import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  type AntCoreGlue,
  isAntCoreError,
  loadAntCore,
} from "utils/apps/antCore";
import {
  type AutonomiClientLease,
  isAutonomiDownloadError,
  leaseAutonomiClient,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import {
  ANT_SYMBOL,
  CONFIRMING_TEXT,
  CONNECTING_TEXT,
  formatAttos,
  isWalletPromptText,
  NO_FEE_TEXT,
  OPENING_WALLET_TEXT,
  REFUSED_TEXT,
  switchChainText,
  UNREACHABLE_TEXT,
  type UploadCost,
  type UploadStep,
  uploadTracked,
} from "utils/apps/autonomiUpload";
import {
  gatewayPointer,
  gatewayResolve,
  helperAvailable,
  helperFailed,
} from "utils/apps/helperGateway";
import { type ListKeys } from "utils/apps/listKey";
import { cancelUpload } from "utils/apps/uploads";
import {
  AUTONOMI_OFF_TEXT,
  autonomiAllowed,
  connectionsOffError,
} from "utils/connections";
import { getCurrentUser } from "utils/wallet";
import {
  createWalletPayment,
  errorChain,
  errorCodes,
  isWalletRejection,
  isWalletStepError,
} from "utils/walletPayment";


type Glue = AntCoreGlue;
type BrowserNetworkClient = InstanceType<Glue["BrowserNetworkClient"]>;
type PaymentNetwork = AntSdk.PaymentNetwork;
type VerifiedStorageQuote = AntSdk.VerifiedStorageQuote;

type CoreNetwork = {
  chain_id: number;
  payment_token_address: string;
  payment_vault_address: string;
};

type ServedPointer = {
  address: string;
  counter: string;
  kind: string;
  target: string;
};

export type BackupQuestion =
  | { agreed: UploadCost; kind: "more"; total: UploadCost }
  | {
      kind: "backup";
      list: UploadCost;
      pointer: UploadCost;
      total: UploadCost;
    }
  | { kind: "pointer"; pointer: UploadCost; total: UploadCost };

export type PublishFile = {
  contentType?: string;
  fileName?: string;
  source?: string;
};

export type BackupStep = "connect" | "pay" | "pointer" | "price" | "upload";
export const BACKUP_STEPS: readonly BackupStep[] = [
  "connect",
  "price",
  "pay",
  "upload",
  "pointer",
];

export type PublishCallbacks = {
  askedIn?: string;
  confirm: (question: BackupQuestion) => Promise<boolean>;
  onStatus: (text: string, step?: BackupStep) => void;
  signal: AbortSignal;
};

export type PublishOutcome =
  | { counter: string; listAddress: string; status: "published" }
  | { paid: boolean; status: "cancelled"; text: string }
  | { paid: boolean; status: "failed"; text: string };

export type PaidList = {
  files: number;
  listAddress: string;
  paidAt: number;
  pointer: string;
  recordsHash: string;
  wallet: string;
};

type KeptStateBase = {
  counter: string;
  files: number;
  paidAt: number;
  pointer: string;
  target: string;
  wallet: string;
};

export type PaymentStage = "asked" | "paid" | "sent";

export type KeptWrite = KeptStateBase & {
  checkpoint: string;
  stage: PaymentStage;
};

export type KeptPaidState = KeptStateBase & {
  proof: string;
  record: string;
};

export type KeptPointerState = KeptPaidState | KeptWrite;

export const LIST_BACKUP_SOURCE = "OS snapshot";
export const LIST_FILE_NAME = "Autonomi OS snapshot";
export const LIST_POINTER_PAID_KEY = "autonomi-os-list-pointer-paid";
export const LIST_PAID_LIST_KEY = "autonomi-os-list-paid-list";

export const BACKUP_NOTE =
  "Each is a separate payment your wallet will confirm. The snapshot is encrypted: only your wallet can read it.";

export const STORING_KEPT_TEXT =
  "Storing the snapshot update paid for earlier…";
export const READING_POINTER_TEXT = "Reading the list's pointer…";
export const PRICING_TEXT = "Getting the price of saving the OS snapshot…";
export const PRICE_TIME_LIMIT_MS = 2 * 60_000;
export const PRICE_TIME_LIMIT_TEXT =
  "The network gave no answer for two minutes while the price was asked, so the OS snapshot was not saved. Nothing was paid. Try again.";
export const WRITING_POINTER_TEXT =
  "Pointing the list's pointer at the new list…";
export const CANCELLED_TEXT =
  "Saving the OS snapshot was cancelled. Nothing was paid.";
export const LIST_ONLY_TEXT =
  "The snapshot was uploaded, but its pointer was not changed, so it was not saved. The next save of the same files points at it without paying for it again.";
export const PAID_NOT_STORED_TEXT =
  "The pointer's change was paid for but not stored yet. The OS stores it without paying again at the next save, or when it starts, within a day: the network takes a payment for a day.";
export const SENT_NOT_CONFIRMED_TEXT =
  "The pointer's payment was sent but not confirmed, so its change was not stored. The next save, within a day, asks the wallet whether it went through, and stores the change without paying again if it did.";
export const PAID_NOT_KEPT_TEXT =
  "The pointer's change was paid for but could not be stored, so the OS snapshot was not saved. Its payment is not refunded.";
export const PAID_IN_PAGE_TEXT =
  "The pointer's change was paid for but not stored, and this browser would not keep it for later: it is kept in this page alone. Do not reload or close the page until saving the OS snapshot again has stored it, which pays nothing more.";
export const STORING_AGAIN_TEXT = "Storing the pointer's change again…";
export const KEPT_NOT_STORED_TEXT =
  "A pointer change paid for earlier could not be stored yet, so nothing more was paid. Try again later.";
export const LIST_PAID_WAITING_TEXT =
  "The snapshot's upload was paid for but did not finish, so its pointer was not changed. Try saving it again later.";
export const ACCOUNT_CHANGED_TEXT =
  "The wallet's account changed while the OS snapshot was being saved, so it was stopped.";
export const POINTER_UNKNOWN_TEXT =
  "The list's pointer points at something this OS does not read.";
export const NO_PRICE_TEXT =
  "The network gave no price for the list's pointer, so nothing was paid.";
const LIST_NOT_PUBLIC_TEXT =
  "The OS snapshot did not come back as a public file, so its pointer was not written.";

export type SaveTexts = {
  accountChanged: string;
  cancelled: string;
  failed: string;
  keptNotStored: string;
  listOnly: string;
  listPaidWaiting: string;
  noPrice: string;
  notPublic: string;
  paidInPage: string;
  paidNotKept: string;
  paidNotStored: string;
  pointerFailed: string;
  pointerUnknown: string;
  priceTimeLimit: string;
  pricing: string;
  readingPointer: string;
  sentNotConfirmed: string;
  storingAgain: string;
  storingKept: string;
  writingPointer: string;
};

export const SNAPSHOT_TEXTS: SaveTexts = {
  accountChanged: ACCOUNT_CHANGED_TEXT,
  cancelled: CANCELLED_TEXT,
  failed: "The OS snapshot could not be saved",
  keptNotStored: KEPT_NOT_STORED_TEXT,
  listOnly: LIST_ONLY_TEXT,
  listPaidWaiting: LIST_PAID_WAITING_TEXT,
  noPrice: NO_PRICE_TEXT,
  notPublic: LIST_NOT_PUBLIC_TEXT,
  paidInPage: PAID_IN_PAGE_TEXT,
  paidNotKept: PAID_NOT_KEPT_TEXT,
  paidNotStored: PAID_NOT_STORED_TEXT,
  pointerFailed: "The list's pointer could not be changed",
  pointerUnknown: POINTER_UNKNOWN_TEXT,
  priceTimeLimit: PRICE_TIME_LIMIT_TEXT,
  pricing: PRICING_TEXT,
  readingPointer: READING_POINTER_TEXT,
  sentNotConfirmed: SENT_NOT_CONFIRMED_TEXT,
  storingAgain: STORING_AGAIN_TEXT,
  storingKept: STORING_KEPT_TEXT,
  writingPointer: WRITING_POINTER_TEXT,
};

export const fileSaveTexts = (name: string): SaveTexts => ({
  accountChanged: `The wallet's account changed while ${name} was being saved, so it was stopped.`,
  cancelled: `Saving ${name} was cancelled. Nothing was paid.`,
  failed: `${name} could not be saved`,
  keptNotStored: `A change of the lasting address of ${name} paid for earlier could not be stored yet, so nothing more was paid. Try again later.`,
  listOnly: `${name} was uploaded, but its lasting address was not written, so the address does not lead to this version.`,
  listPaidWaiting: `The upload of ${name} was paid for but did not finish, so its lasting address was not written. Try saving it again later.`,
  noPrice: `The network gave no price for the lasting address of ${name}, so nothing was paid.`,
  notPublic: `${name} did not come back as a public file, so its lasting address was not written.`,
  paidInPage: `The change of the lasting address of ${name} was paid for but not stored, and this browser would not keep it for later: it is kept in this page alone. Do not reload or close the page until saving ${name} again has stored it, which pays nothing more.`,
  paidNotKept: `The change of the lasting address of ${name} was paid for but could not be stored, so ${name} was not saved. Its payment is not refunded.`,
  paidNotStored: `The change of the lasting address of ${name} was paid for but not stored yet. The OS stores it without paying again at the next save of ${name}, or when it starts, within a day: the network takes a payment for a day.`,
  pointerFailed: `The lasting address of ${name} could not be changed`,
  pointerUnknown: `The lasting address of ${name} leads to something this OS does not read.`,
  priceTimeLimit: `The network gave no answer for two minutes while the price was asked, so ${name} was not saved. Nothing was paid. Try again.`,
  pricing: `Getting the price of saving ${name}…`,
  readingPointer: `Reading the lasting address of ${name}…`,
  sentNotConfirmed: `The payment for the lasting address of ${name} was sent but not confirmed, so its change was not stored. The next save of ${name}, within a day, asks the wallet whether it went through, and stores the change without paying again if it did.`,
  storingAgain: `Storing the change of the lasting address of ${name} again…`,
  storingKept: `Storing the change of the lasting address of ${name} paid for earlier…`,
  writingPointer: `Pointing the lasting address of ${name} at the new version…`,
});

const OCTET_STREAM = "application/octet-stream";
const CHUNK = "chunk";
const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const EVM_ADDRESS_PATTERN = /^[\da-f]{40}$/;
const ATTOS_PATTERN = /^\d{1,40}$/;
const BASE64_PATTERN = /^[\d+/a-z]*={0,2}$/i;
const MAX_REASON_LENGTH = 200;
const UNREACHABLE_PATTERN =
  /webrtc|timed out|no peers|closed|session|connect|bootstrap/i;
const OVERTAKEN_PATTERN =
  /pointer moved while this update was in flight|already exists at counter/i;
const STALE_PATTERN = /older than storers accept|paid proof expired/i;
const PAYMENT_LIFETIME_MS = 24 * 60 * 60_000;
const MAX_CHECKPOINT_LENGTH = 16 * 1024 * 1024;
const PAYMENT_STAGES: ReadonlySet<unknown> = new Set<PaymentStage>([
  "asked",
  "paid",
  "sent",
]);
const POINTER_ERROR_NAME = "ListPointerError";

const pointerError = (text: string, cause?: unknown): Error =>
  Object.assign(new Error(text, cause === undefined ? undefined : { cause }), {
    name: POINTER_ERROR_NAME,
  });

const isPointerError = (error: unknown): error is Error =>
  error instanceof Error && error.name === POINTER_ERROR_NAME;

const cancelledError = (text = CANCELLED_TEXT): Error =>
  Object.assign(new Error(text), { name: "AbortError" });

const PRICE_TIME_LIMIT_NAME = "PriceTimeLimitError";

const priceTimeLimitError = (text = PRICE_TIME_LIMIT_TEXT): Error =>
  Object.assign(new Error(text), {
    name: PRICE_TIME_LIMIT_NAME,
  });

const priceTimeLimitHit = (signal: AbortSignal): boolean =>
  signal.aborted &&
  (signal.reason as { name?: unknown } | undefined)?.name ===
    PRICE_TIME_LIMIT_NAME;

const costOf = (atto: bigint): UploadCost => ({
  atto: atto.toString(),
  text: `${formatAttos(atto)} ${ANT_SYMBOL}`,
});

export const backupQuestionText = (question: BackupQuestion): string => {
  switch (question.kind) {
    case "backup":
      return `Saving the OS snapshot costs about ${question.total.text}: ${question.list.text} for the snapshot and ${question.pointer.text} for its pointer. Pay and save?`;
    case "pointer":
      return `The snapshot was uploaded and paid for by an earlier save. Pointing its pointer at it costs about ${question.total.text}. Pay and save?`;
    default:
      return `The price has gone up: saving the OS snapshot now costs about ${question.total.text} in all, where ${question.agreed.text} was agreed. Pay and go on?`;
  }
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const SDK_CONTEXT = /^Pointer operation failed:\s*/i;

const reasonOf = (error: unknown): string => {
  const text =
    messageOf(error).replace(SDK_CONTEXT, "").replace(/\s+/g, " ").trim() ||
    "no reason was given";
  const short =
    text.length > MAX_REASON_LENGTH
      ? `${text.slice(0, MAX_REASON_LENGTH - 1)}…`
      : text;

  return /[!.?…]$/.test(short) ? short : `${short}.`;
};

const failureText = (error: unknown, what: string): string => {
  const own = errorChain(error).find(
    (link) => isPointerError(link) || isAntCoreError(link)
  );

  if (own) return messageOf(own);
  if (isAutonomiDownloadError(error)) {
    return error.reason === "off" ? AUTONOMI_OFF_TEXT : `${error.message}.`;
  }

  const step = errorChain(error).find(isWalletStepError);

  if (step) return step.message;
  if (isWalletRejection(error)) return REFUSED_TEXT;
  if (errorCodes(error).includes("INSUFFICIENT_FUNDS")) return NO_FEE_TEXT;
  if (UNREACHABLE_PATTERN.test(messageOf(error))) return UNREACHABLE_TEXT;

  return `${what}: ${reasonOf(error)}`;
};

const failureIn = (texts: SaveTexts, error: unknown, what: string): string => {
  const text = failureText(error, what);

  if (text === NO_PRICE_TEXT) return texts.noPrice;
  if (text === POINTER_UNKNOWN_TEXT) return texts.pointerUnknown;

  return text;
};


const keptInMemory = new Map<string, KeptPointerState>();

const stateKey = ({ counter, pointer }: KeptPointerState): string =>
  `${pointer}:${counter}`;

const isKeptWrite = (state: KeptPointerState): state is KeptWrite =>
  "checkpoint" in state;

const isKeptState = (value: unknown): value is KeptPointerState => {
  if (typeof value !== "object" || value === null) return false;

  const {
    checkpoint,
    counter,
    files,
    paidAt,
    pointer,
    proof,
    record,
    stage,
    target,
    wallet,
  } = value as Partial<Record<keyof KeptPaidState | keyof KeptWrite, unknown>>;
  const named =
    typeof counter === "string" &&
    /^\d{1,40}$/.test(counter) &&
    typeof files === "number" &&
    typeof paidAt === "number" &&
    typeof pointer === "string" &&
    ADDRESS_PATTERN.test(pointer) &&
    typeof target === "string" &&
    ADDRESS_PATTERN.test(target) &&
    typeof wallet === "string";

  if (!named) return false;
  if (checkpoint !== undefined) {
    return (
      typeof checkpoint === "string" &&
      checkpoint.length > 0 &&
      checkpoint.length <= MAX_CHECKPOINT_LENGTH &&
      PAYMENT_STAGES.has(stage)
    );
  }

  return (
    typeof proof === "string" &&
    BASE64_PATTERN.test(proof) &&
    typeof record === "string" &&
    BASE64_PATTERN.test(record) &&
    record.length > 0
  );
};

const readKept = (): Map<string, KeptPointerState> => {
  const kept = new Map(keptInMemory);

  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(LIST_POINTER_PAID_KEY) ?? "{}"
    );

    if (typeof value === "object" && value !== null) {
      Object.values(value).forEach((state) => {
        if (isKeptState(state)) kept.set(stateKey(state), state);
      });
    }
  } catch {
    // empty
  }

  return kept;
};

const writeKept = (kept: Map<string, KeptPointerState>): boolean => {
  try {
    if (kept.size === 0) {
      localStorage.removeItem(LIST_POINTER_PAID_KEY);
    } else {
      localStorage.setItem(
        LIST_POINTER_PAID_KEY,
        JSON.stringify(Object.fromEntries(kept))
      );
    }

    return true;
  } catch {
    return false;
  }
};

const keepState = (state: KeptPointerState): boolean => {
  keptInMemory.set(stateKey(state), state);

  return writeKept(readKept().set(stateKey(state), state));
};

const keptWriteOf = (state: KeptWrite): KeptWrite => {
  const key = stateKey(state);
  const kept = keptInMemory.get(key) ?? readKept().get(key);

  return kept && isKeptWrite(kept) ? kept : state;
};

let storeRetryWaits: readonly number[] = [2000, 4000, 8000];
let priceTimeLimitMs = PRICE_TIME_LIMIT_MS;

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const dropState = ({
  counter,
  pointer,
}: Pick<KeptPointerState, "counter" | "pointer">): void => {
  const key = `${pointer}:${counter}`;
  const kept = readKept();

  keptInMemory.delete(key);
  kept.delete(key);
  writeKept(kept);
};

export const keptPointerStates = (pointer?: string): KeptPointerState[] =>
  [...readKept().values()]
    .filter((state) => pointer === undefined || state.pointer === pointer)
    .sort((a, b) => (BigInt(a.counter) < BigInt(b.counter) ? -1 : 1));


const paidListsInMemory = new Map<string, PaidList>();

const isPaidList = (value: unknown): value is PaidList => {
  if (typeof value !== "object" || value === null) return false;

  const { files, listAddress, paidAt, pointer, recordsHash, wallet } =
    value as Partial<Record<keyof PaidList, unknown>>;

  return (
    typeof files === "number" &&
    typeof listAddress === "string" &&
    ADDRESS_PATTERN.test(listAddress) &&
    typeof paidAt === "number" &&
    typeof pointer === "string" &&
    ADDRESS_PATTERN.test(pointer) &&
    typeof recordsHash === "string" &&
    ADDRESS_PATTERN.test(recordsHash) &&
    typeof wallet === "string"
  );
};

const readPaidLists = (): Map<string, PaidList> => {
  const lists = new Map(paidListsInMemory);

  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(LIST_PAID_LIST_KEY) ?? "{}"
    );

    if (typeof value === "object" && value !== null) {
      Object.values(value).forEach((list) => {
        if (isPaidList(list)) lists.set(list.pointer, list);
      });
    }
  } catch {
    // empty
  }

  return lists;
};

const writePaidLists = (lists: Map<string, PaidList>): void => {
  try {
    if (lists.size === 0) {
      localStorage.removeItem(LIST_PAID_LIST_KEY);
    } else {
      localStorage.setItem(
        LIST_PAID_LIST_KEY,
        JSON.stringify(Object.fromEntries(lists))
      );
    }
  } catch {
    // empty
  }
};

export const paidListOf = (pointer: string): PaidList | undefined =>
  readPaidLists().get(pointer);

const keepPaidList = (list: PaidList): void => {
  paidListsInMemory.set(list.pointer, list);
  writePaidLists(readPaidLists().set(list.pointer, list));
};

const dropPaidList = (pointer: string): void => {
  const lists = readPaidLists();

  paidListsInMemory.delete(pointer);
  lists.delete(pointer);
  writePaidLists(lists);
};

const bytesOf = (base64: string): Uint8Array =>
  Uint8Array.from(Buffer.from(base64, "base64"));


type Session = {
  calls: Promise<unknown>[];
  client: BrowserNetworkClient;
  core: CoreNetwork;
  glue: Glue;
  hold: () => void;
  interruptible: () => boolean;
  lease: () => Promise<AutonomiClientLease>;
  leased: () => Promise<AutonomiClientLease> | undefined;
  network: PaymentNetwork;
  operations: AbortController;
  signal?: AbortSignal;
};

const evmAddress = (value: unknown): string => {
  const address =
    typeof value === "string"
      ? value.trim().replace(/^0x/i, "").replaceAll(":", "").toLowerCase()
      : "";

  if (!EVM_ADDRESS_PATTERN.test(address)) {
    throw pointerError(UNREACHABLE_TEXT);
  }

  return `0x${address}`;
};

const coreNetworkOf = (network: PaymentNetwork): CoreNetwork => ({
  chain_id: network.chainId,
  payment_token_address: network.paymentTokenAddress,
  payment_vault_address: network.paymentVaultAddress,
});

const isEvmAddress = (value: unknown, address: string): boolean => {
  try {
    return evmAddress(value) === address;
  } catch {
    return false;
  }
};

const paymentNetworkOf = (
  value: unknown,
  { network }: Session
): PaymentNetwork => {
  const asked = value as null | Partial<PaymentNetwork>;

  if (
    typeof asked !== "object" ||
    asked === null ||
    asked.chainId !== network.chainId ||
    !isEvmAddress(asked.paymentTokenAddress, network.paymentTokenAddress) ||
    !isEvmAddress(asked.paymentVaultAddress, network.paymentVaultAddress)
  ) {
    throw pointerError(
      "The network asked to be paid on another payment network, so nothing was paid."
    );
  }

  return network;
};

const quotesOf = (value: unknown): VerifiedStorageQuote[] => {
  if (!Array.isArray(value)) throw pointerError(NO_PRICE_TEXT);

  const quotes = value.map((quote: unknown) =>
    typeof quote === "object" && quote !== null ? { ...quote } : quote
  ) as VerifiedStorageQuote[];

  if (
    quotes.some(
      (quote) =>
        typeof quote !== "object" ||
        quote === null ||
        typeof quote.amount !== "string" ||
        !ATTOS_PATTERN.test(quote.amount)
    )
  ) {
    throw pointerError(NO_PRICE_TEXT);
  }

  return quotes;
};

const totalOf = (quotes: readonly VerifiedStorageQuote[]): bigint =>
  quotes.reduce((sum, { amount }) => sum + BigInt(amount), 0n);

const call = <T>(session: Session, started: Promise<T>): Promise<T> => {
  session.calls.push(
    started.catch(() => {
      // empty
    })
  );

  const { signal } = session;

  if (!signal) return started;

  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      if (session.interruptible()) reject(cancelledError());
    };

    if (signal.aborted) onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    started
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
};

const endSession = ({
  calls,
  client,
  leased,
}: Pick<Session, "calls" | "client" | "leased">): void => {
  try {
    client.close();
  } catch {
    // empty
  }

  Promise.allSettled(calls).then(() => {
    try {
      client.free();
    } catch {
      // empty
    }

    leased()?.then(
      (lease) => lease.release(),
      () => {
        // empty
      }
    );
  });
};

const leaseOf = (session: Session): Promise<AutonomiClientLease> =>
  call(session, session.lease());

type Hello = {
  capabilities?: unknown;
  endpoint?: { multiaddr?: unknown };
  payment?: Partial<CoreNetwork>;
};

const openSession = async (signal?: AbortSignal): Promise<Session> => {
  const { glue, sdk } = await loadAntCore();

  if (signal?.aborted) throw cancelledError();

  const profile = await sdk.getNetworkDefaults({ signal });
  const network: PaymentNetwork = {
    chainId: profile.payment.chainId,
    paymentTokenAddress: evmAddress(profile.payment.paymentTokenAddress),
    paymentVaultAddress: evmAddress(profile.payment.paymentVaultAddress),
  };
  const core = coreNetworkOf(network);
  const endpoints = profile.seeds.map(
    (seed) => glue.parseWebRtcDirectMultiaddr(seed) as { multiaddr: string }
  );
  const client = new glue.BrowserNetworkClient(endpoints);
  let interruptible = true;
  let leasing: Promise<AutonomiClientLease> | undefined;
  const session: Session = {
    calls: [],
    client,
    core,
    glue,
    hold: () => {
      interruptible = false;
    },
    interruptible: () => interruptible,
    lease: () => {
      leasing ??= leaseAutonomiClient(signal ? { signal } : {});

      return leasing;
    },
    leased: () => leasing,
    network,
    operations: new AbortController(),
    signal,
  };
  const onAbort = (): void => {
    if (interruptible) client.close();
  };

  signal?.addEventListener("abort", onAbort);

  try {
    const hello = (await call(session, client.connect(core))) as Hello;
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
        core.payment_token_address ||
      evmAddress(hello.payment.payment_vault_address) !==
        core.payment_vault_address
    ) {
      throw pointerError(UNREACHABLE_TEXT);
    }

    return session;
  } catch (error) {
    endSession(session);
    if (signal?.aborted) throw cancelledError();

    throw isPointerError(error) ? error : pointerError(UNREACHABLE_TEXT, error);
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
};

const withSession = async <T>(
  signal: AbortSignal | undefined,
  task: (session: Session) => Promise<T>
): Promise<T> => {
  if (!autonomiAllowed()) throw connectionsOffError("autonomi");

  const session = await openSession(signal);
  const onAbort = (): void => {
    if (session.interruptible()) {
      session.client.close();
      session.operations.abort(cancelledError());
    }
  };

  signal?.addEventListener("abort", onAbort);

  try {
    return await task(session);
  } finally {
    signal?.removeEventListener("abort", onAbort);
    endSession(session);
  }
};

const servedPointer = async (
  session: Session,
  address: string
): Promise<ServedPointer | undefined> => {
  const served = (await call(session, session.client.getPointer(address))) as
    null | ServedPointer | undefined;

  return served ?? undefined;
};

export type PointerState = {
  counter: string;
  target: string;
};

const NOT_THROUGH_HELPER = Symbol("not through the helper");

const pointerStateThroughHelper = async (
  address: string,
  signal?: AbortSignal
): Promise<PointerState | typeof NOT_THROUGH_HELPER | undefined> => {
  if (!(await helperAvailable())) return NOT_THROUGH_HELPER;

  try {
    const served = await gatewayPointer(address, signal);

    if (!served) return undefined;

    const end =
      served.kind === CHUNK ? served : await gatewayResolve(address, signal);
    const target =
      end?.kind === CHUNK ? normalizeAutonomiAddress(end.target) : undefined;

    if (!target) throw pointerError(POINTER_UNKNOWN_TEXT);

    return { counter: served.counter, target };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (helperFailed(error)) return NOT_THROUGH_HELPER;

    throw error;
  }
};

const pointerStateAt = async (
  session: Session,
  address: string
): Promise<PointerState | undefined> => {
  const served = await servedPointer(session, address);

  if (!served) return undefined;

  const end =
    served.kind === CHUNK
      ? served
      : ((await call(session, session.client.resolvePointer(address))) as {
          kind: string;
          target: string;
        });
  const target =
    end.kind === CHUNK ? normalizeAutonomiAddress(end.target) : undefined;

  if (!target) throw pointerError(POINTER_UNKNOWN_TEXT);

  return { counter: served.counter, target };
};

const listAddressAt = async (
  session: Session,
  address: string
): Promise<null | string> =>
  // eslint-disable-next-line unicorn/no-null -- none there, as the core says it
  (await pointerStateAt(session, address))?.target ?? null;

export const readPointerState = async (
  pointerAddress: string,
  { signal }: { signal?: AbortSignal } = {}
): Promise<PointerState | undefined> => {
  try {
    const throughHelper = await pointerStateThroughHelper(
      pointerAddress,
      signal
    );

    if (throughHelper !== NOT_THROUGH_HELPER) return throughHelper;

    return await withSession(signal, (session) =>
      pointerStateAt(session, pointerAddress)
    );
  } catch (error) {
    if (signal?.aborted) throw cancelledError();

    throw pointerError(
      failureText(error, "The catalog's lasting address could not be read"),
      error
    );
  }
};

export const readListAddress = async (
  pointerAddress: string,
  { signal }: { signal?: AbortSignal } = {}
): Promise<null | string> => {
  try {
    const throughHelper = await pointerStateThroughHelper(
      pointerAddress,
      signal
    );

    if (throughHelper !== NOT_THROUGH_HELPER) {
      // eslint-disable-next-line unicorn/no-null -- none there, as the core says it
      return throughHelper?.target ?? null;
    }

    return await withSession(signal, (session) =>
      listAddressAt(session, pointerAddress)
    );
  } catch (error) {
    if (signal?.aborted) throw cancelledError();

    throw pointerError(
      failureText(error, "The list's pointer could not be read"),
      error
    );
  }
};

const chainText = (error: unknown): string =>
  errorChain(error).map(messageOf).join(" | ");

const isOvertaken = (error: unknown): boolean =>
  OVERTAKEN_PATTERN.test(chainText(error));

const neverStored = (error: unknown, { paidAt }: KeptStateBase): boolean =>
  isOvertaken(error) ||
  STALE_PATTERN.test(chainText(error)) ||
  Date.now() - paidAt > PAYMENT_LIFETIME_MS;

type Recovery = { payment?: () => Promise<AntSdk.PaymentProvider> };

const resumeWrite = async (
  session: Session,
  state: KeptWrite,
  { payment }: Recovery = {}
): Promise<ServedPointer> => {
  const { client } = await leaseOf(session);
  const provider = payment ? await payment() : undefined;
  let latest = state;

  return call(
    session,
    client.resumePointer(state.checkpoint, {
      onCheckpoint: (checkpoint) => {
        latest = { ...latest, checkpoint };
        keepState(latest);
      },
      ...(provider && { payment: provider }),
      signal: session.operations.signal,
    })
  );
};

const storeOne = async (
  session: Session,
  state: KeptPointerState,
  recovery?: Recovery
): Promise<boolean> => {
  if (isKeptWrite(state) && state.stage === "asked") {
    dropState(state);

    return false;
  }

  const served = await servedPointer(session, state.pointer);

  if (served && normalizeAutonomiAddress(served.target) === state.target) {
    dropState(state);

    return true;
  }
  if (isKeptWrite(state) && state.stage === "sent" && !recovery?.payment) {
    if (Date.now() - state.paidAt <= PAYMENT_LIFETIME_MS) {
      throw new Error("Its payment is for the wallet to confirm");
    }

    dropState(state);

    return false;
  }

  try {
    await (isKeptWrite(state)
      ? resumeWrite(session, state, recovery)
      : call(
          session,
          session.client.storePaidPointer(
            bytesOf(state.record),
            bytesOf(state.proof),
            session.core
          )
        ));
  } catch (error) {
    if (session.signal?.aborted || !neverStored(error, state)) throw error;

    dropState(state);

    return false;
  }

  dropState(state);

  return true;
};

const storeKept = async (
  session: Session,
  pointer?: string,
  recovery?: Recovery
): Promise<KeptPointerState[]> => {
  const stored: KeptPointerState[] = [];

  for (const state of keptPointerStates(pointer)) {
    // eslint-disable-next-line no-await-in-loop
    if (await storeOne(session, state, recovery)) stored.push(state);
  }

  return stored;
};

const walletRecovery = (): Recovery => {
  let making: Promise<AntSdk.PaymentProvider> | undefined;

  return {
    payment: () => {
      making ??= createWalletPayment();

      return making;
    },
  };
};

export const storeKeptPointerStates = async (): Promise<KeptPointerState[]> => {
  const stored: KeptPointerState[] = [];

  if (keptPointerStates().length === 0) return stored;

  try {
    await withSession(undefined, async (session) => {
      for (const state of keptPointerStates()) {
        try {
          // eslint-disable-next-line no-await-in-loop
          if (await storeOne(session, state)) stored.push(state);
        } catch {
          // empty
        }
      }
    });
  } catch {
    // empty
  }

  return stored;
};

export const storeKeptStatesOf = async (
  pointer: string,
  signal?: AbortSignal
): Promise<KeptPointerState[]> =>
  keptPointerStates(pointer).length === 0
    ? []
    : withSession(signal, (session) =>
        storeKept(session, pointer, walletRecovery())
      );

type Write = "createPointer" | "updatePointer";

const pointerPrice = async (
  session: Session,
  write: Write,
  seed: Uint8Array,
  target: string
): Promise<bigint> => {
  const { client } = await leaseOf(session);
  let price: bigint | undefined;

  try {
    await call(
      session,
      client[write]({
        kind: CHUNK,
        onCheckpoint: () => {
          // empty
        },
        ownerSeed: seed,
        payment: {
          pay: (network, quotes) => {
            paymentNetworkOf(network, session);
            price = totalOf(quotesOf(quotes));

            return Promise.reject(new Error("Only the price was asked"));
          },
        },
        signal: session.operations.signal,
        target,
      })
    );
  } catch (error) {
    if (price !== undefined) return price;

    throw error;
  }

  throw pointerError(NO_PRICE_TEXT);
};

const ended = (
  status: "cancelled" | "failed",
  text: string,
  paid: boolean
): PublishOutcome => ({ paid, status, text });

const stopped = (signal: AbortSignal, texts: SaveTexts): PublishOutcome =>
  priceTimeLimitHit(signal)
    ? ended("failed", texts.priceTimeLimit, false)
    : ended("cancelled", texts.cancelled, false);

const uploadStepOf = ({ stage }: UploadStep): BackupStep => {
  if (stage === "paying") return "pay";

  return stage === "preparing" || stage === "quoting" ? "price" : "upload";
};

type Publishing = PublishCallbacks & { stop: AbortController };

const publishIn = async (
  session: Session,
  bytes: Uint8Array,
  seed: Uint8Array,
  {
    contentType = OCTET_STREAM,
    fileName = LIST_FILE_NAME,
    files,
    keys,
    recordsHash,
    source = LIST_BACKUP_SOURCE,
    texts,
  }: PublishFile & {
    files: number;
    keys: ListKeys;
    recordsHash?: string;
    texts: SaveTexts;
  },
  { askedIn, confirm, onStatus, signal, stop }: Publishing
): Promise<PublishOutcome> => {
  const sameAccount = (): boolean =>
    getCurrentUser().toLowerCase() === keys.wallet;
  const { pointerAddress } = keys;

  if (keptPointerStates(pointerAddress).length > 0) {
    onStatus(texts.storingKept, "connect");

    try {
      await storeKept(session, pointerAddress, walletRecovery());
    } catch {
      if (signal.aborted) return stopped(signal, texts);

      return ended("failed", texts.keptNotStored, false);
    }
  }

  onStatus(texts.readingPointer, "connect");

  const served = await servedPointer(session, pointerAddress);
  const write: Write = served ? "updatePointer" : "createPointer";
  const counter = served ? (BigInt(served.counter) + 1n).toString() : "0";
  let paidList = paidListOf(pointerAddress);

  if (
    paidList &&
    served &&
    normalizeAutonomiAddress(served.target) === paidList.listAddress
  ) {
    dropPaidList(pointerAddress);
    paidList = undefined;
  }

  const reused =
    paidList &&
    recordsHash !== undefined &&
    paidList.recordsHash === recordsHash
      ? paidList
      : undefined;
  const listAddress = reused
    ? reused.listAddress
    : normalizeAutonomiAddress(
        (session.glue.encryptPublicFile(bytes) as { address?: unknown }).address
      );

  if (!listAddress) throw pointerError(texts.noPrice);

  onStatus(texts.pricing, "price");

  let priceLimit: ReturnType<typeof setTimeout> | undefined;
  let pricing = true;
  const waiting = (): void => clearTimeout(priceLimit);
  const priced = (): void => {
    pricing = false;
    waiting();
  };
  const answered = (): void => {
    if (!pricing || signal.aborted) return;

    waiting();
    priceLimit = setTimeout(() => {
      priced();
      stop.abort(priceTimeLimitError(texts.priceTimeLimit));
    }, priceTimeLimitMs);
  };

  answered();
  signal.addEventListener("abort", priced, { once: true });

  let pointerCost: bigint;

  try {
    pointerCost = await pointerPrice(session, write, seed, listAddress);
  } catch (error) {
    priced();

    throw error;
  }

  answered();

  let agreed: bigint | undefined;
  let listSpent = 0n;
  let unagreed: string | undefined;

  const ask = async (question: BackupQuestion): Promise<boolean> => {
    priced();

    return (
      !signal.aborted &&
      sameAccount() &&
      (await confirm(question)) &&
      !signal.aborted &&
      sameAccount()
    );
  };
  const agree = (total: bigint): void => {
    agreed = agreed === undefined || total > agreed ? total : agreed;
    session.hold();
  };

  let target: string;

  if (reused) {
    const yes = await ask({
      kind: "pointer",
      pointer: costOf(pointerCost),
      total: costOf(pointerCost),
    });

    if (!yes) return stopped(signal, texts);

    agree(pointerCost);
    target = reused.listAddress;
  } else {
    const listUpload = uploadTracked(
      new Blob([Uint8Array.from(bytes)], { type: contentType }),
      { contentType, name: fileName },
      source,
      {
        askedIn,
        confirm: async (cost) => {
          const price = BigInt(cost.atto);
          const total = listSpent + price + pointerCost;
          let yes = true;

          if (agreed === undefined) {
            yes = await ask({
              kind: "backup",
              list: cost,
              pointer: costOf(pointerCost),
              total: costOf(total),
            });
          } else if (total * 10n > agreed * 11n) {
            yes = await ask({
              agreed: costOf(agreed),
              kind: "more",
              total: costOf(total),
            });
          } else {
            yes = sameAccount();
          }

          if (!yes) return false;

          agree(total);
          listSpent += price;
          unagreed = undefined;

          return true;
        },
        onStatus: (text, _cancellable, step) => {
          if (isWalletPromptText(text)) waiting();
          else answered();
          onStatus(text, uploadStepOf(step));
        },
      }
    );
    const onAbort = (): void => {
      if (unagreed) cancelUpload(unagreed);
    };
    const stoppedFirst = new Promise<"stopped">((resolve) => {
      const onStop = (): void => {
        if (agreed === undefined) resolve("stopped");
      };

      if (signal.aborted) onStop();
      else signal.addEventListener("abort", onStop, { once: true });
    });

    unagreed = listUpload.id;
    signal.addEventListener("abort", onAbort);
    if (signal.aborted) onAbort();

    const uploaded = await Promise.race([
      listUpload.outcome,
      stoppedFirst,
    ]).finally(() => {
      priced();
      signal.removeEventListener("abort", onAbort);
    });

    if (uploaded === "stopped") return stopped(signal, texts);

    if (uploaded.status !== "uploaded") {
      if (uploaded.retained) {
        return ended("failed", texts.listPaidWaiting, true);
      }

      if (!sameAccount()) return ended("failed", texts.accountChanged, false);

      return uploaded.status === "cancelled"
        ? stopped(signal, texts)
        : ended("failed", uploaded.text, false);
    }

    if (signal.aborted && agreed === undefined) return stopped(signal, texts);

    if (uploaded.address === undefined) {
      return ended("failed", texts.notPublic, listSpent > 0n);
    }

    target = uploaded.address;
  }

  onStatus(texts.writingPointer, "pointer");

  let payFailure: unknown;
  let declined = false;
  let stage: PaymentStage | undefined;
  let paidAt = 0;
  let checkpoint: string | undefined;
  let keptState: KeptWrite | undefined;
  let keptForLater = false;
  const keepWrite = (): void => {
    if (stage === undefined || checkpoint === undefined) return;

    const state: KeptWrite = {
      checkpoint,
      counter,
      files,
      paidAt,
      pointer: pointerAddress,
      stage,
      target,
      wallet: keys.wallet,
    };

    keptForLater = keepState(state);
    keptState = state;
  };
  const payment: AntSdk.PaymentProvider = {
    pay: async (networkValue, quoteValue, context) => {
      try {
        const network = paymentNetworkOf(networkValue, session);
        const quotes = quotesOf(quoteValue);
        const price = totalOf(quotes);

        if (quotes.length === 0) return { totalAmount: "0" };

        const total = listSpent + price;
        let yes: boolean;

        if (agreed === undefined) {
          yes = await ask({
            kind: "backup",
            list: costOf(0n),
            pointer: costOf(price),
            total: costOf(total),
          });
        } else if (total * 10n > agreed * 11n) {
          yes = await ask({
            agreed: costOf(agreed),
            kind: "more",
            total: costOf(total),
          });
        } else {
          yes = sameAccount();
        }

        if (!yes) {
          declined = true;
          throw cancelledError(texts.cancelled);
        }

        agree(total);
        onStatus(OPENING_WALLET_TEXT, "pointer");

        const wallet = await createWalletPayment({
          onSwitchChain: (chainName) =>
            onStatus(switchChainText(chainName), "pointer"),
        });

        stage = "asked";
        paidAt = Date.now();
        keepWrite();

        const receipt = await wallet.pay(network, quotes, {
          report: () => {
            // empty
          },
          ...(context.signal && { signal: context.signal }),
          submitted: async (submission) => {
            stage = "sent";
            onStatus(CONFIRMING_TEXT, "pointer");
            await context.submitted(submission);
            keepWrite();
          },
        });

        stage = "paid";

        return { ...receipt };
      } catch (error) {
        payFailure = error;

        throw error;
      }
    },
  };
  const storeAgain = async (
    state: KeptWrite
  ): Promise<"overtaken" | ServedPointer | undefined> => {
    const recovery = walletRecovery();

    for (const ms of storeRetryWaits) {
      onStatus(texts.storingAgain, "pointer");
      // eslint-disable-next-line no-await-in-loop
      await wait(ms);

      const latest = keptWriteOf(state);

      try {
        // eslint-disable-next-line no-await-in-loop
        const again = await resumeWrite(session, latest, recovery);

        dropState(latest);

        return again;
      } catch (error) {
        if (neverStored(error, latest)) {
          dropState(latest);

          return "overtaken";
        }
      }
    }

    return undefined;
  };

  try {
    const { client } = await leaseOf(session);
    const written = await call(
      session,
      client[write]({
        kind: CHUNK,
        onCheckpoint: (value) => {
          checkpoint = value;
          keepWrite();
        },
        ownerSeed: seed,
        payment,
        signal: session.operations.signal,
        target,
      })
    );

    dropState({ counter, pointer: pointerAddress });
    dropPaidList(pointerAddress);

    return {
      counter: written.pointer.counter,
      listAddress: target,
      status: "published",
    };
  } catch (error) {
    if (stage === "asked") {
      dropState({ counter, pointer: pointerAddress });
      keptState = undefined;
    }
    if (keptState && !keptForLater) {
      const again = await storeAgain(keptState);

      if (again === "overtaken") {
        return ended("failed", texts.paidNotKept, true);
      }
      if (again) {
        dropPaidList(pointerAddress);

        return {
          counter: again.counter,
          listAddress: target,
          status: "published",
        };
      }

      return ended("failed", texts.paidInPage, true);
    }
    if (keptState) {
      return ended(
        "failed",
        stage === "paid" ? texts.paidNotStored : texts.sentNotConfirmed,
        true
      );
    }

    const listPaid = listSpent > 0n;

    if (listPaid && recordsHash !== undefined) {
      keepPaidList({
        files,
        listAddress: target,
        paidAt: Date.now(),
        pointer: pointerAddress,
        recordsHash,
        wallet: keys.wallet,
      });
    }

    const onNetwork = listPaid || reused !== undefined;

    if (!sameAccount()) {
      return ended(
        "failed",
        onNetwork
          ? `${texts.accountChanged} ${texts.listOnly}`
          : texts.accountChanged,
        listPaid
      );
    }
    if (declined) {
      return ended(
        "cancelled",
        onNetwork ? texts.listOnly : texts.cancelled,
        listPaid
      );
    }

    return ended(
      "failed",
      `${failureIn(texts, payFailure ?? error, texts.pointerFailed)} ${onNetwork ? texts.listOnly : "Nothing was paid."}`,
      listPaid
    );
  }
};

export const publishList = async (
  bytes: Uint8Array,
  keys: ListKeys,
  callbacks: PublishCallbacks,
  {
    contentType,
    fileName,
    files = 0,
    recordsHash,
    source,
    texts = SNAPSHOT_TEXTS,
  }: PublishFile & {
    files?: number;
    recordsHash?: string;
    texts?: SaveTexts;
  } = {}
): Promise<PublishOutcome> => {
  const { signal } = callbacks;
  let over = false;
  const onStatus = (text: string, step?: BackupStep): void => {
    if (over) return;

    try {
      callbacks.onStatus(text, step);
    } catch {
      // empty
    }
  };

  if (signal.aborted) return ended("cancelled", texts.cancelled, false);
  if (getCurrentUser().toLowerCase() !== keys.wallet) {
    return ended("failed", texts.accountChanged, false);
  }

  const seed = Uint8Array.from(keys.ownerSeed);

  if (seed.every((byte) => byte === 0)) {
    return ended("failed", texts.accountChanged, false);
  }

  onStatus(CONNECTING_TEXT, "connect");

  const stop = new AbortController();
  const onCancel = (): void => stop.abort(cancelledError(texts.cancelled));

  signal.addEventListener("abort", onCancel);

  try {
    return await withSession(stop.signal, (session) =>
      publishIn(
        session,
        bytes,
        seed,
        { contentType, fileName, files, keys, recordsHash, source, texts },
        {
          askedIn: callbacks.askedIn,
          confirm: callbacks.confirm,
          onStatus,
          signal: stop.signal,
          stop,
        }
      )
    );
  } catch (error) {
    if (priceTimeLimitHit(stop.signal)) {
      return ended("failed", texts.priceTimeLimit, false);
    }
    if (signal.aborted) return ended("cancelled", texts.cancelled, false);

    const text = failureIn(texts, error, texts.failed);

    return ended(
      "failed",
      /nothing was paid/i.test(text) ? text : `${text} Nothing was paid.`,
      false
    );
  } finally {
    over = true;
    signal.removeEventListener("abort", onCancel);
    seed.fill(0);
  }
};

export const resetListPointer = ({
  priceTimeLimitMs: priceLimit = PRICE_TIME_LIMIT_MS,
  retryWaits = [2000, 4000, 8000],
}: {
  priceTimeLimitMs?: number;
  retryWaits?: readonly number[];
} = {}): void => {
  keptInMemory.clear();
  paidListsInMemory.clear();
  storeRetryWaits = retryWaits;
  priceTimeLimitMs = priceLimit;
};
