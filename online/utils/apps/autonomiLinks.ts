import { encodeManifest, MAX_MANIFEST_BYTES } from "utils/apps/antManifest";
import { normalizeAutonomiAddress } from "utils/apps/autonomiSource";
import {
  type UploadedFile,
  uploadedFileManifest,
} from "utils/apps/uploadedFile";


const AUTONOMI_LINK = /^(?:autonomi|ant):\/\/([^/?#]*)\/?$/i;
const AUTONOMI_SCHEME = /^\s*(?:autonomi|ant):/i;

export const autonomiLink = (address: string): string =>
  `autonomi://${address}`;

export const shortAddress = (address: string): string =>
  `${address.slice(0, 8)}…${address.slice(-8)}`;

export const isAutonomiScheme = (link: string): boolean =>
  AUTONOMI_SCHEME.test(link);

export const autonomiAddressOf = (text: unknown): string | undefined => {
  if (typeof text !== "string") return undefined;

  const [, linked] = AUTONOMI_LINK.exec(text.trim()) ?? [];

  return normalizeAutonomiAddress(linked ?? text);
};

export const MANIFEST_LINK_PREFIX = "ant://manifest/";

const MANIFEST_LINK = /^(?:ant|autonomi):\/\/manifest\/([\w-]+)$/i;
const MANIFEST_SCHEME = /^\s*(?:ant|autonomi):\/\/manifest(?:[/?#]|\s*$)/i;

const base64UrlOf = (bytes: Uint8Array): string =>
  Buffer.from(bytes)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

export const manifestLinkOf = (antBytes: Uint8Array): string =>
  `${MANIFEST_LINK_PREFIX}${base64UrlOf(antBytes)}`;

export const privateLinkOf = (
  name: string,
  size: number,
  uploaded: UploadedFile
): string =>
  manifestLinkOf(encodeManifest(uploadedFileManifest(name, size, uploaded)));

export const isManifestLink = (text: unknown): boolean =>
  typeof text === "string" && MANIFEST_SCHEME.test(text);

export const manifestBytesOf = (text: unknown): Uint8Array | undefined => {
  if (typeof text !== "string") return undefined;

  const [, payload] = MANIFEST_LINK.exec(text.trim()) ?? [];

  if (!payload || payload.length % 4 === 1) return undefined;

  const length =
    Math.floor(payload.length / 4) * 3 +
    Math.floor(((payload.length % 4) * 3) / 4);

  if (length > MAX_MANIFEST_BYTES) return undefined;

  const bytes = new Uint8Array(
    Buffer.from(payload.replaceAll("-", "+").replaceAll("_", "/"), "base64")
  );

  return bytes.length === length && base64UrlOf(bytes) === payload
    ? bytes
    : undefined;
};
