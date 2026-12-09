import { basename, dirname, join } from "path";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type ListedCatalog } from "components/apps/AppStore/AppList";
import {
  catalogSourcePlan,
  fetchCatalogBytes,
  fetchCatalogPack,
} from "components/apps/AppStore/catalogSource";
import {
  autoAcceptNotice,
  type CatalogEntry,
  catalogOwnerKeysFrom,
  changeDoneText,
  DEFAULT_APP_ICON,
  displayText,
  failureNotice,
  formatStorageSize,
  type ImportedCounts,
  importedEntries,
  initialGrants,
  type InstallChange,
  installChange,
  type InstalledAppLike,
  installedNotice,
  isListedPack,
  isUnpublished,
  mergeCatalog,
  offersOwnerRelease,
  PACKS_INDEX_URL,
  parseCatalog,
  type StoreApp,
  withRequiredGrants,
} from "components/apps/AppStore/functions";
import {
  type UpdateAllProgress,
  updateAllQueue,
  updateAllSummary,
  updateFailureText,
  type UpdateOutcome,
  type UpdateStep,
} from "components/apps/AppStore/updateAll";
import useShortcuts, {
  shortcutFolderOf,
} from "components/apps/AppStore/useShortcuts";
import {
  copyCatalogLink,
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  useCatalogAddresses,
} from "components/apps/AutonomiBrowser/catalogLinks";
import {
  catalogFileName,
  parseCatalogText,
} from "components/apps/CatalogCrafter/kinds";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { saveCopy } from "components/system/Files/FileEntry/autonomiFileActions";
import { useFileSystemActions } from "contexts/fileSystem";
import { getProcesses, useProcessesActions } from "contexts/process";
import processDirectory from "contexts/process/directory";
import {
  type CatalogApp,
  MAX_APP_CATALOG_BYTES,
  parseAppCatalog,
} from "utils/apps/appCatalog";
import {
  fullSentence,
  INSTALLED_MEANWHILE_TEXT,
  noteAppRestore,
  putBackApp,
  reinstallProblem,
  reinstallRequestOf,
} from "utils/apps/appRestore";
import { type SavedApp } from "utils/apps/appSnapshot";
import { getAppStorageSize } from "utils/apps/appStorage";
import {
  type AutonomiDownloadOptions,
  type AutonomiProgress,
  downloadFromAutonomi,
  invalidAutonomiAddressError,
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";
import { measureAppDataFolder } from "utils/apps/bridgeHost";
import { appDataFolder } from "utils/apps/fileHandles";
import { isGrantableFolder } from "utils/apps/folderGrants";
import {
  checkFollowedCatalog,
  followCatalog,
  followedCatalogs,
  RECHECK_ON_OPEN_MS,
  serverFollowedCatalogs,
  subscribeFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import {
  addImportedCatalog,
  type CatalogOrigin,
  type ImportedCatalog,
  importedCatalogs,
  originKey,
  removeImportedCatalog,
  subscribeImportedCatalogs,
} from "utils/apps/importedCatalogs";
import { type PointerState, readPointerState } from "utils/apps/listPointer";
import {
  type AutoAcceptKey,
  type Grants,
  isNewerVersion,
  isOrderedVersion,
  newPermissions,
  storageQuota,
} from "utils/apps/manifest";
import {
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
  clearAppData,
  forgetFolder as forgetGrantedFolder,
  getInstalledApp,
  grantFolder,
  type InspectedPack,
  inspectPack,
  type InstalledApp,
  installPackFromBytes,
  listInstalledApps,
  replaceFolder,
  setAutoAccept,
  setGrants,
  setStorageLimit,
  uninstallApp,
} from "utils/apps/packStore";
import { processIdFor } from "utils/apps/registry";
import {
  isBuiltInApp,
  isShippedAppId,
  setCatalogOwnerKeys,
} from "utils/apps/registryState";
import {
  effectiveStorageLimit,
  readBrowserFreeSpace,
  storageLimitBounds,
} from "utils/apps/storageLimit";
import { MAX_PACK_BYTES, sha256Hex } from "utils/apps/zip";
import { withBasePath } from "utils/basePath";
import { PROCESS_DELIMITER, START_MENU_PATH } from "utils/constants";

export type StoreView =
  | { id: string; kind: "details" }
  | { id: string; kind: "install" }
  | {
      id: string;
      kind: "installed";
      noShortcut?: boolean;
      shortcutFolder?: string;
    }
  | { kind: "address" }
  | { kind: "list" };

export type DownloadState = {
  name?: string;
  progress: AutonomiProgress;
};

export type PendingPack = InspectedPack & {
  address?: string;
  bytes: Uint8Array;
  fileName?: string;
  imported?: { catalog: string; catalogTitle: string };
  restore?: SavedApp;
};

export type NetworkCatalog = {
  address: string;
  bytes: Uint8Array;
  served?: PointerState;
};

export type OfferedCatalog = {
  apps: CatalogApp[];
  network?: NetworkCatalog;
  origin: CatalogOrigin;
  shown: ListedCatalog;
  text: string;
};

export type OfferFailure = { address: string; text: string };

export type StorageUsage =
  | {
      complete: boolean;
      free?: number;
      identity: string;
      limit: number;
      measured: true;
      used: number;
    }
  | { identity: string; measured: false };

export type AppStoreActions = {
  acceptOfferedCatalog: () => Promise<void>;
  acceptPending: (grants: Grants) => Promise<void>;
  acceptUpdateAll: (grants: Grants) => void;
  addCatalogFromAddress: (address: string) => Promise<boolean>;
  addCatalogFromFile: () => Promise<void>;
  cancelDownload: () => void;
  cancelUpdateAll: () => void;
  changeAutoAccept: (
    app: StoreApp,
    key: AutoAcceptKey,
    on: boolean
  ) => Promise<void>;
  changeGrants: (app: StoreApp, grants: Grants) => Promise<void>;
  changeStorageLimit: (
    app: StoreApp,
    limit: number | undefined
  ) => Promise<void>;
  chooseFolder: (app: StoreApp, from?: string) => Promise<void>;
  clearData: (app: StoreApp) => Promise<void>;
  denyPending: () => void;
  dismissNotice: () => void;
  dismissOfferedCatalog: () => void;
  dismissOfferFailure: () => void;
  forgetFolder: (app: StoreApp, folder: string) => Promise<void>;
  install: (app: StoreApp, grants: Grants) => Promise<void>;
  installFromAddress: (address: string) => Promise<void>;
  installFromFile: (file: File) => Promise<void>;
  offerCatalog: (path: string) => Promise<void>;
  offerCatalogAt: (address: string) => Promise<void>;
  openApp: (app: StoreApp) => void;
  refresh: () => Promise<void>;
  reinstallFromSnapshot: (id: string) => Promise<void>;
  removeCatalog: (key: string) => void;
  reviewImported: (app: StoreApp) => Promise<void>;
  setView: (view: StoreView) => void;
  shareCatalog: (key: string) => void;
  skipUpdateAll: () => void;
  uninstall: (app: StoreApp) => Promise<void>;
  update: (app: StoreApp) => Promise<void>;
  updateAll: () => Promise<void>;
};

export type AppStoreState = {
  apps: StoreApp[];
  busy: boolean;
  catalogError?: string;
  download?: DownloadState;
  importedCatalogs: ListedCatalog[];
  importedWaiting: boolean;
  loading: boolean;
  notice?: string;
  offeredCatalog?: OfferedCatalog;
  offeredListing?: { counts?: ImportedCounts; replaces: boolean };
  offerFailure?: OfferFailure;
  pending?: PendingPack;
  pendingApp?: StoreApp;
  pendingListed: boolean;
  selected?: StoreApp;
  updateAllProgress?: UpdateAllProgress;
  usage?: StorageUsage;
  view: StoreView;
};

const LIST_VIEW: StoreView = { kind: "list" };
const CATALOG_ERROR = "The list of available apps could not be loaded.";
const CANCELLED_NOTICE = "The download was cancelled.";
const ADDRESS_FAILURE = "The app at that address cannot be installed";
const FILE_FAILURE = "The app in that file cannot be installed";
const CATALOG_FAILURE = "The app catalog could not be added";
const CATALOGS_FOLDER = "/Users/Public/Documents/Catalogs";

const asClause = (sentence: string): string =>
  `${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}`;

const appCount = (count: number): string =>
  `${count} ${count === 1 ? "app" : "apps"}`;

const notesText = (notes: unknown[]): string => {
  const said = notes.filter((note): note is string => typeof note === "string");

  return said.length > 0 ? ` (${said.join("; ")})` : "";
};

const shortAddress = (address: string): string =>
  `${address.slice(0, 8)}…${address.slice(-8)}`;

export const offerFailureText = (address: string, error: unknown): string => {
  const reason =
    displayText(error instanceof Error ? error.message : "", 200) ||
    "Unknown error";
  const sentence = `${reason.charAt(0).toUpperCase()}${reason.slice(1)}`;

  return `The app catalog at ${shortAddress(address)} could not be read. ${/[!.?]$/.test(sentence) ? sentence : `${sentence}.`}`;
};

export const alreadyFollowedText = (title: string): string =>
  `“${displayText(title, 80) || "App catalog"}” is in the App Store already, followed at its lasting address: its newer versions come by themselves.`;

const listedCatalog = (
  { apps, key, origin, skipped, title }: ImportedCatalog,
  counts?: ImportedCounts,
  address?: string
): ListedCatalog => ({
  ...(address && { address }),
  ...(counts && { counts }),
  kept: apps.length,
  key,
  origin:
    "address" in origin
      ? `Autonomi ${shortAddress(origin.address)}`
      : origin.path,
  skipped,
  title,
});
const MAX_FILE_NAME_LENGTH = 255;

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === "AbortError";

type DownloadLimits = Pick<
  AutonomiDownloadOptions,
  "connectTimeoutMs" | "maxBytes" | "timeoutMs"
>;

type FinishedInstall = {
  change?: InstallChange;
  icon: string;
  installedApp: InstalledApp;
  name: string;
};

type HoldDecision = "skip" | { grants: Grants };

const useAppStore = (): AppStoreActions & AppStoreState => {
  const { closeWithTransition, open } = useProcessesActions();
  const {
    deletePath,
    exists,
    mkdirRecursive,
    readdir,
    readFile,
    stat,
    updateFolder,
    writeFile,
  } = useFileSystemActions();
  const { removeShortcuts, writeShortcut } = useShortcuts();
  const pickFile = useFilePicker();
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [installed, setInstalled] = useState<InstalledApp[]>([]);
  const [catalogError, setCatalogError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [view, setView] = useState<StoreView>(LIST_VIEW);
  const [download, setDownload] = useState<DownloadState>();
  const [pending, setPending] = useState<PendingPack>();
  const [usage, setUsage] = useState<StorageUsage>();
  const [kept, setKept] = useState<ImportedCatalog[]>(() => importedCatalogs());
  const [offeredCatalog, setOfferedCatalog] = useState<OfferedCatalog>();
  const [offerFailure, setOfferFailure] = useState<OfferFailure>();
  const [osIds, setOsIds] = useState<ReadonlySet<string>>();
  const [installedRead, setInstalledRead] = useState(false);
  const installedRef = useRef<InstalledApp[]>([]);
  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const downloadRef = useRef<AbortController>(undefined);
  const [updateAllProgress, setUpdateAllProgress] =
    useState<UpdateAllProgress>();
  const batchRef = useRef<{ cancelled: boolean }>(undefined);
  const holdRef = useRef<{ resolve: (decision: HoldDecision) => void }>(
    undefined
  );
  const isTaken = useCallback(
    (id: string): boolean =>
      osIds === undefined || osIds.has(id) || isShippedAppId(id),
    [osIds]
  );
  const listingKnown = osIds !== undefined && installedRead;
  const imported = useMemo(
    (): ReturnType<typeof importedEntries> =>
      listingKnown
        ? importedEntries(kept, isTaken, installed)
        : { counts: {}, entries: [] },
    [installed, isTaken, kept, listingKnown]
  );
  const addressFs = useMemo(() => ({ readFile, stat }), [readFile, stat]);
  const keptPaths = useMemo(
    () => kept.flatMap(({ origin }) => ("path" in origin ? [origin.path] : [])),
    [kept]
  );
  const fileAddresses = useCatalogAddresses(addressFs, keptPaths);
  const listedCatalogs = useMemo(
    () =>
      kept.map((catalogKept) =>
        listedCatalog(
          catalogKept,
          imported.counts[catalogKept.key],
          "address" in catalogKept.origin
            ? catalogKept.origin.address
            : fileAddresses.get(catalogKept.origin.path)
        )
      ),
    [fileAddresses, imported.counts, kept]
  );
  const offered = useMemo(():
    { counts?: ImportedCounts; replaces: boolean } | undefined => {
    if (!offeredCatalog) return undefined;

    const { apps: offeredApps, origin, shown } = offeredCatalog;
    const at = kept.findIndex(({ key }) => key === shown.key);
    const asKept: ImportedCatalog = {
      addedAt: at === -1 ? Number.MAX_SAFE_INTEGER : kept[at].addedAt,
      apps: offeredApps,
      key: shown.key,
      origin,
      skipped: shown.skipped,
      title: shown.title,
    };
    const withOffered =
      at === -1
        ? [...kept, asKept]
        : kept.map((catalogKept, index) =>
            index === at ? asKept : catalogKept
          );

    return {
      ...(listingKnown && {
        counts: importedEntries(withOffered, isTaken, installed).counts[
          shown.key
        ],
      }),
      replaces: at !== -1,
    };
  }, [installed, isTaken, kept, listingKnown, offeredCatalog]);
  const listingRef = useRef({ installed, isTaken, known: listingKnown });

  listingRef.current = { installed, isTaken, known: listingKnown };
  installedRef.current = installed;
  const apps = useMemo(
    () => mergeCatalog([...catalog, ...imported.entries], installed),
    [catalog, imported.entries, installed]
  );
  const selected = useMemo(
    () => ("id" in view ? apps.find(({ id }) => id === view.id) : undefined),
    [apps, view]
  );
  const pendingApp = useMemo((): StoreApp | undefined => {
    if (!pending) return undefined;

    const { manifest, size } = pending;
    const installedApp = installed.find(
      (app) => app.manifest.id === manifest.id
    );

    return {
      icon: DEFAULT_APP_ICON,
      id: manifest.id,
      installed: installedApp,
      name: manifest.name,
      publisher: manifest.publisher,
      size,
      state: installedApp ? "update" : "install",
      version: manifest.version,
    };
  }, [installed, pending]);
  const pendingListed = useMemo(
    () =>
      pending !== undefined &&
      isListedPack(catalog, {
        id: pending.manifest.id,
        publisherKey: pending.publisherKey,
      }),
    [catalog, pending]
  );
  const refreshInstalled = useCallback(async (): Promise<InstalledApp[]> => {
    try {
      const installedApps = await listInstalledApps();

      if (mountedRef.current) {
        setInstalled(installedApps);
        setInstalledRead(true);
      }

      return installedApps;
    } catch (error) {
      if (mountedRef.current) {
        setNotice(failureNotice("Installed apps could not be read", error));
      }

      return installedRef.current;
    }
  }, []);
  const loadCatalog = useCallback(async (): Promise<void> => {
    let entries: CatalogEntry[] = [];
    let failed = false;

    try {
      const response = await fetch(withBasePath(PACKS_INDEX_URL), {
        cache: "no-cache",
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const json: unknown = await response.json();

      if (!Array.isArray(json)) throw new Error("not a list of apps");

      entries = parseCatalog(json);
      if (mountedRef.current) {
        setOsIds(
          new Set(
            json.flatMap((entry: unknown) =>
              typeof entry === "object" &&
              entry !== null &&
              typeof (entry as { id?: unknown }).id === "string"
                ? [(entry as { id: string }).id]
                : []
            )
          )
        );
      }
      setCatalogOwnerKeys(catalogOwnerKeysFrom(json));
    } catch {
      failed = true;
    }

    if (mountedRef.current) {
      setCatalog(entries);
      setCatalogError(failed ? CATALOG_ERROR : undefined);
    }
  }, []);
  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    await Promise.all([loadCatalog(), refreshInstalled()]);
    if (mountedRef.current) setLoading(false);
  }, [loadCatalog, refreshInstalled]);
  const occupy = useCallback(async <T>(task: () => Promise<T>): Promise<T> => {
    busyRef.current = true;
    setBusy(true);

    try {
      return await task();
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }, []);
  const run = useCallback(
    async (
      failure: string,
      task: () => Promise<string | void>
    ): Promise<void> => {
      if (busyRef.current || batchRef.current) return;

      setNotice(undefined);

      try {
        const result = await occupy(task);

        if (mountedRef.current && typeof result === "string") {
          setNotice(result);
        }
      } catch (error) {
        if (mountedRef.current) {
          setNotice(
            isAbortError(error)
              ? CANCELLED_NOTICE
              : failureNotice(failure, error)
          );
        }
      }
    },
    [occupy]
  );
  const fetchFromAutonomi = useCallback(
    async (
      address: string,
      name?: string,
      limits: DownloadLimits = {}
    ): Promise<Uint8Array> => {
      const controller = new AbortController();

      downloadRef.current?.abort();
      downloadRef.current = controller;
      setDownload({ name, progress: { phase: "connecting" } });

      try {
        return await downloadFromAutonomi(address, {
          ...limits,
          onProgress: (progress) => {
            if (mountedRef.current && downloadRef.current === controller) {
              setDownload({ name, progress });
            }
          },
          signal: controller.signal,
        });
      } finally {
        if (downloadRef.current === controller) {
          downloadRef.current = undefined;
          if (mountedRef.current) setDownload(undefined);
        }
      }
    },
    []
  );
  const cancelDownload = useCallback(
    (): void => downloadRef.current?.abort(),
    []
  );
  const settleInstall = useCallback(
    async (
      icon: string,
      installedApp: InstalledApp
    ): Promise<string | undefined> => {
      await refreshInstalled();

      const folder = shortcutFolderOf(installedApp);

      return writeShortcut({
        ...(folder && { folder }),
        icon,
        id: installedApp.identity,
        name: installedApp.manifest.name,
        pid: processIdFor(installedApp.identity),
        publisher: installedApp.manifest.publisher,
      });
    },
    [refreshInstalled, writeShortcut]
  );
  const finishInstall = useCallback(
    async ({
      change,
      icon,
      installedApp,
      name,
    }: FinishedInstall): Promise<string | undefined> => {
      const { identity: id } = installedApp;
      const shortcut = await settleInstall(icon, installedApp);
      const folder = shortcut && dirname(shortcut);

      if (mountedRef.current) {
        setView(
          change
            ? { id, kind: "details" }
            : {
                id,
                kind: "installed",
                noShortcut: !shortcut,
                ...(folder &&
                  folder !== START_MENU_PATH && {
                    shortcutFolder: basename(folder),
                  }),
              }
        );
      }

      return installedNotice(
        name,
        installedApp.version,
        change,
        shortcut !== undefined
      );
    },
    [settleInstall]
  );
  const storeCatalogPack = useCallback(
    async (app: StoreApp, grants: Grants): Promise<InstalledApp> => {
      const entry = app.catalog;

      if (!entry) throw new Error("not in the catalog");
      if (entry.imported) throw new Error("listed by a catalog you added");

      const { bytes, options } = await fetchCatalogBytes(
        entry,
        catalogSourcePlan(entry, {
          builtIn: isBuiltInApp(entry.id),
          pinnedKey: app.installed?.publisherKey,
        }),
        {
          download: (address, limits) =>
            fetchFromAutonomi(address, app.name, limits),
          fetchLocal: (pack) => fetchCatalogPack(pack),
        }
      );

      return installPackFromBytes(bytes, {
        ...options,
        expectedIdentity: entry.id,
        grants: withRequiredGrants(entry.manifest, grants),
      });
    },
    [fetchFromAutonomi]
  );
  const install = useCallback(
    (app: StoreApp, grants: Grants): Promise<void> =>
      run(`${app.name} could not be installed`, async () => {
        const { catalog: entry, installed: before } = app;
        const installedApp = await storeCatalogPack(app, grants);

        return finishInstall({
          change:
            before &&
            installChange(
              before.version,
              installedApp.version,
              entry !== undefined && offersOwnerRelease(entry, before)
            ),
          icon: app.icon,
          installedApp,
          name: app.name,
        });
      }),
    [finishInstall, run, storeCatalogPack]
  );
  const reinstallFromSnapshot = useCallback(
    (id: string): Promise<void> => {
      const saved = reinstallRequestOf(id);
      const name = displayText(saved?.name) || "The app";

      return run(`${name} could not be reinstalled`, async () => {
        try {
          if (!saved?.address) {
            throw new Error(
              "the OS snapshot gives no address to install it from"
            );
          }

          const bytes = await fetchFromAutonomi(saved.address, saved.name);
          const inspected = await inspectPack(bytes);
          const problem = reinstallProblem(saved, inspected);

          if (problem) throw new Error(problem);
          if (mountedRef.current) {
            setPending({
              ...inspected,
              address: saved.address,
              bytes,
              restore: saved,
            });
            setView({ kind: "address" });
          }
        } catch (error) {
          noteAppRestore(id, {
            state: "failed",
            text: fullSentence(failureNotice("Not reinstalled", error)),
          });

          throw error;
        }
      });
    },
    [fetchFromAutonomi, run]
  );
  const installFromAddress = useCallback(
    (text: string): Promise<void> =>
      run(ADDRESS_FAILURE, async () => {
        const address = normalizeAutonomiAddress(text);

        if (!address) throw invalidAutonomiAddressError();

        const bytes = await fetchFromAutonomi(address);
        const inspected = await inspectPack(bytes);

        if (mountedRef.current) {
          setPending({ ...inspected, address, bytes });
          setView({ kind: "address" });
        }
      }),
    [fetchFromAutonomi, run]
  );
  const installFromFile = useCallback(
    (file: File): Promise<void> =>
      run(FILE_FAILURE, async () => {
        if (file.size === 0) throw new Error("the file is empty");
        if (file.size > MAX_PACK_BYTES) {
          throw new Error("the file is larger than a pack may be");
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        const inspected = await inspectPack(bytes);
        const fileName = file.name.slice(0, MAX_FILE_NAME_LENGTH);

        if (mountedRef.current) {
          setPending({ ...inspected, bytes, fileName });
          setView({ kind: "address" });
        }
      }),
    [run]
  );
  const reviewPack = useCallback(
    async (app: StoreApp): Promise<PendingPack> => {
      const entry = app.catalog;

      if (!entry?.imported || !entry.autonomi) {
        throw new Error("no catalog you added lists it");
      }
      if (listingRef.current.isTaken(entry.id)) {
        throw new Error(
          "the OS lists an app of this id itself, or has not read its own list of apps yet"
        );
      }

      let bytes: Uint8Array;

      try {
        bytes = await fetchFromAutonomi(entry.autonomi, app.name, {
          maxBytes:
            entry.size === undefined
              ? MAX_PACK_BYTES
              : Math.min(Math.max(1, entry.size), MAX_PACK_BYTES),
        });
      } catch (error) {
        if (
          entry.size !== undefined &&
          entry.size < MAX_PACK_BYTES &&
          isAutonomiDownloadError(error) &&
          error.reason === "too-large"
        ) {
          const { size } = error as { size?: unknown };

          throw new Error(
            typeof size === "number"
              ? `the pack at its address is ${size.toLocaleString("en-US")} bytes, not the ${entry.size.toLocaleString("en-US")} its catalog lists`
              : `the pack at its address is larger than the ${entry.size.toLocaleString("en-US")} bytes its catalog lists`,
            { cause: error }
          );
        }

        throw error;
      }

      if (entry.size !== undefined && bytes.length !== entry.size) {
        throw new Error(
          `the pack at its address is ${bytes.length.toLocaleString("en-US")} bytes, not the ${entry.size.toLocaleString("en-US")} its catalog lists`
        );
      }

      if (entry.sha256 && (await sha256Hex(bytes)) !== entry.sha256) {
        throw new Error(
          "the pack at its address is not the one its catalog lists (its SHA-256 differs)"
        );
      }

      const inspected = await inspectPack(bytes);

      if (inspected.manifest.id !== entry.id) {
        throw new Error(
          `the pack at its address is another app (${displayText(inspected.manifest.id, 64)}), not the one its catalog lists`
        );
      }
      if (entry.publicKey && inspected.publisherKey !== entry.publicKey) {
        throw new Error(
          "the pack is signed with another key than its catalog lists"
        );
      }
      if (inspected.manifest.version !== entry.version) {
        throw new Error(
          `the pack at its address is version ${displayText(inspected.manifest.version, 32)}, not the ${displayText(entry.version, 32)} its catalog lists`
        );
      }

      let current: InstalledApp | undefined;

      try {
        current = await getInstalledApp(entry.id);
      } catch (error) {
        throw new Error("the apps installed could not be read", {
          cause: error,
        });
      }
      if (
        current?.packHash !== app.installed?.packHash ||
        current?.version !== app.installed?.version ||
        current?.publisherKey !== app.installed?.publisherKey
      ) {
        await refreshInstalled();
      }

      if (current) {
        if (
          current.publisherKey &&
          inspected.publisherKey !== current.publisherKey
        ) {
          throw new Error(
            "the pack is signed with another key than the installed app, so it cannot update it"
          );
        }
        if (!isNewerVersion(inspected.manifest.version, current.version)) {
          const version = displayText(inspected.manifest.version, 32);
          const installedVersion = displayText(current.version, 32);

          throw new Error(
            isOrderedVersion(inspected.manifest.version) &&
              isOrderedVersion(current.version)
              ? `the pack is version ${version}, not newer than the installed ${installedVersion}`
              : `the pack is version ${version} and the installed app ${installedVersion}: only versions of whole numbers and dots, such as 1.2.0, can be told newer`
          );
        }
      }

      const pack: PendingPack = {
        ...inspected,
        address: entry.autonomi,
        bytes,
        imported: {
          catalog: entry.imported.catalog,
          catalogTitle: entry.imported.catalogTitle,
        },
      };

      if (mountedRef.current) {
        setPending(pack);
        setView({ kind: "address" });
      }

      return pack;
    },
    [fetchFromAutonomi, refreshInstalled]
  );
  const reviewImported = useCallback(
    (app: StoreApp): Promise<void> =>
      run(
        `${displayText(app.name) || "The app"} cannot be ${app.installed ? "updated" : "installed"}`,
        async () => {
          await reviewPack(app);
        }
      ),
    [reviewPack, run]
  );
  const keepCatalog = useCallback(
    (text: string, origin: CatalogOrigin, fallbackTitle: string): string => {
      const parsed = parseAppCatalog(text, fallbackTitle);

      if ("problem" in parsed) throw new Error(asClause(parsed.problem));

      const result = addImportedCatalog(parsed, origin);

      if ("problem" in result) throw new Error(asClause(result.problem));

      const { key, skipped, title } = result.catalog;
      const appsKept = result.catalog.apps.length;
      const keptNow = importedCatalogs();
      const {
        installed: installedNow,
        isTaken: taken,
        known,
      } = listingRef.current;
      const done = `${result.replaced ? "Updated" : "Added"} “${displayText(title, 80)}”`;
      const keptNotes = [
        skipped > 0 && `${skipped} more left out`,
        result.withoutIcons && "its apps' icons not kept, to make it fit",
      ];
      setKept(keptNow);

      if (!known) {
        return `${done}${notesText(keptNotes)}: ${appsKept === 1 ? "its app is" : `its ${appsKept} apps are`} listed under Imported apps once the OS has read its own list of apps and the apps installed, but for any the OS lists itself or that is installed already.`;
      }

      const counts = importedEntries(keptNow, taken, installedNow).counts[key];
      const listedNow = counts
        ? [
            (counts.listed > 0 || counts.updates === 0) &&
              `${appCount(counts.listed)} under Imported apps`,
            counts.updates > 0 &&
              (counts.updates === 1
                ? "1 update for an installed app"
                : `${counts.updates} updates for installed apps`),
          ]
            .filter((part): part is string => typeof part === "string")
            .join(" and ")
        : appCount(0);

      return `${done}: ${listedNow}${notesText([
        counts &&
          counts.installed > 0 &&
          `${counts.installed} installed already`,
        counts &&
          counts.hidden > 0 &&
          `${counts.hidden} hidden, as the OS lists ${counts.hidden === 1 ? "it" : "them"} itself`,
        counts &&
          counts.shadowed > 0 &&
          `${counts.shadowed} listed by a catalog added before`,
        ...keptNotes,
      ])}.`;
    },
    []
  );
  const readFromNetwork = useCallback(
    async (address: string): Promise<NetworkCatalog> => {
      let served: PointerState | undefined;

      try {
        served = await readPointerState(address);
      } catch {
        // empty
      }

      const bytes = await fetchFromAutonomi(
        served?.target ?? address,
        "the catalog",
        { maxBytes: MAX_APP_CATALOG_BYTES }
      );

      return { address, bytes, ...(served && { served }) };
    },
    [fetchFromAutonomi]
  );
  const keepFromNetwork = useCallback(
    async ({ address, bytes, served }: NetworkCatalog): Promise<string> => {
      const catalogText = Buffer.from(bytes).toString("utf8");

      if (!served) {
        return keepCatalog(
          catalogText,
          { address },
          `App catalog ${shortAddress(address)}`
        );
      }

      const parsed = parseCatalogText(catalogText);

      if ("problem" in parsed) throw new Error(asClause(parsed.problem));

      const name = await saveCopy(
        { exists, mkdirRecursive, readFile, stat, updateFolder, writeFile },
        CATALOGS_FOLDER,
        { address: served.target, name: catalogFileName(parsed.catalog) },
        bytes
      );

      if (!name) {
        throw new Error("the catalog could not be saved in Documents/Catalogs");
      }

      const path = join(CATALOGS_FOLDER, name);

      await followCatalog({
        bytes,
        catalog: parsed.catalog,
        path,
        pointer: address,
        state: served,
      });

      const addedText = keepCatalog(
        catalogText,
        { path },
        basename(path, ".json")
      );

      return `${addedText} It is followed at its lasting address: its newer versions come by themselves (the Catalog Crafter shows where it stands).`;
    },
    [
      exists,
      keepCatalog,
      mkdirRecursive,
      readFile,
      stat,
      updateFolder,
      writeFile,
    ]
  );
  const addCatalogFromAddress = useCallback(
    async (text: string): Promise<boolean> => {
      let added = false;

      await run(CATALOG_FAILURE, async () => {
        const address = normalizeAutonomiAddress(text);

        if (!address) throw invalidAutonomiAddressError();

        const addedText = await keepFromNetwork(await readFromNetwork(address));

        added = true;

        return addedText;
      });

      return added;
    },
    [keepFromNetwork, readFromNetwork, run]
  );
  const readCatalogFile = useCallback(
    async (path: string): Promise<string> => {
      const tooLarge = new Error(
        `the file is larger than ${MAX_APP_CATALOG_BYTES / 1024 ** 2} MB`
      );

      if ((await stat(path)).size > MAX_APP_CATALOG_BYTES) throw tooLarge;

      const data = await readFile(path);

      if (data.length > MAX_APP_CATALOG_BYTES) throw tooLarge;

      return data.toString("utf8");
    },
    [readFile, stat]
  );
  const followed = useSyncExternalStore(
    subscribeFollowedCatalogs,
    followedCatalogs,
    serverFollowedCatalogs
  );
  const writtenRef = useRef<ReadonlyMap<string, string>>(undefined);

  useEffect(() => {
    const seen = writtenRef.current;
    const written = new Map(
      followed.map((record) => [record.path, record.written])
    );

    writtenRef.current = written;

    for (const { origin, title } of importedCatalogs()) {
      const path = "path" in origin ? origin.path : undefined;
      const now = path ? written.get(path) : undefined;

      if (path && now && seen?.get(path) !== now) {
        readCatalogFile(path)
          .then((text) => {
            const parsed = parseAppCatalog(text, title);

            if (!("problem" in parsed) && mountedRef.current) {
              addImportedCatalog(parsed, origin);
              setKept(importedCatalogs());
            }
          })
          .catch(() => {
            // empty
          });
      }
    }
  }, [followed, readCatalogFile]);

  useEffect(() => {
    const paths = new Set(
      importedCatalogs().flatMap(({ origin }) =>
        "path" in origin ? [origin.path] : []
      )
    );

    for (const { checkedAt = 0, path } of followedCatalogs()) {
      if (paths.has(path) && Date.now() - checkedAt > RECHECK_ON_OPEN_MS) {
        checkFollowedCatalog(path).catch(() => {
          // empty
        });
      }
    }
  }, []);

  const addCatalogFromFile = useCallback(
    (): Promise<void> =>
      run(CATALOG_FAILURE, async () => {
        const [path] =
          (await pickFile({
            directory: CATALOGS_FOLDER,
            mode: "open",
            title: "Add an app catalog",
            types: [".json"],
          })) ?? [];

        return path
          ? keepCatalog(
              await readCatalogFile(path),
              { path },
              basename(path, ".json")
            )
          : undefined;
      }),
    [keepCatalog, pickFile, readCatalogFile, run]
  );
  const offerRequestRef = useRef(0);
  const offerCatalog = useCallback(
    async (path: string): Promise<void> => {
      offerRequestRef.current += 1;

      const request = offerRequestRef.current;
      const isLatest = (): boolean =>
        mountedRef.current && offerRequestRef.current === request;

      setOfferFailure(undefined);

      try {
        const text = await readCatalogFile(path);
        const parsed = parseAppCatalog(text, basename(path, ".json"));

        if ("problem" in parsed) throw new Error(asClause(parsed.problem));

        if (isLatest()) {
          setView(LIST_VIEW);
          setOfferedCatalog({
            apps: parsed.apps,
            origin: { path },
            shown: {
              kept: parsed.apps.length,
              key: originKey({ path }),
              origin: path,
              skipped: parsed.skipped,
              title: parsed.title,
            },
            text,
          });
        }
      } catch (error) {
        if (isLatest()) {
          setOfferedCatalog(undefined);
          setNotice(failureNotice(CATALOG_FAILURE, error));
        }
      }
    },
    [readCatalogFile]
  );
  const offerCatalogAt = useCallback(
    async (text: string): Promise<void> => {
      if (busyRef.current || batchRef.current) return;

      offerRequestRef.current += 1;

      const request = offerRequestRef.current;
      const isLatest = (): boolean =>
        mountedRef.current && offerRequestRef.current === request;
      const address = normalizeAutonomiAddress(text);

      setNotice(undefined);
      setOfferFailure(undefined);

      if (!address) {
        setOfferedCatalog(undefined);
        setNotice(
          failureNotice(CATALOG_FAILURE, invalidAutonomiAddressError())
        );
        return;
      }

      const following = followedCatalogs().find(
        (record) => record.pointer === address
      );
      const keptFollowing =
        following &&
        importedCatalogs().find(
          ({ origin }) => "path" in origin && origin.path === following.path
        );

      if (keptFollowing) {
        setOfferedCatalog(undefined);
        setNotice(alreadyFollowedText(keptFollowing.title));
        return;
      }

      try {
        const read = await occupy(() => readFromNetwork(address));
        const catalogText = Buffer.from(read.bytes).toString("utf8");
        const parsed = parseAppCatalog(
          catalogText,
          `App catalog ${shortAddress(address)}`
        );

        if ("problem" in parsed) throw new Error(parsed.problem);
        if (read.served) {
          const crafted = parseCatalogText(catalogText);

          if ("problem" in crafted) throw new Error(crafted.problem);
        }

        if (isLatest()) {
          setView(LIST_VIEW);
          setOfferedCatalog({
            apps: parsed.apps,
            network: read,
            origin: { address },
            shown: {
              kept: parsed.apps.length,
              key: originKey({ address }),
              origin: `Autonomi ${shortAddress(address)}`,
              skipped: parsed.skipped,
              title: parsed.title,
            },
            text: catalogText,
          });
        }
      } catch (error) {
        if (isLatest()) {
          setOfferedCatalog(undefined);
          if (isAbortError(error)) setNotice(CANCELLED_NOTICE);
          else {
            setOfferFailure({
              address,
              text: offerFailureText(address, error),
            });
          }
        }
      }
    },
    [occupy, readFromNetwork]
  );
  const acceptOfferedCatalog = useCallback(
    (): Promise<void> =>
      run(CATALOG_FAILURE, () => {
        const toAdd = offeredCatalog;

        setOfferedCatalog(undefined);

        if (toAdd?.network) return keepFromNetwork(toAdd.network);

        return Promise.resolve(
          toAdd && keepCatalog(toAdd.text, toAdd.origin, toAdd.shown.title)
        );
      }),
    [keepCatalog, keepFromNetwork, offeredCatalog, run]
  );
  const dismissOfferedCatalog = useCallback(
    (): void => setOfferedCatalog(undefined),
    []
  );
  const dismissOfferFailure = useCallback(
    (): void => setOfferFailure(undefined),
    []
  );
  const shareCatalog = useCallback(
    (key: string): void => {
      const shared = listedCatalogs.find((listed) => listed.key === key);

      if (!shared?.address) return;

      copyCatalogLink(shared.address, shared.title, "appstore")
        .then(() => {
          if (mountedRef.current) setNotice(LINK_COPIED_TEXT);
        })
        .catch(() => {
          if (mountedRef.current) setNotice(LINK_NOT_COPIED_TEXT);
        });
    },
    [listedCatalogs]
  );
  const removeCatalog = useCallback((key: string): void => {
    const removed = importedCatalogs().find(
      (catalogKept) => catalogKept.key === key
    );

    removeImportedCatalog(key);
    setKept(importedCatalogs());
    if (removed) {
      setNotice(
        `Removed “${displayText(removed.title, 80)}”. Its apps that are installed stay installed.`
      );
    }
  }, []);
  const storePending = useCallback(
    (
      {
        address,
        bytes,
        fileName,
        imported: fromCatalog,
        manifest,
        publisherKey,
      }: PendingPack,
      grants: Grants
    ): Promise<InstalledApp> =>
      installPackFromBytes(bytes, {
        expectedPublisherKey: publisherKey,
        grants: withRequiredGrants(manifest, grants),
        ...(fromCatalog && { newerThanInstalled: true }),
        ...(address === undefined
          ? { source: "file" as const, sourceRef: fileName }
          : { source: "autonomi" as const, sourceRef: address }),
      }),
    []
  );
  const acceptPending = useCallback(
    (grants: Grants): Promise<void> => {
      const before =
        pending &&
        installed.find(({ manifest }) => manifest.id === pending.manifest.id);
      const change =
        pending &&
        before &&
        installChange(before.version, pending.manifest.version);

      return run(
        `${displayText(pending?.manifest.name) || "The app"} could not be ${pending && change ? changeDoneText(change, pending.manifest.version) : "installed"}`,
        async () => {
          if (!pending) throw new Error("nothing to install");

          const { restore } = pending;
          const installedBefore =
            restore !== undefined &&
            (await listInstalledApps()
              .then((found) =>
                found.some(({ identity }) => identity === restore.id)
              )
              .catch(() => true));
          let installedApp: InstalledApp;

          try {
            installedApp = await storePending(pending, grants);
          } catch (error) {
            if (restore) {
              noteAppRestore(restore.id, {
                state: "failed",
                text: fullSentence(failureNotice("Not reinstalled", error)),
              });
            }

            throw error;
          }

          if (mountedRef.current) setPending(undefined);

          const installedText = await finishInstall({
            change:
              before && installChange(before.version, installedApp.version),
            icon: DEFAULT_APP_ICON,
            installedApp,
            name: pending.manifest.name,
          });

          if (!restore) return installedText;

          const back = installedBefore
            ? INSTALLED_MEANWHILE_TEXT
            : await putBackApp(restore, {
                exists,
                mkdirRecursive,
                readFile,
                updateFolder,
                writeFile,
              }).catch((error: unknown) =>
                fullSentence(
                  failureNotice(
                    "Its settings and data could not be put back",
                    error
                  )
                )
              );

          noteAppRestore(restore.id, {
            state: "back",
            text: `Reinstalled. ${back}`,
          });

          return `${displayText(pending.manifest.name) || "The app"} is back from your OS snapshot. ${back}`;
        }
      );
    },
    [
      exists,
      finishInstall,
      installed,
      mkdirRecursive,
      pending,
      readFile,
      run,
      storePending,
      updateFolder,
      writeFile,
    ]
  );
  const denyPending = useCallback((): void => {
    const id = pending?.manifest.id;

    if (pending?.restore) {
      noteAppRestore(pending.restore.id, { state: "denied" });
    }
    setPending(undefined);
    setView(
      id &&
        pending?.imported &&
        installed.some(({ manifest }) => manifest.id === id)
        ? { id, kind: "details" }
        : LIST_VIEW
    );
  }, [installed, pending]);
  const update = useCallback(
    async (app: StoreApp): Promise<void> => {
      const { catalog: entry, installed: current } = app;

      if (!entry || !current || isUnpublished(entry)) return;
      if (entry.imported) {
        await reviewImported(app);
        return;
      }

      if (
        newPermissions(current.manifest, entry.manifest).length === 0 &&
        entry.publicKey === current.publisherKey
      ) {
        await install(app, initialGrants(entry.manifest, current));
      } else {
        setView({ id: app.id, kind: "install" });
      }
    },
    [install, reviewImported]
  );
  const updateOne = useCallback(
    async (
      { app, hold }: UpdateStep,
      progress: (current: UpdateAllProgress["current"]) => void
    ): Promise<UpdateOutcome> => {
      const { catalog: entry, installed: current, name } = app;
      const updated = async (
        icon: string,
        installedApp: InstalledApp
      ): Promise<UpdateOutcome> =>
        (await settleInstall(icon, installedApp))
          ? { kind: "updated", name }
          : {
              kind: "updated",
              name,
              note: `${displayText(name) || "The app"} is updated, but no Start Menu entry could be added.`,
            };

      try {
        if (!entry || !current) throw new Error("not installed");
        if (hold === undefined) {
          return await occupy(async () =>
            updated(
              app.icon,
              await storeCatalogPack(
                app,
                initialGrants(entry.manifest, current)
              )
            )
          );
        }

        let pack: PendingPack | undefined;

        if (hold === "imported") {
          pack = await occupy(() => reviewPack(app));
        } else {
          setView({ id: app.id, kind: "install" });
        }
        progress({ hold, name });

        const decision = await new Promise<HoldDecision>((resolve) => {
          holdRef.current = { resolve };
        });

        holdRef.current = undefined;
        if (decision === "skip") return { hold, kind: "skipped", name };

        progress({ name });

        return await occupy(async () =>
          pack
            ? updated(
                DEFAULT_APP_ICON,
                await storePending(pack, decision.grants)
              )
            : updated(app.icon, await storeCatalogPack(app, decision.grants))
        );
      } catch (error) {
        return { kind: "failed", name, text: updateFailureText(name, error) };
      } finally {
        if (hold !== undefined && mountedRef.current) {
          setPending(undefined);
          setView(LIST_VIEW);
        }
      }
    },
    [occupy, reviewPack, settleInstall, storeCatalogPack, storePending]
  );
  const updateAll = useCallback(async (): Promise<void> => {
    if (busyRef.current || batchRef.current) return;

    const queue = updateAllQueue(apps);

    if (queue.length === 0) return;

    const batch = { cancelled: false };
    const outcomes: UpdateOutcome[] = [];
    const progress = (current: UpdateAllProgress["current"]): void => {
      if (mountedRef.current) {
        setUpdateAllProgress({
          cancelling: batch.cancelled,
          current,
          done: outcomes.length,
          total: queue.length,
        });
      }
    };

    batchRef.current = batch;
    setNotice(undefined);

    for (const step of queue) {
      if (batch.cancelled || !mountedRef.current) break;

      progress({ name: step.app.name });
      // eslint-disable-next-line no-await-in-loop
      outcomes.push(await updateOne(step, progress));
    }

    batchRef.current = undefined;
    if (mountedRef.current) {
      setUpdateAllProgress(undefined);
      setNotice(updateAllSummary(outcomes, queue.length - outcomes.length));
    }
  }, [apps, updateOne]);
  const cancelUpdateAll = useCallback((): void => {
    if (!batchRef.current) return;

    batchRef.current.cancelled = true;
    setUpdateAllProgress(
      (progress) => progress && { ...progress, cancelling: true }
    );
    holdRef.current?.resolve("skip");
  }, []);
  const acceptUpdateAll = useCallback((grants: Grants): void => {
    const hold = holdRef.current;

    holdRef.current = undefined;
    hold?.resolve({ grants });
  }, []);
  const skipUpdateAll = useCallback((): void => {
    const hold = holdRef.current;

    holdRef.current = undefined;
    hold?.resolve("skip");
  }, []);
  const closeAppWindows = useCallback(
    (pid: string): boolean =>
      Object.keys(getProcesses())
        .filter(
          (processId) =>
            processId === pid ||
            processId.startsWith(`${pid}${PROCESS_DELIMITER}`)
        )
        .every((processId) => closeWithTransition(processId)),
    [closeWithTransition]
  );
  const removeAppFiles = useCallback(
    async (identity: string): Promise<void> => {
      const folder = appDataFolder(identity);

      if (!folder || !(await exists(folder))) return;
      if (!(await deletePath(folder))) {
        throw new Error(`${folder} could not be deleted`);
      }

      updateFolder(dirname(folder), "", basename(folder));
    },
    [deletePath, exists, updateFolder]
  );
  const measureUsage = useCallback(
    async (
      app: Pick<InstalledAppLike, "identity" | "manifest" | "storageLimitBytes">
    ): Promise<void> => {
      const { identity } = app;
      const folder = appDataFolder(identity);
      let measured: StorageUsage;

      try {
        const [settings, files, free] = await Promise.all([
          getAppStorageSize(identity),
          folder
            ? measureAppDataFolder(
                {
                  exists,
                  readdir,
                  stat: async (path) => {
                    const stats = await stat(path);

                    return {
                      isDirectory: stats.isDirectory(),
                      modified: stats.mtimeMs,
                      size: stats.size,
                    };
                  },
                },
                folder
              )
            : { bytes: 0, complete: true, entries: 0 },
          readBrowserFreeSpace(),
        ]);

        measured = {
          complete: files.complete,
          ...(free !== undefined && { free }),
          identity,
          limit: effectiveStorageLimit(app),
          measured: true,
          used: settings + files.bytes,
        };
      } catch {
        measured = { identity, measured: false };
      }

      if (mountedRef.current) setUsage(measured);
    },
    [exists, readdir, stat]
  );
  const uninstall = useCallback(
    (app: StoreApp): Promise<void> =>
      run(`${app.name} could not be uninstalled`, async () => {
        if (!app.installed) throw new Error("not installed");

        const pid = processIdFor(app.installed.identity);

        if (!closeAppWindows(pid)) {
          return `${app.name} was not uninstalled: its window stays open.`;
        }

        await uninstallApp(app.installed.identity);
        await removeAppFiles(app.installed.identity);
        await removeShortcuts(pid);
        await refreshInstalled();

        if (mountedRef.current) setView(LIST_VIEW);

        return `${app.name} was uninstalled.`;
      }),
    [closeAppWindows, refreshInstalled, removeAppFiles, removeShortcuts, run]
  );
  const changeAutoAccept = useCallback(
    (app: StoreApp, key: AutoAcceptKey, on: boolean): Promise<void> =>
      run(`${app.name}'s permissions could not be saved`, async () => {
        if (!app.installed) throw new Error("not installed");

        await setAutoAccept(app.installed.identity, key, on);
        await refreshInstalled();

        return autoAcceptNotice(app.name, key, on);
      }),
    [refreshInstalled, run]
  );
  const changeGrants = useCallback(
    (app: StoreApp, grants: Grants): Promise<void> =>
      run(`${app.name}'s permissions could not be saved`, async () => {
        if (!app.installed) throw new Error("not installed");

        await setGrants(
          app.installed.identity,
          withRequiredGrants(app.installed.manifest, grants)
        );
        await refreshInstalled();
      }),
    [refreshInstalled, run]
  );
  const chooseFolder = useCallback(
    (app: StoreApp, from?: string): Promise<void> =>
      run(`${app.name}'s folder could not be changed`, async () => {
        if (!app.installed) throw new Error("not installed");

        const { identity, manifest } = app.installed;
        const suggested = manifest.permissions.find(
          ({ key }) => key === "files.folder"
        )?.suggested;
        const [folder] =
          (await pickFile({
            defaultName: app.name,
            ...((from ?? suggested) && { directory: from ?? suggested }),
            mode: "folder",
            title: `Choose a folder for ${app.name}`,
          })) ?? [];

        if (folder) {
          if (!isGrantableFolder(folder)) {
            throw new Error("that folder cannot be given to an app");
          }

          await (from
            ? replaceFolder(identity, from, folder)
            : grantFolder(identity, folder));
          await refreshInstalled();
        }

        const using = app.installed.grants["files.folder"] === true;

        return (
          folder &&
          (using
            ? `${app.name} can use ${folder}.`
            : `${app.name} keeps ${folder}, to use once its folder switch is on.`)
        );
      }),
    [pickFile, refreshInstalled, run]
  );
  const forgetFolder = useCallback(
    (app: StoreApp, folder: string): Promise<void> =>
      run(`${app.name}'s folder could not be forgotten`, async () => {
        if (!app.installed) throw new Error("not installed");

        await forgetGrantedFolder(app.installed.identity, folder);
        await refreshInstalled();

        return `${app.name} can no longer use ${folder}.`;
      }),
    [refreshInstalled, run]
  );
  const changeStorageLimit = useCallback(
    (app: StoreApp, limit: number | undefined): Promise<void> =>
      run(`${app.name}'s storage limit could not be saved`, async () => {
        if (!app.installed) throw new Error("not installed");

        const { identity, manifest } = app.installed;
        const measured =
          usage?.measured && usage.identity === identity ? usage : undefined;

        if (limit !== undefined && !measured) {
          throw new Error("what it keeps could not be measured");
        }

        await setStorageLimit(
          identity,
          limit,
          measured && limit !== undefined
            ? storageLimitBounds(measured.used, measured.free)
            : undefined
        );
        await refreshInstalled();

        return limit === undefined
          ? `${app.name}'s storage limit is back to its default, ${formatStorageSize(storageQuota(manifest))}.`
          : `${app.name}'s storage limit is now ${formatStorageSize(limit)}.`;
      }),
    [refreshInstalled, run, usage]
  );
  const clearData = useCallback(
    (app: StoreApp): Promise<void> =>
      run(`${app.name}'s app data could not be cleared`, async () => {
        if (!app.installed) throw new Error("not installed");

        if (!closeAppWindows(processIdFor(app.installed.identity))) {
          return `${app.name}'s app data was not cleared: its window stays open.`;
        }

        await clearAppData(app.installed.identity);
        await removeAppFiles(app.installed.identity);
        await measureUsage(app.installed);

        return `${app.name}'s app data was cleared.`;
      }),
    [closeAppWindows, measureUsage, removeAppFiles, run]
  );
  const openApp = useCallback(
    (app: StoreApp): void => {
      if (!app.installed) return;

      const pid = processIdFor(app.installed.identity);

      if (processDirectory[pid]) {
        open(pid);
      } else {
        setNotice(`${app.name} is not ready to open yet. Try again shortly.`);
      }
    },
    [open]
  );
  const dismissNotice = useCallback((): void => setNotice(undefined), []);

  useEffect(() => {
    mountedRef.current = true;
    refresh();

    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  useEffect(
    () => () => {
      downloadRef.current?.abort();
    },
    []
  );

  useEffect(
    () => () => {
      if (batchRef.current) batchRef.current.cancelled = true;
      holdRef.current?.resolve("skip");
    },
    []
  );

  const detailsApp = view.kind === "details" ? selected?.installed : undefined;

  useEffect(() => {
    if (detailsApp) measureUsage(detailsApp);
  }, [detailsApp, measureUsage,   view]);

  useEffect(
    () => subscribeImportedCatalogs(() => setKept(importedCatalogs())),
    []
  );

  const pendingCatalog = pending?.imported;

  useEffect(() => {
    if (
      !pendingCatalog ||
      kept.some(({ key }) => key === pendingCatalog.catalog)
    ) {
      return;
    }

    setPending(undefined);
    setView(LIST_VIEW);
    setNotice(
      `“${displayText(pendingCatalog.catalogTitle, 80) || "App catalog"}” was removed, so the app it lists was not installed.`
    );
  }, [kept, pendingCatalog]);

  useEffect(() => {
    const onAppsChanged = (event: Event): void => {
      const { detail } = event as CustomEvent<AppsChangeDetail | undefined>;

      if (detail?.change !== "uploads") refreshInstalled();
    };

    window.addEventListener(APPS_CHANGED_EVENT, onAppsChanged);

    return () => window.removeEventListener(APPS_CHANGED_EVENT, onAppsChanged);
  }, [refreshInstalled]);

  return {
    acceptOfferedCatalog,
    acceptPending,
    acceptUpdateAll,
    addCatalogFromAddress,
    addCatalogFromFile,
    apps,
    busy,
    cancelDownload,
    cancelUpdateAll,
    catalogError,
    changeAutoAccept,
    changeGrants,
    changeStorageLimit,
    chooseFolder,
    clearData,
    denyPending,
    dismissNotice,
    dismissOfferedCatalog,
    dismissOfferFailure,
    download,
    forgetFolder,
    importedCatalogs: listedCatalogs,
    importedWaiting: !listingKnown,
    install,
    installFromAddress,
    installFromFile,
    loading,
    notice,
    offerCatalog,
    offerCatalogAt,
    offeredCatalog,
    offeredListing: offered,
    offerFailure,
    openApp,
    pending,
    pendingApp,
    pendingListed,
    refresh,
    reinstallFromSnapshot,
    removeCatalog,
    reviewImported,
    selected,
    setView,
    shareCatalog,
    skipUpdateAll,
    uninstall,
    update,
    updateAll,
    updateAllProgress,
    usage,
    view,
  };
};

export default useAppStore;
