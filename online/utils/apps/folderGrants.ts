import { basename, dirname, extname, join } from "path";
import { sanitizeFileName } from "utils/apps/bridgeData";
import {
  createHandleId,
  isFileHandle,
  isProtectedPath,
  isUnderFolder,
} from "utils/apps/fileHandles";
import { AUTONOMI_UPLOADS_RECORD } from "utils/apps/uploads";
import {
  HOME,
  MOUNTABLE_EXTENSIONS,
  PICTURES_FOLDER,
  PROMPT_FILE,
  SAVE_PATH,
  SLIDESHOW_FILE,
  USER_ICON_PATH,
} from "utils/constants";


export const MAX_FOLDER_GRANTS = 4;
export const FOLDER_LIST_MAX_ENTRIES = 10_000;
export const FOLDER_PATH_MAX_LENGTH = 1024;
export const FOLDER_PATH_MAX_SEGMENTS = 32;
export const FOLDER_GRANT_LIMIT_ERROR_NAME = "FolderGrantLimitError";

export type FolderGrant = {
  at: number;
  folder: string;
};

export type GrantedFolder = { folder: string; handle: string };

const HOME_PREFIX = `${HOME}/`;

const isPlainName = (name: string): boolean => sanitizeFileName(name) === name;

const isAtOrUnder = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

export const isOffLimits = (path: string): boolean =>
  isProtectedPath(path) ||
  path === AUTONOMI_UPLOADS_RECORD ||
  (path.startsWith(`${AUTONOMI_UPLOADS_RECORD}.`) && path.endsWith(".bad")) ||
  isAtOrUnder(path, USER_ICON_PATH) ||
  isAtOrUnder(path, SAVE_PATH) ||
  path === `${PICTURES_FOLDER}/${SLIDESHOW_FILE}` ||
  path === `${PICTURES_FOLDER}/${PROMPT_FILE}`;

const normalFolder = (path: string): string =>
  join("/", path).replace(/(.)\/+$/, "$1");

const isArchiveName = (name: string): boolean =>
  MOUNTABLE_EXTENSIONS.has(extname(name).toLowerCase());

export const isGrantableFolder = (path: unknown): path is string =>
  typeof path === "string" &&
  path.length <= FOLDER_PATH_MAX_LENGTH &&
  path.startsWith(HOME_PREFIX) &&
  normalFolder(path) === path &&
  path
    .slice(HOME_PREFIX.length)
    .split("/")
    .every((name) => isPlainName(name) && !isArchiveName(name)) &&
  !isOffLimits(path);

export const pathInFolder = (
  folder: string,
  relative: unknown
): string | undefined => {
  if (relative === undefined || relative === "") return folder;
  if (
    typeof relative !== "string" ||
    relative.length > FOLDER_PATH_MAX_LENGTH
  ) {
    return undefined;
  }

  const names = relative.split("/");

  if (
    names.length > FOLDER_PATH_MAX_SEGMENTS ||
    !names.every((name) => isPlainName(name))
  ) {
    return undefined;
  }

  const path = join(folder, ...names);

  return isUnderFolder(path, folder) && !isOffLimits(path) ? path : undefined;
};

export const relativeToFolder = (folder: string, path: string): string =>
  path === folder ? "" : path.slice(folder.length + 1);

export const isMountedPath = (
  path: string,
  mounts: Readonly<Record<string, unknown>>
): boolean => {
  for (
    let current = path;
    current !== "/" && current !== "." && current !== "";
    current = dirname(current)
  ) {
    if (Object.hasOwn(mounts, current)) return true;
    if (current !== path && isArchiveName(current)) return true;
  }

  return false;
};

const grantOf = (value: unknown): FolderGrant | undefined => {
  if (typeof value !== "object" || value === null) return undefined;

  const { at, folder } = value as Partial<Record<keyof FolderGrant, unknown>>;

  return isGrantableFolder(folder) &&
    typeof at === "number" &&
    Number.isFinite(at) &&
    at >= 0
    ? { at, folder }
    : undefined;
};

export const toFolderGrants = (value: unknown): FolderGrant[] => {
  if (!Array.isArray(value)) return [];

  const grants: FolderGrant[] = [];

  for (const item of value) {
    const grant = grantOf(item);

    if (grant && !grants.some(({ folder }) => folder === grant.folder)) {
      grants.push(grant);
      if (grants.length === MAX_FOLDER_GRANTS) break;
    }
  }

  return grants;
};

export const folderName = (folder: string): string => basename(folder);

export type FolderHandleTable = {
  handleFor: (folder: string) => string;
  keepOnly: (folders: readonly string[]) => void;
  resolve: (handle: unknown) => string | undefined;
  revokeAll: () => void;
};

const MAX_FOLDER_HANDLES = 4 * MAX_FOLDER_GRANTS;

export const createFolderHandleTable = (): FolderHandleTable => {
  const folders = new Map<string, string>();

  return {
    handleFor: (folder) => {
      for (const [handle, known] of folders) {
        if (known === folder) return handle;
      }

      let handle = createHandleId();

      while (folders.has(handle)) handle = createHandleId();
      while (folders.size >= MAX_FOLDER_HANDLES) {
        const oldest = folders.keys().next().value;

        if (oldest === undefined) break;
        folders.delete(oldest);
      }

      folders.set(handle, folder);

      return handle;
    },
    keepOnly: (kept) => {
      for (const [handle, folder] of folders) {
        if (!kept.includes(folder)) folders.delete(handle);
      }
    },
    resolve: (handle) =>
      isFileHandle(handle) ? folders.get(handle) : undefined,
    revokeAll: () => folders.clear(),
  };
};
