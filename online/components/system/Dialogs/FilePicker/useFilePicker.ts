import { useCallback } from "react";
import {
  type FilePickerOptions,
  type PickFile,
} from "components/system/Dialogs/FilePicker/types";
import { useProcessesActions } from "contexts/process";

export const FILE_PICKER_PID = "FilePicker";

const useFilePicker = (): PickFile => {
  const { open } = useProcessesActions();

  return useCallback<PickFile>(
    (options: FilePickerOptions) =>
      new Promise((resolve) => {
        let settled = false;

        open(FILE_PICKER_PID, {
          filePicker: {
            ...options,
            resolve: (paths) => {
              if (settled) return;

              settled = true;
              resolve(paths);
            },
          },
        });
      }),
    [open]
  );
};

export default useFilePicker;
