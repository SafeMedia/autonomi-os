import { basename } from "path";
import {
  type AutonomiFileSystem,
  contentTypeOf,
  keepUploadedFile,
  NO_NAME_TEXT,
  type OriginalFile,
  PUBLIC_NOTE,
  readOriginal,
  sizeProblem,
  type UploadedFileKept,
} from "components/apps/AutonomiAddFile/functions";
import { backUpAfterUploads } from "components/apps/FilesToUpdate/backUpAfterUploads";
import {
  CANCELLED_TEXT,
  connectFailureText,
} from "hooks/useAutonomiUploadFlow";
import { portableAntName } from "utils/apps/antManifest";
import {
  ANT_SYMBOL,
  formatAttos,
  PREPARING_TEXT,
  type UploadCost,
  uploadToAutonomi,
  uploadTracked,
  type UploadVisibility,
} from "utils/apps/autonomiUpload";
import { syncRecordOf } from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { isPrivateUpload, type UploadedFile } from "utils/apps/uploadedFile";
import { cancelUpload, uploadsSnapshot } from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { connectWallet, getCurrentUser } from "utils/wallet";


export const FILES_TO_UPDATE_SOURCE = "Files to update";

export const PRICING_TEXT = "Getting the price…";
export const UP_TO_DATE_TEXT = "Already on the network as it is.";
export const PUBLIC_ALREADY_TEXT =
  "Already on the Autonomi network as a public file: nothing to pay.";
export const UPLOADING_ELSEWHERE_TEXT =
  "Not uploaded here: it is being uploaded elsewhere, or waits for Resume in the Uploads window.";
export const NOT_STARTED_TEXT = "Not uploaded: stopped before it began.";
export const DECLINED_TEXT = "Not uploaded. Nothing was paid for it.";
export const RESUME_IN_UPLOADS_TEXT =
  "It was paid for: Resume it in the Uploads window.";
export const NOTHING_PRICED_TEXT =
  "No file could be priced, so nothing was uploaded.";
export const STOPPED_TEXT = "Stopped: the files left were not uploaded.";
export const PUBLIC_FILES_NOTE =
  "The files become public files on Autonomi; they cannot be deleted.";
export const PRIVATE_FILE_NOTE =
  "The file becomes a private file on Autonomi: only whoever holds its key can read it, and the OS keeps the key with the file. It cannot be deleted.";
export const PRIVATE_FILES_NOTE =
  "The files become private files on Autonomi: only whoever holds a file's key can read it, and the OS keeps the key with the file. They cannot be deleted.";
export const MIXED_FILES_NOTE =
  "The files marked private become private files on Autonomi, which only whoever holds their key can read; the others become public files. None can be deleted.";
export const REASK_NOTE =
  "If the network asks more than a tenth above this, you are asked again.";

export type BatchRow =
  | { cost: UploadCost; state: "priced" }
  | { note?: string; state: "uploaded" }
  | { state: "failed"; text: string }
  | { state: "notUploaded"; text: string }
  | { state: "pricing" }
  | { state: "retained"; text: string }
  | { state: "uploading"; text: string };

export type BatchQuestion =
  | {
      agreed: string;
      count: number;
      kind: "more";
      left: string;
      privateCount: number;
      total: string;
    }
  | {
      cost: UploadCost;
      kind: "one";
      name: string;
      visibility: UploadVisibility;
    }
  | { count: number; kind: "all"; privateCount: number; total: string };

export type BatchPhase =
  | { count: number; current: number; name: string; state: "uploading" }
  | { count: number; priced: number; state: "pricing"; total: string }
  | { state: "asking" }
  | { state: "connecting" };

export type BatchEnd = {
  failed: number;
  notUploaded: number;
  retained: number;
  text?: string;
  uploaded: number;
};

export type BatchCallbacks = {
  ask: (question: BatchQuestion) => Promise<boolean>;
  onPhase: (phase: BatchPhase) => void;
  onRow: (key: string, row: BatchRow) => void;
  onUploaded?: (
    key: string,
    details: { contentType: string; size: number; uploaded: UploadedFile }
  ) => void;
};

export type BatchVisibility =
  ((key: string) => UploadVisibility) | UploadVisibility;

export type BatchOptions = {
  backUpAfter?: boolean;
  probePublic?: (key: string) => boolean;
  source?: string;
  visibility?: BatchVisibility;
};

export type BatchItem =
  | { file: File; key: string; kind: "computer"; name: string }
  | { key: string; kind: "os"; path: string; recordless?: boolean };

export type BatchFileSystem = Pick<AutonomiFileSystem, "readFile" | "stat">;

type Job = {
  bytes?: Buffer;
  contentType: string;
  file: OriginalFile;
  input: Blob;
  item: BatchItem;
  name: string;
  visibility: UploadVisibility;
};

const itemOf = (file: BatchItem | string): BatchItem =>
  typeof file === "string" ? { key: file, kind: "os", path: file } : file;

const nameOf = (item: BatchItem): string =>
  item.kind === "os" ? basename(item.path) : item.name;

export const antText = (attos: bigint | string): string =>
  `${formatAttos(attos)} ${ANT_SYMBOL}`;

export const questionText = (question: BatchQuestion): string => {
  switch (question.kind) {
    case "one":
      return `Upload ${question.name} for ${question.cost.text}? Your wallet will confirm the payment.`;
    case "all":
      return question.count === 1
        ? `Upload 1 file for about ${antText(question.total)}? Your wallet will confirm the payment.`
        : `Upload ${question.count} files for about ${antText(question.total)}? Each file is a separate payment your wallet will confirm.`;
    default:
      return `The price has gone up: ${
        question.count === 1
          ? "the file left now costs"
          : `the ${question.count} files left now cost`
      } about ${antText(question.left)}, ${antText(question.total)} in all where about ${antText(question.agreed)} was agreed. Each file is a separate payment your wallet will confirm.`;
  }
};

export const questionNote = (question: BatchQuestion): string => {
  if (question.kind === "one") {
    return question.visibility === "private" ? PRIVATE_FILE_NOTE : PUBLIC_NOTE;
  }
  if (question.privateCount === 0) return PUBLIC_FILES_NOTE;

  return question.privateCount === question.count
    ? PRIVATE_FILES_NOTE
    : MIXED_FILES_NOTE;
};

export const phaseText = (phase: BatchPhase): string => {
  switch (phase.state) {
    case "connecting":
      return "Connect your wallet in its window…";
    case "pricing":
      return `${phase.priced} of ${phase.count} priced: ${antText(phase.total)} so far`;
    case "uploading":
      return `Uploading ${phase.current} of ${phase.count}: ${phase.name}`;
    default:
      return "";
  }
};

const counted = (count: number, what: string): string => `${count} ${what}`;

export const endText = ({
  failed,
  notUploaded,
  retained,
  text,
  uploaded,
}: BatchEnd): string => {
  const parts = [
    uploaded > 0 ? counted(uploaded, "uploaded") : "",
    failed > 0 ? counted(failed, "failed") : "",
    retained > 0 ? counted(retained, "paid and waiting for Resume") : "",
    notUploaded > 0 ? counted(notUploaded, "not uploaded") : "",
  ].filter(Boolean);
  const counts = parts.length > 0 ? `${parts.join(", ")}.` : "";

  return [text, counts].filter(Boolean).join(" ");
};

const uploadNameOf = (path: string): string =>
  portableAntName(basename(path)) ?? syncRecordOf(path)?.name ?? "file";

const contentTypeFor = (path: string, name: string): string => {
  const record = syncRecordOf(path);

  return record?.name === name ? record.contentType : contentTypeOf(name);
};

const visibilityOf = (
  path: string,
  chosen: UploadVisibility
): UploadVisibility => {
  const record = syncRecordOf(path);

  return record && isPrivateUpload(record) ? "private" : chosen;
};

const readJob = async (
  fs: BatchFileSystem,
  item: BatchItem,
  chosen: UploadVisibility
): Promise<{ text: string } | Job> => {
  if (item.kind === "computer") {
    const problem = sizeProblem(item.file.size);

    if (problem) return { text: problem };

    const name = portableAntName(item.name);

    if (!name) return { text: NO_NAME_TEXT };

    const contentType = contentTypeOf(name, item.file.type);

    return {
      contentType,
      file: { mtimeMs: item.file.lastModified, path: "", size: item.file.size },
      input: item.file,
      item,
      name,
      visibility: chosen,
    };
  }

  const { path } = item;
  const read = await readOriginal(fs, path);

  if ("text" in read) return read;

  const problem = sizeProblem(read.file.size);

  if (problem) return { text: problem };

  const name = uploadNameOf(path);
  const contentType = contentTypeFor(path, name);

  return {
    bytes: read.bytes,
    contentType,
    file: read.file,
    input: new Blob([new Uint8Array(read.bytes)], { type: contentType }),
    item,
    name,
    visibility: visibilityOf(path, chosen),
  };
};

const isUpToDate = (path: string, { mtimeMs, size }: OriginalFile): boolean => {
  const record = syncRecordOf(path);

  return record?.size === size && record.mtimeMs === mtimeMs;
};

const keepsRecord = (item: BatchItem): item is BatchItem & { kind: "os" } =>
  item.kind === "os" && !item.recordless;

const priceOf = async (
  { contentType, input, name, visibility }: Job,
  signal: AbortSignal
): Promise<{ cancelled: true } | { cost: UploadCost } | { text: string }> => {
  let cost: undefined | UploadCost;
  const outcome = await uploadToAutonomi(
    input,
    { contentType, name, visibility },
    {
      confirm: (asked) => {
        cost = asked;

        return Promise.resolve(false);
      },
      onStatus: () => {
        // empty
      },
      signal,
    }
  );

  if (cost) return { cost };

  if (outcome.status === "uploaded") {
    return { cost: { atto: "0", text: `0 ${ANT_SYMBOL}` } };
  }

  return outcome.status === "failed"
    ? { text: outcome.text }
    : { cancelled: true };
};

type Run = {
  agreed?: bigint;
  kept: number;
  over: boolean;
  spent: bigint;
  stopped: boolean;
  unagreed?: string;
};

export const runBatch = async (
  files: readonly (BatchItem | string)[],
  fs: BatchFileSystem,
  { ask, onPhase, onRow, onUploaded }: BatchCallbacks,
  signal: AbortSignal,
  {
    backUpAfter = true,
    probePublic,
    source = FILES_TO_UPDATE_SOURCE,
    visibility = "public",
  }: BatchOptions = {}
): Promise<BatchEnd> => {
  const items = files.map(itemOf);
  const end: BatchEnd = { failed: 0, notUploaded: 0, retained: 0, uploaded: 0 };
  const chosenFor = (key: string): UploadVisibility =>
    typeof visibility === "function" ? visibility(key) : visibility;
  const run: Run = { kept: 0, over: false, spent: 0n, stopped: false };
  const prices = new Map<string, bigint>();
  const pricedPrivate = new Set<string>();
  const probed = new Set<string>();
  const onAbort = (): void => {
    if (run.unagreed) cancelUpload(run.unagreed);
  };
  const failed = (key: string, text: string): void => {
    end.failed += 1;
    onRow(key, { state: "failed", text });
  };
  const notUploaded = (left: readonly BatchItem[], text: string): void => {
    end.notUploaded += left.length;
    left.forEach(({ key }) => onRow(key, { state: "notUploaded", text }));
  };

  const publicAlready = async (
    item: BatchItem,
    job: Job
  ): Promise<BatchRow | undefined> => {
    if (
      !keepsRecord(item) ||
      job.bytes === undefined ||
      job.visibility !== "private" ||
      !probePublic?.(item.key) ||
      syncRecordOf(item.path) ||
      probed.has(item.key)
    ) {
      return undefined;
    }

    const { key } = item;

    probed.add(key);

    const { contentType, file, input, name } = job;
    const hashing = blake3Hex(job.bytes);

    hashing.catch(() => {
      // empty
    });

    const outcome = await uploadToAutonomi(
      input,
      { contentType, name, visibility: "public" },
      {
        confirm: () => Promise.resolve(false),
        onStatus: () => {
          // empty
        },
        signal,
      }
    );

    if (outcome.status !== "uploaded") return undefined;

    onUploaded?.(key, { contentType, size: file.size, uploaded: outcome });

    const kept = await keepUploadedFile(
      { contentType, file, fs: { stat: fs.stat }, hashing, name },
      outcome
    );

    if (kept.state === "kept") run.kept += 1;

    return {
      note:
        kept.state === "failed"
          ? `${PUBLIC_ALREADY_TEXT} ${kept.text}`
          : PUBLIC_ALREADY_TEXT,
      state: "uploaded",
    };
  };

  const uploadOne = async (
    item: BatchItem,
    index: number,
    count: number,
    rest: readonly BatchItem[]
  ): Promise<BatchRow> => {
    const { key } = item;
    const path = item.kind === "os" ? item.path : undefined;
    const phase: BatchPhase = {
      count,
      current: index + 1,
      name: nameOf(item),
      state: "uploading",
    };
    const later = rest.reduce(
      (sum, next) => sum + (prices.get(next.key) ?? 0n),
      0n
    );

    if (
      path !== undefined &&
      uploadsSnapshot().current.some((upload) => upload.path === path)
    ) {
      return { state: "notUploaded", text: UPLOADING_ELSEWHERE_TEXT };
    }

    onPhase(phase);
    onRow(key, { state: "uploading", text: PREPARING_TEXT });

    const job = await readJob(fs, item, chosenFor(key));

    if ("text" in job) return { state: "failed", text: job.text };
    if (keepsRecord(item) && isUpToDate(item.path, job.file)) {
      return { state: "notUploaded", text: UP_TO_DATE_TEXT };
    }

    const free = await publicAlready(item, job);

    if (free) return free;

    let agreedHere = 0n;
    const hashing =
      keepsRecord(item) && job.bytes ? blake3Hex(job.bytes) : undefined;

    hashing?.catch(() => {
      // empty
    });

    const confirm = async (cost: UploadCost): Promise<boolean> => {
      if (signal.aborted || run.stopped) return false;

      const price = BigInt(cost.atto);
      const total = run.spent + agreedHere + price + later;

      if (run.agreed === undefined || total * 10n > run.agreed * 11n) {
        onPhase({ state: "asking" });

        const yes = await ask(
          run.agreed === undefined
            ? {
                cost,
                kind: "one",
                name: job.name,
                visibility: job.visibility,
              }
            : {
                agreed: run.agreed.toString(),
                count: count - index,
                kind: "more",
                left: (price + later).toString(),
                privateCount:
                  (job.visibility === "private" ? 1 : 0) +
                  rest.filter((next) => pricedPrivate.has(next.key)).length,
                total: total.toString(),
              }
        );

        if (!yes || signal.aborted) {
          run.stopped = true;
          return false;
        }

        run.agreed = total;
        onPhase(phase);
      }

      agreedHere += price;
      run.unagreed = undefined;

      return true;
    };
    const { contentType, file, input, name, visibility: goesUp } = job;
    let keeping: Promise<UploadedFileKept> | undefined;
    const tracked = uploadTracked(
      input,
      { contentType, name, path, visibility: goesUp },
      source,
      {
        confirm,
        onStatus: (text) => onRow(key, { state: "uploading", text }),
      },
      {
        onUploaded: (uploaded) => {
          onUploaded?.(key, { contentType, size: file.size, uploaded });
          if (!hashing) return;

          keeping = keepUploadedFile(
            { contentType, file, fs: { stat: fs.stat }, hashing, name },
            uploaded
          );
          keeping.then((kept) => {
            if (kept.state === "failed") {
              onRow(key, { note: kept.text, state: "uploaded" });
            } else if (run.over) {
              backUpAfterUploads();
            } else {
              run.kept += 1;
            }
          });
        },
      }
    );

    run.unagreed = tracked.id;

    const outcome = await tracked.outcome;

    run.unagreed = undefined;

    if (outcome.status === "uploaded") {
      run.spent += agreedHere;

      const kept = await keeping;

      return kept?.state === "failed"
        ? { note: kept.text, state: "uploaded" }
        : { state: "uploaded" };
    }

    if (outcome.retained) {
      run.spent += agreedHere;

      return {
        state: "retained",
        text:
          outcome.status === "failed"
            ? `${outcome.text} ${RESUME_IN_UPLOADS_TEXT}`
            : RESUME_IN_UPLOADS_TEXT,
      };
    }

    return outcome.status === "failed"
      ? { state: "failed", text: outcome.text }
      : { state: "notUploaded", text: DECLINED_TEXT };
  };

  if (items.length === 0) return end;

  if (!autonomiAllowed()) {
    notUploaded(items, AUTONOMI_OFF_TEXT);

    return { ...end, text: AUTONOMI_OFF_TEXT };
  }

  if (!getCurrentUser()) {
    onPhase({ state: "connecting" });

    try {
      await connectWallet("payment");
    } catch (error) {
      return { ...end, text: connectFailureText(error) };
    }
  }

  if (signal.aborted) return { ...end, text: CANCELLED_TEXT };

  signal.addEventListener("abort", onAbort);

  try {
    if (items.length > 1) {
      let total = 0n;

      onPhase({ count: items.length, priced: 0, state: "pricing", total: "0" });

      for (const [index, item] of items.entries()) {
        const { key } = item;

        if (signal.aborted) {
          notUploaded(items.slice(index), NOT_STARTED_TEXT);
          return { ...end, text: CANCELLED_TEXT };
        }

        onRow(key, { state: "pricing" });

        // eslint-disable-next-line no-await-in-loop
        const job = await readJob(fs, item, chosenFor(key));
        // eslint-disable-next-line no-await-in-loop
        const free = "text" in job ? undefined : await publicAlready(item, job);

        let price: Awaited<ReturnType<typeof priceOf>> | BatchRow;

        if (free) {
          price = free;
        } else if ("text" in job) {
          price = job;
        } else {
          // eslint-disable-next-line no-await-in-loop
          price = await priceOf(job, signal);
        }

        if ("state" in price) {
          end.uploaded += 1;
          onRow(key, price);
        } else if ("cost" in price) {
          prices.set(key, BigInt(price.cost.atto));
          if ("visibility" in job && job.visibility === "private") {
            pricedPrivate.add(key);
          }
          total += BigInt(price.cost.atto);
          onRow(key, { cost: price.cost, state: "priced" });
          onPhase({
            count: items.length,
            priced: prices.size,
            state: "pricing",
            total: total.toString(),
          });
        } else if ("text" in price) {
          failed(key, price.text);
        } else {
          notUploaded(items.slice(index), NOT_STARTED_TEXT);
          return { ...end, text: CANCELLED_TEXT };
        }
      }

      if (prices.size === 0) {
        return end.uploaded > 0 ? end : { ...end, text: NOTHING_PRICED_TEXT };
      }

      onPhase({ state: "asking" });

      const yes = await ask({
        count: prices.size,
        kind: "all",
        privateCount: pricedPrivate.size,
        total: total.toString(),
      });

      if (!yes || signal.aborted) {
        notUploaded(
          items.filter(({ key }) => prices.has(key)),
          DECLINED_TEXT
        );
        return { ...end, text: CANCELLED_TEXT };
      }

      run.agreed = total;
    }

    const toUpload =
      items.length > 1 ? items.filter(({ key }) => prices.has(key)) : items;

    for (const [index, item] of toUpload.entries()) {
      if (signal.aborted || run.stopped) {
        notUploaded(toUpload.slice(index), NOT_STARTED_TEXT);
        break;
      }

      // eslint-disable-next-line no-await-in-loop
      const row = await uploadOne(
        item,
        index,
        toUpload.length,
        toUpload.slice(index + 1)
      );

      onRow(item.key, row);
      if (row.state === "uploaded") end.uploaded += 1;
      else if (row.state === "retained") end.retained += 1;
      else if (row.state === "failed") end.failed += 1;
      else if (row.state === "notUploaded") end.notUploaded += 1;
    }

    if (signal.aborted || run.stopped) {
      end.text =
        end.uploaded + end.retained === 0 ? CANCELLED_TEXT : STOPPED_TEXT;
    }

    return end;
  } finally {
    signal.removeEventListener("abort", onAbort);
    run.over = true;
    if (backUpAfter && run.kept > 0) backUpAfterUploads();
  }
};
