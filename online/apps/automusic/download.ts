import { getFormattedSize } from "apps/automusic/format";
import { BUSY_TEXT } from "apps/automusic/media";
import { formatOfType, headFormat } from "apps/automusic/mediaSignature";
import {
  canDownloadFiles,
  deniedText,
  errorCode,
  errorSize,
  errorText,
  type FileDownloaded,
  os,
  saveToDownloads,
} from "apps/automusic/os";


export const SAVE_MAX_BYTES = 1_000_000_000;
const LONGEST_NAME = 100;

export const DOWNLOAD_CANCELLED_TEXT = "The download was cancelled.";
export const SAVING_ANOTHER_TEXT =
  "The OS is saving another file for AutoMusic: try again once it has ended.";
export const NOT_SAVED_TEXT = "The track was not saved.";
export const PERMISSION_OFF_TEXT =
  "The track was not saved: a permission AutoMusic needs for it is switched off (switch it on in the App Store).";
export const savedText = (name: string): string =>
  `Saved to Downloads as ${name}.`;
export const tooLargeToSaveText = (size?: number): string =>
  `This track is ${size === undefined ? "larger than that" : getFormattedSize(size)}: AutoMusic can save a file of up to ${getFormattedSize(SAVE_MAX_BYTES)} to Downloads. Open it in the Autonomi Browser to save it from there.`;

const isNameCharacter = (character: string): boolean =>
  !String.raw`\/:*?"<>|`.includes(character) &&
  (character.codePointAt(0) ?? 0) >= 32;

export const downloadName = (
  title: string,
  address: string,
  extension = ".bin"
): string => {
  const name = [...title]
    .map((character) => (isNameCharacter(character) ? character : " "))
    .join("")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, LONGEST_NAME)
    .trim();

  return `${name || address.slice(0, 8)}${extension}`;
};

export type DownloadState =
  | { byOs?: true; loaded: number; phase: "downloading"; total: number }
  | { byOs?: true; phase: "connecting" }
  | { phase: "ended"; text: string; tooLarge?: boolean };

export type DownloadJob = {
  address: string;
  contentType?: string;
  played?: Blob;
  report: (state: DownloadState) => void;
  signal: AbortSignal;
  size?: number;
  title: string;
};

const downloaded = async ({
  address,
  report,
  signal,
}: DownloadJob): Promise<Uint8Array> => {
  report({ phase: "connecting" });

  const { bytes } = await os().autonomi.download(address, {
    maxBytes: SAVE_MAX_BYTES,
    onProgress: ({ loaded, phase, total }) => {
      if (phase === "downloading") {
        report({ loaded: loaded ?? 0, phase, total: total ?? 0 });
      }
    },
    signal,
  });

  return new Uint8Array(bytes);
};

const extensionOf = async ({
  address,
  contentType,
  signal,
}: DownloadJob): Promise<string | undefined> => {
  const given = contentType ? formatOfType(contentType)?.ext : undefined;

  if (given) return given;

  try {
    const head = await os().autonomi.head(address, { signal });

    return formatOfType(head.contentType)?.ext;
  } catch {
    return undefined;
  }
};

const endOf = (error: unknown, signal: AbortSignal): DownloadState => {
  if (signal.aborted || errorCode(error) === "cancelled") {
    return { phase: "ended", text: DOWNLOAD_CANCELLED_TEXT };
  }

  switch (errorCode(error)) {
    case "too-large":
      return {
        phase: "ended",
        text: tooLargeToSaveText(errorSize(error)),
        tooLarge: true,
      };
    case "busy":
      return { phase: "ended", text: BUSY_TEXT };
    case "denied":
      return { phase: "ended", text: deniedText(error, PERMISSION_OFF_TEXT) };
    default:
      return {
        phase: "ended",
        text: errorText(error) ? `${errorText(error)}.` : NOT_SAVED_TEXT,
      };
  }
};

const endOfFile = (
  result: FileDownloaded | undefined,
  signal: AbortSignal
): DownloadState => {
  if (!result) return { phase: "ended", text: NOT_SAVED_TEXT };
  if ("name" in result) return { phase: "ended", text: savedText(result.name) };

  return endOf(
    Object.assign(new Error(result.failure.message), {
      code: result.failure.code,
    }),
    signal
  );
};

const savedByOs = async (job: DownloadJob): Promise<boolean> => {
  const { address, report, signal, title } = job;
  const { downloadFiles } = os().autonomi;

  if (!downloadFiles) return false;

  report({ byOs: true, phase: "connecting" });

  try {
    const extension = await extensionOf(job);
    const { files } = await downloadFiles(
      [
        {
          address,
          ...(extension && { name: downloadName(title, address, extension) }),
        },
      ],
      {
        onProgress: ({ loaded, phase, total }) => {
          if (phase === "downloading") {
            report({
              byOs: true,
              loaded: loaded ?? 0,
              phase,
              total: total ?? 0,
            });
          }
        },
        signal,
        to: "computer",
      }
    );

    report(endOfFile(files[0], signal));
  } catch (error) {
    if (errorCode(error) === "unsupported") return false;

    report(
      errorCode(error) === "busy"
        ? { phase: "ended", text: SAVING_ANOTHER_TEXT }
        :
          errorCode(error) === "cancelled" && !signal.aborted
          ? { phase: "ended", text: NOT_SAVED_TEXT }
          : endOf(error, signal)
    );
  }

  return true;
};

export const downloadTrack = async (job: DownloadJob): Promise<void> => {
  const { address, played, report, signal, size, title } = job;
  const known = played?.size ?? size;

  if (known !== undefined && known > SAVE_MAX_BYTES) {
    report({
      phase: "ended",
      text: tooLargeToSaveText(known),
      tooLarge: true,
    });
    return;
  }

  if (!played && canDownloadFiles() && (await savedByOs(job))) return;

  try {
    const bytes = played
      ? new Uint8Array(await played.arrayBuffer())
      : await downloaded(job);
    const format = headFormat(bytes);
    const name = downloadName(title, address, format?.ext);
    const saved = await saveToDownloads(
      name,
      bytes,
      format?.browserType ?? "application/octet-stream"
    );

    report({ phase: "ended", text: saved ? savedText(name) : NOT_SAVED_TEXT });
  } catch (error) {
    report(endOf(error, signal));
  }
};
