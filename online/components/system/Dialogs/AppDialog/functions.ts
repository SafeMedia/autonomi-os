import { type AppDialogKind } from "components/system/Dialogs/AppDialog/types";


export const APP_DIALOG_PID = "AppDialog";
export const YES_DELAY_MS = 500;
export const OK_LABEL = "OK";
export const CANCEL_LABEL = "Cancel";

const WIDTH = 440;
const FRAME_HEIGHT = 112;
const LINE_HEIGHT = 16;
const LINE_CHARACTERS = 58;
const MIN_LINES = 2;
const MAX_LINES = 20;
const FIELD_HEIGHT = 36;

const linesOf = (message: string): number =>
  message
    .split("\n")
    .reduce(
      (lines, line) =>
        lines + Math.max(1, Math.ceil(line.length / LINE_CHARACTERS)),
      0
    );

export const appDialogSize = (
  message: string,
  kind: AppDialogKind
): { height: number; width: number } => {
  const lines = Math.min(MAX_LINES, Math.max(MIN_LINES, linesOf(message)));

  return {
    height:
      FRAME_HEIGHT +
      lines * LINE_HEIGHT +
      (kind === "prompt" ? FIELD_HEIGHT : 0),
    width: WIDTH,
  };
};

export const appDialogLabel = (appName: string, kind: AppDialogKind): string =>
  `${appName}: ${kind === "alert" ? "message" : "question"}`;
