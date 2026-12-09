import { normalizeAutonomiAddress } from "utils/apps/autonomiSource";
import {
  type AppManifest,
  MANIFEST_SDK_VERSION,
  validateManifest,
} from "utils/apps/manifest";
import { isPublisherKey } from "utils/apps/signature";


export const APP_CATALOG_KIND = "apps";
export const APP_CATALOG_ITEMS_KEY = "apps";
export const APP_CATALOG_VERSION = 1;

export const APP_FIELDS = Object.freeze({
  appId: "appId",
  icon: "icon",
  permissions: "permissions",
  publicKey: "publicKey",
  publisher: "publisher",
  sha256: "sha256",
  version: "version",
});

export const MAX_APP_CATALOG_BYTES = 4 * 1024 ** 2;
export const MAX_CATALOG_APPS = 500;
export const MAX_APP_ICON_LENGTH = 64 * 1024;
export const MAX_CATALOG_TITLE_LENGTH = 200;
export const MAX_APP_DESCRIPTION_LENGTH = 1000;
const MAX_PACK_SIZE = 2 ** 40;

export const NOT_JSON_TEXT = "The file is not a JSON file.";
export const NOT_APP_CATALOG_TEXT =
  'The file is not an app catalog: it is neither a Catalog Crafter catalog of the kind "apps" nor a list of apps.';
export const TOO_LARGE_TEXT = `The catalog is larger than ${MAX_APP_CATALOG_BYTES / 1024 ** 2} MB.`;
export const WRONG_VERSION_TEXT = `The catalog is not of version ${APP_CATALOG_VERSION}.`;
export const NO_APPS_TEXT =
  "The catalog lists no app that can be installed. Each needs an id, a name and a version as a manifest takes them, and its pack's address; its other fields must be valid.";
export const EMPTY_CATALOG_TEXT = "The catalog lists no apps.";

export type CatalogApp = {
  address: string;
  description?: string;
  icon?: string;
  id: string;
  manifest: AppManifest;
  name: string;
  publicKey?: string;
  publisher: string;
  sha256?: string;
  size?: number;
  version: string;
};

export type ParsedAppCatalog =
  | {
      apps: CatalogApp[];
      skipped: number;
      title: string;
    }
  | { problem: string };

const SHA256 = /^[\da-f]{64}$/i;
const DATA_URL_IMAGE =
  /^data:image\/(?:jpeg|png|webp);base64,[\d+/A-Za-z]+={0,2}$/;
const BOM = "﻿";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const cleanText = (
  value: unknown,
  most: number,
  lines = false
): string | undefined => {
  if (typeof value !== "string") return undefined;

  const text = value
    .replaceAll(/[\p{Cc}\p{Cf}]/gu, (character) =>
      lines && character === "\n" ? "\n" : ""
    )
    .trim()
    .slice(0, most);

  return text || undefined;
};

const isPackSize = (size: unknown): size is number =>
  Number.isSafeInteger(size) &&
  (size as number) >= 0 &&
  (size as number) <= MAX_PACK_SIZE;

export const appIconOf = (value: unknown): string | undefined =>
  typeof value === "string" &&
  value.length <= MAX_APP_ICON_LENGTH &&
  DATA_URL_IMAGE.test(value)
    ? value
    : undefined;

type AppFields = {
  address: unknown;
  description: unknown;
  icon: unknown;
  id: unknown;
  name: unknown;
  permissions: unknown;
  publicKey: unknown;
  publisher: unknown;
  sha256: unknown;
  size: unknown;
  version: unknown;
};

const readApp = (fields: AppFields): CatalogApp | undefined => {
  const address = normalizeAutonomiAddress(fields.address);
  const publisher = cleanText(fields.publisher, 80);

  if (
    !address ||
    (fields.sha256 !== undefined &&
      (typeof fields.sha256 !== "string" || !SHA256.test(fields.sha256))) ||
    (fields.publicKey !== undefined && !isPublisherKey(fields.publicKey)) ||
    (fields.size !== undefined && !isPackSize(fields.size))
  ) {
    return undefined;
  }

  const validation = validateManifest({
    entry: "index.html",
    id: fields.id,
    name: cleanText(fields.name, 80),
    permissions: fields.permissions ?? [],
    publisher: publisher ?? "Unknown publisher",
    sdk: MANIFEST_SDK_VERSION,
    version: fields.version,
  });

  if (!validation.ok) return undefined;

  const { manifest } = validation;
  const description = cleanText(
    fields.description,
    MAX_APP_DESCRIPTION_LENGTH,
    true
  );
  const icon = appIconOf(fields.icon);

  return {
    address,
    ...(description && { description }),
    ...(icon && { icon }),
    id: manifest.id,
    manifest,
    name: manifest.name,
    ...(isPublisherKey(fields.publicKey) && { publicKey: fields.publicKey }),
    publisher: manifest.publisher,
    ...(typeof fields.sha256 === "string" && {
      sha256: fields.sha256.toLowerCase(),
    }),
    ...(isPackSize(fields.size) && { size: fields.size }),
    version: manifest.version,
  };
};

const fromCrafterItem = (value: unknown): CatalogApp | undefined =>
  isRecord(value)
    ? readApp({
        address: isRecord(value.source) ? value.source.address : undefined,
        description: value.description,
        icon: value[APP_FIELDS.icon],
        id: value[APP_FIELDS.appId],
        name: value.title,
        permissions: value[APP_FIELDS.permissions],
        publicKey: value[APP_FIELDS.publicKey],
        publisher: value[APP_FIELDS.publisher],
        sha256: value[APP_FIELDS.sha256],
        size: value.size,
        version: value[APP_FIELDS.version],
      })
    : undefined;

const fromIndexEntry = (value: unknown): CatalogApp | undefined =>
  isRecord(value)
    ? readApp({
        address: value.autonomi,
        description: value.description,
        icon: value.icon,
        id: value.id,
        name: value.name,
        permissions: value.permissions,
        publicKey: value.publicKey,
        publisher: value.publisher,
        sha256: value.sha256,
        size: value.size,
        version: value.version,
      })
    : undefined;

const readApps = (
  listed: unknown[],
  read: (value: unknown) => CatalogApp | undefined
): { apps: CatalogApp[]; skipped: number } => {
  const apps: CatalogApp[] = [];
  const ids = new Set<string>();

  for (const value of listed.slice(0, MAX_CATALOG_APPS)) {
    const app = read(value);

    if (app && !ids.has(app.id)) {
      ids.add(app.id);
      apps.push(app);
    }
  }

  return { apps, skipped: listed.length - apps.length };
};

export const parseAppCatalog = (
  text: string,
  fallbackTitle = "App catalog",
  maxBytes = MAX_APP_CATALOG_BYTES
): ParsedAppCatalog => {
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return { problem: TOO_LARGE_TEXT };
  }

  let json: unknown;

  try {
    json = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text);
  } catch {
    return { problem: NOT_JSON_TEXT };
  }

  let read: { apps: CatalogApp[]; skipped: number };
  let title = cleanText(fallbackTitle, MAX_CATALOG_TITLE_LENGTH) ?? "";

  if (Array.isArray(json)) {
    read = readApps(json, fromIndexEntry);
  } else if (
    isRecord(json) &&
    Array.isArray(json[APP_CATALOG_ITEMS_KEY]) &&
    (json.kind === undefined || json.kind === APP_CATALOG_KIND)
  ) {
    if (json.version !== APP_CATALOG_VERSION) {
      return { problem: WRONG_VERSION_TEXT };
    }

    read = readApps(json[APP_CATALOG_ITEMS_KEY] as unknown[], fromCrafterItem);
    title = cleanText(json.title, MAX_CATALOG_TITLE_LENGTH) ?? title;
  } else {
    return { problem: NOT_APP_CATALOG_TEXT };
  }

  if (read.apps.length === 0) {
    return { problem: read.skipped === 0 ? EMPTY_CATALOG_TEXT : NO_APPS_TEXT };
  }

  return { ...read, title };
};
