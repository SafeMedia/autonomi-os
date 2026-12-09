import { join } from "path";
import { useSyncExternalStore } from "react";
import {
  type FileChange,
  subscribeFileChanges,
} from "contexts/fileSystem/fileChanges";
import { isProtectedPath } from "utils/apps/fileHandles";
import {
  type FileContent,
  type FileFacts,
  isReadKind,
  kindOf,
  MAX_INDEXED_FILE_BYTES,
  MAX_PDF_PAGES,
} from "utils/assistant/extract";
import {
  ANT_DATA_FOLDER,
  ANT_INDEX_FILE,
  ANT_NAME_ONLY_FOLDERS,
  type AntFolder,
  antFolderPath,
  isAntFolder,
} from "utils/assistant/folders";
import {
  type IndexCounts,
  type KnownFile,
  type PassageHit,
} from "utils/assistant/indexDb";
import {
  type IndexHandler,
  type IndexRequest,
  type IndexResponse,
  type IndexResults,
} from "utils/assistant/indexWorkerCore";
import { type PdfReader, readPdfPages } from "utils/assistant/pdfPages";
import { withBasePath } from "utils/basePath";
import { HOME } from "utils/constants";
import {
  getSettings,
  setSetting,
  settingsLoaded,
  subscribeSettings,
} from "utils/settings";


export type AntIndexStorage = {
  isMounted: (path: string) => boolean;
  mkdirRecursive: (path: string) => Promise<void>;
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Uint8Array>;
  stat: (path: string) => Promise<{
    isDirectory: () => boolean;
    mtimeMs: number;
    shipped?: boolean;
    size: number;
  }>;
  unlink: (path: string) => Promise<void>;
  writeFile: (path: string, data: Uint8Array) => Promise<void>;
};

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

export type IndexRequestBody = DistributiveOmit<IndexRequest, "id">;

export type AntIndexEngine = {
  request: <R extends IndexRequestBody>(
    request: R,
    transfer?: Transferable[]
  ) => Promise<IndexResults[R["type"]]>;
  terminate: () => void;
};

export type AntIndexServices = {
  createEngine: () => AntIndexEngine;
  exportDelayMs: number;
  idle: () => Promise<void>;
  now: () => number;
  readPdf: (bytes: Uint8Array) => Promise<string[]>;
  setTimer: (run: () => void, ms: number) => () => void;
};

export type AntIndexStatus =
  "failed" | "off" | "opening" | "ready" | "scanning";

export type AntIndexSnapshot = IndexCounts & {
  cancelled: boolean;
  failure?: string;
  partial: boolean;
  scan?: { done: number; total: number };
  status: AntIndexStatus;
  storedBytes?: number;
};

export const SQL_WASM_PATH = "/System/sql.js/sql-wasm.wasm";
export const MAX_SCAN_FILES = 20_000;
const ENTRIES_PER_IDLE = 64;
const IDLE_TIMEOUT_MS = 1000;
const OPEN_WAIT_MS = 5000;
const OPTIMIZE_AFTER_FILES = 50;
const EXPORT_DELAY_MS = 5000;

const NO_COUNTS: IndexCounts = { bytes: 0, files: 0, passages: 0 };
const OFF: AntIndexSnapshot = {
  ...NO_COUNTS,
  cancelled: false,
  partial: false,
  status: "off",
};

const idleTime = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(resolve, 0);
    }
  });

export const workerEngine = (name = "Ant's index"): AntIndexEngine => {
  const worker = new Worker(
    new URL("utils/assistant/index.worker", import.meta.url),
    { name }
  );
  const waiting = new Map<
    number,
    { reject: (error: Error) => void; resolve: (result: unknown) => void }
  >();
  let lastId = 0;
  const failAll = (message: string): void => {
    waiting.forEach(({ reject }) => reject(new Error(message)));
    waiting.clear();
  };

  worker.addEventListener(
    "message",
    ({ data }: MessageEvent<IndexResponse>) => {
      const call = waiting.get(data.id);

      if (!call) return;

      waiting.delete(data.id);
      if (data.ok) call.resolve(data.result);
      else call.reject(new Error(data.error));
    }
  );
  worker.addEventListener("error", () => failAll("The index's worker stopped"));

  return {
    request: <R extends IndexRequestBody>(
      request: R,
      transfer: Transferable[] = []
    ) =>
      new Promise<IndexResults[R["type"]]>((resolve, reject) => {
        lastId += 1;
        waiting.set(lastId, {
          reject,
          resolve: (result) => resolve(result as never),
        });
        worker.postMessage({ ...request, id: lastId }, transfer);
      }),
    terminate: () => {
      worker.terminate();
      failAll("The index was closed");
    },
  };
};

export const inPageEngine = (handle: IndexHandler): AntIndexEngine => {
  let lastId = 0;

  return {
    request: async (request: IndexRequestBody) => {
      lastId += 1;

      const response = await handle({ ...request, id: lastId });

      if (!response.ok) throw new Error(response.error);

      return response.result as never;
    },
    terminate: () => {
      // empty
    },
  };
};

const readPdfOnPage = async (bytes: Uint8Array): Promise<string[]> => {
  const { loadPdfJs, pdfDocumentParams } =
    await import("components/apps/PDF/functions");
  const { getDocument } = await loadPdfJs();
  const reader: PdfReader = ({ data }) => getDocument(pdfDocumentParams(data));

  return readPdfPages(reader, bytes, MAX_PDF_PAGES);
};

const DEFAULT_SERVICES: AntIndexServices = {
  createEngine: () => workerEngine(),
  exportDelayMs: EXPORT_DELAY_MS,
  idle: idleTime,
  now: () => Date.now(),
  readPdf: readPdfOnPage,
  setTimer: (run, ms) => {
    const timer = setTimeout(run, ms);

    return () => clearTimeout(timer);
  },
};

type Scan = { cancelled: boolean };

type Change =
  { from: string; to: string; type: "move" } | { path: string; type: "look" };

type FoundFile = KnownFile;

let services = DEFAULT_SERVICES;
let storage: AntIndexStorage | undefined;
let engine: AntIndexEngine | undefined;
let opening: Promise<boolean> | undefined;
let folders: readonly AntFolder[] = [];
let known = new Map<string, { mtime: number; size: number }>();
let snapshot = OFF;
const listeners = new Set<() => void>();
let work: Promise<void> = Promise.resolve();
let currentScan: Scan | undefined;
const changes: Change[] = [];
let draining = false;
let dirty = false;
let cancelExport: (() => void) | undefined;
let exporting: Promise<void> = Promise.resolve();
let generation = 0;
let unsubscribeSettings: (() => void) | undefined;
let unsubscribeChanges: (() => void) | undefined;
let leavingHeard = false;
let following: Promise<void> = Promise.resolve();

const publish = (next: Partial<AntIndexSnapshot>): void => {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((listener) => listener());
};

const countsOf = ({ bytes, files, passages }: IndexCounts): IndexCounts => ({
  bytes,
  files,
  passages,
});

const reasonOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/\.$/, "") ||
  "unknown error";

const topFolderOf = (path: string): AntFolder | undefined => {
  if (!path.startsWith(`${HOME}/`)) return undefined;

  const [top] = path.slice(HOME.length + 1).split("/");

  return isAntFolder(top) ? top : undefined;
};

export const isAntIndexPath = (
  path: string,
  wanted: readonly AntFolder[] = folders
): boolean => {
  const top = topFolderOf(path);

  return (
    top !== undefined &&
    wanted.includes(top) &&
    !path
      .slice(HOME.length + 1)
      .split("/")
      .some((name) => name.startsWith(".")) &&
    !isProtectedPath(path) &&
    !storage?.isMounted(path)
  );
};

type Stats = Awaited<ReturnType<AntIndexStorage["stat"]>>;

const statOf = (path: string): Promise<Stats | undefined> =>
  new Promise((resolve) => {
    if (storage) {
      storage
        .stat(path)
        .then(resolve)
        .catch(() => resolve(undefined));
    } else resolve(undefined);
  });

const knowsAtOrUnder = (path: string): boolean =>
  known.has(path) ||
  [...known.keys()].some((file) => file.startsWith(`${path}/`));

const forgetAtOrUnder = (path: string): void => {
  [...known.keys()]
    .filter((file) => file === path || file.startsWith(`${path}/`))
    .forEach((file) => known.delete(file));
};

const enqueue = (task: () => Promise<void>): void => {
  work = work.then(task).catch(() => {
    // empty
  });
};

const exportFrom = async (current: AntIndexEngine): Promise<void> => {
  const files = storage;

  if (!files) return;

  dirty = false;

  try {
    const bytes = await current.request({ type: "export" });

    await files.mkdirRecursive(ANT_DATA_FOLDER);
    await files.writeFile(ANT_INDEX_FILE, bytes);
    publish({ storedBytes: bytes.length });
  } catch {
    dirty = true;
  }
};

const exportNow = (): Promise<void> => {
  cancelExport?.();
  cancelExport = undefined;

  const current = engine;

  if (!current) return exporting;

  exporting = exporting.then(() => exportFrom(current));

  return exporting;
};

const markDirty = (): void => {
  dirty = true;
  cancelExport?.();
  cancelExport = services.setTimer(() => {
    cancelExport = undefined;
    exportNow();
  }, services.exportDelayMs);
};

const indexFile = async (
  current: AntIndexEngine,
  { mtime, path, size }: FoundFile
): Promise<void> => {
  const files = storage;
  const top = topFolderOf(path);

  if (!files || !top) return;

  const kind = kindOf(path);
  const nameOnly =
    ANT_NAME_ONLY_FOLDERS.has(top) || size > MAX_INDEXED_FILE_BYTES;
  const facts: FileFacts = { mtime, ...(nameOnly && { nameOnly }), path, size };
  let content: FileContent = { type: "none" };
  const transfer: Transferable[] = [];

  if (!nameOnly && isReadKind(kind)) {
    let bytes: Uint8Array;

    try {
      bytes = new Uint8Array(await files.readFile(path));
    } catch {
      return;
    }

    if (kind === "pdf") {
      try {
        content = { pages: await services.readPdf(bytes), type: "pages" };
      } catch {
        // empty
      }
    } else {
      content = { bytes, type: "bytes" };
      transfer.push(bytes.buffer);
    }
  }

  const counts = await current.request(
    { content, facts, indexedAt: services.now(), type: "index" },
    transfer
  );

  known.set(path, { mtime, size });
  markDirty();
  publish(countsOf(counts));
};

const removeFromIndex = async (
  current: AntIndexEngine,
  path: string
): Promise<void> => {
  const counts = await current.request({ path, type: "remove" });

  forgetAtOrUnder(path);
  markDirty();
  publish(countsOf(counts));
};

const foundFile = (path: string, stats: Stats): FoundFile => ({
  mtime: stats.shipped ? 0 : Math.round(stats.mtimeMs),
  path,
  size: stats.size,
});

const isNewOrChanged = ({ mtime, path, size }: FoundFile): boolean => {
  const had = known.get(path);

  return had?.mtime !== mtime || had.size !== size;
};

type Walked = { complete: boolean; files: FoundFile[] };

const walk = async (tops: readonly string[], scan: Scan): Promise<Walked> => {
  const files: FoundFile[] = [];
  const queue = [...tops];
  let entries = 0;

  for (
    let folder = queue.shift();
    folder !== undefined;
    folder = queue.shift()
  ) {
    // eslint-disable-next-line no-await-in-loop
    const names = await (storage?.readdir(folder) ?? Promise.resolve([])).catch(
      () => [] as string[]
    );

    for (const name of [...names].sort()) {
      if (scan.cancelled) return { complete: false, files };

      const path = join(folder, name);

      if (isAntIndexPath(path)) {
        entries += 1;
        // eslint-disable-next-line no-await-in-loop
        if (entries % ENTRIES_PER_IDLE === 0) await services.idle();

        // eslint-disable-next-line no-await-in-loop
        const stats = await statOf(path);

        if (stats?.isDirectory()) {
          queue.push(path);
        } else if (stats) {
          files.push(foundFile(path, stats));
          if (files.length >= MAX_SCAN_FILES) return { complete: false, files };
        }
      }
    }
  }

  return { complete: true, files };
};

const reconcile = async (
  current: AntIndexEngine,
  walked: Walked,
  under: readonly string[],
  scan: Scan,
  onFile?: (done: number, indexed: number) => void
): Promise<number> => {
  const run = generation;
  let done = 0;
  let indexed = 0;

  for (const file of walked.files) {
    if (scan.cancelled || run !== generation) return indexed;

    const changed = isNewOrChanged(file);
    const breath = changed || done % ENTRIES_PER_IDLE === ENTRIES_PER_IDLE - 1;

    if (changed) {
      // eslint-disable-next-line no-await-in-loop
      await indexFile(current, file);
      indexed += 1;
    }

    done += 1;
    if (breath || done === walked.files.length) onFile?.(done, indexed);
    // eslint-disable-next-line no-await-in-loop
    if (breath) await services.idle();
  }

  if (!walked.complete || scan.cancelled || run !== generation) return indexed;

  const found = new Set(walked.files.map(({ path }) => path));
  const gone = [...known.keys()].filter(
    (path) =>
      !found.has(path) &&
      under.some((top) => path === top || path.startsWith(`${top}/`))
  );

  for (const path of gone) {
    if (run !== generation) break;
    // eslint-disable-next-line no-await-in-loop
    await removeFromIndex(current, path);
  }

  return indexed;
};

const dropUnread = async (current: AntIndexEngine): Promise<void> => {
  const unread = [...known.keys()].filter((path) => !isAntIndexPath(path));

  for (const path of unread) {
    // eslint-disable-next-line no-await-in-loop
    await removeFromIndex(current, path);
  }
};

const runScan = async (
  current: AntIndexEngine,
  scan: Scan,
  mode: "first" | "rebuild" | "update"
): Promise<void> => {
  const run = generation;

  publish({
    cancelled: false,
    partial: false,
    scan: { done: 0, total: 0 },
    status: "scanning",
  });

  if (mode === "rebuild") {
    const counts = await current.request({ type: "clear" });

    known = new Map();
    markDirty();
    publish(countsOf(counts));
  }

  await dropUnread(current);

  const tops = folders.map(antFolderPath);
  const walked = await walk(tops, scan);

  if (run !== generation) return;

  publish({ scan: { done: 0, total: walked.files.length } });

  const indexed = await reconcile(current, walked, tops, scan, (done) =>
    publish({ scan: { done, total: walked.files.length } })
  );

  if (run !== generation) return;

  if (mode !== "update" && indexed > OPTIMIZE_AFTER_FILES) {
    publish(countsOf(await current.request({ type: "optimize" })));
  }

  publish({
    cancelled: scan.cancelled,
    partial: !walked.complete && !scan.cancelled,
    scan: undefined,
    status: "ready",
  });
  if (dirty) await exportNow();
};

const queueScan = (mode: "first" | "rebuild" | "update"): void => {
  const run = generation;
  const scan: Scan = { cancelled: false };

  enqueue(async () => {
    const current = engine;

    if (run !== generation || !current) return;

    currentScan = scan;

    try {
      await runScan(current, scan, mode);
    } finally {
      if (currentScan === scan) currentScan = undefined;
      if (run === generation && snapshot.status === "scanning") {
        publish({ scan: undefined, status: "ready" });
      }
    }
  });
};

const lookAt = async (current: AntIndexEngine, path: string): Promise<void> => {
  if (!isAntIndexPath(path)) {
    if (knowsAtOrUnder(path)) await removeFromIndex(current, path);

    return;
  }

  const stats = await statOf(path);

  if (!stats) {
    if (knowsAtOrUnder(path)) await removeFromIndex(current, path);
  } else if (stats.isDirectory()) {
    const scan: Scan = { cancelled: false };

    await reconcile(current, await walk([path], scan), [path], scan);
  } else {
    const file = foundFile(path, stats);

    if (isNewOrChanged(file)) await indexFile(current, file);
  }
};

const follow = async (
  current: AntIndexEngine,
  from: string,
  to: string
): Promise<void> => {
  if (!knowsAtOrUnder(from)) return;

  const counts = await current.request({ from, to, type: "move" });
  const moved = [...known.entries()].filter(
    ([path]) => path === from || path.startsWith(`${from}/`)
  );

  forgetAtOrUnder(to);
  moved.forEach(([path, file]) => {
    known.delete(path);
    known.set(`${to}${path.slice(from.length)}`, file);
  });
  markDirty();
  publish(countsOf(counts));
};

const drainChanges = (): void => {
  if (draining) return;

  draining = true;

  const run = generation;

  enqueue(async () => {
    try {
      await opening;

      for (let change = changes.shift(); change; change = changes.shift()) {
        const current = engine;

        if (run !== generation || !current) break;

        // eslint-disable-next-line no-await-in-loop
        await (change.type === "move"
          ? follow(current, change.from, change.to)
          : lookAt(current, change.path));
        // eslint-disable-next-line no-await-in-loop
        await services.idle();
      }
    } finally {
      draining = false;
      if (changes.length > 0 && run === generation) drainChanges();
    }
  });
};

const noteLook = (path: string): void => {
  if (
    !changes.some((change) => change.type === "look" && change.path === path)
  ) {
    changes.push({ path, type: "look" });
  }
};

const noteChange = (change: FileChange): void => {
  if (!engine && !opening) return;

  switch (change.type) {
    case "moved":
      changes.push({ from: change.from, to: change.to, type: "move" });
      noteLook(change.to);
      break;
    case "folder": {
      const { folder, newFile, oldFile } = change;
      const pathOf = (name: string): string =>
        name.startsWith("/") ? name : join(folder, name);

      if (newFile) noteLook(pathOf(newFile));
      if (oldFile) noteLook(pathOf(oldFile));
      if (!newFile && !oldFile) noteLook(folder);
      break;
    }
    default:
      noteLook(change.path);
  }

  drainChanges();
};

const readIndexFile = async (): Promise<Uint8Array | undefined> => {
  try {
    const stats = await storage?.stat(ANT_INDEX_FILE);

    if (!stats || stats.isDirectory()) return undefined;

    return new Uint8Array((await storage?.readFile(ANT_INDEX_FILE)) ?? []);
  } catch {
    return undefined;
  }
};

const wasmUrl = (): string | undefined =>
  typeof window === "undefined"
    ? undefined
    : new URL(withBasePath(SQL_WASM_PATH), window.location.href).href;

const start = (): void => {
  const run = generation;

  publish({ failure: undefined, status: "opening" });

  const begun = (async (): Promise<boolean> => {
    let current: AntIndexEngine | undefined;

    try {
      current = services.createEngine();
      engine = current;

      await exporting.catch(() => {
        // empty
      });

      const bytes = await readIndexFile();
      const opened = await current.request(
        { ...(bytes && { bytes }), type: "open", wasmUrl: wasmUrl() },
        bytes ? [bytes.buffer] : []
      );
      const held = await current.request({ type: "known" });

      if (run !== generation) return false;

      known = new Map(
        held.map(({ mtime, path, size }) => [path, { mtime, size }])
      );
      publish(countsOf(opened));
      queueScan(opened.loaded ? "update" : "first");

      return true;
    } catch (error) {
      if (run === generation) {
        current?.terminate();
        if (engine === current) engine = undefined;
        publish({ failure: reasonOf(error), status: "failed" });
      }

      return false;
    } finally {
      if (run === generation) opening = undefined;
    }
  })();

  opening = begun;
};

const stop = (): void => {
  generation += 1;
  if (currentScan) currentScan.cancelled = true;
  changes.length = 0;

  const closing = engine;

  engine = undefined;
  opening = undefined;
  known = new Map();
  cancelExport?.();
  cancelExport = undefined;

  if (closing) {
    if (dirty) {
      exporting = exporting.then(() => exportFrom(closing));
    }
    exporting = exporting.finally(() => closing.terminate());
  }

  publish({ ...OFF, storedBytes: snapshot.storedBytes });
};

const sameFolders = (
  a: readonly AntFolder[],
  b: readonly AntFolder[]
): boolean => a.length === b.length && a.every((folder) => b.includes(folder));

const apply = (): void => {
  if (!storage || !settingsLoaded()) return;

  const { antFiles, antFolders } = getSettings();

  if (!antFiles) {
    if (engine || opening) stop();
    else if (snapshot.status !== "off") {
      publish({ ...OFF, storedBytes: snapshot.storedBytes });
    }

    return;
  }

  if (!engine && !opening) {
    folders = antFolders;
    if (snapshot.status !== "failed") start();

    return;
  }

  if (!sameFolders(folders, antFolders)) {
    folders = antFolders;
    if (opening) return;
    if (currentScan) currentScan.cancelled = true;
    queueScan("update");
  }
};

const leaving = (): void => {
  if (dirty && engine) exportNow();
};

const onVisibilityChange = (): void => {
  if (document.visibilityState === "hidden") leaving();
};

const readStoredSize = async (): Promise<void> => {
  const stats = await statOf(ANT_INDEX_FILE);

  publish({
    storedBytes: stats && !stats.isDirectory() ? stats.size : undefined,
  });
};

export const setAntIndexStorage = (next?: AntIndexStorage): Promise<void> => {
  storage = next;
  unsubscribeSettings ??= subscribeSettings(apply);
  unsubscribeChanges ??= subscribeFileChanges(noteChange);

  if (!leavingHeard && typeof window !== "undefined") {
    leavingHeard = true;
    window.addEventListener("pagehide", leaving);
    window.addEventListener("beforeunload", leaving);
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  following = readStoredSize().finally(apply);

  return following;
};

export const isAntIndexOn = (): boolean => getSettings().antFiles;

const openedEngine = async (): Promise<AntIndexEngine | undefined> => {
  if (!isAntIndexOn()) return undefined;

  if (opening) {
    await Promise.race([
      opening,
      new Promise((resolve) => {
        services.setTimer(() => resolve(false), OPEN_WAIT_MS);
      }),
    ]);
  }

  return snapshot.status === "failed" ? undefined : engine;
};

export const searchAntIndex = async (
  match: string,
  limit: number,
  within?: string
): Promise<PassageHit[]> => {
  const current = await openedEngine();

  if (!current) return [];

  try {
    return await current.request({
      limit,
      match,
      type: "search",
      ...(within !== undefined && { within }),
    });
  } catch {
    return [];
  }
};

export const firstAntPassages = async (
  within: string,
  limit: number
): Promise<PassageHit[]> => {
  const current = await openedEngine();

  if (!current) return [];

  try {
    return await current.request({ limit, type: "first", within });
  } catch {
    return [];
  }
};

export const cancelAntIndexScan = (): void => {
  if (currentScan) currentScan.cancelled = true;
};

export const rebuildAntIndex = (): void => {
  if (!storage || !isAntIndexOn()) return;

  if (!engine && !opening) {
    publish({ failure: undefined, status: "off" });
    apply();
    return;
  }

  cancelAntIndexScan();
  changes.length = 0;
  queueScan("rebuild");
};

export const clearAntIndex = async (): Promise<void> => {
  generation += 1;
  cancelAntIndexScan();
  changes.length = 0;
  cancelExport?.();
  cancelExport = undefined;
  dirty = false;

  const closing = engine;

  engine = undefined;
  opening = undefined;
  known = new Map();
  closing?.terminate();
  await exporting.catch(() => {
    // empty
  });
  await storage?.unlink(ANT_INDEX_FILE).catch(() => {
    // empty
  });
  publish({ ...OFF, storedBytes: undefined });
  setSetting("antFiles", false);
};

export const subscribeAntIndex = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const antIndexSnapshot = (): AntIndexSnapshot => snapshot;

const serverSnapshot = (): AntIndexSnapshot => OFF;

export const useAntIndex = (): AntIndexSnapshot =>
  useSyncExternalStore(subscribeAntIndex, antIndexSnapshot, serverSnapshot);

export const groupDigits = (count: number): string =>
  String(Math.max(0, Math.round(count))).replaceAll(
    /\B(?=(?:\d{3})+(?!\d))/g,
    ","
  );

export const countsText = ({
  files,
  passages,
}: Pick<IndexCounts, "files" | "passages">): string =>
  `${groupDigits(passages)} ${passages === 1 ? "passage" : "passages"} from ${groupDigits(files)} ${files === 1 ? "file" : "files"}`;

export const configureAntIndex = (next: Partial<AntIndexServices>): void => {
  services = { ...DEFAULT_SERVICES, ...next };
};

export const antIndexSettled = async (): Promise<void> => {
  await following;

  for (let round = 0; round < 50; round += 1) {
    const before = work;

    // eslint-disable-next-line no-await-in-loop
    await opening;
    // eslint-disable-next-line no-await-in-loop
    await Promise.all([work, exporting]);

    if (before === work && !opening && !draining) return;
  }
};

export const resetAntIndex = (): void => {
  generation += 1;
  engine?.terminate();
  engine = undefined;
  opening = undefined;
  storage = undefined;
  folders = [];
  known = new Map();
  changes.length = 0;
  draining = false;
  dirty = false;
  cancelExport?.();
  cancelExport = undefined;
  currentScan = undefined;
  work = Promise.resolve();
  exporting = Promise.resolve();
  following = Promise.resolve();
  unsubscribeSettings?.();
  unsubscribeSettings = undefined;
  unsubscribeChanges?.();
  unsubscribeChanges = undefined;
  services = DEFAULT_SERVICES;
  snapshot = OFF;
  listeners.forEach((listener) => listener());
};
