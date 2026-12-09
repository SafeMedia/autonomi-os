import { useCallback } from "react";
import { chooseInFilesToUpdate } from "components/apps/FilesToUpdate/filesToChoose";
import { getProcesses, useProcessesActions } from "contexts/process";
import { useSessionActions } from "contexts/session";
import { PROCESS_DELIMITER } from "utils/constants";

export const FILES_TO_UPDATE_PID = "FilesToUpdate";

export type FilesToUpdateOpening =
  { snapshot: true } | readonly string[] | string;

const useOpenFilesToUpdate = (): ((what?: FilesToUpdateOpening) => void) => {
  const { argument, minimize, open } = useProcessesActions();
  const { setForegroundId } = useSessionActions();

  return useCallback(
    (what?: FilesToUpdateOpening): void => {
      const snapshot = typeof what === "object" && "snapshot" in what;

      if (typeof what === "string") {
        chooseInFilesToUpdate([what]);
      } else if (what !== undefined && !("snapshot" in what)) {
        chooseInFilesToUpdate(what);
      }

      const runningWindow = (): string | undefined =>
        Object.keys(getProcesses()).find(
          (pid) =>
            (pid === FILES_TO_UPDATE_PID ||
              pid.startsWith(`${FILES_TO_UPDATE_PID}${PROCESS_DELIMITER}`)) &&
            !getProcesses()[pid]?.closing
        );
      const openWindow = (): void => {
        if (snapshot) open(FILES_TO_UPDATE_PID, { snapshot: true });
        else open(FILES_TO_UPDATE_PID);
      };
      const running = runningWindow();

      if (!running) {
        openWindow();
        return;
      }

      if (snapshot) argument(running, "snapshot", true);

      window.setTimeout(() => {
        const stillRunning = runningWindow();

        if (!stillRunning) {
          openWindow();
          return;
        }

        if (getProcesses()[stillRunning]?.minimized) minimize(stillRunning);
        setForegroundId(stillRunning);
      }, 0);
    },
    [argument, minimize, open, setForegroundId]
  );
};

export default useOpenFilesToUpdate;
