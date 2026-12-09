import { getFormattedSize } from "apps/autotube/format";
import { type MediaSignature } from "apps/autotube/mediaSignature";


export const MAX_VIDEO_BYTES = 256 * 1024 ** 2;
const MB = 1024 ** 2;

const UNKNOWN_FILE = "a file of a kind this browser does not know";

const SHOWN_IMAGE_TYPES = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const isObjectUrlType = (type: string): boolean =>
  SHOWN_IMAGE_TYPES.has(type);

export const sentenceCase = (text: string): string =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export const describeFile = (format?: MediaSignature): string =>
  format?.description ?? UNKNOWN_FILE;

export const isPlayable = (format?: MediaSignature): boolean =>
  (format?.kind === "audio" || format?.kind === "video") && !format.decoder;

export const decoderText = (format: MediaSignature): string =>
  `This browser cannot play ${format.description} here; the Video Player can.`;

export const notVideoText = (
  format: MediaSignature | undefined,
  what: string
): string =>
  format?.decoder
    ? decoderText(format)
    : `${what} is ${describeFile(format)}, not a video.`;

export const startingText = (kind: "audio" | "video" = "video"): string =>
  `Starting the ${kind === "audio" ? "sound" : "video"}…`;

export const CANNOT_PLAY_TEXT =
  "This browser cannot play the video at that address.";
export const CONNECTING_TEXT = "Connecting to the Autonomi network…";
export const LOCATING_TEXT = "Finding the file on the Autonomi network…";
export const TOO_LARGE_TO_PLAY_TEXT =
  "This video is larger than 256 MB: AutoTube cannot play it yet; open it in the Autonomi Browser.";
export const READ_DENIED_TEXT =
  "Reading from the Autonomi network is switched off for AutoTube: switch it on in the App Store.";
export const BUSY_TEXT =
  "AutoTube is downloading two files already: try again once one of them has ended.";

const wholeMb = (bytes: number, round: (value: number) => number): number =>
  round(bytes / MB);

export const downloadingText = (loaded: number, total: number): string =>
  total >= MB
    ? `Downloading ${wholeMb(loaded, Math.floor)} of ${wholeMb(total, Math.round)} MB…`
    : `Downloading ${getFormattedSize(loaded)} of ${getFormattedSize(total)}…`;

export const unloadMedia = (element: HTMLMediaElement): void => {
  element.removeAttribute("src");
  element.load();
};
