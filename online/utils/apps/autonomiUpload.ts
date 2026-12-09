import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import {
  type AutonomiClientLease,
  isAutonomiDownloadError,
  leaseAutonomiClient,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import {
  privateUploadOf,
  type UploadedFile,
  uploadedFileOf,
} from "utils/apps/uploadedFile";
import {
  forgetLeftUpload,
  importLegacyCheckpoints,
  type JournalEntry,
  journalUpload,
  leftUploads,
  type UploadJournal,
} from "utils/apps/uploadJournal";
import {
  askUploadPrice,
  finishUpload,
  leaveUploadAgain,
  restartLeftUpload,
  restartUpload,
  restoreLeftUpload,
  startTrackedUpload,
  updateUpload,
  type UploadItem,
  type UploadOutcome,
  uploadsSnapshot,
  type UploadStage,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { getFormattedSize } from "utils/functions";
import {
  createWalletPayment,
  errorChain,
  errorCodes,
  isWalletRejection,
  isWalletStepError,
} from "utils/walletPayment";


type ManualPaymentRequest = AntSdk.ManualPaymentRequest;
type ProgressEvent = AntSdk.ProgressEvent;
type UploadRecovery = AntSdk.UploadRecovery;
type UploadOptions = Pick<
  AntSdk.UploadOptions,
  "onCheckpoint" | "onPaymentSubmitted" | "onProgress" | "payment" | "signal"
>;
type UploadResult = AntSdk.UploadResult<AntSdk.PrivateFile | AntSdk.PublicFile>;
export type UploadVisibility = AntSdk.UploadVisibility;
export type UploadFileDetails = {
  contentType: string;
  name: string;
  visibility?: UploadVisibility;
};
type StartUpload = (
  client: AntSdk.AutonomiClient,
  options: UploadOptions
) => Promise<UploadResult>;

export {
  AUTONOMI_UPLOADS_RECORD,
  type UploadOutcome,
  uploadRecordText,
} from "utils/apps/uploads";

export const ANT_SYMBOL = "ANT";
const ATTOS_PER_ANT = 10n ** 18n;
const ANT_DECIMALS = 18;
const SIGNIFICANT_DIGITS = 6;

export const PREPARING_TEXT = "Preparing the upload…";
export const CONNECTING_TEXT = "Connecting to the Autonomi network…";
export const QUOTING_TEXT = "Getting the price for the upload…";
export const OPENING_WALLET_TEXT = "Opening your wallet…";
export const APPROVE_LIMIT_TEXT = "Approve the spending limit in your wallet…";
export const APPROVE_PAYMENT_TEXT = "Approve the payment in your wallet…";
export const CONFIRMING_TEXT = "Waiting for the payment to be confirmed…";
export const UPLOADING_TEXT = "Uploading…";
export const VERIFYING_TEXT = "Verifying the upload…";
export const FINISHING_TEXT = "Finishing the upload…";
export const STOPPING_TEXT = "Stopping…";
export const STOPPING_IN_WALLET_TEXT =
  "Stopping… If your wallet still asks to pay, reject it there.";
export const UNREACHABLE_TEXT = "Could not reach the Autonomi network.";
export const REFUSED_TEXT = "The wallet refused the payment.";
export const NO_UPLOADS_TEXT =
  "This browser cannot upload to the Autonomi network.";
export const PAYMENT_FAILED_TEXT =
  "The upload failed: the payment did not go through.";
export const PAYMENT_UNKNOWN_TEXT =
  "The upload could not go on: no transaction of its payment was found, so nothing more was paid.";
export const NO_FEE_TEXT =
  "The wallet has too little ETH for the network's fee, so nothing was paid.";
export const CONNECT_WALLET_TEXT = "Connect a wallet to pay for the upload.";
export const switchChainText = (chainName: string): string =>
  `Switch your wallet to ${chainName}…`;
export const isWalletPromptText = (text: string): boolean =>
  text.startsWith("Switch your wallet to ");
const DECLINED_REASON = "The price was declined";
const MAX_REASON_LENGTH = 200;

const PAYMENT_UNKNOWN =
  /payment outcome unknown|journal contains no valid transaction hash/i;

const UNREACHABLE_CODES = new Set([
  "CLIENT_CLOSED",
  "CONNECTION_FAILED",
  "LOOKUP_FAILED",
  "NETWORK_MISMATCH",
]);
const PAYMENT_CODES = new Set([
  "PAYMENT_FAILED",
  "PAYMENT_REQUIRED",
  "PAYMENT_UNRESOLVED",
  "RECOVERY_PAYMENT_REQUIRED",
]);
const SDK_CONTEXT =
  /^(?:File upload failed|Storage payment failed|Merkle payment failed):\s*/i;
const QUOTED_RECORD = /^Quoted record/i;
const STORED_RECORD =
  /^(?:Stored new|Already present|Confirmed available) record/i;
const RECORD_NUMBERS = /(\d{1,9})\s*(?:\/|of)\s*(\d{1,9})/i;
const VERIFYING = /\bverif/i;

export const formatAttos = (attos: bigint | string): string => {
  const value = BigInt(attos);

  if (value < 0n) throw new RangeError("An amount cannot be negative");
  if (value === 0n) return "0";

  const leadingZeros =
    value >= ATTOS_PER_ANT ? 0 : ANT_DECIMALS - value.toString().length;
  const decimals = Math.min(ANT_DECIMALS, leadingZeros + SIGNIFICANT_DIGITS);
  const unit = 10n ** BigInt(ANT_DECIMALS - decimals);
  const digits = ((value + unit - 1n) / unit)
    .toString()
    .padStart(decimals + 1, "0");
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole;
};

export type UploadCost = {
  atto: string;
  text: string;
};

const costOf = ({
  merkle,
  totalAmountAtto,
}: ManualPaymentRequest): UploadCost => ({
  atto: totalAmountAtto,
  text: `${merkle ? "up to " : ""}${formatAttos(totalAmountAtto)} ${ANT_SYMBOL}`,
});

export type UploadProgress = {
  payment: "agreed" | "sent" | "unpaid";
  quoted: Set<number>;
  stored: Set<number>;
};

export const newUploadProgress = (): UploadProgress => ({
  payment: "unpaid",
  quoted: new Set(),
  stored: new Set(),
});

export type UploadStep = {
  records?: { done: number; total: number };
  stage: UploadStage;
};

export type UploadStatus = { step: UploadStep; text: string };

const QUOTING_STEP: UploadStep = { stage: "quoting" };
const PAYING_STEP: UploadStep = { stage: "paying" };

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const recordOf = ({
  completed,
  message,
  total,
  unit,
}: ProgressEvent): { index: number; total: number } | undefined => {
  if (unit === "records" && isCount(completed) && isCount(total) && total > 0) {
    return { index: completed, total };
  }

  const numbers = RECORD_NUMBERS.exec(message);

  return numbers && Number(numbers[2]) > 0
    ? { index: Number(numbers[1]), total: Number(numbers[2]) }
    : undefined;
};

const recordsText = (verb: string, seen: Set<number>, total: number): string =>
  `${Math.min(seen.size, total)} of ${total} records ${verb}…`;

export const uploadProgressStatus = (
  event: ProgressEvent,
  progress: UploadProgress
): undefined | UploadStatus => {
  if (event.status !== "running") return undefined;

  switch (event.phase) {
    case "initializing":
    case "connecting":
      return { step: { stage: "preparing" }, text: CONNECTING_TEXT };
    case "lookup":
    case "preparing":
    case "staging": {
      const record = QUOTED_RECORD.test(event.message)
        ? recordOf(event)
        : undefined;

      if (!record) return { step: QUOTING_STEP, text: QUOTING_TEXT };

      progress.quoted.add(record.index);

      return {
        step: QUOTING_STEP,
        text: `Getting the price: ${recordsText("quoted", progress.quoted, record.total)}`,
      };
    }
    case "approval":
      return { step: PAYING_STEP, text: APPROVE_LIMIT_TEXT };
    case "payment":
      if (progress.payment === "unpaid") return undefined;

      return {
        step: PAYING_STEP,
        text:
          progress.payment === "sent" ? CONFIRMING_TEXT : APPROVE_PAYMENT_TEXT,
      };
    case "uploading": {
      const record = STORED_RECORD.test(event.message)
        ? recordOf(event)
        : undefined;

      if (record) {
        progress.stored.add(record.index);

        return {
          step: {
            records: {
              done: Math.min(progress.stored.size, record.total),
              total: record.total,
            },
            stage: "uploading",
          },
          text: `Uploading: ${recordsText("stored", progress.stored, record.total)}`,
        };
      }

      if (VERIFYING.test(event.message)) {
        return { step: { stage: "verifying" }, text: VERIFYING_TEXT };
      }

      return progress.stored.size > 0
        ? undefined
        : { step: { stage: "uploading" }, text: UPLOADING_TEXT };
    }
    case "complete":
    case "cleanup":
      return { step: { stage: "verifying" }, text: FINISHING_TEXT };
    default:
      return undefined;
  }
};

export const uploadProgressText = (
  event: ProgressEvent,
  progress: UploadProgress
): string | undefined => uploadProgressStatus(event, progress)?.text;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const asSentenceEnd = (message: string): string => {
  const text =
    message.replace(SDK_CONTEXT, "").replace(/\s+/g, " ").trim() ||
    "no reason was given";
  const short =
    text.length > MAX_REASON_LENGTH
      ? `${text.slice(0, MAX_REASON_LENGTH - 1)}…`
      : text;

  return /[!.?…]$/.test(short) ? short : `${short}.`;
};

export const uploadFailureText = (error: unknown): string => {
  const chain = errorChain(error);
  const step = chain.find(isWalletStepError);
  const codes = new Set(errorCodes(error).map(String));

  if (step) return step.message;
  if (isWalletRejection(error)) return REFUSED_TEXT;
  if (
    chain.some(
      (link) => link instanceof Error && PAYMENT_UNKNOWN.test(link.message)
    )
  ) {
    return PAYMENT_UNKNOWN_TEXT;
  }
  if (codes.has("INSUFFICIENT_FUNDS")) return NO_FEE_TEXT;
  if (isAutonomiDownloadError(error)) {
    if (error.reason === "off") return AUTONOMI_OFF_TEXT;

    return error.reason === "unsupported" ? NO_UPLOADS_TEXT : UNREACHABLE_TEXT;
  }
  if (
    [...codes].some((code) => UNREACHABLE_CODES.has(code)) ||
    (error instanceof Error && error.name === "AbortError")
  ) {
    return UNREACHABLE_TEXT;
  }
  if ([...codes].some((code) => PAYMENT_CODES.has(code))) {
    return PAYMENT_FAILED_TEXT;
  }

  return `The upload failed: ${asSentenceEnd(messageOf(error))}`;
};

export const connectFailureText = (error: unknown): string =>
  isWalletRejection(error) || !(error instanceof Error)
    ? CONNECT_WALLET_TEXT
    : `${CONNECT_WALLET_TEXT} ${error.message}`;

const isRecovery = (value: unknown): value is UploadRecovery =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Partial<UploadRecovery>).discard === "function";

const recoveryOf = (error: unknown): undefined | UploadRecovery => {
  const recovery =
    typeof error === "object" && error !== null && "recovery" in error
      ? error.recovery
      : undefined;

  return isRecovery(recovery) ? recovery : undefined;
};

const wasPaid = async (recovery: UploadRecovery): Promise<boolean> => {
  await recovery.settled;

  return (
    recovery.payments.some(({ receipt }) => Boolean(receipt.transactionHash)) ||
    recovery.pendingPayments.length > 0
  );
};

export type UploadCallbacks = {
  confirm: (cost: UploadCost) => Promise<boolean>;
  journal?: UploadJournal;
  onPaymentSent?: () => void;
  onStatus: (text: string, step: UploadStep) => void;
  signal: AbortSignal;
};

const uploadedResultOf = (
  file: UploadResult["file"]
): undefined | UploadedFile => {
  if ("dataMap" in file) {
    return file.dataMap instanceof Uint8Array && file.dataMap.length > 0
      ? privateUploadOf(file.dataMap)
      : undefined;
  }

  const address = normalizeAutonomiAddress(file.address);

  return address ? { address } : undefined;
};

const runUpload = async (
  start: StartUpload,
  { confirm, journal, onPaymentSent, onStatus, signal }: UploadCallbacks,
  recovery?: UploadRecovery
): Promise<UploadOutcome> => {
  const handBack = recovery ? { retained: recovery } : {};

  if (signal.aborted) return { ...handBack, status: "cancelled" };
  if (!autonomiAllowed()) {
    return { ...handBack, status: "failed", text: AUTONOMI_OFF_TEXT };
  }

  const progress = newUploadProgress();
  let stage: UploadStage = "preparing";
  let payment: AntSdk.PaymentProvider;
  const report = (text: string, step?: UploadStep): void => {
    const next = step ?? { stage };

    ({ stage } = next);
    onStatus(text, next);
  };

  report(PREPARING_TEXT);

  try {
    payment = await createWalletPayment({
      onSwitchChain: (chainName) => report(switchChainText(chainName)),
      paidSince: () => journal?.current().agreedAt,
    });
  } catch (error) {
    return { ...handBack, status: "failed", text: uploadFailureText(error) };
  }

  report(CONNECTING_TEXT);

  let lease: AutonomiClientLease;

  try {
    lease = await leaseAutonomiClient({ signal });
  } catch (error) {
    return signal.aborted
      ? { ...handBack, status: "cancelled" }
      : { ...handBack, status: "failed", text: uploadFailureText(error) };
  }

  let declined = false;
  let retained: undefined | UploadRecovery;
  const onAbort = (): void =>
    report(
      progress.payment === "agreed" ? STOPPING_IN_WALLET_TEXT : STOPPING_TEXT
    );

  signal.addEventListener("abort", onAbort, { once: true });

  try {
    if (!lease.sdk.getBrowserCapabilities().operations.uploadBlob.available) {
      return { ...handBack, status: "failed", text: NO_UPLOADS_TEXT };
    }

    const reviewed = lease.sdk.createManualPaymentProvider({
      onRequest: (request) => {
        const cost = costOf(request);
        const decline = (): void => {
          declined = true;
          report(STOPPING_TEXT);
          request.cancel(DECLINED_REASON);
        };

        confirm(cost)
          .then(async (agreed) => {
            if (!agreed || signal.aborted) {
              decline();
              return;
            }

            progress.payment = "agreed";
            report(OPENING_WALLET_TEXT, PAYING_STEP);
            await journal?.agreed(cost);

            if (signal.aborted) {
              decline();
              return;
            }

            request.pay().catch(() => {
              // empty
            });
          })
          .catch((error: unknown) => {
            declined = true;
            request.cancel(error);
          });
      },
      payment,
    });
    const { file } = await start(lease.client, {
      ...(journal && {
        onCheckpoint: (checkpoint: string) => journal.checkpoint(checkpoint),
      }),
      onPaymentSubmitted: () => {
        progress.payment = "sent";
        journal?.sent().catch(() => {
          // empty
        });
        onPaymentSent?.();
        report(CONFIRMING_TEXT, PAYING_STEP);
      },
      onProgress: (event) => {
        if (event.status === "failed" || event.status === "cancelled") {
          retained = event.recovery ?? retained;
        } else {
          const status = uploadProgressStatus(event, progress);

          if (status) report(status.text, status.step);
        }
      },
      payment: reviewed,
      signal,
    });
    const uploaded = uploadedResultOf(file);

    return uploaded
      ? { ...uploaded, status: "uploaded" }
      : {
          ...handBack,
          status: "failed",
          text: `The upload failed: the network gave no ${"dataMap" in file ? "DataMap" : "address"} for the file.`,
        };
  } catch (error) {
    const kept = retained ?? recoveryOf(error) ?? recovery;
    const paid = kept ? await wasPaid(kept) : false;

    if (kept && !paid) {
      await kept.discard().catch(() => {
        // empty
      });
    }

    const retainedPaid = paid ? kept : undefined;

    return declined || signal.aborted
      ? { retained: retainedPaid, status: "cancelled" }
      : {
          retained: retainedPaid,
          status: "failed",
          text: uploadFailureText(error),
        };
  } finally {
    signal.removeEventListener("abort", onAbort);
    lease.release();
  }
};

export const uploadToAutonomi = (
  input: Blob,
  { contentType, name, visibility }: UploadFileDetails,
  callbacks: UploadCallbacks
): Promise<UploadOutcome> =>
  runUpload(
    (client, options) =>
      client.upload(input, {
        ...options,
        contentType,
        name,
        ...(visibility && { visibility }),
      }),
    callbacks
  );

export const resumeAutonomiUpload = (
  recovery: UploadRecovery,
  callbacks: UploadCallbacks
): Promise<UploadOutcome> =>
  runUpload(
    (client, options) => client.resumeUpload(recovery, options),
    callbacks,
    recovery
  );

export type TrackedCallbacks = {
  answerOnRow?: boolean;
  askedIn?: string;
  confirm: (cost: UploadCost, answered?: AbortSignal) => Promise<boolean>;
  onStatus?: (text: string, cancellable: boolean, step: UploadStep) => void;
};

export type TrackedOutcome =
  | ({ recorded: boolean; status: "uploaded" } & UploadedFile)
  | { retained: boolean; status: "cancelled" }
  | { retained: boolean; status: "failed"; text: string };

export type TrackedUpload = { id: string; outcome: Promise<TrackedOutcome> };

export type TrackedOptions = {
  app?: { identity: string; requestId?: string };
  onUploaded?: (uploaded: UploadedFile) => void;
};

const whenUploaded = new Map<string, (uploaded: UploadedFile) => void>();
const journals = new Map<string, UploadJournal>();
const left = new Map<string, JournalEntry>();

const dropWhenUploaded = (id: string): void => {
  whenUploaded.delete(id);
  journals
    .get(id)
    ?.forget()
    .catch(() => {
      // empty
    });
  journals.delete(id);
};

export const NEW_PAYMENT_TEXT =
  "The network asks for a new payment to finish it; nothing more was paid. Discard drops it.";

const UP_TO = "up to ";

const priceText = ({ text }: UploadCost, source: string): string =>
  `Uploading costs ${text}: waiting for your answer in ${source}.`;

const agreedCost = (
  earlier: UploadItem["cost"],
  cost: UploadCost
): UploadCost => {
  if (!earlier) return { atto: cost.atto, text: cost.text };

  const atto = (BigInt(earlier.atto) + BigInt(cost.atto)).toString();
  const upTo = earlier.text.startsWith(UP_TO) || cost.text.startsWith(UP_TO);

  return {
    atto,
    text: `${upTo ? UP_TO : ""}${formatAttos(atto)} ${ANT_SYMBOL}`,
  };
};

const findItem = (id: string): undefined | UploadItem =>
  uploadsSnapshot().current.find((item) => item.id === id);

const trackedCallbacks = (
  id: string,
  signal: AbortSignal,
  { answerOnRow, askedIn, confirm, onStatus }: TrackedCallbacks,
  journal = journals.get(id)
): UploadCallbacks => {
  let declined = false;
  let unpaid: undefined | UploadCost;
  const cancellable = (): boolean => !signal.aborted && !declined;

  return {
    confirm: async (cost) => {
      updateUpload(id, {
        cancellable: cancellable(),
        state: "awaitingConfirmation",
        statusText: priceText(
          cost,
          askedIn ?? findItem(id)?.source ?? "the app"
        ),
      });

      let agreed = false;

      try {
        agreed = answerOnRow
          ? await askUploadPrice([id], (answered) => confirm(cost, answered))
          : await confirm(cost);
      } finally {
        if (agreed && !signal.aborted) unpaid = cost;
        else declined = true;
      }

      return agreed;
    },
    journal,
    onPaymentSent: () => {
      if (!unpaid) return;

      updateUpload(id, { cost: agreedCost(findItem(id)?.cost, unpaid) });
      unpaid = undefined;
    },
    onStatus: (text, step) => {
      const { records, stage } = step;

      updateUpload(id, {
        cancellable: cancellable(),
        ...(records && { progress: records }),
        state: stage,
        statusText: text,
      });
      onStatus?.(text, cancellable(), step);
    },
    signal,
  };
};

const endTracked = async (
  id: string,
  running: Promise<UploadOutcome>
): Promise<TrackedOutcome> => {
  const outcome = await running;
  const recorded = await finishUpload(id, outcome);

  if (outcome.status === "uploaded") {
    const onUploaded = whenUploaded.get(id);

    dropWhenUploaded(id);

    const uploaded = uploadedFileOf(outcome);

    try {
      onUploaded?.(uploaded);
    } catch (error) {
      console.error("What was to be done with an upload failed", error);
    }

    return { ...uploaded, recorded, status: "uploaded" };
  }

  if (!outcome.retained) dropWhenUploaded(id);

  return outcome.status === "cancelled"
    ? { retained: Boolean(outcome.retained), status: "cancelled" }
    : {
        retained: Boolean(outcome.retained),
        status: "failed",
        text: outcome.text,
      };
};

export const resumeTracked = (
  id: string,
  callbacks: TrackedCallbacks
): TrackedUpload | undefined => {
  const restarted = restartUpload(id);

  if (!restarted) return undefined;

  return {
    id,
    outcome: endTracked(
      id,
      resumeAutonomiUpload(
        restarted.recovery,
        trackedCallbacks(id, restarted.signal, callbacks)
      )
    ),
  };
};

const resumeHere = (id: string): void => {
  let asked = false;

  resumeTracked(id, {
    confirm: () => {
      asked = true;

      return Promise.resolve(false);
    },
  })?.outcome.then((outcome) => {
    if (asked && outcome.status !== "uploaded" && outcome.retained) {
      updateUpload(id, { statusText: NEW_PAYMENT_TEXT });
    }
  });
};

export const uploadTracked = (
  input: Blob,
  file: UploadFileDetails & { path?: string },
  source: string,
  callbacks: TrackedCallbacks,
  { app, onUploaded }: TrackedOptions = {}
): TrackedUpload => {
  const { id, signal } = startTrackedUpload(
    {
      name: file.name,
      path: file.path,
      ...(file.visibility === "private" && { private: true }),
      size: input.size,
      source,
    },
    { onDiscard: dropWhenUploaded, resume: resumeHere }
  );

  if (onUploaded) whenUploaded.set(id, onUploaded);
  if (file.visibility !== "private") {
    journals.set(
      id,
      journalUpload({
        ...(app && { app }),
        contentType: file.contentType,
        id,
        ...(input instanceof File && { lastModified: input.lastModified }),
        name: file.name,
        ...(file.path !== undefined && { path: file.path }),
        size: input.size,
        source,
        startedAt: Date.now(),
      })
    );
  }

  return {
    id,
    outcome: endTracked(
      id,
      uploadToAutonomi(input, file, trackedCallbacks(id, signal, callbacks))
    ),
  };
};

export const leftUploadText = ({
  legacy,
  path,
  payment,
}: Pick<JournalEntry, "legacy" | "path" | "payment">): string => {
  const again = path
    ? "Resume reads it again at its place and finishes it"
    : "Resume, with the same file chosen again, finishes it";

  if (legacy) {
    return `An earlier version of the OS did not finish this upload. ${again} with what was paid: nothing is paid twice.`;
  }

  return payment === "sent"
    ? `The page closed during this upload, after its payment went out. ${again} without paying again.`
    : `The page closed while the wallet was asked to pay for this upload. ${again} if the payment went out: nothing is paid twice.`;
};

export const NO_PAYMENT_FOUND_TEXT =
  "No payment for this upload was found. If your wallet shows one, Resume again in a while; if it shows none, nothing was paid, and Discard lets it go.";

export const notTheFileText = ({
  name,
  size,
}: Pick<JournalEntry, "name" | "size">): string =>
  `That is not the file of this upload, which was ${name} (${getFormattedSize(size)}): choose that one.`;

export const restoreLeftUploads = (): Promise<void> =>
  (async () => {
    await importLegacyCheckpoints();

    for (const entry of await leftUploads()) {
      if (!findItem(entry.id) && !journals.has(entry.id)) {
        left.set(entry.id, entry);
        restoreLeftUpload(
          {
            ...(entry.cost && { cost: entry.cost }),
            id: entry.id,
            name: entry.name,
            ...(entry.path !== undefined && { path: entry.path }),
            size: entry.size,
            source: entry.source,
            startedAt: entry.startedAt,
            statusText: leftUploadText(entry),
          },
          {
            onDiscard: (id) => {
              left.delete(id);
              dropWhenUploaded(id);
              forgetLeftUpload(id);
            },
            resumeHere,
          }
        );
      }
    }
  })().catch(() => {
    // empty
  });

const keepAppOutcome = (
  { app, name }: JournalEntry,
  address: string,
  size: number
): void => {
  if (!app?.requestId) return;

  const { identity, requestId } = app;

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

export type LeftResumeRefused = { refused: string };

export const resumeLeftUpload = (
  id: string,
  input: Blob,
  callbacks: TrackedCallbacks & {
    onUploaded?: (
      uploaded: UploadedFile,
      file: { contentType: string; name: string }
    ) => void;
  }
): LeftResumeRefused | TrackedUpload | undefined => {
  const entry = left.get(id);

  if (!entry) return undefined;
  if (!entry.legacy && input.size !== entry.size) {
    return { refused: notTheFileText(entry) };
  }

  const restarted = restartLeftUpload(id);

  if (!restarted) return undefined;

  const name =
    entry.legacy && input instanceof File && input.name
      ? input.name
      : entry.name;
  const contentType =
    entry.contentType || input.type || "application/octet-stream";
  const journal = journalUpload({
    ...entry,
    contentType,
    name,
    size: input.size,
  });

  left.delete(id);
  journals.set(id, journal);

  const { onUploaded } = callbacks;

  if (onUploaded) {
    whenUploaded.set(id, (uploaded) =>
      onUploaded(uploaded, { contentType, name })
    );
  }
  if (entry.legacy) updateUpload(id, { name, size: input.size });

  const running = runUpload(
    (client, options) =>
      client.upload(input, {
        ...options,
        checkpoint: entry.checkpoint,
        contentType,
        name,
      }),
    trackedCallbacks(id, restarted.signal, callbacks, journal)
  );

  return {
    id,
    outcome: running.then(async (outcome): Promise<TrackedOutcome> => {
      if (outcome.status === "uploaded" || outcome.retained) {
        const ended = await endTracked(id, Promise.resolve(outcome));

        if (ended.status === "uploaded" && ended.address !== undefined) {
          keepAppOutcome(journal.current(), ended.address, input.size);
        }

        return ended;
      }

      const kept = journal.current();
      const text = outcome.status === "failed" ? outcome.text : "Stopped.";
      const unpaid =
        kept.payment === "agreed" &&
        (text === PAYMENT_FAILED_TEXT || text === PAYMENT_UNKNOWN_TEXT);

      journal.release();
      journals.delete(id);
      whenUploaded.delete(id);
      left.set(id, kept);
      leaveUploadAgain(
        id,
        unpaid ? NO_PAYMENT_FOUND_TEXT : `${text} ${leftUploadText(kept)}`
      );

      return outcome.status === "cancelled"
        ? { retained: true, status: "cancelled" }
        : { retained: true, status: "failed", text };
    }),
  };
};
