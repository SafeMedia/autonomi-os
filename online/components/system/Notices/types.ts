export type NoticeEnd = "action" | "closed" | "replaced" | "timeout";

export type NoticeAction = {
  label: string;
  onClick: () => void;
};

export type NoticeRequest = {
  action?: NoticeAction;
  icon?: string;
  id: string;
  onEnd?: (end: NoticeEnd) => void;
  persistent?: boolean;
  progress?: number;
  secondAction?: NoticeAction;
  text?: string;
  title: string;
};
