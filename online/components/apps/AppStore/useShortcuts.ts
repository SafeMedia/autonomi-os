import { basename, dirname, join } from "path";
import { useCallback } from "react";
import {
  shortcutBaseName,
  shortcutBaseUrl,
  shortcutContents,
} from "components/apps/AppStore/functions";
import { getCachedShortcut } from "components/system/Files/FileEntry/functions";
import { useFileSystemActions } from "contexts/fileSystem";
import { isOfficialKey, OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import { type InstalledApp } from "utils/apps/packStore";
import { isShippedAppId, isShippedPid } from "utils/apps/registryState";
import { SHORTCUT_EXTENSION, START_MENU_PATH } from "utils/constants";


const MAX_FOLDER_DEPTH = 2;
const MAX_FOLDER_ENTRIES = 512;

export const OTHER_APPS_FOLDER = "Other Apps";
const OTHER_APPS_PATH = join(START_MENU_PATH, OTHER_APPS_FOLDER);

export const isThirdPartyApp = ({
  identity,
  publisherKey,
}: Pick<InstalledApp, "identity" | "publisherKey">): boolean =>
  !isShippedAppId(identity) && !isOfficialKey(publisherKey, OFFICIAL_PACK_KEYS);

export const shortcutFolderOf = (
  app: Pick<InstalledApp, "identity" | "publisherKey">
): string | undefined => (isThirdPartyApp(app) ? OTHER_APPS_FOLDER : undefined);

export type ShortcutRequest = {
  folder?: string;
  icon: string;
  id: string;
  name: string;
  pid: string;
  publisher: string;
};

export type ShortcutMove = Pick<ShortcutRequest, "id" | "name" | "pid"> & {
  folder: string;
};

type Shortcuts = {
  moveShortcut: (move: ShortcutMove) => Promise<string | undefined>;
  removeShortcuts: (pid: string) => Promise<void>;
  writeShortcut: (request: ShortcutRequest) => Promise<string | undefined>;
};

let lastChange: Promise<unknown> = Promise.resolve();

const oneAtATime = <T>(change: () => Promise<T>): Promise<T> => {
  const run = lastChange.then(change, change);

  lastChange = run.catch(() => {
    // empty
  });

  return run;
};

const folderPath = (folder?: string): string => {
  const folderName = folder ? basename(folder) : "";

  return folderName && folderName !== "." && folderName !== ".."
    ? join(START_MENU_PATH, folderName)
    : START_MENU_PATH;
};

const shippedBaseUrl = (path: string): string | undefined => {
  const { pid, url } = getCachedShortcut(path);

  return pid || url ? pid : undefined;
};

const isAtTop = (path: string): boolean => dirname(path) === START_MENU_PATH;

const useShortcuts = (): Shortcuts => {
  const {
    deletePath,
    exists,
    mkdirRecursive,
    readdir,
    readFile,
    rmdir,
    updateFolder,
    writeFile,
  } = useFileSystemActions();
  const findShortcuts = useCallback(
    async (pid: string, unread = false): Promise<string[]> => {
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
              const baseUrl =
                (unread ? shippedBaseUrl(path) : undefined) ??
                shortcutBaseUrl((await readFile(path)).toString());

              return baseUrl === pid ? [path] : [];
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
  const deleteShortcut = useCallback(
    async (path: string): Promise<void> => {
      if (await deletePath(path)) {
        await updateFolder(dirname(path), undefined, basename(path));
      }
    },
    [deletePath, updateFolder]
  );
  const removeOtherAppsIfEmpty = useCallback(async (): Promise<void> => {
    let left: string[];

    try {
      left = await readdir(OTHER_APPS_PATH);
    } catch {
      return;
    }

    if (
      left.length === 0 &&
      (await rmdir(OTHER_APPS_PATH).catch(() => false))
    ) {
      await updateFolder(START_MENU_PATH, undefined, OTHER_APPS_FOLDER);
    }
  }, [readdir, rmdir, updateFolder]);
  const writeIn = useCallback(
    async (
      directory: string,
      [fileName, otherName]: [string, string],
      contents: Buffer | string
    ): Promise<string | undefined> => {
      const making =
        directory === OTHER_APPS_PATH && !(await exists(directory));
      const tryWrite = async (name: string): Promise<string | undefined> => {
        const path = join(directory, name);

        if (await exists(path)) return undefined;

        return (await writeFile(path, contents, true).catch(() => false))
          ? path
          : undefined;
      };

      if (making) await mkdirRecursive(directory);

      const written = (await tryWrite(fileName)) ?? (await tryWrite(otherName));

      if (!written) {
        if (making) await removeOtherAppsIfEmpty();

        return undefined;
      }
      if (making) await updateFolder(START_MENU_PATH, basename(directory));
      await updateFolder(directory, basename(written));

      return written;
    },
    [exists, mkdirRecursive, removeOtherAppsIfEmpty, updateFolder, writeFile]
  );
  const moveInto = useCallback(
    async (
      found: string[],
      directory: string,
      { id, name, pid }: Pick<ShortcutRequest, "id" | "name" | "pid">
    ): Promise<string | undefined> => {
      const atTop = found.filter(
        (path) => isAtTop(path) && shippedBaseUrl(path) !== pid
      );
      const there = found.find((path) => dirname(path) === directory);

      if (there) {
        await Promise.all(atTop.map(deleteShortcut));

        return there;
      }
      if (atTop.length === 0 || !found.every(isAtTop)) return undefined;

      const [shortcut] = atTop;
      let contents: Buffer;

      try {
        contents = await readFile(shortcut);
      } catch {
        return undefined;
      }

      const moved = await writeIn(
        directory,
        [
          basename(shortcut),
          `${shortcutBaseName(name, id)} (${id})${SHORTCUT_EXTENSION}`,
        ],
        contents
      );

      if (!moved) return undefined;

      await Promise.all(atTop.map(deleteShortcut));

      return moved;
    },
    [deleteShortcut, readFile, writeIn]
  );
  const moveShortcut = useCallback(
    ({ folder, ...app }: ShortcutMove): Promise<string | undefined> =>
      oneAtATime(async () => {
        const directory = folderPath(folder);

        return directory === START_MENU_PATH
          ? undefined
          : moveInto(await findShortcuts(app.pid, true), directory, app);
      }),
    [findShortcuts, moveInto]
  );
  const removeShortcuts = useCallback(
    (pid: string): Promise<void> =>
      oneAtATime(async () => {
        if (isShippedPid(pid)) return;

        const paths = await findShortcuts(pid);

        await Promise.all(paths.map(deleteShortcut));
        if (paths.some((path) => dirname(path) === OTHER_APPS_PATH)) {
          await removeOtherAppsIfEmpty();
        }
      }),
    [deleteShortcut, findShortcuts, removeOtherAppsIfEmpty]
  );
  const writeShortcut = useCallback(
    (request: ShortcutRequest): Promise<string | undefined> =>
      oneAtATime(async () => {
        const { folder, icon, id, name, pid, publisher } = request;
        const contents = shortcutContents({
          comment: publisher ? `by ${publisher}` : undefined,
          icon,
          pid,
        });
        const directory = folderPath(folder);
        const found = await findShortcuts(pid);
        const [ownShortcut] = found;
        const moved =
          directory === START_MENU_PATH
            ? undefined
            : await moveInto(found, directory, request);

        if (moved ?? ownShortcut) return moved ?? ownShortcut;

        const baseName = shortcutBaseName(name, id);

        return writeIn(
          directory,
          [
            `${baseName}${SHORTCUT_EXTENSION}`,
            `${baseName} (${id})${SHORTCUT_EXTENSION}`,
          ],
          contents
        );
      }),
    [findShortcuts, moveInto, writeIn]
  );

  return { moveShortcut, removeShortcuts, writeShortcut };
};

export default useShortcuts;
