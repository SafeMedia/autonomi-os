import {
  askInNotice,
  BACKUP_END_NOTICE_ID,
  BACKUP_QUESTION_NOTICE_ID,
  BACKUP_QUESTION_TITLE,
  backUpAfterUploads,
  NOT_NOW_LABEL,
  PAY_LABEL,
  resetBackUpAfterUploads,
} from "components/apps/FilesToUpdate/backUpAfterUploads";
import { endNotice, getNotices } from "components/system/Notices/functions";
import { type NoticeRequest } from "components/system/Notices/types";
import { BACKUP_NOTE } from "hooks/useListBackup";
import type * as BackUpListModule from "utils/apps/backUpList";
import {
  type BackupAsk,
  type ListBackupEnd,
  type ListBackupSnapshot,
} from "utils/apps/backUpList";
import {
  type BackupQuestion,
  backupQuestionText,
} from "utils/apps/listPointer";
import { loadSettings, resetSettings } from "utils/settings";


const QUESTION: BackupQuestion = {
  kind: "backup",
  list: { atto: "4", text: "4 attos" },
  pointer: { atto: "1", text: "1 atto" },
  total: { atto: "5", text: "5 attos" },
};
const DONE_TEXT = "The file list is backed up: 2 files.";

const mockStore: { listeners: Set<() => void>; state: ListBackupSnapshot } = {
  listeners: new Set(),
  state: { agreed: false, backups: {}, running: false },
};
const mockAnswers: boolean[] = [];
const mockBackUpList = jest.fn(
  async (ask: BackupAsk): Promise<ListBackupEnd> => {
    const pay = await ask(QUESTION);

    mockAnswers.push(pay);

    return pay
      ? { status: "published", text: DONE_TEXT }
      : {
          status: "cancelled",
          text: "Saving the OS snapshot was cancelled. Nothing was paid.",
        };
  }
);

jest.mock<Partial<typeof BackUpListModule>>("utils/apps/backUpList", () => ({
  ...jest.requireActual<typeof BackUpListModule>("utils/apps/backUpList"),
  backUpList: (ask) => mockBackUpList(ask),
  listBackupSnapshot: () => mockStore.state,
  subscribeListBackup: (listener) => {
    mockStore.listeners.add(listener);

    return () => {
      mockStore.listeners.delete(listener);
    };
  },
}));

const publish = (next: Partial<ListBackupSnapshot>): void => {
  mockStore.state = { ...mockStore.state, ...next };
  mockStore.listeners.forEach((listener) => listener());
};

const noticeOf = (id: string): NoticeRequest | undefined =>
  getNotices().find((notice) => notice.id === id);

const press = (id: string, label: string): void => {
  const notice = noticeOf(id);
  const action = [notice?.action, notice?.secondAction].find(
    (candidate) => candidate?.label === label
  );

  endNotice(id, "action");
  action?.onClick();
};

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("the backup after uploads", () => {
  beforeEach(async () => {
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
    await settle();
    resetBackUpAfterUploads();
    resetSettings();
    loadSettings({ backUpListAfterUpload: true });
    mockStore.listeners.clear();
    mockStore.state = { agreed: false, backups: {}, running: false };
    mockAnswers.length = 0;
    mockBackUpList.mockClear();
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
  });

  it("does nothing while the setting is off", () => {
    loadSettings({ backUpListAfterUpload: false });
    backUpAfterUploads();

    expect(mockBackUpList).not.toHaveBeenCalled();
    expect(getNotices()).toStrictEqual([]);
  });

  it("asks the price in a notice that stays until it is answered", async () => {
    backUpAfterUploads();
    await settle();

    const notice = noticeOf(BACKUP_QUESTION_NOTICE_ID);

    expect(notice?.title).toBe(BACKUP_QUESTION_TITLE);
    expect(notice?.text).toBe(`${backupQuestionText(QUESTION)} ${BACKUP_NOTE}`);
    expect(notice?.persistent).toBe(true);
    expect([notice?.action?.label, notice?.secondAction?.label]).toStrictEqual([
      PAY_LABEL,
      NOT_NOW_LABEL,
    ]);
  });

  it("takes Pay for yes, and says how the backup ended", async () => {
    backUpAfterUploads();
    await settle();
    press(BACKUP_QUESTION_NOTICE_ID, PAY_LABEL);
    await settle();

    expect(mockAnswers).toStrictEqual([true]);
    expect(noticeOf(BACKUP_END_NOTICE_ID)?.title).toBe(DONE_TEXT);
  });

  it("takes Not now, or the notice closed, for no", async () => {
    backUpAfterUploads();
    await settle();
    press(BACKUP_QUESTION_NOTICE_ID, NOT_NOW_LABEL);
    await settle();
    backUpAfterUploads();
    await settle();
    endNotice(BACKUP_QUESTION_NOTICE_ID, "closed");
    await settle();

    expect(mockAnswers).toStrictEqual([false, false]);
  });

  it("asks the price of a backup no window shows in the same notice, taken back without an answer once answered elsewhere", async () => {
    const answers: boolean[] = [];
    const takeBack = askInNotice(QUESTION, (pay) => answers.push(pay));
    const shown = noticeOf(BACKUP_QUESTION_NOTICE_ID)?.text;

    takeBack();
    await settle();

    expect(shown).toBe(`${backupQuestionText(QUESTION)} ${BACKUP_NOTE}`);
    expect(noticeOf(BACKUP_QUESTION_NOTICE_ID)).toBeUndefined();
    expect(answers).toStrictEqual([]);
  });

  it("waits for a backup under way, then backs up once more for all asked meanwhile", () => {
    publish({ running: true });
    backUpAfterUploads();
    backUpAfterUploads();

    expect(mockBackUpList).not.toHaveBeenCalled();

    publish({ running: false });

    expect(mockBackUpList).toHaveBeenCalledTimes(1);
  });
});
