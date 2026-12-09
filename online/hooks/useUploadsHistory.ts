import { useEffect } from "react";
import { useFileSystemActions, useFs, useRootFs } from "contexts/fileSystem";
import { setAppDataStorage } from "utils/apps/appSnapshot";
import { loadSyncRecords, setSyncStorage } from "utils/apps/fileSync";
import { setFollowedStorage } from "utils/apps/followedCatalogs";
import { setPendingStorage } from "utils/apps/pendingSync";
import { setAntFilesStorage } from "utils/apps/privateAntFiles";
import {
  loadUploadsHistory,
  setUploadsStorage,
  type UploadsStorage,
} from "utils/apps/uploads";

const isMissing = (error: unknown): boolean =>
  (error as { code?: unknown } | undefined)?.code === "ENOENT";

const restoreLeftUploads = (): void => {
  import("utils/apps/autonomiUpload")
    .then((uploads) => uploads.restoreLeftUploads())
    .catch(() => {
      // empty
    });
  import("utils/apps/batchUpload")
    .then((batches) => batches.restoreLeftBatches())
    .catch(() => {
      // empty
    });
};

const useUploadsHistory = (): void => {
  const { lstat, mkdirRecursive, updateFolder, writeFile } =
    useFileSystemActions();
  const fs = useFs();
  const rootFs = useRootFs();

  useEffect(() => {
    if (!rootFs || !fs) return;

    const storage: UploadsStorage = {
      exists: (path) =>
        lstat(path).then(
          () => true,
          (error: unknown) => {
            if (isMissing(error)) return false;

            throw error;
          }
        ),
      mkdirRecursive,
      readFile: (path) =>
        new Promise((resolve, reject) => {
          fs.readFile(path, (error, data) => {
            if (error || !data) {
              reject(error ?? new Error(`${path} could not be read`));
            } else {
              resolve(data);
            }
          });
        }),
      updateFolder,
      writeFile,
    };

    setUploadsStorage(storage);
    setSyncStorage(storage);
    setFollowedStorage({
      ...storage,
      stat: async (path) => {
        const { mtimeMs, size } = await lstat(path);

        return { mtimeMs, size };
      },
    });
    setPendingStorage({ readFile: storage.readFile, rootFs });
    setAntFilesStorage({ readFile: storage.readFile, rootFs });
    setAppDataStorage({ readFile: storage.readFile, rootFs });
    loadUploadsHistory();
    loadSyncRecords();
    restoreLeftUploads();
  }, [fs, lstat, mkdirRecursive, rootFs, updateFolder, writeFile]);
};

export default useUploadsHistory;
