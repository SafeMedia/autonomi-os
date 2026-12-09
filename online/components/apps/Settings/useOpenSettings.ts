import { useCallback, useEffect } from "react";
import {
  askForSettingsSection,
  type SettingsSection,
} from "components/apps/Settings/sections";
import { registerSettingsOpener } from "components/apps/Settings/settingsOpener";
import { getProcesses, useProcessesActions } from "contexts/process";
import { useSessionActions } from "contexts/session";
import { PROCESS_DELIMITER } from "utils/constants";

export const SETTINGS_PID = "Settings";

const useOpenSettings = (): ((section?: SettingsSection) => void) => {
  const { minimize, open } = useProcessesActions();
  const { setForegroundId } = useSessionActions();

  return useCallback(
    (section?: SettingsSection): void => {
      if (section) askForSettingsSection(section);

      const runningWindow = (): string | undefined =>
        Object.keys(getProcesses()).find(
          (pid) =>
            (pid === SETTINGS_PID ||
              pid.startsWith(`${SETTINGS_PID}${PROCESS_DELIMITER}`)) &&
            !getProcesses()[pid]?.closing
        );

      if (!runningWindow()) {
        open(SETTINGS_PID);
        return;
      }

      window.setTimeout(() => {
        const running = runningWindow();

        if (!running) {
          open(SETTINGS_PID);
          return;
        }

        if (getProcesses()[running]?.minimized) minimize(running);
        setForegroundId(running);
      }, 0);
    },
    [minimize, open, setForegroundId]
  );
};

export const useSettingsOpener = (): void => {
  const openSettings = useOpenSettings();

  useEffect(() => registerSettingsOpener(openSettings), [openSettings]);
};

export default useOpenSettings;
