import { MAX_FILE_BYTES } from "components/apps/AutonomiBrowser/config";
import { isSvgText } from "components/apps/AutonomiBrowser/functions";
import { autonomiAddressOf, autonomiLink } from "utils/apps/autonomiLinks";
import { type ImageRun } from "utils/apps/pageModel";
import { getFormattedSize } from "utils/functions";
import { headFormat } from "utils/mediaSignature";


export const PICTURE_WARNING_BYTES = 256 * 1024;

const PICTURE_TYPES = new Set([
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/webp",
]);

export const NOT_A_PICTURE_TEXT =
  "That file is not a picture this page can carry: choose a PNG, JPEG, WebP, GIF or SVG.";
export const NOT_ADDRESS_TEXT =
  "That is not an Autonomi address: one has 64 characters, digits and the letters a to f.";
export const PICTURE_READ_FAILED_TEXT = "The picture could not be read.";

export const pictureTypeOf = (bytes: Uint8Array): string | undefined => {
  const format = headFormat(bytes);

  if (format && PICTURE_TYPES.has(format.mime)) return format.mime;
  if (format) return undefined;

  try {
    return isSvgText(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
      ? "image/svg+xml"
      : undefined;
  } catch {
    return undefined;
  }
};

export const pictureDataUrl = (bytes: Uint8Array): string | undefined => {
  const type = pictureTypeOf(bytes);

  return type
    ? `data:${type};base64,${Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64")}`
    : undefined;
};

export const pictureWarning = (size: number): string | undefined =>
  size > PICTURE_WARNING_BYTES
    ? `This picture is ${getFormattedSize(size)}: a page carries its pictures inside it, so a large one makes the page slow to open. A smaller picture, or one uploaded on its own and named by its address, keeps the page quick.`
    : undefined;

export const pageSizeProblem = (size: number): string | undefined =>
  size > MAX_FILE_BYTES
    ? `The page would be ${getFormattedSize(size)}, more than the ${MAX_FILE_BYTES / 1024 ** 2} MB the Autonomi Browser downloads: take a picture out, or name it by its address instead.`
    : undefined;

export const inlinePicture = (
  bytes: Uint8Array,
  alt: string,
  title?: string
): ImageRun | undefined => {
  const src = pictureDataUrl(bytes);

  return src ? { alt, kind: "image", src, ...(title && { title }) } : undefined;
};

export const networkPicture = (
  address: string,
  alt: string,
  title?: string
): ImageRun | undefined => {
  const found = autonomiAddressOf(address);

  return found
    ? { alt, kind: "image", src: autonomiLink(found), ...(title && { title }) }
    : undefined;
};
