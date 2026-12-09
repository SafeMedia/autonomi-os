import { basename, dirname, join } from "path";
import { getMountUrl } from "contexts/fileSystem/core";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import { isAntFile } from "utils/apps/antManifest";
import { isProtectedPath } from "utils/apps/fileHandles";
import { forgetSyncRecord, type SyncRecord } from "utils/apps/fileSync";
import {
  inWritableLayer,
  isOsPath,
  isUserFile,
} from "utils/apps/fileSyncState";
import { HOME } from "utils/constants";


export const MOST_FILES = 50_000;

type Stats = {
  isDirectory: () => boolean;
  isFile?: () => boolean;
  mtimeMs: number;
  size: number;
};

export type ClearFileSystem = {
  deletePath: (path: string) => Promise<boolean>;
  readdir: (path: string) => Promise<string[]>;
  stat: (path: string) => Promise<Stats>;
  updateFolder?: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => unknown;
};

export type ClearPlan = {
  files: string[];
  localOnly: string[];
  truncated: boolean;
};

const isOnAutonomiAsItIs = (
  record: SyncRecord | undefined,
  stats: Stats
): boolean =>
  Boolean(record) &&
  record?.size === stats.size &&
  Math.round(record.mtimeMs) === Math.round(stats.mtimeMs);

const entryOf = async (
  path: string,
  rootFs: RootFileSystem | undefined,
  records: ReadonlyMap<string, SyncRecord>,
  fs: ClearFileSystem
): Promise<
  { kind: "file"; localOnly: boolean } | { kind: "folder" } | { kind: "skip" }
> => {
  if (
    isProtectedPath(path) ||
    isOsPath(path) ||
    getMountUrl(path, rootFs?.mntMap ?? {})
  ) {
    return { kind: "skip" };
  }

  let stats: Stats;

  try {
    stats = await fs.stat(path);
  } catch {
    return { kind: "skip" };
  }

  if (stats.isDirectory()) return { kind: "folder" };

  const ant = isAntFile(path);
  const mine =
    (await isUserFile(path, stats, rootFs, records)) ||
    (ant &&
      Boolean(rootFs) &&
      (await inWritableLayer(path, rootFs as RootFileSystem)));

  if (!mine) return { kind: "skip" };

  return {
    kind: "file",
    localOnly: !ant && !isOnAutonomiAsItIs(records.get(path), stats),
  };
};

export const planClear = async (
  fs: ClearFileSystem,
  rootFs: RootFileSystem | undefined,
  records: ReadonlyMap<string, SyncRecord>
): Promise<ClearPlan> => {
  const files: string[] = [];
  const localOnly: string[] = [];
  const folders = [HOME];
  let seen = 0;

  while (folders.length > 0 && seen <= MOST_FILES) {
    const folder = folders.shift() as string;
    // eslint-disable-next-line no-await-in-loop
    const names = await fs.readdir(folder).catch(() => [] as string[]);

    for (const name of names) {
      const path = join(folder, name);

      seen += 1;
      if (seen > MOST_FILES) break;

      // eslint-disable-next-line no-await-in-loop
      const entry = await entryOf(path, rootFs, records, fs);

      if (entry.kind === "folder") folders.push(path);
      else if (entry.kind === "file") {
        files.push(path);
        if (entry.localOnly) localOnly.push(path);
      }
    }
  }

  return { files, localOnly, truncated: seen > MOST_FILES };
};

export const clearFiles = async (
  fs: ClearFileSystem,
  plan: Pick<ClearPlan, "files">,
  records: ReadonlyMap<string, SyncRecord>
): Promise<{ deleted: number; failed: number }> => {
  let deleted = 0;
  let failed = 0;

  for (const path of plan.files) {
    try {
      // eslint-disable-next-line no-await-in-loop
      if (await fs.deletePath(path)) {
        deleted += 1;

        const record = records.get(path);

        // eslint-disable-next-line no-await-in-loop
        if (record) await forgetSyncRecord(path, record);
        fs.updateFolder?.(dirname(path), undefined, basename(path));
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { deleted, failed };
};
