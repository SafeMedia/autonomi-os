import { basename, join } from "path";
import { useEffect, useState } from "react";
import {
  safeIconPath,
  shortcutBaseUrl,
} from "components/apps/AppStore/functions";
import { useFileSystemActions } from "contexts/fileSystem";
import processDirectory from "contexts/process/directory";
import { isInstalledAppPid } from "utils/apps/registryState";
import { SHORTCUT_EXTENSION, START_MENU_PATH } from "utils/constants";


export type OsApp = {
  comment?: string;
  icon: string;
  name: string;
  pid: string;
};

const MAX_FOLDER_DEPTH = 2;
const MAX_FOLDER_ENTRIES = 512;
const APP_STORE_PID = "AppStore";

const fieldOf = (contents: string, field: string): string | undefined =>
  new RegExp(`^${field}=(.*?)\\r?$`, "m").exec(contents)?.[1]?.trim() ||
  undefined;

export type StartMenuFileSystem = {
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Buffer>;
};

export const readOsApps = async (fs: StartMenuFileSystem): Promise<OsApp[]> => {
  const found = new Map<string, OsApp>();
  const read = async (folder: string, depth: number): Promise<void> => {
    const entries = (await fs.readdir(folder).catch(() => [] as string[]))
      .slice(0, MAX_FOLDER_ENTRIES)
      .map((entry) => ({
        entry,
        shortcut: entry.toLowerCase().endsWith(SHORTCUT_EXTENSION),
      }));

    for (const { entry, shortcut } of [
      ...entries.filter((listed) => listed.shortcut),
      ...entries.filter((listed) => !listed.shortcut),
    ]) {
      const path = join(folder, entry);

      if (shortcut) {
        // eslint-disable-next-line no-await-in-loop
        const contents = (await fs.readFile(path).catch(() => "")).toString();
        const pid = shortcutBaseUrl(contents);
        const app = pid ? processDirectory[pid] : undefined;

        if (
          pid &&
          app &&
          !found.has(pid) &&
          !isInstalledAppPid(pid) &&
          pid !== APP_STORE_PID &&
          !fieldOf(contents, "URL")
        ) {
          found.set(pid, {
            comment: fieldOf(contents, "Comment"),
            icon: safeIconPath(fieldOf(contents, "IconFile")) ?? app.icon,
            name: basename(entry, entry.slice(-SHORTCUT_EXTENSION.length)),
            pid,
          });
        }
      } else if (depth < MAX_FOLDER_DEPTH) {
        // eslint-disable-next-line no-await-in-loop
        await read(path, depth + 1);
      }
    }
  };

  await read(START_MENU_PATH, 0);

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
};

export const useOsApps = (): OsApp[] | undefined => {
  const { readdir, readFile } = useFileSystemActions();
  const [apps, setApps] = useState<OsApp[]>();

  useEffect(() => {
    let live = true;

    readOsApps({ readdir, readFile })
      .then((found) => {
        if (live) setApps(found);
      })
      .catch(() => {
        if (live) setApps([]);
      });

    return () => {
      live = false;
    };
  }, [readdir, readFile]);

  return apps;
};
