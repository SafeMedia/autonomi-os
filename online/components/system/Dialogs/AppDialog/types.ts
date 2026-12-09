export type AppDialogKind = "alert" | "confirm" | "prompt" | "question";

export type AppDialogAnswer = { ok: boolean; value?: string };

export type AppDialogRequest = {
  answer: (answer: AppDialogAnswer) => void;
  appName: string;
  defaultValue?: string;
  icon?: string;
  kind: AppDialogKind;
  message: string;
  onYes?: () => void;
  signal: AbortSignal;
  yes?: string;
};
