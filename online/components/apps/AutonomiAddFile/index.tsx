import { basename, dirname } from "path";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ADD_FILE_SOURCE,
  addressesText,
  ALREADY_LISTED_TEXT,
  ANT_LATER_TEXT,
  APP_DATA_TEXT,
  type AutonomiFileSaved,
  BATCH_QUESTION_NOTE,
  BATCH_QUESTION_TEXT,
  batchPhaseText,
  batchRowText,
  BULK_AFTER_TEXT,
  CHANGED_SINCE_CHOSEN_TEXT,
  COMMON_CONTENT_TYPES,
  contentTypeOf,
  COPIED_ALL_TEXT,
  COPY_ALL_TEXT,
  COPY_LINK_TEXT,
  DEFAULT_CONTENT_TYPE,
  DROP_NOTE,
  DROP_TEXT,
  dropEffectFor,
  droppedOsPaths,
  FILES_TEXT,
  FOLDER_TEXT,
  FOLDERS_LEFT_OUT_TEXT,
  IN_ARCHIVE_TEXT,
  IN_ARCHIVE_UPLOADED_TEXT,
  keepUploadedFile,
  KEPT_IN_OS_TEXT,
  keyWordOf,
  NO_ADDRESSES_TEXT,
  NO_NAME_TEXT,
  type OriginalFile,
  OS_DOCUMENT_TEXT,
  PRIVATE_ANT_TEXT,
  PRIVATE_BEFORE_TEXT,
  PRIVATE_LINK_NOTE,
  PRIVATE_LINK_TEXT,
  PRIVATE_UPLOADED_TEXT,
  PUBLIC_BEFORE_TEXT,
  publicBeforeFilesText,
  readOriginal,
  REMOVE_ALL_TEXT,
  REMOVE_TEXT,
  SAVE_ALL_ANT_TEXT,
  SAVE_ALL_ANT_TITLE,
  saveAutonomiFile,
  scrollToShow,
  SHARE_HINT_FILES_TEXT,
  SHARE_HINT_TEXT,
  sizeProblem,
  STORED_NOTE,
  UNREADABLE_FILE_TEXT,
  UP_TO_NOTE,
  UPLOAD_ALL_TEXT,
  UPLOADED_PRIVATE_DONE_TEXT,
  UPLOADED_PUBLIC_DONE_TEXT,
  type UploadedFileKept,
  VISIBILITIES,
  VISIBILITY_LABELS,
  VISIBILITY_NOTES,
  visibilityOf,
} from "components/apps/AutonomiAddFile/functions";
import SnapshotNote from "components/apps/AutonomiAddFile/SnapshotNote";
import StyledAutonomiAddFile from "components/apps/AutonomiAddFile/StyledAutonomiAddFile";
import { backUpAfterUploads } from "components/apps/FilesToUpdate/backUpAfterUploads";
import { endText } from "components/apps/FilesToUpdate/batch";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { getTypeIcon } from "components/system/Files/FileEntry/functions";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import { getMountUrl, isReadOnlyFolder } from "contexts/fileSystem/core";
import { useProcess, useProcessesActions } from "contexts/process";
import useAutonomiUploadFlow, {
  type AutonomiUploadFlow,
  COPY_REFUSED_TEXT,
} from "hooks/useAutonomiUploadFlow";
import Icon from "styles/common/Icon";
import {
  ANT_EXTENSION,
  antComponentProblem,
  portableAntName,
} from "utils/apps/antManifest";
import { privateLinkOf } from "utils/apps/autonomiLinks";
import {
  type UploadCost,
  type UploadVisibility,
} from "utils/apps/autonomiUpload";
import {
  type BatchFileOutcome,
  type BatchUploadFile,
  type BatchUploadPhase,
  uploadBatch,
} from "utils/apps/batchUpload";
import { isAppDataPath } from "utils/apps/fileHandles";
import { syncRecordOf } from "utils/apps/fileSync";
import { blake3Hex, isOsDocument } from "utils/apps/fileSyncState";
import {
  isPrivateUpload,
  type UploadedFile,
  uploadedFileOf,
} from "utils/apps/uploadedFile";
import { DESKTOP_PATH } from "utils/constants";
import { getExtension, getFormattedSize } from "utils/functions";
import { useSettings } from "utils/settings";


type Source =
  | { file: File; key: string; kind: "computer"; name: string; size: number }
  | {
      key: string;
      kind: "os";
      name: string;
      opened: boolean;
      path: string;
      size: number;
    };

type AntJob = { folder: string; name: string; size: number };

type Saving = { state: "saving" } | AutonomiFileSaved;

type Keeping = { state: "inArchive" } | { state: "keeping" } | UploadedFileKept;

type Result = {
  name: string;
  recorded: boolean;
  size: number;
  uploaded: UploadedFile;
};

export const COMPUTER_TEXT = "This computer";
export const SAVING_TEXT = "Saving the Autonomi file…";
export const SAVE_ANT_TEXT = "Save Autonomi file";
export const SAVE_ANT_TITLE = (visibility: UploadVisibility): string =>
  `Save a small file (.ant) that holds this file's ${keyWordOf(visibility)}`;
export const FILES_LIST_LABEL = "Files to upload";
export const CANCEL_BATCH_TEXT = "Cancel";

const selectAll = ({ target }: React.FocusEvent<HTMLInputElement>): void =>
  target.select();

const computerKey = (file: File): string =>
  `computer:${file.name}:${file.size}:${file.lastModified}`;

const DropIcon: FC = () => (
  <svg
    aria-hidden="true"
    className="drop-icon"
    fill="none"
    height="28"
    viewBox="0 0 24 24"
    width="28"
  >
    <path
      d="M12 16V4m0 0 4 4m-4-4-4 4"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    />
    <path
      d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    />
  </svg>
);

const AntLine: FC<{
  openFolder: (folder: string) => void;
  save: () => void;
  saving?: Saving;
  visibility: UploadVisibility;
}> = ({ openFolder, save, saving, visibility }) => {
  if (saving?.state === "saving") return <p>{SAVING_TEXT}</p>;

  if (saving?.state === "saved") {
    const folder = dirname(saving.path);

    return (
      <p>
        {`Saved ${basename(saving.path)} in ${folder}. `}
        <button
          className="link"
          onClick={() => openFolder(folder)}
          title="Open the folder in File Explorer"
          type="button"
        >
          Open folder
        </button>
      </p>
    );
  }

  return (
    <>
      {saving?.state === "failed" && <p role="alert">{saving.text}</p>}
      <div className="row">
        <StyledButton
          onClick={save}
          title={SAVE_ANT_TITLE(visibility)}
          type="button"
        >
          {SAVE_ANT_TEXT}
        </StyledButton>
      </div>
    </>
  );
};

const UploadStatus: FC<{
  antOnComputer?: boolean;
  copyLink: () => void;
  flow: AutonomiUploadFlow;
  keeping?: Keeping;
  keptAt?: number;
  linkCopy?: "copied" | "refused";
  openFolder: (folder: string) => void;
  openLink: () => void;
  privateLink?: string;
  save: () => void;
  saving?: Saving;
  visibility: UploadVisibility;
}> = ({
  antOnComputer,
  copyLink,
  flow,
  keeping,
  keptAt,
  linkCopy,
  openFolder,
  openLink,
  privateLink,
  save,
  saving,
  visibility,
}) => {
  const { status } = flow;

  switch (status.state) {
    case "awaitingConfirmation":
      return (
        <>
          <p>{`Uploading costs ${status.cost.text}. ${VISIBILITY_NOTES[visibility]}`}</p>
          <div className="row">
            <StyledButton
              className="primary"
              onClick={flow.pay}
              title={`${status.cost.atto} attos`}
              type="button"
            >
              Pay
            </StyledButton>
            <StyledButton onClick={flow.decline} type="button">
              Cancel
            </StyledButton>
          </div>
        </>
      );
    case "idle":
      // eslint-disable-next-line unicorn/no-null
      return null;
    case "retained":
      return (
        <div className="row">
          <p>{status.text}</p>
          <StyledButton onClick={flow.resume} type="button">
            Resume
          </StyledButton>
          <StyledButton onClick={flow.discard} type="button">
            Discard
          </StyledButton>
        </div>
      );
    case "uploaded":
      return (
        <>
          {isPrivateUpload(status) ? (
            <>
              <p>{PRIVATE_UPLOADED_TEXT}</p>
              <p>{PRIVATE_ANT_TEXT}</p>
              {privateLink && (
                <>
                  <div className="row">
                    <p>{PRIVATE_LINK_TEXT}</p>
                    <StyledButton onClick={copyLink} type="button">
                      {linkCopy === "copied" ? "Copied" : "Copy"}
                    </StyledButton>
                    <StyledButton
                      onClick={openLink}
                      title="Open it in the Autonomi Browser"
                      type="button"
                    >
                      Open
                    </StyledButton>
                  </div>
                  <input
                    aria-label="Private link"
                    className="address"
                    onFocus={selectAll}
                    spellCheck={false}
                    type="text"
                    value={privateLink}
                    readOnly
                  />
                  <p className="note">{PRIVATE_LINK_NOTE}</p>
                  {linkCopy === "refused" && (
                    <p role="alert">{COPY_REFUSED_TEXT}</p>
                  )}
                </>
              )}
              {keptAt !== undefined && (
                <SnapshotNote
                  antPaths={
                    keeping?.state !== "kept" &&
                    saving?.state === "saved" &&
                    !antOnComputer
                      ? [saving.path]
                      : []
                  }
                  keptAt={keptAt}
                  onComputer={antOnComputer}
                  recordKept={keeping?.state === "kept"}
                />
              )}
            </>
          ) : (
            <>
              <div className="row">
                <p>Uploaded. Address:</p>
                <StyledButton onClick={flow.copyAddress} type="button">
                  {status.copied ? "Copied" : "Copy"}
                </StyledButton>
                <StyledButton
                  onClick={flow.openInBrowser}
                  title="Open it in the Autonomi Browser"
                  type="button"
                >
                  Open
                </StyledButton>
              </div>
              <input
                aria-label="Autonomi address"
                className="address"
                onFocus={selectAll}
                spellCheck={false}
                type="text"
                value={status.address}
                readOnly
              />
            </>
          )}
          {status.note && <p>{status.note}</p>}
          {keeping?.state === "failed" && <p role="alert">{keeping.text}</p>}
          {keeping?.state === "inArchive" && (
            <p>{IN_ARCHIVE_UPLOADED_TEXT(visibilityOf(status))}</p>
          )}
          <AntLine
            openFolder={openFolder}
            save={save}
            saving={saving}
            visibility={visibilityOf(status)}
          />
        </>
      );
    case "uploading":
      return (
        <>
          <div className="row">
            <p>{status.text}</p>
            {status.cancellable && (
              <StyledButton onClick={flow.cancel} type="button">
                Cancel
              </StyledButton>
            )}
          </div>
          {flow.progress && (
            <progress
              aria-label="Upload progress"
              max={flow.progress.total}
              value={flow.progress.done}
            />
          )}
        </>
      );
    default:
      return <p>{status.text}</p>;
  }
};

const AutonomiAddFile: FC<ComponentProcessProps> = ({ id }) => {
  const { autonomiFolder, autonomiVisibility, url } = useProcess(id);
  const { open } = useProcessesActions();
  const { exists, readFile, stat, updateFolder, writeFile } =
    useFileSystemActions();
  const rootFs = useRootFs();
  const pickFile = useFilePicker();
  const flow = useAutonomiUploadFlow();
  const { busy, held, reset, start, status } = flow;
  const [sources, setSources] = useState<Source[]>([]);
  const single = sources.length === 1 ? sources[0] : undefined;
  const several = sources.length > 1;
  const [problem, setProblem] = useState<string>();
  const [over, setOver] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const { newUploads, publicFileNewVersions } = useSettings();
  const [pickedVisibility, setPickedVisibility] = useState<UploadVisibility>();
  const singleRecord = useMemo(
    () => (single?.kind === "os" ? syncRecordOf(single.path) : undefined),
    [single]
  );
  const privateBefore =
    singleRecord !== undefined && isPrivateUpload(singleRecord);
  const publicBefore = singleRecord !== undefined && !privateBefore;
  const startingVisibility = useMemo((): UploadVisibility => {
    if (autonomiVisibility) return autonomiVisibility;
    if (privateBefore) return "private";
    if (publicBefore) {
      return publicFileNewVersions === "private" ? "private" : "public";
    }

    return newUploads;
  }, [
    autonomiVisibility,
    newUploads,
    privateBefore,
    publicBefore,
    publicFileNewVersions,
  ]);
  const visibility = pickedVisibility ?? startingVisibility;
  const { privateBeforeCount, publicBeforeCount } = useMemo(() => {
    const records = several
      ? sources.flatMap((source) => {
          const record =
            source.kind === "os" ? syncRecordOf(source.path) : undefined;

          return record ? [record] : [];
        })
      : [];
    const privateCount = records.filter(isPrivateUpload).length;

    return {
      privateBeforeCount: privateCount,
      publicBeforeCount: records.length - privateCount,
    };
  }, [several, sources]);
  const [reading, setReading] = useState(false);
  const [antJob, setAntJob] = useState<AntJob>();
  const privateLink = useMemo(
    () =>
      status.state === "uploaded" && antJob && isPrivateUpload(status)
        ? privateLinkOf(antJob.name, antJob.size, uploadedFileOf(status))
        : undefined,
    [antJob, status]
  );
  const [linkCopy, setLinkCopy] = useState<{
    link: string;
    outcome: "copied" | "refused";
  }>();
  const copyLink = useCallback((): void => {
    if (!privateLink) return;

    navigator.clipboard
      .writeText(privateLink)
      .then(() => setLinkCopy({ link: privateLink, outcome: "copied" }))
      .catch(() => setLinkCopy({ link: privateLink, outcome: "refused" }));
  }, [privateLink]);
  const openLink = useCallback((): void => {
    if (privateLink) open("AutonomiBrowser", { url: privateLink });
  }, [open, privateLink]);
  const [saving, setSaving] = useState<Saving>();
  const [keeping, setKeeping] = useState<Keeping>();
  const [keptAt, setKeptAt] = useState<number>();
  const [batchKeptAt, setBatchKeptAt] = useState<number>();
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<ReadonlyMap<string, BatchFileOutcome>>(
    new Map()
  );
  const [phase, setPhase] = useState<BatchUploadPhase>();
  const [question, setQuestion] = useState<{
    cost: UploadCost;
    files: number;
  }>();
  const [ended, setEnded] = useState<string>();
  const [results, setResults] = useState<ReadonlyMap<string, Result>>(
    new Map()
  );
  const [savings, setSavings] = useState<ReadonlyMap<string, Saving>>(
    new Map()
  );
  const [copied, setCopied] = useState<string>();
  const [copyProblem, setCopyProblem] = useState<string>();
  const controllerRef = useRef<AbortController>(undefined);
  const askRef = useRef<(yes: boolean) => void>(undefined);
  const resultsRef = useRef(new Map<string, Result>());
  const computerInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const noteKept = useCallback((): void => {
    if (mountedRef.current) setKeptAt((at) => at ?? Date.now());
  }, []);
  const lockedRef = useRef(false);
  const fieldsId = useId();
  const fileName = portableAntName(name);
  const nameProblem = fileName === name ? undefined : antComponentProblem(name);
  const changeableFolderOf = useCallback(
    (path?: string): string | undefined =>
      path &&
      !isAppDataPath(path) &&
      !isReadOnlyFolder(dirname(path), rootFs?.mntMap ?? {})
        ? dirname(path)
        : undefined,
    [rootFs]
  );
  const openedFor =
    autonomiFolder && !isAppDataPath(autonomiFolder)
      ? autonomiFolder
      : undefined;
  const folder =
    (single?.kind === "os" ? changeableFolderOf(single.path) : undefined) ??
    openedFor ??
    changeableFolderOf(url) ??
    DESKTOP_PATH;
  const sizeText = single ? sizeProblem(single.size) : undefined;
  const uploadedAs =
    single && flow.status.state === "uploaded"
      ? visibilityOf(flow.status)
      : undefined;
  const whyNot =
    sizeText ??
    (single && !fileName ? NO_NAME_TEXT : undefined) ??
    (uploadedAs === "public"
      ? UPLOADED_PUBLIC_DONE_TEXT
      : uploadedAs === "private" && visibility === "private"
        ? UPLOADED_PRIVATE_DONE_TEXT
        : undefined);
  const locked = busy || held || reading || running;
  const recordedCount = useMemo(
    () =>
      sources.filter(
        (source) =>
          source.kind === "os" && changeableFolderOf(source.path) !== undefined
      ).length,
    [changeableFolderOf, sources]
  );
  const totalSize = useMemo(
    () => sources.reduce((sum, source) => sum + source.size, 0),
    [sources]
  );
  const batchKeys = useMemo(() => {
    const antPaths: string[] = [];
    let onComputer = 0;
    let recordKept = false;

    for (const [key, result] of results) {
      if (isPrivateUpload(result.uploaded)) {
        const saved = savings.get(key);

        if (result.recorded) recordKept = true;
        else if (saved?.state === "saved") {
          if (getMountUrl(dirname(saved.path), rootFs?.mntMap ?? {})) {
            onComputer += 1;
          } else {
            antPaths.push(saved.path);
          }
        }
      }
    }

    return {
      antPaths,
      onComputer: !recordKept && antPaths.length === 0 && onComputer > 0,
      recordKept,
    };
  }, [results, rootFs, savings]);
  const publicResults = useMemo(
    () =>
      sources.flatMap((source) => {
        const result = results.get(source.key);

        return result && !isPrivateUpload(result.uploaded)
          ? [{ address: result.uploaded.address, name: result.name }]
          : [];
      }),
    [results, sources]
  );
  const unsavedKeys = useMemo(
    () =>
      sources
        .filter(({ key }) => {
          const result = results.get(key);

          return (
            result !== undefined &&
            !result.recorded &&
            savings.get(key)?.state !== "saved" &&
            savings.get(key)?.state !== "saving"
          );
        })
        .map(({ key }) => key),
    [results, savings, sources]
  );

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  const asking =
    question !== undefined || flow.status.state === "awaitingConfirmation";

  useEffect(() => {
    const page = pageRef.current;
    const priceArea = statusRef.current;

    if (!asking || !page || !priceArea) return;

    const top = scrollToShow(
      page.getBoundingClientRect(),
      priceArea.getBoundingClientRect(),
      page.scrollTop
    );

    if (top !== undefined) {
      page.scrollTo?.({
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")
          .matches
          ? "auto"
          : "smooth",
        top,
      });
    }
  }, [asking]);

  const forgetBatch = useCallback((): void => {
    setRows(new Map());
    setResults(new Map());
    resultsRef.current = new Map();
    setSavings(new Map());
    setEnded(undefined);
    setBatchKeptAt(undefined);
    setPhase(undefined);
    setQuestion(undefined);
    setCopied(undefined);
    setCopyProblem(undefined);
  }, []);

  const addSources = useCallback(
    (
      next: readonly Source[],
      browserType = "",
      left: { duplicates?: number; folders?: number } = {}
    ): void => {
      setSources((before) => {
        const known = new Set(before.map(({ key }) => key));
        const added = next.filter(({ key }) => {
          if (known.has(key)) return false;

          known.add(key);

          return true;
        });
        const duplicates =
          (left.duplicates ?? 0) + (next.length - added.length);
        const all = [...before, ...added];
        const notes = [
          left.folders ? FOLDERS_LEFT_OUT_TEXT(left.folders) : "",
          duplicates ? ALREADY_LISTED_TEXT(duplicates) : "",
        ].filter(Boolean);

        setProblem(notes.length > 0 ? notes.join(" ") : undefined);

        if (all.length === 1) {
          setName(all[0].name);
          setType(contentTypeOf(all[0].name, browserType));
        }

        return added.length > 0 ? all : before;
      });
      setSaving(undefined);
      setKeeping(undefined);
      setKeptAt(undefined);
      reset();
      forgetBatch();
    },
    [forgetBatch, reset]
  );
  const removeSource = useCallback(
    (key: string): void => {
      setSources((before) => before.filter((source) => source.key !== key));
      setProblem(undefined);
      forgetBatch();
    },
    [forgetBatch]
  );
  const removeAll = useCallback((): void => {
    setSources([]);
    setProblem(undefined);
    setSaving(undefined);
    setKeeping(undefined);
    setKeptAt(undefined);
    reset();
    forgetBatch();
  }, [forgetBatch, reset]);
  const osSourceOf = useCallback(
    async (
      path: string,
      opened = false
    ): Promise<{ folder?: true; text: string } | Source> => {
      if (isAppDataPath(path) || isOsDocument(path)) {
        return {
          text: isAppDataPath(path) ? APP_DATA_TEXT : OS_DOCUMENT_TEXT,
        };
      }

      const stats = await stat(path).catch(() => {
        // empty
      });

      if (!stats || stats.isDirectory() || stats.size < 0) {
        return stats?.isDirectory()
          ? { folder: true, text: FOLDER_TEXT }
          : { text: UNREADABLE_FILE_TEXT };
      }

      return {
        key: path,
        kind: "os",
        name: basename(path),
        opened,
        path,
        size: stats.size,
      };
    },
    [stat]
  );
  const addOsFiles = useCallback(
    async (paths: readonly string[], opened = false): Promise<void> => {
      const found = await Promise.all(
        paths.map((path) => osSourceOf(path, opened))
      );

      if (!mountedRef.current || lockedRef.current) return;

      const files = found.filter((file): file is Source => "key" in file);
      const folders = found.filter(
        (file) => !("key" in file) && file.folder
      ).length;
      const refused = found.find((file) => !("key" in file) && !file.folder);

      if (files.length === 0) {
        const only = found.find((file) => !("key" in file));

        setProblem(only && !("key" in only) ? only.text : undefined);

        return;
      }

      if (
        files.length === 1 &&
        files[0].kind === "os" &&
        sources.length === 0 &&
        syncRecordOf(files[0].path)
      ) {
        setPickedVisibility(undefined);
      }

      addSources(files, "", { folders });
      if (refused && !("key" in refused)) setProblem(refused.text);
    },
    [addSources, osSourceOf, sources.length]
  );
  const chooseInOs = useCallback(async (): Promise<void> => {
    const paths =
      (await pickFile({
        directory: single?.kind === "os" ? dirname(single.path) : openedFor,
        mode: "open",
        multiple: true,
        title: "Choose files to add to Autonomi",
      })) ?? [];

    if (paths.length > 0 && mountedRef.current && !lockedRef.current) {
      await addOsFiles(paths);
    }
  }, [addOsFiles, openedFor, pickFile, single]);
  const addComputerFiles = useCallback(
    (files: readonly File[], folders = 0): void => {
      if (files.length === 0) {
        if (folders > 0) setProblem(FOLDER_TEXT);

        return;
      }

      addSources(
        files.map((file) => ({
          file,
          key: computerKey(file),
          kind: "computer",
          name: file.name,
          size: file.size,
        })),
        files.length === 1 ? files[0].type : "",
        { folders }
      );
    },
    [addSources]
  );
  const chooseOnComputer = useCallback(
    ({ target }: React.ChangeEvent<HTMLInputElement>): void => {
      const files = [...(target.files ?? [])];

      if (files.length > 0 && !lockedRef.current) addComputerFiles(files);

      if (computerInputRef.current) computerInputRef.current.value = "";
    },
    [addComputerFiles]
  );
  const dragOver = useCallback((event: React.DragEvent<HTMLElement>): void => {
    const { dataTransfer } = event;

    event.preventDefault();
    event.stopPropagation();
    dataTransfer.dropEffect = lockedRef.current
      ? "none"
      : dropEffectFor(dataTransfer.effectAllowed);
    setOver(!lockedRef.current);
  }, []);
  const dragLeave = useCallback(
    ({ currentTarget, relatedTarget }: React.DragEvent<HTMLElement>): void => {
      if (!(
        relatedTarget instanceof Node && currentTarget.contains(relatedTarget)
      )) {
        setOver(false);
      }
    },
    []
  );
  const drop = useCallback(
    (event: React.DragEvent<HTMLElement>): void => {
      event.preventDefault();
      event.stopPropagation();
      setOver(false);

      if (lockedRef.current) return;

      const { dataTransfer } = event;
      const paths = droppedOsPaths(dataTransfer.getData("application/json"));

      if (paths.length > 0) {
        addOsFiles(paths).catch(() => {
          // empty
        });

        return;
      }

      const items = [...dataTransfer.items].filter(
        ({ kind }) => kind === "file"
      );
      const folders = items.filter(
        (item) => item.webkitGetAsEntry?.()?.isDirectory
      ).length;
      const files =
        items.length > 0
          ? items
              .filter((item) => !item.webkitGetAsEntry?.()?.isDirectory)
              .map((item) => item.getAsFile())
              .filter((file): file is File => file !== null)
          : [...dataTransfer.files];

      addComputerFiles(files, folders);
    },
    [addComputerFiles, addOsFiles]
  );
  const openFolder = useCallback(
    (path: string): void => open("FileExplorer", { url: path }),
    [open]
  );

  const upload = useCallback(async (): Promise<void> => {
    const source = single;

    if (!source || !fileName || sizeProblem(source.size) || locked) return;

    if (
      source.kind === "os" &&
      (isAppDataPath(source.path) || isOsDocument(source.path))
    ) {
      setProblem(isAppDataPath(source.path) ? APP_DATA_TEXT : OS_DOCUMENT_TEXT);

      return;
    }

    const contentType = type.trim() || DEFAULT_CONTENT_TYPE;
    let input: Blob;
    let keep:
      ((uploaded: UploadedFile) => Promise<UploadedFileKept>) | undefined;
    let inArchive = false;

    if (source.kind === "computer") {
      input = source.file;
    } else {
      setReading(true);

      const original = await readOriginal({ readFile, stat }, source.path);

      if (!mountedRef.current) return;

      setReading(false);

      if ("text" in original) {
        setProblem(original.text);

        return;
      }

      if (original.file.size !== source.size) {
        setSources([{ ...source, size: original.file.size }]);
        setProblem(CHANGED_SINCE_CHOSEN_TEXT);

        return;
      }

      input = new Blob([new Uint8Array(original.bytes)], {
        type: contentType,
      });

      inArchive = !changeableFolderOf(source.path);

      if (!inArchive) {
        const hashing = blake3Hex(original.bytes);
        const read = original.file;

        hashing.catch(() => {
          // empty
        });
        keep = (uploaded) =>
          keepUploadedFile(
            { contentType, file: read, fs: { stat }, hashing, name: fileName },
            uploaded
          );
      }
    }

    const job = { folder, name: fileName, size: input.size };
    const keepAnt = visibility === "private" && !keep;

    setAntJob(job);
    setProblem(undefined);
    setSaving(undefined);
    setKeeping(undefined);
    setKeptAt(undefined);
    await start(
      input,
      {
        contentType,
        name: fileName,
        path: source.kind === "os" ? source.path : undefined,
        visibility,
      },
      ADD_FILE_SOURCE,
      {
        onUploaded: (uploaded) => {
          const kept = keep?.(uploaded);

          kept?.then((result) => {
            if (result.state === "kept") backUpAfterUploads();
          });

          if (keepAnt) {
            if (mountedRef.current) setSaving({ state: "saving" });
            saveAutonomiFile(
              {
                ...job,
                fs: { exists, readFile, stat, updateFolder, writeFile },
              },
              uploaded
            ).then((saved) => {
              if (mountedRef.current) setSaving(saved);
              if (saved.state === "saved") noteKept();
            });
          }

          if (inArchive && mountedRef.current) {
            setKeeping({ state: "inArchive" });
          }
          if (!kept || !mountedRef.current) return;

          setKeeping({ state: "keeping" });
          kept.then((result) => {
            if (mountedRef.current) setKeeping(result);
            if (result.state === "kept") noteKept();
          });
        },
      }
    );
  }, [
    changeableFolderOf,
    exists,
    fileName,
    folder,
    locked,
    noteKept,
    readFile,
    single,
    start,
    stat,
    type,
    updateFolder,
    visibility,
    writeFile,
  ]);

  const saveAnt = useCallback(async (): Promise<void> => {
    if (status.state !== "uploaded" || !antJob) return;

    setSaving({ state: "saving" });

    const saved = await saveAutonomiFile(
      {
        ...antJob,
        fs: { exists, readFile, stat, updateFolder, writeFile },
      },
      uploadedFileOf(status)
    );

    if (mountedRef.current) setSaving(saved);
    if (saved.state === "saved") noteKept();
  }, [
    antJob,
    exists,
    noteKept,
    readFile,
    stat,
    status,
    updateFolder,
    writeFile,
  ]);

  const saveBatchAnt = useCallback(
    async (key: string, result: Result, into: string): Promise<void> => {
      if (mountedRef.current) {
        setSavings((before) => new Map(before).set(key, { state: "saving" }));
      }

      const saved = await saveAutonomiFile(
        {
          folder: into,
          fs: { exists, readFile, stat, updateFolder, writeFile },
          name: result.name,
          size: result.size,
        },
        result.uploaded
      );

      if (mountedRef.current) {
        setSavings((before) => new Map(before).set(key, saved));
      }
    },
    [exists, readFile, stat, updateFolder, writeFile]
  );

  const uploadAll = useCallback(async (): Promise<void> => {
    if (!several || locked || controllerRef.current) return;

    const controller = new AbortController();
    const into = folder;
    const chosen = visibility;
    const batchSources = sources;

    controllerRef.current = controller;
    forgetBatch();
    setProblem(undefined);
    setRunning(true);

    const originals = new Map<
      string,
      {
        contentType: string;
        file: OriginalFile;
        hashing: Promise<string>;
        name: string;
      }
    >();
    const names = new Map<string, string>();
    const files: BatchUploadFile[] = [];
    const refused = new Map<string, BatchFileOutcome>();

    const computerFile = (
      source: Source & { kind: "computer" },
      portable: string
    ): BatchUploadFile => ({
      contentType: contentTypeOf(portable, source.file.type),
      input: source.file,
      key: source.key,
      name: portable,
      visibility: chosen,
    });
    const osFile = async (
      source: Source & { kind: "os" },
      portable: string
    ): Promise<BatchFileOutcome | BatchUploadFile> => {
      const original = await readOriginal({ readFile, stat }, source.path);

      if ("text" in original) return { status: "failed", text: original.text };

      const contentType = contentTypeOf(portable);
      const record = syncRecordOf(source.path);
      const goesUp: UploadVisibility =
        record && isPrivateUpload(record) ? "private" : chosen;

      if (changeableFolderOf(source.path) !== undefined) {
        const hashing = blake3Hex(original.bytes);

        hashing.catch(() => {
          // empty
        });
        originals.set(source.key, {
          contentType,
          file: original.file,
          hashing,
          name: portable,
        });
      }

      return {
        contentType,
        input: new Blob([new Uint8Array(original.bytes)], {
          type: contentType,
        }),
        key: source.key,
        name: portable,
        path: source.path,
        visibility: goesUp,
      };
    };

    for (const source of batchSources) {
      const portable = portableAntName(source.name);
      const why =
        sizeProblem(source.size) ?? (portable ? undefined : NO_NAME_TEXT);

      if (why || !portable) {
        refused.set(source.key, {
          status: "failed",
          text: why ?? NO_NAME_TEXT,
        });
      } else {
        names.set(source.key, portable);

        const file =
          source.kind === "computer"
            ? computerFile(source, portable)
            : // eslint-disable-next-line no-await-in-loop
              await osFile(source, portable);

        if ("status" in file) refused.set(source.key, file);
        else files.push(file);
      }
    }

    if (!mountedRef.current) {
      controllerRef.current = undefined;

      return;
    }

    if (refused.size > 0) setRows(new Map(refused));

    if (files.length === 0) {
      controllerRef.current = undefined;
      setEnded(
        endText({
          failed: refused.size,
          notUploaded: 0,
          retained: 0,
          uploaded: 0,
        })
      );
      setRunning(false);

      return;
    }

    const keepings: Promise<void>[] = [];
    let kept = 0;
    const end = await uploadBatch(
      files,
      ADD_FILE_SOURCE,
      {
        confirm: (cost, count, answered) =>
          new Promise<boolean>((resolve) => {
            if (controller.signal.aborted || !mountedRef.current) {
              resolve(false);

              return;
            }

            askRef.current = (yes) => {
              askRef.current = undefined;
              resolve(yes);
            };
            answered?.addEventListener("abort", () => askRef.current?.(false), {
              once: true,
            });
            setQuestion({ cost, files: count });
          }).finally(() => {
            if (mountedRef.current) setQuestion(undefined);
          }),
        onFile: (key, outcome) => {
          if (mountedRef.current) {
            setRows((before) => new Map(before).set(key, outcome));
          }
          if (outcome.status !== "uploaded") return;

          const original = originals.get(key);
          const result: Result = {
            name: names.get(key) ?? key,
            recorded: original !== undefined,
            size: outcome.size,
            uploaded: outcome.uploaded,
          };

          resultsRef.current.set(key, result);
          if (mountedRef.current) setResults(new Map(resultsRef.current));

          if (original) {
            keepings.push(
              keepUploadedFile(
                {
                  contentType: original.contentType,
                  file: original.file,
                  fs: { stat },
                  hashing: original.hashing,
                  name: original.name,
                },
                outcome.uploaded
              ).then((keptResult) => {
                if (keptResult.state === "kept") {
                  kept += 1;
                } else if (mountedRef.current) {
                  setRows((before) =>
                    new Map(before).set(key, {
                      status: "notUploaded",
                      text: `Uploaded. ${keptResult.text}`,
                    })
                  );
                }
              })
            );
          } else if (isPrivateUpload(outcome.uploaded)) {
            saveBatchAnt(key, result, into).catch(() => {
              // empty
            });
          }
        },
        onPhase: (next) => {
          if (mountedRef.current) setPhase(next);
        },
      },
      controller.signal
    );

    await Promise.all(keepings);
    if (kept > 0) backUpAfterUploads();
    controllerRef.current = undefined;

    if (!mountedRef.current) return;

    setEnded(endText({ ...end, failed: end.failed + refused.size }));
    setBatchKeptAt(Date.now());
    setPhase(undefined);
    setQuestion(undefined);
    setRunning(false);
  }, [
    changeableFolderOf,
    folder,
    forgetBatch,
    locked,
    readFile,
    saveBatchAnt,
    several,
    sources,
    stat,
    visibility,
  ]);
  const answer = useCallback((yes: boolean): void => {
    askRef.current?.(yes);
  }, []);
  const cancelBatch = useCallback((): void => {
    controllerRef.current?.abort();
  }, []);
  const copy = useCallback(async (key: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      if (mountedRef.current) {
        setCopied(key);
        setCopyProblem(undefined);
      }
    } catch {
      if (mountedRef.current) setCopyProblem(COPY_REFUSED_TEXT);
    }
  }, []);
  const saveAllAnts = useCallback((): void => {
    const into = folder;

    unsavedKeys.forEach((key) => {
      const result = results.get(key);

      if (result) {
        saveBatchAnt(key, result, into).catch(() => {
          // empty
        });
      }
    });
  }, [folder, results, saveBatchAnt, unsavedKeys]);

  useEffect(() => {
    if (url) {
      addOsFiles([url], true).catch(() => {
        // empty
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const rowOf = (source: Source): React.JSX.Element => {
    const row = rows.get(source.key);
    const result = results.get(source.key);
    const saved = savings.get(source.key);
    const portable = portableAntName(source.name);
    const renamed =
      portable !== undefined && portable !== source.name ? portable : undefined;
    const address =
      result && !isPrivateUpload(result.uploaded)
        ? result.uploaded.address
        : undefined;
    const canSave =
      result !== undefined && !result.recorded && saved?.state !== "saved";

    return (
      <li key={source.key}>
        <Icon
          imgSize={32}
          src={getTypeIcon(getExtension(source.name))}
          singleSrc
        />
        <div className="what">
          <span className="name">{source.name}</span>
          <span className="size">
            {`${getFormattedSize(source.size)} · ${source.kind === "computer" ? COMPUTER_TEXT : source.path}`}
          </span>
          {renamed && <span className="hint">{`Saved as ${renamed}`}</span>}
          {portable === undefined && (
            <span className="state failed">{NO_NAME_TEXT}</span>
          )}
          {row && (
            <span
              className={`state${row.status === "failed" ? " failed" : ""}`}
              role={row.status === "failed" ? "alert" : undefined}
            >
              {batchRowText(row)}
            </span>
          )}
          {result && isPrivateUpload(result.uploaded) && (
            <span className="state">{PRIVATE_UPLOADED_TEXT}</span>
          )}
          {address && (
            <input
              aria-label={`Autonomi address of ${source.name}`}
              className="address"
              onFocus={selectAll}
              spellCheck={false}
              type="text"
              value={address}
              readOnly
            />
          )}
          {saved?.state === "saving" && (
            <span className="state">{SAVING_TEXT}</span>
          )}
          {saved?.state === "saved" && (
            <span className="state">{`Saved ${basename(saved.path)} in ${dirname(saved.path)}.`}</span>
          )}
          {saved?.state === "failed" && (
            <span className="state failed" role="alert">
              {saved.text}
            </span>
          )}
        </div>
        <div className="actions">
          {!running && !row && (
            <button
              aria-label={`${REMOVE_TEXT} ${source.name}`}
              className="remove"
              onClick={() => removeSource(source.key)}
              type="button"
            >
              {REMOVE_TEXT}
            </button>
          )}
          {address && (
            <StyledButton
              onClick={() => copy(source.key, address)}
              title={`Copy the address of ${source.name}`}
              type="button"
            >
              {copied === source.key ? "Copied" : "Copy"}
            </StyledButton>
          )}
          {result && isPrivateUpload(result.uploaded) && (
            <StyledButton
              onClick={() =>
                copy(
                  source.key,
                  privateLinkOf(result.name, result.size, result.uploaded)
                )
              }
              title={`Copy the private link of ${source.name}: whoever has it can read the file`}
              type="button"
            >
              {copied === source.key ? "Copied" : COPY_LINK_TEXT}
            </StyledButton>
          )}
          {canSave && result && (
            <StyledButton
              disabled={saved?.state === "saving"}
              onClick={() => saveBatchAnt(source.key, result, folder)}
              title={SAVE_ANT_TITLE(visibilityOf(result.uploaded))}
              type="button"
            >
              {SAVE_ANT_TEXT}
            </StyledButton>
          )}
        </div>
      </li>
    );
  };

  return (
    <StyledAutonomiAddFile ref={pageRef}>
      <section aria-labelledby={`${fieldsId}-source`}>
        <h2 id={`${fieldsId}-source`}>{several ? "Files" : "File"}</h2>
        <div
          className="drop-zone"
          data-empty={sources.length === 0 || undefined}
          data-locked={locked || undefined}
          data-over={over || undefined}
          onDragEnter={dragOver}
          onDragLeave={dragLeave}
          onDragOver={dragOver}
          onDrop={drop}
        >
          <DropIcon />
          <p className="drop-text">{DROP_TEXT}</p>
          <p className="note">{DROP_NOTE}</p>
          <div className="choose">
            <StyledButton
              disabled={locked}
              onClick={() => computerInputRef.current?.click()}
              type="button"
            >
              Choose files on this computer
            </StyledButton>
            <StyledButton disabled={locked} onClick={chooseInOs} type="button">
              Choose files in this OS
            </StyledButton>
          </div>
        </div>
        <input
          ref={computerInputRef}
          aria-label="Files on this computer"
          onChange={chooseOnComputer}
          type="file"
          hidden
          multiple
        />
        {single && (
          <div className="chosen">
            <Icon
              imgSize={32}
              src={getTypeIcon(getExtension(single.name))}
              singleSrc
            />
            <div>
              <p className="name">{single.name}</p>
              <p className="size">{getFormattedSize(single.size)}</p>
              <p className="from">
                {single.kind === "computer" ? COMPUTER_TEXT : single.path}
              </p>
            </div>
            {!locked && (
              <button
                aria-label={`${REMOVE_TEXT} ${single.name}`}
                className="remove"
                onClick={() => removeSource(single.key)}
                type="button"
              >
                {REMOVE_TEXT}
              </button>
            )}
          </div>
        )}
        {several && (
          <>
            <div className="files-head">
              <p className="count">
                {FILES_TEXT(sources.length, getFormattedSize(totalSize))}
              </p>
              {!running && (
                <button className="remove" onClick={removeAll} type="button">
                  {REMOVE_ALL_TEXT}
                </button>
              )}
            </div>
            <ul aria-label={FILES_LIST_LABEL} className="files">
              {sources.map(rowOf)}
            </ul>
          </>
        )}
        {problem && (
          <p className="note" role="alert">
            {problem}
          </p>
        )}
      </section>
      {single && (
        <section aria-labelledby={`${fieldsId}-details`}>
          <h2 id={`${fieldsId}-details`}>Details</h2>
          <p className="note stored">{STORED_NOTE(visibility)}</p>
          <dl>
            <dt>
              <label htmlFor={`${fieldsId}-name`}>Name</label>
            </dt>
            <dd>
              <input
                disabled={locked}
                id={`${fieldsId}-name`}
                onChange={({ target }) => setName(target.value)}
                spellCheck={false}
                type="text"
                value={name}
              />
              {nameProblem && (
                <p className="hint">
                  {fileName
                    ? `Saved as ${fileName}: ${nameProblem}.`
                    : `${nameProblem}.`}
                </p>
              )}
            </dd>
            <dt>
              <label htmlFor={`${fieldsId}-type`}>Type</label>
            </dt>
            <dd>
              <input
                disabled={locked}
                id={`${fieldsId}-type`}
                list={`${fieldsId}-types`}
                onChange={({ target }) => setType(target.value)}
                placeholder={DEFAULT_CONTENT_TYPE}
                spellCheck={false}
                type="text"
                value={type}
              />
              <datalist id={`${fieldsId}-types`}>
                {COMMON_CONTENT_TYPES.map((contentType) => (
                  <option key={contentType} value={contentType} />
                ))}
              </datalist>
            </dd>
            <dt>Size</dt>
            <dd className="size">
              {`${getFormattedSize(single.size)} (${single.size.toLocaleString("en-US")} bytes)`}
            </dd>
            <dt>Visibility</dt>
            <dd className="visibility">
              <div className="choices">
                {VISIBILITIES.map((choice) => (
                  <span key={choice}>
                    <input
                      checked={visibility === choice}
                      disabled={locked}
                      id={`${fieldsId}-${choice}`}
                      name={`${fieldsId}-visibility`}
                      onChange={() => setPickedVisibility(choice)}
                      type="radio"
                      value={choice}
                    />
                    <label htmlFor={`${fieldsId}-${choice}`}>
                      {VISIBILITY_LABELS[choice]}
                    </label>
                  </span>
                ))}
              </div>
              <p className="note">{VISIBILITY_NOTES[visibility]}</p>
              {visibility === "private" && !privateBefore && (
                <p className="note">
                  {publicBefore ? PUBLIC_BEFORE_TEXT : SHARE_HINT_TEXT}
                </p>
              )}
              {privateBefore && <p className="note">{PRIVATE_BEFORE_TEXT}</p>}
            </dd>
            <dt>After the upload</dt>
            <dd className="after">
              {single.kind === "os"
                ? changeableFolderOf(single.path)
                  ? KEPT_IN_OS_TEXT(visibility)
                  : IN_ARCHIVE_TEXT(visibility)
                : fileName
                  ? ANT_LATER_TEXT(
                      `${fileName}${ANT_EXTENSION}`,
                      folder,
                      visibility
                    )
                  : "-"}
            </dd>
          </dl>
        </section>
      )}
      {several && (
        <section aria-labelledby={`${fieldsId}-details`}>
          <h2 id={`${fieldsId}-details`}>Details</h2>
          <p className="note stored">{STORED_NOTE(visibility)}</p>
          <dl>
            <dt>Visibility</dt>
            <dd className="visibility">
              <div className="choices">
                {VISIBILITIES.map((choice) => (
                  <span key={choice}>
                    <input
                      checked={visibility === choice}
                      disabled={locked}
                      id={`${fieldsId}-${choice}`}
                      name={`${fieldsId}-visibility`}
                      onChange={() => setPickedVisibility(choice)}
                      type="radio"
                      value={choice}
                    />
                    <label htmlFor={`${fieldsId}-${choice}`}>
                      {VISIBILITY_LABELS[choice]}
                    </label>
                  </span>
                ))}
              </div>
              <p className="note">{VISIBILITY_NOTES[visibility]}</p>
              {visibility === "private" && (
                <p className="note">
                  {publicBeforeCount > 0
                    ? publicBeforeFilesText(publicBeforeCount)
                    : SHARE_HINT_FILES_TEXT}
                </p>
              )}
              {privateBeforeCount > 0 && (
                <p className="note">
                  {privateBeforeCount === 1
                    ? "One of them was uploaded as a private file before: it goes up private whatever the choice."
                    : `${privateBeforeCount} of them were uploaded as private files before: they go up private whatever the choice.`}
                </p>
              )}
            </dd>
            <dt>After the upload</dt>
            <dd className="after">
              {BULK_AFTER_TEXT(
                recordedCount,
                sources.length - recordedCount,
                folder,
                visibility
              )}
            </dd>
          </dl>
        </section>
      )}
      <div className="upload">
        {several ? (
          <StyledButton
            className="primary"
            disabled={locked || results.size === sources.length}
            onClick={uploadAll}
            type="button"
          >
            {UPLOAD_ALL_TEXT(sources.length)}
          </StyledButton>
        ) : (
          <StyledButton
            className="primary"
            disabled={!single || Boolean(whyNot) || locked}
            onClick={upload}
            type="button"
          >
            Upload to Autonomi
          </StyledButton>
        )}
        {!several && whyNot && <p className="note">{whyNot}</p>}
        <div ref={statusRef} className="status" role="status">
          {several ? (
            <>
              {question && (
                <div aria-label="Confirm" role="group">
                  <p>
                    {BATCH_QUESTION_TEXT(question.cost.text, question.files)}
                  </p>
                  <p className="note">
                    {`${BATCH_QUESTION_NOTE(visibility)}${question.cost.text.startsWith("up to") ? ` ${UP_TO_NOTE}` : ""}`}
                  </p>
                  <div className="row">
                    <StyledButton
                      className="primary"
                      onClick={() => answer(true)}
                      type="button"
                    >
                      Pay
                    </StyledButton>
                    <StyledButton onClick={() => answer(false)} type="button">
                      Cancel
                    </StyledButton>
                  </div>
                </div>
              )}
              {!question && phase && (
                <div className="row">
                  <p>{batchPhaseText(phase)}</p>
                  {phase.state !== "paying" && phase.state !== "storing" && (
                    <StyledButton onClick={cancelBatch} type="button">
                      {CANCEL_BATCH_TEXT}
                    </StyledButton>
                  )}
                </div>
              )}
              {ended && <p>{ended}</p>}
              {ended && results.size > 0 && (
                <div className="row">
                  {publicResults.length > 0 ? (
                    <StyledButton
                      onClick={() => copy("all", addressesText(publicResults))}
                      type="button"
                    >
                      {copied === "all" ? COPIED_ALL_TEXT : COPY_ALL_TEXT}
                    </StyledButton>
                  ) : (
                    <p>{NO_ADDRESSES_TEXT}</p>
                  )}
                  {unsavedKeys.length > 0 && (
                    <StyledButton
                      onClick={saveAllAnts}
                      title={SAVE_ALL_ANT_TITLE}
                      type="button"
                    >
                      {SAVE_ALL_ANT_TEXT}
                    </StyledButton>
                  )}
                </div>
              )}
              {ended &&
                batchKeptAt !== undefined &&
                (batchKeys.recordKept ||
                  batchKeys.antPaths.length > 0 ||
                  batchKeys.onComputer) && (
                  <SnapshotNote
                    antPaths={batchKeys.antPaths}
                    keptAt={batchKeptAt}
                    onComputer={batchKeys.onComputer}
                    recordKept={batchKeys.recordKept}
                    several
                  />
                )}
              {copyProblem && <p role="alert">{copyProblem}</p>}
            </>
          ) : (
            <UploadStatus
              antOnComputer={
                saving?.state === "saved" &&
                Boolean(getMountUrl(dirname(saving.path), rootFs?.mntMap ?? {}))
              }
              copyLink={copyLink}
              flow={flow}
              keeping={keeping}
              keptAt={keptAt}
              linkCopy={
                linkCopy?.link === privateLink ? linkCopy?.outcome : undefined
              }
              openFolder={openFolder}
              openLink={openLink}
              privateLink={privateLink}
              save={saveAnt}
              saving={saving}
              visibility={visibility}
            />
          )}
        </div>
      </div>
    </StyledAutonomiAddFile>
  );
};

export default memo(AutonomiAddFile);
