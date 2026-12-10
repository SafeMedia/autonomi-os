import { basename, join } from "path";
import { iterateFileName } from "components/system/Files/FileManager/functions";
import {
  ANT_EXTENSION,
  decodeManifest,
  encodeManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import { type UploadVisibility } from "utils/apps/autonomiUpload";
import { recordUploaded } from "utils/apps/fileSync";
import {
  isPrivateUpload,
  type UploadedFile,
  uploadedFileManifest,
  uploadedFileOf,
  uploadedFileOfSource,
  uploadKeyOf,
} from "utils/apps/uploadedFile";
import { getExtension, getMimeType } from "utils/functions";


export const ADD_FILE_SOURCE = "Add files to Autonomi";
export const MIN_UPLOAD_BYTES = 3;
export const SHOW_MARGIN = 12;

export const scrollToShow = (
  page: Pick<DOMRect, "bottom" | "top">,
  target: Pick<DOMRect, "bottom" | "top">,
  scrollTop: number,
  margin = SHOW_MARGIN
): number | undefined => {
  const above = target.top - margin - page.top;
  const below = target.bottom + margin - page.bottom;

  if (above >= 0 && below <= 0) return undefined;

  const taller =
    target.bottom - target.top + 2 * margin > page.bottom - page.top;

  return scrollTop + (above < 0 || taller ? above : below);
};
export const MAX_UPLOAD_BYTES = 1_000_000_000;
export const DEFAULT_CONTENT_TYPE = "application/octet-stream";

export const VISIBILITIES: readonly UploadVisibility[] = ["private", "public"];
export const VISIBILITY_LABELS: Readonly<Record<UploadVisibility, string>> = {
  private: "Private",
  public: "Public",
};
export const VISIBILITY_NOTES: Readonly<Record<UploadVisibility, string>> = {
  private:
    "Only whoever holds its key can read it; the OS keeps the key with the file and in its Autonomi file. It cannot be deleted.",
  public: "Anyone with its address can read it; it cannot be deleted.",
};
export const PUBLIC_NOTE =
  "The file becomes a public file on Autonomi; it cannot be deleted.";
export const PUBLIC_FILES_NOTE =
  "The files become public files on Autonomi; they cannot be deleted.";
export const keyWordOf = (visibility: UploadVisibility): string =>
  visibility === "private" ? "key" : "address";
export const visibilityOf = (file: UploadedFile): UploadVisibility =>
  isPrivateUpload(file) ? "private" : "public";
export const STORED_NOTE = (visibility: UploadVisibility): string =>
  `The network keeps only the file's bytes; the OS keeps its name and size with its ${keyWordOf(visibility)}.`;
export const KEPT_IN_OS_TEXT = (visibility: UploadVisibility): string =>
  `The file stays where it is; its ${keyWordOf(visibility)} is kept in the OS.`;
export const IN_ARCHIVE_TEXT = (visibility: UploadVisibility): string =>
  `The file stays where it is; the OS cannot keep its ${keyWordOf(visibility)} with a file inside an archive: save the Autonomi file after the upload.`;
export const IN_ARCHIVE_UPLOADED_TEXT = (
  visibility: UploadVisibility
): string =>
  `The file stays where it is; the OS cannot keep its ${keyWordOf(visibility)} with a file inside an archive: save the Autonomi file.`;
export const ANT_LATER_TEXT = (
  antName: string,
  folder: string,
  visibility: UploadVisibility
): string =>
  `Its ${keyWordOf(visibility)} can be saved as ${antName} in ${folder} once it is uploaded.`;
export const NOT_KEPT_TEXT = (visibility: UploadVisibility): string =>
  visibility === "private"
    ? "Its key could not be kept with the file: save the Autonomi file."
    : "Its address could not be kept with the file: keep the address.";
export const FILE_GONE_TEXT = (visibility: UploadVisibility): string =>
  `The file was no longer there when the upload ended, so no ${keyWordOf(visibility)} was kept with it.`;
export const PRIVATE_UPLOADED_TEXT = "Uploaded as a private file.";
export const PRIVATE_ANT_TEXT =
  "It can be opened and shared only through its private link or its Autonomi file, which hold its key.";
export const PRIVATE_LINK_TEXT = "Private link:";
export const PRIVATE_LINK_NOTE =
  "Whoever has this link can read the file, as with its Autonomi file: share it only with whoever should have the file. The Autonomi Browser opens it, and so does the Autonomi command line (ant manifest download).";
export const UPLOADED_PRIVATE_DONE_TEXT =
  "It is on Autonomi as a private file. To share it by a link as well, choose Public: the price is asked first.";
export const UPLOADED_PUBLIC_DONE_TEXT =
  "It is on Autonomi as a public file, readable by anyone with its address: uploading it again would change nothing.";
export const EMPTY_FILE_TEXT =
  "This file is empty: there is nothing to upload.";
export const TOO_SMALL_TEXT = `A file of fewer than ${MIN_UPLOAD_BYTES} bytes cannot be uploaded.`;
export const TOO_LARGE_TEXT =
  "This file is larger than 1 GB, more than can be uploaded from here.";
export const NO_NAME_TEXT = "Give the file a name it can be saved under.";
export const OS_DOCUMENT_TEXT =
  "This file is the OS's own record of its uploads, which holds the keys of your private files: it is not uploaded.";
export const PRIVATE_BEFORE_TEXT =
  "It was uploaded as a private file before, so Private is chosen; Public would make it public for good.";
export const SHARE_HINT_TEXT = "To share it by a link, choose Public.";
export const SHARE_HINT_FILES_TEXT = "To share them by links, choose Public.";
export const PUBLIC_BEFORE_TEXT =
  "It was uploaded as a public file before: Private makes this new version private, and the one uploaded then stays public.";
export const publicBeforeFilesText = (count: number): string =>
  count === 1
    ? "One of them was uploaded as a public file before: Private makes its new version private, and the one uploaded then stays public."
    : `${count} of them were uploaded as public files before: Private makes their new versions private, and the ones uploaded then stay public.`;
export const UNREADABLE_FILE_TEXT = "The file could not be read.";
export const DROP_TEXT = "Drop files here";
export const DROP_NOTE =
  "From this computer or from this OS, one or several, or choose:";
export const FOLDER_TEXT = "That is a folder: drop files, or choose them.";
export const FOLDERS_LEFT_OUT_TEXT = (count: number): string =>
  count === 1
    ? "A folder was left out: files are uploaded, not folders."
    : `${count} folders were left out: files are uploaded, not folders.`;
export const ALREADY_LISTED_TEXT = (count: number): string =>
  count === 1
    ? "That file is in the list already."
    : `${count} of those files are in the list already.`;
export const REMOVE_TEXT = "Remove";
export const REMOVE_ALL_TEXT = "Remove all";
export const FILES_TEXT = (count: number, size: string): string =>
  `${count} files, ${size} together`;
export const UPLOAD_ALL_TEXT = (count: number): string =>
  `Upload ${count} files to Autonomi`;
export const COPY_ALL_TEXT = "Copy all addresses";
export const COPIED_ALL_TEXT = "Copied";
export const SAVE_ALL_ANT_TEXT = "Save Autonomi files";
export const SAVE_ALL_ANT_TITLE =
  "Save a small file (.ant) for each file uploaded whose address or key is kept nowhere else";
export const NO_ADDRESSES_TEXT =
  "Private files have no address to copy: Copy link on a file's row copies its private link, which holds its key, as its Autonomi file does.";
export const COPY_LINK_TEXT = "Copy link";
export const BULK_AFTER_TEXT = (
  osCount: number,
  otherCount: number,
  folder: string,
  visibility: UploadVisibility
): string => {
  const parts: string[] = [];

  if (osCount > 0) {
    parts.push(
      osCount === 1
        ? `The file of this OS keeps its ${keyWordOf(visibility)} with it, so the OS can tell when it changes.`
        : `The ${osCount} files of this OS keep their ${keyWordOf(visibility)}s with them, so the OS can tell when they change.`
    );
  }
  if (otherCount > 0) {
    parts.push(
      visibility === "private"
        ? `${otherCount === 1 ? "The other file's key is" : `The other ${otherCount} files' keys are`} saved in Autonomi files (.ant) in ${folder} as soon as ${otherCount === 1 ? "it is" : "each is"} uploaded: nothing else holds ${otherCount === 1 ? "it" : "them"}.`
        : `${otherCount === 1 ? "The other file's address" : `The other ${otherCount} files' addresses`} can be saved as Autonomi files (.ant) in ${folder} afterwards, or copied.`
    );
  }

  return parts.join(" ");
};
export const APP_DATA_TEXT =
  "Files the OS keeps for itself (AppData) are never uploaded.";
export const NOT_SAVED_TEXT = "The Autonomi file could not be saved.";
export const NOT_CHECKED_TEXT =
  "The Autonomi file did not read back as it was saved.";
export const CHANGED_WHILE_READ_TEXT =
  "The file changed while it was being read, so nothing was uploaded.";
export const CHANGED_SINCE_CHOSEN_TEXT =
  "The file has changed since it was chosen. Check its details, then press Upload to Autonomi again.";

export const droppedOsPaths = (json: string): string[] => {
  try {
    const value: unknown = JSON.parse(json);

    return Array.isArray(value)
      ? value.filter(
          (path): path is string =>
            typeof path === "string" && path.startsWith("/")
        )
      : [];
  } catch {
    return [];
  }
};

export const dropEffectFor = (
  effectAllowed: string
): DataTransfer["dropEffect"] => {
  if (/^(?:all|copy|copyLink|copyMove|uninitialized)$/u.test(effectAllowed)) {
    return "copy";
  }

  return /^(?:move|linkMove)$/u.test(effectAllowed) ? "move" : "link";
};

export const COMMON_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "text/plain",
  "text/markdown",
  "text/html",
  "application/pdf",
  "application/json",
  "application/zip",
  DEFAULT_CONTENT_TYPE,
];

export const sizeProblem = (size: number): string | undefined => {
  if (size === 0) return EMPTY_FILE_TEXT;
  if (size < MIN_UPLOAD_BYTES) return TOO_SMALL_TEXT;
  if (size > MAX_UPLOAD_BYTES) return TOO_LARGE_TEXT;

  return undefined;
};

const UPLOAD_TYPES: Readonly<Record<string, string>> = {
  ".bin": DEFAULT_CONTENT_TYPE,
  ".markdown": "text/markdown",
  ".md": "text/markdown",
};

export const contentTypeOf = (name: string, browserType = ""): string =>
  UPLOAD_TYPES[getExtension(name)] ||
  browserType ||
  getMimeType(name) ||
  DEFAULT_CONTENT_TYPE;

export type FileState = {
  isFile: () => boolean;
  mtimeMs: number;
  size: number;
};

export type AutonomiFileSystem = {
  exists: (path: string) => Promise<boolean>;
  readFile: (path: string) => Promise<Buffer>;
  stat: (path: string) => Promise<FileState>;
  updateFolder: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => Promise<void>;
  writeFile: (
    path: string,
    data: Buffer | string,
    overwrite?: boolean
  ) => Promise<boolean>;
};

export type OriginalFile = { mtimeMs: number; path: string; size: number };

export type UploadedFileJob = {
  contentType: string;
  file: OriginalFile;
  fs: Pick<AutonomiFileSystem, "stat">;
  hashing: Promise<string>;
  name: string;
};

export type UploadedFileKept =
  { state: "failed"; text: string } | { state: "kept" };

export type AutonomiFileJob = {
  folder: string;
  fs: AutonomiFileSystem;
  name: string;
  size: number;
};

export type AutonomiFileSaved =
  { path: string; state: "saved" } | { state: "failed"; text: string };

const isSameFile = (
  now: FileState,
  then: Omit<OriginalFile, "path">
): boolean =>
  now.isFile() &&
  now.size === then.size &&
  Object.is(now.mtimeMs, then.mtimeMs);

const unknown = (): void => {
  // empty
};

export const readOriginal = async (
  fs: Pick<AutonomiFileSystem, "readFile" | "stat">,
  path: string
): Promise<{ bytes: Buffer; file: OriginalFile } | { text: string }> => {
  const before = await fs.stat(path).catch(unknown);

  if (!before || !before.isFile() || before.size < 0) {
    return { text: UNREADABLE_FILE_TEXT };
  }

  const bytes = await fs.readFile(path).catch(unknown);
  const after = await fs.stat(path).catch(unknown);

  if (!bytes || !after) return { text: UNREADABLE_FILE_TEXT };
  if (!isSameFile(after, before) || bytes.length !== before.size) {
    return { text: CHANGED_WHILE_READ_TEXT };
  }

  return {
    bytes,
    file: { mtimeMs: before.mtimeMs, path, size: before.size },
  };
};

export const keepUploadedFile = async (
  { contentType, file, fs, hashing, name }: UploadedFileJob,
  uploaded: UploadedFile,
  uploadedAt = Date.now()
): Promise<UploadedFileKept> => {
  const visibility = visibilityOf(uploaded);

  try {
    const now = await fs.stat(file.path);

    if (!now.isFile() || now.size < 0) {
      return { state: "failed", text: FILE_GONE_TEXT(visibility) };
    }

    const kept = await recordUploaded({
      ...uploadedFileOf(uploaded),
      blake3: await hashing,
      contentType,
      mtimeMs: file.mtimeMs,
      name,
      path: file.path,
      size: file.size,
      uploadedAt,
    });

    return kept
      ? { state: "kept" }
      : { state: "failed", text: NOT_KEPT_TEXT(visibility) };
  } catch {
    return { state: "failed", text: NOT_KEPT_TEXT(visibility) };
  }
};

const MOST_NUMBERED_NAMES = 100;

export const freeAntPath = async (
  fs: Pick<AutonomiFileSystem, "exists">,
  folder: string,
  name: string
): Promise<string> => {
  const antName = `${name}${ANT_EXTENSION}`;

  for (let copy = 0; copy <= MOST_NUMBERED_NAMES; copy += 1) {
    const path = join(
      folder,
      copy === 0 ? antName : iterateFileName(antName, copy)
    );

    // eslint-disable-next-line no-await-in-loop
    if (!(await fs.exists(path))) return path;
  }

  throw new Error("No free name for the Autonomi file");
};

export const saveAutonomiFile = async (
  { folder, fs, name, size }: AutonomiFileJob,
  uploaded: UploadedFile
): Promise<AutonomiFileSaved> => {
  let path: string;

  try {
    const bytes = encodeManifest(uploadedFileManifest(name, size, uploaded));

    path = await freeAntPath(fs, folder, name);

    if (!(await fs.writeFile(path, Buffer.from(bytes), false))) {
      throw new Error("The Autonomi file was not written");
    }
  } catch {
    return { state: "failed", text: NOT_SAVED_TEXT };
  }

  await fs.updateFolder(folder, basename(path)).catch(() => {
    // empty
  });

  try {
    const source = singleSourceOf(decodeManifest(await fs.readFile(path)));

    if (
      !source ||
      uploadKeyOf(uploadedFileOfSource(source)) !== uploadKeyOf(uploaded)
    ) {
      throw new Error("The Autonomi file reads back as another file's");
    }
  } catch {
    return { state: "failed", text: NOT_CHECKED_TEXT };
  }

  return { path, state: "saved" };
};

export const BATCH_QUESTION_TEXT = (cost: string, files: number): string =>
  `Uploading ${files} files together costs ${cost}.`;
export const BATCH_QUESTION_NOTE = (visibility: UploadVisibility): string =>
  `${VISIBILITY_NOTES[visibility]} One payment covers all of them; nothing is paid before you press Pay.`;
export const UP_TO_NOTE =
  'An "up to" price is the most the payment can take: the network settles it for less.';
export const batchPhaseText = (phase: {
  count?: number;
  current?: number;
  done?: number;
  name?: string;
  state: string;
  text?: string;
  total?: number;
}): string => {
  switch (phase.state) {
    case "asking":
      return "Waiting for your answer…";
    case "connecting":
      return "Connecting…";
    case "paying":
      return phase.text ?? "Paying…";
    case "quoting":
      return "Getting the price of all the files…";
    case "staging":
      return `Preparing ${phase.name ?? "the files"} (${phase.current ?? 0} of ${phase.count ?? 0})…`;
    case "storing":
      return `Storing the files' records: ${phase.done ?? 0} of ${phase.total ?? 0}…`;
    default:
      return "";
  }
};
export const batchRowText = (outcome: {
  status: string;
  text?: string;
}): string =>
  outcome.status === "uploaded" ? "Uploaded." : (outcome.text ?? "");

export const addressesText = (
  files: readonly { address: string; name: string }[]
): string => files.map(({ address, name }) => `${name}\t${address}`).join("\n");
