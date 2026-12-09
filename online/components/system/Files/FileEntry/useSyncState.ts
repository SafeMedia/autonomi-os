import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { type FileStat } from "components/system/Files/FileManager/functions";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import {
  subscribeSync,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import {
  isUserFilePath,
  type SyncState,
  syncStateOf,
} from "utils/apps/fileSyncState";

const noRecord = (): undefined => undefined;
const notLoaded = (): boolean => false;
const recordsLoaded = (): boolean => syncSnapshot().loaded;

const useSyncState = (
  path: string,
  stats: FileStat,
  shown: boolean
): SyncState | undefined => {
  const { readFile, stat } = useFileSystemActions();
  const rootFs = useRootFs();
  const recordOfPath = useCallback(
    (): SyncRecord | undefined => syncRecordOf(path),
    [path]
  );
  const record = useSyncExternalStore(subscribeSync, recordOfPath, noRecord);
  const loaded = useSyncExternalStore(subscribeSync, recordsLoaded, notLoaded);
  const [state, setState] = useState<SyncState>();

  useEffect(() => {
    let current = true;

    if (
      shown &&
      (!loaded ||
        !rootFs ||
        stats.isDirectory() ||
        !isUserFilePath(path, rootFs))
    ) {
      setState(undefined);
    } else if (shown && rootFs) {
      stat(path)
        .then((now) =>
          syncStateOf(path, now, syncSnapshot().records, { readFile, rootFs })
        )
        .then((found) => {
          if (current) setState(found);
        })
        .catch(() => {
          if (current) setState(undefined);
        });
    }

    return () => {
      current = false;
    };
  }, [
    loaded,
    path,
    readFile,
      record,
    rootFs,
    shown,
    stat,
    stats,
  ]);

  return state;
};

export default useSyncState;
