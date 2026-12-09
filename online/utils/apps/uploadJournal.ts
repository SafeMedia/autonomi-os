import { type DBSchema, type IDBPDatabase } from "idb";


export type JournalPayment = "agreed" | "sent" | "unpaid";

export type JournalBatchFile = {
  address?: string;
  contentType: string;
  dataMap?: string;
  key: string;
  name: string;
  path?: string;
  records: number;
  requestId?: string;
  sessionId: string;
  size: number;
  stored: boolean;
  visibility: "private" | "public";
};

export type JournalBatchRecord = {
  address: string;
  index: number;
  sessionId: string;
  size: number;
};

export type JournalBatch = {
  files: JournalBatchFile[];
  records: JournalBatchRecord[];
};

export type JournalEntry = {
  agreedAt?: number;
  app?: { identity: string; requestId?: string };
  batch?: JournalBatch;
  checkpoint?: string;
  contentType: string;
  cost?: { atto: string; text: string };
  id: string;
  lastModified?: number;
  legacy?: true;
  name: string;
  path?: string;
  payment: JournalPayment;
  size: number;
  source: string;
  startedAt: number;
};

export type JournalStore = {
  delete: (id: string) => Promise<void>;
  entries: () => Promise<JournalEntry[]>;
  put: (entry: JournalEntry) => Promise<void>;
};

export type UploadJournal = {
  agreed: (cost: { atto: string; text: string }) => Promise<void>;
  checkpoint: (checkpoint: string) => Promise<void>;
  current: () => JournalEntry;
  forget: () => Promise<void>;
  release: () => void;
  replaceBatch: (batch: JournalBatch) => Promise<void>;
  sent: () => Promise<void>;
};

export const JOURNAL_DB_NAME = "autonomi-os-upload-journal";
const JOURNAL_DB_VERSION = 1;
const UPLOADS_STORE = "uploads";
export const UPLOAD_LOCK_PREFIX = "autonomi-os-upload:";
export const SDK_STAGING_DB_NAME = "autonomi-browser-sdk-upload-staging";
const SDK_CHECKPOINTS_STORE = "checkpoints";
export const LEGACY_UPLOAD_NAME =
  "An upload an earlier version of the OS began";
export const LEGACY_UPLOAD_SOURCE = "Autonomi OS";
const LEGACY_PREFIX = "legacy-";

interface JournalDb extends DBSchema {
  uploads: { key: string; value: JournalEntry };
}

let databasePromise: Promise<IDBPDatabase<JournalDb>> | undefined;

const database = (): Promise<IDBPDatabase<JournalDb>> => {
  databasePromise ??= import("idb").then(({ openDB }) =>
    openDB<JournalDb>(JOURNAL_DB_NAME, JOURNAL_DB_VERSION, {
      upgrade: (upgrading) => {
        upgrading.createObjectStore(UPLOADS_STORE, { keyPath: "id" });
      },
    })
  );

  databasePromise.catch(() => {
    databasePromise = undefined;
  });

  return databasePromise;
};

const indexedDbStore: JournalStore = {
  delete: async (id) => {
    await (await database()).delete(UPLOADS_STORE, id);
  },
  entries: async () => (await database()).getAll(UPLOADS_STORE),
  put: async (entry) => {
    const transaction = (await database()).transaction(
      UPLOADS_STORE,
      "readwrite",
      { durability: "strict" }
    );

    await transaction.store.put(entry);
    await transaction.done;
  },
};

let store: JournalStore = indexedDbStore;

export const setJournalStore = (next?: JournalStore): void => {
  store = next ?? indexedDbStore;
};

const hasLocks = (): boolean =>
  typeof navigator !== "undefined" &&
  typeof navigator.locks?.request === "function";

const noLock = (): void => {
  // empty
};

const goOn = (): void => {
  // empty
};

const holdLock = (id: string): (() => void) => {
  if (!hasLocks()) return noLock;

  let release = noLock;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  navigator.locks
    .request(`${UPLOAD_LOCK_PREFIX}${id}`, () => held)
    .catch(() => {
      // empty
    });

  return () => release();
};

const runningUploads = async (): Promise<Set<string>> => {
  if (!hasLocks() || typeof navigator.locks.query !== "function") {
    return new Set();
  }

  try {
    const { held = [] } = await navigator.locks.query();

    return new Set(
      held
        .map(({ name }) => name ?? "")
        .filter((name) => name.startsWith(UPLOAD_LOCK_PREFIX))
        .map((name) => name.slice(UPLOAD_LOCK_PREFIX.length))
    );
  } catch {
    return new Set();
  }
};

export const journalUpload = (
  entry: Omit<JournalEntry, "payment"> & { payment?: JournalPayment }
): UploadJournal => {
  let current: JournalEntry = { payment: "unpaid", ...entry };
  let written = current.checkpoint !== undefined;
  let done = false;
  let writes: Promise<unknown> = Promise.resolve();
  const release = holdLock(entry.id);
  const write = async (): Promise<void> => {
    if (done || !written) return;

    const now = current;
    const run = writes.then(() => store.put(now));

    writes = run.catch(goOn);

    try {
      await run;
    } catch (error) {
      console.error(`The upload journal did not keep ${now.name}`, error);
    }
  };

  return {
    agreed: (cost) => {
      current = { ...current, agreedAt: Date.now(), cost, payment: "agreed" };

      return write();
    },
    checkpoint: (checkpoint) => {
      current = { ...current, checkpoint };
      written = true;

      return write();
    },
    current: () => current,
    forget: async () => {
      if (done) return;

      done = true;
      await writes;
      release();
      await store.delete(current.id).catch(() => {
        // empty
      });
    },
    release: () => {
      done = true;
      writes.then(() => release()).catch(goOn);
    },
    replaceBatch: (batch) => {
      current = { ...current, batch };
      return write();
    },
    sent: () => {
      current = { ...current, payment: "sent" };

      return write();
    },
  };
};

const leftEntries = async (ofBatches: boolean): Promise<JournalEntry[]> => {
  let entries: JournalEntry[];

  try {
    entries = await store.entries();
  } catch {
    return [];
  }

  const running = await runningUploads();
  const left: JournalEntry[] = [];

  for (const entry of entries.filter(
    (candidate) => (candidate.batch !== undefined) === ofBatches
  )) {
    if (!running.has(entry.id)) {
      if (entry.payment === "unpaid" || !entry.checkpoint) {
        store.delete(entry.id).catch(() => {
          // empty
        });
      } else {
        left.push(entry);
      }
    }
  }

  return left.sort((a, b) => b.startedAt - a.startedAt);
};

export const leftUploads = (): Promise<JournalEntry[]> => leftEntries(false);

export const leftBatches = (): Promise<JournalEntry[]> => leftEntries(true);

export const forgetLeftUpload = (id: string): Promise<void> =>
  store.delete(id).catch(() => {
    // empty
  });

export const importLegacyCheckpoints = async (): Promise<number> => {
  if (
    typeof indexedDB === "undefined" ||
    typeof indexedDB.databases !== "function"
  ) {
    return 0;
  }

  try {
    const listed = await indexedDB.databases();

    if (!listed.some(({ name }) => name === SDK_STAGING_DB_NAME)) return 0;

    const { openDB } = await import("idb");
    const sdk = await openDB(SDK_STAGING_DB_NAME);

    try {
      if (!sdk.objectStoreNames.contains(SDK_CHECKPOINTS_STORE)) return 0;

      const reading = sdk.transaction(SDK_CHECKPOINTS_STORE, "readonly");
      const [keys, values] = await Promise.all([
        reading.store.getAllKeys(),
        reading.store.getAll(),
      ]);

      await reading.done;

      let moved = 0;

      for (const [index, key] of keys.entries()) {
        const checkpoint: unknown = values[index];

        if (
          typeof checkpoint === "string" &&
          checkpoint &&
          (typeof key === "string" || typeof key === "number")
        ) {
          // eslint-disable-next-line no-await-in-loop
          await store.put({
            checkpoint,
            contentType: "",
            id: `${LEGACY_PREFIX}${key}`,
            legacy: true,
            name: LEGACY_UPLOAD_NAME,
            payment: "agreed",
            size: 0,
            source: LEGACY_UPLOAD_SOURCE,
            startedAt: 0,
          });
          // eslint-disable-next-line no-await-in-loop
          await sdk.delete(SDK_CHECKPOINTS_STORE, key);
          moved += 1;
        }
      }

      return moved;
    } finally {
      sdk.close();
    }
  } catch {
    return 0;
  }
};
