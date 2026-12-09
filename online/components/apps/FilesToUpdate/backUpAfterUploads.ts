import { endNotice, showNotice } from "components/system/Notices/functions";
import {
  type BackupAskAlone,
  backUpList,
  listBackupSnapshot,
  NOTICE_PLACE,
  subscribeListBackup,
} from "utils/apps/backUpList";
import { BACKUP_NOTE, backupQuestionText } from "utils/apps/listPointer";
import { ICON_PATH } from "utils/constants";
import { getSettings } from "utils/settings";


export const BACKUP_QUESTION_TITLE = "Update your OS snapshot?";
export const PAY_LABEL = "Pay";
export const NOT_NOW_LABEL = "Not now";

export const BACKUP_QUESTION_NOTICE_ID = "list-backup:question";
export const BACKUP_END_NOTICE_ID = "list-backup:end";
const ICON = `${ICON_PATH}/files_to_update.webp`;

let waiting: (() => void) | undefined;

export const askInNotice: BackupAskAlone = (question, answer) => {
  let answered = false;
  const once = (pay: boolean): void => {
    if (!answered) {
      answered = true;
      answer(pay);
    }
  };

  endNotice(BACKUP_QUESTION_NOTICE_ID, "replaced");
  showNotice({
    action: { label: PAY_LABEL, onClick: () => once(true) },
    icon: ICON,
    id: BACKUP_QUESTION_NOTICE_ID,
    onEnd: (end) => {
      if (end !== "action") once(false);
    },
    persistent: true,
    secondAction: { label: NOT_NOW_LABEL, onClick: () => once(false) },
    text: `${backupQuestionText(question)} ${BACKUP_NOTE}`,
    title: BACKUP_QUESTION_TITLE,
  });

  return () => {
    answered = true;
    endNotice(BACKUP_QUESTION_NOTICE_ID, "replaced");
  };
};

export const backUpAfterUploads = (): void => {
  if (!getSettings().backUpListAfterUpload) return;

  if (listBackupSnapshot().running) {
    if (waiting) return;

    const unsubscribe = subscribeListBackup(() => {
      if (listBackupSnapshot().running) return;

      unsubscribe();
      waiting = undefined;
      backUpAfterUploads();
    });

    waiting = unsubscribe;

    return;
  }

  backUpList(
    (question) =>
      new Promise((resolve) => {
        askInNotice(question, resolve);
      }),
    undefined,
    undefined,
    NOTICE_PLACE
  ).then((end) => {
    endNotice(BACKUP_END_NOTICE_ID, "replaced");
    showNotice({ icon: ICON, id: BACKUP_END_NOTICE_ID, title: end.text });
  });
};

export const resetBackUpAfterUploads = (): void => {
  waiting?.();
  waiting = undefined;
};
