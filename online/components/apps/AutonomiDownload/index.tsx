import { dirname } from "path";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { droppedOsPaths } from "components/apps/AutonomiAddFile/functions";
import {
  ADDRESS_LABEL,
  ADDRESS_NOTE,
  ANT_PICKER_TITLE,
  APP_DATA_FOLDER_TEXT,
  CHANGE_FOLDER_LABEL,
  CHOOSE_IN_OS_LABEL,
  CHOOSE_ON_COMPUTER_LABEL,
  COMPUTER_TEXT,
  COPY_SHARE_LINK_LABEL,
  type Destination,
  DESTINATION_LABELS,
  DESTINATION_NOTES,
  DESTINATIONS,
  DOWNLOAD_LABEL,
  DOWNLOAD_TITLE,
  DROP_NOTE,
  DROP_TEXT,
  FOLDER_PICKER_TITLE,
  FOLDER_TEXT,
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  LINK_TEXT,
  NAME_PLACEHOLDER,
  NOT_ADDRESS_TEXT,
  NOT_ANT_TEXT,
  NOT_LINK_TEXT,
  ONE_FILE_TEXT,
  OPEN_FOLDER_LABEL,
  PRIVATE_FILE_TEXT,
  PUBLIC_FILE_TEXT,
  SHARE_LINK_NOTE,
  SIZE_UNKNOWN_TEXT,
  TYPED_TEXT,
  UNREADABLE_FILE_TEXT,
} from "components/apps/AutonomiDownload/constants";
import {
  addressFieldOf,
  type ComputerHow,
  downloadAndSave,
  type DownloadStep,
  fileOfManifestLink,
  nameProblemOf,
  PRIVATE_NAME,
  readComputerAntFile,
  savedInOsText,
  savedOnComputerText,
} from "components/apps/AutonomiDownload/functions";
import StyledAutonomiDownload from "components/apps/AutonomiDownload/StyledAutonomiDownload";
import { ADDRESS_INPUT_PROPS } from "components/apps/FileExplorer/AddressBar";
import { sayConnectionsOff } from "components/apps/Settings/connectionsNotice";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { readAutonomiFile } from "components/system/Files/FileEntry/autonomiFileActions";
import { getTypeIcon } from "components/system/Files/FileEntry/functions";
import { copyLink, shareLinkOf } from "components/system/Library/linked";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import { useForegroundId } from "contexts/session";
import Icon from "styles/common/Icon";
import { ANT_EXTENSION, isAntFile } from "utils/apps/antManifest";
import {
  autonomiAddressOf,
  isManifestLink,
  shortAddress,
} from "utils/apps/autonomiLinks";
import { isAppDataPath } from "utils/apps/fileHandles";
import { type LaunchLink } from "utils/apps/protocol";
import { isPrivateUpload, type UploadedFile } from "utils/apps/uploadedFile";
import { autonomiAllowed } from "utils/connections";
import {
  AUTONOMI_ICON,
  DOWNLOADS_FOLDER,
  MILLISECONDS_IN_SECOND,
  PREVENT_SCROLL,
} from "utils/constants";
import { getExtension, getFormattedSize } from "utils/functions";
import { isComposingKey } from "utils/keyboard";


type From =
  | { antName: string; kind: "computer" }
  | { kind: "link" }
  | { kind: "os"; path: string }
  | { kind: "typed" };

type Source = { file: UploadedFile; from: From; name?: string };

type Status =
  | {
      folder: string;
      how?: ComputerHow;
      name: string;
      size: number;
      state: "saved";
      where: Destination;
    }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | (DownloadStep & { state: "downloading" });

const SAID_FOR_MS = 2 * MILLISECONDS_IN_SECOND;

const selectAll = ({ target }: React.FocusEvent<HTMLInputElement>): void =>
  target.select();

const said = (): void => {
  // empty
};

const linkedSourceOf = (
  autonomiAddress: string | undefined,
  link: LaunchLink | undefined
): Source | undefined => {
  const address = autonomiAddressOf(autonomiAddress);

  return address
    ? {
        file: { address },
        from: { kind: "link" },
        ...(link?.address === address && link.rename && { name: link.rename }),
      }
    : undefined;
};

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
      d="M12 4v12m0 0 4-4m-4 4-4-4"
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

const DownloadStatus: FC<{
  cancel: () => void;
  openFolder: (folder: string) => void;
  status: Status;
}> = ({ cancel, openFolder, status }) => {
  switch (status.state) {
    case "downloading":
      return (
        <>
          <div className="row">
            <p>{status.text}</p>
            {status.cancellable && (
              <StyledButton onClick={cancel} type="button">
                Cancel
              </StyledButton>
            )}
          </div>
          {status.progress && (
            <progress
              aria-label="Download progress"
              max={status.progress.total}
              value={status.progress.loaded}
            />
          )}
        </>
      );
    case "failed":
      return <p role="alert">{status.text}</p>;
    case "saved":
      return status.where === "os" ? (
        <p>
          {`${savedInOsText(status.name, status.folder, status.size)} `}
          <button
            className="link"
            onClick={() => openFolder(status.folder)}
            title="Open the folder in File Explorer"
            type="button"
          >
            {OPEN_FOLDER_LABEL}
          </button>
        </p>
      ) : (
        <p>{savedOnComputerText(status.name, status.size, status.how)}</p>
      );
    default:
      // eslint-disable-next-line unicorn/no-null
      return null;
  }
};

const AutonomiDownload: FC<ComponentProcessProps> = ({ id }) => {
  const { autonomiAddress, autonomiFolder, link, url } = useProcess(id);
  const { open } = useProcessesActions();
  const { exists, mkdirRecursive, readFile, stat, updateFolder, writeFile } =
    useFileSystemActions();
  const pickFile = useFilePicker();
  const foregroundId = useForegroundId();
  const openedFor =
    autonomiFolder && !isAppDataPath(autonomiFolder)
      ? autonomiFolder
      : undefined;
  const opened = linkedSourceOf(autonomiAddress, link);
  const [source, setSource] = useState<Source | undefined>(opened);
  const [text, setText] = useState(opened?.file.address ?? "");
  const [problem, setProblem] = useState<string>();
  const [over, setOver] = useState(false);
  const [name, setName] = useState(opened?.name ?? "");
  const [destination, setDestination] = useState<Destination>("os");
  const [folder, setFolder] = useState(openedFor ?? DOWNLOADS_FOLDER);
  const [folderProblem, setFolderProblem] = useState<string>();
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [copied, setCopied] = useState<boolean>();
  const addressRef = useRef<HTMLInputElement>(null);
  const computerInputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController>(undefined);
  const mountedRef = useRef(false);
  const namedRef = useRef(opened?.file.address);
  const fieldsId = useId();
  const busy = status.state === "downloading";
  const fileName = name.trim();
  const nameProblem = nameProblemOf(fileName, destination);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  useLayoutEffect(() => {
    if (foregroundId === id) addressRef.current?.focus(PREVENT_SCROLL);
  }, [foregroundId, id]);

  useEffect(() => {
    const timer =
      copied === undefined
        ? undefined
        : window.setTimeout(() => setCopied(undefined), SAID_FOR_MS);

    return () => window.clearTimeout(timer);
  }, [copied]);

  const choose = useCallback((next: Source): void => {
    setSource(next);
    setName(next.name ?? "");
    setProblem(undefined);
    setStatus({ state: "idle" });
    setCopied(undefined);
    if (next.from.kind === "computer" || next.from.kind === "os") {
      namedRef.current = undefined;
      setText("");
    }
  }, []);

  const takeText = useCallback(
    (value: string): void => {
      setText(value);
      setProblem(undefined);

      if (controllerRef.current) return;

      const named = addressFieldOf(value);
      const linked = named || !isManifestLink(value) ? undefined : value.trim();
      const read = linked ? fileOfManifestLink(linked) : undefined;

      if (read && "text" in read) setProblem(read.text);

      if (named) {
        if (named.address === namedRef.current) return;

        namedRef.current = named.address;
        choose({
          file: { address: named.address },
          from: { kind: "typed" },
          ...(named.name && { name: named.name }),
        });
      } else if (linked && read && !("text" in read)) {
        if (linked === namedRef.current) return;

        namedRef.current = linked;
        choose({ file: read.file, from: { kind: "typed" }, name: read.name });
      } else if (namedRef.current) {
        namedRef.current = undefined;
        setSource((current) =>
          current?.from.kind === "typed" || current?.from.kind === "link"
            ? undefined
            : current
        );
      }
    },
    [choose]
  );

  const chooseOsAnt = useCallback(
    async (path: string): Promise<boolean> => {
      if (controllerRef.current) return false;

      const stats = await stat(path).catch(() => {
        // empty
      });

      if (!mountedRef.current || controllerRef.current) return false;

      if (!stats || stats.size < 0) {
        setProblem(UNREADABLE_FILE_TEXT);

        return false;
      }
      if (stats.isDirectory()) {
        setProblem(FOLDER_TEXT);

        return false;
      }
      if (!isAntFile(path)) {
        setProblem(NOT_ANT_TEXT);

        return false;
      }

      const read = await readAutonomiFile({ readFile, stat }, path);

      if (!mountedRef.current || controllerRef.current) return false;
      if ("text" in read) {
        setProblem(read.text);

        return false;
      }

      choose({ file: read.file, from: { kind: "os", path }, name: read.name });

      return true;
    },
    [choose, readFile, stat]
  );
  const chooseComputerAnt = useCallback(
    async (file: File): Promise<boolean> => {
      if (controllerRef.current) return false;

      const read = await readComputerAntFile(file);

      if (!mountedRef.current || controllerRef.current) return false;
      if ("text" in read) {
        setProblem(read.text);

        return false;
      }

      choose({
        file: read.file,
        from: { antName: file.name, kind: "computer" },
        name: read.name,
      });

      return true;
    },
    [choose]
  );
  const chooseInOs = useCallback(async (): Promise<void> => {
    const [path] =
      (await pickFile({
        directory:
          source?.from.kind === "os" ? dirname(source.from.path) : openedFor,
        mode: "open",
        title: ANT_PICKER_TITLE,
        types: [ANT_EXTENSION],
      })) ?? [];

    if (path) await chooseOsAnt(path);
  }, [chooseOsAnt, openedFor, pickFile, source]);
  const chooseOnComputer = useCallback(
    ({ target }: React.ChangeEvent<HTMLInputElement>): void => {
      const [file] = target.files ?? [];

      if (file) chooseComputerAnt(file).catch(said);

      if (computerInputRef.current) computerInputRef.current.value = "";
    },
    [chooseComputerAnt]
  );
  const dragOver = useCallback((event: React.DragEvent<HTMLElement>): void => {
    const { dataTransfer } = event;

    event.preventDefault();
    event.stopPropagation();
    dataTransfer.dropEffect = controllerRef.current ? "none" : "copy";
    setOver(!controllerRef.current);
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

      if (controllerRef.current) return;

      const { dataTransfer } = event;
      const paths = droppedOsPaths(dataTransfer.getData("application/json"));
      const several = (count: number): void => {
        if (count > 1 && mountedRef.current) setProblem(ONE_FILE_TEXT);
      };

      if (paths.length > 0) {
        chooseOsAnt(paths[0])
          .then((chosen) => chosen && several(paths.length))
          .catch(said);

        return;
      }

      const items = [...dataTransfer.items].filter(
        ({ kind }) => kind === "file"
      );
      const [first] = items;

      if (first?.webkitGetAsEntry?.()?.isDirectory) {
        setProblem(FOLDER_TEXT);

        return;
      }

      const file = first?.getAsFile() ?? dataTransfer.files[0];

      if (file) {
        const count = Math.max(items.length, dataTransfer.files.length);

        chooseComputerAnt(file)
          .then((chosen) => chosen && several(count))
          .catch(said);

        return;
      }

      const dragged = dataTransfer.getData("text/plain");

      if (addressFieldOf(dragged) || isManifestLink(dragged)) {
        takeText(dragged.trim());
      }
    },
    [chooseComputerAnt, chooseOsAnt, takeText]
  );
  const changeFolder = useCallback(async (): Promise<void> => {
    const [picked] =
      (await pickFile({
        directory: folder,
        mode: "folder",
        title: FOLDER_PICKER_TITLE,
      })) ?? [];

    if (!picked || !mountedRef.current) return;

    if (isAppDataPath(picked)) {
      setFolderProblem(APP_DATA_FOLDER_TEXT);

      return;
    }

    setFolder(picked);
    setFolderProblem(undefined);
  }, [folder, pickFile]);
  const openFolder = useCallback(
    (path: string): void => open("FileExplorer", { url: path }),
    [open]
  );
  const cancel = useCallback((): void => {
    controllerRef.current?.abort();
  }, []);
  const copyShareLink = useCallback((): void => {
    if (!source || isPrivateUpload(source.file)) return;

    copyLink(
      shareLinkOf(id, {
        address: source.file.address,
        ...(fileName && { rename: fileName }),
      })
    )
      .then((ok) => {
        if (mountedRef.current) setCopied(ok);
      })
      .catch(said);
  }, [fileName, id, source]);

  const download = useCallback(async (): Promise<void> => {
    if (controllerRef.current) return;
    if (!source) {
      if (text.trim()) {
        setProblem(NOT_ADDRESS_TEXT);
        addressRef.current?.focus(PREVENT_SCROLL);
      }

      return;
    }
    if (nameProblem) return;
    if (!autonomiAllowed()) {
      sayConnectionsOff(DOWNLOAD_TITLE, "autonomi");

      return;
    }

    const controller = new AbortController();

    controllerRef.current = controller;
    setProblem(undefined);

    const result = await downloadAndSave(
      source.file,
      { destination, folder, name: fileName },
      { exists, mkdirRecursive, readFile, stat, updateFolder, writeFile },
      {
        onStep: (step) => {
          if (mountedRef.current && controllerRef.current === controller) {
            setStatus({ ...step, state: "downloading" });
          }
        },
        signal: controller.signal,
      }
    );

    if (controllerRef.current === controller) {
      controllerRef.current = undefined;
    }
    if (!mountedRef.current) return;

    setStatus(
      result.saved
        ? {
            folder: result.folder,
            ...(result.how && { how: result.how }),
            name: result.name,
            size: result.size,
            state: "saved",
            where: result.where,
          }
        : { state: "failed", text: result.text }
    );
  }, [
    destination,
    exists,
    fileName,
    folder,
    mkdirRecursive,
    nameProblem,
    readFile,
    source,
    stat,
    text,
    updateFolder,
    writeFile,
  ]);

  useEffect(() => {
    const timer = url
      ? window.setTimeout(() => {
          chooseOsAnt(url).catch(said);
        }, 0)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [chooseOsAnt, url]);

  const sizeText =
    status.state === "saved"
      ? getFormattedSize(status.size)
      : status.state === "downloading" && status.progress
        ? getFormattedSize(status.progress.total)
        : SIZE_UNKNOWN_TEXT;
  const publicAddress =
    source && !isPrivateUpload(source.file) ? source.file.address : undefined;

  return (
    <StyledAutonomiDownload>
      <section aria-labelledby={`${fieldsId}-file`}>
        <h2 id={`${fieldsId}-file`}>File</h2>
        <div className="address-field">
          <label htmlFor={`${fieldsId}-address`}>{ADDRESS_LABEL}</label>
          <input
            ref={addressRef}
            aria-describedby={`${fieldsId}-address-note`}
            aria-invalid={
              problem === NOT_ADDRESS_TEXT || problem === NOT_LINK_TEXT
                ? true
                : undefined
            }
            disabled={busy}
            id={`${fieldsId}-address`}
            onChange={({ target }) => takeText(target.value)}
            onKeyDownCapture={(event) => {
              if (event.key === "Enter" && !isComposingKey(event.nativeEvent)) {
                download().catch(said);
              }
            }}
            placeholder="Autonomi Address"
            type="text"
            value={text}
            {...ADDRESS_INPUT_PROPS}
          />
          <p className="hint" id={`${fieldsId}-address-note`}>
            {ADDRESS_NOTE}
          </p>
        </div>
        <div
          className="drop-zone"
          data-empty={!source || undefined}
          data-locked={busy || undefined}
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
              disabled={busy}
              onClick={() => computerInputRef.current?.click()}
              type="button"
            >
              {CHOOSE_ON_COMPUTER_LABEL}
            </StyledButton>
            <StyledButton
              disabled={busy}
              onClick={() => {
                chooseInOs().catch(said);
              }}
              type="button"
            >
              {CHOOSE_IN_OS_LABEL}
            </StyledButton>
          </div>
        </div>
        <input
          ref={computerInputRef}
          accept={ANT_EXTENSION}
          aria-label="An Autonomi file on this computer"
          onChange={chooseOnComputer}
          type="file"
          hidden
        />
        {source && (
          <div className="chosen">
            <Icon
              imgSize={32}
              src={
                source.name
                  ? getTypeIcon(getExtension(source.name))
                  : AUTONOMI_ICON
              }
              singleSrc
            />
            <div>
              <p className="name">
                {source.name ??
                  (publicAddress ? shortAddress(publicAddress) : PRIVATE_NAME)}
              </p>
              <p className="kind">
                {publicAddress ? PUBLIC_FILE_TEXT : PRIVATE_FILE_TEXT}
              </p>
              {publicAddress && (
                <input
                  aria-label="Autonomi address"
                  className="address"
                  onFocus={selectAll}
                  spellCheck={false}
                  type="text"
                  value={publicAddress}
                  readOnly
                />
              )}
              <p className="from">
                {source.from.kind === "computer"
                  ? `${COMPUTER_TEXT}: ${source.from.antName}`
                  : source.from.kind === "os"
                    ? source.from.path
                    : source.from.kind === "link"
                      ? LINK_TEXT
                      : TYPED_TEXT}
              </p>
              {publicAddress && (
                <div className="actions">
                  <button
                    className="link"
                    onClick={copyShareLink}
                    title={SHARE_LINK_NOTE}
                    type="button"
                  >
                    {copied === undefined
                      ? COPY_SHARE_LINK_LABEL
                      : copied
                        ? LINK_COPIED_TEXT
                        : LINK_NOT_COPIED_TEXT}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {problem && (
          <p className="note" role="alert">
            {problem}
          </p>
        )}
      </section>
      {source && (
        <section aria-labelledby={`${fieldsId}-details`}>
          <h2 id={`${fieldsId}-details`}>Details</h2>
          <dl>
            <dt>
              <label htmlFor={`${fieldsId}-name`}>Name</label>
            </dt>
            <dd>
              <input
                disabled={busy}
                id={`${fieldsId}-name`}
                onChange={({ target }) => setName(target.value)}
                placeholder={NAME_PLACEHOLDER}
                spellCheck={false}
                type="text"
                value={name}
              />
              {nameProblem && (
                <p className="hint" role="alert">
                  {nameProblem}
                </p>
              )}
            </dd>
            <dt>Save to</dt>
            <dd className="visibility">
              <div className="choices">
                {DESTINATIONS.map((choice) => (
                  <span key={choice}>
                    <input
                      checked={destination === choice}
                      disabled={busy}
                      id={`${fieldsId}-${choice}`}
                      name={`${fieldsId}-destination`}
                      onChange={() => setDestination(choice)}
                      type="radio"
                      value={choice}
                    />
                    <label htmlFor={`${fieldsId}-${choice}`}>
                      {DESTINATION_LABELS[choice]}
                    </label>
                  </span>
                ))}
              </div>
              <p className="note">{DESTINATION_NOTES[destination]}</p>
              {destination === "os" && (
                <div className="folder">
                  <span className="path">{folder}</span>
                  <StyledButton
                    disabled={busy}
                    onClick={() => {
                      changeFolder().catch(said);
                    }}
                    type="button"
                  >
                    {CHANGE_FOLDER_LABEL}
                  </StyledButton>
                </div>
              )}
              {folderProblem && (
                <p className="hint" role="alert">
                  {folderProblem}
                </p>
              )}
            </dd>
            <dt>Size</dt>
            <dd className="size">{sizeText}</dd>
          </dl>
        </section>
      )}
      <div className="upload">
        <StyledButton
          className="primary"
          disabled={(!source && !text.trim()) || Boolean(nameProblem) || busy}
          onClick={() => {
            download().catch(said);
          }}
          type="button"
        >
          {DOWNLOAD_LABEL}
        </StyledButton>
        <div className="status" role="status">
          <DownloadStatus
            cancel={cancel}
            openFolder={openFolder}
            status={status}
          />
        </div>
      </div>
    </StyledAutonomiDownload>
  );
};

export default AutonomiDownload;
