import { join } from "path";
import { type FileSystem } from "browserfs/dist/node/core/file_system";
import type Stats from "browserfs/dist/node/core/node_fs_stats";
import { MIN_UPLOAD_BYTES } from "components/apps/AutonomiAddFile/functions";
import { getMountUrl } from "contexts/fileSystem/core";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import {
  subscribeSync,
  syncPath,
  type SyncRecord,
  syncSnapshot,
} from "utils/apps/fileSync";
import {
  isOsPath,
  readableLayerOf,
  type SyncState,
  syncStateOf,
  writableLayerOf,
} from "utils/apps/fileSyncState";


export type PendingState = Exclude<SyncState, "uploaded">;

export type PendingFile = {
  mtimeMs: number;
  path: string;
  size: number;
  state: PendingState;
};

export type PendingSnapshot = {
  files: readonly PendingFile[];
  leftOut: readonly PendingFile[];
  partial: boolean;
  removed: readonly string[];
  scanned: boolean;
  scanning: boolean;
};

export type PendingStorage = {
  readFile: (path: string) => Promise<Buffer>;
  rootFs: RootFileSystem;
};

export type PendingChangeListener = (files: readonly PendingFile[]) => void;

export const REMOVED_KEY = "autonomi-os-pending-removed";

let removed: Map<string, number> | undefined;
let removedChanged = false;

const removedFiles = (): Map<string, number> => {
  if (!removed) {
    removed = new Map();
    removedChanged = true;

    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem(REMOVED_KEY) ?? "{}"
      );

      if (stored && typeof stored === "object") {
        Object.entries(stored).forEach(([path, mtimeMs]) => {
          if (typeof mtimeMs === "number") removed?.set(path, mtimeMs);
        });
      }
    } catch {
      // empty
    }
  }

  return removed;
};

const saveRemoved = (): void => {
  removedChanged = true;

  try {
    const files = removedFiles();

    if (files.size === 0) localStorage.removeItem(REMOVED_KEY);
    else {
      localStorage.setItem(
        REMOVED_KEY,
        JSON.stringify(Object.fromEntries(files))
      );
    }
  } catch {
    // empty
  }
};

export const MAX_SCAN_ENTRIES = 20_000;
const ENTRIES_PER_IDLE = 64;
const IDLE_TIMEOUT_MS = 1000;

const NO_FILES: PendingSnapshot = {
  files: [],
  leftOut: [],
  partial: false,
  removed: [],
  scanned: false,
  scanning: false,
};

let snapshot = NO_FILES;
const listeners = new Set<() => void>();
let storage: PendingStorage | undefined;
const listed = new Map<string, PendingFile>();
let listChanged = false;
const leftOutListed = new Map<string, PendingFile>();
let leftOutChanged = false;
const noted = new Set<string>();
let notedInScan: Set<string> | undefined;
const written = new Set<string>();
const changeListeners = new Set<PendingChangeListener>();
let draining: Promise<void> | undefined;
let scanning: Promise<void> | undefined;
let nextScan: Promise<void> | undefined;
let seenRecords: ReadonlyMap<string, SyncRecord> | undefined;
let unsubscribeRecords: (() => void) | undefined;
let generation = 0;

const idle = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(resolve, 0);
    }
  });

const isAtOrUnder = (path: string, folder: string): boolean =>
  folder === "/" || path === folder || path.startsWith(`${folder}/`);

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byNewest = (a: PendingFile, b: PendingFile): number =>
  b.mtimeMs - a.mtimeMs || byName(a.path, b.path);

const isChanged = ({ state }: Pick<PendingFile, "state">): boolean =>
  state === "changed";

const publish = (
  next: Partial<Omit<PendingSnapshot, "files" | "leftOut" | "removed">> = {}
): void => {
  const files = listChanged
    ? [...listed.values()].sort(byNewest)
    : snapshot.files;

  if (removedChanged || leftOutChanged) {
    leftOutListed.forEach((file, path) => {
      if (removedFiles().get(path) !== file.mtimeMs) leftOutListed.delete(path);
    });
  }

  const leftOut =
    removedChanged || leftOutChanged
      ? [...leftOutListed.values()].sort(byNewest)
      : snapshot.leftOut;
  const removedPaths = removedChanged
    ? [...removedFiles().keys()].sort(byName)
    : snapshot.removed;

  listChanged = false;
  removedChanged = false;
  leftOutChanged = false;
  snapshot = { ...snapshot, ...next, files, leftOut, removed: removedPaths };
  listeners.forEach((listener) => listener());
};

const setLeftOut = (file: PendingFile): void => {
  const had = leftOutListed.get(file.path);

  if (
    had?.state === file.state &&
    had.size === file.size &&
    had.mtimeMs === file.mtimeMs
  ) {
    return;
  }

  leftOutListed.set(file.path, file);
  leftOutChanged = true;
};

const setListed = (path: string, file?: PendingFile): void => {
  const had = listed.get(path);

  if (!file) {
    if (had) {
      listed.delete(path);
      listChanged = true;
    }

    return;
  }

  if (
    had?.state === file.state &&
    had.size === file.size &&
    had.mtimeMs === file.mtimeMs
  ) {
    return;
  }

  listed.set(path, file);
  listChanged = true;
};

const unlistUnder = (path: string): void => {
  [...listed.keys()]
    .filter((file) => isAtOrUnder(file, path))
    .forEach((file) => setListed(file));
};

const asked = <T>(
  call: (done: (error?: Error | null, value?: T) => void) => void
): Promise<T> =>
  new Promise((resolve, reject) => {
    call((error, value) =>
      error || value === undefined
        ? reject(error ?? new Error("No answer"))
        : resolve(value)
    );
  });

const statOf = (
  layer: Pick<FileSystem, "stat">,
  path: string
): Promise<Stats | undefined> =>
  new Promise((resolve) => {
    try {
      layer.stat(path, false, (error, stats) =>
        resolve(error ? undefined : stats)
      );
    } catch {
      resolve(undefined);
    }
  });

const namesIn = (layer: FileSystem, folder: string): Promise<string[]> =>
  asked<string[]>((done) => layer.readdir(folder, done)).catch(() => []);

const pendingOf = async (
  path: string,
  stats: Stats,
  fs: PendingStorage
): Promise<PendingFile | undefined> => {
  let state: SyncState | undefined;

  try {
    state = await syncStateOf(path, stats, syncSnapshot().records, fs);
  } catch {
    // empty
  }

  if (state !== "changed" && state !== "notUploaded") {
    if (state === "uploaded" && removedFiles().delete(path)) saveRemoved();

    return undefined;
  }
  if (stats.size < MIN_UPLOAD_BYTES) return undefined;

  const removedAt = removedFiles().get(path);
  const file = { mtimeMs: stats.mtimeMs, path, size: stats.size, state };

  if (removedAt === stats.mtimeMs) {
    setLeftOut(file);

    return undefined;
  }
  if (removedAt !== undefined) {
    removedFiles().delete(path);
    saveRemoved();
  }

  return file;
};

const walk = async (
  layer: FileSystem,
  top: string,
  fs: PendingStorage,
  found: (file: PendingFile) => void,
  bound: number,
  stillWanted: () => boolean,
  seen?: Set<string>
): Promise<boolean> => {
  const folders = [top];
  let entries = 0;

  for (
    let folder = folders.shift();
    folder !== undefined;
    folder = folders.shift()
  ) {
    // eslint-disable-next-line no-await-in-loop
    const names = (await namesIn(layer, folder)).sort(byName);

    for (const name of names) {
      entries += 1;
      if (entries > bound) return false;
      if (entries % ENTRIES_PER_IDLE === 0) {
        publish();
        // eslint-disable-next-line no-await-in-loop
        await idle();
      }
      if (!stillWanted()) return false;

      const path = join(folder, name);
      // eslint-disable-next-line no-await-in-loop
      const stats = isOsPath(path) ? undefined : await statOf(layer, path);

      if (stats?.isDirectory()) {
        if (!getMountUrl(path, fs.rootFs.mntMap ?? {})) folders.push(path);
      } else if (stats) {
        seen?.add(path);

        // eslint-disable-next-line no-await-in-loop
        const file = await pendingOf(path, stats, fs);

        if (file) found(file);
      }
    }
  }

  return true;
};

const walkRecorded = async (
  top: string,
  seen: ReadonlySet<string>,
  fs: PendingStorage,
  found: (file: PendingFile) => void,
  stillWanted: () => boolean
): Promise<void> => {
  const readable = readableLayerOf(fs.rootFs);

  if (!readable) return;

  const paths = [...syncSnapshot().records.keys()].filter(
    (path) => isAtOrUnder(path, top) && !seen.has(path) && !isOsPath(path)
  );

  for (const [index, path] of paths.entries()) {
    if (index > 0 && index % ENTRIES_PER_IDLE === 0) {
      publish();
      // eslint-disable-next-line no-await-in-loop
      await idle();
    }
    if (!stillWanted()) return;

    // eslint-disable-next-line no-await-in-loop
    const shipped = await statOf(readable, path);
    // eslint-disable-next-line no-await-in-loop
    const stats = shipped && (await statOf(fs.rootFs, path));

    if (stats && !stats.isDirectory()) {
      // eslint-disable-next-line no-await-in-loop
      const file = await pendingOf(path, stats, fs);

      if (file) found(file);
    }
  }
};

const tellChanged = (path: string): void => {
  const files = [...listed.values()]
    .filter((file) => isChanged(file) && isAtOrUnder(file.path, path))
    .sort(byNewest);

  if (files.length === 0) return;

  changeListeners.forEach((listener) => {
    try {
      listener(files);
    } catch (error) {
      console.error("A listener of the files changed failed", error);
    }
  });
};

const lookAgain = async (path: string, fs: PendingStorage): Promise<void> => {
  const run = generation;
  const wasWritten = written.delete(path);
  const layer = writableLayerOf(fs.rootFs);
  const stats = layer ? await statOf(layer, path) : undefined;

  if (run !== generation) return;

  if (!layer || !stats) {
    unlistUnder(path);
    if (layer) {
      await walkRecorded(
        path,
        new Set(),
        fs,
        (file) => setListed(file.path, file),
        () => run === generation
      );
    }
  } else if (stats.isDirectory()) {
    const found = new Map<string, PendingFile>();
    const seen = new Set<string>();
    const complete = await walk(
      layer,
      path,
      fs,
      (file) => found.set(file.path, file),
      MAX_SCAN_ENTRIES,
      () => run === generation,
      seen
    );

    if (run !== generation) return;

    await walkRecorded(
      path,
      seen,
      fs,
      (file) => found.set(file.path, file),
      () => run === generation
    );

    if (run !== generation) return;
    if (complete) {
      [...listed.keys()]
        .filter((file) => isAtOrUnder(file, path) && !found.has(file))
        .forEach((file) => setListed(file));
    }
    found.forEach((file) => setListed(file.path, file));
  } else {
    const file = await pendingOf(path, stats, fs);

    if (run !== generation) return;

    setListed(path, file);
  }

  publish();
  if (wasWritten) tellChanged(path);
};

const drain = async (): Promise<void> => {
  const run = generation;

  while (noted.size > 0) {
    const [path] = noted;
    const fs = storage;

    noted.delete(path);

    if (!fs || run !== generation) {
      noted.clear();
      written.clear();
      return;
    }

    // eslint-disable-next-line no-await-in-loop
    await lookAgain(path, fs).catch(() => {
      // empty
    });
  }
};

const drainSoon = (): void => {
  if (draining) return;

  const run = new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  })
    .then(drain)
    .finally(() => {
      if (draining === run) draining = undefined;
      if (noted.size > 0) drainSoon();
    });

  draining = run;
};

const note = (path: string): string | undefined => {
  const where = syncPath(path);

  if (!where || !storage || !seenRecords || isOsPath(where)) return undefined;

  notedInScan?.add(where);
  noted.add(where);
  drainSoon();

  return where;
};

const runScan = async (bound: number): Promise<void> => {
  const fs = storage;
  const run = generation;

  if (!fs || !syncSnapshot().loaded) return;

  notedInScan = new Set();
  publish({ scanning: true });
  await idle();

  const layer = writableLayerOf(fs.rootFs);
  const found = new Set<string>();
  const seen = new Set<string>();
  const listFound = (file: PendingFile): void => {
    found.add(file.path);
    setListed(file.path, file);
  };
  const complete = layer
    ? await walk(
        layer,
        "/",
        fs,
        listFound,
        bound,
        () => run === generation,
        seen
      )
    : true;

  if (run !== generation) return;

  await walkRecorded("/", seen, fs, listFound, () => run === generation);

  if (run !== generation) return;

  const newer = notedInScan;

  notedInScan = undefined;
  if (complete) {
    [...listed.keys()]
      .filter((path) => !found.has(path) && !newer.has(path))
      .forEach((path) => setListed(path));
  }
  publish({ partial: !complete, scanned: true, scanning: false });
  newer.forEach((path) => note(path));
};

export const scanPendingFiles = (bound = MAX_SCAN_ENTRIES): Promise<void> => {
  if (!scanning) {
    const run = runScan(bound).finally(() => {
      if (scanning === run) scanning = undefined;
    });

    scanning = run;

    return run;
  }

  nextScan ??= scanning.then(() => {
    nextScan = undefined;

    return scanPendingFiles(bound);
  });

  return nextScan;
};

const recordsChanged = (): void => {
  const { loaded, records } = syncSnapshot();

  if (!storage || !loaded) return;

  const before = seenRecords;

  seenRecords = records;

  if (!before) {
    scanPendingFiles().catch(() => {
      // empty
    });

    return;
  }

  records.forEach((record, path) => {
    if (before.get(path) !== record) note(path);
  });
  before.forEach((_record, path) => {
    if (!records.has(path)) note(path);
  });
};

export const subscribePending = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const pendingSnapshot = (): PendingSnapshot => snapshot;

export const sameFiles = (
  a: readonly PendingFile[],
  b: readonly PendingFile[]
): boolean =>
  a.length === b.length && a.every((file, index) => file === b[index]);

let changedFrom: readonly PendingFile[] | undefined;
let changedPicked: readonly PendingFile[] = [];

export const changedFilesOf = ({
  files,
}: Pick<PendingSnapshot, "files">): readonly PendingFile[] => {
  if (files !== changedFrom) {
    const picked = files.filter(isChanged);

    changedFrom = files;
    if (!sameFiles(picked, changedPicked)) changedPicked = picked;
  }

  return changedPicked;
};

export const serverPendingSnapshot = (): PendingSnapshot => NO_FILES;

export const pendingFileOf = (path: string): PendingFile | undefined => {
  const key = syncPath(path);

  return key ? listed.get(key) : undefined;
};

export const setPendingStorage = (next?: PendingStorage): void => {
  storage = next;
  unsubscribeRecords ??= subscribeSync(recordsChanged);
  recordsChanged();
};

export const notePathChanged = (path: string): void => {
  const where = note(path);

  if (where) written.add(where);
};

export const lookAgainAt = (path: string): void => {
  note(path);
};

export const subscribePendingChanges = (
  listener: PendingChangeListener
): (() => void) => {
  changeListeners.add(listener);

  return () => {
    changeListeners.delete(listener);
  };
};

export const removeFromPending = (paths: readonly string[]): string[] => {
  const files = removedFiles();
  const taken = paths.flatMap((path) => {
    const where = syncPath(path);
    const file = where ? listed.get(where) : undefined;

    if (!where || !file) return [];

    files.set(where, file.mtimeMs);
    setListed(where);
    setLeftOut(file);

    return [where];
  });

  if (taken.length > 0) {
    saveRemoved();
    publish();
  }

  return taken;
};

export const isRemovedFromPending = (path: string): boolean => {
  const where = syncPath(path);

  return where ? removedFiles().has(where) : false;
};

export const restorePending = (paths: readonly string[]): void => {
  const files = removedFiles();
  const back = paths.filter((path) => {
    const where = syncPath(path);

    return where ? files.delete(where) : false;
  });

  if (back.length === 0) return;

  saveRemoved();
  publish();
  back.forEach((path) => note(path));
};

const forgetRemovedUnder = (path: string): Map<string, number> => {
  const files = removedFiles();
  const forgotten = new Map(
    [...files].filter(([file]) => isAtOrUnder(file, path))
  );

  if (forgotten.size > 0) {
    forgotten.forEach((_, file) => files.delete(file));
    saveRemoved();
  }

  return forgotten;
};

export const notePathRemoved = (path: string): void => {
  const where = syncPath(path);

  if (!where || !storage) return;

  forgetRemovedUnder(where);
  notedInScan?.add(where);
  unlistUnder(where);
  publish();
};

export const notePathMoved = (from: string, to: string): void => {
  const source = syncPath(from);
  const target = syncPath(to);
  const moved = source ? forgetRemovedUnder(source) : new Map();

  if (source && target && moved.size > 0) {
    moved.forEach((mtimeMs: number, file: string) =>
      removedFiles().set(`${target}${file.slice(source.length)}`, mtimeMs)
    );
    saveRemoved();
  }

  notePathRemoved(from);
  note(to);
};

const underWay = (): Promise<void>[] =>
  [draining, scanning, nextScan].filter(
    (work): work is Promise<void> => work !== undefined
  );

export const pendingSettled = async (): Promise<void> => {
  for (let work = underWay(); work.length > 0; work = underWay()) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.all(work).catch(() => {
      // empty
    });
  }
};

export const resetPendingSync = (): void => {
  generation += 1;
  unsubscribeRecords?.();
  unsubscribeRecords = undefined;
  storage = undefined;
  listed.clear();
  listChanged = false;
  leftOutListed.clear();
  leftOutChanged = false;
  noted.clear();
  written.clear();
  notedInScan = undefined;
  draining = undefined;
  scanning = undefined;
  nextScan = undefined;
  seenRecords = undefined;
  removed = undefined;
  removedChanged = false;
  changedFrom = undefined;
  changedPicked = [];
  snapshot = NO_FILES;
  listeners.forEach((listener) => listener());
};
