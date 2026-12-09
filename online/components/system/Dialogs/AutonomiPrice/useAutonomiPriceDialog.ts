import { useCallback } from "react";
import {
  AUTONOMI_PRICE_PID,
  LARGE_UPLOAD_SIZE,
} from "components/system/Dialogs/AutonomiPrice/functions";
import { type AutonomiPriceRequest } from "components/system/Dialogs/AutonomiPrice/types";
import { useProcessesActions } from "contexts/process";
import { type ProcessArguments } from "contexts/process/types";
import { type AutonomiPriceQuestion } from "utils/apps/bridgeAutonomi";
import { type LargeUploadQuestion } from "utils/apps/largeUploads";

export type AskAutonomiPrice = (
  question: AutonomiPriceQuestion,
  signal: AbortSignal,
  icon?: string,
  returnFocus?: () => void
) => Promise<boolean>;

export type AskLargeUpload = (
  question: LargeUploadQuestion,
  signal: AbortSignal,
  icon?: string,
  returnFocus?: () => void
) => Promise<boolean>;

type Open = ReturnType<typeof useProcessesActions>["open"];

const askInDialog = (
  open: Open,
  question:
    | (AutonomiPriceQuestion & { large?: false })
    | (LargeUploadQuestion & { large: true }),
  signal: AbortSignal,
  icon?: string,
  returnFocus?: () => void,
  size?: ProcessArguments["defaultSize"]
): Promise<boolean> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }

    let answered = false;

    signal.addEventListener("abort", () => resolve(false), { once: true });
    open(
      AUTONOMI_PRICE_PID,
      {
        autonomiPrice: {
          ...question,
          answer: (yes) => {
            resolve(yes);
            if (answered || signal.aborted) return;

            answered = true;
            returnFocus?.();
          },
          icon,
          signal,
        } as AutonomiPriceRequest,
        ...(size && { defaultSize: size }),
      },
      icon
    );
  });

const useAutonomiPriceDialog = (): AskAutonomiPrice => {
  const { open } = useProcessesActions();

  return useCallback<AskAutonomiPrice>(
    (question, signal, icon, returnFocus) =>
      askInDialog(open, question, signal, icon, returnFocus),
    [open]
  );
};

export const useLargeUploadQuestion = (): AskLargeUpload => {
  const { open } = useProcessesActions();

  return useCallback<AskLargeUpload>(
    (question, signal, icon, returnFocus) =>
      askInDialog(
        open,
        { ...question, large: true },
        signal,
        icon,
        returnFocus,
        LARGE_UPLOAD_SIZE
      ),
    [open]
  );
};

export default useAutonomiPriceDialog;
