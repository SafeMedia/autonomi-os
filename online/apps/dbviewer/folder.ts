import { useSyncExternalStore } from "react";
import {
  errorCode,
  type FolderPlace,
  os,
  type OsFolder,
} from "apps/dbviewer/os";


export const SUGGESTED_FOLDER = "/Users/Public/Documents/Databases";
export const FOLDER_REASON =
  "Keeps the databases you download, and your edits, in a folder you choose (Documents/Databases is suggested).";
export const FOLDER_INDEX = "DBViewer.json";
export const MAX_FOLDER_READ_BYTES = 1024 ** 3;

let current: OsFolder | undefined;
const listeners = new Set<() => void>();
let refusedListener: (() => void) | undefined;

export const onFolderRefused = (listener?: () => void): void => {
  refusedListener = listener;
};

export const refused = (error: unknown): void => {
  const code = errorCode(error);

  if (code === "denied" || code === "not-found") refusedListener?.();
};

export const windowFolder = (): OsFolder | undefined => current;

export const setWindowFolder = (folder?: OsFolder): void => {
  if (folder === current) return;

  current = folder;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // empty
    }
  });
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const useWindowFolder = (): OsFolder | undefined =>
  useSyncExternalStore(subscribe, windowFolder, windowFolder);

export const grantedFolder = (): OsFolder | undefined =>
  os().grants.folders?.[0];

export const mayAskFolder = (): boolean => os().grants["files.folder"] === true;

export const askFolder = (): Promise<null | OsFolder> =>
  os().folders.pick({ reason: FOLDER_REASON, suggested: SUGGESTED_FOLDER });

export const relativeIn = (
  folder: OsFolder | undefined,
  path: string
): string | undefined =>
  folder &&
  path.startsWith(`${folder.folder}/`) &&
  path.length > folder.folder.length + 1
    ? path.slice(folder.folder.length + 1)
    : undefined;

export const pathIn = (folder: OsFolder, relative: string): string =>
  `${folder.folder}/${relative}`;

export const isPlainPath = (path: string): boolean =>
  path.length > 0 &&
  path.split("/").every((part) => part !== "" && part !== "." && part !== "..");

export const folderChoiceText = ({ folder, path }: FolderPlace): string =>
  JSON.stringify({ folder, path });

export const folderChoiceOf = (kept?: string): FolderPlace | undefined => {
  if (!kept) return undefined;

  try {
    const parsed: unknown = JSON.parse(kept);

    return typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as FolderPlace).folder === "string" &&
      typeof (parsed as FolderPlace).path === "string"
      ? { folder: (parsed as FolderPlace).folder, path: (parsed as FolderPlace).path }
      : undefined;
  } catch {
    return undefined;
  }
};

export const readInFolder = async (
  path: string
): Promise<Uint8Array | undefined> => {
  const folder = current;
  const relative = relativeIn(folder, path);

  if (!folder || relative === undefined) return undefined;

  try {
    return new Uint8Array((await folder.read(relative)).bytes);
  } catch (error) {
    refused(error);
    throw error;
  }
};

export const splitName = (name: string): [string, string] => {
  const dot = name.lastIndexOf(".");

  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
};

export const freeName = async (
  folder: OsFolder,
  name: string
): Promise<string> => {
  const taken = new Set((await folder.list()).map((entry) => entry.name));
  const [stem, extension] = splitName(name);

  for (let copy = 1; copy < 1000; copy += 1) {
    const candidate = copy === 1 ? name : `${stem} (${copy})${extension}`;

    if (!taken.has(candidate)) return candidate;
  }

  throw new Error("No free name for the file");
};

export const ownBuffer = (bytes: Uint8Array): ArrayBuffer =>
  new Uint8Array(bytes).buffer;
