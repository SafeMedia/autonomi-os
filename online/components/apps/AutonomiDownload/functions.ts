import { extname } from "path";
import {
  ACTIVE_NAME_TEXT,
  ANT_NAME_TEXT,
  BAD_NAME_TEXT,
  CANCELLED_TEXT,
  CONNECTING_TEXT,
  type Destination,
  DOWNLOADING_TEXT,
  LOCATING_TEXT,
  NOT_ANT_TEXT,
  NOT_DOWNLOADED_TEXT,
  NOT_LINK_TEXT,
  NOT_SAVED_TEXT,
  notSavedText,
  SAVE_CANCELLED_TEXT,
  SAVING_TEXT,
  SLASH_NAME_TEXT,
} from "components/apps/AutonomiDownload/constants";
import {
  antReadFailureText,
  type AutonomiFileRead,
  type CopyFileSystem,
  fileOfManifest,
  fileRefOf,
  NOT_VALID_TEXT,
  saveCopy,
} from "components/system/Files/FileEntry/autonomiFileActions";
import {
  decodeManifest,
  isAntFile,
  MAX_MANIFEST_BYTES,
} from "utils/apps/antManifest";
import { autonomiAddressOf, manifestBytesOf } from "utils/apps/autonomiLinks";
import {
  downloadFromAutonomi,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import { syncSnapshot } from "utils/apps/fileSync";
import { linkFileNameOf, linkFromSearch } from "utils/apps/shareLinks";
import { isPrivateUpload, type UploadedFile } from "utils/apps/uploadedFile";
import { uploadsSnapshot } from "utils/apps/uploads";
import { REFUSED_FILE_EXTENSIONS } from "utils/constants";
import { getFormattedSize } from "utils/functions";
import { headFormat } from "utils/mediaSignature";
import { saveToComputer } from "utils/saveToComputer";
import { textTypeOf } from "utils/textType";


export type NamedAddress = { address: string; name?: string };

const NAME_FROM_ADDRESS = 12;
export const PRIVATE_NAME = "private-file";

export const addressFieldOf = (text: string): NamedAddress | undefined => {
  const typed = text.trim();

  if (!typed) return undefined;

  const address = autonomiAddressOf(typed);

  if (address) return { address };

  let search: string;

  try {
    ({ search } = new URL(typed));
  } catch {
    return undefined;
  }

  const { link } = linkFromSearch(search);

  return link?.address
    ? { address: link.address, ...(link.rename && { name: link.rename }) }
    : undefined;
};

export const readComputerAntFile = async (
  file: File
): Promise<AutonomiFileRead> => {
  if (!isAntFile(file.name)) return { text: NOT_ANT_TEXT };
  if (file.size > MAX_MANIFEST_BYTES) return { text: NOT_VALID_TEXT };

  try {
    return fileOfManifest(
      decodeManifest(new Uint8Array(await file.arrayBuffer())),
      file.name
    );
  } catch (error) {
    return { text: antReadFailureText(error) };
  }
};

const LINKED_ANT_NAME = "linked-file.ant";

export const fileOfManifestLink = (link: string): AutonomiFileRead => {
  const bytes = manifestBytesOf(link);

  if (!bytes) return { text: NOT_LINK_TEXT };

  try {
    return fileOfManifest(decodeManifest(bytes), LINKED_ANT_NAME);
  } catch (error) {
    return { text: antReadFailureText(error) };
  }
};

export const knownNameOf = (address: string): string | undefined => {
  const wanted = address.toLowerCase();
  const record = [...syncSnapshot().records.values()].find(
    (each) => !isPrivateUpload(each) && each.address.toLowerCase() === wanted
  );

  if (record?.name) return record.name.split("/").pop() || undefined;

  const { current, earlier } = uploadsSnapshot();
  const upload = [...current, ...earlier].find(
    (item) => item.address?.toLowerCase() === wanted
  );

  return upload?.name ? upload.name.split("/").pop() || undefined : undefined;
};

export const nameToSuggest = async (
  file: UploadedFile,
  bytes: Uint8Array,
  known = isPrivateUpload(file) ? undefined : knownNameOf(file.address)
): Promise<string> => {
  if (known && extname(known)) return known;

  const ext = headFormat(bytes)?.ext ?? (await textTypeOf(bytes))?.ext ?? "";
  const stem =
    known ??
    (isPrivateUpload(file)
      ? PRIVATE_NAME
      : file.address.slice(0, NAME_FROM_ADDRESS));

  return `${stem}${ext}`;
};

export const nameProblemOf = (
  name: string,
  destination: Destination
): string | undefined => {
  if (!name) return undefined;
  if (/[/\\]/.test(name)) return SLASH_NAME_TEXT;
  if (!linkFileNameOf(name)) return BAD_NAME_TEXT;
  if (destination === "os") {
    if (isAntFile(name)) return ANT_NAME_TEXT;
    if (REFUSED_FILE_EXTENSIONS.test(name)) return ACTIVE_NAME_TEXT;
  }

  return undefined;
};

export const downloadingText = (loaded: number, total: number): string =>
  total > 0
    ? `${DOWNLOADING_TEXT} ${getFormattedSize(Math.min(loaded, total))} of ${getFormattedSize(total)}`
    : DOWNLOADING_TEXT;

export type DownloadTarget = {
  destination: Destination;
  folder: string;
  name: string;
};

export type ComputerHow = "chosen" | "downloaded" | "late";

export type DownloadStep = {
  cancellable: boolean;
  progress?: { loaded: number; total: number };
  text: string;
};

export type DownloadResult =
  | {
      folder: string;
      how?: ComputerHow;
      name: string;
      saved: true;
      size: number;
      where: Destination;
    }
  | { saved: false; text: string };

const failureText = (error: unknown): string =>
  isAutonomiDownloadError(error) ? `${error.message}.` : NOT_DOWNLOADED_TEXT;

export const downloadAndSave = async (
  file: UploadedFile,
  target: DownloadTarget,
  fs: CopyFileSystem,
  {
    onStep,
    signal,
  }: { onStep: (step: DownloadStep) => void; signal: AbortSignal }
): Promise<DownloadResult> => {
  let bytes: Uint8Array;

  onStep({ cancellable: true, text: CONNECTING_TEXT });

  try {
    bytes = await downloadFromAutonomi(fileRefOf(file), {
      onProgress: (progress) => {
        onStep(
          progress.phase === "downloading"
            ? {
                cancellable: true,
                progress: { loaded: progress.loaded, total: progress.total },
                text: downloadingText(progress.loaded, progress.total),
              }
            : {
                cancellable: true,
                text:
                  progress.phase === "locating"
                    ? LOCATING_TEXT
                    : CONNECTING_TEXT,
              }
        );
      },
      signal,
    });
  } catch (error) {
    return {
      saved: false,
      text: signal.aborted ? CANCELLED_TEXT : failureText(error),
    };
  }

  onStep({ cancellable: false, text: SAVING_TEXT });

  try {
    const name = target.name || (await nameToSuggest(file, bytes));

    if (target.destination === "computer") {
      const saved = await saveToComputer(Buffer.from(bytes), name);

      if (saved.how === "cancelled") {
        return { saved: false, text: SAVE_CANCELLED_TEXT };
      }

      return {
        folder: "",
        how:
          saved.how === "chosen"
            ? "chosen"
            : saved.late
              ? "late"
              : "downloaded",
        name: saved.name,
        saved: true,
        size: bytes.length,
        where: "computer",
      };
    }

    if (!(await fs.exists(target.folder))) {
      await fs.mkdirRecursive?.(target.folder);
    }

    const saved = await saveCopy(fs, target.folder, { ...file, name }, bytes);

    if (!saved) return { saved: false, text: NOT_SAVED_TEXT };

    await fs.updateFolder(target.folder, saved).catch(() => {
      // empty
    });

    return {
      folder: target.folder,
      name: saved,
      saved: true,
      size: bytes.length,
      where: "os",
    };
  } catch (error) {
    return { saved: false, text: notSavedText(error) };
  }
};

export const savedInOsText = (
  name: string,
  folder: string,
  size: number
): string => `Saved ${name} (${getFormattedSize(size)}) in ${folder}.`;

export const savedOnComputerText = (
  name: string,
  size: number,
  how: ComputerHow = "downloaded"
): string => {
  const file = `${name} (${getFormattedSize(size)})`;

  return how === "chosen"
    ? `Saved ${file} on this computer, where you chose.`
    : how === "late"
      ? `Handed ${file} to the browser's downloads: its save dialog opens only right after a click, and the download took longer.`
      : `Handed ${file} to the browser, to save on this computer.`;
};
