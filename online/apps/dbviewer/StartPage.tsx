import {
  type ChangeEvent,
  memo,
  type SyntheticEvent,
  useCallback,
  useRef,
  useState,
} from "react";
import { progressText, READING_TEXT } from "apps/dbviewer/download";
import {
  autonomiAddressOf,
  getFormattedSize,
  shortAddress,
} from "apps/dbviewer/format";
import { GearIcon } from "apps/dbviewer/icons";
import KindIcon from "apps/dbviewer/KindIcon";
import {
  DATABASE_TYPES,
  KIND_EXTENSIONS,
  KIND_NAMES,
  MAX_FILE_TEXT,
  SOURCE_KINDS,
} from "apps/dbviewer/kinds";
import { type Source } from "apps/dbviewer/openSource";
import { inOs, NOT_IN_OS_TEXT } from "apps/dbviewer/os";
import { lastOpenedAt, type SourceRecord } from "apps/dbviewer/sources";
import { NO_FOLDER_NOTE, type SourcesHandle } from "apps/dbviewer/useSources";


export const ADDRESS_PLACEHOLDER = "Autonomi Address";
export const OPEN_LABEL = "Open";
export const shownFolder = (folder: string): string =>
  folder.startsWith("/Users/Public/")
    ? folder.slice("/Users/Public/".length)
    : folder;
export const folderHintText = (folder?: string): string =>
  `Downloaded once into ${folder ? shownFolder(folder) : "the folder you choose"}, then opened from there. A SQLite file takes as much memory as it is while it is open.`;
export const OPEN_IN_OS_LABEL = "Open a file in this OS…";
export const OPEN_ON_COMPUTER_LABEL = "Choose a file on this computer…";
export const CHOOSE_FOLDER_TITLE = "Choose a folder";
export const FOLDER_FIRST_TEXT =
  "DBViewer keeps the databases you download, and your edits, in a folder of the OS (Documents/Databases is suggested).";
export const CHOOSE_FOLDER_LABEL = "Choose folder";
export const WITHOUT_FOLDER_LABEL = "Continue without a folder";
export const RECENT_TITLE = "Opened before";
export const INVALID_ADDRESS_TEXT =
  "An Autonomi address is 64 hexadecimal characters (or an autonomi:// link).";
export const CANCEL_LABEL = "Cancel";
export const STARTING_TEXT = "Starting…";
export const ABOUT_LINE =
  "Reads, searches and edits database files stored on the Autonomi network";
export const SAMPLE_ADDRESS =
  "19835f36ab3c5b6ea4854bbeec697b2f2d113dcc131abb41c0d599c6cd210178";
export const SAMPLE_SIZE = 819_200;
export const SAMPLE_STEM = "animals";
export const SAMPLE_LABEL = "Try the sample database";
export const sampleText = (folder?: string): string =>
  `A made-up database of zoos, their animals and keepers (${getFormattedSize(SAMPLE_SIZE)}), free to download${folder ? `; a copy is saved in ${shownFolder(folder)}` : ""}.`;
export const MAX_RECENT_CARDS = 12;

export const fromText = (record: SourceRecord): string =>
  record.address
    ? `from Autonomi · ${shortAddress(record.address)}`
    : "from this OS";

export const recentOf = (records: readonly SourceRecord[]): SourceRecord[] =>
  [...records]
    .sort((a, b) => lastOpenedAt(b).localeCompare(lastOpenedAt(a)))
    .slice(0, MAX_RECENT_CARDS);

const dayOf = (date: Date): number =>
  Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);

export const openedText = (record: SourceRecord, now = new Date()): string => {
  const at = new Date(lastOpenedAt(record));
  const days = dayOf(now) - dayOf(at);

  if (Number.isNaN(days)) return "";
  if (days <= 0) return "opened today";
  if (days === 1) return "opened yesterday";

  return `opened ${lastOpenedAt(record).slice(0, 10)}`;
};

type StartPageProps = {
  engine: string;
  onOpened: (source: Source) => void;
  onSettings: () => void;
  sources: SourcesHandle;
};

const StartPage: FC<StartPageProps> = ({ engine, onOpened, onSettings, sources }) => {
  const {
    cancelDownload,
    chooseFolder,
    clearProblem,
    downloading,
    folder,
    folderProblem,
    index,
    launched,
    needsFolder,
    openAddress,
    openLocalFile,
    openRecord,
    pickInOs,
    problem,
  } = sources;
  const [address, setAddress] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [withoutFolder, setWithoutFolder] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recent = recentOf(index.sources);

  const opened = useCallback(
    (source: Source | undefined): void => {
      if (source) onOpened(source);
    },
    [onOpened]
  );
  const submit = useCallback(
    (event: SyntheticEvent): void => {
      event.preventDefault();

      const given = autonomiAddressOf(address);

      setInvalid(!given);
      if (given) {
        openAddress(given)
          .then(opened)
          .catch(() => {
            // empty
          });
      }
    },
    [address, openAddress, opened]
  );
  const trySample = useCallback((): void => {
    setInvalid(false);
    openAddress(SAMPLE_ADDRESS, SAMPLE_STEM)
      .then(opened)
      .catch(() => {
        // empty
      });
  }, [openAddress, opened]);
  const chooseOnComputer = useCallback(
    (event: ChangeEvent<HTMLInputElement>): void => {
      const [file] = event.target.files ?? [];

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (file) {
        openLocalFile(file)
          .then(opened)
          .catch(() => {
            // empty
          });
      }
    },
    [openLocalFile, opened]
  );

  let main: React.JSX.Element;

  if (!inOs()) {
    main = (
      <div className="empty">
        <p>{NOT_IN_OS_TEXT}</p>
      </div>
    );
  } else if (!launched) {
    main = (
      <p className="hint" role="status">
        {STARTING_TEXT}
      </p>
    );
  } else if (needsFolder && !withoutFolder) {
    main = (
      <div className="empty">
        <h2>{CHOOSE_FOLDER_TITLE}</h2>
        <p>{FOLDER_FIRST_TEXT}</p>
        {folderProblem && <p role="alert">{folderProblem}</p>}
        <div className="buttons">
          <button
            className="pill primary"
            onClick={() => {
              chooseFolder().catch(() => {
        // empty
      });
            }}
            type="button"
          >
            {CHOOSE_FOLDER_LABEL}
          </button>
          <button
            className="pill"
            onClick={() => setWithoutFolder(true)}
            type="button"
          >
            {WITHOUT_FOLDER_LABEL}
          </button>
        </div>
      </div>
    );
  } else {
    main = (
      <>
        <form
          aria-label="Open a database file by its Autonomi address"
          className="start-form"
          onSubmit={submit}
        >
          {downloading ? (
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
              <div className="progress-row">
                <span className="dim">{shortAddress(downloading.address)}</span>
                <button
                  className="pill"
                  disabled={downloading.progress.phase === "reading"}
                  onClick={cancelDownload}
                  type="button"
                >
                  {CANCEL_LABEL}
                </button>
              </div>
            </div>
          ) : (
            <div className="box">
              <KindIcon kind="sqlite" size={20} />
              <label className="visually-hidden" htmlFor="address">
                Autonomi address of a database file
              </label>
              <input
                className="box-input"
                id="address"
                onChange={(event) => {
                  setAddress(event.target.value);
                  setInvalid(false);
                  clearProblem();
                }}
                placeholder={ADDRESS_PLACEHOLDER}
                spellCheck={false}
                type="text"
                value={address}
              />
              <button className="box-button" type="submit">
                {OPEN_LABEL}
              </button>
            </div>
          )}
          {invalid && (
            <p className="alert" role="alert">
              {INVALID_ADDRESS_TEXT}
            </p>
          )}
          {problem && !downloading && !invalid && (
            <p className="alert" role="alert">
              {problem}
            </p>
          )}
          {!downloading && (
            <div className="start-sample">
              <button className="pill" onClick={trySample} type="button">
                <KindIcon kind="sqlite" />
                {SAMPLE_LABEL}
              </button>
              <p className="hint">{sampleText(folder?.folder)}</p>
            </div>
          )}
        </form>
        {recent.length > 0 && (
          <section aria-label={RECENT_TITLE} className="recent">
            <h2 className="recent-title">{RECENT_TITLE}</h2>
            <ul className="recent-list">
              {recent.map((record) => (
                <li key={record.id}>
                  <button
                    className="recent-card"
                    onClick={() => {
                      openRecord(record).then(opened).catch(() => {
                        // empty
                      });
                    }}
                    title={record.file}
                    type="button"
                  >
                    <span className="recent-name">
                      <KindIcon kind={record.kind} />
                      <span>{record.name}</span>
                    </span>
                    <span className="recent-sub">
                      {KIND_NAMES[record.kind]}
                      {record.size === undefined
                        ? ""
                        : ` · ${getFormattedSize(record.size)}`}
                      {` · ${openedText(record)}`}
                      {` · ${fromText(record)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="start-more">
          <div aria-label="Files DBViewer opens" className="kinds">
            {SOURCE_KINDS.map((kind) => (
              <span
                key={kind}
                className="kind-chip"
                title={KIND_EXTENSIONS[kind].join(" ")}
              >
                {KIND_NAMES[kind]}
              </span>
            ))}
          </div>
          <p className="hint">
            Up to {MAX_FILE_TEXT}. {folderHintText(folder?.folder)}
          </p>
          {!folder && <p className="hint">{NO_FOLDER_NOTE}</p>}
          {folderProblem && folder && (
            <p className="alert" role="alert">
              {folderProblem}
            </p>
          )}
          <p className="start-links">
            <button
              className="link-button"
              onClick={() => {
                pickInOs().then(opened).catch(() => {
        // empty
      });
              }}
              type="button"
            >
              {OPEN_IN_OS_LABEL}
            </button>
            <span aria-hidden="true">·</span>
            <button
              className="link-button"
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              {OPEN_ON_COMPUTER_LABEL}
            </button>
            <input
              ref={fileInputRef}
              accept={DATABASE_TYPES.join(",")}
              aria-label="Database file of this computer"
              onChange={chooseOnComputer}
              type="file"
              hidden
            />
          </p>
        </div>
      </>
    );
  }

  return (
    <div className="start">
      <header className="start-top">
        <button
          aria-label="Settings"
          className="icon-button"
          onClick={onSettings}
          title="Settings"
          type="button"
        >
          <GearIcon size={22} />
        </button>
      </header>
      <main className="start-main">
        <h1 className="wordmark large">
          <span className="wordmark-db">DB</span>Viewer
        </h1>
        {main}
      </main>
      <footer className="start-foot">
        <span role="status">{engine}</span>
        <span>{ABOUT_LINE}</span>
      </footer>
    </div>
  );
};

export default memo(StartPage);
