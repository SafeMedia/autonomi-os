import { join } from "path";
import { type FileSystem } from "browserfs/dist/node/core/file_system";
import type Stats from "browserfs/dist/node/core/node_fs_stats";
import { getMountUrl } from "contexts/fileSystem/core";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import { decodeManifest, isAntFile } from "utils/apps/antManifest";
import { isProtectedPath } from "utils/apps/fileHandles";
import { isOsPath, writableLayerOf } from "utils/apps/fileSyncState";
import { HOME } from "utils/constants";


export type KeptAntFile = { bytes: Uint8Array; path: string };

export type AntFilesStorage = {
  readFile: (path: string) => Promise<Buffer>;
  rootFs: RootFileSystem;
};

export const MAX_SCAN_ENTRIES = 20_000;
export const MAX_ANT_FILES = 2000;
export const MAX_ANT_FILE_BYTES = 1024 * 1024;
export const MAX_ANT_FILES_BYTES = 4 * 1024 * 1024;
export const MAX_LISTED_ANT_FILES = 5000;

export type FoundAntFile = { path: string; size: number };

export type ListedAntFile = FoundAntFile & { bytes?: Uint8Array };

const ENTRIES_PER_IDLE = 64;
const IDLE_TIMEOUT_MS = 1000;

let storage: AntFilesStorage | undefined;

export const setAntFilesStorage = (next?: AntFilesStorage): void => {
  storage = next;
};

const idle = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(resolve, 0);
    }
  });

const namesIn = (layer: FileSystem, folder: string): Promise<string[]> =>
  new Promise((resolve) => {
    try {
      layer.readdir(folder, (error, names) =>
        resolve(error || !names ? [] : names)
      );
    } catch {
      resolve([]);
    }
  });

const statOf = (layer: FileSystem, path: string): Promise<Stats | undefined> =>
  new Promise((resolve) => {
    try {
      layer.stat(path, false, (error, stats) =>
        resolve(error ? undefined : stats)
      );
    } catch {
      resolve(undefined);
    }
  });

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const holdsPrivateKey = (bytes: Uint8Array): boolean => {
  try {
    return decodeManifest(bytes).entries.some(
      ({ source }) => source.kind === "embedded"
    );
  } catch {
    return false;
  }
};

export const findAntFiles = async (
  given: AntFilesStorage | undefined = storage
): Promise<FoundAntFile[]> => {
  const layer = given && writableLayerOf(given.rootFs);

  if (!given || !layer) return [];

  const found: FoundAntFile[] = [];
  const folders = [HOME];
  let entries = 0;

  for (
    let folder = folders.shift();
    folder !== undefined && entries <= MAX_SCAN_ENTRIES;
    folder = folders.shift()
  ) {
    // eslint-disable-next-line no-await-in-loop
    const names = (await namesIn(layer, folder)).sort(byName);

    for (const name of names) {
      entries += 1;
      if (entries > MAX_SCAN_ENTRIES) break;
      // eslint-disable-next-line no-await-in-loop
      if (entries % ENTRIES_PER_IDLE === 0) await idle();

      const path = join(folder, name);

      if (!isOsPath(path)) {
        // eslint-disable-next-line no-await-in-loop
        const stats = await statOf(layer, path);

        if (stats?.isDirectory()) {
          if (!getMountUrl(path, given.rootFs.mntMap ?? {})) {
            folders.push(path);
          }
        } else if (
          stats?.isFile() &&
          isAntFile(path) &&
          !isProtectedPath(path) &&
          stats.size > 0
        ) {
          found.push({ path, size: stats.size });
        }
      }
    }
  }

  return found.sort((a, b) => byName(a.path, b.path));
};

export const listAntFiles = async (
  given: AntFilesStorage | undefined = storage
): Promise<ListedAntFile[]> => {
  if (!given) return [];

  const listed: ListedAntFile[] = [];

  for (const file of (await findAntFiles(given)).slice(
    0,
    MAX_LISTED_ANT_FILES
  )) {
    let bytes: Uint8Array | undefined;

    if (file.size <= MAX_ANT_FILE_BYTES) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const read = Uint8Array.from(await given.readFile(file.path));

        if (read.length > 0 && read.length <= MAX_ANT_FILE_BYTES) bytes = read;
      } catch {
        // empty
      }
    }
    listed.push(bytes ? { ...file, bytes } : file);
    // eslint-disable-next-line no-await-in-loop
    if (listed.length % ENTRIES_PER_IDLE === 0) await idle();
  }

  return listed;
};

export const privateAntFiles = async (
  given: AntFilesStorage | undefined = storage
): Promise<KeptAntFile[]> => {
  if (!given) return [];

  const kept: KeptAntFile[] = [];
  let total = 0;

  for (const { path, size } of (await findAntFiles(given)).filter(
    (file) => file.size <= MAX_ANT_FILE_BYTES
  )) {
    if (kept.length >= MAX_ANT_FILES) break;
    if (total + size <= MAX_ANT_FILES_BYTES) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const bytes = Uint8Array.from(await given.readFile(path));

        if (
          bytes.length <= MAX_ANT_FILE_BYTES &&
          total + bytes.length <= MAX_ANT_FILES_BYTES &&
          holdsPrivateKey(bytes)
        ) {
          kept.push({ bytes, path });
          total += bytes.length;
        }
      } catch {
        // empty
      }
    }
  }

  return kept;
};

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

export const mergeAntFiles = (
  here: readonly KeptAntFile[],
  saved: readonly KeptAntFile[]
): KeptAntFile[] => {
  const byPath = new Map<string, KeptAntFile>();

  for (const file of [...here, ...saved]) {
    if (!byPath.has(file.path)) byPath.set(file.path, file);
  }

  const merged: KeptAntFile[] = [];
  let total = 0;

  for (const file of byPath.values()) {
    if (merged.length >= MAX_ANT_FILES) break;
    if (total + file.bytes.length <= MAX_ANT_FILES_BYTES) {
      merged.push(file);
      total += file.bytes.length;
    }
  }

  return merged.sort((a, b) => byName(a.path, b.path));
};

export const sameAntFiles = (
  a: readonly KeptAntFile[],
  b: readonly KeptAntFile[]
): boolean => {
  if (a.length !== b.length) return false;

  const byPath = new Map(b.map((file) => [file.path, file.bytes]));

  return a.every(({ bytes, path }) => {
    const other = byPath.get(path);

    return other !== undefined && sameBytes(bytes, other);
  });
};
