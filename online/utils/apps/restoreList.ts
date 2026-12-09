import { basename, dirname, join } from "path";
import {
  type AutonomiFileSystem,
  saveAutonomiFile,
} from "components/apps/AutonomiAddFile/functions";
import { iterateFileName } from "components/system/Files/FileManager/functions";
import { getMountUrl } from "contexts/fileSystem/core";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import {
  ANT_EXTENSION,
  decodeManifest,
  isAntFile,
  MAX_MANIFEST_BYTES,
  singleSourceOf,
} from "utils/apps/antManifest";
import { type SavedApp, type SavedCatalog } from "utils/apps/appSnapshot";
import {
  type AutonomiFileRef,
  type AutonomiProgress,
  downloadFromAutonomi,
  MAX_AUTONOMI_DOWNLOAD_BYTES,
} from "utils/apps/autonomiSource";
import { readBackedUpList } from "utils/apps/backUpList";
import { isProtectedPath } from "utils/apps/fileHandles";
import {
  forgetSyncRecord,
  recordUploaded,
  syncPath,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import { blake3Hex, isOsPath } from "utils/apps/fileSyncState";
import {
  isListPayloadError,
  type ListPayload,
  openListPayload,
} from "utils/apps/listBackup";
import {
  deriveListKeys,
  isListKeyError,
  type ListKeys,
} from "utils/apps/listKey";
import { type KeptAntFile } from "utils/apps/privateAntFiles";
import {
  dataMapBytesOf,
  type UploadedFile,
  uploadedFileOf,
  uploadedFileOfSource,
  uploadKeyOf,
} from "utils/apps/uploadedFile";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { HOME, REFUSED_FILE_EXTENSIONS } from "utils/constants";
import { connectWallet, getCurrentUser } from "utils/wallet";
import { isWalletRejection } from "utils/walletPayment";


export type RestoreList = {
  apps?: readonly SavedApp[];
  autonomiFiles?: readonly KeptAntFile[];
  catalogs?: readonly SavedCatalog[];
  listAddress: string;
  records: readonly SyncRecord[];
  savedAt: number;
  title?: string;
  wallet: string;
};

export type RestoreSnapshot = {
  finding: boolean;
  list?: RestoreList;
  text?: string;
};

export type RestoreFindEnd =
  | { list: RestoreList; status: "found" }
  | { status: "busy" | "failed" | "none"; text: string };

export type RestoreFileSystem = Pick<
  AutonomiFileSystem,
  "exists" | "readFile" | "stat" | "updateFolder" | "writeFile"
> & {
  deletePath: (path: string) => Promise<boolean>;
  mkdirRecursive: (path: string) => Promise<void>;
  rootFs?: Pick<RootFileSystem, "mntMap">;
};

export const MAX_NEW_FOLDERS = 1000;

export type FolderBudget = {
  left: () => number;
  take: (count: number) => boolean;
};

export type RestoredEntry =
  | { antPath: string; state: "beside" }
  | { antPath?: string; state: "restored"; text?: string }
  | { state: "failed"; text: string }
  | { state: "here" };

export const CONNECTING_WALLET_TEXT = "Connect your wallet in its window…";
export const CONNECT_WALLET_TEXT = "Connect a wallet to restore its list.";
export const READING_TEXT =
  "Reading the OS snapshot stored on Autonomi for this wallet…";
export const NO_LIST_TEXT =
  "The network shows no OS snapshot for this wallet. If you saved one, load it by the address its save showed (Load OS snapshot), with this wallet connected: it opens with your wallet.";
export const OPENING_PRIVATE_TEXT =
  "This OS snapshot is private: opening it with your wallet…";
export const NOT_THIS_WALLET_TEXT =
  "This private OS snapshot was saved with another wallet, so it was not opened: connect the wallet that saved it, then load it again.";
export const FOUND_TEXT =
  "The OS snapshot saved with this wallet is open in Restore files.";
export const BUSY_TEXT = "The list is being looked for already.";
export const OTHER_WALLET_TEXT =
  "The OS snapshot there is another wallet's, so it was not opened.";
export const NOT_SAVED_TEXT =
  "Its Autonomi file could not be saved, so it was not restored.";
export const NOT_KEPT_TEXT =
  "Its record could not be written, so it was not restored.";
export const OTHER_FILE_TEXT =
  "Another file is at its path, so nothing was written there.";
export const NOT_THE_SAME_TEXT =
  "The bytes downloaded are not those uploaded from this path, so they were not saved.";
export const NOT_WRITTEN_TEXT = "The file could not be written.";
export const OTHER_FILE_NOW_TEXT =
  "Another file is at its path now, so the file downloaded was not written there.";
export const NOT_YOUR_FOLDER_TEXT =
  "Not restorable: its place is not one of your own folders (those under /Users/Public, the Start Menu and the OS's own files aside).";
export const MOUNTED_FOLDER_TEXT =
  "Not restorable: its folder is an archive or a folder mapped in from the computer.";
export const ACTIVE_NAME_TEXT =
  "Not restorable: its name would make a shortcut, settings or Autonomi file, which the OS acts on.";
export const TOO_MANY_FOLDERS_TEXT = `Not restored: this restore has made as many new folders as one may (${MAX_NEW_FOLDERS}).`;
export const FILE_FOR_FOLDER_TEXT = (path: string): string =>
  `Not restored: ${path} is a file, so its folder cannot be made.`;

const NOT_FINDING: RestoreSnapshot = { finding: false };

let state: RestoreSnapshot = NOT_FINDING;
const listeners = new Set<() => void>();

const publish = (next: Partial<RestoreSnapshot>): void => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

export const subscribeRestore = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const restoreSnapshot = (): RestoreSnapshot => state;

export const serverRestoreSnapshot = (): RestoreSnapshot => NOT_FINDING;

export const showRestoreList = (list: RestoreList, text?: string): void =>
  publish({ list, text });

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const sentence = (text: string): string =>
  /[!.?…]$/.test(text) ? text : `${text}.`;

const walletKeys = async (
  say: (text: string) => void,
  end: (status: "failed" | "none", text: string) => RestoreFindEnd
): Promise<ListKeys | RestoreFindEnd> => {
  if (!getCurrentUser()) {
    say(CONNECTING_WALLET_TEXT);

    try {
      await connectWallet();
    } catch (error) {
      return end(
        "failed",
        isWalletRejection(error) || !(error instanceof Error)
          ? CONNECT_WALLET_TEXT
          : `${CONNECT_WALLET_TEXT} ${error.message}`
      );
    }
  }

  try {
    return await deriveListKeys({ onStatus: say });
  } catch (error) {
    return end(
      "failed",
      isListKeyError(error) ? error.message : sentence(messageOf(error))
    );
  }
};

const listAppsOf = ({
  apps,
  autonomiFiles,
  catalogs,
}: Pick<ListPayload, "apps" | "autonomiFiles" | "catalogs">): Pick<
  RestoreList,
  "apps" | "autonomiFiles" | "catalogs"
> => ({
  ...(apps?.length ? { apps } : {}),
  ...(autonomiFiles?.length ? { autonomiFiles } : {}),
  ...(catalogs?.length ? { catalogs } : {}),
});

const find = async (signal?: AbortSignal): Promise<RestoreFindEnd> => {
  const say = (text: string): void => publish({ text });
  const end = (status: "failed" | "none", text: string): RestoreFindEnd => {
    say(text);

    return { status, text };
  };

  if (!autonomiAllowed()) return end("failed", AUTONOMI_OFF_TEXT);

  const keys = await walletKeys(say, end);

  if ("status" in keys) return keys;

  say(READING_TEXT);

  let read: Awaited<ReturnType<typeof readBackedUpList>>;

  try {
    read = await readBackedUpList(keys, { notFound: "fail", signal });
  } catch (error) {
    return end(
      "failed",
      `The list backed up with this wallet could not be read: ${sentence(
        isListPayloadError(error) ? error.message : messageOf(error)
      )}`
    );
  }

  if (!read) return end("none", NO_LIST_TEXT);
  if (read.payload.wallet !== keys.wallet) {
    return end("failed", OTHER_WALLET_TEXT);
  }

  const list: RestoreList = {
    ...listAppsOf(read.payload),
    listAddress: read.listAddress,
    records: read.payload.records,
    savedAt: read.payload.savedAt,
    wallet: read.payload.wallet,
  };

  publish({ list, text: FOUND_TEXT });

  return { list, status: "found" };
};

export const openPrivateSnapshot = async (
  address: string,
  bytes: Uint8Array,
  onStatus?: (text: string) => void
): Promise<RestoreFindEnd> => {
  const say = (text: string): void => onStatus?.(text);
  const end = (status: "failed" | "none", text: string): RestoreFindEnd => {
    say(text);

    return { status, text };
  };

  if (!autonomiAllowed()) return end("failed", AUTONOMI_OFF_TEXT);

  say(OPENING_PRIVATE_TEXT);

  const keys = await walletKeys(say, end);

  if ("status" in keys) return keys;

  let payload: ListPayload;

  try {
    payload = await openListPayload(bytes, keys.listKey);
  } catch (error) {
    if (isListPayloadError(error) && error.reason === "key") {
      return end("failed", NOT_THIS_WALLET_TEXT);
    }

    return end(
      "failed",
      `The OS snapshot could not be opened: ${sentence(messageOf(error))}`
    );
  }

  if (payload.wallet !== keys.wallet) return end("failed", OTHER_WALLET_TEXT);

  return {
    list: {
      ...listAppsOf(payload),
      listAddress: address,
      records: payload.records,
      savedAt: payload.savedAt,
      wallet: payload.wallet,
    },
    status: "found",
  };
};

let finding: Promise<RestoreFindEnd> | undefined;

export const findBackedUpList = (
  signal?: AbortSignal
): Promise<RestoreFindEnd> => {
  if (finding) return Promise.resolve({ status: "busy", text: BUSY_TEXT });

  publish({ finding: true, text: undefined });

  const look = find(signal)
    .catch((error: unknown): RestoreFindEnd => {
      const text = `The list could not be looked for: ${sentence(messageOf(error))}`;

      publish({ text });

      return { status: "failed", text };
    })
    .finally(() => {
      finding = undefined;
      publish({ finding: false });
    });

  finding = look;

  return look;
};

export const restoreProblem = (
  path: string,
  rootFs?: Pick<RootFileSystem, "mntMap">
): string | undefined => {
  const where = syncPath(path);

  if (
    !where ||
    !where.startsWith(`${HOME}/`) ||
    isOsPath(where) ||
    isProtectedPath(where)
  ) {
    return NOT_YOUR_FOLDER_TEXT;
  }
  if (REFUSED_FILE_EXTENSIONS.test(where) || isAntFile(where)) {
    return ACTIVE_NAME_TEXT;
  }
  if (getMountUrl(dirname(where), rootFs?.mntMap ?? {})) {
    return MOUNTED_FOLDER_TEXT;
  }

  return undefined;
};

export const antFileProblem = (
  path: string,
  rootFs?: Pick<RootFileSystem, "mntMap">
): string | undefined => {
  const where = syncPath(path);

  if (
    !where ||
    !where.startsWith(`${HOME}/`) ||
    !isAntFile(where) ||
    isOsPath(where) ||
    isProtectedPath(where)
  ) {
    return NOT_YOUR_FOLDER_TEXT;
  }
  if (getMountUrl(dirname(where), rootFs?.mntMap ?? {})) {
    return MOUNTED_FOLDER_TEXT;
  }

  return undefined;
};

export const newFolderBudget = (most = MAX_NEW_FOLDERS): FolderBudget => {
  let left = most;

  return {
    left: () => left,
    take: (count) => {
      if (count > left) return false;

      left -= count;

      return true;
    },
  };
};

const sameUpload = (
  upload: UploadedFile,
  other: undefined | UploadedFile
): boolean => other !== undefined && uploadKeyOf(upload) === uploadKeyOf(other);

const fileRefOf = (record: SyncRecord): AutonomiFileRef => {
  if (record.dataMap === undefined) return record.address;

  const dataMap = dataMapBytesOf(record.dataMap);

  if (!dataMap) throw new TypeError("The private file's DataMap is not one");

  return { dataMap };
};

const statOf = async (
  fs: RestoreFileSystem,
  path: string
): Promise<Awaited<ReturnType<RestoreFileSystem["stat"]>> | undefined> => {
  try {
    const stats = await fs.stat(path);

    return stats.size < 0 ? undefined : stats;
  } catch {
    return undefined;
  }
};

const tellFolder = (
  fs: RestoreFileSystem,
  path: string,
  { gone = false }: { gone?: boolean } = {}
): Promise<void> =>
  (gone
    ? fs.updateFolder(dirname(path), undefined, basename(path))
    : fs.updateFolder(dirname(path), basename(path))
  ).catch(() => {
    // empty
  });

const newFoldersOf = (folder: string, there: string): string[] => {
  const folders: string[] = [];

  for (
    let made = folder;
    made !== there && made !== "/";
    made = dirname(made)
  ) {
    folders.unshift(made);
  }

  return folders;
};

const makeFolder = async (
  fs: RestoreFileSystem,
  folder: string,
  budget: FolderBudget
): Promise<string | undefined> => {
  let missing = 0;
  let at = folder;

  // eslint-disable-next-line no-await-in-loop
  while (at !== "/" && at !== "." && !(await fs.exists(at))) {
    missing += 1;
    if (missing > budget.left()) return TOO_MANY_FOLDERS_TEXT;

    at = dirname(at);
  }

  if (at !== "/" && at !== "." && (await statOf(fs, at))?.isFile()) {
    return FILE_FOR_FOLDER_TEXT(at);
  }

  if (missing > 0) {
    if (!budget.take(missing)) return TOO_MANY_FOLDERS_TEXT;

    await fs.mkdirRecursive(folder);

    for (const made of newFoldersOf(folder, at)) {
      // eslint-disable-next-line no-await-in-loop
      if (await fs.exists(made)) await tellFolder(fs, made);
    }
  }

  return undefined;
};

const whatIsAt = async (
  fs: RestoreFileSystem,
  record: SyncRecord
): Promise<"nothing" | "other" | "same"> => {
  if (!(await fs.exists(record.path))) return "nothing";

  const stats = await statOf(fs, record.path);

  if (!stats?.isFile() || stats.size !== record.size) return "other";

  try {
    return (await blake3Hex(await fs.readFile(record.path))) === record.blake3
      ? "same"
      : "other";
  } catch {
    return "other";
  }
};

export const localCopyOf = async (
  fs: Pick<RestoreFileSystem, "exists" | "readFile">,
  record: SyncRecord
): Promise<Uint8Array | undefined> => {
  const copies = [...syncSnapshot().records.values()].filter(
    (copy) =>
      sameUpload(record, copy) &&
      copy.blake3 === record.blake3 &&
      copy.size === record.size &&
      copy.path !== record.path
  );

  for (const { path } of copies) {
    try {
      // eslint-disable-next-line no-await-in-loop
      if (await fs.exists(path)) {
        // eslint-disable-next-line no-await-in-loop
        const bytes = new Uint8Array(await fs.readFile(path));

        // eslint-disable-next-line no-await-in-loop
        if ((await blake3Hex(bytes)) === record.blake3) return bytes;
      }
    } catch {
      // empty
    }
  }

  return undefined;
};

const keepRecordOfFile = async (
  fs: RestoreFileSystem,
  record: SyncRecord
): Promise<boolean> => {
  const stats = await statOf(fs, record.path);

  return recordUploaded(
    stats ? { ...record, mtimeMs: stats.mtimeMs, size: stats.size } : record
  );
};

const takeBackRecord = async (
  fs: RestoreFileSystem,
  record: SyncRecord,
  held: boolean
): Promise<"nothing" | "other" | "same" | undefined> => {
  let now: "nothing" | "other" | "same" | undefined;

  try {
    now = await whatIsAt(fs, record);
  } catch {
    // empty
  }

  if (now !== "same" && (!held || now !== "nothing")) {
    await forgetSyncRecord(record.path, record).catch(() => false);
  }

  return now;
};

const isAntOf = async (
  fs: RestoreFileSystem,
  path: string,
  upload: UploadedFile
): Promise<boolean> => {
  try {
    const stats = await statOf(fs, path);

    if (!stats?.isFile() || stats.size > MAX_MANIFEST_BYTES) return false;

    const source = singleSourceOf(decodeManifest(await fs.readFile(path)));

    return (
      source !== undefined && sameUpload(upload, uploadedFileOfSource(source))
    );
  } catch {
    return false;
  }
};

const saveAntOf = async (
  fs: RestoreFileSystem,
  record: SyncRecord
): Promise<string | undefined> => {
  const saved = await saveAutonomiFile(
    {
      folder: dirname(record.path),
      fs,
      name: basename(record.path),
      size: record.size,
    },
    uploadedFileOf(record)
  );

  return saved.state === "saved" ? saved.path : undefined;
};

const savedAs = (
  antPath: string | undefined,
  as: "beside" | "restored"
): RestoredEntry =>
  antPath ? { antPath, state: as } : { state: "failed", text: NOT_SAVED_TEXT };

export const restoreRecord = async (
  record: SyncRecord,
  fs: RestoreFileSystem,
  { budget = newFolderBudget() }: { budget?: FolderBudget } = {}
): Promise<RestoredEntry> => {
  const problem = restoreProblem(record.path, fs.rootFs);

  if (problem) return { state: "failed", text: problem };

  try {
    const there = await whatIsAt(fs, record);

    if (there === "same") {
      return (await keepRecordOfFile(fs, record))
        ? { state: "here" }
        : { state: "failed", text: NOT_KEPT_TEXT };
    }

    if (there === "other") {
      return savedAs(await saveAntOf(fs, record), "beside");
    }

    const folderProblem = await makeFolder(fs, dirname(record.path), budget);

    if (folderProblem) return { state: "failed", text: folderProblem };

    const held = sameUpload(record, syncRecordOf(record.path));
    let antPath: string | undefined;

    try {
      if (!(await recordUploaded(record))) {
        return { state: "failed", text: NOT_KEPT_TEXT };
      }

      antPath = await saveAntOf(fs, record);
    } finally {
      if (!antPath) await takeBackRecord(fs, record, held);
    }

    return savedAs(antPath, "restored");
  } catch (error) {
    return { state: "failed", text: sentence(messageOf(error)) };
  }
};

const MOST_NUMBERED_NAMES = 100;

const freeBeside = async (
  fs: Pick<RestoreFileSystem, "exists">,
  path: string
): Promise<string> => {
  for (let copy = 1; copy <= MOST_NUMBERED_NAMES; copy += 1) {
    const candidate = join(
      dirname(path),
      iterateFileName(basename(path), copy)
    );

    // eslint-disable-next-line no-await-in-loop
    if (!(await fs.exists(candidate))) return candidate;
  }

  throw new Error("No free name for the Autonomi file");
};

export const restoreAntFile = async (
  file: KeptAntFile,
  fs: RestoreFileSystem,
  { budget = newFolderBudget() }: { budget?: FolderBudget } = {}
): Promise<RestoredEntry> => {
  const problem = antFileProblem(file.path, fs.rootFs);

  if (problem) return { state: "failed", text: problem };

  try {
    const bytes = Buffer.from(file.bytes);

    if (await fs.exists(file.path)) {
      const same = await fs
        .readFile(file.path)
        .then((there) => Buffer.from(there).equals(bytes))
        .catch(() => false);

      if (same) return { state: "here" };

      const beside = await freeBeside(fs, file.path);

      if (!(await fs.writeFile(beside, bytes, false))) {
        return { state: "failed", text: NOT_WRITTEN_TEXT };
      }
      await tellFolder(fs, beside);

      return { antPath: beside, state: "beside" };
    }

    const folderProblem = await makeFolder(fs, dirname(file.path), budget);

    if (folderProblem) return { state: "failed", text: folderProblem };
    if (!(await fs.writeFile(file.path, bytes, false))) {
      return { state: "failed", text: NOT_WRITTEN_TEXT };
    }
    await tellFolder(fs, file.path);

    return { antPath: file.path, state: "restored" };
  } catch (error) {
    return { state: "failed", text: sentence(messageOf(error)) };
  }
};

const writeDownloaded = async (
  fs: RestoreFileSystem,
  record: SyncRecord,
  bytes: Uint8Array
): Promise<RestoredEntry | undefined> => {
  const there = await whatIsAt(fs, record);

  if (there === "same") return undefined;
  if (there === "other") {
    await forgetSyncRecord(record.path, record).catch(() => false);

    return { state: "failed", text: OTHER_FILE_NOW_TEXT };
  }

  const held = sameUpload(record, syncRecordOf(record.path));
  let text = NOT_KEPT_TEXT;

  try {
    if (await recordUploaded(record)) {
      if (await fs.writeFile(record.path, Buffer.from(bytes), false)) {
        await tellFolder(fs, record.path);

        return undefined;
      }

      text = NOT_WRITTEN_TEXT;
    }
  } catch (error) {
    text = sentence(messageOf(error));
  }

  const now = await takeBackRecord(fs, record, held);

  if (now === "same") return undefined;

  return {
    state: "failed",
    text: now === "other" ? OTHER_FILE_NOW_TEXT : text,
  };
};

export const downloadRecord = async (
  record: SyncRecord,
  fs: RestoreFileSystem,
  {
    antPath,
    budget = newFolderBudget(),
    onProgress,
    signal,
  }: {
    antPath?: string;
    budget?: FolderBudget;
    onProgress?: (progress: AutonomiProgress) => void;
    signal?: AbortSignal;
  } = {}
): Promise<RestoredEntry> => {
  const problem = restoreProblem(record.path, fs.rootFs);

  if (problem) return { state: "failed", text: problem };

  try {
    const there = await whatIsAt(fs, record);

    if (there === "other") return { state: "failed", text: OTHER_FILE_TEXT };

    if (there === "nothing") {
      const bytes =
        (await localCopyOf(fs, record)) ??
        (await downloadFromAutonomi(fileRefOf(record), {
          maxBytes: Math.min(
            MAX_AUTONOMI_DOWNLOAD_BYTES,
            Math.max(1, record.size)
          ),
          onProgress,
          signal,
        }));

      if ((await blake3Hex(bytes)) !== record.blake3) {
        return { state: "failed", text: NOT_THE_SAME_TEXT };
      }

      const folderProblem = await makeFolder(fs, dirname(record.path), budget);

      if (folderProblem) return { state: "failed", text: folderProblem };

      const unwritten = await writeDownloaded(fs, record, bytes);

      if (unwritten) return unwritten;
    }

    await keepRecordOfFile(fs, record);

    const ants = [
      ...new Set(
        [antPath, `${record.path}${ANT_EXTENSION}`].filter(
          (path): path is string =>
            typeof path === "string" && dirname(path) === dirname(record.path)
        )
      ),
    ];

    for (const ant of ants) {
      if (
        // eslint-disable-next-line no-await-in-loop
        (await isAntOf(fs, ant, record)) &&
        // eslint-disable-next-line no-await-in-loop
        (await fs.deletePath(ant))
      ) {
        // eslint-disable-next-line no-await-in-loop
        await tellFolder(fs, ant, { gone: true });
      }
    }

    return { state: "restored" };
  } catch (error) {
    return { state: "failed", text: sentence(messageOf(error)) };
  }
};

export type RestoringRow =
  | { loaded?: number; state: "downloading"; total?: number }
  | { state: "restoring" };

export const notDownloadedText = (why: string): string =>
  `Not downloaded (${why.replace(/\.$/, "")}), so it is back as an Autonomi file: Download tries again.`;

export const restoreFile = async (
  record: SyncRecord,
  fs: RestoreFileSystem,
  {
    budget = newFolderBudget(),
    onProgress,
    signal,
  }: {
    budget?: FolderBudget;
    onProgress?: (progress: AutonomiProgress) => void;
    signal?: AbortSignal;
  } = {}
): Promise<RestoredEntry> => {
  const problem = restoreProblem(record.path, fs.rootFs);

  if (problem) return { state: "failed", text: problem };

  try {
    if ((await whatIsAt(fs, record)) !== "nothing") {
      return await restoreRecord(record, fs, { budget });
    }
  } catch (error) {
    return { state: "failed", text: sentence(messageOf(error)) };
  }

  const downloaded = await downloadRecord(record, fs, {
    budget,
    onProgress,
    signal,
  });

  if (downloaded.state !== "failed" || signal?.aborted) return downloaded;

  const kept = await restoreRecord(record, fs, { budget });

  return kept.state === "restored"
    ? { ...kept, text: notDownloadedText(downloaded.text) }
    : downloaded;
};

export const restoreEntries = async (
  records: readonly SyncRecord[],
  fs: RestoreFileSystem,
  {
    antFiles = [],
    onAntRow,
    onRow,
    signal,
  }: {
    antFiles?: readonly KeptAntFile[];
    onAntRow?: (path: string, row: RestoredEntry | RestoringRow) => void;
    onRow?: (path: string, row: RestoredEntry | RestoringRow) => void;
    signal?: AbortSignal;
  } = {}
): Promise<RestoredEntry[]> => {
  const budget = newFolderBudget();
  const done: RestoredEntry[] = [];
  type Job = [
    string,
    () => Promise<RestoredEntry>,
    typeof onAntRow | typeof onRow,
  ];
  const jobs: Job[] = [
    ...records.map((record): Job => [
      record.path,
      () =>
        restoreFile(record, fs, {
          budget,
          onProgress: (progress) => {
            if (progress.phase === "downloading") {
              onRow?.(record.path, {
                loaded: progress.loaded,
                state: "downloading",
                total: progress.total,
              });
            }
          },
          signal,
        }),
      onRow,
    ]),
    ...antFiles.map((file): Job => [
      file.path,
      () => restoreAntFile(file, fs, { budget }),
      onAntRow ?? onRow,
    ]),
  ];

  for (const [path, restore, tell] of jobs) {
    if (signal?.aborted) break;

    tell?.(path, { state: "restoring" });

    // eslint-disable-next-line no-await-in-loop
    const entry = await restore();

    done.push(entry);
    tell?.(path, entry);
  }

  return done;
};

export const resetRestore = (): void => {
  finding = undefined;
  state = NOT_FINDING;
  listeners.forEach((listener) => listener());
};
