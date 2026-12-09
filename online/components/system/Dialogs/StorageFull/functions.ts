import { displayText } from "components/apps/AppStore/functions";
import { type StorageFullRequest } from "components/system/Dialogs/StorageFull/types";
import { formatStorageSize } from "utils/apps/storageLimit";


export const STORAGE_FULL_PID = "StorageFull";
export const STORAGE_FULL_QUIET_MS = 2 * 60 * 1000;
export const STORAGE_FULL_NOTICE_ACTION = "Change limit";

const nameOf = ({
  identity,
  name,
}: Pick<StorageFullRequest, "identity" | "name">): string =>
  displayText(name, 48) || displayText(identity, 64) || "This app";

export const storageFullTitle = (
  request: Pick<StorageFullRequest, "identity" | "name">
): string => `Storage for ${nameOf(request)} is full`;

export const storageFullSummary = (
  request: Pick<StorageFullRequest, "identity" | "limit" | "name" | "used">
): string =>
  `${nameOf(request)} is using ${formatStorageSize(request.used)} of ${formatStorageSize(
    request.limit
  )} and cannot save more.`;

export const storageFullText = (
  request: Pick<StorageFullRequest, "identity" | "limit" | "name" | "used">
): string =>
  `${storageFullSummary(request)} Increase its storage limit, or clear some of its data.`;

export const storageFullNoticeId = (identity: string): string =>
  `storage-full:${identity}`;

export type StorageFullKind = "dialog" | "notice";

export type StorageFullGate = {
  claim: (identity: string, limit: number, kind?: StorageFullKind) => boolean;
  release: (identity: string, kind?: StorageFullKind) => void;
};

type KindEntry = {
  closedAt?: number;
  open: boolean;
};

type AppEntry = Partial<Record<StorageFullKind, KindEntry>> & {
  limit: number;
};

export const createStorageFullGate = (
  now: () => number = () => Date.now(),
  quietMs = STORAGE_FULL_QUIET_MS
): StorageFullGate => {
  const apps = new Map<string, AppEntry>();
  const holdsBack = (entry: KindEntry | undefined): boolean => {
    if (!entry) return false;
    if (entry.open) return true;
    if (entry.closedAt === undefined) return false;

    const since = now() - entry.closedAt;

    return since >= 0 && since < quietMs;
  };

  return {
    claim: (identity, limit, kind = "dialog") => {
      const app: AppEntry = apps.get(identity) ?? { limit };

      if (app.limit !== limit) {
        for (const held of ["dialog", "notice"] as const) {
          const entry = app[held];

          if (entry) app[held] = { open: entry.open };
        }
        app.limit = limit;
      }
      apps.set(identity, app);

      const kinds: StorageFullKind[] =
        kind === "dialog" ? ["dialog"] : ["dialog", "notice"];

      if (kinds.some((held) => holdsBack(app[held]))) return false;

      app[kind] = { open: true };

      return true;
    },
    release: (identity, kind = "dialog") => {
      const app = apps.get(identity);

      if (app?.[kind]?.open) app[kind] = { closedAt: now(), open: false };
    },
  };
};

export const storageFullDialogs = createStorageFullGate();
