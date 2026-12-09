import { basename } from "path";
import { isUploadable } from "components/apps/FilesToUpdate/usePendingFiles";
import { endNotice, showNotice } from "components/system/Notices/functions";
import {
  type NoticeAction,
  type NoticeEnd,
} from "components/system/Notices/types";
import { syncRecordOf } from "utils/apps/fileSync";
import {
  type PendingFile,
  pendingFileOf,
  subscribePending,
  subscribePendingChanges,
} from "utils/apps/pendingSync";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import { subscribeUploads, uploadsSnapshot } from "utils/apps/uploads";
import { ICON_PATH } from "utils/constants";
import {
  getSettings,
  setSetting,
  settingsLoaded,
  subscribeSettings,
} from "utils/settings";


export const ASK_TITLE = "Upload files as you change them?";
export const ASK_TEXT =
  "Each upload is a separate payment; uploading several at once from Files to update costs less. You can change this in Settings.";
export const ASK_YES = "Yes, ask me";
export const ASK_NO = "No, I'll batch";
export const UPLOAD_LABEL = "Upload";
export const LATER_LABEL = "Later";
export const PUBLIC_FILE_TITLE = "A public file changed";
export const KEEP_PUBLIC_LABEL = "Keep public";
export const MAKE_PRIVATE_LABEL = "Make private";
const MOST_FILE_NOTICES = 3;

const ASK_NOTICE_ID = "ask-to-upload";
const PUBLIC_FILE_NOTICE_ID = "ask-to-upload:public-file";
const FILES_NOTICE_ID = "ask-to-upload:files";
const ICON = `${ICON_PATH}/files_to_update.webp`;

const changeNoticeId = (path: string): string => `ask-to-upload:${path}`;

export const changedTitle = (name: string): string =>
  `${name} has changed. Upload it now?`;

export const manyChangedTitle = (count: number): string =>
  `${count} files have changed. Upload them now?`;

export const publicFileText = (name: string): string =>
  `${name} is public on Autonomi. When your new version goes up, should it be public again, or private? You can change this in Settings › Autonomi.`;

export type FilesToUpdateOpener = (chosen?: readonly string[] | string) => void;

let open: FilesToUpdateOpener | undefined;
const fileNotices = new Set<string>();
let gathered: Set<string> | undefined;
const waiting = new Set<string>();
let asking = false;
let askingPublic = false;

const LATER: NoticeAction = {
  label: LATER_LABEL,
  onClick: () => {
    // empty
  },
};

const uploadRuns = (path: string): boolean =>
  uploadsSnapshot().current.some((item) => item.path === path);

const canAsk = (file: PendingFile): boolean =>
  file.state === "changed" && isUploadable(file) && !uploadRuns(file.path);

const stillToAsk = (path: string): boolean => {
  const file = pendingFileOf(path);

  return Boolean(file && canAsk(file));
};

const showFileNotice = (path: string): void => {
  const id = changeNoticeId(path);

  endNotice(id, "replaced");
  fileNotices.add(path);
  showNotice({
    action: { label: UPLOAD_LABEL, onClick: () => open?.(path) },
    icon: ICON,
    id,
    onEnd: () => fileNotices.delete(path),
    secondAction: LATER,
    title: changedTitle(basename(path)),
  });
};

const showGatheringNotice = (paths: Set<string>): void => {
  endNotice(FILES_NOTICE_ID, "replaced");
  gathered = paths;
  showNotice({
    action: {
      label: UPLOAD_LABEL,
      onClick: () => {
        const left = [...paths].filter(stillToAsk);

        open?.(left.length > 0 ? left : undefined);
      },
    },
    icon: ICON,
    id: FILES_NOTICE_ID,
    onEnd: () => {
      if (gathered === paths) gathered = undefined;
    },
    secondAction: LATER,
    title: manyChangedTitle(paths.size),
  });
};

const askAbout = (path: string): void => {
  if (fileNotices.has(path)) {
    showFileNotice(path);
  } else if (gathered) {
    showGatheringNotice(new Set([...gathered, path]));
  } else if (fileNotices.size < MOST_FILE_NOTICES) {
    showFileNotice(path);
  } else {
    const paths = new Set([...fileNotices, path]);

    paths.forEach((shown) => endNotice(changeNoticeId(shown), "replaced"));
    showGatheringNotice(paths);
  }
};

const answer = (yes: boolean): void => {
  const changed = [...waiting];

  waiting.clear();
  setSetting("askToUploadAfterChange", yes);
  setSetting("askToUploadAsked", true);

  if (!yes) return;

  changed.filter(stillToAsk).forEach(askAbout);
};

const questionEnded = (end: NoticeEnd): void => {
  asking = false;

  if (end === "action") return;

  waiting.clear();
  if (end === "closed") setSetting("askToUploadAsked", true);
};

const askFirst = (files: readonly PendingFile[]): void => {
  files.forEach(({ path }) => waiting.add(path));

  if (asking) return;

  asking = showNotice({
    action: { label: ASK_YES, onClick: () => answer(true) },
    icon: ICON,
    id: ASK_NOTICE_ID,
    onEnd: questionEnded,
    persistent: true,
    secondAction: { label: ASK_NO, onClick: () => answer(false) },
    text: ASK_TEXT,
    title: ASK_TITLE,
  });
};

const isPublicOnAutonomi = (path: string): boolean => {
  const record = syncRecordOf(path);

  return (
    Boolean(record?.address) && record !== undefined && !isPrivateUpload(record)
  );
};

const askAboutPublicFile = (files: readonly PendingFile[]): void => {
  if (askingPublic || getSettings().publicFileNewVersions !== "") return;

  const publicFile = files.find(({ path }) => isPublicOnAutonomi(path));

  if (!publicFile) return;

  askingPublic = showNotice({
    action: {
      label: KEEP_PUBLIC_LABEL,
      onClick: () => setSetting("publicFileNewVersions", "public"),
    },
    icon: ICON,
    id: PUBLIC_FILE_NOTICE_ID,
    onEnd: (end) => {
      askingPublic = false;
      if (end !== "action" && getSettings().publicFileNewVersions === "") {
        setSetting("publicFileNewVersions", "public");
      }
    },
    persistent: true,
    secondAction: {
      label: MAKE_PRIVATE_LABEL,
      onClick: () => setSetting("publicFileNewVersions", "private"),
    },
    text: publicFileText(basename(publicFile.path)),
    title: PUBLIC_FILE_TITLE,
  });
};

const filesChanged = (files: readonly PendingFile[]): void => {
  if (!settingsLoaded()) return;

  const toAsk = files.filter(canAsk);

  if (toAsk.length === 0) return;

  askAboutPublicFile(toAsk);

  const { askToUploadAfterChange, askToUploadAsked } = getSettings();

  if (!askToUploadAsked) {
    askFirst(toAsk);
  } else if (askToUploadAfterChange) {
    toAsk.forEach(({ path }) => askAbout(path));
  }
};

const endStaleNotices = (): void => {
  [...fileNotices]
    .filter((path) => !stillToAsk(path))
    .forEach((path) => endNotice(changeNoticeId(path), "replaced"));

  if (!gathered) return;

  const left = [...gathered].filter(stillToAsk);

  if (left.length === gathered.size) return;

  if (left.length > 1) {
    showGatheringNotice(new Set(left));
  } else {
    endNotice(FILES_NOTICE_ID, "replaced");
    if (left.length === 1) showFileNotice(left[0]);
  }
};

const settingsChanged = (): void => {
  const { askToUploadAfterChange, askToUploadAsked, publicFileNewVersions } =
    getSettings();

  if (asking && askToUploadAsked) endNotice(ASK_NOTICE_ID, "replaced");
  if (askingPublic && publicFileNewVersions !== "") {
    endNotice(PUBLIC_FILE_NOTICE_ID, "replaced");
  }

  if (!askToUploadAfterChange) {
    [...fileNotices].forEach((path) =>
      endNotice(changeNoticeId(path), "replaced")
    );
    endNotice(FILES_NOTICE_ID, "replaced");
  }
};

export const startAskingToUpload = (
  opener: FilesToUpdateOpener
): (() => void) => {
  const stops = [
    subscribePendingChanges(filesChanged),
    subscribePending(endStaleNotices),
    subscribeUploads(endStaleNotices),
    subscribeSettings(settingsChanged),
  ];

  open = opener;

  return () => {
    stops.forEach((stop) => stop());
    if (open === opener) open = undefined;
  };
};
