import { useCallback, useEffect, useSyncExternalStore } from "react";
import { askInNotice } from "components/apps/FilesToUpdate/backUpAfterUploads";
import { useCurrentUser } from "hooks/useCurrentUser";
import {
  answerListBackup,
  askedElsewhereText,
  cancelListBackup,
  listBackupSnapshot,
  type ListBackupSnapshot,
  noteStoredStates,
  serverListBackupSnapshot,
  startListBackup,
  subscribeListBackup,
  watchListBackup,
} from "utils/apps/backUpList";
import {
  type BackupQuestion,
  storeKeptPointerStates,
} from "utils/apps/listPointer";
import { DEFAULT_LOCALE } from "utils/constants";

export { BACKUP_NOTE } from "utils/apps/listPointer";


export const BACK_UP_NOW_LABEL = "Save OS Snapshot";
export const UPDATE_SNAPSHOT_LABEL = "Update OS Snapshot";
export const FINISHING_LABEL = "Finishing…";
export const TRY_AGAIN_LABEL = "Try again";
export const NOT_BACKED_UP_TEXT = "Not saved from this browser yet.";

type ListBackupAsking = {
  answer: (pay: boolean) => void;
  question: BackupQuestion;
};

type ListBackupControls = ListBackupSnapshot & {
  asking?: ListBackupAsking;
  cancel: () => void;
  here: boolean;
  mine: boolean;
  saveLabel: string;
  start: () => void;
};

export const lastBackupText = ({
  at,
  files,
}: {
  at: number;
  files: number;
}): string =>
  `Last saved ${new Date(at)
    .toLocaleString(DEFAULT_LOCALE, { dateStyle: "long", timeStyle: "short" })
    .replace(" at ", ", ")}: ${files} ${files === 1 ? "file" : "files"}.`;

const saveLabelOf = (
  here: boolean,
  { ended, running }: ListBackupSnapshot,
  saved: boolean
): string => {
  if (here && !running && ended === "failed") return TRY_AGAIN_LABEL;

  return saved ? UPDATE_SNAPSHOT_LABEL : BACK_UP_NOW_LABEL;
};

const useListBackup = (
  window: string,
  shownAs?: string
): ListBackupControls => {
  const snapshot = useSyncExternalStore(
    subscribeListBackup,
    listBackupSnapshot,
    serverListBackupSnapshot
  );
  const here = snapshot.startedBy === window;
  const user = useCurrentUser();
  const saved = Boolean(user && snapshot.backups[user.toLowerCase()]);
  const start = useCallback(
    (): void => startListBackup(window, askInNotice, shownAs),
    [shownAs, window]
  );

  useEffect(() => watchListBackup(window), [window]);

  return {
    ...snapshot,
    asking:
      here && snapshot.question
        ? { answer: answerListBackup, question: snapshot.question }
        : undefined,
    cancel: cancelListBackup,
    here,
    mine: here && snapshot.running,
    saveLabel: saveLabelOf(here, snapshot, saved),
    start,
    text:
      snapshot.question && !here
        ? askedElsewhereText(snapshot.askedIn)
        : snapshot.text,
  };
};

export const useKeptListBackups = (): void => {
  useEffect(() => {
    storeKeptPointerStates().then(noteStoredStates);
  }, []);
};

export default useListBackup;
