import { basename, dirname, join } from "path";
import { useCallback } from "react";
import {
  shortcutBaseName,
  shortcutBaseUrl,
  shortcutContents,
} from "components/apps/AppStore/functions";
import { useFileSystemActions } from "contexts/fileSystem";
import { isShippedPid } from "utils/apps/registryState";
import { SHORTCUT_EXTENSION, START_MENU_PATH } from "utils/constants";


const MAX_FOLDER_DEPTH = 2;
const MAX_FOLDER_ENTRIES = 512;

export type ShortcutRequest = {
  folder?: string;
  icon: string;
  id: string;
  name: string;
  pid: string;
  publisher: string;
};

type Shortcuts = {
  removeShortcuts: (pid: string) => Promise<void>;
  writeShortcut: (request: ShortcutRequest) => Promise<string | undefined>;
};

const useShortcuts = (): Shortcuts => {
  const { deletePath, exists, readdir, readFile, updateFolder, writeFile } =
    useFileSystemActions();
  const findShortcuts = useCallback(
    async (pid: string): Promise<string[]> => {
      const search = async (
        directory: string,
        depth: number
      ): Promise<string[]> => {
        let entries: string[] = [];

        try {
          entries = (await readdir(directory)).slice(0, MAX_FOLDER_ENTRIES);
        } catch {
          return [];
        }

        const matches = await Promise.all(
          entries.map(async (entry): Promise<string[]> => {
            const path = join(directory, entry);

            if (!entry.endsWith(SHORTCUT_EXTENSION)) {
              return depth < MAX_FOLDER_DEPTH ? search(path, depth + 1) : [];
            }

            try {
              return shortcutBaseUrl((await readFile(path)).toString()) === pid
                ? [path]
                : [];
            } catch {
              return [];
            }
          })
        );

        return matches.flat();
      };

      return (await search(START_MENU_PATH, 0)).sort(
        (a, b) => a.split("/").length - b.split("/").length
      );
    },
    [readFile, readdir]
  );
  const removeShortcuts = useCallback(
    async (pid: string): Promise<void> => {
      if (isShippedPid(pid)) return;

      const paths = await findShortcuts(pid);

      await Promise.all(
        paths.map(async (path) => {
          if (await deletePath(path)) {
            await updateFolder(dirname(path), undefined, basename(path));
          }
        })
      );
    },
    [deletePath, findShortcuts, updateFolder]
  );
  const writeShortcut = useCallback(
    async ({
      folder,
      icon,
      id,
      name,
      pid,
      publisher,
    }: ShortcutRequest): Promise<string | undefined> => {
      const contents = shortcutContents({
        comment: publisher ? `by ${publisher}` : undefined,
        icon,
        pid,
      });
      const [ownShortcut] = await findShortcuts(pid);

      if (ownShortcut) return ownShortcut;

      const baseName = shortcutBaseName(name, id);
      const folderName = folder ? basename(folder) : "";
      const directory =
        folderName && folderName !== "." && folderName !== ".."
          ? join(START_MENU_PATH, folderName)
          : START_MENU_PATH;
      const tryWrite = async (
        fileName: string
      ): Promise<string | undefined> => {
        const path = join(directory, fileName);

        if (await exists(path)) return undefined;
        if (!(await writeFile(path, contents, true))) return undefined;
        await updateFolder(directory, fileName);

        return path;
      };

      return (
        (await tryWrite(`${baseName}${SHORTCUT_EXTENSION}`)) ??
        (await tryWrite(`${baseName} (${id})${SHORTCUT_EXTENSION}`))
      );
    },
    [exists, findShortcuts, updateFolder, writeFile]
  );

  return { removeShortcuts, writeShortcut };
};

export default useShortcuts;
