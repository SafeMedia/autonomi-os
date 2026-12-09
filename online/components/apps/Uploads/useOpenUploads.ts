import { useCallback } from "react";
import { getProcesses, useProcessesActions } from "contexts/process";
import { useSessionActions } from "contexts/session";
import { PROCESS_DELIMITER } from "utils/constants";

export const UPLOADS_PID = "Uploads";

const useOpenUploads = (): (() => void) => {
  const { minimize, open } = useProcessesActions();
  const { setForegroundId } = useSessionActions();

  return useCallback((): void => {
    const runningWindow = (): string | undefined =>
      Object.keys(getProcesses()).find(
        (pid) =>
          (pid === UPLOADS_PID ||
            pid.startsWith(`${UPLOADS_PID}${PROCESS_DELIMITER}`)) &&
          !getProcesses()[pid]?.closing
      );

    if (!runningWindow()) {
      open(UPLOADS_PID);
      return;
    }

    window.setTimeout(() => {
      const running = runningWindow();

      if (!running) {
        open(UPLOADS_PID);
        return;
      }

      if (getProcesses()[running]?.minimized) minimize(running);
      setForegroundId(running);
    }, 0);
  }, [minimize, open, setForegroundId]);
};

export default useOpenUploads;
