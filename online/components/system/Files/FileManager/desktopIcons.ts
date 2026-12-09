import { basename, extname, join } from "path";
import {
  appShortcutIcon,
  getCachedShortcut,
  getShortcutInfo,
} from "components/system/Files/FileEntry/functions";
import { type FileInfo } from "components/system/Files/FileEntry/useFileInfo";
import { type MenuItem } from "contexts/menu/useMenuContextState";
import {
  FOLDER_ICON,
  SHORTCUT_EXTENSION,
  START_MENU_PATH,
} from "utils/constants";


export const ADD_DESKTOP_ICON_LABEL = "Add Desktop Icon";

export type StartMenuApp = { icon: string; name: string; path: string };

export type StartMenuFolder = { apps: StartMenuEntry[]; name: string };

export type StartMenuEntry = StartMenuApp | StartMenuFolder;

export type StartMenuReader = {
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Buffer>;
  stat: (path: string) => Promise<{ isDirectory: () => boolean }>;
};

export const isStartMenuFolder = (
  entry: StartMenuEntry
): entry is StartMenuFolder => "apps" in entry;

const byName = (one: StartMenuEntry, other: StartMenuEntry): number =>
  one.name.localeCompare(other.name, undefined, { sensitivity: "base" });

const isKnownShortcut = ({ pid, url }: FileInfo): boolean =>
  Boolean(pid || url);

const shortcutOf = async (
  reader: StartMenuReader,
  path: string
): Promise<FileInfo> => {
  const cached = getCachedShortcut(path);

  return isKnownShortcut(cached)
    ? cached
    : getShortcutInfo(await reader.readFile(path));
};

const entryOf = async (
  reader: StartMenuReader,
  folder: string,
  name: string,
  depth: number
): Promise<StartMenuEntry | undefined> => {
  const path = join(folder, name);

  try {
    if (extname(name).toLowerCase() === SHORTCUT_EXTENSION) {
      const { icon, pid } = await shortcutOf(reader, path);

      return {
        icon: appShortcutIcon(pid, icon),
        name: basename(name, extname(name)),
        path,
      };
    }
    if (depth > 0 || !(await reader.stat(path)).isDirectory()) {
      return undefined;
    }

    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    const apps = await readStartMenuApps(reader, path, depth + 1);

    return apps.length > 0 ? { apps, name } : undefined;
  } catch {
    return undefined;
  }
};

export const readStartMenuApps = async (
  reader: StartMenuReader,
  folder = START_MENU_PATH,
  depth = 0
): Promise<StartMenuEntry[]> => {
  let names: string[] = [];

  try {
    names = await reader.readdir(folder);
  } catch {
    return [];
  }

  const entries = (
    await Promise.all(names.map((name) => entryOf(reader, folder, name, depth)))
  ).filter((entry): entry is StartMenuEntry => entry !== undefined);

  return [
    ...entries.filter((entry) => isStartMenuFolder(entry)).sort(byName),
    ...entries.filter((entry) => !isStartMenuFolder(entry)).sort(byName),
  ];
};

export const addDesktopIconItems = (
  entries: StartMenuEntry[],
  add: (app: StartMenuApp) => void
): MenuItem[] =>
  entries.map((entry) =>
    isStartMenuFolder(entry)
      ? {
          icon: FOLDER_ICON,
          label: entry.name,
          menu: addDesktopIconItems(entry.apps, add),
        }
      : {
          action: () => add(entry),
          ...(entry.icon && { icon: entry.icon }),
          label: entry.name,
        }
  );
