import {
  mergeSavedApps,
  mergeSavedCatalogs,
  type SavedApp,
  savedAppsHere,
  type SavedCatalog,
  savedCatalogsHere,
  savedText,
} from "utils/apps/appSnapshot";
import {
  downloadFromAutonomi,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import {
  loadSyncRecords,
  MAX_SYNC_RECORDS,
  type SyncRecord,
  syncSnapshot,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import {
  buildListPayload,
  isListPayloadError,
  type ListPayload,
  MAX_LIST_PAYLOAD_BYTES,
  openListPayload,
} from "utils/apps/listBackup";
import {
  deriveListKeys,
  isListKeyError,
  type ListKeys,
} from "utils/apps/listKey";
import {
  type BackupQuestion,
  type BackupStep,
  CANCELLED_TEXT,
  KEPT_NOT_STORED_TEXT,
  type KeptPointerState,
  keptPointerStates,
  publishList,
  readListAddress,
  storeKeptStatesOf,
  STORING_KEPT_TEXT,
} from "utils/apps/listPointer";
import {
  type KeptAntFile,
  mergeAntFiles,
  privateAntFiles,
  sameAntFiles,
} from "utils/apps/privateAntFiles";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { connectWallet, getCurrentUser } from "utils/wallet";
import { isWalletRejection } from "utils/walletPayment";


type LastListBackup = {
  at: number;
  files: number;
  listAddress: string;
  pointerAddress: string;
  readAt?: number;
};

export type BackupIncluded = {
  antPaths: ReadonlySet<string>;
  readAt: number;
  wallet: string;
};

export type ListBackupSnapshot = {
  agreed: boolean;
  askedIn?: string;
  backups: Readonly<Record<string, LastListBackup>>;
  ended?: ListBackupEnd["status"];
  included?: BackupIncluded;
  question?: BackupQuestion;
  running: boolean;
  startedBy?: string;
  step?: BackupStep;
  text?: string;
};

export type ListBackupEnd = {
  status: "busy" | "cancelled" | "failed" | "published" | "unchanged";
  text: string;
};

export type BackupAsk = (question: BackupQuestion) => Promise<boolean>;

export type BackupAskAlone = (
  question: BackupQuestion,
  answer: (pay: boolean) => void
) => () => void;

export const LIST_BACKUPS_KEY = "autonomi-os-list-backups";

const CONNECTING_WALLET_TEXT = "Connect your wallet in its window…";
const CONNECT_WALLET_TEXT = "Connect a wallet to save the OS snapshot.";
const READING_RECORDS_TEXT = "Reading the list of uploaded files…";
export const READING_LIST_TEXT = "Reading the OS snapshot saved now…";
export const NOTHING_TO_BACK_UP_TEXT =
  "There is nothing to save yet: no file has been uploaded from this OS.";
export const UP_TO_DATE_TEXT =
  "The OS snapshot on the network is up to date, so nothing was paid.";
export const BUSY_TEXT = "The OS snapshot is being saved.";
export const NOTICE_PLACE = "the notice at the bottom right";
export const PRICE_ASKED_TEXT =
  "The price is on show: answer Pay or Cancel below, or in the notice at the bottom right.";
export const askedElsewhereText = (place = NOTICE_PLACE): string =>
  `The price is on show in ${place}: answer there to go on.`;
export const LIST_UNREADABLE_TEXT =
  "The OS snapshot saved now could not be read, so it was not replaced, and nothing was paid:";

const ADDRESS_PATTERN = /^[\da-f]{64}$/;
const UPLOAD_FIELDS: (keyof SyncRecord)[] = [
  "path",
  "address",
  "dataMap",
  "blake3",
  "size",
  "uploadedAt",
  "contentType",
  "name",
];

export const backedUpText = (files: number, apps = 0): string =>
  `The OS snapshot is saved: ${[
    (files > 0 || apps === 0) && `${files} ${files === 1 ? "file" : "files"}`,
    apps > 0 && `${apps} ${apps === 1 ? "app" : "apps"}`,
  ]
    .filter(Boolean)
    .join(" and ")}.`;
export const CHECKING_TEXT = "Checking that a new browser finds it…";
export const unseenText = (
  files: number,
  listAddress: string,
  apps = 0
): string =>
  `${backedUpText(files, apps)} A new browser does not find it through your wallet yet. Keep this address: with your wallet connected, Load OS snapshot opens it from any browser: ${listAddress}`;

const isLastBackup = (value: unknown): value is LastListBackup => {
  if (typeof value !== "object" || value === null) return false;

  const { at, files, listAddress, pointerAddress, readAt } = value as Partial<
    Record<keyof LastListBackup, unknown>
  >;

  return (
    (readAt === undefined ||
      (typeof readAt === "number" && Number.isFinite(readAt))) &&
    typeof at === "number" &&
    Number.isFinite(at) &&
    typeof files === "number" &&
    Number.isSafeInteger(files) &&
    typeof listAddress === "string" &&
    ADDRESS_PATTERN.test(listAddress) &&
    typeof pointerAddress === "string" &&
    ADDRESS_PATTERN.test(pointerAddress)
  );
};

const readBackups = (): Record<string, LastListBackup> => {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(LIST_BACKUPS_KEY) ?? "{}"
    );

    return typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value).filter(
            (entry): entry is [string, LastListBackup] => isLastBackup(entry[1])
          )
        )
      : {};
  } catch {
    return {};
  }
};

const NOT_RUNNING: ListBackupSnapshot = {
  agreed: false,
  backups: {},
  running: false,
};

let state: ListBackupSnapshot = NOT_RUNNING;
let backupsRead = false;
const listeners = new Set<() => void>();

const publish = (next: Partial<ListBackupSnapshot>): void => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

export const subscribeListBackup = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const listBackupSnapshot = (): ListBackupSnapshot => {
  if (!backupsRead) {
    backupsRead = true;
    state = { ...state, backups: readBackups() };
  }

  return state;
};

export const serverListBackupSnapshot = (): ListBackupSnapshot => NOT_RUNNING;

const noteBackup = (wallet: string, backup: LastListBackup): void => {
  const backups = { ...readBackups(), [wallet]: backup };

  try {
    localStorage.setItem(LIST_BACKUPS_KEY, JSON.stringify(backups));
  } catch {
    // empty
  }

  backupsRead = true;
  publish({ backups });
};

export const noteStoredStates = (stored: readonly KeptPointerState[]): void =>
  stored.forEach(({ files, paidAt, pointer, target, wallet }) =>
    noteBackup(wallet, {
      at: paidAt,
      files,
      listAddress: target,
      pointerAddress: pointer,
    })
  );

const sameUpload = (a: SyncRecord, b: SyncRecord): boolean =>
  UPLOAD_FIELDS.every((field) => a[field] === b[field]);

const mergeRecords = (
  here: Iterable<SyncRecord>,
  backedUp: Iterable<SyncRecord>
): SyncRecord[] => {
  const byPath = new Map<string, SyncRecord>();

  for (const record of backedUp) byPath.set(record.path, record);
  for (const record of here) {
    const other = byPath.get(record.path);

    if (!other || other.uploadedAt <= record.uploadedAt) {
      byPath.set(record.path, record);
    }
  }

  return [...byPath.values()]
    .sort((a, b) => b.uploadedAt - a.uploadedAt)
    .slice(0, MAX_SYNC_RECORDS);
};

const recordsHashOf = (
  records: readonly SyncRecord[],
  antFiles: readonly KeptAntFile[] = [],
  saved = ""
): Promise<string> =>
  blake3Hex(
    Buffer.from(
      JSON.stringify(
        [...records].sort((a, b) =>
          a.path < b.path ? -1 : a.path > b.path ? 1 : 0
        ),
        UPLOAD_FIELDS
      ) +
        (antFiles.length > 0
          ? JSON.stringify(
              antFiles.map(({ bytes, path }) => [
                path,
                Buffer.from(bytes).toString("base64"),
              ])
            )
          : "") +
        saved
    )
  );

const sameList = (
  records: readonly SyncRecord[],
  backedUp: readonly SyncRecord[]
): boolean => {
  if (records.length !== backedUp.length) return false;

  const byPath = new Map(backedUp.map((record) => [record.path, record]));

  return records.every((record) => {
    const other = byPath.get(record.path);

    return other !== undefined && sameUpload(record, other);
  });
};

export type BackedUpList = { listAddress: string; payload: ListPayload };

export const readBackedUpList = async (
  keys: Pick<ListKeys, "listKey" | "pointerAddress">,
  {
    notFound = "none",
    signal,
  }: { notFound?: "fail" | "none"; signal?: AbortSignal } = {}
): Promise<BackedUpList | null> => {
  const listAddress = await readListAddress(keys.pointerAddress, { signal });

  // eslint-disable-next-line unicorn/no-null -- none backed up
  if (!listAddress) return null;

  let bytes: Uint8Array;

  try {
    bytes = await downloadFromAutonomi(listAddress, {
      maxBytes: MAX_LIST_PAYLOAD_BYTES,
      signal,
    });
  } catch (error) {
    if (
      notFound === "none" &&
      isAutonomiDownloadError(error) &&
      error.reason === "not-found"
    ) {
      // eslint-disable-next-line unicorn/no-null -- none to read
      return null;
    }

    throw error;
  }

  return { listAddress, payload: await openListPayload(bytes, keys.listKey) };
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const sentence = (text: string): string =>
  /[!.?…]$/.test(text) ? text : `${text}.`;

let runningBackup: Promise<ListBackupEnd> | undefined;

const say = (text: string, step?: BackupStep): void =>
  publish(step ? { step, text } : { text });

const runBackup = async (
  ask: BackupAsk,
  signal: AbortSignal,
  askedIn?: string
): Promise<ListBackupEnd> => {
  const end = (
    status: ListBackupEnd["status"],
    text: string
  ): ListBackupEnd => {
    publish({ ended: status, text });

    return { status, text };
  };

  if (!autonomiAllowed()) return end("failed", AUTONOMI_OFF_TEXT);

  if (!getCurrentUser()) {
    say(CONNECTING_WALLET_TEXT);

    try {
      await connectWallet("payment");
    } catch (error) {
      return end(
        "failed",
        isWalletRejection(error) || !(error instanceof Error)
          ? CONNECT_WALLET_TEXT
          : `${CONNECT_WALLET_TEXT} ${error.message}`
      );
    }
  }

  say(READING_RECORDS_TEXT);
  await loadSyncRecords();

  let keys: ListKeys;

  try {
    keys = await deriveListKeys({ onStatus: say });
  } catch (error) {
    return end(
      "failed",
      isListKeyError(error) ? error.message : sentence(messageOf(error))
    );
  }

  if (signal.aborted) {
    return end("cancelled", CANCELLED_TEXT);
  }

  if (keptPointerStates(keys.pointerAddress).length > 0) {
    say(STORING_KEPT_TEXT);

    try {
      noteStoredStates(await storeKeptStatesOf(keys.pointerAddress, signal));
    } catch {
      return signal.aborted
        ? end("cancelled", CANCELLED_TEXT)
        : end("failed", KEPT_NOT_STORED_TEXT);
    }
  }

  say(READING_LIST_TEXT);

  let backedUp: BackedUpList | null;

  try {
    backedUp = await readBackedUpList(keys, { signal });
  } catch (error) {
    if (signal.aborted) {
      return end("cancelled", CANCELLED_TEXT);
    }

    return end(
      "failed",
      `${LIST_UNREADABLE_TEXT} ${sentence(
        isListPayloadError(error) ? error.message : messageOf(error)
      )}`
    );
  }

  const readAt = Date.now();
  const here = [...syncSnapshot().records.values()];
  const antFilesHere = await privateAntFiles();
  const appsHere = await savedAppsHere().catch(
    (): SavedApp[] | undefined => undefined
  );
  let catalogsHere: SavedCatalog[] | undefined;

  try {
    catalogsHere = savedCatalogsHere();
  } catch {
    // empty
  }

  const merged = mergeRecords(here, backedUp?.payload.records ?? []);
  const antFiles = mergeAntFiles(
    antFilesHere,
    backedUp?.payload.autonomiFiles ?? []
  );
  const apps = mergeSavedApps(appsHere ?? [], backedUp?.payload.apps ?? []);
  const catalogs = mergeSavedCatalogs(
    catalogsHere ?? [],
    backedUp?.payload.catalogs ?? []
  );
  const saved = savedText(apps, catalogs);
  const files = merged.length + antFiles.length;
  const included: BackupIncluded = {
    antPaths: new Set(antFiles.map(({ path }) => path)),
    readAt,
    wallet: keys.wallet,
  };

  if (files === 0 && saved === "") {
    return end("unchanged", NOTHING_TO_BACK_UP_TEXT);
  }
  if (
    backedUp &&
    sameList(merged, backedUp.payload.records) &&
    sameAntFiles(antFiles, backedUp.payload.autonomiFiles ?? []) &&
    saved ===
      savedText(backedUp.payload.apps ?? [], backedUp.payload.catalogs ?? [])
  ) {
    publish({ included });

    return end("unchanged", UP_TO_DATE_TEXT);
  }

  const bytes = await buildListPayload(merged, keys, undefined, antFiles, {
    apps,
    catalogs,
  });
  const outcome = await publishList(
    bytes,
    keys,
    { askedIn, confirm: ask, onStatus: say, signal },
    { files, recordsHash: await recordsHashOf(merged, antFiles, saved) }
  );

  if (outcome.status !== "published") return end(outcome.status, outcome.text);

  noteBackup(keys.wallet, {
    at: Date.now(),
    files,
    listAddress: outcome.listAddress,
    pointerAddress: keys.pointerAddress,
    readAt,
  });
  publish({ included });

  say(CHECKING_TEXT, "pointer");

  const seen = await readListAddress(keys.pointerAddress, { signal }).catch(
    (): undefined => undefined
  );

  return end(
    "published",
    seen === outcome.listAddress
      ? backedUpText(files, apps.length)
      : unseenText(files, outcome.listAddress, apps.length)
  );
};

export const backUpList = (
  ask: BackupAsk,
  signal: AbortSignal = new AbortController().signal,
  startedBy?: string,
  askedIn?: string
): Promise<ListBackupEnd> => {
  if (runningBackup) {
    return Promise.resolve({ status: "busy", text: BUSY_TEXT });
  }

  publish({
    agreed: false,
    askedIn: undefined,
    ended: undefined,
    question: undefined,
    running: true,
    startedBy,
    step: "connect",
    text: undefined,
  });

  const askAndAgree: BackupAsk = async (question) => {
    publish({
      askedIn,
      text: startedBy ? PRICE_ASKED_TEXT : askedElsewhereText(askedIn),
      ...(question.kind !== "more" && { step: "pay" }),
    });

    const pay = await ask(question);

    if (pay) publish({ agreed: true });

    return pay;
  };
  const running = runBackup(askAndAgree, signal, askedIn)
    .catch((error: unknown) => {
      const text = `The OS snapshot could not be saved: ${sentence(messageOf(error))}`;

      publish({ ended: "failed", text });

      const failed: ListBackupEnd = { status: "failed", text };

      return failed;
    })
    .finally(() => {
      runningBackup = undefined;
      publish({
        agreed: false,
        askedIn: undefined,
        question: undefined,
        running: false,
        step: undefined,
      });
    });

  runningBackup = running;

  return running;
};

const watching = new Map<string, number>();

type PendingQuestion = {
  answer: (pay: boolean) => void;
  askAlone?: BackupAskAlone;
  question: BackupQuestion;
  startedBy: string;
  withdraw?: () => void;
};

let pending: PendingQuestion | undefined;
let windowCancel: AbortController | undefined;

const askAloneToo = (): void => {
  const asked = pending;

  if (asked && !asked.withdraw && asked.askAlone) {
    asked.withdraw = asked.askAlone(asked.question, asked.answer);
  }
};

export const watchListBackup = (name: string): (() => void) => {
  watching.set(name, (watching.get(name) ?? 0) + 1);

  return () => {
    const left = (watching.get(name) ?? 1) - 1;

    if (left > 0) watching.set(name, left);
    else watching.delete(name);
  };
};

export const startListBackup = (
  startedBy: string,
  askAlone?: BackupAskAlone,
  askedIn?: string
): void => {
  if (runningBackup) return;

  const controller = new AbortController();
  const ask: BackupAsk = (question) =>
    new Promise((resolve) => {
      const asked: PendingQuestion = {
        answer: (pay) => {
          if (pending !== asked) return;

          pending = undefined;
          asked.withdraw?.();
          publish({ question: undefined });
          resolve(pay);
        },
        askAlone,
        question,
        startedBy,
      };

      pending = asked;
      publish({ question });
      askAloneToo();
    });

  windowCancel = controller;
  backUpList(
    ask,
    controller.signal,
    startedBy,
    askAlone ? NOTICE_PLACE : askedIn
  ).finally(() => {
    if (windowCancel === controller) windowCancel = undefined;
  });
};

export const answerListBackup = (pay: boolean): void => {
  pending?.answer(pay);
};

export const cancelListBackup = (): void => {
  if (state.agreed) return;

  pending?.answer(false);
  windowCancel?.abort();
};

export const resetListBackup = (): void => {
  runningBackup = undefined;
  backupsRead = false;
  state = NOT_RUNNING;
  pending = undefined;
  windowCancel = undefined;
  watching.clear();
  listeners.forEach((listener) => listener());
};
