import { basename, dirname, join } from "path";
import { AUTONOMI_SYNC_RECORDS } from "utils/apps/fileSync";
import { AUTONOMI_UPLOADS_HISTORY } from "utils/apps/uploads";
import { OS_APP_DATA_FOLDER } from "utils/assistant/folders";
import {
  SESSION_FILE,
  START_MENU_PATH,
  SYSTEM_FILES,
  SYSTEM_PATHS,
} from "utils/constants";


export const APP_DATA_ROOT = "/AppData";

const PROTECTED_PATHS = new Set([
  SESSION_FILE,
  START_MENU_PATH,
  APP_DATA_ROOT,
  OS_APP_DATA_FOLDER,
  ...SYSTEM_PATHS,
]);

const PROTECTED_RECORDS = [AUTONOMI_SYNC_RECORDS, AUTONOMI_UPLOADS_HISTORY];

const isProtectedRecord = (path: string): boolean =>
  PROTECTED_RECORDS.some(
    (file) =>
      path === file || (path.startsWith(`${file}.`) && path.endsWith(".bad"))
  );

const normalizePath = (path: string): string => {
  const normalized = join("/", path);

  return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
};

export const APP_DATA_FOLDERS: readonly string[] = [
  APP_DATA_ROOT,
  OS_APP_DATA_FOLDER,
];

export const isAppDataPath = (path: unknown): boolean => {
  if (typeof path !== "string" || !path.startsWith("/")) return false;

  const normalized = normalizePath(path);

  return APP_DATA_FOLDERS.some(
    (folder) => normalized === folder || normalized.startsWith(`${folder}/`)
  );
};

export const isOsRecord = (path: unknown): boolean =>
  typeof path === "string" &&
  path.startsWith("/") &&
  isProtectedRecord(normalizePath(path));

export const isProtectedPath = (path: unknown): boolean => {
  if (typeof path !== "string" || !path.startsWith("/")) return true;

  const normalized = normalizePath(path);

  if (normalized === "/") return false;
  if (SYSTEM_FILES.has(basename(normalized))) return true;
  if (dirname(normalized) === "/" && basename(normalized).startsWith(".")) {
    return true;
  }
  if (isProtectedRecord(normalized)) return true;

  return [...PROTECTED_PATHS].some(
    (hidden) => normalized === hidden || normalized.startsWith(`${hidden}/`)
  );
};

export const appDataFolder = (identity: string): string | undefined =>
  /^[a-z0-9][a-z0-9.-]{1,62}$/.test(identity)
    ? join(APP_DATA_ROOT, identity)
    : undefined;

export const isUnderFolder = (path: string, folder: string): boolean =>
  path.startsWith(`${folder}/`) && path.length > folder.length + 1;

export type FileHandleEntry = {
  folder?: string;
  path: string;
  writable: boolean;
};

export type FileHandleOptions = {
  folder?: string;
  writable: boolean;
};

export type FileHandleTable = {
  create: (path: string, options: FileHandleOptions) => string;
  grantWrite: (handle: string) => void;
  resolve: (handle: unknown) => FileHandleEntry | undefined;
  revoke: (handle: string) => void;
  revokeAll: () => void;
  readonly size: number;
};

export const HANDLE_BYTES = 16;
export const MAX_HANDLES = 4096;

const HANDLE_PATTERN = /^[0-9a-f]{32}$/;

export const isFileHandle = (value: unknown): value is string =>
  typeof value === "string" && HANDLE_PATTERN.test(value);

export const createHandleId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(HANDLE_BYTES));

  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const createFileHandleTable = (identity?: string): FileHandleTable => {
  const entries = new Map<string, FileHandleEntry>();
  const ownFolder = appDataFolder(identity ?? "");

  return {
    create: (path, { folder, writable }) => {
      if (typeof path !== "string" || !path.startsWith("/")) {
        throw new TypeError("a handle needs an absolute path");
      }

      const normalized = normalizePath(path);

      if (
        isProtectedPath(normalized) &&
        !(ownFolder && isUnderFolder(normalized, ownFolder))
      ) {
        throw new Error("that path cannot be handed to an app");
      }

      let handle = createHandleId();

      while (entries.has(handle)) handle = createHandleId();

      while (entries.size >= MAX_HANDLES) {
        const oldest = entries.keys().next().value;

        if (oldest === undefined) break;
        entries.delete(oldest);
      }

      entries.set(handle, {
        ...(folder !== undefined && { folder }),
        path: normalized,
        writable,
      });

      return handle;
    },
    grantWrite: (handle) => {
      const entry = entries.get(handle);

      if (entry) entries.set(handle, { ...entry, writable: true });
    },
    resolve: (handle) => {
      const entry = isFileHandle(handle) ? entries.get(handle) : undefined;

      return entry ? { ...entry } : undefined;
    },
    revoke: (handle) => {
      entries.delete(handle);
    },
    revokeAll: () => {
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
};
