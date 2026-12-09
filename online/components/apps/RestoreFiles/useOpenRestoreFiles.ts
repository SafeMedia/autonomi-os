import { useCallback } from "react";
import { getProcesses, useProcessesActions } from "contexts/process";
import { useSessionActions } from "contexts/session";
import { PROCESS_DELIMITER } from "utils/constants";

export const RESTORE_FILES_PID = "RestoreFiles";

const useOpenRestoreFiles = (): (() => void) => {
  const { minimize, open } = useProcessesActions();
  const { setForegroundId } = useSessionActions();

  return useCallback((): void => {
    const runningWindow = (): string | undefined =>
      Object.keys(getProcesses()).find(
        (pid) =>
          (pid === RESTORE_FILES_PID ||
            pid.startsWith(`${RESTORE_FILES_PID}${PROCESS_DELIMITER}`)) &&
          !getProcesses()[pid]?.closing
      );

    if (!runningWindow()) {
      open(RESTORE_FILES_PID);
      return;
    }

    window.setTimeout(() => {
      const running = runningWindow();

      if (!running) {
        open(RESTORE_FILES_PID);
        return;
      }

      if (getProcesses()[running]?.minimized) minimize(running);
      setForegroundId(running);
    }, 0);
  }, [minimize, open, setForegroundId]);
};

export default useOpenRestoreFiles;
