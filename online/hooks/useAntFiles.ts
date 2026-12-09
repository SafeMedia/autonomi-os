import { useEffect } from "react";
import { useFileSystemActions, useFs, useRootFs } from "contexts/fileSystem";
import { isShippedFile } from "utils/apps/fileSyncState";
import { type AntIndexStorage, setAntIndexStorage } from "utils/assistant";

const asked = <T>(
  call: (done: (error?: Error | null, value?: T) => void) => void
): Promise<T> =>
  new Promise((resolve, reject) => {
    call((error, value) => {
      if (error) reject(error);
      else resolve(value as T);
    });
  });

const useAntFiles = (): void => {
  const { mkdirRecursive } = useFileSystemActions();
  const fs = useFs();
  const rootFs = useRootFs();

  useEffect(() => {
    if (!fs || !rootFs) return;

    const storage: AntIndexStorage = {
      isMounted: (path) =>
        Object.keys(rootFs.mntMap ?? {}).some(
          (mounted) =>
            mounted !== "/" &&
            (path === mounted || path.startsWith(`${mounted}/`))
        ),
      mkdirRecursive,
      readdir: (path) => asked<string[]>((done) => fs.readdir(path, done)),
      readFile: (path) => asked<Buffer>((done) => fs.readFile(path, done)),
      stat: async (path) => {
        const stats = await asked<{
          isDirectory: () => boolean;
          mtimeMs: number;
          size: number;
        }>((done) => fs.stat(path, done));
        const directory = stats.isDirectory();

        return {
          isDirectory: () => directory,
          mtimeMs: stats.mtimeMs,
          shipped: !directory && (await isShippedFile(path, rootFs)),
          size: stats.size,
        };
      },
      unlink: (path) => asked<void>((done) => fs.unlink(path, done)),
      writeFile: (path, data) =>
        asked<void>((done) => fs.writeFile(path, Buffer.from(data), done)),
    };

    setAntIndexStorage(storage);
  }, [fs, mkdirRecursive, rootFs]);
};

export default useAntFiles;
