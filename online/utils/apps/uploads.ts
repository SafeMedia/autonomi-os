import { basename, dirname } from "path";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { type UploadedFile } from "utils/apps/uploadedFile";
import { HOME } from "utils/constants";


type UploadRecovery = AntSdk.UploadRecovery;

export type UploadStage =
  "paying" | "preparing" | "quoting" | "uploading" | "verifying";

export type UploadState =
  | "awaitingConfirmation"
  | "cancelled"
  | "failed"
  | "retained"
  | "uploaded"
  | UploadStage;

export type UploadOutcome =
  | { retained?: UploadRecovery; status: "cancelled" }
  | { retained?: UploadRecovery; status: "failed"; text: string }
  | ({ status: "uploaded" } & UploadedFile);

export type UploadItem = {
  address?: string;
  answerable?: true;
  batch?: { count: number; id: string; index: number };
  cancellable: boolean;
  cost?: { atto: string; text: string };
  failure?: string;
  finishedAt?: number;
  id: string;
  left?: true;
  name: string;
  path?: string;
  private?: boolean;
  progress?: { done: number; total: number };
  size: number;
  source: string;
  startedAt: number;
  state: UploadState;
  statusText: string;
};

export type UploadsSnapshot = {
  current: readonly UploadItem[];
  earlier: readonly UploadItem[];
  historyBroken: boolean;
  interrupted: boolean;
};

export type UploadOwner = {
  onDiscard?: () => void;
  resume: () => void;
};

export type UploadsStorage = {
  exists: (path: string) => Promise<boolean>;
  mkdirRecursive: (path: string) => Promise<void>;
  readFile: (path: string) => Promise<Buffer>;
  updateFolder: (folder: string, newFile?: string) => Promise<void>;
  writeFile: (
    path: string,
    data: Buffer | string,
    overwrite?: boolean
  ) => Promise<boolean>;
};

export type UploadDetails = Pick<
  UploadItem,
  "batch" | "name" | "path" | "private" | "size" | "source"
>;

export type UploadPatch = Partial<
  Pick<
    UploadItem,
    "cancellable" | "cost" | "name" | "progress" | "size" | "statusText"
  >
> & { state?: "awaitingConfirmation" | UploadStage };

export const AUTONOMI_UPLOADS_RECORD = `${HOME}/Documents/Autonomi uploads.md`;
export const AUTONOMI_UPLOADS_HISTORY = `${HOME}/Documents/Autonomi uploads.json`;
export const AUTONOMI_UPLOADS_HISTORY_ASIDE = `${AUTONOMI_UPLOADS_HISTORY}.bad`;
export const MAX_UPLOADS_HISTORY = 10_000;
export const WIDGET_ROWS = 5;
export const FINISHED_SHOWN_MS = 8000;
export const UPLOADS_UNDER_WAY_KEY = "autonomi-os-uploads-under-way";
export const UPLOADS_INTERRUPTED_KEY = "autonomi-os-uploads-interrupted";

export const UPLOAD_STARTING_TEXT = "Preparing the upload…";
export const UPLOAD_RESUMING_TEXT = "Resuming the upload…";
export const UPLOADED_TEXT = "Uploaded.";
export const UPLOAD_CANCELLED_TEXT = "Cancelled. Nothing was paid.";
export const UPLOAD_STOPPED_PAID_TEXT =
  "Stopped after the payment went out: Resume finishes it with that payment.";
export const UPLOAD_RESUME_PAID_TEXT =
  "The payment went out: Resume tries again with it.";
export const UPLOAD_DISCARDED_TEXT =
  "Discarded after the payment went out; the payment is not refunded.";
export const LEFT_UPLOAD_DISCARDED_TEXT =
  "Discarded; a payment that went out for it is not refunded.";
export const UPLOADS_INTERRUPTED_TEXT =
  "An upload was in progress when the page was reloaded; check the Autonomi uploads.md record.";
export const UPLOADS_HISTORY_BROKEN_TEXT =
  "Autonomi uploads.json is not a list of uploads, so this list is not saved to it. A copy of it is kept beside it, in a .bad file.";

const UPLOADS_RECORD_HEADING = "# Autonomi uploads\n\n";
const ACTIVE_STATES: ReadonlySet<UploadState> = new Set([
  "awaitingConfirmation",
  "paying",
  "preparing",
  "quoting",
  "uploading",
  "verifying",
]);
const FINISHED_STATES: ReadonlySet<unknown> = new Set([
  "cancelled",
  "failed",
  "uploaded",
]);
const ADDRESS = /^[\da-f]{64}$/;
const MAX_PATH_LENGTH = 4096;
const ATTOS = /^\d{1,40}$/;
const FILES_LOCK = "autonomi-os-uploads-files";
const MAX_ASIDE = 20;

type Live = {
  answer?: (pay: boolean) => void;
  controller?: AbortController;
  onDiscard?: (id: string) => void;
  owner?: UploadOwner;
  recovery?: UploadRecovery;
  resumeHere?: (id: string) => void;
};

const NO_UPLOADS: UploadsSnapshot = {
  current: [],
  earlier: [],
  historyBroken: false,
  interrupted: false,
};

let snapshot = NO_UPLOADS;
const listeners = new Set<() => void>();
const lives = new Map<string, Live>();
let storage: undefined | UploadsStorage;
const pendingAdds = new Map<string, UploadItem>();
const pendingDrops = new Set<string>();
let pendingClears = 0;
let pendingNewFiles = 0;
let keptAside: string | undefined;
let markerRead = false;
let underWay = false;
let writes: Promise<unknown> = Promise.resolve();
let lastId = 0;

export const isActiveUpload = ({ state }: UploadItem): boolean =>
  ACTIVE_STATES.has(state);

export const isRetainedUpload = ({
  name,
  path,
  size,
}: Pick<UploadItem, "name" | "path" | "size">): boolean =>
  snapshot.current.some(
    (item) =>
      item.state === "retained" &&
      ((path !== undefined && item.path === path) ||
        (item.name === name && item.size === size))
  );

const noteUnderWay = (now: boolean): void => {
  if (now === underWay) return;

  underWay = now;

  try {
    if (now) sessionStorage.setItem(UPLOADS_UNDER_WAY_KEY, "true");
    else sessionStorage.removeItem(UPLOADS_UNDER_WAY_KEY);
  } catch {
    // empty
  }
};

const publish = (next: Partial<UploadsSnapshot>): void => {
  snapshot = { ...snapshot, ...next };
  noteUnderWay(snapshot.current.length > 0);
  listeners.forEach((listener) => listener());
};

const readMarkerOnce = (): void => {
  if (markerRead) return;

  markerRead = true;

  let interrupted = false;

  try {
    if (sessionStorage.getItem(UPLOADS_UNDER_WAY_KEY)) {
      sessionStorage.removeItem(UPLOADS_UNDER_WAY_KEY);
      sessionStorage.setItem(UPLOADS_INTERRUPTED_KEY, "true");
    }

    interrupted = sessionStorage.getItem(UPLOADS_INTERRUPTED_KEY) === "true";
  } catch {
    // empty
  }

  if (interrupted) publish({ interrupted });
};

const locked = <T>(task: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && "locks" in navigator
    ? navigator.locks.request(FILES_LOCK, task)
    : task();

const queued = <T>(task: () => Promise<T>): Promise<T> => {
  const run = writes.then(
    () => locked(task),
    () => locked(task)
  );

  writes = run.catch(() => {
    // empty
  });

  return run;
};

const findCurrent = (id: string): undefined | UploadItem =>
  snapshot.current.find((item) => item.id === id);

const replaceCurrent = (next: UploadItem): void =>
  publish({
    current: snapshot.current.map((item) =>
      item.id === next.id ? next : item
    ),
  });

const withFinished = (item: UploadItem): readonly UploadItem[] =>
  [item, ...snapshot.earlier].slice(0, MAX_UPLOADS_HISTORY);

const withoutCurrent = (id: string): readonly UploadItem[] =>
  snapshot.current.filter((item) => item.id !== id);

const ASCII_PUNCTUATION = new Set(
  `${String.raw`!"#$%&'()*+,-./:;<=>?@[\]^_`}\`{|}~`
);
const AS_ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};
const CONTROL = /\p{Cc}/u;

export const markdownPlainText = (text: string): string =>
  [...text]
    .map((character) => {
      if (CONTROL.test(character)) return " ";
      if (!ASCII_PUNCTUATION.has(character)) return character;

      return AS_ENTITIES[character] ?? `\\${character}`;
    })
    .join("");

export const PRIVATE_UPLOAD_WORD = "private";

export const uploadRecordText = (
  record: string,
  date: Date,
  address: string,
  name: string
): string => {
  const line = `- ${date.toISOString().slice(0, 19)}Z ${address} ${markdownPlainText(name)}\n`;

  if (!record) return `${UPLOADS_RECORD_HEADING}${line}`;

  return `${record}${record.endsWith("\n") ? "" : "\n"}${line}`;
};

const historyText = (items: readonly UploadItem[]): string => {
  const lines = [...items]
    .reverse()
    .map(({ cancellable, progress, ...entry }) => JSON.stringify(entry));

  return lines.length > 0 ? `[\n${lines.join(",\n")}\n]\n` : "[]\n";
};

const isText = (value: unknown): value is string => typeof value === "string";

const isPath = (value: unknown): value is string =>
  isText(value) &&
  value.startsWith("/") &&
  value.length <= MAX_PATH_LENGTH &&
  !value.includes("\0");

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const MAX_TIME = 8.64e15;

const isMoment = (value: unknown): value is number =>
  isTime(value) && value <= MAX_TIME;

const historyItem = (value: unknown): undefined | UploadItem => {
  if (typeof value !== "object" || value === null) return undefined;

  const {
    address,
    cost,
    failure,
    finishedAt,
    id,
    name,
    path,
    private: isPrivate,
    size,
    source,
    startedAt,
    state,
    statusText,
  } = value as Partial<Record<keyof UploadItem, unknown>>;
  const { atto, text } = (
    typeof cost === "object" && cost !== null ? cost : {}
  ) as Partial<Record<"atto" | "text", unknown>>;
  const validCost = isText(atto) && ATTOS.test(atto) && isText(text);

  if (
    !isText(id) ||
    !id ||
    !isText(name) ||
    !isText(source) ||
    !isText(statusText) ||
    !isTime(size) ||
    !isMoment(startedAt) ||
    !isMoment(finishedAt) ||
    !FINISHED_STATES.has(state) ||
    (address !== undefined && !(isText(address) && ADDRESS.test(address))) ||
    (isPrivate !== undefined && typeof isPrivate !== "boolean") ||
    (state === "uploaded" &&
      (address === undefined) === (isPrivate !== true)) ||
    (failure !== undefined && !isText(failure)) ||
    (path !== undefined && !isPath(path)) ||
    (cost !== undefined && !validCost)
  ) {
    return undefined;
  }

  return {
    ...(isText(address) && { address }),
    cancellable: false,
    ...(isPrivate === true && { private: true }),
    ...(validCost && { cost: { atto, text } }),
    ...(isText(failure) && { failure }),
    finishedAt,
    id,
    name,
    ...(isPath(path) && { path }),
    size,
    source,
    startedAt,
    state: state as UploadState,
    statusText,
  };
};

const parseHistory = (text: string): undefined | UploadItem[] => {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }

  if (!Array.isArray(value)) return undefined;

  return value
    .map(historyItem)
    .filter((item): item is UploadItem => item !== undefined)
    .reverse();
};

const noteNewFile = (fs: UploadsStorage, path: string): void => {
  fs.updateFolder(dirname(path), basename(path)).catch(() => {
    // empty
  });
};

const writeDocument = async (
  fs: UploadsStorage,
  path: string,
  text: string,
  existed: boolean
): Promise<void> => {
  const folder = dirname(path);

  if (!existed && !(await fs.exists(folder))) await fs.mkdirRecursive(folder);
  await fs.writeFile(path, Buffer.from(text), true);
  if (!existed) noteNewFile(fs, path);
};

const recordUpload = async ({
  address,
  finishedAt,
  name,
  private: isPrivate,
}: UploadItem): Promise<boolean> => {
  const fs = storage;

  if (!fs || (!address && !isPrivate)) return false;

  try {
    const existed = await fs.exists(AUTONOMI_UPLOADS_RECORD);
    const record = existed
      ? (await fs.readFile(AUTONOMI_UPLOADS_RECORD)).toString()
      : "";

    await writeDocument(
      fs,
      AUTONOMI_UPLOADS_RECORD,
      uploadRecordText(
        record,
        new Date(finishedAt ?? Date.now()),
        address ?? PRIVATE_UPLOAD_WORD,
        name
      ),
      existed
    );

    return true;
  } catch {
    return false;
  }
};

type HistoryFile = {
  existed: boolean;
  items?: UploadItem[];
  text: string;
};

const readHistoryFile = async (fs: UploadsStorage): Promise<HistoryFile> => {
  const existed = await fs.exists(AUTONOMI_UPLOADS_HISTORY);

  if (!existed) return { existed, items: [], text: "" };

  const text = (await fs.readFile(AUTONOMI_UPLOADS_HISTORY)).toString();

  return { existed, items: parseHistory(text), text };
};

const keepAside = async (
  fs: UploadsStorage,
  text: string
): Promise<boolean> => {
  if (keptAside === text) return true;

  try {
    for (let copy = 1; copy <= MAX_ASIDE; copy += 1) {
      const path =
        copy === 1
          ? AUTONOMI_UPLOADS_HISTORY_ASIDE
          : `${AUTONOMI_UPLOADS_HISTORY}.${copy}.bad`;

      // eslint-disable-next-line no-await-in-loop
      if (!(await fs.exists(path))) {
        // eslint-disable-next-line no-await-in-loop
        await fs.writeFile(path, Buffer.from(text), false);
        noteNewFile(fs, path);
        keptAside = text;

        return true;
      }

      // eslint-disable-next-line no-await-in-loop
      if ((await fs.readFile(path)).toString() === text) {
        keptAside = text;

        return true;
      }
    }
  } catch {
    // empty
  }

  return false;
};

const hasPending = (): boolean =>
  pendingAdds.size > 0 ||
  pendingDrops.size > 0 ||
  pendingClears > 0 ||
  pendingNewFiles > 0;

const withPending = (kept: readonly UploadItem[]): UploadItem[] =>
  [
    ...[...pendingAdds.values()].reverse(),
    ...(pendingClears > 0
      ? []
      : kept.filter(({ id }) => !pendingAdds.has(id) && !pendingDrops.has(id))),
  ]
    .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
    .slice(0, MAX_UPLOADS_HISTORY);

const saveHistory = async (): Promise<void> => {
  const fs = storage;

  if (!fs || !hasPending()) return;

  let file: HistoryFile;

  try {
    file = await readHistoryFile(fs);
  } catch {
    return;
  }

  if (!file.items) {
    const aside = await keepAside(fs, file.text);

    if (!snapshot.historyBroken) publish({ historyBroken: true });
    if ((pendingClears === 0 && pendingNewFiles === 0) || !aside) return;
  }

  const adds = [...pendingAdds];
  const drops = [...pendingDrops];
  const clears = pendingClears;
  const newFiles = pendingNewFiles;
  const next = withPending(file.items ?? []);

  try {
    await writeDocument(
      fs,
      AUTONOMI_UPLOADS_HISTORY,
      historyText(next),
      file.existed
    );
  } catch {
    return;
  }

  adds.forEach(([id, item]) => {
    if (pendingAdds.get(id) === item) pendingAdds.delete(id);
  });
  drops.forEach((id) => pendingDrops.delete(id));
  pendingClears -= clears;
  pendingNewFiles -= newFiles;
  publish({ earlier: withPending(next), historyBroken: false });
};

export const subscribeUploads = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const uploadsSnapshot = (): UploadsSnapshot => snapshot;

export const serverUploadsSnapshot = (): UploadsSnapshot => NO_UPLOADS;

export const setUploadsStorage = (next?: UploadsStorage): void => {
  storage = next;
};

export const loadUploadsHistory = (): Promise<void> => {
  readMarkerOnce();

  const fs = storage;

  if (!fs) return Promise.resolve();

  return queued(async () => {
    let file: HistoryFile;

    try {
      file = await readHistoryFile(fs);
    } catch {
      return;
    }

    if (!file.items) {
      await keepAside(fs, file.text);
      publish({ earlier: withPending([]), historyBroken: true });

      return;
    }

    publish({ earlier: withPending(file.items), historyBroken: false });
    await saveHistory();
  });
};

export const startTrackedUpload = (
  { batch, name, path, size, source }: UploadDetails,
  {
    onDiscard,
    resume,
  }: { onDiscard?: (id: string) => void; resume?: (id: string) => void } = {}
): { id: string; signal: AbortSignal } => {
  readMarkerOnce();

  const controller = new AbortController();
  const startedAt = Date.now();
  const id = [
    startedAt.toString(36),
    (lastId += 1).toString(36),
    Math.random().toString(36).slice(2, 8),
  ].join("-");

  lives.set(id, { controller, onDiscard, resumeHere: resume });
  publish({
    current: [
      {
        ...(batch !== undefined && { batch }),
        cancellable: true,
        id,
        name,
        ...(path !== undefined && { path }),
        size,
        source,
        startedAt,
        state: "preparing",
        statusText: UPLOAD_STARTING_TEXT,
      },
      ...snapshot.current,
    ],
  });

  return { id, signal: controller.signal };
};

export const updateUpload = (id: string, patch: UploadPatch): void => {
  const item = findCurrent(id);

  if (item) replaceCurrent({ ...item, ...patch });
};

type RowAnswer = { pay: boolean };

export const paidOnRow = (answered: AbortSignal): boolean =>
  answered.aborted && (answered.reason as Partial<RowAnswer>)?.pay === true;

const offerAnswer = (
  ids: readonly string[],
  answer?: (pay: boolean) => void
): void => {
  let changed = false;
  const current = snapshot.current.map((item) => {
    const live = ids.includes(item.id) ? lives.get(item.id) : undefined;

    if (!live) return item;

    live.answer = answer;
    changed = true;

    if (answer) return { ...item, answerable: true as const };

    const { answerable, ...rest } = item;

    return rest;
  });

  if (changed) publish({ current });
};

export const askUploadPrice = async (
  ids: readonly string[],
  ask: (answered: AbortSignal) => Promise<boolean>
): Promise<boolean> => {
  const answered = new AbortController();
  const onRow = new Promise<boolean>((resolve) => {
    offerAnswer(ids, (pay) => {
      offerAnswer(ids);
      resolve(pay);
      answered.abort({ pay } satisfies RowAnswer);
    });
  });

  try {
    let asked = false;

    try {
      asked = await Promise.race([ask(answered.signal), onRow]);
    } catch (error) {
      if (!answered.signal.aborted) throw error;
    }

    return answered.signal.aborted ? paidOnRow(answered.signal) : asked;
  } finally {
    offerAnswer(ids);
  }
};

export const answerUpload = (id: string, pay: boolean): void => {
  const item = findCurrent(id);

  if (item?.answerable && item.state === "awaitingConfirmation") {
    lives.get(id)?.answer?.(pay);
  }
};

export const cancelUpload = (id: string): void => {
  const item = findCurrent(id);
  const controller = lives.get(id)?.controller;

  if (!item?.cancellable || !controller) return;

  replaceCurrent({ ...item, cancellable: false });
  controller.abort();
};

export const finishUpload = async (
  id: string,
  outcome: UploadOutcome
): Promise<boolean> => {
  const item = findCurrent(id);
  const live = lives.get(id);

  if (!item || !live) return false;

  live.controller = undefined;

  const failure = outcome.status === "failed" ? outcome.text : undefined;

  if (outcome.status !== "uploaded" && outcome.retained) {
    live.recovery = outcome.retained;
    replaceCurrent({
      ...item,
      cancellable: false,
      failure,
      state: "retained",
      statusText: failure
        ? `${failure} ${UPLOAD_RESUME_PAID_TEXT}`
        : UPLOAD_STOPPED_PAID_TEXT,
    });

    return false;
  }

  lives.delete(id);

  const { answerable, batch, left, progress, ...rest } = item;
  const finished: UploadItem = {
    ...rest,
    cancellable: false,
    failure,
    finishedAt: Date.now(),
    ...(outcome.status === "uploaded"
      ? {
          ...(outcome.dataMap === undefined
            ? { address: outcome.address }
            : { private: true }),
          state: "uploaded",
          statusText: UPLOADED_TEXT,
        }
      : {
          cost: undefined,
          state: outcome.status,
          statusText: failure ?? UPLOAD_CANCELLED_TEXT,
        }),
  };

  pendingAdds.set(id, finished);
  publish({ current: withoutCurrent(id), earlier: withFinished(finished) });

  const recorded =
    outcome.status === "uploaded" &&
    (await queued(() => recordUpload(finished)));

  await queued(saveHistory);

  return recorded;
};

export const setUploadOwner = (id: string, owner?: UploadOwner): void => {
  const live = lives.get(id);

  if (live) live.owner = owner;
};

export const resumeUpload = (id: string): void => {
  const live = lives.get(id);

  if (findCurrent(id)?.state !== "retained" || !live?.recovery) return;

  if (live.owner) live.owner.resume();
  else live.resumeHere?.(id);
};

export const restoreLeftUpload = (
  item: Pick<
    UploadItem,
    | "batch"
    | "cost"
    | "id"
    | "name"
    | "path"
    | "size"
    | "source"
    | "startedAt"
    | "statusText"
  >,
  {
    onDiscard,
    resumeHere,
  }: {
    onDiscard?: (id: string) => void;
    resumeHere?: (id: string) => void;
  } = {}
): void => {
  readMarkerOnce();

  if (findCurrent(item.id)) return;

  lives.set(item.id, { onDiscard, resumeHere });
  publish({
    current: [
      ...snapshot.current,
      {
        ...item,
        cancellable: false,
        left: true,
        state: "retained",
      },
    ],
  });
};

export const restartLeftUpload = (
  id: string
): { signal: AbortSignal } | undefined => {
  const item = findCurrent(id);
  const live = lives.get(id);

  if (!item?.left || item.state !== "retained" || !live) return undefined;

  const controller = new AbortController();
  const { failure, left, progress, ...rest } = item;

  live.controller = controller;
  replaceCurrent({
    ...rest,
    cancellable: true,
    state: "preparing",
    statusText: UPLOAD_RESUMING_TEXT,
  });

  return { signal: controller.signal };
};

export const leaveUploadAgain = (id: string, statusText: string): void => {
  const item = findCurrent(id);
  const live = lives.get(id);

  if (!item || !live) return;

  live.controller = undefined;

  const { failure, progress, ...rest } = item;

  replaceCurrent({
    ...rest,
    cancellable: false,
    left: true,
    state: "retained",
    statusText,
  });
};

export const restartUpload = (
  id: string
): { recovery: UploadRecovery; signal: AbortSignal } | undefined => {
  const item = findCurrent(id);
  const live = lives.get(id);
  const recovery = live?.recovery;

  if (item?.state !== "retained" || !live || !recovery) return undefined;

  const controller = new AbortController();
  const { failure, progress, ...rest } = item;

  live.controller = controller;
  live.owner = undefined;
  live.recovery = undefined;
  replaceCurrent({
    ...rest,
    cancellable: true,
    state: "preparing",
    statusText: UPLOAD_RESUMING_TEXT,
  });

  return { recovery, signal: controller.signal };
};

export const discardUpload = (id: string): void => {
  const item = findCurrent(id);
  const live = lives.get(id);

  if (item?.state !== "retained" || !live || (!live.recovery && !item.left)) {
    return;
  }

  lives.delete(id);
  live.recovery?.discard().catch(() => {
    // empty
  });

  const { failure, left, progress, ...rest } = item;
  const discarded: UploadItem = {
    ...rest,
    finishedAt: Date.now(),
    state: "cancelled",
    statusText: left ? LEFT_UPLOAD_DISCARDED_TEXT : UPLOAD_DISCARDED_TEXT,
  };

  pendingAdds.set(id, discarded);
  publish({ current: withoutCurrent(id), earlier: withFinished(discarded) });
  queued(saveHistory);
  live.onDiscard?.(id);
  live.owner?.onDiscard?.();
};

export const removeUpload = (id: string): Promise<void> => {
  pendingAdds.delete(id);
  pendingDrops.add(id);
  publish({ earlier: snapshot.earlier.filter((item) => item.id !== id) });

  return queued(saveHistory);
};

export const clearUploadsHistory = (): Promise<void> => {
  pendingAdds.clear();
  pendingDrops.clear();
  pendingClears += 1;
  publish({ earlier: [] });

  return queued(saveHistory);
};

export const startNewUploadsHistory = (): Promise<void> => {
  pendingNewFiles += 1;

  return queued(saveHistory);
};

export const dismissUploadsInterrupted = (): void => {
  try {
    sessionStorage.removeItem(UPLOADS_INTERRUPTED_KEY);
  } catch {
    // empty
  }

  if (snapshot.interrupted) publish({ interrupted: false });
};

const finishedLately = (
  earlier: readonly UploadItem[],
  now: number,
  since = now
): UploadItem[] => {
  const lately: UploadItem[] = [];

  for (const item of earlier) {
    const finishedAt = item.finishedAt ?? 0;

    if (since - finishedAt >= FINISHED_SHOWN_MS) break;
    if (finishedAt <= now) lately.push(item);
  }

  return lately;
};

export type UploadGroup = {
  item: UploadItem;
  items: readonly UploadItem[];
};

export const groupUploads = (items: readonly UploadItem[]): UploadGroup[] => {
  const gathered: UploadItem[][] = [];
  const batches = new Map<string, UploadItem[]>();

  for (const item of items) {
    const batchId = item.batch?.id;
    const members = batchId === undefined ? undefined : batches.get(batchId);

    if (members) {
      members.push(item);
    } else {
      const group = [item];

      if (batchId !== undefined) batches.set(batchId, group);
      gathered.push(group);
    }
  }

  return gathered.map((members) => {
    const sorted = members.sort(
      (a, b) => (a.batch?.index ?? 0) - (b.batch?.index ?? 0)
    );

    return { item: sorted[0], items: sorted };
  });
};

export const widgetSelection = (
  { current, earlier }: UploadsSnapshot,
  now: number,
  heldSince?: number
): { more: number; rows: UploadGroup[]; total: number } => {
  const shown = groupUploads(
    [...current, ...finishedLately(earlier, now, heldSince ?? now)].sort(
      (a, b) => b.startedAt - a.startedAt
    )
  );

  return {
    more: Math.max(0, shown.length - WIDGET_ROWS),
    rows: shown.slice(0, WIDGET_ROWS),
    total: shown.length,
  };
};

export const nextWidgetChange = (
  { earlier }: UploadsSnapshot,
  now: number
): number | undefined => {
  const lately = finishedLately(earlier, now);

  return lately.length > 0
    ? Math.min(
        ...lately.map(({ finishedAt = 0 }) => finishedAt + FINISHED_SHOWN_MS)
      )
    : undefined;
};

export const resetUploads = (): void => {
  lives.clear();
  storage = undefined;
  pendingAdds.clear();
  pendingDrops.clear();
  pendingClears = 0;
  pendingNewFiles = 0;
  keptAside = undefined;
  markerRead = false;
  underWay = false;
  writes = Promise.resolve();
  snapshot = NO_UPLOADS;
  listeners.forEach((listener) => listener());
};
