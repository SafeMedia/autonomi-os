import { basename, join } from "path";
import type Stats from "browserfs/dist/node/core/node_fs_stats";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import {
  canChooseFolder,
  checkFolderName,
  checkSaveName,
  DEFAULT_TITLES,
  describeTypes,
  filterEntries,
  FOLDER_NOT_CHOSEN_TEXT,
  isHiddenPath,
  NEW_FOLDER_NAME,
  NEW_FOLDER_NOT_CHOSEN_TEXT,
  normalizeTypes,
  parentFolder,
  PICKER_SHORTCUTS,
  pickStartFolder,
  SEVERAL_FILES_HINT,
} from "components/system/Dialogs/FilePicker/functions";
import StyledFilePicker from "components/system/Dialogs/FilePicker/StyledFilePicker";
import { type PickerEntry } from "components/system/Dialogs/FilePicker/types";
import StyledButton from "components/system/Dialogs/StyledButton";
import useCloseOnEscape from "components/system/Dialogs/useCloseOnEscape";
import { getIconByFileExtension } from "components/system/Files/FileEntry/functions";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import {
  getProcess,
  getProcesses,
  useProcess,
  useProcessesActions,
} from "contexts/process";
import Icon from "styles/common/Icon";
import { sanitizeFileName } from "utils/apps/bridgeData";
import { formatSize } from "utils/apps/bridgeHost";
import { FOLDER_ICON, PREVENT_SCROLL } from "utils/constants";
import { getExtension, haltEvent } from "utils/functions";
import { isComposingKey } from "utils/keyboard";


const ALL_FILES = "*";
// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;

type ReplaceQuestion = { name: string; path: string };

const listFolder = async (
  folder: string,
  readdir: (path: string) => Promise<string[]>,
  stat: (path: string) => Promise<Stats>
): Promise<PickerEntry[]> => {
  const names = await readdir(folder);
  const listed = await Promise.all(
    names.map(async (name): Promise<PickerEntry | undefined> => {
      const path = join(folder, name);

      try {
        const stats = await stat(path);

        return {
          isDirectory: stats.isDirectory(),
          modified: stats.mtimeMs,
          name,
          path,
          size: stats.size,
        };
      } catch {
        return undefined;
      }
    })
  );

  return listed.filter((entry): entry is PickerEntry => Boolean(entry));
};

const FilePicker: FC<ComponentProcessProps> = ({ id }) => {
  const { closeWithTransition, title } = useProcessesActions();
  const { closing = false, filePicker } = useProcess(id);
  const { exists, mkdir, readdir, stat, updateFolder } = useFileSystemActions();
  const rootFs = useRootFs();
  const requestRef = useRef(filePicker ?? getProcess(id)?.filePicker);

  if (filePicker && !requestRef.current) requestRef.current = filePicker;

  const request = requestRef.current;
  const mode = request?.mode ?? "open";
  const multiple = mode === "open" && Boolean(request?.multiple);
  const folderMode = mode === "folder";
  const types = useMemo(() => normalizeTypes(request?.types), [request?.types]);
  const [folder, setFolder] = useState<string>();
  const [entries, setEntries] = useState<PickerEntry[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const anchorRef = useRef<string | undefined>(undefined);
  const [fileName, setFileName] = useState(request?.defaultName ?? "");
  const [showAll, setShowAll] = useState(types.length === 0);
  const [notice, setNotice] = useState("");
  const [replace, setReplace] = useState<ReplaceQuestion>();
  const [newName, setNewName] = useState<string>();
  const naming = newName !== undefined;
  const newNameRef = useRef<HTMLInputElement>(null);
  const answered = useRef(false);
  const { onKeyDownCapture: closeOnEscapeKey, tabIndex } = useCloseOnEscape(id);
  const listId = `filepicker-list-${id}`.replace(/\s/g, "_");
  const nameId = `filepicker-name-${id}`.replace(/\s/g, "_");
  const typeId = `filepicker-type-${id}`.replace(/\s/g, "_");

  const answer = useCallback(
    (paths: null | string[]): void => {
      if (answered.current) return;

      answered.current = true;
      requestRef.current?.resolve(paths);
      closeWithTransition(id);
    },
    [closeWithTransition, id]
  );

  const isFolder = useCallback(
    async (path: string): Promise<boolean> => {
      try {
        return (await exists(path)) && (await stat(path)).isDirectory();
      } catch {
        return false;
      }
    },
    [exists, stat]
  );

  const navigate = useCallback(
    async (path: string): Promise<void> => {
      if (isHiddenPath(path) || !(await isFolder(path))) {
        setNotice("That folder cannot be opened.");
        return;
      }

      setNotice("");
      setSelected([]);
      anchorRef.current = undefined;
      setFolder(path);
    },
    [isFolder]
  );

  useEffect(() => {
    if (!request && !getProcess(id)?.filePicker) closeWithTransition(id);
  }, [closeWithTransition, id, request]);

  useEffect(() => {
    title(id, request?.title || DEFAULT_TITLES[mode]);
  }, [id, mode, request?.title, title]);

  useEffect(() => {
    let active = true;

    pickStartFolder(request?.directory, isFolder).then((start) => {
      if (active) setFolder(start);
    });

    return () => {
      active = false;
    };
  }, [isFolder, request?.directory]);

  useEffect(() => {
    let active = true;

    if (folder !== undefined) {
      listFolder(folder, readdir, stat)
        .then((listed) => {
          if (active) setEntries(listed);
        })
        .catch(() => {
          if (active) {
            setEntries([]);
            setNotice("That folder cannot be read.");
          }
        });
    }

    return () => {
      active = false;
    };
  }, [folder, readdir, stat]);

  useEffect(() => {
    if (closing) answer(CANCELLED);
  }, [answer, closing]);

  const answerRef = useRef(answer);

  answerRef.current = answer;
  useEffect(
    () => () => {
      if (!getProcesses()[id]) answerRef.current(CANCELLED);
    },
    [id]
  );

  const shown = useMemo(
    () =>
      folderMode
        ? filterEntries(entries, [], true).filter(
            ({ isDirectory }) => isDirectory
          )
        : filterEntries(entries, types, showAll),
    [entries, folderMode, showAll, types]
  );
  const folderTarget = folderMode
    ? (shown.find(
        ({ isDirectory, path }) => isDirectory && selected.includes(path)
      )?.path ?? folder)
    : undefined;
  const folderChoosable =
    folderTarget !== undefined &&
    canChooseFolder(folderTarget, rootFs?.mntMap ?? {});
  const folderNotice =
    folderTarget !== undefined && !folderChoosable
      ? FOLDER_NOT_CHOSEN_TEXT
      : "";
  const chosenFiles = shown.filter(
    ({ isDirectory, path }) => !isDirectory && selected.includes(path)
  ).length;

  const select = useCallback(
    (entry: PickerEntry, event: React.MouseEvent): void => {
      setNotice("");

      if (entry.isDirectory) {
        setSelected([entry.path]);
        return;
      }

      if (multiple && event.shiftKey && anchorRef.current !== undefined) {
        const files = shown.filter(({ isDirectory }) => !isDirectory);
        const from = files.findIndex(({ path }) => path === anchorRef.current);
        const to = files.findIndex(({ path }) => path === entry.path);

        if (from !== -1 && to !== -1) {
          const range = files
            .slice(Math.min(from, to), Math.max(from, to) + 1)
            .map(({ path }) => path);

          setSelected((current) =>
            event.ctrlKey || event.metaKey
              ? [...current, ...range.filter((path) => !current.includes(path))]
              : range
          );

          return;
        }
      }
      if (multiple && (event.ctrlKey || event.metaKey)) {
        setSelected((current) =>
          current.includes(entry.path)
            ? current.filter((path) => path !== entry.path)
            : [...current, entry.path]
        );
      } else {
        setSelected([entry.path]);
      }
      anchorRef.current = entry.path;

      if (mode === "save") setFileName(entry.name);
    },
    [mode, multiple, shown]
  );

  const openSelection = useCallback((): void => {
    if (folder === undefined) return;

    const picked = shown.filter(
      ({ isDirectory, path }) => !isDirectory && selected.includes(path)
    );
    const folderPicked = shown.find(
      ({ isDirectory, path }) => isDirectory && selected.includes(path)
    );

    if (picked.length > 0) {
      answer(picked.map(({ path }) => path));
    } else if (folderPicked) {
      navigate(folderPicked.path);
    } else {
      setNotice("Choose a file.");
    }
  }, [answer, folder, navigate, selected, shown]);

  const saveAs = useCallback(async (): Promise<void> => {
    if (folder === undefined) return;

    const check = checkSaveName(fileName, folder, types);

    if (!check.ok) {
      setNotice(check.reason);
      return;
    }

    const existing = entries.find(({ path }) => path === check.path);

    if (existing?.isDirectory) {
      setNotice("A folder has that name already.");
    } else if (existing || (await exists(check.path))) {
      setReplace({ name: check.name, path: check.path });
    } else {
      answer([check.path]);
    }
  }, [answer, entries, exists, fileName, folder, types]);

  const chooseFolder = useCallback((): void => {
    if (folderTarget === undefined) return;

    if (folderChoosable) answer([folderTarget]);
    else setNotice(FOLDER_NOT_CHOSEN_TEXT);
  }, [answer, folderChoosable, folderTarget]);

  const confirm = useCallback((): void => {
    if (mode === "save") saveAs();
    else if (mode === "folder") chooseFolder();
    else openSelection();
  }, [chooseFolder, mode, openSelection, saveAs]);

  const makesFolders = folderMode || mode === "save";
  const offeredName =
    (folderMode && sanitizeFileName(request?.defaultName)) || NEW_FOLDER_NAME;

  const toggleNaming = useCallback((): void => {
    setNotice("");
    setNewName((current) => (current === undefined ? offeredName : undefined));
  }, [offeredName]);

  useEffect(() => {
    if (naming) {
      newNameRef.current?.focus(PREVENT_SCROLL);
      newNameRef.current?.select();
    }
  }, [naming]);

  const makeFolder = useCallback(async (): Promise<void> => {
    if (folder === undefined || newName === undefined) return;

    const check = checkFolderName(newName, folder);

    if (!check.ok) {
      setNotice(check.reason);
      return;
    }
    if (
      entries.some(({ path }) => path === check.path) ||
      (await exists(check.path))
    ) {
      setNotice("A file or folder has that name already.");
      return;
    }
    if (folderMode && !canChooseFolder(check.path, rootFs?.mntMap ?? {})) {
      setNotice(NEW_FOLDER_NOT_CHOSEN_TEXT);
      return;
    }

    try {
      await mkdir(check.path);
    } catch {
      setNotice("The folder could not be made here.");
      return;
    }

    try {
      await updateFolder(folder, check.name);
    } catch {
      // empty
    }

    setNewName(undefined);
    navigate(check.path);
  }, [
    entries,
    exists,
    folder,
    folderMode,
    mkdir,
    navigate,
    newName,
    rootFs?.mntMap,
    updateFolder,
  ]);

  const activate = useCallback(
    (entry: PickerEntry): void => {
      if (entry.isDirectory) {
        navigate(entry.path);
      } else if (mode === "open") {
        answer([entry.path]);
      } else {
        setFileName(entry.name);
        saveAs();
      }
    },
    [answer, mode, navigate, saveAs]
  );

  return (
    <StyledFilePicker
      ref={(element) => {
        if (
          !closing &&
          !answered.current &&
          !element?.contains(document.activeElement)
        ) {
          element?.focus(PREVENT_SCROLL);
        }
      }}
      aria-busy={folder === undefined || undefined}
      onContextMenu={haltEvent}
      onKeyDownCapture={(event) => {
        if (
          naming &&
          event.key === "Escape" &&
          !isComposingKey(event.nativeEvent)
        ) {
          event.preventDefault();
          event.stopPropagation();
          setNewName(undefined);
        } else {
          closeOnEscapeKey(event);
        }
      }}
      tabIndex={tabIndex}
    >
      <nav aria-label="Places" className="places">
        <StyledButton
          disabled={!folder || folder === "/"}
          onClick={() => folder && navigate(parentFolder(folder))}
          type="button"
        >
          Up
        </StyledButton>
        {PICKER_SHORTCUTS.map(({ name, path }) => (
          <StyledButton
            key={path}
            aria-pressed={folder === path}
            onClick={() => navigate(path)}
            type="button"
          >
            {name}
          </StyledButton>
        ))}
        <output aria-label="Current folder" title={folder}>
          {folder ?? ""}
        </output>
        {makesFolders && (
          <StyledButton
            aria-pressed={naming}
            disabled={folder === undefined}
            onClick={toggleNaming}
            type="button"
          >
            New folder
          </StyledButton>
        )}
      </nav>
      {folderMode && request?.reason && (
        <p className="reason">{request.reason}</p>
      )}
      {naming && (
        <div className="new-folder">
          <Icon alt="" displaySize={16} imgSize={16} src={FOLDER_ICON} />
          <input
            ref={newNameRef}
            aria-label="Name of the new folder"
            autoComplete="off"
            onChange={({ target }) => {
              setNotice("");
              setNewName(target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                makeFolder();
              }
            }}
            spellCheck={false}
            type="text"
            value={newName ?? ""}
          />
          <StyledButton onClick={makeFolder} type="button">
            Create
          </StyledButton>
        </div>
      )}
      <ul aria-label="Files" className="entries" id={listId}>
        {shown.map((entry) => (
          <li
            key={entry.path}
            className={selected.includes(entry.path) ? "selected" : undefined}
          >
            <button
              aria-pressed={selected.includes(entry.path)}
              onClick={(event) => select(entry, event)}
              onDoubleClick={() => activate(entry)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  activate(entry);
                }
              }}
              title={entry.name}
              type="button"
            >
              <Icon
                alt=""
                displaySize={16}
                imgSize={16}
                src={
                  entry.isDirectory
                    ? FOLDER_ICON
                    : getIconByFileExtension(getExtension(entry.name))
                }
              />
              <span className="name">{entry.name}</span>
              {!entry.isDirectory && (
                <span className="size">{formatSize(entry.size)}</span>
              )}
            </button>
          </li>
        ))}
        {folder !== undefined && shown.length === 0 && (
          <li className="empty">
            {folderMode
              ? "No folders here."
              : showAll
                ? "This folder is empty."
                : "No matching files here."}
          </li>
        )}
      </ul>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          confirm();
        }}
      >
        {mode === "save" && (
          <>
            <label htmlFor={nameId}>File name:</label>
            <input
              autoComplete="off"
              id={nameId}
              onChange={({ target }) => {
                setNotice("");
                setFileName(target.value);
              }}
              spellCheck={false}
              type="text"
              value={fileName}
            />
          </>
        )}
        {!folderMode && types.length > 0 && (
          <>
            <label htmlFor={typeId}>Type:</label>
            <select
              id={typeId}
              onChange={({ target }) => setShowAll(target.value === ALL_FILES)}
              value={showAll ? ALL_FILES : types.join(",")}
            >
              <option value={types.join(",")}>{describeTypes(types)}</option>
              <option value={ALL_FILES}>All files</option>
            </select>
          </>
        )}
      </form>
      {multiple && <p className="hint">{SEVERAL_FILES_HINT}</p>}
      <p className="notice" role="status">
        {notice || folderNotice}
      </p>
      <nav aria-label="Actions" className="actions">
        <StyledButton
          className={folderMode || chosenFiles > 1 ? "choose" : undefined}
          disabled={folder === undefined}
          onClick={confirm}
          type="button"
        >
          {folderMode
            ? folderTarget !== undefined && folderTarget !== folder
              ? `Choose ${basename(folderTarget)}`
              : "Choose this folder"
            : mode === "save"
              ? "Save"
              : chosenFiles > 1
                ? `Open ${chosenFiles} files`
                : "Open"}
        </StyledButton>
        <StyledButton onClick={() => answer(CANCELLED)} type="button">
          Cancel
        </StyledButton>
      </nav>
      {replace && (
        <div
          aria-describedby={`${nameId}-replace`}
          aria-modal="true"
          className="replace"
          role="alertdialog"
        >
          <h2>Replace {replace.name}?</h2>
          <p id={`${nameId}-replace`}>
            A file named {basename(replace.path)} already exists in this folder.
            Replacing it overwrites its contents.
          </p>
          <nav>
            <StyledButton
              ref={(element) => {
                if (!closing && !answered.current) {
                  element?.focus(PREVENT_SCROLL);
                }
              }}
              onClick={() => answer([replace.path])}
              type="button"
            >
              Replace
            </StyledButton>
            <StyledButton onClick={() => setReplace(undefined)} type="button">
              Cancel
            </StyledButton>
          </nav>
        </div>
      )}
    </StyledFilePicker>
  );
};

export default memo(FilePicker);
