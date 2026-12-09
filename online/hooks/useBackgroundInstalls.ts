import { useEffect, useSyncExternalStore } from "react";
import {
  type BackgroundInstall,
  backgroundInstalls,
  startBackgroundInstalls,
  subscribeBackgroundInstalls,
} from "components/system/Apps/SandboxedApp/backgroundInstalls";
import { listInstalledApps } from "utils/apps/packStore";
import { getBuiltInApps } from "utils/apps/registryState";

export const BACKGROUND_START_MS = 4000;
const RETRY_MS = 5000;
const MAX_TRIES = 12;

const useBackgroundInstalls = (): void => {
  useEffect(() => {
    let timer = 0;
    let tries = 0;
    let active = true;
    const begin = async (): Promise<void> => {
      const builtIn = getBuiltInApps();

      if (!active) return;
      if (builtIn.length === 0) {
        tries += 1;
        if (tries < MAX_TRIES) timer = window.setTimeout(begin, RETRY_MS);

        return;
      }

      const installed = await listInstalledApps().catch(() => []);

      if (active) {
        await startBackgroundInstalls(
          builtIn,
          new Set(installed.map(({ identity }) => identity))
        );
      }
    };

    timer = window.setTimeout(begin, BACKGROUND_START_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);
};

export const useBackgroundInstall = (
  identity: string
): BackgroundInstall | undefined =>
  useSyncExternalStore(
    subscribeBackgroundInstalls,
    backgroundInstalls,
    backgroundInstalls
  ).get(identity);

export default useBackgroundInstalls;
