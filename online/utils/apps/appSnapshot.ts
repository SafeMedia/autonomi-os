import { join } from "path";
import { type FileSystem } from "browserfs/dist/node/core/file_system";
import type Stats from "browserfs/dist/node/core/node_fs_stats";
import {
  type AppStorage,
  cleanAppStorage,
  getAppStorage,
} from "utils/apps/appStorage";
import { appDataFolder } from "utils/apps/fileHandles";
import { syncRecordOf } from "utils/apps/fileSync";
import { writableLayerOf } from "utils/apps/fileSyncState";
import { type FolderGrant, toFolderGrants } from "utils/apps/folderGrants";
import { followedCatalogs } from "utils/apps/followedCatalogs";
import {
  importedCatalogs,
  MAX_IMPORTED_CATALOGS,
} from "utils/apps/importedCatalogs";
import {
  AUTO_ACCEPT_KEYS,
  type AutoAcceptKey,
  type Grants,
  PERMISSION_KEYS,
} from "utils/apps/manifest";
import {
  type InstalledApp,
  isIdentity,
  isPackHash,
  listInstalledApps,
  PACK_SOURCES,
  type PackSource,
} from "utils/apps/packStore";
import { type AntFilesStorage } from "utils/apps/privateAntFiles";
import { isPublisherKey } from "utils/apps/signature";
import { isStorageLimit } from "utils/apps/storageLimit";
import { isThirdPartyApp } from "utils/apps/thirdPartyApps";
import { isPrivateUpload } from "utils/apps/uploadedFile";


export const MAX_SAVED_APPS = 200;
export const MAX_APP_FILE_BYTES = 256 * 1024;
export const MAX_APP_BYTES = 1024 * 1024;
export const MAX_APPS_BYTES = 4 * 1024 * 1024;
export const MAX_APP_FILES = 1000;
export const MAX_APP_ENTRIES = 5000;
export const MAX_LEFT_OUT_PATHS = 50;
export const MAX_SAVED_CATALOGS = MAX_IMPORTED_CATALOGS;

const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const MAX_TEXT_LENGTH = 200;
const MAX_FILE_PATH_LENGTH = 1024;
const MAX_FILE_PATH_SEGMENTS = 32;
const MAX_TIME = 8.64e15;

export type SavedAppFile = { bytes: Uint8Array; mtimeMs: number; path: string };

export type LeftOut = { files: number; paths: string[]; settings: boolean };

export type SavedApp = {
  address?: string;
  autoAccept?: AutoAcceptKey[];
  files: SavedAppFile[];
  folders?: FolderGrant[];
  grants: Grants;
  id: string;
  leftOut?: LeftOut;
  name: string;
  packHash: string;
  publisher: string;
  publisherKey?: string;
  source: PackSource;
  storage?: AppStorage;
  storageLimitBytes?: number;
  version: string;
};

export type SavedCatalog = {
  address: string;
  lasting?: boolean;
  title: string;
};

let storage: AntFilesStorage | undefined;

export const setAppDataStorage = (next?: AntFilesStorage): void => {
  storage = next;
};

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown, max = MAX_TEXT_LENGTH): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

const isTime = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= MAX_TIME;

export const storageBytes = (store: AppStorage): number =>
  Buffer.byteLength(JSON.stringify(store), "utf8");

export const savedDataBytes = ({ files, storage: store }: SavedApp): number =>
  (store ? storageBytes(store) : 0) +
  files.reduce((total, { bytes }) => total + bytes.length, 0);

export const isAppFilePath = (path: unknown): path is string => {
  if (
    typeof path !== "string" ||
    path.length === 0 ||
    path.length > MAX_FILE_PATH_LENGTH ||
    /[\0\\]/.test(path)
  ) {
    return false;
  }

  const names = path.split("/");

  return (
    names.length <= MAX_FILE_PATH_SEGMENTS &&
    names.every((name) => name !== "" && name !== "." && name !== "..")
  );
};

const withLeftOut = (
  leftOut: LeftOut | undefined,
  paths: readonly string[],
  settings = false
): LeftOut | undefined => {
  const files = (leftOut?.files ?? 0) + paths.length;
  const all = settings || leftOut?.settings === true;

  if (files === 0 && !all) return leftOut;

  return {
    files,
    paths: [...(leftOut?.paths ?? []), ...paths].slice(0, MAX_LEFT_OUT_PATHS),
    settings: all,
  };
};

const namesIn = (layer: FileSystem, folder: string): Promise<string[]> =>
  new Promise((resolve) => {
    try {
      layer.readdir(folder, (error, names) =>
        resolve(error || !names ? [] : names)
      );
    } catch {
      resolve([]);
    }
  });

const statOf = (layer: FileSystem, path: string): Promise<Stats | undefined> =>
  new Promise((resolve) => {
    try {
      layer.stat(path, false, (error, stats) =>
        resolve(error ? undefined : stats)
      );
    } catch {
      resolve(undefined);
    }
  });

type FoundFile = { mtimeMs: number; path: string; size: number };

const filesIn = async (
  folder: string,
  layer: FileSystem
): Promise<FoundFile[]> => {
  const found: FoundFile[] = [];
  const folders = [""];
  let entries = 0;

  for (
    let at = folders.shift();
    at !== undefined && entries < MAX_APP_ENTRIES;
    at = folders.shift()
  ) {
    // eslint-disable-next-line no-await-in-loop
    const names = (await namesIn(layer, join(folder, at))).sort(byText);

    for (const name of names) {
      entries += 1;
      if (entries > MAX_APP_ENTRIES) break;

      const path = at ? `${at}/${name}` : name;
      // eslint-disable-next-line no-await-in-loop
      const stats = await statOf(layer, join(folder, path));

      if (stats?.isDirectory()) folders.push(path);
      else if (stats?.isFile() && isAppFilePath(path)) {
        found.push({ mtimeMs: stats.mtimeMs, path, size: stats.size });
      }
    }
  }

  return found.sort((a, b) => byText(a.path, b.path));
};

export const reinstallAddressOf = ({
  source,
  sourceRef,
}: Pick<InstalledApp, "source" | "sourceRef">): string | undefined =>
  source === "autonomi" &&
  typeof sourceRef === "string" &&
  ADDRESS_PATTERN.test(sourceRef)
    ? sourceRef
    : undefined;

export const savedAppOf = async (
  app: InstalledApp,
  room: number,
  given: AntFilesStorage | undefined = storage
): Promise<{ app: SavedApp; bytes: number }> => {
  let budget = Math.max(0, Math.min(room, MAX_APP_BYTES));
  const address = reinstallAddressOf(app);
  const store = await getAppStorage(app.identity).catch((): AppStorage => ({}));
  const storeSize = Object.keys(store).length > 0 ? storageBytes(store) : 0;
  const keepStore = storeSize <= budget;

  if (keepStore) budget -= storeSize;

  const folder = appDataFolder(app.identity);
  const layer = given && writableLayerOf(given.rootFs);
  const found = folder && layer ? await filesIn(folder, layer) : [];
  const files: SavedAppFile[] = [];
  const leftOutPaths: string[] = [];

  for (const file of found) {
    if (
      !folder ||
      !given ||
      files.length >= MAX_APP_FILES ||
      file.size > MAX_APP_FILE_BYTES ||
      file.size > budget
    ) {
      leftOutPaths.push(file.path);
    } else {
      try {
        // eslint-disable-next-line no-await-in-loop
        const read = await given.readFile(join(folder, file.path));
        const bytes = Uint8Array.from(read);

        if (bytes.length <= MAX_APP_FILE_BYTES && bytes.length <= budget) {
          files.push({ bytes, mtimeMs: file.mtimeMs, path: file.path });
          budget -= bytes.length;
        } else {
          leftOutPaths.push(file.path);
        }
      } catch {
        leftOutPaths.push(file.path);
      }
    }
  }

  const leftOut = withLeftOut(undefined, leftOutPaths, !keepStore);
  const saved: SavedApp = {
    ...(address && { address }),
    ...(app.autoAccept &&
      app.autoAccept.length > 0 && { autoAccept: [...app.autoAccept] }),
    files,
    ...(app.folders && app.folders.length > 0 && { folders: [...app.folders] }),
    grants: { ...app.grants },
    id: app.identity,
    ...(leftOut && { leftOut }),
    name: app.manifest.name,
    packHash: app.packHash,
    publisher: app.manifest.publisher,
    ...(app.publisherKey && { publisherKey: app.publisherKey }),
    source: app.source,
    ...(keepStore && { storage: store }),
    ...(app.storageLimitBytes !== undefined && {
      storageLimitBytes: app.storageLimitBytes,
    }),
    version: app.version,
  };

  return { app: saved, bytes: savedDataBytes(saved) };
};

export const savedAppsHere = async (
  given: AntFilesStorage | undefined = storage
): Promise<SavedApp[]> => {
  const apps = (await listInstalledApps())
    .filter((app) => isThirdPartyApp(app))
    .sort((a, b) => byText(a.identity, b.identity))
    .slice(0, MAX_SAVED_APPS);
  const saved: SavedApp[] = [];
  let total = 0;

  for (const app of apps) {
    // eslint-disable-next-line no-await-in-loop
    const kept = await savedAppOf(app, MAX_APPS_BYTES - total, given);

    saved.push(kept.app);
    total += kept.bytes;
  }

  return saved;
};

export const savedCatalogsHere = (): SavedCatalog[] => {
  const followed = followedCatalogs();
  const byAddress = new Map<string, SavedCatalog>();

  for (const { origin, title } of importedCatalogs()) {
    let saved: SavedCatalog | undefined;

    if ("address" in origin) {
      saved = { address: origin.address, title };
    } else {
      const record = followed.find(({ path }) => path === origin.path);
      const upload = record ? undefined : syncRecordOf(origin.path);

      if (record && ADDRESS_PATTERN.test(record.pointer)) {
        saved = { address: record.pointer, lasting: true, title };
      } else if (upload && !isPrivateUpload(upload)) {
        saved = { address: upload.address, title };
      }
    }

    if (saved && !byAddress.has(saved.address)) {
      byAddress.set(saved.address, saved);
    }
  }

  return [...byAddress.values()].slice(0, MAX_SAVED_CATALOGS);
};

export const withoutData = (app: SavedApp): SavedApp => {
  const { files, storage: store, ...rest } = app;
  const leftOut = withLeftOut(
    app.leftOut,
    files.map(({ path }) => path),
    store !== undefined
  );

  return { ...rest, files: [], ...(leftOut && { leftOut }) };
};

export const mergeSavedApps = (
  here: readonly SavedApp[],
  saved: readonly SavedApp[]
): SavedApp[] => {
  const byId = new Map<string, SavedApp>();

  for (const app of here) if (!byId.has(app.id)) byId.set(app.id, app);

  let total = [...byId.values()].reduce(
    (sum, app) => sum + savedDataBytes(app),
    0
  );

  for (const app of saved) {
    if (!byId.has(app.id) && byId.size < MAX_SAVED_APPS) {
      const bytes = savedDataBytes(app);

      if (total + bytes <= MAX_APPS_BYTES) {
        byId.set(app.id, app);
        total += bytes;
      } else {
        byId.set(app.id, withoutData(app));
      }
    }
  }

  return [...byId.values()].sort((a, b) => byText(a.id, b.id));
};

export const mergeSavedCatalogs = (
  here: readonly SavedCatalog[],
  saved: readonly SavedCatalog[]
): SavedCatalog[] => {
  const byAddress = new Map<string, SavedCatalog>();

  for (const catalog of [...here, ...saved]) {
    if (!byAddress.has(catalog.address)) {
      byAddress.set(catalog.address, catalog);
    }
  }

  return [...byAddress.values()].slice(0, MAX_SAVED_CATALOGS);
};

const sortedEntries = <T>(record: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(record).sort(([a], [b]) => byText(a, b)));

export const savedAppFields = (app: SavedApp): Record<string, unknown> => ({
  ...(app.address && { address: app.address }),
  ...(app.autoAccept &&
    app.autoAccept.length > 0 && { autoAccept: app.autoAccept }),
  files: [...app.files]
    .sort((a, b) => byText(a.path, b.path))
    .map(({ bytes, mtimeMs, path }) => ({
      data: Buffer.from(bytes).toString("base64"),
      mtimeMs,
      path,
    })),
  ...(app.folders && app.folders.length > 0 && { folders: app.folders }),
  grants: sortedEntries(app.grants),
  id: app.id,
  ...(app.leftOut && { leftOut: app.leftOut }),
  name: app.name,
  packHash: app.packHash,
  publisher: app.publisher,
  ...(app.publisherKey && { publisherKey: app.publisherKey }),
  source: app.source,
  ...(app.storage && { storage: sortedEntries(app.storage) }),
  ...(app.storageLimitBytes !== undefined && {
    storageLimitBytes: app.storageLimitBytes,
  }),
  version: app.version,
});

export const savedCatalogFields = ({
  address,
  lasting,
  title,
}: SavedCatalog): Record<string, unknown> => ({
  address,
  ...(lasting && { lasting: true }),
  title,
});

export const savedText = (
  apps: readonly SavedApp[],
  catalogs: readonly SavedCatalog[]
): string =>
  apps.length + catalogs.length === 0
    ? ""
    : JSON.stringify([
        [...apps].sort((a, b) => byText(a.id, b.id)).map(savedAppFields),
        catalogs.map(savedCatalogFields),
      ]);

const base64Bytes = (text: unknown): Uint8Array | undefined => {
  if (typeof text !== "string") return undefined;

  const bytes = Buffer.from(text, "base64");

  return bytes.toString("base64") === text ? Uint8Array.from(bytes) : undefined;
};

const readGrants = (value: unknown): Grants | undefined =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          ([key, granted]) =>
            (PERMISSION_KEYS as readonly string[]).includes(key) &&
            typeof granted === "boolean"
        )
      )
    : undefined;

const readFiles = (value: unknown): SavedAppFile[] | undefined => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_APP_FILES) return undefined;

  const files: SavedAppFile[] = [];

  for (const file of value) {
    const bytes = isRecord(file) ? base64Bytes(file.data) : undefined;

    if (
      !isRecord(file) ||
      !bytes ||
      bytes.length > MAX_APP_FILE_BYTES ||
      !isAppFilePath(file.path) ||
      !isTime(file.mtimeMs) ||
      files.some(({ path }) => path === file.path)
    ) {
      return undefined;
    }

    files.push({ bytes, mtimeMs: file.mtimeMs, path: file.path });
  }

  return files;
};

const readLeftOut = (value: unknown): false | LeftOut | undefined => {
  if (value === undefined) return undefined;
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.files) ||
    (value.files as number) < 0 ||
    !Array.isArray(value.paths) ||
    value.paths.length > MAX_LEFT_OUT_PATHS ||
    !value.paths.every((path) => isAppFilePath(path)) ||
    typeof value.settings !== "boolean"
  ) {
    return false;
  }

  return {
    files: value.files as number,
    paths: value.paths,
    settings: value.settings,
  };
};

export const readSavedApp = (value: unknown): SavedApp | undefined => {
  if (!isRecord(value)) return undefined;

  const {
    address,
    autoAccept,
    folders,
    grants,
    id,
    leftOut,
    name,
    packHash,
    publisher,
    publisherKey,
    source,
    storage: store,
    storageLimitBytes,
    version,
  } = value;
  const readGranted = readGrants(grants);
  const files = readFiles(value.files);
  const left = readLeftOut(leftOut);
  const accepted = Array.isArray(autoAccept)
    ? AUTO_ACCEPT_KEYS.filter((key) => autoAccept.includes(key))
    : [];
  const granted = toFolderGrants(folders);
  const kept = store === undefined ? undefined : cleanAppStorage(store);

  if (
    !isIdentity(id) ||
    !appDataFolder(id) ||
    !isText(name) ||
    !isText(version, 64) ||
    typeof publisher !== "string" ||
    publisher.length > MAX_TEXT_LENGTH ||
    (publisherKey !== undefined && !isPublisherKey(publisherKey)) ||
    !isPackHash(packHash) ||
    !(PACK_SOURCES as readonly unknown[]).includes(source) ||
    (address !== undefined &&
      (typeof address !== "string" || !ADDRESS_PATTERN.test(address))) ||
    !readGranted ||
    (storageLimitBytes !== undefined && !isStorageLimit(storageLimitBytes)) ||
    (store !== undefined && !isRecord(store)) ||
    !files ||
    left === false
  ) {
    return undefined;
  }

  return {
    ...(typeof address === "string" && { address }),
    ...(accepted.length > 0 && { autoAccept: accepted }),
    files,
    ...(granted.length > 0 && { folders: granted }),
    grants: readGranted,
    id,
    ...(left && { leftOut: left }),
    name,
    packHash,
    publisher,
    ...(isPublisherKey(publisherKey) && { publisherKey }),
    source: source as PackSource,
    ...(kept && { storage: kept }),
    ...(isStorageLimit(storageLimitBytes) && { storageLimitBytes }),
    version,
  };
};

export const readSavedApps = (value: unknown): SavedApp[] => {
  if (!Array.isArray(value)) return [];

  const byId = new Map<string, SavedApp>();

  for (const item of value) {
    const app = readSavedApp(item);

    if (app && !byId.has(app.id) && byId.size < MAX_SAVED_APPS) {
      byId.set(app.id, app);
    }
  }

  return [...byId.values()];
};

export const readSavedCatalogs = (value: unknown): SavedCatalog[] => {
  if (!Array.isArray(value)) return [];

  const byAddress = new Map<string, SavedCatalog>();

  for (const item of value) {
    if (
      isRecord(item) &&
      typeof item.address === "string" &&
      ADDRESS_PATTERN.test(item.address) &&
      isText(item.title) &&
      (item.lasting === undefined || item.lasting === true) &&
      !byAddress.has(item.address) &&
      byAddress.size < MAX_SAVED_CATALOGS
    ) {
      byAddress.set(item.address, {
        address: item.address,
        ...(item.lasting === true && { lasting: true }),
        title: item.title,
      });
    }
  }

  return [...byAddress.values()];
};
