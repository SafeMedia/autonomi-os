import {
  type ChangeEvent,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  fileWords,
  progressText,
  READING_TEXT,
  refusedByType,
  tooLargeText,
} from "apps/dbviewer/download";
import { autonomiAddressOf, getFormattedSize } from "apps/dbviewer/format";
import { CloseIcon } from "apps/dbviewer/icons";
import { DATABASE_TYPES, MAX_FILE_BYTES } from "apps/dbviewer/kinds";
import { type Source } from "apps/dbviewer/openSource";
import {
  deniedText,
  errorCode,
  errorText,
  os,
} from "apps/dbviewer/os";
import { sourceByAddress } from "apps/dbviewer/sources";
import { NO_FOLDER_NOTE, type SourcesHandle } from "apps/dbviewer/useSources";


export const ADD_TITLE = "Add sources";
export const ADDRESS_TAB = "By Autonomi address";
export const OS_TAB = "From this OS";
export const COMPUTER_TAB = "From this computer";
export const CHECK_LABEL = "Check";
export const ADD_LABEL = "Add";
export const CANCEL_LABEL = "Cancel";
export const CLOSE_LABEL = "Close";
export const CHOOSE_IN_OS_LABEL = "Choose a file in this OS…";
export const CHOOSE_FILE_LABEL = "Choose a file…";
export const INVALID_ADDRESS_TEXT =
  "An Autonomi address is 64 hexadecimal characters (or an autonomi:// link).";
export const CHECKING_TEXT = "Asking the OS for the file's type and size…";
export const OS_TAB_TEXT =
  "A file of DBViewer's folder is added by its path there; any other file is copied into the folder.";
export const COMPUTER_TAB_TEXT =
  "The file is copied into DBViewer's folder, and opened from there.";
export const alreadyOpenText = (name: string): string =>
  `${name} is this address's file already: it is in the sources.`;
export const checkedText = (contentType: string, size: number): string => {
  const words = fileWords(contentType);
  const type = contentType.trim();

  return `${words ? `${words[0].toUpperCase()}${words.slice(1)}` : "A file"} of ${getFormattedSize(size)}${type && !words ? ` (${type})` : ""}.`;
};
export const checkFailureText = (error: unknown): string => {
  switch (errorCode(error)) {
    case "busy":
      return "DBViewer is reading another file for you: try again in a moment.";
    case "denied":
      return deniedText(
        error,
        "Reading from the Autonomi network is switched off for DBViewer: switch it on in the App Store."
      );
    default:
      return errorText(error)
        ? `${errorText(error)}.`
        : "The file at that address could not be reached.";
  }
};

type Tab = "address" | "computer" | "os";

type Checked =
  | { contentType: string; size: number; state: "file" }
  | { state: "checking" }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "refused"; text: string };

type AddSourcesSheetProps = {
  onClose: () => void;
  onOpened: (source: Source) => void;
  sources: SourcesHandle;
};

const AddSourcesSheet: FC<AddSourcesSheetProps> = ({
  onClose,
  onOpened,
  sources,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const { downloading, folder, index, openAddress, openLocalFile, pickInOs, problem } =
    sources;
  const [tab, setTab] = useState<Tab>("address");
  const [addressText, setAddressText] = useState("");
  const [checked, setChecked] = useState<Checked>({ state: "idle" });
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(false);
  const checkRef = useRef<AbortController>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const address = autonomiAddressOf(addressText);
  const invalid = addressText.trim() !== "" && !address;
  const known = address ? sourceByAddress(index, address) : undefined;
  const refused = checked.state === "refused";

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      checkRef.current?.abort();
    };
  }, []);

  const opened = useCallback(
    (source: Source | undefined): void => {
      if (mountedRef.current) setBusy(false);
      if (source) onOpened(source);
    },
    [onOpened]
  );

  const check = useCallback(async (): Promise<void> => {
    if (!address) return;

    checkRef.current?.abort();

    const controller = new AbortController();

    checkRef.current = controller;
    setChecked({ state: "checking" });

    try {
      const { contentType, size } = await os().autonomi.head(address, {
        signal: controller.signal,
      });

      if (!mountedRef.current || controller.signal.aborted) return;

      const refusal = refusedByType(contentType);

      if (refusal) {
        setChecked({ state: "refused", text: refusal });
      } else if (size > MAX_FILE_BYTES) {
        setChecked({ state: "refused", text: tooLargeText(size) });
      } else {
        setChecked({ contentType, size, state: "file" });
      }
    } catch (error) {
      if (mountedRef.current && !controller.signal.aborted) {
        setChecked({ state: "failed", text: checkFailureText(error) });
      }
    }
  }, [address]);

  const add = useCallback((): void => {
    if (!address || busy) return;

    setBusy(true);
    openAddress(address).then(opened).catch(() => opened(undefined));
  }, [address, busy, openAddress, opened]);

  const chooseInOs = useCallback((): void => {
    if (busy) return;

    setBusy(true);
    pickInOs().then(opened).catch(() => opened(undefined));
  }, [busy, opened, pickInOs]);

  const chooseOnComputer = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const [file] = event.target.files ?? [];

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (!file || busy) return;

      setBusy(true);
      openLocalFile(file).then(opened).catch(() => opened(undefined));
    },
    [busy, openLocalFile, opened]
  );

  const tabs: readonly { label: string; tab: Tab }[] = [
    { label: ADDRESS_TAB, tab: "address" },
    { label: OS_TAB, tab: "os" },
    { label: COMPUTER_TAB, tab: "computer" },
  ];
  let body: React.JSX.Element;

  if (tab === "address") {
    body = (
      <>
        <label className="field">
          <span className="field-label">Autonomi address</span>
          <span className="check">
            <input
              aria-label="Autonomi address"
              className="field-input"
              onChange={(event) => {
                setAddressText(event.target.value);
                setChecked({ state: "idle" });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add();
                }
              }}
              placeholder="Autonomi Address"
              spellCheck={false}
              type="text"
              value={addressText}
            />
            <button
              className="pill"
              disabled={!address || checked.state === "checking" || busy}
              onClick={() => {
                check().catch(() => {
        // empty
      });
              }}
              type="button"
            >
              {CHECK_LABEL}
            </button>
          </span>
        </label>
        {invalid && <p role="alert">{INVALID_ADDRESS_TEXT}</p>}
        {known && <p role="status">{alreadyOpenText(known.name)}</p>}
        {checked.state === "checking" && (
          <p className="dim" role="status">
            {CHECKING_TEXT}
          </p>
        )}
        {checked.state === "file" && (
          <p role="status">{checkedText(checked.contentType, checked.size)}</p>
        )}
        {(checked.state === "failed" || checked.state === "refused") && (
          <p role="alert">{checked.text}</p>
        )}
        {downloading && (
          <div className="progress" role="status">
            <span>
              {downloading.progress.phase === "reading"
                ? READING_TEXT
                : progressText(downloading.progress)}
            </span>
            {downloading.progress.phase === "downloading" &&
            downloading.progress.total > 0 ? (
              <progress
                max={downloading.progress.total}
                value={downloading.progress.loaded}
              />
            ) : (
              <progress />
            )}
          </div>
        )}
      </>
    );
  } else if (tab === "os") {
    body = (
      <>
        <p className="dim">{OS_TAB_TEXT}</p>
        <div>
          <button className="pill" disabled={busy} onClick={chooseInOs} type="button">
            {CHOOSE_IN_OS_LABEL}
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className="dim">{COMPUTER_TAB_TEXT}</p>
        <div>
          <button
            className="pill"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            type="button"
          >
            {CHOOSE_FILE_LABEL}
          </button>
          <input
            ref={fileInputRef}
            accept={DATABASE_TYPES.join(",")}
            aria-label="Database file of this computer"
            onChange={chooseOnComputer}
            type="file"
            hidden
          />
        </div>
      </>
    );
  }

  return (
    <div
      className="scrim"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        ref={dialogRef}
        aria-labelledby="add-title"
        aria-modal="true"
        className="sheet"
        role="dialog"
      tabIndex={-1}
      >
        <div className="sheet-head">
          <h2 id="add-title">{ADD_TITLE}</h2>
          <button
            aria-label={CLOSE_LABEL}
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            <CloseIcon />
          </button>
        </div>
        <div aria-label="Ways to add sources" className="sheet-tabs" role="tablist">
          {tabs.map(({ label, tab: own }) => (
            <button
              key={own}
              aria-selected={tab === own}
              className="tab"
              onClick={() => setTab(own)}
              role="tab"
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="sheet-body">
          {!folder && <p className="dim">{NO_FOLDER_NOTE}</p>}
          {body}
          {problem && !downloading && <p role="alert">{problem}</p>}
        </div>
        <div className="sheet-foot">
          {downloading ? (
            <button className="pill" onClick={sources.cancelDownload} type="button">
              {CANCEL_LABEL}
            </button>
          ) : (
            <button className="pill" onClick={onClose} type="button">
              {CLOSE_LABEL}
            </button>
          )}
          {tab === "address" && (
            <button
              className="pill primary"
              disabled={!address || busy || refused || downloading !== undefined}
              onClick={add}
              type="button"
            >
              {ADD_LABEL}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(AddSourcesSheet);
