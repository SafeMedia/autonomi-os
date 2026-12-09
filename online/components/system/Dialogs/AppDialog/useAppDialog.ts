import { useCallback } from "react";
import {
  APP_DIALOG_PID,
  appDialogSize,
} from "components/system/Dialogs/AppDialog/functions";
import {
  type AppDialogAnswer,
  type AppDialogRequest,
} from "components/system/Dialogs/AppDialog/types";
import { useProcessesActions } from "contexts/process";

export type AppDialogQuestion = Omit<AppDialogRequest, "answer">;

export type AskAppDialog = (
  question: AppDialogQuestion,
  returnFocus?: () => void
) => Promise<AppDialogAnswer>;

const NOT_OK: AppDialogAnswer = { ok: false };

const useAppDialog = (): AskAppDialog => {
  const { open } = useProcessesActions();

  return useCallback<AskAppDialog>(
    (question, returnFocus) =>
      new Promise((resolve) => {
        const { icon, kind, message, signal } = question;

        if (signal.aborted) {
          resolve(NOT_OK);
          return;
        }

        let answered = false;

        signal.addEventListener("abort", () => resolve(NOT_OK), {
          once: true,
        });
        open(
          APP_DIALOG_PID,
          {
            appDialog: {
              ...question,
              answer: (answer) => {
                resolve(answer);
                if (answered || signal.aborted) return;

                answered = true;
                returnFocus?.();
              },
            },
            defaultSize: appDialogSize(message, kind),
          },
          icon
        );
      }),
    [open]
  );
};

export default useAppDialog;
