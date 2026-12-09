
export type PersistenceState =
  | "best-effort"
  | "persistent"
  | "unknown"
  | "unsupported";

export const ASKED_KEY = "autonomi-os-storage-persist-asked";

let state: PersistenceState = "unknown";
const listeners = new Set<() => void>();

const set = (next: PersistenceState): void => {
  if (state === next) return;
  state = next;
  listeners.forEach((listener) => listener());
};

export const subscribePersistence = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const persistenceSnapshot = (): PersistenceState => state;
export const serverPersistenceSnapshot = (): PersistenceState => "unknown";

const storageManager = (): StorageManager | undefined =>
  typeof navigator === "object" &&
  typeof navigator.storage?.persist === "function" &&
  typeof navigator.storage.persisted === "function"
    ? navigator.storage
    : undefined;

export const readPersistence = async (): Promise<PersistenceState> => {
  const manager = storageManager();

  if (!manager) {
    set("unsupported");
    return state;
  }

  try {
    set((await manager.persisted()) ? "persistent" : "best-effort");
  } catch {
    set("best-effort");
  }

  return state;
};

export const requestPersistence = async (): Promise<PersistenceState> => {
  const manager = storageManager();

  if (!manager) {
    set("unsupported");
    return state;
  }

  try {
    set((await manager.persist()) ? "persistent" : "best-effort");
  } catch {
    set("best-effort");
  }

  return state;
};

export const askPersistenceOnce = async (): Promise<PersistenceState> => {
  const read = await readPersistence();

  if (read !== "best-effort") return read;

  try {
    if (localStorage.getItem(ASKED_KEY)) return read;
    localStorage.setItem(ASKED_KEY, String(Date.now()));
  } catch {
    // empty
  }

  return requestPersistence();
};

export const resetPersistence = (): void => {
  state = "unknown";
};
