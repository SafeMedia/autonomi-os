import { basename, dirname } from "path";
import type OverlayFS from "browserfs/dist/node/backend/OverlayFS";
import { type FileSystem } from "browserfs/dist/node/core/file_system";
import { getMountUrl } from "contexts/fileSystem/core";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import { isAntFile } from "utils/apps/antManifest";
import {
  isCatalogText,
  MAX_CATALOG_FILE_BYTES,
  mayBeAutoTubeFile,
} from "utils/apps/autoTubeFiles";
import { isAppDataPath } from "utils/apps/fileHandles";
import {
  AUTONOMI_SYNC_RECORDS,
  refreshSyncRecord,
  syncPath,
  type SyncRecord,
} from "utils/apps/fileSync";
import {
  AUTONOMI_UPLOADS_HISTORY,
  AUTONOMI_UPLOADS_RECORD,
} from "utils/apps/uploads";
import {
  AUTOTUBE_DATA_FOLDER,
  ICON_CACHE,
  SAVE_PATH,
  SESSION_FILE,
  SHORTCUT_EXTENSION,
  SYNC_CHANGED_ICON,
  SYNC_PENDING_ICON,
  SYSTEM_FILES,
  SYSTEM_PATHS,
} from "utils/constants";
import { getExtension } from "utils/functions";


export type SyncState = "changed" | "notUploaded" | "uploaded";

export const NOT_UPLOADED_TEXT =
  "The OS has no record of this file on the Autonomi network. Saving an OS snapshot keeps its address if the network has it already, for free, or uploads it after showing the price. AutoScan can check it now.";
export const CHANGED_TEXT =
  "This file has changed and has not been updated on the network.";

export type SyncBadge = { icon: string; text: string };

export const SYNC_BADGES: Readonly<
  Record<Exclude<SyncState, "uploaded">, SyncBadge>
> = {
  changed: { icon: SYNC_CHANGED_ICON, text: CHANGED_TEXT },
  notUploaded: { icon: SYNC_PENDING_ICON, text: NOT_UPLOADED_TEXT },
};

export const syncBadgeOf = (state?: SyncState): SyncBadge | undefined =>
  state === "changed" || state === "notUploaded"
    ? SYNC_BADGES[state]
    : undefined;

export type SyncFileStats = {
  isDirectory: () => boolean;
  isFile?: () => boolean;
  mtimeMs: number;
  size: number;
};

export type SyncStateFileSystem = {
  readFile: (path: string) => Promise<Buffer>;
  rootFs?: RootFileSystem;
};

const HASH_SLICE = 1024 * 1024;
const MAX_HASHES = 256;
const OS_DOCUMENTS = [
  AUTONOMI_SYNC_RECORDS,
  AUTONOMI_UPLOADS_HISTORY,
  AUTONOMI_UPLOADS_RECORD,
];

export const isOsDocument = (path: string): boolean =>
  OS_DOCUMENTS.some(
    (file) =>
      path === file || (path.startsWith(`${file}.`) && path.endsWith(".bad"))
  );

const isAtOrUnder = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

const isOsFolder = (path: string): boolean =>
  path.split("/").includes(".index") ||
  isAtOrUnder(path, ICON_CACHE) ||
  isAppDataPath(path) ||
  isAtOrUnder(path, AUTOTUBE_DATA_FOLDER);

const isOsFile = (path: string): boolean =>
  SYSTEM_FILES.has(basename(path)) ||
  SYSTEM_PATHS.has(path) ||
  path === SESSION_FILE ||
  isOsFolder(path) ||
  OS_DOCUMENTS.some(
    (file) =>
      path === file || (path.startsWith(`${file}.`) && path.endsWith(".bad"))
  );

export const isOsPath = (path: string): boolean => {
  if (path === "/") return false;

  const where = syncPath(path);

  return !where || isOsFile(where);
};

const layersOf = (
  rootFs: RootFileSystem
): { readable: FileSystem; writable: FileSystem } | undefined => {
  try {
    const overlay =
      typeof rootFs._getFs === "function"
        ? (rootFs._getFs("/")?.fs as Partial<OverlayFS> | undefined)
        : undefined;

    return typeof overlay?.getOverlayedFileSystems === "function"
      ? overlay.getOverlayedFileSystems()
      : undefined;
  } catch {
    return undefined;
  }
};

export const writableLayerOf = (
  rootFs: RootFileSystem
): FileSystem | undefined => layersOf(rootFs)?.writable;

export const readableLayerOf = (
  rootFs: RootFileSystem
): FileSystem | undefined => layersOf(rootFs)?.readable;

export const isShippedFile = (
  path: string,
  rootFs: RootFileSystem
): Promise<boolean> =>
  new Promise((resolve) => {
    try {
      const layers = layersOf(rootFs);

      if (!layers) {
        resolve(false);
        return;
      }

      layers.writable.stat(path, false, (writableError) => {
        if (!writableError) {
          resolve(false);
          return;
        }

        layers.readable.stat(path, false, (readableError, stats) =>
          resolve(!readableError && Boolean(stats) && !stats?.isDirectory())
        );
      });
    } catch {
      resolve(false);
    }
  });

export const inWritableLayer = (
  path: string,
  rootFs: RootFileSystem
): Promise<boolean> =>
  new Promise((resolve) => {
    try {
      const writable = writableLayerOf(rootFs);

      if (!writable) {
        resolve(false);
        return;
      }

      writable.stat(path, false, (error, stats) =>
        resolve(!error && Boolean(stats) && !stats?.isDirectory())
      );
    } catch {
      resolve(false);
    }
  });

export const isUserFilePath = (
  path: string,
  rootFs?: RootFileSystem
): boolean => {
  const where = syncPath(path);

  return Boolean(
    where &&
    rootFs &&
    getExtension(where) !== SHORTCUT_EXTENSION &&
    !isAntFile(where) &&
    !isOsFile(where) &&
    !getMountUrl(dirname(where), rootFs.mntMap ?? {})
  );
};

export const isUserFile = async (
  path: string,
  stats: Pick<SyncFileStats, "isDirectory" | "isFile">,
  rootFs?: RootFileSystem,
  records?: ReadonlyMap<string, SyncRecord>
): Promise<boolean> => {
  const where = syncPath(path);

  if (
    !where ||
    !rootFs ||
    !isUserFilePath(where, rootFs) ||
    stats.isDirectory() ||
    stats.isFile?.() === false
  ) {
    return false;
  }

  return records?.has(where) === true || inWritableLayer(where, rootFs);
};

const nextTask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

export const blake3Hex = async (bytes: Uint8Array): Promise<string> => {
  const [{ blake3 }, { bytesToHex }] = await Promise.all([
    import("@noble/hashes/blake3"),
    import("@noble/hashes/utils"),
  ]);
  const hash = blake3.create({});
  const view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let offset = 0; offset < view.length; offset += HASH_SLICE) {
    // eslint-disable-next-line no-await-in-loop
    if (offset > 0) await nextTask();
    hash.update(view.subarray(offset, offset + HASH_SLICE));
  }

  return bytesToHex(hash.digest());
};

const autoTubeFiles = new Map<string, Promise<boolean>>();

const isAutoTubeFile = (
  path: string,
  { mtimeMs, size }: Pick<SyncFileStats, "mtimeMs" | "size">,
  readFile: SyncStateFileSystem["readFile"]
): Promise<boolean> => {
  if (!mayBeAutoTubeFile(path) || size > MAX_CATALOG_FILE_BYTES) {
    return Promise.resolve(false);
  }

  const key = `${path}\n${size}\n${mtimeMs}`;
  const known = autoTubeFiles.get(key);

  if (known) return known;

  const told = readFile(path).then(
    (bytes) => isCatalogText(bytes.toString("utf8")),
    () => false
  );

  autoTubeFiles.set(key, told);
  if (autoTubeFiles.size > MAX_HASHES) {
    const [oldest] = autoTubeFiles.keys();

    autoTubeFiles.delete(oldest);
  }

  return told;
};

const hashes = new Map<string, Promise<string | undefined>>();
let hashing: Promise<unknown> = Promise.resolve();

const fileHash = (
  path: string,
  { mtimeMs, size }: Pick<SyncFileStats, "mtimeMs" | "size">,
  readFile: SyncStateFileSystem["readFile"]
): Promise<string | undefined> => {
  const key = `${path}\n${size}\n${mtimeMs}`;
  const known = hashes.get(key);

  if (known) return known;

  const hashed = hashing.then(async (): Promise<string | undefined> => {
    try {
      const bytes = await readFile(path);

      if (bytes.length !== size) return undefined;

      return await blake3Hex(bytes);
    } catch {
      return undefined;
    }
  });

  hashing = hashed;
  hashes.set(key, hashed);
  hashed.then((hash) => {
    if (!hash && hashes.get(key) === hashed) hashes.delete(key);
  });

  if (hashes.size > MAX_HASHES) {
    const [oldest] = hashes.keys();

    hashes.delete(oldest);
  }

  return hashed;
};

const isEmulatorState = (path: string): boolean => isAtOrUnder(path, SAVE_PATH);

export const syncStateOf = async (
  path: string,
  stats: SyncFileStats,
  records: ReadonlyMap<string, SyncRecord>,
  { readFile, rootFs }: SyncStateFileSystem
): Promise<SyncState | undefined> => {
  const where = syncPath(path);

  if (
    !where ||
    isEmulatorState(where) ||
    !(await isUserFile(where, stats, rootFs, records)) ||
    (await isAutoTubeFile(where, stats, readFile))
  ) {
    return undefined;
  }

  const record = records.get(where);

  if (!record) return "notUploaded";
  if (record.size === stats.size && record.mtimeMs === stats.mtimeMs) {
    return "uploaded";
  }
  if (record.size !== stats.size) return "changed";

  const hash = await fileHash(where, stats, readFile);

  if (!hash) return undefined;
  if (hash !== record.blake3) return "changed";

  refreshSyncRecord(where, {
    blake3: hash,
    mtimeMs: stats.mtimeMs,
    size: stats.size,
  }).catch(() => {
    // empty
  });

  return "uploaded";
};

export const resetSyncHashes = (): void => {
  hashes.clear();
  autoTubeFiles.clear();
  hashing = Promise.resolve();
};
