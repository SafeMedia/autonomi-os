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
import StyledRestoreFiles from "components/apps/RestoreFiles/StyledRestoreFiles";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledButton from "components/system/Dialogs/StyledButton";
import { getTypeIcon } from "components/system/Files/FileEntry/functions";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import Icon from "styles/common/Icon";
import {
  serverSyncSnapshot,
  subscribeSync,
  type SyncRecord,
  syncSnapshot,
} from "utils/apps/fileSync";
import { type KeptAntFile } from "utils/apps/privateAntFiles";
import {
  antFileProblem,
  downloadRecord,
  type RestoredEntry,
  restoreEntries,
  type RestoreFileSystem,
  restoreProblem,
  restoreSnapshot,
  serverRestoreSnapshot,
  subscribeRestore,
} from "utils/apps/restoreList";
import { isPrivateUpload, uploadKeyOf } from "utils/apps/uploadedFile";
import { PRIVATE_UPLOAD_WORD } from "utils/apps/uploads";
import { DEFAULT_LOCALE } from "utils/constants";
import { getExtension, getFormattedSize } from "utils/functions";
import { shortenAddress } from "utils/wallet";


export const RESTORE_SELECTED_LABEL = "Restore selected";
export const IN_OS_TEXT = "In the OS already";
export const ANT_KEY_WORD = "Private key";
export const ANT_HERE_TEXT = "The same Autonomi file is here.";
const ANT_KEY_TITLE =
  "An Autonomi file that holds a private file's key: restored, it opens the file";
export const NO_LIST_TEXT =
  "No OS snapshot is open. Restore from wallet, in Settings, looks for the OS snapshot saved with your wallet.";
const RESTORING_TEXT = "Restoring…";
const DOWNLOADING_TEXT = "Downloading…";

type Row =
  | { loaded?: number; state: "downloading"; total?: number }
  | { state: "restoring" }
  | RestoredEntry;

const dateText = (time: number): string =>
  new Date(time)
    .toLocaleString(DEFAULT_LOCALE, { dateStyle: "medium", timeStyle: "short" })
    .replace(" at ", ", ");

export const rowText = (row: Row): string => {
  switch (row.state) {
    case "beside":
      return `Another file is at its path: its Autonomi file was saved beside it, as ${basename(row.antPath)}.`;
    case "downloading":
      return row.total
        ? `Downloading: ${Math.floor(((row.loaded ?? 0) * 100) / row.total)}%…`
        : DOWNLOADING_TEXT;
    case "failed":
      return row.text;
    case "here":
      return "The same file is here: it shows as uploaded.";
    case "restored":
      if (row.text) return row.text;

      return row.antPath
        ? `Restored as ${basename(row.antPath)}.`
        : "Downloaded to its place.";
    default:
      return RESTORING_TEXT;
  }
};

const endText = (rows: readonly RestoredEntry[]): string => {
  const count = (state: RestoredEntry["state"]): number =>
    rows.filter((row) => row.state === state).length;
  const kept = rows.filter((row) => row.state === "restored" && row.antPath);
  const parts = [
    [count("restored") - kept.length, "downloaded"],
    [
      kept.length,
      kept.length === 1 ? "back as an Autonomi file" : "back as Autonomi files",
    ],
    [count("here"), "here already"],
    [count("beside"), "saved beside another file"],
    [count("failed"), "failed"],
  ] as const;

  return `${parts
    .filter(([number]) => number > 0)
    .map(([number, what]) => `${number} ${what}`)
    .join(", ")}.`;
};

const filesText = (count: number): string =>
  `${count} ${count === 1 ? "file" : "files"}`;

const RestoreFiles: FC<ComponentProcessProps> = () => {
  const { list } = useSyncExternalStore(
    subscribeRestore,
    restoreSnapshot,
    serverRestoreSnapshot
  );
  const { records: inOs } = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const {
    deletePath,
    exists,
    mkdirRecursive,
    readFile,
    stat,
    updateFolder,
    writeFile,
  } = useFileSystemActions();
  const rootFs = useRootFs();
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [rows, setRows] = useState<ReadonlyMap<string, Row>>(() => new Map());
  const [uncheckedAnts, setUncheckedAnts] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [antRows, setAntRows] = useState<ReadonlyMap<string, Row>>(
    () => new Map()
  );
  const [running, setRunning] = useState(false);
  const [ended, setEnded] = useState<string>();
  const mountedRef = useRef(false);
  const controllerRef = useRef<AbortController>(undefined);
  const restoringRef = useRef<AbortController>(undefined);
  const allRef = useRef<HTMLInputElement>(null);
  const fs = useMemo<RestoreFileSystem>(
    () => ({
      deletePath,
      exists,
      mkdirRecursive,
      readFile,
      rootFs,
      stat,
      updateFolder,
      writeFile,
    }),
    [
      deletePath,
      exists,
      mkdirRecursive,
      readFile,
      rootFs,
      stat,
      updateFolder,
      writeFile,
    ]
  );
  const records = useMemo(() => list?.records ?? [], [list]);
  const antFiles = useMemo<readonly KeptAntFile[]>(
    () => list?.autonomiFiles ?? [],
    [list]
  );
  const problems = useMemo(
    () =>
      new Map(
        records.flatMap(({ path }) => {
          const problem = restoreProblem(path, rootFs);

          return problem ? [[path, problem] as const] : [];
        })
      ),
    [records, rootFs]
  );
  const antProblems = useMemo(
    () =>
      new Map(
        antFiles.flatMap(({ path }) => {
          const problem = antFileProblem(path, rootFs);

          return problem ? [[path, problem] as const] : [];
        })
      ),
    [antFiles, rootFs]
  );
  const isInOs = useCallback(
    (record: SyncRecord): boolean => {
      const here = inOs.get(record.path);

      return (
        here !== undefined &&
        uploadKeyOf(here) === uploadKeyOf(record) &&
        !rows.has(record.path)
      );
    },
    [inOs, rows]
  );
  const choosable = useMemo(
    () =>
      records.filter(
        (record) =>
          !isInOs(record) &&
          !rows.has(record.path) &&
          !problems.has(record.path)
      ),
    [isInOs, problems, records, rows]
  );
  const chosen = useMemo(
    () => choosable.filter(({ path }) => !unchecked.has(path)),
    [choosable, unchecked]
  );
  const choosableAnts = useMemo(
    () =>
      antFiles.filter(
        ({ path }) => !antRows.has(path) && !antProblems.has(path)
      ),
    [antFiles, antProblems, antRows]
  );
  const chosenAnts = useMemo(
    () => choosableAnts.filter(({ path }) => !uncheckedAnts.has(path)),
    [choosableAnts, uncheckedAnts]
  );
  const chosenCount = chosen.length + chosenAnts.length;
  const choosableCount = choosable.length + choosableAnts.length;
  const allChosen = chosenCount > 0 && chosenCount === choosableCount;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      restoringRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (allRef.current) {
      allRef.current.indeterminate = chosenCount > 0 && !allChosen;
    }
  }, [allChosen, chosenCount]);

  const setRow = useCallback((path: string, row: Row): void => {
    if (mountedRef.current) {
      setRows((before) => new Map(before).set(path, row));
    }
  }, []);
  const setAntRow = useCallback((path: string, row: Row): void => {
    if (mountedRef.current) {
      setAntRows((before) => new Map(before).set(path, row));
    }
  }, []);
  const toggleAnt = useCallback(
    (path: string): void =>
      setUncheckedAnts((left) => {
        const next = new Set(left);

        if (!next.delete(path)) next.add(path);

        return next;
      }),
    []
  );
  const toggle = useCallback(
    (path: string): void =>
      setUnchecked((left) => {
        const next = new Set(left);

        if (!next.delete(path)) next.add(path);

        return next;
      }),
    []
  );
  const toggleAll = useCallback((): void => {
    setUnchecked(
      allChosen ? new Set(choosable.map(({ path }) => path)) : new Set()
    );
    setUncheckedAnts(
      allChosen ? new Set(choosableAnts.map(({ path }) => path)) : new Set()
    );
  }, [allChosen, choosable, choosableAnts]);
  const restoreChosen = useCallback(async (): Promise<void> => {
    if (running || chosenCount === 0) return;

    setRunning(true);
    setEnded(undefined);

    const controller = new AbortController();

    restoringRef.current = controller;

    const done = await restoreEntries(chosen, fs, {
      antFiles: chosenAnts,
      onAntRow: setAntRow,
      onRow: setRow,
      signal: controller.signal,
    });

    if (restoringRef.current === controller) restoringRef.current = undefined;
    if (mountedRef.current) {
      setEnded(endText(done));
      setRunning(false);
    }
  }, [chosen, chosenAnts, chosenCount, fs, running, setAntRow, setRow]);
  const download = useCallback(
    async (record: SyncRecord): Promise<void> => {
      const before = rows.get(record.path);
      const controller = new AbortController();

      controllerRef.current = controller;
      setRow(record.path, { state: "downloading" });

      const entry = await downloadRecord(record, fs, {
        antPath:
          before?.state === "restored" || before?.state === "beside"
            ? before.antPath
            : undefined,
        onProgress: (progress) => {
          if (progress.phase === "downloading") {
            setRow(record.path, {
              loaded: progress.loaded,
              state: "downloading",
              total: progress.total,
            });
          }
        },
        signal: controller.signal,
      });

      if (controllerRef.current === controller) {
        controllerRef.current = undefined;
      }

      setRow(record.path, entry);
    },
    [fs, rows, setRow]
  );

  if (!list) {
    return (
      <StyledRestoreFiles>
        <p className="empty">{NO_LIST_TEXT}</p>
      </StyledRestoreFiles>
    );
  }

  return (
    <StyledRestoreFiles>
      <header>
        <p className="intro">
          {list.wallet
            ? `OS snapshot saved with ${shortenAddress(list.wallet)} on ${dateText(list.savedAt)}: ${filesText(records.length + antFiles.length)}.`
            : `Files of the OS snapshot “${list.title ?? "OS snapshot"}”${list.savedAt ? ` of ${dateText(list.savedAt)}` : ""}: ${filesText(records.length)}.`}
        </p>
      </header>
      {records.length + antFiles.length > 0 && (
        <label className="all">
          <input
            ref={allRef}
            checked={allChosen}
            disabled={running || choosableCount === 0}
            onChange={toggleAll}
            type="checkbox"
          />
          Select all
        </label>
      )}
      <ul aria-label="Files in the OS snapshot" className="list">
        {records.length + antFiles.length === 0 && (
          <li className="empty">The list backed up holds no file.</li>
        )}
        {records.map((record) => {
          const { path, size, uploadedAt } = record;
          const name = basename(path);
          const folder = dirname(path);
          const row = rows.get(path);
          const here = isInOs(record);
          const problem = problems.get(path);
          const allowed = !here && !row && !problem;
          const busy =
            running ||
            row?.state === "downloading" ||
            row?.state === "restoring";

          return (
            <li key={path} className="file" data-path={path}>
              <input
                aria-label={`Include ${name}`}
                checked={allowed && !unchecked.has(path)}
                disabled={running || !allowed}
                onChange={() => toggle(path)}
                type="checkbox"
              />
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
                {(row || here || problem) && (
                  <p
                    className={`status${row?.state === "failed" || (!row && problem) ? " failed" : ""}`}
                  >
                    {row ? rowText(row) : (problem ?? IN_OS_TEXT)}
                    {row?.state === "downloading" && row.total ? (
                      <progress
                        aria-label={`Downloading ${name}`}
                        max={row.total}
                        value={row.loaded ?? 0}
                      />
                    ) : undefined}
                  </p>
                )}
              </div>
              <span className="when">{dateText(uploadedAt)}</span>
              {isPrivateUpload(record) ? (
                <span
                  className="address"
                  title="A private file: read by its DataMap, which is shown nowhere"
                >
                  {PRIVATE_UPLOAD_WORD}
                </span>
              ) : (
                <span className="address" title={record.address}>
                  {`${record.address.slice(0, 6)}…${record.address.slice(-4)}`}
                </span>
              )}
              <span className="size">{getFormattedSize(size)}</span>
              <button
                aria-label={`Download ${name}`}
                disabled={
                  busy ||
                  row?.state === "here" ||
                  (row?.state === "restored" && !row.antPath) ||
                  Boolean(problem)
                }
                onClick={() => {
                  download(record);
                }}
                type="button"
              >
                Download
              </button>
            </li>
          );
        })}
        {antFiles.map(({ bytes, path }) => {
          const name = basename(path);
          const folder = dirname(path);
          const row = antRows.get(path);
          const problem = antProblems.get(path);
          const allowed = !row && !problem;

          return (
            <li key={`ant:${path}`} className="file" data-path={path}>
              <input
                aria-label={`Include ${name}`}
                checked={allowed && !uncheckedAnts.has(path)}
                disabled={running || !allowed}
                onChange={() => toggleAnt(path)}
                type="checkbox"
              />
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
                {(row || problem) && (
                  <p
                    className={`status${row?.state === "failed" || (!row && problem) ? " failed" : ""}`}
                  >
                    {row?.state === "here"
                      ? ANT_HERE_TEXT
                      : row
                        ? rowText(row)
                        : problem}
                  </p>
                )}
              </div>
              <span className="when" />
              <span className="address" title={ANT_KEY_TITLE}>
                {ANT_KEY_WORD}
              </span>
              <span className="size">{getFormattedSize(bytes.length)}</span>
              <span />
            </li>
          );
        })}
      </ul>
      <footer>
        {ended && !running && <p className="ended">{ended}</p>}
        <div className="bar">
          <p role="status">{`${filesText(chosenCount)} chosen`}</p>
          <StyledButton
            disabled={running || chosenCount === 0}
            onClick={() => {
              restoreChosen();
            }}
            type="button"
          >
            {RESTORE_SELECTED_LABEL}
          </StyledButton>
        </div>
      </footer>
    </StyledRestoreFiles>
  );
};

export default memo(RestoreFiles);
