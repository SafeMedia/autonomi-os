import { basename, dirname, join } from "path";
import {
  toUploadedFile,
  type UploadedFile,
  uploadKeyOf,
} from "utils/apps/uploadedFile";
import { type UploadsStorage } from "utils/apps/uploads";
import { HOME } from "utils/constants";


export type SyncRecord = UploadedFile & {
  blake3: string;
  contentType: string;
  mtimeMs: number;
  name: string;
  path: string;
  size: number;
  uploadedAt: number;
};

export type SyncSnapshot = {
  loaded: boolean;
  records: ReadonlyMap<string, SyncRecord>;
};

export type SyncStorage = UploadsStorage;

export const AUTONOMI_SYNC_RECORDS = `${HOME}/Documents/Autonomi sync.json`;
export const AUTONOMI_SYNC_RECORDS_ASIDE = `${AUTONOMI_SYNC_RECORDS}.bad`;
export const MAX_SYNC_RECORDS = 10_000;

const RECORDS_LOCK = "autonomi-os-sync-records";
const MAX_ASIDE = 20;
const MAX_TEXT_LENGTH = 4096;
const MAX_TIME = 8.64e15;
const HEX_64 = /^[\da-f]{64}$/;
const RECORD_FIELDS: (keyof SyncRecord)[] = [
  "path",
  "address",
  "dataMap",
  "blake3",
  "size",
  "mtimeMs",
  "uploadedAt",
  "contentType",
  "name",
];

export type SeenBytes = Pick<SyncRecord, "blake3" | "mtimeMs" | "size">;

export type HeldBytes = Pick<SyncRecord, "blake3" | "size">;

export type SyncStat = (path: string) => Promise<{
  isDirectory: () => boolean;
  mtimeMs: number;
  size: number;
}>;

type SyncChange =
  | {
      blake3: string;
      kind: "seen";
      mtimeMs: number;
      path: string;
      size: number;
    }
  | { from: string; kind: "move"; seen?: SeenBytes; to: string }
  | { kind: "clear" }
  | { kind: "forget"; path: string; upload: string }
  | { kind: "remove"; path: string }
  | { kind: "set"; record: SyncRecord };

const NO_RECORDS: SyncSnapshot = { loaded: false, records: new Map() };

let snapshot = NO_RECORDS;
const listeners = new Set<() => void>();
let storage: SyncStorage | undefined;
const pending: SyncChange[] = [];
let keptAside: string | undefined;
let writes: Promise<unknown> = Promise.resolve();
let nextWrite: Promise<boolean> | undefined;

export const syncPath = (path: unknown): string | undefined => {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.length > MAX_TEXT_LENGTH ||
    path.includes("\0")
  ) {
    return undefined;
  }

  return join("/", path).replace(/\/+$/, "") || undefined;
};

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_TEXT_LENGTH;

const isHash = (value: unknown): value is string =>
  typeof value === "string" && HEX_64.test(value);

const isMoment = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= MAX_TIME;

const isSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const toSyncRecord = (value: unknown): SyncRecord | undefined => {
  if (typeof value !== "object" || value === null) return undefined;

  const {
    address,
    blake3,
    contentType,
    dataMap,
    mtimeMs,
    name,
    path,
    size,
    uploadedAt,
  } = value as Partial<Record<keyof SyncRecord, unknown>>;
  const where = syncPath(path);
  const uploaded = toUploadedFile({ address, dataMap });

  if (
    !where ||
    !uploaded ||
    !isHash(blake3) ||
    !isText(contentType) ||
    !isMoment(mtimeMs) ||
    !isText(name) ||
    !isSize(size) ||
    !isMoment(uploadedAt)
  ) {
    return undefined;
  }

  return {
    ...uploaded,
    blake3,
    contentType,
    mtimeMs,
    name,
    path: where,
    size,
    uploadedAt,
  };
};

const isAtOrUnder = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

const applyChange = (
  records: Map<string, SyncRecord>,
  change: SyncChange
): void => {
  switch (change.kind) {
    case "clear":
      records.clear();
      break;
    case "move": {
      const { from, seen, to } = change;

      if (from === to) break;

      const moving = [...records.values()].filter(({ path }) =>
        isAtOrUnder(path, from)
      );

      moving.forEach(({ path }) => records.delete(path));
      [...records.keys()]
        .filter((path) => isAtOrUnder(path, to))
        .forEach((path) => records.delete(path));
      moving.forEach((record) => {
        const path =
          record.path === from
            ? to
            : join(to, record.path.slice(from.length + 1));
        const sameBytes =
          record.path === from &&
          seen?.blake3 === record.blake3 &&
          seen.size === record.size;

        records.set(
          path,
          sameBytes
            ? { ...record, mtimeMs: seen.mtimeMs, path }
            : { ...record, path }
        );
      });
      break;
    }
    case "forget": {
      const record = records.get(change.path);

      if (record && uploadKeyOf(record) === change.upload) {
        records.delete(change.path);
      }
      break;
    }
    case "remove":
      [...records.keys()]
        .filter((path) => isAtOrUnder(path, change.path))
        .forEach((path) => records.delete(path));
      break;
    case "seen": {
      const record = records.get(change.path);

      if (record?.blake3 === change.blake3) {
        records.set(change.path, {
          ...record,
          mtimeMs: change.mtimeMs,
          size: change.size,
        });
      }
      break;
    }
    case "set":
      records.set(change.record.path, change.record);
      break;
    default:
      break;
  }
};

const changes = (
  records: ReadonlyMap<string, SyncRecord>,
  change: SyncChange
): boolean => {
  switch (change.kind) {
    case "move":
      return [...records.keys()].some(
        (path) => isAtOrUnder(path, change.from) || isAtOrUnder(path, change.to)
      );
    case "forget": {
      const record = records.get(change.path);

      return record !== undefined && uploadKeyOf(record) === change.upload;
    }
    case "remove":
      return [...records.keys()].some((path) => isAtOrUnder(path, change.path));
    case "seen": {
      const record = records.get(change.path);

      return (
        record?.blake3 === change.blake3 &&
        (record.mtimeMs !== change.mtimeMs || record.size !== change.size)
      );
    }
    default:
      return true;
  }
};

const bounded = (records: Map<string, SyncRecord>): Map<string, SyncRecord> => {
  if (records.size <= MAX_SYNC_RECORDS) return records;

  return new Map(
    [...records.values()]
      .sort((a, b) => b.uploadedAt - a.uploadedAt)
      .slice(0, MAX_SYNC_RECORDS)
      .map((record) => [record.path, record])
  );
};

const withChanges = (
  records: ReadonlyMap<string, SyncRecord>,
  made: readonly SyncChange[]
): Map<string, SyncRecord> => {
  const next = new Map(records);

  made.forEach((change) => applyChange(next, change));

  return bounded(next);
};

const publish = (next: SyncSnapshot): void => {
  snapshot = next;
  listeners.forEach((listener) => listener());
};

const sameRecord = (a: SyncRecord, b: SyncRecord): boolean =>
  RECORD_FIELDS.every((field) => a[field] === b[field]);

const keepShown = (
  records: Map<string, SyncRecord>
): Map<string, SyncRecord> => {
  records.forEach((record, path) => {
    const shown = snapshot.records.get(path);

    if (shown && shown !== record && sameRecord(shown, record)) {
      records.set(path, shown);
    }
  });

  return records;
};

const recordsText = (records: ReadonlyMap<string, SyncRecord>): string => {
  const lines = [...records.values()]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((record) => JSON.stringify(record, RECORD_FIELDS));

  return lines.length > 0 ? `[\n${lines.join(",\n")}\n]\n` : "[]\n";
};

type RecordsFile = {
  damaged: boolean;
  existed: boolean;
  records?: Map<string, SyncRecord>;
  text: string;
};

const parseRecords = (
  text: string
): Pick<RecordsFile, "damaged" | "records"> => {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return { damaged: true };
  }

  if (!Array.isArray(value)) return { damaged: true };

  const records = new Map<string, SyncRecord>();
  let damaged = false;

  value.forEach((entry: unknown) => {
    const record = toSyncRecord(entry);

    if (!record) {
      damaged = true;
      return;
    }

    const had = records.get(record.path);

    if (!had || had.uploadedAt <= record.uploadedAt) {
      records.set(record.path, record);
    }
  });

  return { damaged, records: bounded(records) };
};

const readRecordsFile = async (fs: SyncStorage): Promise<RecordsFile> => {
  const existed = await fs.exists(AUTONOMI_SYNC_RECORDS);

  if (!existed) {
    return { damaged: false, existed, records: new Map(), text: "" };
  }

  const text = (await fs.readFile(AUTONOMI_SYNC_RECORDS)).toString();

  return { existed, text, ...parseRecords(text) };
};

const noteNewFile = (fs: SyncStorage, path: string): void => {
  fs.updateFolder(dirname(path), basename(path)).catch(() => {
    // empty
  });
};

const keepAside = async (fs: SyncStorage, text: string): Promise<boolean> => {
  if (keptAside === text) return true;

  try {
    for (let copy = 1; copy <= MAX_ASIDE; copy += 1) {
      const path =
        copy === 1
          ? AUTONOMI_SYNC_RECORDS_ASIDE
          : `${AUTONOMI_SYNC_RECORDS}.${copy}.bad`;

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

const writeRecordsFile = async (
  fs: SyncStorage,
  text: string,
  existed: boolean
): Promise<void> => {
  const folder = dirname(AUTONOMI_SYNC_RECORDS);

  if (!existed && !(await fs.exists(folder))) await fs.mkdirRecursive(folder);
  if (!(await fs.writeFile(AUTONOMI_SYNC_RECORDS, Buffer.from(text), true))) {
    throw new Error("The records were not written");
  }
  if (!existed) noteNewFile(fs, AUTONOMI_SYNC_RECORDS);
};

const locked = <T>(task: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && "locks" in navigator
    ? navigator.locks.request(RECORDS_LOCK, task)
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

const saveRecords = async (): Promise<boolean> => {
  const fs = storage;

  if (!fs) return false;

  let file: RecordsFile;

  try {
    file = await readRecordsFile(fs);
  } catch {
    return false;
  }

  const made = [...pending];

  if (made.length > 0) {
    if ((file.damaged || !file.records) && !(await keepAside(fs, file.text))) {
      return false;
    }

    const next = withChanges(file.records ?? new Map(), made);

    try {
      await writeRecordsFile(fs, recordsText(next), file.existed);
    } catch {
      return false;
    }

    pending.splice(0, made.length);
    publish({ loaded: true, records: keepShown(withChanges(next, pending)) });

    return true;
  }

  publish({
    loaded: true,
    records: keepShown(withChanges(file.records ?? new Map(), [])),
  });

  return true;
};

const writeChanges = (): Promise<boolean> => {
  if (!nextWrite) {
    const write = queued(() => {
      if (nextWrite === write) nextWrite = undefined;

      return saveRecords();
    });

    nextWrite = write;
  }

  return nextWrite;
};

const makeChange = (change: SyncChange): Promise<boolean> => {
  if (snapshot.loaded && !changes(snapshot.records, change)) {
    return Promise.resolve(true);
  }

  pending.push(change);
  publish({
    loaded: snapshot.loaded,
    records: withChanges(snapshot.records, [change]),
  });

  return writeChanges();
};

export const subscribeSync = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const syncSnapshot = (): SyncSnapshot => snapshot;

export const serverSyncSnapshot = (): SyncSnapshot => NO_RECORDS;

export const whenSyncLoaded = (timeoutMs: number): Promise<boolean> =>
  snapshot.loaded
    ? Promise.resolve(true)
    : new Promise((resolve) => {
        const stops: (() => void)[] = [];
        const end = (): void => {
          stops.forEach((stop) => stop());
          resolve(snapshot.loaded);
        };
        const timer = setTimeout(end, timeoutMs);

        stops.push(
          () => clearTimeout(timer),
          subscribeSync(() => {
            if (snapshot.loaded) end();
          })
        );
      });

export const syncRecordOf = (path: string): SyncRecord | undefined => {
  const key = syncPath(path);

  return key ? snapshot.records.get(key) : undefined;
};

export const setSyncStorage = (next?: SyncStorage): void => {
  storage = next;
};

export const loadSyncRecords = async (): Promise<void> => {
  if (!storage) return;

  try {
    await queued(saveRecords);
  } catch {
    // empty
  }
};

export const recordUploaded = (record: SyncRecord): Promise<boolean> => {
  const valid = toSyncRecord(record);

  return valid
    ? makeChange({ kind: "set", record: valid })
    : Promise.resolve(false);
};

const toSeenBytes = (seen?: SeenBytes): SeenBytes | undefined =>
  seen && isHash(seen.blake3) && isMoment(seen.mtimeMs) && isSize(seen.size)
    ? { blake3: seen.blake3, mtimeMs: seen.mtimeMs, size: seen.size }
    : undefined;

export const moveSyncRecord = (
  from: string,
  to: string,
  seen?: SeenBytes
): Promise<boolean> => {
  const source = syncPath(from);
  const target = syncPath(to);
  const moved = toSeenBytes(seen);

  return source && target
    ? makeChange({
        from: source,
        kind: "move",
        ...(moved && { seen: moved }),
        to: target,
      })
    : Promise.resolve(false);
};

export const copySyncRecord = (
  from: string,
  to: string,
  seen?: SeenBytes
): Promise<boolean> => {
  const record = syncRecordOf(from);
  const target = syncPath(to);

  return record &&
    target &&
    seen?.blake3 === record.blake3 &&
    seen.size === record.size
    ? recordUploaded({ ...record, mtimeMs: seen.mtimeMs, path: target })
    : Promise.resolve(false);
};

export const heldBytesOf = async (
  path: string,
  stat: SyncStat
): Promise<HeldBytes | undefined> => {
  const record = syncRecordOf(path);

  if (!record) return undefined;

  try {
    const stats = await stat(path);

    return !stats.isDirectory() &&
      stats.size === record.size &&
      stats.mtimeMs === record.mtimeMs
      ? { blake3: record.blake3, size: record.size }
      : undefined;
  } catch {
    return undefined;
  }
};

export const seenWithBytes = async (
  held: HeldBytes | undefined,
  path: string,
  stat: SyncStat
): Promise<SeenBytes | undefined> => {
  if (!held) return undefined;

  try {
    const stats = await stat(path);

    return !stats.isDirectory() && stats.size === held.size
      ? { blake3: held.blake3, mtimeMs: stats.mtimeMs, size: stats.size }
      : undefined;
  } catch {
    return undefined;
  }
};

export const removeSyncRecord = (path: string): Promise<boolean> => {
  const target = syncPath(path);

  return target
    ? makeChange({ kind: "remove", path: target })
    : Promise.resolve(false);
};

export const forgetSyncRecord = (
  path: string,
  upload: UploadedFile
): Promise<boolean> => {
  const target = syncPath(path);
  const uploaded = toUploadedFile(upload);

  return target && uploaded
    ? makeChange({
        kind: "forget",
        path: target,
        upload: uploadKeyOf(uploaded),
      })
    : Promise.resolve(false);
};

export const refreshSyncRecord = (
  path: string,
  { blake3, mtimeMs, size }: SeenBytes
): Promise<boolean> => {
  const target = syncPath(path);

  return target && isHash(blake3) && isMoment(mtimeMs) && isSize(size)
    ? makeChange({ blake3, kind: "seen", mtimeMs, path: target, size })
    : Promise.resolve(false);
};

export const clearSyncRecords = (): Promise<boolean> =>
  makeChange({ kind: "clear" });

export const resetSyncRecords = (): void => {
  storage = undefined;
  pending.length = 0;
  keptAside = undefined;
  writes = Promise.resolve();
  nextWrite = undefined;
  snapshot = NO_RECORDS;
  listeners.forEach((listener) => listener());
};
