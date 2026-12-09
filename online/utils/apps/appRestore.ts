import { basename, dirname, join } from "path";
import {
  catalogFileName,
  CATALOGS_FOLDER,
  parseCatalogText,
} from "components/apps/CatalogCrafter/kinds";
import {
  type CopyFileSystem,
  saveCopy,
} from "components/system/Files/FileEntry/autonomiFileActions";
import { MAX_APP_CATALOG_BYTES, parseAppCatalog } from "utils/apps/appCatalog";
import { type SavedApp, type SavedCatalog } from "utils/apps/appSnapshot";
import {
  type AppStorage,
  getAppStorage,
  replaceAppStorage,
} from "utils/apps/appStorage";
import {
  type AutonomiDownloadOptions,
  downloadFromAutonomi,
} from "utils/apps/autonomiSource";
import { appDataFolder } from "utils/apps/fileHandles";
import { followCatalog, followedCatalogs } from "utils/apps/followedCatalogs";
import {
  addImportedCatalog,
  importedCatalogs,
} from "utils/apps/importedCatalogs";
import { type PointerState, readPointerState } from "utils/apps/listPointer";
import {
  type AppManifest,
  AUTO_ACCEPT_KEYS,
  carryOverGrants,
  defaultGrants,
  type Grants,
} from "utils/apps/manifest";
import {
  getInstalledApp,
  grantFolder,
  type InspectedPack,
  type InstalledApp,
  setAutoAccept,
  setGrants,
  setStorageLimit,
} from "utils/apps/packStore";


export type AppDataFileSystem = {
  exists: (path: string) => Promise<boolean>;
  mkdirRecursive: (path: string) => Promise<void>;
  readFile: (path: string) => Promise<Buffer>;
  updateFolder: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => Promise<void>;
  writeFile: (
    path: string,
    data: Buffer | string,
    overwrite?: boolean
  ) => Promise<boolean>;
};

export type SavedAppStanding =
  | { installed: InstalledApp; kind: "other" }
  | { installed: InstalledApp; kind: "same" }
  | { kind: "missing" }
  | { kind: "no-address" };

export type AppRestoreOutcome =
  | { state: "asked" }
  | { state: "back"; text: string }
  | { state: "denied" }
  | { state: "failed"; text: string };

export type CatalogBack =
  { state: "added" } | { state: "failed"; text: string } | { state: "here" };

export const REINSTALL_ASKED_TEXT =
  "Its install screen is open in the App Store: Accept there installs it again.";
export const DENIED_TEXT =
  "Not reinstalled: Deny was pressed on its install screen.";
export const NO_ADDRESS_TEXT =
  "Installed from a file or a link, not from the Autonomi network: there is no address to install it from again.";
export const OTHER_PUBLISHER_TEXT =
  "Installed here from another publisher: its settings and data stay as they are.";
export const INSTALLED_HERE_TEXT =
  "Installed here, from the same publisher: Put back gives it the snapshot's settings and data.";
export const OTHER_APP_TEXT =
  "the pack at its address holds another app than the one the snapshot saved";
export const OTHER_PACK_TEXT =
  "the pack at its address is not the one the snapshot saved";
export const OTHER_KEY_TEXT =
  "the pack at its address is signed with another key than the one the snapshot saved";
export const NOT_INSTALLED_TEXT =
  "It is not installed here, so nothing was put back.";
export const INSTALLED_MEANWHILE_TEXT =
  "It was installed here already, so its settings and data stay as they are: Put back, in Restore files, gives it the snapshot's.";

export const leftOutText = ({ leftOut }: Pick<SavedApp, "leftOut">): string =>
  leftOut && (leftOut.files > 0 || leftOut.settings)
    ? `Too large for the snapshot, so not kept: ${[
        leftOut.files > 0 && `${leftOut.files} of its files`,
        leftOut.settings && "its settings",
      ]
        .filter(Boolean)
        .join(" and ")}.`
    : "";

export const standingOf = (
  saved: SavedApp,
  installed?: InstalledApp
): SavedAppStanding => {
  if (installed) {
    const same = saved.publisherKey
      ? installed.publisherKey === saved.publisherKey
      : installed.packHash === saved.packHash;

    return { installed, kind: same ? "same" : "other" };
  }

  return saved.address ? { kind: "missing" } : { kind: "no-address" };
};

export const reinstallProblem = (
  saved: Pick<SavedApp, "id" | "packHash" | "publisherKey">,
  pack: Pick<InspectedPack, "manifest" | "packHash" | "publisherKey">
): string | undefined => {
  if (pack.manifest.id !== saved.id) return OTHER_APP_TEXT;
  if (pack.packHash !== saved.packHash) return OTHER_PACK_TEXT;
  if (saved.publisherKey && pack.publisherKey !== saved.publisherKey) {
    return OTHER_KEY_TEXT;
  }

  return undefined;
};

export const restoredGrants = (
  manifest: AppManifest,
  grants: Grants
): Grants => ({
  ...defaultGrants(manifest),
  ...carryOverGrants(manifest, grants),
});

const sameStorage = (a: AppStorage, b: AppStorage): boolean => {
  const keys = Object.keys(a);

  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && b[key] === a[key])
  );
};

const dataPathOf = (id: string, path: string): string | undefined => {
  const folder = appDataFolder(id);
  const full = folder ? join(folder, path) : undefined;

  return folder && full?.startsWith(`${folder}/`) ? full : undefined;
};

export const ownDataOf = async (
  saved: SavedApp,
  savedAt: number,
  fs: Pick<AppDataFileSystem, "exists" | "readFile"> & {
    stat: (path: string) => Promise<{ mtimeMs: number }>;
  },
  storageOf: (identity: string) => Promise<AppStorage> = getAppStorage
): Promise<{ newer: boolean; replaces: boolean }> => {
  let replaces = false;
  let newer = false;

  if (saved.storage) {
    const here = await storageOf(saved.id).catch((): AppStorage => ({}));

    if (Object.keys(here).length > 0 && !sameStorage(here, saved.storage)) {
      replaces = true;
    }
  }

  for (const file of saved.files) {
    const path = dataPathOf(saved.id, file.path);

    try {
      // eslint-disable-next-line no-await-in-loop
      if (path && (await fs.exists(path))) {
        // eslint-disable-next-line no-await-in-loop
        const bytes = await fs.readFile(path);

        if (!Buffer.from(bytes).equals(Buffer.from(file.bytes))) {
          replaces = true;
          // eslint-disable-next-line no-await-in-loop
          if ((await fs.stat(path)).mtimeMs > savedAt) newer = true;
        }
      }
    } catch {
      replaces = true;
    }
  }

  return { newer, replaces };
};

export const fullSentence = (text: string): string =>
  /[!.?…]$/.test(text) ? text : `${text}.`;

export const putBackApp = async (
  saved: SavedApp,
  fs: AppDataFileSystem,
  { grants = false }: { grants?: boolean } = {}
): Promise<string> => {
  const { id } = saved;
  const failed: string[] = [];
  const installed = await getInstalledApp(id);

  if (!installed) return NOT_INSTALLED_TEXT;

  const settings = async (
    what: string,
    put: () => Promise<unknown>
  ): Promise<void> => {
    try {
      await put();
    } catch {
      failed.push(what);
    }
  };

  if (grants) {
    await settings("its permission switches", () =>
      setGrants(id, saved.grants)
    );
  }
  await settings("the questions turned off for it", async () => {
    for (const key of AUTO_ACCEPT_KEYS) {
      const on = saved.autoAccept?.includes(key) === true;

      if (on !== (installed.autoAccept?.includes(key) === true)) {
        // eslint-disable-next-line no-await-in-loop
        await setAutoAccept(id, key, on);
      }
    }
  });
  if (saved.storageLimitBytes !== installed.storageLimitBytes) {
    await settings("its storage limit", () =>
      setStorageLimit(id, saved.storageLimitBytes)
    );
  }

  let foldersGone = 0;

  await settings("the folders granted to it", async () => {
    for (const { at, folder } of saved.folders ?? []) {
      // eslint-disable-next-line no-await-in-loop
      if (await fs.exists(folder)) await grantFolder(id, folder, at);
      else foldersGone += 1;
    }
  });
  if (saved.storage) {
    const store = saved.storage;

    await settings("its settings", () => replaceAppStorage(id, store));
  }

  let filesFailed = 0;

  for (const file of saved.files) {
    const path = dataPathOf(id, file.path);

    try {
      if (!path) throw new Error("not in its data folder");
      // eslint-disable-next-line no-await-in-loop
      await fs.mkdirRecursive(dirname(path));
      // eslint-disable-next-line no-await-in-loop
      if (!(await fs.writeFile(path, Buffer.from(file.bytes), true))) {
        throw new Error("not written");
      }
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve(fs.updateFolder(dirname(path), basename(path)));
    } catch {
      filesFailed += 1;
    }
  }
  if (filesFailed > 0) {
    failed.push(`${filesFailed} of its files`);
  }

  return [
    failed.length > 0
      ? `Its settings and data are back, but for ${failed.join(", ")}, which could not be put back.`
      : "Its settings and data are back.",
    foldersGone > 0 &&
      (foldersGone === 1
        ? "A folder it was given is not in this OS: give it one again in the App Store."
        : `${foldersGone} folders it was given are not in this OS: give it them again in the App Store.`),
    leftOutText(saved),
  ]
    .filter(Boolean)
    .map((text) => fullSentence(String(text)))
    .join(" ");
};

const requests = new Map<string, SavedApp>();
const NONE: ReadonlyMap<string, AppRestoreOutcome> = new Map();
let outcomes: ReadonlyMap<string, AppRestoreOutcome> = NONE;
const listeners = new Set<() => void>();

export const noteAppRestore = (
  id: string,
  outcome: AppRestoreOutcome
): void => {
  outcomes = new Map(outcomes).set(id, outcome);
  listeners.forEach((listener) => listener());
};

export const askReinstall = (app: SavedApp): void => {
  requests.set(app.id, app);
  noteAppRestore(app.id, { state: "asked" });
};

export const reinstallRequestOf = (id: string): SavedApp | undefined =>
  requests.get(id);

export const appRestoreOutcomes = (): ReadonlyMap<string, AppRestoreOutcome> =>
  outcomes;

export const serverAppRestoreOutcomes = (): ReadonlyMap<
  string,
  AppRestoreOutcome
> => NONE;

export const subscribeAppRestore = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const resetAppRestore = (): void => {
  requests.clear();
  outcomes = NONE;
  listeners.forEach((listener) => listener());
};

export const isCatalogHere = ({ address }: SavedCatalog): boolean => {
  const kept = importedCatalogs();
  const following = new Set(
    followedCatalogs()
      .filter(({ pointer }) => pointer === address)
      .map(({ path }) => path)
  );

  return kept.some(({ origin }) =>
    "address" in origin
      ? origin.address === address
      : following.has(origin.path)
  );
};

export type CatalogBackIo = {
  download: (
    address: string,
    options?: AutonomiDownloadOptions
  ) => Promise<Uint8Array>;
  readPointer: (address: string) => Promise<PointerState | undefined>;
};

const NETWORK: CatalogBackIo = {
  download: (address, options) => downloadFromAutonomi(address, options),
  readPointer: (address) => readPointerState(address),
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const addCatalogBack = async (
  saved: SavedCatalog,
  fs: CopyFileSystem,
  io: CatalogBackIo = NETWORK
): Promise<CatalogBack> => {
  if (isCatalogHere(saved)) return { state: "here" };

  try {
    let served: PointerState | undefined;

    if (saved.lasting) {
      try {
        served = await io.readPointer(saved.address);
      } catch {
        // empty
      }
    }
    if (saved.lasting && !served) {
      return {
        state: "failed",
        text: "No catalog is at its lasting address now.",
      };
    }

    const bytes = await io.download(served?.target ?? saved.address, {
      maxBytes: MAX_APP_CATALOG_BYTES,
    });
    const text = Buffer.from(bytes).toString("utf8");
    let added: ReturnType<typeof addImportedCatalog>;

    if (served) {
      const crafted = parseCatalogText(text);

      if ("problem" in crafted) {
        return { state: "failed", text: crafted.problem };
      }

      const name = await saveCopy(
        fs,
        CATALOGS_FOLDER,
        { address: served.target, name: catalogFileName(crafted.catalog) },
        bytes
      );

      if (!name) {
        return {
          state: "failed",
          text: "The catalog could not be saved in Documents/Catalogs.",
        };
      }

      const path = join(CATALOGS_FOLDER, name);

      await followCatalog({
        bytes,
        catalog: crafted.catalog,
        path,
        pointer: saved.address,
        state: served,
      });

      const parsed = parseAppCatalog(text, basename(path, ".json"));

      if ("problem" in parsed) return { state: "failed", text: parsed.problem };

      added = addImportedCatalog(parsed, { path });
    } else {
      const parsed = parseAppCatalog(text, saved.title);

      if ("problem" in parsed) return { state: "failed", text: parsed.problem };

      added = addImportedCatalog(parsed, { address: saved.address });
    }

    return "problem" in added
      ? { state: "failed", text: added.problem }
      : { state: "added" };
  } catch (error) {
    return { state: "failed", text: fullSentence(messageOf(error)) };
  }
};
