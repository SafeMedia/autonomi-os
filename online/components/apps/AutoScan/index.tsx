import {
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  dropEffectFor,
  droppedOsPaths,
} from "components/apps/AutonomiAddFile/functions";
import {
  entriesOf,
  type SearchEntry,
} from "components/apps/AutonomiBrowser/search";
import useSearchCatalogs from "components/apps/AutonomiBrowser/useSearchCatalogs";
import {
  ABSENT_TEXT,
  BYTES_UNTOLD_TEXT,
  CHOOSE_IN_OS_TEXT,
  CHOOSE_ON_COMPUTER_TEXT,
  CHOOSE_TITLE,
  chunksText,
  CLEAR_TEXT,
  COPIED_TEXT,
  COPY_FAILED_TEXT,
  COPY_LINK_TEXT,
  COPY_TEXT,
  DETAIL_LABELS,
  DROP_NOTE,
  DROP_TEXT,
  FOLDERS_TEXT,
  FOUND_TEXT,
  INTRO_TEXT,
  knownEntryOf,
  knownText,
  LINK_COPIED_TEXT,
  OPEN_TEXT,
  OPEN_TITLE,
  PRIVATE_TEXT,
  progressOf,
  progressText,
  recordFactsOf,
  recordText,
  type ScanItem,
  sizeText,
  STEP_TEXTS,
  STOP_TEXT,
  TRY_AGAIN_TEXT,
  UPLOAD_TEXT,
  UPLOAD_TITLE,
  WOULD_BE_TEXT,
} from "components/apps/AutoScan/functions";
import StyledAutoScan from "components/apps/AutoScan/StyledAutoScan";
import useAutoScan from "components/apps/AutoScan/useAutoScan";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import StyledButton from "components/system/Dialogs/StyledButton";
import { useProcess, useProcessesActions } from "contexts/process";
import {
  serverSyncSnapshot,
  subscribeSync,
  type SyncRecord,
  syncSnapshot,
} from "utils/apps/fileSync";
import { shareBaseFor, shareUrlFor } from "utils/apps/shareLinks";
import { getFormattedSize } from "utils/functions";


type Copied = { key: string; what: "address" | "link" };

const DropIcon: FC = () => (
  <svg
    className="drop-icon"
    fill="none"
    height="32"
    viewBox="0 0 24 24"
    width="32"
    aria-hidden
  >
    <circle
      cx="10.5"
      cy="10.5"
      r="6.5"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M15.5 15.5L21 21"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="1.8"
    />
  </svg>
);

type ScanCardProps = {
  copied?: Copied["what"];
  entries: readonly SearchEntry[];
  item: ScanItem;
  now: number;
  onCopy: (item: ScanItem, what: Copied["what"]) => void;
  onOpen: (address: string) => void;
  onRetry: (key: string) => void;
  onUpload: (path: string) => void;
  records: Iterable<SyncRecord>;
};

const ScanCard: FC<ScanCardProps> = ({
  copied,
  entries,
  item,
  now,
  onCopy,
  onOpen,
  onRetry,
  onUpload,
  records,
}) => {
  const { fingerprint, outcome, problem, step } = item;
  const known = fingerprint
    ? knownEntryOf(entries, fingerprint.address)
    : undefined;
  const facts = fingerprint ? recordFactsOf(records, fingerprint) : [];
  const found = outcome?.kind === "found";

  return (
    <li className="scan" data-outcome={outcome?.kind}>
      <div className="head">
        <span className="name">{item.name}</span>
        <span className="size">{getFormattedSize(item.size)}</span>
      </div>
      <p className="where">{item.path ?? "A file of this computer"}</p>
      {problem && <p className="note">{problem}</p>}
      {!problem && step && (
        <>
          <p className="step" role="status">
            {STEP_TEXTS[step]}
          </p>
          <div className="meter">
            {progressOf(item) === undefined ? (
              <div
                aria-label={STEP_TEXTS[step]}
                className="working"
                role="progressbar"
              />
            ) : (
              <progress
                aria-label={STEP_TEXTS[step]}
                max={1}
                value={progressOf(item)}
              />
            )}
            {progressText(item, now) && (
              <span className="elapsed" aria-hidden>
                {progressText(item, now)}
              </span>
            )}
          </div>
        </>
      )}
      {!problem && !step && outcome?.kind === "failed" && (
        <div className="row">
          <p role="alert">{outcome.text}</p>
          <StyledButton onClick={() => onRetry(item.key)} type="button">
            {TRY_AGAIN_TEXT}
          </StyledButton>
        </div>
      )}
      {!step && fingerprint && outcome && outcome.kind !== "failed" && (
        <>
          <p className="verdict">
            {found
              ? FOUND_TEXT
              : outcome.kind === "private"
                ? PRIVATE_TEXT
                : outcome.bytesUntold
                  ? BYTES_UNTOLD_TEXT
                  : ABSENT_TEXT}
          </p>
          {!found && <p className="note">{WOULD_BE_TEXT}</p>}
          <div className="row">
            <input
              aria-label={DETAIL_LABELS.address}
              className="address"
              onFocus={({ target }) => target.select()}
              spellCheck={false}
              type="text"
              value={fingerprint.address}
              readOnly
            />
            {found && (
              <>
                <StyledButton
                  onClick={() => onCopy(item, "address")}
                  type="button"
                >
                  {copied === "address" ? COPIED_TEXT : COPY_TEXT}
                </StyledButton>
                <StyledButton
                  onClick={() => onOpen(fingerprint.address)}
                  title={OPEN_TITLE}
                  type="button"
                >
                  {OPEN_TEXT}
                </StyledButton>
                <StyledButton
                  onClick={() => onCopy(item, "link")}
                  type="button"
                >
                  {copied === "link" ? LINK_COPIED_TEXT : COPY_LINK_TEXT}
                </StyledButton>
              </>
            )}
            {!found && item.path && (
              <StyledButton
                onClick={() => onUpload(item.path as string)}
                title={UPLOAD_TITLE}
                type="button"
              >
                {UPLOAD_TEXT}
              </StyledButton>
            )}
            {outcome.kind === "absent" && outcome.bytesUntold && (
              <StyledButton onClick={() => onRetry(item.key)} type="button">
                {TRY_AGAIN_TEXT}
              </StyledButton>
            )}
          </div>
          <dl>
            <dt>{DETAIL_LABELS.size}</dt>
            <dd>{sizeText(found ? outcome.size : item.size)}</dd>
            <dt>{DETAIL_LABELS.chunks}</dt>
            <dd>{chunksText(fingerprint)}</dd>
            <dt>{DETAIL_LABELS.sha256}</dt>
            <dd className="hash">{fingerprint.sha256}</dd>
            <dt>{DETAIL_LABELS.blake3}</dt>
            <dd className="hash">{fingerprint.blake3}</dd>
            {known && (
              <>
                <dt>{DETAIL_LABELS.known}</dt>
                <dd>{knownText(known)}</dd>
              </>
            )}
            {facts.length > 0 && (
              <>
                <dt>{DETAIL_LABELS.records}</dt>
                <dd>
                  {facts.map((fact) => (
                    <p key={fact.path}>{recordText(fact)}</p>
                  ))}
                </dd>
              </>
            )}
          </dl>
        </>
      )}
    </li>
  );
};

const AutoScan: FC<ComponentProcessProps> = ({ id }) => {
  const { url } = useProcess(id);
  const { open } = useProcessesActions();
  const pickFile = useFilePicker();
  const { addFiles, addPaths, clear, items, retry, running, stop } =
    useAutoScan();
  const { catalogs, hidden } = useSearchCatalogs();
  const entries = useMemo(
    () => entriesOf([...catalogs, ...hidden]),
    [catalogs, hidden]
  );
  const { records } = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const recordList = useMemo(() => [...records.values()], [records]);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [copied, setCopied] = useState<Copied>();
  const computerInputRef = useRef<HTMLInputElement>(null);
  const openedWithRef = useRef<string | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());

  const addOsPaths = useCallback(
    async (paths: readonly string[]): Promise<void> => {
      const folders = await addPaths(paths);

      setProblem(folders > 0 ? FOLDERS_TEXT(folders) : undefined);
    },
    [addPaths]
  );
  const chooseInOs = useCallback(async (): Promise<void> => {
    const paths =
      (await pickFile({ mode: "open", multiple: true, title: CHOOSE_TITLE })) ??
      [];

    if (paths.length > 0) await addOsPaths(paths);
  }, [addOsPaths, pickFile]);
  const chooseOnComputer = useCallback(
    ({ target }: React.ChangeEvent<HTMLInputElement>): void => {
      const files = [...(target.files ?? [])];

      if (files.length > 0) {
        setProblem(undefined);
        addFiles(files);
      }
      if (computerInputRef.current) computerInputRef.current.value = "";
    },
    [addFiles]
  );
  const dragOver = useCallback((event: React.DragEvent<HTMLElement>): void => {
    const { dataTransfer } = event;

    event.preventDefault();
    event.stopPropagation();
    dataTransfer.dropEffect = dropEffectFor(dataTransfer.effectAllowed);
    setOver(true);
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

      const { dataTransfer } = event;
      const paths = droppedOsPaths(dataTransfer.getData("application/json"));

      if (paths.length > 0) {
        addOsPaths(paths).catch(() => {
          // empty
        });

        return;
      }

      const entriesDropped = [...dataTransfer.items].filter(
        ({ kind }) => kind === "file"
      );
      const folders = entriesDropped.filter(
        (entry) => entry.webkitGetAsEntry?.()?.isDirectory
      ).length;
      const files =
        entriesDropped.length > 0
          ? entriesDropped
              .filter((entry) => !entry.webkitGetAsEntry?.()?.isDirectory)
              .map((entry) => entry.getAsFile())
              .filter((file): file is File => file !== null)
          : [...dataTransfer.files];

      setProblem(folders > 0 ? FOLDERS_TEXT(folders) : undefined);
      if (files.length > 0) addFiles(files);
    },
    [addFiles, addOsPaths]
  );
  const copy = useCallback((item: ScanItem, what: Copied["what"]): void => {
    const address = item.fingerprint?.address;

    if (!address) return;

    const text =
      what === "address"
        ? address
        : shareUrlFor(
            { address, rename: item.name },
            undefined,
            shareBaseFor(window.location)
          );

    navigator.clipboard
      .writeText(text)
      .then(() => {
        setProblem(undefined);
        setCopied({ key: item.key, what });
      })
      .catch(() => setProblem(COPY_FAILED_TEXT));
  }, []);
  const openAddress = useCallback(
    (address: string): void => open("AutonomiBrowser", { url: address }),
    [open]
  );
  const upload = useCallback(
    (path: string): void => open("AutonomiAddFile", { url: path }),
    [open]
  );

  useEffect(() => {
    const timer = running
      ? window.setInterval(() => setNow(Date.now()), 250)
      : undefined;

    if (running) setNow(Date.now());

    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (url && openedWithRef.current !== url) {
      openedWithRef.current = url;
      addOsPaths([url]).catch(() => {
        // empty
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  return (
    <StyledAutoScan>
      <p className="intro">{INTRO_TEXT}</p>
      <div
        className="drop-zone"
        data-empty={items.length === 0 || undefined}
        data-over={over || undefined}
        onDragLeave={dragLeave}
        onDragOver={dragOver}
        onDrop={drop}
      >
        <DropIcon />
        <p className="drop-text">{DROP_TEXT}</p>
        <p className="note">{DROP_NOTE}</p>
        <div className="choose">
          <StyledButton
            onClick={() => computerInputRef.current?.click()}
            type="button"
          >
            {CHOOSE_ON_COMPUTER_TEXT}
          </StyledButton>
          <StyledButton
            onClick={() => {
              chooseInOs().catch(() => {
                // empty
              });
            }}
            type="button"
          >
            {CHOOSE_IN_OS_TEXT}
          </StyledButton>
        </div>
        <input
          ref={computerInputRef}
          aria-label="Files on this computer"
          onChange={chooseOnComputer}
          type="file"
          hidden
          multiple
        />
      </div>
      {problem && <p role="alert">{problem}</p>}
      {items.length > 0 && (
        <section aria-label="Files scanned" className="results">
          <div className="results-head">
            <h2>{items.length === 1 ? "1 file" : `${items.length} files`}</h2>
            <StyledButton onClick={running ? stop : clear} type="button">
              {running ? STOP_TEXT : CLEAR_TEXT}
            </StyledButton>
          </div>
          <ol>
            {items.map((item) => (
              <ScanCard
                key={item.key}
                copied={copied?.key === item.key ? copied.what : undefined}
                entries={entries}
                item={item}
                now={now}
                onCopy={copy}
                onOpen={openAddress}
                onRetry={retry}
                onUpload={upload}
                records={recordList}
              />
            ))}
          </ol>
        </section>
      )}
    </StyledAutoScan>
  );
};

export default AutoScan;
