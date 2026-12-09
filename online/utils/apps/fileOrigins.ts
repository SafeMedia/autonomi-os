import { dirname, join } from "path";
import { type DBSchema, type IDBPDatabase } from "idb";
import { APP_DATA_ROOT, appDataFolder } from "utils/apps/fileHandles";
import { type AppManifest, type Grants, isGranted } from "utils/apps/manifest";
import { type InstalledApp } from "utils/apps/packStore";
import { getBuiltInApp } from "utils/apps/registryState";


export type FileOrigin = {
  appId: string;
  at: number;
};

export type OnlineImagesBlock = { appName: string };

export type WritingApp = {
  grants: Grants;
  identity: string;
  manifest: AppManifest;
};

export const FILE_ORIGINS_DB_NAME = "autonomi-file-origins";
export const FILE_ORIGINS_STORE = "origins";
const FILE_ORIGINS_DB_VERSION = 1;
const MAX_PATH_LENGTH = 4096;
export const UNKNOWN_APP_NAME = "an app";

export const originPath = (path: unknown): string | undefined => {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.length > MAX_PATH_LENGTH ||
    path.includes("\0")
  ) {
    return undefined;
  }

  const normalized = join("/", path);

  return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
};

export const isAppDataPath = (path: string): boolean =>
  path === APP_DATA_ROOT || path.startsWith(`${APP_DATA_ROOT}/`);

export const appDataOwner = (path: string): string | undefined => {
  const [root, identity] = path.split("/").filter(Boolean);

  return `/${root}` === APP_DATA_ROOT && identity && appDataFolder(identity)
    ? identity
    : undefined;
};

export const holdsInternet = (manifest: AppManifest, grants: Grants): boolean =>
  isGranted(manifest, grants, "internet.any") ||
  isGranted(manifest, grants, "internet.hosts");

export const recordsWrite = (
  { grants, manifest }: Pick<WritingApp, "grants" | "manifest">,
  path: string
): boolean => {
  const key = originPath(path);

  return (
    Boolean(key) &&
    key !== "/" &&
    !isAppDataPath(key as string) &&
    !holdsInternet(manifest, grants)
  );
};

export const onlineImagesNotice = (appName: string): string =>
  `This file was made by ${appName || UNKNOWN_APP_NAME}, which has no internet access. Online images are blocked.`;

export const appMadeAutonomiFileText = (
  appName: string,
  doing: string
): string =>
  `This Autonomi file was made by ${appName || UNKNOWN_APP_NAME}. ${doing} asks the Autonomi network for the file it names.`;


interface OriginsDb extends DBSchema {
  origins: { key: string; value: unknown };
}

let database: Promise<IDBPDatabase<OriginsDb>> | undefined;

const hasOriginsDb = (): boolean => typeof indexedDB !== "undefined";

const openOriginsDb = (): Promise<IDBPDatabase<OriginsDb>> => {
  if (!hasOriginsDb()) {
    return Promise.reject(new Error("IndexedDB is not available"));
  }

  if (!database) {
    const opening = import("idb").then(async ({ openDB }) => {
      const db = await openDB<OriginsDb>(
        FILE_ORIGINS_DB_NAME,
        FILE_ORIGINS_DB_VERSION,
        {
          blocking: () => {
            db.close();
            if (database === opening) database = undefined;
          },
          terminated: () => {
            if (database === opening) database = undefined;
          },
          upgrade: (upgrading) => {
            upgrading.createObjectStore(FILE_ORIGINS_STORE);
          },
        }
      );

      return db;
    });

    database = opening;
    opening.catch(() => {
      if (database === opening) database = undefined;
    });
  }

  return database;
};

const keysUnder = (path: string): IDBKeyRange =>
  path === "/"
    ? IDBKeyRange.lowerBound("/", true)
    : IDBKeyRange.bound(`${path}/`, `${path}0`, false, true);

const foldersAbove = (path: string): string[] => {
  const folders: string[] = [];

  for (let folder = dirname(path); folder !== "/"; folder = dirname(folder)) {
    folders.push(folder);
  }

  return folders;
};

const toFileOrigin = (value: unknown): FileOrigin => {
  if (typeof value === "object" && value !== null) {
    const { appId, at } = value as Record<string, unknown>;

    if (
      typeof appId === "string" &&
      appDataFolder(appId) &&
      typeof at === "number" &&
      Number.isFinite(at) &&
      at >= 0
    ) {
      return { appId, at };
    }
  }

  return { appId: "", at: 0 };
};

const rebase = (key: string, from: string, to: string): string =>
  key === from ? to : join(to, key.slice(from.length + 1));

const installedApp = async (
  identity: string
): Promise<InstalledApp | undefined> => {
  const { getInstalledApp } = await import("utils/apps/packStore");

  return getInstalledApp(identity);
};

const appDataOrigin = async (path: string): Promise<FileOrigin | undefined> => {
  const owner = appDataOwner(path);

  if (!owner) return undefined;

  let app: InstalledApp | undefined;

  try {
    app = await installedApp(owner);
  } catch {
    app = undefined;
  }

  return app && holdsInternet(app.manifest, app.grants)
    ? undefined
    : { appId: owner, at: 0 };
};

export const recordFileOrigin = async (
  path: string,
  appId: string,
  at = Date.now()
): Promise<void> => {
  const key = originPath(path);

  if (!key || key === "/") {
    throw new TypeError("a file origin needs an absolute file path");
  }
  if (!appDataFolder(appId)) {
    throw new TypeError("a file origin needs an app id");
  }

  const db = await openOriginsDb();
  const origin: FileOrigin = { appId, at };

  await db.put(FILE_ORIGINS_STORE, origin, key);
};

export const getFileOrigin = async (
  path: string
): Promise<FileOrigin | undefined> => {
  const key = originPath(path);

  if (!key || key === "/") return undefined;

  const db = await openOriginsDb();
  const { store } = db.transaction(FILE_ORIGINS_STORE, "readonly");
  const found = await Promise.all(
    [key, ...foldersAbove(key)].map((candidate) => store.get(candidate))
  );
  const value = found.find((entry) => entry !== undefined);

  return value === undefined ? undefined : toFileOrigin(value);
};

export const recordAppWrite = async (
  app: WritingApp,
  path: string
): Promise<void> => {
  if (recordsWrite(app, path)) await recordFileOrigin(path, app.identity);
};

const transferOrigins = async (
  from: string,
  to: string,
  keepSource: boolean
): Promise<void> => {
  const source = originPath(from);
  const target = originPath(to);

  if (
    !source ||
    !target ||
    source === "/" ||
    source === target ||
    !hasOriginsDb()
  ) {
    return;
  }

  const fromAppData = await appDataOrigin(source);
  const db = await openOriginsDb();
  const transaction = db.transaction(FILE_ORIGINS_STORE, "readwrite");
  const { store } = transaction;
  const [own, keys, values, ...above] = await Promise.all([
    store.get(source),
    store.getAllKeys(keysUnder(source)),
    store.getAll(keysUnder(source)),
    ...foldersAbove(source).map((folder) => store.get(folder)),
  ]);
  const entries: [string, FileOrigin][] = keys.map((key, index) => [
    key,
    toFileOrigin(values[index]),
  ]);

  if (own !== undefined) entries.unshift([source, toFileOrigin(own)]);

  if (entries.length > 0) {
    if (!keepSource) {
      await Promise.all(entries.map(([key]) => store.delete(key)));
    }
    await Promise.all(
      entries.map(([key, origin]) =>
        store.put(origin, rebase(key, source, target))
      )
    );
  } else {
    const inherited = above.find((entry) => entry !== undefined);
    const origin =
      inherited === undefined ? fromAppData : toFileOrigin(inherited);

    if (origin) await store.put(origin, target);
  }

  await transaction.done;
};

export const moveFileOrigins = (from: string, to: string): Promise<void> =>
  transferOrigins(from, to, false);

export const copyFileOrigins = (from: string, to: string): Promise<void> =>
  transferOrigins(from, to, true);

export const removeFileOrigins = async (path: string): Promise<void> => {
  const key = originPath(path);

  if (!key || key === "/" || !hasOriginsDb()) return;

  const db = await openOriginsDb();
  const transaction = db.transaction(FILE_ORIGINS_STORE, "readwrite");

  await Promise.all([
    transaction.store.delete(key),
    transaction.store.delete(keysUnder(key)),
  ]);
  await transaction.done;
};

const appNameFor = async (appId: string): Promise<string> => {
  if (!appId) return UNKNOWN_APP_NAME;

  try {
    const name = (await installedApp(appId))?.manifest.name;

    if (name) return name;
  } catch {
    // empty
  }

  return getBuiltInApp(appId)?.entry.name || appId;
};

export const onlineImagesBlockFor = async (
  path: string
): Promise<OnlineImagesBlock | undefined> => {
  const key = originPath(path);

  if (!key || !hasOriginsDb()) return undefined;

  let origin: FileOrigin | undefined;

  try {
    origin = (await getFileOrigin(key)) ?? (await appDataOrigin(key));
  } catch (error) {
    console.error("The origin of a file could not be read", error);
    origin = { appId: "", at: 0 };
  }

  return origin ? { appName: await appNameFor(origin.appId) } : undefined;
};


const readSources = new WeakMap<object, string>();

export const rememberReadSource = (data: object, path: string): void => {
  readSources.set(data, path);
};

export const readSourceOf = (data: object): string | undefined =>
  readSources.get(data);
