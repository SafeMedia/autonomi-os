import {
  type NoticeEnd,
  type NoticeRequest,
} from "components/system/Notices/types";


export const NOTICE_TIMEOUT_MS = 15_000;
export const NOTICE_RESUME_MS = 3000;

const NO_NOTICES: readonly NoticeRequest[] = [];

let notices = NO_NOTICES;
const listeners = new Set<() => void>();

const setNotices = (next: readonly NoticeRequest[]): void => {
  notices = next;
  listeners.forEach((listener) => listener());
};

export const subscribeNotices = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const getNotices = (): readonly NoticeRequest[] => notices;

export const getServerNotices = (): readonly NoticeRequest[] => NO_NOTICES;

export const showNotice = (request: NoticeRequest): boolean => {
  if (notices.some(({ id }) => id === request.id)) return false;

  setNotices([...notices, request]);

  return true;
};

export const updateNotice = (
  id: string,
  patch: Partial<Omit<NoticeRequest, "id" | "onEnd">>
): boolean => {
  const at = notices.findIndex((shown) => shown.id === id);

  if (at === -1) return false;

  setNotices(
    notices.map((shown, index) =>
      index === at ? { ...shown, ...patch } : shown
    )
  );

  return true;
};

export const endNotice = (id: string, end: NoticeEnd): void => {
  const notice = notices.find((shown) => shown.id === id);

  if (!notice) return;

  setNotices(notices.filter((shown) => shown !== notice));

  try {
    notice.onEnd?.(end);
  } catch (error) {
    console.error(`[${id}] notice end not handled`, error);
  }
};
