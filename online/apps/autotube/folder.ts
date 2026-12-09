import { useSyncExternalStore } from "react";
import { emptyCatalog, serializeCatalog } from "apps/autotube/catalog";
import {
  errorCode,
  type FolderPlace,
  os,
  type OsFolder,
} from "apps/autotube/os";


export const SUGGESTED_FOLDER = "/Users/Public/Videos";
export const FOLDER_REASON =
  "Keeps your catalog and local videos in a folder you choose (Videos is suggested).";
export const FOLDER_CATALOG = "AutoTube.json";
export const OWN_CATALOG_TITLE = "My videos";

let current: OsFolder | undefined;
const listeners = new Set<() => void>();
let refusedListener: (() => void) | undefined;

export const onFolderRefused = (listener?: () => void): void => {
  refusedListener = listener;
};

const refused = (error: unknown): void => {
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
  path !== "" &&
  path.split("/").every((name) => name !== "" && name !== "." && name !== "..");

export const folderChoiceOf = (kept?: string): FolderPlace | undefined => {
  if (!kept) return undefined;

  if (kept.startsWith("{")) {
    try {
      const { folder, path } = JSON.parse(kept) as Partial<
        Record<keyof FolderPlace, unknown>
      >;

      return typeof folder === "string" && typeof path === "string"
        ? { folder, path }
        : undefined;
    } catch {
      return undefined;
    }
  }

  if (!kept.startsWith("/")) return { folder: SUGGESTED_FOLDER, path: kept };

  const at = kept.lastIndexOf("/");

  return { folder: kept.slice(0, at), path: kept.slice(at + 1) };
};

export const folderChoiceText = ({ folder, path }: FolderPlace): string =>
  JSON.stringify({ folder, path });

export const MAX_FOLDER_READ_BYTES = 1024 ** 3;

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

const splitName = (name: string): [string, string] => {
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

export const newFolderCatalog = (): Uint8Array =>
  new TextEncoder().encode(
    serializeCatalog({ ...emptyCatalog(), title: OWN_CATALOG_TITLE })
  );

export const ownBuffer = (bytes: Uint8Array): ArrayBuffer =>
  new Uint8Array(bytes).buffer;

export const MAX_FOLDER_PICTURE_BYTES = 8 * 1024 * 1024;
const MAX_FOLDER_PICTURES = 200;
const pictures = new Map<string, Promise<string | undefined>>();

export const folderPictureUrl = (path: string): Promise<string | undefined> => {
  const folder = current;
  const relative = relativeIn(folder, path);

  if (!folder || relative === undefined) return Promise.resolve(undefined);

  const key = `${folder.folder}\n${relative}`;
  const known = pictures.get(key);

  if (known) return known;

  const read = async (): Promise<string | undefined> => {
    try {
      const { kind, size } = await folder.stat(relative);

      if (kind !== "file" || size > MAX_FOLDER_PICTURE_BYTES) return undefined;

      const { bytes } = await folder.read(relative);

      return URL.createObjectURL(new Blob([bytes]));
    } catch {
      return undefined;
    }
  };
  const reading = read();

  pictures.set(key, reading);
  while (pictures.size > MAX_FOLDER_PICTURES) {
    const [oldest] = pictures.keys();
    const dropped = pictures.get(oldest);

    pictures.delete(oldest);
    dropped?.then((url) => url && URL.revokeObjectURL(url));
  }

  return reading;
};

export const MAX_EMBEDDED_PICTURE_BYTES = 190 * 1024;

const pictureTypeOf = (bytes: Uint8Array): string | undefined => {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) {
    return "image/png";
  }

  const text = String.fromCodePoint(...bytes.subarray(0, 12));

  return text.startsWith("RIFF") && text.slice(8) === "WEBP"
    ? "image/webp"
    : undefined;
};

const base64Of = (bytes: Uint8Array): string => {
  let binary = "";

  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCodePoint(...bytes.subarray(start, start + 0x8000));
  }

  return btoa(binary);
};

export const folderPictureDataUrl = async (
  path: string
): Promise<string | undefined> => {
  const folder = current;
  const relative = relativeIn(folder, path);

  if (!folder || relative === undefined) return undefined;

  try {
    const { kind, size } = await folder.stat(relative);

    if (kind !== "file" || size > MAX_EMBEDDED_PICTURE_BYTES) return undefined;

    const bytes = new Uint8Array((await folder.read(relative)).bytes);
    const type = pictureTypeOf(bytes);

    return type ? `data:${type};base64,${base64Of(bytes)}` : undefined;
  } catch {
    return undefined;
  }
};
