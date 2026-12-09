import { basename, dirname, join } from "path";
import {
  type AutonomiFileSystem,
  contentTypeOf,
  saveAutonomiFile,
} from "components/apps/AutonomiAddFile/functions";
import { iterateFileName } from "components/system/Files/FileManager/functions";
import { endNotice, showNotice } from "components/system/Notices/functions";
import { type NoticeRequest } from "components/system/Notices/types";
import {
  antDisplayName,
  type AntFileReader,
  type AntManifest,
  isAntFile,
  isAntManifestError,
  portableAntName,
  readAntManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import {
  type AutonomiFileRef,
  downloadFromAutonomi,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import {
  appMadeAutonomiFileText,
  onlineImagesBlockFor,
  UNKNOWN_APP_NAME,
} from "utils/apps/fileOrigins";
import {
  recordUploaded,
  refreshSyncRecord,
  removeSyncRecord,
  syncRecordOf,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import {
  dataMapBytesOf,
  isPrivateUpload,
  type UploadedFile,
  uploadedFileOf,
  uploadedFileOfSource,
} from "utils/apps/uploadedFile";
import { AUTONOMI_ICON, REFUSED_FILE_EXTENSIONS } from "utils/constants";


export const NOT_ONE_FILE_TEXT =
  "This Autonomi file does not stand for one file.";
export const NOT_VALID_TEXT = "This is not a valid Autonomi file.";
export const NOT_READ_TEXT = "The Autonomi file could not be read.";
export const COPY_REFUSED_TEXT = "Copying the address was refused.";
export const PRIVATE_FILE_TEXT =
  "This is a private file: it has no address. Share its Autonomi file instead.";
export const DOWNLOADING_TEXT = "Downloading a copy from the Autonomi network…";
export const DOWNLOAD_CANCELLED_TEXT =
  "The download was cancelled; no copy was saved.";
export const COPY_NOT_SAVED_TEXT = "The copy could not be saved.";
export const REFUSED_ACTIVE_TEXT = (name: string): string =>
  `No copy was saved: ${name} would be a shortcut or settings file, which the OS acts on.`;
export const REFUSED_ANT_TEXT = (name: string): string =>
  `No copy was saved: ${name} would be another Autonomi file.`;
export const NO_RECORD_TEXT =
  "The OS keeps no address or key for this file: it has not been uploaded from here.";
export const SAVED_ANT_TEXT = (name: string): string =>
  `Saved its Autonomi file beside it, as ${name}.`;

const MOST_COPIES = 1000;

const downloads = new Map<string, NoticeRequest>();
let lastDownload = 0;

const fileNoticeId = (path: string): string => `autonomi-file:${path}`;

export const tellAboutAutonomiFile = (path: string, text: string): void => {
  const id = fileNoticeId(path);

  endNotice(id, "replaced");
  showNotice({ icon: AUTONOMI_ICON, id, text, title: antDisplayName(path) });
};

export type AutonomiFileRead =
  { file: UploadedFile; name: string } | { text: string };

export const fileOfManifest = (
  manifest: AntManifest,
  antName: string
): AutonomiFileRead => {
  const source = singleSourceOf(manifest);
  const name = manifest.entries[0]?.path?.split("/").pop();

  return source
    ? {
        file: uploadedFileOfSource(source),
        name: name || antDisplayName(antName),
      }
    : { text: NOT_ONE_FILE_TEXT };
};

export const antReadFailureText = (error: unknown): string =>
  isAntManifestError(error) ? NOT_VALID_TEXT : NOT_READ_TEXT;

export const readAutonomiFile = async (
  fs: AntFileReader,
  path: string
): Promise<AutonomiFileRead> => {
  try {
    return fileOfManifest(await readAntManifest(fs, path), path);
  } catch (error) {
    return { text: antReadFailureText(error) };
  }
};

export const readAutonomiAddress = async (
  fs: AntFileReader,
  path: string
): Promise<{ address: string } | { text: string }> => {
  const read = await readAutonomiFile(fs, path);

  if ("text" in read) return read;

  return isPrivateUpload(read.file)
    ? { text: PRIVATE_FILE_TEXT }
    : { address: read.file.address };
};

export type AntFileStats = { mtimeMs: number; size: number };

const MOST_ANT_READS = 1000;

const antReads = new Map<string, AntFileStats & { privateFile: boolean }>();

export const knownPrivateAntFile = (
  path: string,
  stats: AntFileStats
): boolean | undefined => {
  const read = antReads.get(path);

  return read && read.size === stats.size && read.mtimeMs === stats.mtimeMs
    ? read.privateFile
    : undefined;
};

export const readPrivateAntFile = async (
  fs: AntFileReader,
  path: string,
  { mtimeMs, size }: AntFileStats
): Promise<boolean> => {
  const read = await readAutonomiFile(fs, path);
  const privateFile = !("text" in read) && isPrivateUpload(read.file);
  const [oldest] = antReads.keys();

  if (antReads.size >= MOST_ANT_READS && oldest !== undefined) {
    antReads.delete(oldest);
  }

  antReads.delete(path);
  antReads.set(path, { mtimeMs, privateFile, size });

  return privateFile;
};

export const resetAntReads = (): void => {
  antReads.clear();
};

export const copyAutonomiAddress = async (
  fs: AntFileReader,
  path: string
): Promise<void> => {
  const read = await readAutonomiAddress(fs, path);

  if ("text" in read) {
    tellAboutAutonomiFile(path, read.text);

    return;
  }

  try {
    await navigator.clipboard.writeText(read.address);
  } catch {
    tellAboutAutonomiFile(path, COPY_REFUSED_TEXT);
  }
};

export type CopyFileSystem = Pick<AntFileReader, "readFile"> & {
  exists: (path: string) => Promise<boolean>;
  mkdirRecursive?: (path: string) => Promise<void>;
  stat: (path: string) => Promise<{ mtimeMs: number; size: number }>;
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

const downloadFailureText = (error: unknown): string =>
  isAutonomiDownloadError(error) ? `${error.message}.` : COPY_NOT_SAVED_TEXT;

const refusedNameText = (name: string): string | undefined => {
  if (isAntFile(name)) return REFUSED_ANT_TEXT(name);
  if (REFUSED_FILE_EXTENSIONS.test(name)) return REFUSED_ACTIVE_TEXT(name);

  return undefined;
};

export const fileRefOf = (file: UploadedFile): AutonomiFileRef => {
  if (!isPrivateUpload(file)) return file.address;

  const dataMap = dataMapBytesOf(file.dataMap);

  if (!dataMap) throw new TypeError("The private file's DataMap is not one");

  return { dataMap };
};

export const freeCopyName = async (
  exists: CopyFileSystem["exists"],
  folder: string,
  name: string
): Promise<string> => {
  for (let copy = 0; copy <= MOST_COPIES; copy += 1) {
    const candidate = copy === 0 ? name : iterateFileName(name, copy);

    // eslint-disable-next-line no-await-in-loop
    if (!(await exists(join(folder, candidate)))) return candidate;
  }

  throw new Error("No free name for the copy");
};

const noRecord = (): void => {
  // empty
};

export const saveCopy = async (
  fs: CopyFileSystem,
  folder: string,
  file: UploadedFile & { name: string },
  bytes: Uint8Array
): Promise<string> => {
  const { name } = file;
  const free = await freeCopyName(fs.exists, folder, name);
  const path = join(folder, free);
  const blake3 = await blake3Hex(bytes);

  await recordUploaded({
    ...uploadedFileOf(file),
    blake3,
    contentType: contentTypeOf(name),
    mtimeMs: Date.now(),
    name,
    path,
    size: bytes.length,
    uploadedAt: Date.now(),
  });

  let written = false;

  try {
    written = await fs.writeFile(path, Buffer.from(bytes), false);
  } finally {
    if (!written) removeSyncRecord(path).catch(noRecord);
  }

  if (!written) return "";

  const stats = await fs.stat(path).catch(noRecord);

  if (stats?.size === bytes.length) {
    refreshSyncRecord(path, {
      blake3,
      mtimeMs: stats.mtimeMs,
      size: stats.size,
    }).catch(noRecord);
  }

  return free;
};

export const recordSavedCopy = async (
  fs: Pick<CopyFileSystem, "stat">,
  path: string,
  file: UploadedFile,
  bytes: Uint8Array
): Promise<void> => {
  const name = basename(path);
  const [blake3, stats] = await Promise.all([
    blake3Hex(bytes),
    fs.stat(path).catch(noRecord),
  ]);

  if (stats?.size !== bytes.length) return;

  await recordUploaded({
    ...uploadedFileOf(file),
    blake3,
    contentType: contentTypeOf(name),
    mtimeMs: stats.mtimeMs,
    name,
    path,
    size: bytes.length,
    uploadedAt: Date.now(),
  });
};

const askBeforeDownload = (
  path: string,
  appName: string,
  download: () => Promise<unknown>
): void => {
  const id = fileNoticeId(path);

  endNotice(id, "replaced");
  showNotice({
    action: {
      label: "Download",
      onClick: () => {
        download().catch(() => {
          // empty
        });
      },
    },
    icon: AUTONOMI_ICON,
    id,
    text: appMadeAutonomiFileText(appName, "Downloading a copy"),
    title: antDisplayName(path),
  });
};

export const downloadAutonomiCopy = async (
  fs: CopyFileSystem,
  path: string,
  { approved = false }: { approved?: boolean } = {}
): Promise<string | undefined> => {
  const runningAlready = (): boolean => {
    const notice = downloads.get(path);

    if (notice) showNotice(notice);

    return Boolean(notice);
  };

  if (runningAlready()) return undefined;

  if (!approved) {
    const madeBy = await onlineImagesBlockFor(path).catch(() => ({
      appName: UNKNOWN_APP_NAME,
    }));

    if (madeBy) {
      askBeforeDownload(path, madeBy.appName, () =>
        downloadAutonomiCopy(fs, path, { approved: true })
      );

      return undefined;
    }
  }

  if (runningAlready()) return undefined;

  lastDownload += 1;

  const controller = new AbortController();
  const folder = dirname(path);
  const notice: NoticeRequest = {
    action: { label: "Cancel", onClick: () => controller.abort() },
    icon: AUTONOMI_ICON,
    id: `autonomi-download:${path}:${lastDownload}`,
    persistent: true,
    text: DOWNLOADING_TEXT,
    title: antDisplayName(path),
  };

  downloads.set(path, notice);
  endNotice(fileNoticeId(path), "replaced");
  showNotice(notice);

  let copy = "";
  let text: string;

  try {
    const read = await readAutonomiFile(fs, path);
    const refused = "text" in read ? undefined : refusedNameText(read.name);

    if ("text" in read) {
      text = read.text;
    } else if (refused) {
      text = refused;
    } else {
      const bytes = await downloadFromAutonomi(fileRefOf(read.file), {
        signal: controller.signal,
      });

      copy = await saveCopy(
        fs,
        folder,
        { ...read.file, name: read.name },
        bytes
      );
      text = copy ? `Saved a copy beside it, as ${copy}.` : COPY_NOT_SAVED_TEXT;
    }
  } catch (error) {
    text = controller.signal.aborted
      ? DOWNLOAD_CANCELLED_TEXT
      : downloadFailureText(error);
  }

  downloads.delete(path);

  if (copy) {
    await fs.updateFolder(folder, copy).catch(() => {
      // empty
    });
  }

  endNotice(notice.id, "replaced");
  tellAboutAutonomiFile(path, text);

  return copy || undefined;
};

export const copyUploadedAddress = async (path: string): Promise<void> => {
  const record = syncRecordOf(path);

  if (!record) {
    tellAboutAutonomiFile(path, NO_RECORD_TEXT);

    return;
  }

  if (isPrivateUpload(record)) {
    tellAboutAutonomiFile(path, PRIVATE_FILE_TEXT);

    return;
  }

  try {
    await navigator.clipboard.writeText(record.address);
  } catch {
    tellAboutAutonomiFile(path, COPY_REFUSED_TEXT);
  }
};

export const saveUploadedAutonomiFile = async (
  fs: AutonomiFileSystem,
  path: string
): Promise<string | undefined> => {
  const record = syncRecordOf(path);

  if (!record) {
    tellAboutAutonomiFile(path, NO_RECORD_TEXT);

    return undefined;
  }

  const saved = await saveAutonomiFile(
    {
      folder: dirname(path),
      fs,
      name: portableAntName(basename(path)) ?? record.name,
      size: record.size,
    },
    uploadedFileOf(record)
  );

  tellAboutAutonomiFile(
    path,
    saved.state === "saved" ? SAVED_ANT_TEXT(basename(saved.path)) : saved.text
  );

  return saved.state === "saved" ? saved.path : undefined;
};
