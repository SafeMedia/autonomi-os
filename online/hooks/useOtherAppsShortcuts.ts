import { useEffect, useRef } from "react";
import useShortcuts, {
  OTHER_APPS_FOLDER,
} from "components/apps/AppStore/useShortcuts";
import { useFs } from "contexts/fileSystem";
import { listInstalledApps } from "utils/apps/packStore";
import { processIdFor, whenAppsRegistered } from "utils/apps/registryState";
import { isThirdPartyApp } from "utils/apps/thirdPartyApps";


export const OTHER_APPS_MOVED_KEY = "autonomi-os-other-apps-moved";

const isDone = (): boolean => {
  try {
    return localStorage.getItem(OTHER_APPS_MOVED_KEY) === "true";
  } catch {
    return true;
  }
};

const useOtherAppsShortcuts = (): void => {
  const fs = useFs();
  const { moveShortcut } = useShortcuts();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!fs || startedRef.current || isDone()) return;

    startedRef.current = true;

    const move = async (): Promise<void> => {
      await whenAppsRegistered();

      const apps = (await listInstalledApps()).filter((app) =>
        isThirdPartyApp(app)
      );

      await Promise.all(
        apps.map(({ identity, manifest }) =>
          moveShortcut({
            folder: OTHER_APPS_FOLDER,
            id: identity,
            name: manifest.name,
            pid: processIdFor(identity),
          })
        )
      );
      localStorage.setItem(OTHER_APPS_MOVED_KEY, "true");
    };

    move().catch(() => {
      // empty
    });
  }, [fs, moveShortcut]);
};

export default useOtherAppsShortcuts;
