import { SUGGESTED_FOLDER } from "apps/dbviewer/folder";
import { type OsFolder, type UploadOutcome } from "apps/dbviewer/os";
import { sayInConsole } from "apps/dbviewer/sayInConsole";
import { readStored, writeStored } from "apps/dbviewer/storage";


const KEY = "pendingUploads";
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PENDING = 50;

export type PendingPlace = { at: number; folder: string };

export type PendingUpload = PendingPlace & { kind: "version"; source: string };

type Kept = Record<string, PendingUpload>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const keptAll = (): Kept => {
  try {
    const parsed: unknown = JSON.parse(readStored(KEY) ?? "{}");

    if (!isRecord(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).flatMap(([requestId, pending]) =>
        isRecord(pending) &&
        typeof pending.at === "number" &&
        pending.kind === "version" &&
        typeof pending.source === "string"
          ? [
              [
                requestId,
                {
                  at: pending.at,
                  folder:
                    typeof pending.folder === "string"
                      ? pending.folder
                      : SUGGESTED_FOLDER,
                  kind: "version",
                  source: pending.source,
                },
              ],
            ]
          : []
      )
    ) as Kept;
  } catch {
    return {};
  }
};

const keptNow = (now = Date.now()): Kept =>
  Object.fromEntries(
    Object.entries(keptAll()).filter(
      ([, pending]) => now - pending.at < KEPT_MS
    )
  );

const keep = (kept: Kept): void => {
  const entries = Object.entries(kept)
    .sort(([, a], [, b]) => a.at - b.at)
    .slice(-MAX_PENDING);

  writeStored(KEY, JSON.stringify(Object.fromEntries(entries)));
};

export const newRequestId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));

  return `dbviewer-${[...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
};

export const keepPending = (requestId: string, pending: PendingUpload): void =>
  keep({ ...keptNow(), [requestId]: pending });

export const dropPending = (requestId: string): void => {
  const kept = keptNow();

  if (!(requestId in kept)) return;

  delete kept[requestId];
  keep(kept);
};

export const pendingOf = (requestId: string): PendingUpload | undefined =>
  keptNow()[requestId];

export const pendingPlace = (folder?: OsFolder): PendingPlace | undefined =>
  folder ? { at: Date.now(), folder: folder.folder } : undefined;

export const forgetWeekOld = (now = Date.now()): void => {
  const all = keptAll();
  const old = Object.entries(all).filter(
    ([, pending]) => now - pending.at >= KEPT_MS
  );

  if (old.length === 0) return;

  old.forEach(([, { folder }]) =>
    sayInConsole(
      `[DBViewer] An upload for the folder ${folder} waited a week for it to be opened: what it was for is forgotten (the OS's record of uploads keeps any address).`
    )
  );
  keep(keptNow(now));
};

export const RETAINED_CODE = "retained";

export const isRetained = (outcome: UploadOutcome): boolean =>
  outcome.address === undefined && outcome.failure?.code === RETAINED_CODE;
