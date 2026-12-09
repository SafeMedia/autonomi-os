import { join } from "path";
import type OverlayFS from "browserfs/dist/node/backend/OverlayFS";
import { useEffect, useRef } from "react";
import useShortcuts from "components/apps/AppStore/useShortcuts";
import { useFs, useRootFs } from "contexts/fileSystem";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import { listInstalledApps } from "utils/apps/packStore";
import {
  processIdFor,
  UNSHIPPED_APP_IDS,
  whenAppsRegistered,
} from "utils/apps/registryState";
import { EXECUTABLE_ICON, START_MENU_PATH } from "utils/constants";


export const RESTORED_SHORTCUTS_KEY = "autonomi-os-restored-shortcuts";
const GAMES_FOLDER = "Games";
const GAMES_PATH = join(START_MENU_PATH, GAMES_FOLDER);
const OLD_ENTRIES: Readonly<Record<string, string>> = {
  pinball: join(GAMES_PATH, "Pinball.url"),
  quake3: join(GAMES_PATH, "Quake III Arena.url"),
};

const deletedPaths = (rootFs?: RootFileSystem): Set<string> => {
  try {
    const overlayFs = rootFs?._getFs("/")?.fs as OverlayFS | undefined;

    return new Set(
      (overlayFs?.unwrap().getDeletionLog() ?? "")
        .split("\n")
        .filter((line) => line.startsWith("d"))
        .map((line) => line.slice(1))
    );
  } catch {
    return new Set();
  }
};

const isDone = (): boolean => {
  try {
    return localStorage.getItem(RESTORED_SHORTCUTS_KEY) === "true";
  } catch {
    return true;
  }
};

const useRestoredShortcuts = (): void => {
  const fs = useFs();
  const rootFs = useRootFs();
  const { writeShortcut } = useShortcuts();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!fs || !rootFs || startedRef.current || isDone()) return;

    startedRef.current = true;

    const restore = async (): Promise<void> => {
      await whenAppsRegistered();

      const deleted = deletedPaths(rootFs);
      const apps = (await listInstalledApps()).filter(
        ({ identity }) =>
          UNSHIPPED_APP_IDS.has(identity) &&
          ![START_MENU_PATH, GAMES_PATH, OLD_ENTRIES[identity]].some((path) =>
            deleted.has(path)
          )
      );

      await Promise.all(
        apps.map(({ identity, manifest }) =>
          writeShortcut({
            folder: GAMES_FOLDER,
            icon: EXECUTABLE_ICON,
            id: identity,
            name: manifest.name,
            pid: processIdFor(identity),
            publisher: manifest.publisher,
          })
        )
      );
      localStorage.setItem(RESTORED_SHORTCUTS_KEY, "true");
    };

    restore().catch(() => {
      // empty
    });
  }, [fs, rootFs, writeShortcut]);
};

export default useRestoredShortcuts;
