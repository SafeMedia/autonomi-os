import { getFormattedSize } from "apps/automusic/format";
import { type MediaSignature } from "apps/automusic/mediaSignature";


export const MAX_TRACK_BYTES = 256 * 1024 ** 2;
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
  format?.kind === "audio" && !format.decoder;

export const decoderText = (format: MediaSignature): string =>
  `This browser cannot play ${format.description} here; the OS's Video Player can.`;

export const notSongText = (
  format: MediaSignature | undefined,
  what: string
): string =>
  format?.decoder
    ? decoderText(format)
    : `${what} is ${describeFile(format)}, not a song.`;

export const STARTING_TEXT = "Starting the song…";
export const CANNOT_PLAY_TEXT =
  "This browser cannot play the song at that address.";
export const CONNECTING_TEXT = "Connecting to the Autonomi network…";
export const LOCATING_TEXT = "Finding the file on the Autonomi network…";
export const TOO_LARGE_TO_PLAY_TEXT =
  "This song is larger than 256 MB, more than AutoMusic plays (a song is downloaded whole to play it); open it in the Autonomi Browser.";
export const READ_DENIED_TEXT =
  "Reading from the Autonomi network is switched off for AutoMusic: switch it on in the App Store.";
export const BUSY_TEXT =
  "AutoMusic is downloading two files already: try again once one of them has ended.";

const wholeMb = (bytes: number, round: (value: number) => number): number =>
  round(bytes / MB);

export const downloadingText = (loaded: number, total: number): string =>
  total >= MB
    ? `Downloading ${(loaded / MB).toFixed(1)} of ${(total / MB).toFixed(1)} MB…`
    : `Downloading ${getFormattedSize(loaded)} of ${getFormattedSize(total)}…`;

export const wholeMegabytes = (bytes: number): number => wholeMb(bytes, Math.round);

export const unloadMedia = (element: HTMLMediaElement): void => {
  element.removeAttribute("src");
  element.load();
};
