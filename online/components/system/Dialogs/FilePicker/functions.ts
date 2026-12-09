import { dirname, extname, join } from "path";
import {
  type FilePickerOptions,
  type PickerEntry,
} from "components/system/Dialogs/FilePicker/types";
import { sanitizeFileName } from "utils/apps/bridgeData";
import { isProtectedPath } from "utils/apps/fileHandles";
import { isGrantableFolder, isMountedPath } from "utils/apps/folderGrants";
import {
  DESKTOP_PATH,
  HOME,
  MOUNTABLE_EXTENSIONS,
  PICUTRES_PATH,
} from "utils/constants";
import { getExtension } from "utils/functions";


export const DOCUMENTS_PATH = `${HOME}/Documents`;

export const DEFAULT_TITLES: Record<FilePickerOptions["mode"], string> = {
  folder: "Choose a folder",
  open: "Open",
  save: "Save As",
};

export const FOLDER_NOT_CHOSEN_TEXT =
  "Choose a folder inside /Users/Public: not one of the OS's own, not an archive or a computer folder opened in the OS.";

export const SEVERAL_FILES_HINT =
  "Choose several files with Ctrl-click (⌘-click on a Mac), or a range with Shift-click.";

export const canChooseFolder = (
  folder: string,
  mounts: Readonly<Record<string, unknown>>
): boolean => isGrantableFolder(folder) && !isMountedPath(folder, mounts);

export const PICKER_SHORTCUTS: { name: string; path: string }[] = [
  { name: "Desktop", path: DESKTOP_PATH },
  { name: "Documents", path: DOCUMENTS_PATH },
  { name: "Pictures", path: PICUTRES_PATH },
];

const EXTENSION_PATTERN = /^\.[a-z0-9]{1,10}$/;
const MAX_TYPES = 64;

const normalizePath = (path: string): string => {
  const normalized = join("/", path);

  return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
};

export const isHiddenPath = (path: string): boolean => isProtectedPath(path);

export const normalizeTypes = (types: unknown): string[] => {
  if (!Array.isArray(types)) return [];

  const result = new Set<string>();

  for (const type of types) {
    if (typeof type === "string") {
      const extension = type.trim().toLowerCase();

      if (EXTENSION_PATTERN.test(extension) && result.size < MAX_TYPES) {
        result.add(extension);
      }
    }
  }

  return [...result];
};

export const matchesTypes = (name: string, types: string[]): boolean =>
  types.length === 0 || types.includes(getExtension(name));

export const describeTypes = (types: string[]): string =>
  types.length === 0
    ? "All files"
    : `${types.map((type) => type.slice(1).toUpperCase()).join(", ")} files`;

export const filterEntries = (
  entries: PickerEntry[],
  types: string[],
  showAll = false
): PickerEntry[] =>
  entries
    .filter(
      ({ isDirectory, name, path }) =>
        !isHiddenPath(path) &&
        (isDirectory || showAll || matchesTypes(name, types))
    )
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;

      return a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });

export const pickStartFolder = async (
  requested: string | undefined,
  isFolder: (path: string) => Promise<boolean>
): Promise<string> => {
  const candidates = [
    ...(requested ? [normalizePath(requested)] : []),
    DOCUMENTS_PATH,
    DESKTOP_PATH,
    HOME,
  ];

  for (const candidate of candidates) {
    // eslint-disable-next-line no-await-in-loop
    if (!isHiddenPath(candidate) && (await isFolder(candidate))) {
      return candidate;
    }
  }

  return "/";
};

export type SaveNameCheck =
  { name: string; ok: true; path: string } | { ok: false; reason: string };

export const checkSaveName = (
  typed: string,
  folder: string,
  types: string[]
): SaveNameCheck => {
  const trimmed = typeof typed === "string" ? typed.trim() : "";

  if (!trimmed) return { ok: false, reason: "Type a file name." };
  if (/[/\\]/.test(trimmed)) {
    return { ok: false, reason: "A file name cannot contain slashes." };
  }

  const withExtension =
    types.length > 0 && !getExtension(trimmed)
      ? `${trimmed}${types[0]}`
      : trimmed;
  const name = sanitizeFileName(withExtension);

  if (!name || name !== withExtension) {
    return { ok: false, reason: "That name cannot be used for a file." };
  }

  const path = join(folder, name);

  if (isHiddenPath(path) || dirname(path) !== normalizePath(folder)) {
    return { ok: false, reason: "That name cannot be used here." };
  }

  return { name, ok: true, path };
};

export const parentFolder = (folder: string): string =>
  dirname(normalizePath(folder));

export const NEW_FOLDER_NAME = "New folder";
export const NEW_FOLDER_NOT_CHOSEN_TEXT =
  "A folder made here could not be given to an app: make it inside /Users/Public, not in an archive or a computer folder opened in the OS.";

export type FolderNameCheck =
  { name: string; ok: true; path: string } | { ok: false; reason: string };

export const checkFolderName = (
  typed: string,
  folder: string
): FolderNameCheck => {
  const trimmed = typeof typed === "string" ? typed.trim() : "";

  if (!trimmed) return { ok: false, reason: "Type a folder name." };
  if (/[/\\]/.test(trimmed)) {
    return { ok: false, reason: "A folder name cannot contain slashes." };
  }

  const name = sanitizeFileName(trimmed);

  if (!name || name !== trimmed) {
    return { ok: false, reason: "That name cannot be used for a folder." };
  }
  if (MOUNTABLE_EXTENSIONS.has(extname(name).toLowerCase())) {
    return {
      ok: false,
      reason: `A folder cannot be named like an archive (${extname(name)}).`,
    };
  }

  const path = join(folder, name);

  if (isHiddenPath(path) || dirname(path) !== normalizePath(folder)) {
    return { ok: false, reason: "That name cannot be used here." };
  }

  return { name, ok: true, path };
};
