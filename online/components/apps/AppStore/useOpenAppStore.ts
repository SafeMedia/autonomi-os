import { useCallback } from "react";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import { getProcesses, useProcessesActions } from "contexts/process";
import { useSessionActions } from "contexts/session";
import { PROCESS_DELIMITER } from "utils/constants";

export const APP_STORE_PID = "AppStore";

const useOpenAppStore = (): ((request: AppStoreRequest) => void) => {
  const { argument, minimize, open } = useProcessesActions();
  const { setForegroundId } = useSessionActions();

  return useCallback(
    (request: AppStoreRequest): void => {
      const appStore: AppStoreRequest = { ...request };
      const runningStore = (): string | undefined =>
        Object.keys(getProcesses()).find(
          (pid) =>
            (pid === APP_STORE_PID ||
              pid.startsWith(`${APP_STORE_PID}${PROCESS_DELIMITER}`)) &&
            !getProcesses()[pid]?.closing
        );

      if (!runningStore()) {
        open(APP_STORE_PID, { appStore });
        return;
      }

      window.setTimeout(() => {
        const running = runningStore();

        if (running) {
          argument(running, "appStore", appStore);
          if (getProcesses()[running]?.minimized) minimize(running);
          setForegroundId(running);
        } else {
          open(APP_STORE_PID, { appStore });
        }
      }, 0);
    },
    [argument, minimize, open, setForegroundId]
  );
};

export default useOpenAppStore;
