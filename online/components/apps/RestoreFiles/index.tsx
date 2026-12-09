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
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import SavedAppRow from "components/apps/RestoreFiles/SavedAppRow";
import StyledRestoreFiles from "components/apps/RestoreFiles/StyledRestoreFiles";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledButton from "components/system/Dialogs/StyledButton";
import { getTypeIcon } from "components/system/Files/FileEntry/functions";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import Icon from "styles/common/Icon";
import {
  addCatalogBack,
  appRestoreOutcomes,
  askReinstall,
  type CatalogBack,
  isCatalogHere,
  serverAppRestoreOutcomes,
  subscribeAppRestore,
} from "utils/apps/appRestore";
import { type SavedApp, type SavedCatalog } from "utils/apps/appSnapshot";
import {
  serverSyncSnapshot,
  subscribeSync,
  type SyncRecord,
  syncSnapshot,
} from "utils/apps/fileSync";
import { subscribeFollowedCatalogs } from "utils/apps/followedCatalogs";
import { subscribeImportedCatalogs } from "utils/apps/importedCatalogs";
import {
  APPS_CHANGED_EVENT,
  type InstalledApp,
  listInstalledApps,
} from "utils/apps/packStore";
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
const APP_CATALOG_ICON = "/System/Icons/wapm.webp";
export const CATALOG_TEXT = "App catalog, for the App Store";
export const LASTING_CATALOG_TEXT =
  "App catalog, for the App Store, followed at its lasting address";
export const CATALOG_HERE_TEXT = "In the App Store already.";
export const CATALOG_ADDED_TEXT = "Added to the App Store.";
const ADDING_TEXT = "Adding…";

type CatalogRow = { state: "restoring" } | CatalogBack;

export const catalogRowText = (row: CatalogRow): string => {
  switch (row.state) {
    case "added":
      return CATALOG_ADDED_TEXT;
    case "failed":
      return row.text;
    case "here":
      return CATALOG_HERE_TEXT;
    default:
      return ADDING_TEXT;
  }
};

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

const endText = (
  rows: readonly RestoredEntry[],
  catalogs: readonly CatalogBack[] = []
): string => {
  const count = (state: RestoredEntry["state"]): number =>
    rows.filter((row) => row.state === state).length;
  const kept = rows.filter((row) => row.state === "restored" && row.antPath);
  const added = catalogs.filter(({ state }) => state === "added").length;
  const parts = [
    [count("restored") - kept.length, "downloaded"],
    [
      kept.length,
      kept.length === 1 ? "back as an Autonomi file" : "back as Autonomi files",
    ],
    [
      added,
      added === 1
        ? "app catalog added to the App Store"
        : "app catalogs added to the App Store",
    ],
    [
      count("here") + catalogs.filter(({ state }) => state === "here").length,
      "here already",
    ],
    [count("beside"), "saved beside another file"],
    [
      count("failed") +
        catalogs.filter(({ state }) => state === "failed").length,
      "failed",
    ],
  ] as const;

  return `${parts
    .filter(([number]) => number > 0)
    .map(([number, what]) => `${number} ${what}`)
    .join(", ")}.`;
};

const filesText = (count: number): string =>
  `${count} ${count === 1 ? "file" : "files"}`;

const contentsText = (files: number, catalogs = 0, apps = 0): string => {
  const parts = [
    filesText(files),
    catalogs > 0 &&
      `${catalogs} ${catalogs === 1 ? "app catalog" : "app catalogs"}`,
    apps > 0 && `${apps} ${apps === 1 ? "app" : "apps"}`,
  ].filter((part): part is string => typeof part === "string");

  return parts.length > 1
    ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) as string}`
    : parts[0];
};

const shortAddress = (address: string): string =>
  `${address.slice(0, 6)}…${address.slice(-4)}`;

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
  const [uncheckedCatalogs, setUncheckedCatalogs] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const [catalogRows, setCatalogRows] = useState<
    ReadonlyMap<string, CatalogRow>
  >(() => new Map());
  const [catalogsHere, setCatalogsHere] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [installed, setInstalled] = useState<ReadonlyMap<string, InstalledApp>>(
    () => new Map()
  );
  const appOutcomes = useSyncExternalStore(
    subscribeAppRestore,
    appRestoreOutcomes,
    serverAppRestoreOutcomes
  );
  const openAppStore = useOpenAppStore();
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
  const catalogs = useMemo<readonly SavedCatalog[]>(
    () => list?.catalogs ?? [],
    [list]
  );
  const apps = useMemo<readonly SavedApp[]>(() => list?.apps ?? [], [list]);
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
  const choosableCatalogs = useMemo(
    () =>
      catalogs.filter(
        ({ address }) => !catalogsHere.has(address) && !catalogRows.has(address)
      ),
    [catalogRows, catalogs, catalogsHere]
  );
  const chosenCatalogs = useMemo(
    () =>
      choosableCatalogs.filter(
        ({ address }) => !uncheckedCatalogs.has(address)
      ),
    [choosableCatalogs, uncheckedCatalogs]
  );
  const chosenCount = chosen.length + chosenAnts.length + chosenCatalogs.length;
  const choosableCount =
    choosable.length + choosableAnts.length + choosableCatalogs.length;
  const allChosen = chosenCount > 0 && chosenCount === choosableCount;

  useEffect((): (() => void) | undefined => {
    if (catalogs.length === 0) return undefined;

    const read = (): void =>
      setCatalogsHere(
        new Set(
          catalogs
            .filter((catalog) => isCatalogHere(catalog))
            .map(({ address }) => address)
        )
      );
    const stopImported = subscribeImportedCatalogs(read);
    const stopFollowed = subscribeFollowedCatalogs(read);

    read();

    return () => {
      stopImported();
      stopFollowed();
    };
  }, [catalogs]);

  useEffect((): (() => void) | undefined => {
    if (apps.length === 0) return undefined;

    let live = true;
    const read = (): void => {
      listInstalledApps()
        .then((found) => {
          if (live) {
            setInstalled(new Map(found.map((app) => [app.identity, app])));
          }
        })
        .catch(() => {
          // empty
        });
    };

    read();
    window.addEventListener(APPS_CHANGED_EVENT, read);

    return () => {
      live = false;
      window.removeEventListener(APPS_CHANGED_EVENT, read);
    };
  }, [apps.length]);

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
  const setCatalogRow = useCallback(
    (address: string, row: CatalogRow): void => {
      if (mountedRef.current) {
        setCatalogRows((before) => new Map(before).set(address, row));
      }
    },
    []
  );
  const toggleCatalog = useCallback(
    (address: string): void =>
      setUncheckedCatalogs((left) => {
        const next = new Set(left);

        if (!next.delete(address)) next.add(address);

        return next;
      }),
    []
  );
  const reinstall = useCallback(
    (app: SavedApp): void => {
      askReinstall(app);
      openAppStore({ reinstall: app.id });
    },
    [openAppStore]
  );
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
    setUncheckedCatalogs(
      allChosen
        ? new Set(choosableCatalogs.map(({ address }) => address))
        : new Set()
    );
  }, [allChosen, choosable, choosableAnts, choosableCatalogs]);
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
    const catalogsDone: CatalogBack[] = [];

    for (const catalog of chosenCatalogs) {
      if (controller.signal.aborted) break;

      setCatalogRow(catalog.address, { state: "restoring" });

      // eslint-disable-next-line no-await-in-loop
      const back = await addCatalogBack(catalog, fs);

      catalogsDone.push(back);
      setCatalogRow(catalog.address, back);
    }

    if (restoringRef.current === controller) restoringRef.current = undefined;
    if (mountedRef.current) {
      setEnded(endText(done, catalogsDone));
      setRunning(false);
    }
  }, [
    chosen,
    chosenAnts,
    chosenCatalogs,
    chosenCount,
    fs,
    running,
    setAntRow,
    setCatalogRow,
    setRow,
  ]);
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
            ? `OS snapshot saved with ${shortenAddress(list.wallet)} on ${dateText(list.savedAt)}: ${contentsText(records.length + antFiles.length, catalogs.length, apps.length)}.`
            : `Files of the OS snapshot “${list.title ?? "OS snapshot"}”${list.savedAt ? ` of ${dateText(list.savedAt)}` : ""}: ${filesText(records.length)}.`}
        </p>
      </header>
      {records.length + antFiles.length + catalogs.length > 0 && (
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
        {catalogs.map(({ address, lasting, title }) => {
          const row = catalogRows.get(address);
          const here = !row && catalogsHere.has(address);
          const allowed = !row && !here;

          return (
            <li
              key={`catalog:${address}`}
              className="file"
              data-path={`catalog:${address}`}
            >
              <input
                aria-label={`Include ${title}`}
                checked={allowed && !uncheckedCatalogs.has(address)}
                disabled={running || !allowed}
                onChange={() => toggleCatalog(address)}
                type="checkbox"
              />
              <Icon imgSize={32} src={APP_CATALOG_ICON} singleSrc />
              <div className="what">
                <span className="name" title={title}>
                  {title}
                </span>
                <span className="folder">
                  {lasting ? LASTING_CATALOG_TEXT : CATALOG_TEXT}
                </span>
                {(row || here) && (
                  <p
                    className={`status${row?.state === "failed" ? " failed" : ""}`}
                  >
                    {row ? catalogRowText(row) : CATALOG_HERE_TEXT}
                  </p>
                )}
              </div>
              <span className="when" />
              <span className="address" title={address}>
                {shortAddress(address)}
              </span>
              <span className="size" />
              <span />
            </li>
          );
        })}
        {apps.map((app) => (
          <SavedAppRow
            key={`app:${app.id}`}
            app={app}
            fs={fs}
            installed={installed.get(app.id)}
            onReinstall={reinstall}
            outcome={appOutcomes.get(app.id)}
            savedAt={list.savedAt}
          />
        ))}
      </ul>
      <footer>
        {ended && !running && <p className="ended">{ended}</p>}
        <div className="bar">
          <p role="status">
            {`${contentsText(chosen.length + chosenAnts.length, chosenCatalogs.length)} chosen`}
          </p>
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
