import { type AppManifest, storageQuota } from "utils/apps/manifest";
import {
  abortTransaction,
  INSTALLED_STORE,
  isIdentity,
  isRecordObject,
  NOT_INSTALLED_ERROR_NAME,
  openAppsDb,
  STORAGE_STORE,
  toInstalledApp,
} from "utils/apps/packStore";
import { effectiveStorageLimit } from "utils/apps/storageLimit";


export { DEFAULT_STORAGE_QUOTA as DEFAULT_APP_STORAGE_QUOTA } from "utils/apps/manifest";
export const APP_STORAGE_KEY_MAX_LENGTH = 1024;
export const QUOTA_EXCEEDED_ERROR_NAME = "QuotaExceededError";
export const STORAGE_CHANGED_ERROR_NAME = "StorageChangedError";

export type AppStorageCondition = { ifStill: { value?: string } };

export type AppStorage = Record<string, string>;

export const quotaExceededError = (quota: number): Error =>
  Object.assign(
    new Error(`the app's storage quota of ${quota} bytes is full`),
    {
      name: QUOTA_EXCEEDED_ERROR_NAME,
    }
  );

const changedError = (key: string): Error =>
  Object.assign(
    new Error(`${JSON.stringify(key)} changed meanwhile: nothing written`),
    { name: STORAGE_CHANGED_ERROR_NAME }
  );

const notInstalledError = (identity: string): Error =>
  Object.assign(new Error(`${JSON.stringify(identity)} is not installed`), {
    name: NOT_INSTALLED_ERROR_NAME,
  });

export const isAppStorageKey = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= APP_STORAGE_KEY_MAX_LENGTH;

export const appStorageQuota = (manifest?: AppManifest): number =>
  storageQuota(manifest);

const isOtherBytes = (value: unknown): value is number =>
  typeof value === "number" &&
  value >= 0 &&
  (Number.isSafeInteger(value) || value === Number.POSITIVE_INFINITY);

export const appStorageSize = (storage: AppStorage): number =>
  Object.entries(storage).reduce(
    (total, [key, value]) => total + 2 * (key.length + value.length),
    0
  );

export const cleanAppStorage = (value: unknown): AppStorage =>
  Object.fromEntries(
    isRecordObject(value)
      ? Object.entries(value).filter(
          (entry): entry is [string, string] =>
            isAppStorageKey(entry[0]) && typeof entry[1] === "string"
        )
      : []
  );

export const withoutAppStorageItem = (
  storage: AppStorage,
  key: string
): AppStorage =>
  Object.fromEntries(
    Object.entries(storage).filter(([entryKey]) => entryKey !== key)
  );

export const withAppStorageItem = (
  storage: AppStorage,
  key: string,
  value: string,
  quota: number,
  otherBytes = 0
): AppStorage => {
  const next = Object.fromEntries([
    ...Object.entries(storage).filter(([entryKey]) => entryKey !== key),
    [key, value],
  ]);
  const size = appStorageSize(next);

  if (size + otherBytes > quota && size > appStorageSize(storage)) {
    throw quotaExceededError(quota);
  }

  return next;
};

export const getAppStorage = async (identity: string): Promise<AppStorage> => {
  if (!isIdentity(identity)) return {};

  const db = await openAppsDb();

  return cleanAppStorage(await db.get(STORAGE_STORE, identity));
};

export const getAppStorageItem = async (
  identity: string,
  key: string
): Promise<string | undefined> => {
  if (!isAppStorageKey(key)) return undefined;

  const storage = await getAppStorage(identity);

  return Object.hasOwn(storage, key) ? storage[key] : undefined;
};

export const getAppStorageKeys = async (identity: string): Promise<string[]> =>
  Object.keys(await getAppStorage(identity));

export const getAppStorageSize = async (identity: string): Promise<number> =>
  appStorageSize(await getAppStorage(identity));

export const setAppStorageItem = async (
  identity: string,
  key: string,
  value: string,
  otherBytes: number,
  condition?: AppStorageCondition
): Promise<number> => {
  if (!isAppStorageKey(key)) {
    throw new TypeError(
      `key must be text of 1 to ${APP_STORAGE_KEY_MAX_LENGTH} characters`
    );
  }
  if (typeof value !== "string") throw new TypeError("value must be text");
  if (!isOtherBytes(otherBytes)) {
    throw new TypeError("otherBytes must be a whole number of bytes");
  }
  if (!isIdentity(identity)) throw notInstalledError(String(identity));

  const db = await openAppsDb();
  const transaction = db.transaction(
    [INSTALLED_STORE, STORAGE_STORE],
    "readwrite"
  );

  try {
    const app = toInstalledApp(
      await transaction.objectStore(INSTALLED_STORE).get(identity)
    );

    if (!app) throw notInstalledError(identity);

    const storageStore = transaction.objectStore(STORAGE_STORE);
    const current = cleanAppStorage(await storageStore.get(identity));

    if (condition) {
      const now = Object.hasOwn(current, key) ? current[key] : undefined;

      if (now === value) {
        await transaction.done;

        return appStorageSize(current);
      }
      if (now !== condition.ifStill.value) throw changedError(key);
    }

    const next = withAppStorageItem(
      current,
      key,
      value,
      effectiveStorageLimit(app),
      otherBytes
    );

    await Promise.all([storageStore.put(next, identity), transaction.done]);

    return appStorageSize(next);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }
};

export const removeAppStorageItem = async (
  identity: string,
  key: string
): Promise<number | undefined> => {
  if (!isIdentity(identity) || !isAppStorageKey(key)) return undefined;

  const db = await openAppsDb();
  const transaction = db.transaction(STORAGE_STORE, "readwrite");

  try {
    const storage = cleanAppStorage(await transaction.store.get(identity));

    if (Object.hasOwn(storage, key)) {
      const next = withoutAppStorageItem(storage, key);

      await Promise.all([
        Object.keys(next).length === 0
          ? transaction.store.delete(identity)
          : transaction.store.put(next, identity),
        transaction.done,
      ]);

      return appStorageSize(next);
    }

    await transaction.done;

    return appStorageSize(storage);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }
};

export const replaceAppStorage = async (
  identity: string,
  storage: AppStorage
): Promise<void> => {
  if (!isIdentity(identity)) throw notInstalledError(String(identity));

  const next = cleanAppStorage(storage);
  const db = await openAppsDb();
  const transaction = db.transaction(
    [INSTALLED_STORE, STORAGE_STORE],
    "readwrite"
  );

  try {
    if (
      !toInstalledApp(
        await transaction.objectStore(INSTALLED_STORE).get(identity)
      )
    ) {
      throw notInstalledError(identity);
    }

    const storageStore = transaction.objectStore(STORAGE_STORE);

    await Promise.all([
      Object.keys(next).length === 0
        ? storageStore.delete(identity)
        : storageStore.put(next, identity),
      transaction.done,
    ]);
  } catch (error) {
    abortTransaction(transaction);
    throw error;
  }
};

export const clearAppStorage = async (identity: string): Promise<void> => {
  if (!isIdentity(identity)) return;

  const db = await openAppsDb();

  await db.delete(STORAGE_STORE, identity);
};
