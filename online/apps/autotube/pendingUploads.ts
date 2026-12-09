import {
  type Catalog,
  type CatalogVideo,
  newVideoId,
  sourceKey,
} from "apps/autotube/catalog";
import { SUGGESTED_FOLDER } from "apps/autotube/folder";
import { os, type OsFolder, type UploadOutcome } from "apps/autotube/os";
import { sayInConsole } from "apps/autotube/sayInConsole";
import { withShare } from "apps/autotube/share";
import { readStored, writeStored } from "apps/autotube/storage";
import {
  isVideoName,
  moveToAddress,
  videoTypeOfName,
} from "apps/autotube/upload";
import {
  addingVideo,
  NO_DETAILS,
  type VideoDetails,
} from "apps/autotube/VideoFields";


const KEY = "pendingUploads";
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PENDING = 50;

export type EntryFields = Omit<CatalogVideo, "description" | "tags" | "title">;

export type PendingPlace = { at: number; catalogue: string; folder: string };

export type PendingUpload = PendingPlace &
  (
    | { contentType: string; key: string; kind: "move" }
    | {
        details: VideoDetails;
        fields: Omit<EntryFields, "source">;
        kind: "add";
      }
    | { kind: "share" }
  );

type Kept = Record<string, PendingUpload>;

const FOLDER_BEFORE = SUGGESTED_FOLDER;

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
        typeof pending.catalogue === "string" &&
        ["add", "move", "share"].includes(String(pending.kind))
          ? [
              [
                requestId,
                {
                  ...pending,
                  folder:
                    typeof pending.folder === "string"
                      ? pending.folder
                      : FOLDER_BEFORE,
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

  return `autotube-${[...bytes]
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

export const pendingPlace = ({
  folder,
  inFolder,
}: {
  folder?: OsFolder;
  inFolder?: string;
}): PendingPlace | undefined =>
  folder && inFolder !== undefined
    ? { at: Date.now(), catalogue: inFolder, folder: folder.folder }
    : undefined;

export const forgetWeekOld = (now = Date.now()): void => {
  const all = keptAll();
  const old = Object.entries(all).filter(
    ([, pending]) => now - pending.at >= KEPT_MS
  );

  if (old.length === 0) return;

  old.forEach(([, { catalogue, folder }]) =>
    sayInConsole(
      `[AutoTube] An upload for the catalog ${folder}/${catalogue} waited a week for it to be opened: what it was for is forgotten (the OS's record of uploads keeps any address).`
    )
  );
  keep(keptNow(now));
};

export const RETAINED_CODE = "retained";

export const isRetained = (outcome: UploadOutcome): boolean =>
  outcome.address === undefined && outcome.failure?.code === RETAINED_CODE;

export const entryForUnknown = ({
  address,
  name,
  size,
}: Pick<UploadOutcome, "address" | "name" | "size">):
  ((current: Catalog) => Catalog) | undefined => {
  if (!address || !isVideoName(name)) return undefined;

  const contentType = videoTypeOfName(name);

  return (current) =>
    current.videos.some(
      ({ source }) => sourceKey(source) === sourceKey({ address })
    )
      ? current
      : addingVideo(
          { ...NO_DETAILS, title: name.replace(/\.[^.]+$/, "") },
          {
            addedAt: new Date().toISOString(),
            ...(contentType && { contentType }),
            id: newVideoId(),
            ...(Number.isSafeInteger(size) && size > 0 && { size }),
            source: { address },
          }
        )(current);
};

export const changeFor = (
  pending: PendingUpload,
  { address, size }: Pick<UploadOutcome, "address" | "size">
): ((current: Catalog) => Catalog) | undefined => {
  if (!address) return undefined;

  switch (pending.kind) {
    case "add":
      return addingVideo(pending.details, {
        ...pending.fields,
        source: { address },
      });
    case "move":
      return moveToAddress(pending.key, address, pending.contentType, size);
    default:
      return (current) =>
        withShare(current, { address, at: new Date().toISOString() });
  }
};

export type ShownCatalog = {
  change: (change: (current: Catalog) => Catalog) => Promise<{ state: string }>;
  folder?: string;
  inFolder?: string;
};

export const finishUploads = async (
  outcomes: readonly UploadOutcome[],
  shown: ShownCatalog
): Promise<number> => {
  let wrote = 0;

  forgetWeekOld();

  const ended = outcomes.filter((outcome) => !isRetained(outcome));

  for (const outcome of ended) {
    const pending = pendingOf(outcome.requestId);
    const unknown = pending ? undefined : entryForUnknown(outcome);
    const change = pending ? changeFor(pending, outcome) : unknown;
    let done = !change;

    if (
      change &&
      (!pending ||
        (pending.catalogue === shown.inFolder &&
          pending.folder === shown.folder))
    ) {
      // eslint-disable-next-line no-await-in-loop
      const saved = await shown.change(change);

      done = saved.state === "saved" || saved.state === "unchanged";
      if (done) wrote += 1;
      if (unknown && saved.state === "saved") {
        sayInConsole(
          `[AutoTube] ${outcome.name} was uploaded at ${outcome.address ?? ""} with nothing kept of what it was for: it is added to the catalog ${shown.inFolder ?? ""} under its file's name.`
        );
      }
    }

    if (done) {
      dropPending(outcome.requestId);
      // eslint-disable-next-line no-await-in-loop
      await os()
        .autonomi.ack(outcome.requestId)
        .catch(() => {
          // empty
        });
    }
  }

  return wrote;
};
