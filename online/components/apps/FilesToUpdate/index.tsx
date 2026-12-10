import { basename, dirname } from "path";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  sizeProblem,
  VISIBILITIES,
  VISIBILITY_LABELS,
} from "components/apps/AutonomiAddFile/functions";
import {
  type BatchPhase,
  type BatchQuestion,
  type BatchRow,
  type BatchVisibility,
  endText,
  phaseText,
  PRICING_TEXT,
  questionNote,
  questionText,
  REASK_NOTE,
  runBatch,
  STOPPED_TEXT,
} from "components/apps/FilesToUpdate/batch";
import {
  subscribeFilesToChoose,
  takeFilesToChoose,
} from "components/apps/FilesToUpdate/filesToChoose";
import StyledFilesToUpdate from "components/apps/FilesToUpdate/StyledFilesToUpdate";
import TrashIcon from "components/apps/FilesToUpdate/TrashIcon";
import {
  filesForSnapshotOf,
  isUploadable,
  leftOutForSnapshotOf,
  LOOKING_FOR_SNAPSHOT_TEXT,
  offersUploads,
  snapshotUploadsToOffer,
  usePendingFiles,
} from "components/apps/FilesToUpdate/usePendingFiles";
import useOpenUploads from "components/apps/Uploads/useOpenUploads";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import AutonomiMark, { SYNC_MARK_SIZE } from "components/system/AutonomiMark";
import StyledButton from "components/system/Dialogs/StyledButton";
import { getTypeIcon } from "components/system/Files/FileEntry/functions";
import ListBackupSteps from "components/system/ListBackupSteps";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import { CANCELLED_TEXT } from "hooks/useAutonomiUploadFlow";
import useListBackup, { BACKUP_NOTE } from "hooks/useListBackup";
import Icon from "styles/common/Icon";
import { type UploadVisibility } from "utils/apps/autonomiUpload";
import { listBackupSnapshot, subscribeListBackup } from "utils/apps/backUpList";
import {
  loadSyncRecords,
  serverSyncSnapshot,
  subscribeSync,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import { backupQuestionText } from "utils/apps/listPointer";
import {
  changedFilesOf,
  lookAgainAt,
  type PendingFile,
  pendingFileOf,
  pendingSettled,
  type PendingState,
  removeFromPending,
  restorePending,
  scanPendingFiles,
} from "utils/apps/pendingSync";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import {
  serverUploadsSnapshot,
  subscribeUploads,
  type UploadItem,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { getExtension, getFormattedSize } from "utils/functions";
import { useSettings } from "utils/settings";


export const INTRO_TEXT =
  "Files you uploaded that have changed since: the Autonomi network holds older copies.";
export const EMPTY_TEXT = "No file has changed since its upload.";
export const LOOKING_TEXT = "Looking for files changed since their upload…";
const FILES_TO_UPDATE_WINDOW = "FilesToUpdate";
const FILES_TO_UPDATE_PLACE = "the Files to update window";
export const PARTIAL_TEXT =
  "Not every file was looked at: there are too many. A file left out shows here once it changes.";
export const STATE_TEXTS: Readonly<Record<PendingState, string>> = {
  changed: "Changed since upload",
  notUploaded: "Not known to be on the network",
};
export const SNAPSHOT_INTRO_TEXT =
  "Your OS snapshot is the list of your files, kept with your wallet, so that you can get them back in another browser. Files already on the Autonomi network are only listed. The files below are not known to be on the network: when you press the button, the network says which are there already (they cost nothing) and what uploading the rest costs; you see the price before you pay.";
export const SNAPSHOT_PRIVATE_NOTE =
  "Private: only you can open the file. The OS keeps its key, and your snapshot keeps it too. Public: anyone with the file's address can open it, and a public snapshot you share lists it. A file uploaded as private before stays private.";
export const GROUP_PRIVATE_LABEL = "All private";
export const SNAPSHOT_EMPTY_TEXT =
  "Nothing to upload: every file is on the Autonomi network as it is.";
export const LEFT_OUT_TEXT = "Left out of Files to update earlier";
export const SNAPSHOT_UPLOAD_ALL_LABEL = "Upload all and save the snapshot";
export const SNAPSHOT_UPLOAD_SELECTED_LABEL =
  "Upload selected and save the snapshot";
export const SNAPSHOT_SAVE_LABEL = "Save the snapshot";
export const SNAPSHOT_NOT_SAVED_TEXT = "The OS snapshot was not saved.";

export const groupHeading = (state: PendingState, count: number): string =>
  `${STATE_TEXTS[state]} (${count})`;

export const removeLabel = (name: string): string =>
  `Remove ${name} from the list`;
export const REMOVE_SELECTED_LABEL = "Remove Selected";
export const UNDO_LABEL = "Undo";
export const BACK_LABEL = "Back";
export const BACK_TO_LIST_LABEL = "Back to the list";
export const PUT_BACK_LABEL = "Put back";
export const PUT_ALL_BACK_LABEL = "Put all back";
export const REMOVED_HEADING = "Removed from the list";
export const REMOVED_EMPTY_TEXT =
  "Nothing to upload. The files you removed are under Removed files.";
export const REMOVED_INTRO_TEXT =
  "Files you chose not to upload. Each comes back to the list by itself once it changes.";
export const PRIVATE_FILES_LABEL = "All private";
export const PRIVATE_FILES_TEXT =
  "Each row says how its file goes up. Private: only whoever holds the file's key can open it; the OS keeps the key with the file. Public: anyone with the file's address can open it. A file uploaded as private before stays private.";
export const PRIVATE_BEFORE_TEXT = "Uploaded private before: it stays private.";
export const PAGE_SIZE = 50;
export const FIND_FROM = 10;
export const FIND_LABEL = "Find a file";
export const PREVIOUS_LABEL = "Previous";
export const NEXT_LABEL = "Next";

export const pageText = (page: number, count: number): string =>
  `${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, count)} of ${count}`;

export const noMatchText = (query: string): string =>
  `No file matches "${query.trim()}".`;

const pageCount = (count: number): number =>
  Math.max(1, Math.ceil(count / PAGE_SIZE));

export const removedFilesLabel = (count: number): string =>
  `Removed files (${count})`;

export const removedText = (paths: readonly string[]): string =>
  `${paths.length === 1 ? basename(paths[0]) : `${paths.length} files`} removed from the list. ${paths.length === 1 ? "It comes back" : "Each comes back"} if it changes.`;

export const notListedText = (path: string): string =>
  `${basename(path)} is not listed: it is on the network as it is, or it is not a file of yours.`;

export const notListedNote = (paths: readonly string[]): string =>
  paths.length === 1
    ? notListedText(paths[0])
    : `${paths.length} of the files to choose are not listed: they are on the network as they are, or not files of yours.`;

const FAILED_PREFIX = /^The upload failed:\s*/;

const rowText = (row: BatchRow): string => {
  switch (row.state) {
    case "pricing":
      return PRICING_TEXT;
    case "priced":
      return row.cost.text;
    case "uploaded":
      return row.note ? `Uploaded. ${row.note}` : "Uploaded";
    case "failed":
      return `Failed: ${row.text.replace(FAILED_PREFIX, "")}`;
    default:
      return row.text;
  }
};

const questionAttos = (question: BatchQuestion): string =>
  question.kind === "one" ? question.cost.atto : question.total;

const selectionText = (files: readonly PendingFile[]): string => {
  const size = files.reduce((total, file) => total + file.size, 0);

  return `${files.length} ${files.length === 1 ? "file" : "files"}, ${getFormattedSize(size)}`;
};

const snapshotLabel = (chosen: number, leftOut: boolean): string => {
  if (chosen === 0) return SNAPSHOT_SAVE_LABEL;

  return leftOut ? SNAPSHOT_UPLOAD_SELECTED_LABEL : SNAPSHOT_UPLOAD_ALL_LABEL;
};

type Asking = {
  answer: (pay: boolean) => void;
  question: BatchQuestion;
};

const Pager = ({
  count,
  label,
  onTurn,
  page,
}: {
  count: number;
  label: string;
  onTurn: (page: number) => void;
  page: number;
}): React.JSX.Element => (
  <div aria-label={`Pages of ${label}`} className="pager" role="navigation">
    <span>{pageText(page, count)}</span>
    <button
      disabled={page === 0}
      onClick={() => onTurn(page - 1)}
      type="button"
    >
      {PREVIOUS_LABEL}
    </button>
    <button
      disabled={page >= pageCount(count) - 1}
      onClick={() => onTurn(page + 1)}
      type="button"
    >
      {NEXT_LABEL}
    </button>
  </div>
);

type Group = { files: readonly PendingFile[]; state: PendingState };

const GROUP_STATES: readonly PendingState[] = ["notUploaded", "changed"];

const NO_FILES: readonly PendingFile[] = [];

const privateBefore = (path: string): boolean => {
  const record = syncRecordOf(path);

  return record !== undefined && isPrivateUpload(record);
};

const AllPrivateBox: FC<{
  disabled: boolean;
  label: string;
  onSet: (allPrivate: boolean) => void;
  privateCount: number;
  total: number;
}> = ({ disabled, label, onSet, privateCount, total }) => {
  const boxRef = useRef<HTMLInputElement>(null);
  const allPrivate = total > 0 && privateCount === total;
  const some = privateCount > 0 && !allPrivate;

  useEffect(() => {
    if (boxRef.current) boxRef.current.indeterminate = some;
  }, [some]);

  return (
    <label>
      <input
        ref={boxRef}
        checked={allPrivate}
        disabled={disabled}
        onChange={() => onSet(allPrivate)}
        type="checkbox"
      />
      {label}
    </label>
  );
};

const FilesToUpdate: FC<ComponentProcessProps> = ({ id }) => {
  const { snapshot, url } = useProcess(id);
  const { argument, url: setUrl } = useProcessesActions();
  const { readFile, stat } = useFileSystemActions();
  const { newUploads, publicFileNewVersions } = useSettings();
  const pending = usePendingFiles();
  const { partial, removed, scanned, scanning } = pending;
  const { current } = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );
  const openUploads = useOpenUploads();
  const backup = useListBackup(FILES_TO_UPDATE_WINDOW, FILES_TO_UPDATE_PLACE);
  const { start: startBackup } = backup;
  useSyncExternalStore(subscribeSync, syncSnapshot, serverSyncSnapshot);
  const [snapshotMode, setSnapshotMode] = useState(false);
  const [looking, setLooking] = useState(false);
  const leftOut = snapshotMode ? leftOutForSnapshotOf(pending) : NO_FILES;
  const toUpload = snapshotMode
    ? filesForSnapshotOf(pending)
    : changedFilesOf(pending);
  const files = useMemo(
    () => (leftOut.length > 0 ? [...toUpload, ...leftOut] : toUpload),
    [leftOut, toUpload]
  );
  const leftOutPaths = useMemo(
    () => new Set(leftOut.map(({ path }) => path)),
    [leftOut]
  );
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      needle
        ? files.filter(({ path }) => path.toLowerCase().includes(needle))
        : files,
    [files, needle]
  );
  const shownPaths = useMemo(
    () => new Set(shown.map(({ path }) => path)),
    [shown]
  );
  const groups = useMemo(
    (): Group[] =>
      GROUP_STATES.map((state) => ({
        files: shown.filter((file) => file.state === state),
        state,
      })).filter((group) => group.files.length > 0),
    [shown]
  );
  const [changedPrivateChoice, setChangedPrivateChoice] = useState<boolean>();
  const changedPrivate =
    changedPrivateChoice ?? publicFileNewVersions === "private";
  const [localPrivateChoice, setLocalPrivateChoice] = useState<boolean>();
  const localPrivate = localPrivateChoice ?? newUploads === "private";
  const [chosenVisibility, setChosenVisibility] = useState<
    ReadonlyMap<string, UploadVisibility>
  >(() => new Map());
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [pages, setPages] = useState<ReadonlyMap<string, number>>(
    () => new Map()
  );
  const pageOf = (key: string, count: number): number =>
    Math.min(pages.get(key) ?? 0, pageCount(count) - 1);
  const turnTo = (key: string, page: number): void => {
    setPages((before) => new Map(before).set(key, page));
  };
  const pageSlice = <T,>(list: readonly T[], key: string): readonly T[] => {
    const start = pageOf(key, list.length) * PAGE_SIZE;

    return list.slice(start, start + PAGE_SIZE);
  };
  const focusRef = useRef<string>(undefined);
  const [included, setIncluded] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [rows, setRows] = useState<ReadonlyMap<string, BatchRow>>(
    () => new Map()
  );
  const [phase, setPhase] = useState<BatchPhase>();
  const [running, setRunning] = useState(false);
  const [asking, setAsking] = useState<Asking>();
  const [ended, setEnded] = useState<string>();
  const [wanted, setWanted] = useState<readonly string[]>();
  const [note, setNote] = useState<string>();
  const [removedLast, setRemovedLast] = useState<readonly string[]>();
  const [showingRemoved, setShowingRemoved] = useState(false);
  const removedView = showingRemoved && removed.length > 0;

  if (showingRemoved && removed.length === 0) setShowingRemoved(false);
  const [cancelled, setCancelled] = useState(false);
  const mountedRef = useRef(false);
  const controllerRef = useRef<AbortController>(undefined);
  const askingRef = useRef<Asking>(undefined);
  const batchPathsRef = useRef<ReadonlySet<string>>(new Set());
  const waitingRef = useRef<() => void>(undefined);
  const listRef = useRef<HTMLUListElement>(null);
  const allRef = useRef<HTMLInputElement>(null);

  const elsewhere = useMemo(() => {
    const byPath = new Map<string, UploadItem>();

    current.forEach((item) => {
      if (item.path && !(running && batchPathsRef.current.has(item.path))) {
        byPath.set(item.path, item);
      }
    });

    return byPath;
  }, [current, running]);
  const waitingForResume = useMemo(
    () =>
      new Set(
        current.flatMap(({ path, state }) =>
          path && state === "retained" ? [path] : []
        )
      ),
    [current]
  );
  const canChoose = useCallback(
    (file: PendingFile): boolean =>
      isUploadable(file) && !elsewhere.has(file.path),
    [elsewhere]
  );
  const isChecked = useCallback(
    ({ path }: PendingFile): boolean =>
      leftOutPaths.has(path) ? included.has(path) : !unchecked.has(path),
    [included, leftOutPaths, unchecked]
  );
  const choosable = useMemo(
    () => files.filter((file) => canChoose(file)),
    [canChoose, files]
  );
  const chosen = useMemo(
    () => choosable.filter((file) => isChecked(file)),
    [choosable, isChecked]
  );
  const someLeftOut = chosen.length < choosable.length;
  const choosableShown = useMemo(
    () =>
      needle ? choosable.filter(({ path }) => shownPaths.has(path)) : choosable,
    [choosable, needle, shownPaths]
  );
  const chosenShown = useMemo(
    () => choosableShown.filter((file) => isChecked(file)),
    [choosableShown, isChecked]
  );
  const allShownChosen =
    chosenShown.length > 0 && chosenShown.length === choosableShown.length;

  useEffect(() => {
    mountedRef.current = true;
    loadSyncRecords();

    return () => {
      mountedRef.current = false;
      askingRef.current?.answer(false);
      controllerRef.current?.abort();
      waitingRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (allRef.current) {
      allRef.current.indeterminate = chosenShown.length > 0 && !allShownChosen;
    }
  }, [allShownChosen, chosenShown.length]);

  const enterSnapshotMode = useCallback((): void => {
    setSnapshotMode(true);
    setLocalPrivateChoice(undefined);
    setChosenVisibility(new Map());
    setShowingRemoved(false);
    setUnchecked(new Set());
    setIncluded(new Set());
    setRows(new Map());
    setEnded(undefined);
    setNote(undefined);
    setRemovedLast(undefined);
  }, []);
  const leaveSnapshotMode = useCallback((): void => {
    setSnapshotMode(false);
    setUnchecked(new Set());
    setIncluded(new Set());
    setRows(new Map());
    setEnded(undefined);
  }, []);

  useEffect(() => {
    if (!snapshot) return;

    argument(id, "snapshot", undefined);
    enterSnapshotMode();
  }, [argument, enterSnapshotMode, id, snapshot]);

  const chooseAlone = useCallback(
    (paths: readonly string[]): void => {
      if (snapshotMode) leaveSnapshotMode();
      setNote(undefined);
      setWanted(paths);
      restorePending(paths);
      paths.forEach((path) => lookAgainAt(path));
      pendingSettled().then(() => {
        if (!mountedRef.current) return;

        const missing = paths.filter(
          (path) => pendingFileOf(path)?.state !== "changed"
        );

        if (missing.length === 0) return;

        setWanted((later) =>
          later === paths
            ? paths.filter((path) => !missing.includes(path))
            : later
        );
        setNote(notListedNote(missing));
      });
    },
    [leaveSnapshotMode, snapshotMode]
  );

  useEffect(() => {
    if (!url) return;

    setUrl(id, "");
    chooseAlone([url]);
  }, [chooseAlone, id, setUrl, url]);

  useEffect(() => {
    const take = (): void => {
      const paths = takeFilesToChoose();

      if (paths && paths.length > 0) chooseAlone(paths);
    };

    take();

    return subscribeFilesToChoose(take);
  }, [chooseAlone]);

  useEffect(() => {
    if (!wanted) return;

    const listed = new Set(files.map(({ path }) => path));

    if (!wanted.every((path) => listed.has(path))) return;

    setWanted(undefined);

    if (wanted.length === 0) return;

    const chosenHere = new Set(wanted);

    setUnchecked(new Set([...listed].filter((path) => !chosenHere.has(path))));

    const first = files.findIndex(({ path }) => chosenHere.has(path));

    setQuery("");
    if (first !== -1) {
      focusRef.current = files[first].path;
      setPages((before) =>
        new Map(before).set("list", Math.floor(first / PAGE_SIZE))
      );
    }
  }, [files, wanted]);

  useEffect(() => {
    const path = focusRef.current;

    if (!path) return;

    const row = [...(listRef.current?.children ?? [])].find(
      (element) =>
        element instanceof HTMLElement && element.dataset.path === path
    );

    if (!row) return;

    focusRef.current = undefined;
    row.scrollIntoView?.({ block: "nearest" });
    row.querySelector("input")?.focus({ preventScroll: true });
  }, [pages, shown]);

  const toggle = useCallback(
    (path: string): void => {
      const flip = (set: ReadonlySet<string>): ReadonlySet<string> => {
        const next = new Set(set);

        if (!next.delete(path)) next.add(path);

        return next;
      };

      if (leftOutPaths.has(path)) setIncluded(flip);
      else setUnchecked(flip);
    },
    [leftOutPaths]
  );
  const toggleAll = useCallback((): void => {
    const own = choosableShown
      .filter(({ path }) => !leftOutPaths.has(path))
      .map(({ path }) => path);
    const left = choosableShown
      .filter(({ path }) => leftOutPaths.has(path))
      .map(({ path }) => path);
    const without =
      (paths: readonly string[]) =>
      (before: ReadonlySet<string>): ReadonlySet<string> => {
        const next = new Set(before);

        paths.forEach((path) => next.delete(path));

        return next;
      };
    const withAll =
      (paths: readonly string[]) =>
      (before: ReadonlySet<string>): ReadonlySet<string> =>
        new Set([...before, ...paths]);

    if (allShownChosen) {
      setUnchecked(withAll(own));
      setIncluded(without(left));
    } else {
      setUnchecked(without(own));
      setIncluded(withAll(left));
    }
  }, [allShownChosen, choosableShown, leftOutPaths]);
  const ask = useCallback(
    (question: BatchQuestion): Promise<boolean> =>
      new Promise((resolve) => {
        if (!mountedRef.current) {
          resolve(false);
          return;
        }

        const next: Asking = {
          answer: (pay) => {
            if (askingRef.current === next) askingRef.current = undefined;
            if (mountedRef.current) setAsking(undefined);
            resolve(pay);
          },
          question,
        };

        askingRef.current = next;
        setAsking(next);
      }),
    []
  );
  const saveSnapshot = useCallback((): void => {
    waitingRef.current?.();
    waitingRef.current = undefined;

    if (!listBackupSnapshot().running) {
      startBackup();
      return;
    }

    const unsubscribe = subscribeListBackup(() => {
      if (listBackupSnapshot().running) return;

      unsubscribe();
      waitingRef.current = undefined;
      if (mountedRef.current) startBackup();
    });

    waitingRef.current = unsubscribe;
  }, [startBackup]);
  const boxOf = useCallback(
    ({ state }: PendingFile): boolean =>
      snapshotMode && state === "notUploaded" ? localPrivate : changedPrivate,
    [changedPrivate, localPrivate, snapshotMode]
  );
  const visibilityFor = useCallback(
    (file: PendingFile): UploadVisibility =>
      privateBefore(file.path)
        ? "private"
        : (chosenVisibility.get(file.path) ??
          (boxOf(file) ? "private" : "public")),
    [boxOf, chosenVisibility]
  );
  const goesUpPrivate = useCallback(
    (file: PendingFile): boolean => visibilityFor(file) === "private",
    [visibilityFor]
  );
  const visibilityOfRows = useCallback(
    (list: readonly PendingFile[]): BatchVisibility =>
      (path) => {
        const file = list.find((each) => each.path === path);

        return file ? visibilityFor(file) : "public";
      },
    [visibilityFor]
  );
  const chooseVisibility = (
    path: string,
    visibility: UploadVisibility
  ): void => {
    setChosenVisibility((before) => new Map(before).set(path, visibility));
  };
  const setAll = (
    group: readonly PendingFile[],
    setGroupPrivate: (next: boolean) => void,
    allPrivate: boolean
  ): void => {
    if (needle) {
      setChosenVisibility((before) => {
        const next = new Map(before);

        group.forEach(({ path }) =>
          next.set(path, allPrivate ? "public" : "private")
        );

        return next;
      });
      return;
    }
    setGroupPrivate(!allPrivate);
    setChosenVisibility((before) => {
      const next = new Map(before);

      group.forEach(({ path }) => next.delete(path));

      return next;
    });
  };

  const start = useCallback(
    (
      paths: readonly string[],
      visibility: BatchVisibility,
      forSnapshot = false,
      probePublic?: (path: string) => boolean
    ): void => {
      if (controllerRef.current || paths.length === 0) return;

      const controller = new AbortController();

      controllerRef.current = controller;
      batchPathsRef.current = new Set(paths);
      setRows(new Map());
      setEnded(undefined);
      setNote(undefined);
      setCancelled(false);
      setRunning(true);
      runBatch(
        paths,
        { readFile, stat },
        {
          ask,
          onPhase: (next) => {
            if (mountedRef.current) setPhase(next);
          },
          onRow: (path, row) => {
            if (mountedRef.current) {
              setRows((before) => new Map(before).set(path, row));
            }
          },
        },
        controller.signal,
        { backUpAfter: !forSnapshot, probePublic, visibility }
      ).then((end) => {
        controllerRef.current = undefined;

        if (!mountedRef.current) return;

        const stopped =
          end.text === CANCELLED_TEXT || end.text === STOPPED_TEXT;

        setEnded(
          [endText(end), forSnapshot && stopped ? SNAPSHOT_NOT_SAVED_TEXT : ""]
            .filter(Boolean)
            .join(" ") || undefined
        );
        setPhase(undefined);
        setRunning(false);
        if (forSnapshot && !stopped) saveSnapshot();
      });
    },
    [ask, readFile, saveSnapshot, stat]
  );
  const listVisibility: BatchVisibility = visibilityOfRows(files);
  const startSnapshot = useCallback((): void => {
    if (chosen.length === 0) {
      saveSnapshot();
      return;
    }

    const localPaths = new Set(
      chosen
        .filter(({ state }) => state === "notUploaded")
        .map(({ path }) => path)
    );

    start(
      chosen.map(({ path }) => path),
      visibilityOfRows(chosen),
      true,
      (path) => localPaths.has(path)
    );
  }, [chosen, saveSnapshot, start, visibilityOfRows]);
  const askToSaveSnapshot = useCallback((): void => {
    setLooking(true);
    snapshotUploadsToOffer().then((offered) => {
      if (!mountedRef.current) return;

      setLooking(false);
      if (offersUploads(offered)) enterSnapshotMode();
      else startBackup();
    });
  }, [enterSnapshotMode, startBackup]);
  const cancel = useCallback((): void => {
    setCancelled(true);
    askingRef.current?.answer(false);
    controllerRef.current?.abort();
  }, []);
  const remove = useCallback((paths: readonly string[]): void => {
    const taken = removeFromPending(paths);

    if (taken.length === 0) return;

    setRemovedLast(taken);
    setUnchecked((left) => {
      const next = new Set(left);

      taken.forEach((path) => next.delete(path));

      return next;
    });
  }, []);
  const undoRemove = useCallback((): void => {
    if (removedLast) restorePending(removedLast);
    setRemovedLast(undefined);
  }, [removedLast]);
  const refresh = useCallback((): void => {
    setNote(undefined);
    loadSyncRecords().then(() => scanPendingFiles());
  }, []);

  const statusOf = (
    file: PendingFile
  ): { failed?: boolean; retained?: boolean; text: string } | undefined => {
    const row = rows.get(file.path);

    if (row && (row.state !== "retained" || waitingForResume.has(file.path))) {
      return {
        failed: row.state === "failed",
        retained: row.state === "retained",
        text: rowText(row),
      };
    }

    const item = elsewhere.get(file.path);

    if (item) {
      return {
        retained: item.state === "retained",
        text: `${item.source}: ${item.statusText}`,
      };
    }

    const problem = sizeProblem(file.size);

    if (problem) return { text: problem };

    return leftOutPaths.has(file.path) ? { text: LEFT_OUT_TEXT } : undefined;
  };

  const emptyText = (): string => {
    if (!scanned) {
      return snapshotMode ? LOOKING_FOR_SNAPSHOT_TEXT : LOOKING_TEXT;
    }
    if (removed.length > 0) return REMOVED_EMPTY_TEXT;

    return snapshotMode ? SNAPSHOT_EMPTY_TEXT : EMPTY_TEXT;
  };

  const rowOf = (file: PendingFile): React.JSX.Element => {
    const { path, size } = file;
    const name = basename(path);
    const folder = dirname(path);
    const status = statusOf(file);
    const allowed = canChoose(file);
    const wasLeftOut = leftOutPaths.has(path);
    const locked = privateBefore(path);
    const goesUp = visibilityFor(file);
    const pillsName = `visibility:${path}`;

    return (
      <li
        key={path}
        className={`file${snapshotMode ? " for-snapshot" : ""}${wasLeftOut ? " left-out" : ""}`}
        data-path={path}
      >
        <input
          aria-label={`Include ${name}`}
          checked={allowed && isChecked(file)}
          disabled={running || !allowed}
          onChange={() => toggle(path)}
          type="checkbox"
        />
        <Icon imgSize={32} src={getTypeIcon(getExtension(path))} singleSrc />
        <div className="what">
          <span className="headline">
            <span className="name" title={path}>
              {name}
            </span>
            <span
              aria-label={`How ${name} goes up`}
              className={`pills${locked ? " locked" : ""}`}
              role="radiogroup"
              title={locked ? PRIVATE_BEFORE_TEXT : undefined}
            >
              {VISIBILITIES.map((choice) => (
                <span key={choice}>
                  <input
                    checked={goesUp === choice}
                    disabled={running || locked}
                    id={`${pillsName}:${choice}`}
                    name={pillsName}
                    onChange={() => chooseVisibility(path, choice)}
                    type="radio"
                    value={choice}
                  />
                  <label className="pill" htmlFor={`${pillsName}:${choice}`}>
                    {VISIBILITY_LABELS[choice]}
                  </label>
                </span>
              ))}
            </span>
          </span>
          <span className="folder" title={folder}>
            {folder}
          </span>
          {status && (
            <p className={`status${status.failed ? " failed" : ""}`}>
              {status.text}
              {status.retained && (
                <button className="link" onClick={openUploads} type="button">
                  Open Uploads
                </button>
              )}
            </p>
          )}
        </div>
        <span className="size">{getFormattedSize(size)}</span>
        {!snapshotMode && (
          <button
            aria-label={`Upload ${name}`}
            disabled={running || !allowed}
            onClick={() => start([path], goesUp)}
            type="button"
          >
            Upload
          </button>
        )}
        {!wasLeftOut && (
          <button
            aria-label={removeLabel(name)}
            className="trash"
            disabled={running || elsewhere.has(path)}
            onClick={() => remove([path])}
            title={removeLabel(name)}
            type="button"
          >
            <TrashIcon />
          </button>
        )}
      </li>
    );
  };

  return (
    <StyledFilesToUpdate>
      <header>
        <AutonomiMark size={SYNC_MARK_SIZE} />
        <p className="intro">
          {snapshotMode ? SNAPSHOT_INTRO_TEXT : INTRO_TEXT}
        </p>
        {snapshotMode ? (
          <StyledButton
            disabled={running}
            onClick={leaveSnapshotMode}
            type="button"
          >
            {BACK_TO_LIST_LABEL}
          </StyledButton>
        ) : (
          <StyledButton
            disabled={running || looking || backup.running}
            onClick={askToSaveSnapshot}
            type="button"
          >
            {backup.saveLabel}
          </StyledButton>
        )}
        <StyledButton
          disabled={running || scanning}
          onClick={refresh}
          type="button"
        >
          Refresh
        </StyledButton>
      </header>
      <div className="notes">
        {looking && <p role="status">{LOOKING_FOR_SNAPSHOT_TEXT}</p>}
        {backup.here && backup.text && <p role="status">{backup.text}</p>}
        {backup.here && backup.running && backup.step && (
          <ListBackupSteps step={backup.step} />
        )}
        {scanning && files.length > 0 && (
          <p>{snapshotMode ? LOOKING_FOR_SNAPSHOT_TEXT : LOOKING_TEXT}</p>
        )}
        {partial && <p>{PARTIAL_TEXT}</p>}
        {note && <p role="alert">{note}</p>}
        {removedLast && (
          <p role="status">
            {removedText(removedLast)}{" "}
            <button className="link" onClick={undoRemove} type="button">
              {UNDO_LABEL}
            </button>{" "}
            <button
              className="link"
              onClick={() => {
                setRemovedLast(undefined);
                setShowingRemoved(false);
              }}
              type="button"
            >
              {BACK_LABEL}
            </button>
          </p>
        )}
      </div>
      {removedView ? (
        <>
          <div className="all removed-head">
            <span className="heading">{REMOVED_HEADING}</span>
            <div className="buttons">
              <StyledButton
                onClick={() => restorePending(removed)}
                type="button"
              >
                {PUT_ALL_BACK_LABEL}
              </StyledButton>
              <StyledButton
                onClick={() => setShowingRemoved(false)}
                type="button"
              >
                {BACK_TO_LIST_LABEL}
              </StyledButton>
            </div>
          </div>
          <p className="removed-intro">{REMOVED_INTRO_TEXT}</p>
          <ul aria-label={REMOVED_HEADING} className="list">
            {pageSlice(removed, "removed").map((path) => {
              const name = basename(path);
              const folder = dirname(path);

              return (
                <li key={path} className="file removed" data-path={path}>
                  <Icon
                    imgSize={32}
                    src={getTypeIcon(getExtension(path))}
                    singleSrc
                  />
                  <div className="what">
                    <span className="name" title={path}>
                      {name}
                    </span>
                    <span className="folder" title={folder}>
                      {folder}
                    </span>
                  </div>
                  <button
                    aria-label={`${PUT_BACK_LABEL} ${name}`}
                    onClick={() => restorePending([path])}
                    type="button"
                  >
                    {PUT_BACK_LABEL}
                  </button>
                </li>
              );
            })}
          </ul>
          {removed.length > PAGE_SIZE && (
            <Pager
              count={removed.length}
              label={REMOVED_HEADING}
              onTurn={(page) => turnTo("removed", page)}
              page={pageOf("removed", removed.length)}
            />
          )}
        </>
      ) : (
        <>
          {files.length > 0 && (
            <div className="all">
              <label>
                <input
                  ref={allRef}
                  checked={allShownChosen}
                  disabled={running || choosableShown.length === 0}
                  onChange={toggleAll}
                  type="checkbox"
                />
                Select all
              </label>
              {(files.length > FIND_FROM || query !== "") && (
                <input
                  aria-label={FIND_LABEL}
                  className="find"
                  onChange={({ target }) => {
                    setQuery(target.value);
                    setPages(new Map());
                  }}
                  placeholder={FIND_LABEL}
                  type="search"
                  value={query}
                />
              )}
              <StyledButton
                disabled={running || chosenShown.length === 0}
                onClick={() => remove(chosenShown.map(({ path }) => path))}
                type="button"
              >
                {REMOVE_SELECTED_LABEL}
              </StyledButton>
            </div>
          )}
          {snapshotMode && groups.length > 0 ? (
            <div className="groups">
              {groups.map((group) => {
                const heading = groupHeading(group.state, group.files.length);
                const local = group.state === "notUploaded";

                return (
                  <section key={group.state} className="group">
                    <div className="group-head">
                      <span className="heading">{heading}</span>
                      {group.files.length > PAGE_SIZE && (
                        <Pager
                          count={group.files.length}
                          label={heading}
                          onTurn={(page) => turnTo(group.state, page)}
                          page={pageOf(group.state, group.files.length)}
                        />
                      )}
                      <AllPrivateBox
                        disabled={running}
                        label={GROUP_PRIVATE_LABEL}
                        onSet={(allPrivate) =>
                          setAll(
                            group.files,
                            local
                              ? setLocalPrivateChoice
                              : setChangedPrivateChoice,
                            allPrivate
                          )
                        }
                        privateCount={group.files.filter(goesUpPrivate).length}
                        total={group.files.length}
                      />
                    </div>
                    <ul aria-label={heading} className="list">
                      {pageSlice(group.files, group.state).map((file) =>
                        rowOf(file)
                      )}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : (
            <>
              <ul ref={listRef} aria-label="Files to update" className="list">
                {shown.length === 0 && (
                  <li className="empty">
                    {files.length > 0 ? noMatchText(query) : emptyText()}
                  </li>
                )}
                {pageSlice(shown, "list").map((file) => rowOf(file))}
              </ul>
              {shown.length > PAGE_SIZE && (
                <Pager
                  count={shown.length}
                  label="Files to update"
                  onTurn={(page) => turnTo("list", page)}
                  page={pageOf("list", shown.length)}
                />
              )}
            </>
          )}
          {removed.length > 0 && (
            <p className="removed-link">
              <button
                className="link"
                onClick={() => setShowingRemoved(true)}
                type="button"
              >
                {removedFilesLabel(removed.length)}
              </button>
            </p>
          )}
        </>
      )}
      <footer>
        {!removedView &&
          (snapshotMode ? (
            <p className="snapshot-note">{SNAPSHOT_PRIVATE_NOTE}</p>
          ) : (
            <div className="visibility">
              <AllPrivateBox
                disabled={running}
                label={PRIVATE_FILES_LABEL}
                onSet={(allPrivate) =>
                  setAll(shown, setChangedPrivateChoice, allPrivate)
                }
                privateCount={shown.filter(goesUpPrivate).length}
                total={shown.length}
              />
              <p className="note">{PRIVATE_FILES_TEXT}</p>
            </div>
          ))}
        {ended && !running && <p className="ended">{ended}</p>}
        {backup.asking ? (
          <div aria-label="Confirm" className="question" role="group">
            <p>{backupQuestionText(backup.asking.question)}</p>
            <p className="note">{BACKUP_NOTE}</p>
            <div className="buttons">
              <StyledButton
                onClick={() => backup.asking?.answer(true)}
                title={`${backup.asking.question.total.atto} attos`}
                type="button"
              >
                Pay
              </StyledButton>
              <StyledButton
                onClick={() => backup.asking?.answer(false)}
                type="button"
              >
                Cancel
              </StyledButton>
            </div>
          </div>
        ) : asking ? (
          <div aria-label="Confirm" className="question" role="group">
            <p>{questionText(asking.question)}</p>
            <p className="note">{questionNote(asking.question)}</p>
            {asking.question.kind === "all" && (
              <p className="note">{REASK_NOTE}</p>
            )}
            <div className="buttons">
              <StyledButton
                onClick={() => asking.answer(true)}
                title={`${questionAttos(asking.question)} attos`}
                type="button"
              >
                Pay
              </StyledButton>
              <StyledButton onClick={cancel} type="button">
                Cancel
              </StyledButton>
            </div>
          </div>
        ) : removedView ? undefined : (
          <div className="bar">
            <p role="status">
              {running && phase ? phaseText(phase) : selectionText(chosen)}
            </p>
            {running ? (
              <StyledButton disabled={cancelled} onClick={cancel} type="button">
                Cancel
              </StyledButton>
            ) : snapshotMode ? (
              <StyledButton
                disabled={backup.running}
                onClick={startSnapshot}
                type="button"
              >
                {snapshotLabel(chosen.length, someLeftOut)}
              </StyledButton>
            ) : (
              <StyledButton
                disabled={chosen.length === 0}
                onClick={() =>
                  start(
                    chosen.map(({ path }) => path),
                    listVisibility
                  )
                }
                type="button"
              >
                {someLeftOut ? "Upload selected" : "Upload all"}
              </StyledButton>
            )}
          </div>
        )}
      </footer>
    </StyledFilesToUpdate>
  );
};

export default memo(FilesToUpdate);
