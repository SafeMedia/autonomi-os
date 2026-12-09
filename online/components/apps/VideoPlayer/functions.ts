import { type VideoSource } from "components/apps/VideoPlayer/types";
import {
  type AutonomiMediaKind,
  type AutonomiVideoProgress,
} from "utils/apps/autonomiMedia";
import {
  AUDIO_FILE_EXTENSIONS,
  VIDEO_FALLBACK_MIME_TYPE,
} from "utils/constants";
import { getExtension, getFormattedSize, getMimeType } from "utils/functions";

export const startingText = (kind: AutonomiMediaKind = "video"): string =>
  `Starting the ${kind === "audio" ? "sound" : "video"}…`;
export const CANNOT_PLAY_STREAM_TEXT =
  "This browser cannot play the video at that address.";
export const STREAM_STOPPED_TEXT =
  "The video stopped: the Autonomi network did not send the next part in time.";
export const FIRST_FRAME_TIMEOUT_MS = 30_000;

export const isDecodeError = (code?: number): boolean =>
  code === MediaError.MEDIA_ERR_DECODE ||
  code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED;

export const firstFrame = (
  src: string,
  signal: AbortSignal,
  timeoutMs = FIRST_FRAME_TIMEOUT_MS
): Promise<number | undefined> =>
  new Promise((resolve, reject) => {
    const probe = document.createElement("video");
    const cleanups: (() => void)[] = [];
    const finish = (settle: () => void): void => {
      cleanups.forEach((cleanup) => cleanup());
      probe.removeAttribute("src");
      probe.load();
      settle();
    };
    const loaded = (): void => finish(() => resolve(undefined));
    const failed = (): void => {
      const code = probe.error?.code ?? MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED;

      finish(() => resolve(code));
    };
    const aborted = (): void => finish(() => reject(signal.reason as Error));
    const timer = setTimeout(loaded, timeoutMs);

    probe.addEventListener("loadeddata", loaded);
    probe.addEventListener("error", failed);
    signal.addEventListener("abort", aborted);
    cleanups.push(
      () => clearTimeout(timer),
      () => probe.removeEventListener("loadeddata", loaded),
      () => probe.removeEventListener("error", failed),
      () => signal.removeEventListener("abort", aborted)
    );

    if (signal.aborted) {
      aborted();
    } else {
      probe.muted = true;
      probe.preload = "auto";
      probe.src = src;
    }
  });

const PROGRESS_TEXT: Record<
  Exclude<AutonomiVideoProgress["phase"], "downloading" | "starting">,
  string
> = {
  checking: "Checking the file at that address…",
  connecting: "Connecting to the Autonomi network…",
  locating: "Finding the file on the Autonomi network…",
};

export const progressText = (progress: AutonomiVideoProgress): string => {
  if (progress.phase === "starting") return startingText(progress.kind);
  if (progress.phase === "downloading") {
    return `Downloading the ${progress.kind === "audio" ? "sound" : "video"} from the Autonomi network: ${getFormattedSize(
      progress.loaded
    )} of ${getFormattedSize(progress.total)}`;
  }

  return PROGRESS_TEXT[progress.phase];
};

export const playerTypeOfName = (name: string): string => {
  const type = getMimeType(name) || VIDEO_FALLBACK_MIME_TYPE;

  return type.startsWith("audio") ? VIDEO_FALLBACK_MIME_TYPE : type;
};

export const isAudioName = (name: string): boolean => {
  const extension = getExtension(name);

  return extension === ".mp3" || AUDIO_FILE_EXTENSIONS.has(extension);
};

export const localSource = (file: File): VideoSource => {
  const src = URL.createObjectURL(file);
  let closed = false;

  return {
    audio: file.type.startsWith("audio/") || isAudioName(file.name),
    close: () => {
      if (!closed) {
        closed = true;
        URL.revokeObjectURL(src);
      }
    },
    file,
    name: file.name,
    playerType: playerTypeOfName(file.name),
    src,
    streamed: false,
  };
};
