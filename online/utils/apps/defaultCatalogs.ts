import { MAX_CATALOG_BYTES } from "components/apps/CatalogCrafter/kinds";
import {
  CATALOG_ID_PATTERN,
  CATALOG_KIND_PATTERN,
  CATALOG_TITLE_MAX_LENGTH,
} from "utils/apps/manifest";
import { sha256Hex } from "utils/apps/zip";
import { withBasePath } from "utils/basePath";


export const DEFAULT_CATALOGS_URL = "/catalogs";
export const DEFAULT_CATALOGS_INDEX = `${DEFAULT_CATALOGS_URL}/index.json`;
const DEFAULT_CATALOGS_VERSION = 1;
export const HIDDEN_CATALOGS_KEY = "autonomi-os-hidden-catalogs";
const HIDDEN_CATALOGS_EVENT = "autonomi-os-hidden-catalogs-changed";
const MAX_DEFAULT_CATALOGS = 200;
const MAX_HIDDEN = 1000;

const APP = /^[\da-z][\w.-]{0,63}$/i;
const CATALOG_PATH = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.json$/;
const SHA256 = /^[\da-f]{64}$/;
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

export type DefaultCatalogEntry = {
  app: string;
  autonomi?: string;
  id: string;
  kind: string;
  path: string;
  sha256: string;
  size: number;
  title: string;
};

export type DefaultCatalog = DefaultCatalogEntry & {
  json: unknown;
  text: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const entryOf = (value: unknown): DefaultCatalogEntry | undefined => {
  if (!isRecord(value)) return undefined;

  const { app, autonomi, id, kind, path, sha256, size, title } = value;
  const uploaded =
    typeof autonomi === "string" && SHA256.test(autonomi)
      ? autonomi
      : undefined;

  return typeof app === "string" &&
    APP.test(app) &&
    typeof id === "string" &&
    CATALOG_ID_PATTERN.test(id) &&
    typeof kind === "string" &&
    CATALOG_KIND_PATTERN.test(kind) &&
    typeof path === "string" &&
    CATALOG_PATH.test(path) &&
    !path.split("/").includes("..") &&
    typeof sha256 === "string" &&
    SHA256.test(sha256) &&
    Number.isSafeInteger(size) &&
    (size as number) > 0 &&
    (size as number) <= MAX_CATALOG_BYTES &&
    typeof title === "string" &&
    title.trim().length > 0 &&
    title.length <= CATALOG_TITLE_MAX_LENGTH &&
    !HIDDEN_CHARACTERS.test(title)
    ? {
        app,
        id,
        kind,
        path,
        sha256,
        size: size as number,
        title: title.trim(),
        ...(uploaded && { autonomi: uploaded }),
      }
    : undefined;
};

export const parseDefaultCatalogsIndex = (
  value: unknown
): DefaultCatalogEntry[] => {
  if (
    !isRecord(value) ||
    value.version !== DEFAULT_CATALOGS_VERSION ||
    !Array.isArray(value.catalogs)
  ) {
    return [];
  }

  const ids = new Set<string>();

  return value.catalogs
    .slice(0, MAX_DEFAULT_CATALOGS)
    .flatMap((listed: unknown) => {
      const entry = entryOf(listed);

      if (!entry || ids.has(entry.id)) return [];

      ids.add(entry.id);

      return [entry];
    });
};

const fetchBytes = async (url: string): Promise<Uint8Array | undefined> => {
  for (const cache of ["no-cache", "force-cache"] as const) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const response = await fetch(withBasePath(url), { cache });

      if (response.ok) {
        // eslint-disable-next-line no-await-in-loop
        return new Uint8Array(await response.arrayBuffer());
      }
    } catch {
      // empty
    }
  }

  return undefined;
};

const textOf = (bytes: Uint8Array): string =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
    "utf8"
  );

let indexRead: Promise<DefaultCatalogEntry[]> | undefined;
const catalogsRead = new Map<string, Promise<DefaultCatalog | undefined>>();

const readIndex = (): Promise<DefaultCatalogEntry[]> => {
  if (indexRead) return indexRead;

  const read = fetchBytes(DEFAULT_CATALOGS_INDEX).then((bytes) => {
    if (!bytes) {
      if (indexRead === read) indexRead = undefined;

      return [];
    }

    try {
      return parseDefaultCatalogsIndex(JSON.parse(textOf(bytes)));
    } catch {
      return [];
    }
  });

  indexRead = read;

  return read;
};

const checkedCatalog = async (
  entry: DefaultCatalogEntry,
  bytes: Uint8Array
): Promise<DefaultCatalog | undefined> => {
  if (
    bytes.length !== entry.size ||
    (await sha256Hex(bytes)) !== entry.sha256
  ) {
    return undefined;
  }

  const text = textOf(bytes);

  try {
    return { ...entry, json: JSON.parse(text) as unknown, text };
  } catch {
    return undefined;
  }
};

const readCatalog = (
  entry: DefaultCatalogEntry
): Promise<DefaultCatalog | undefined> => {
  const key = `${entry.id}:${entry.sha256}`;
  const kept = catalogsRead.get(key);

  if (kept) return kept;

  const read = fetchBytes(`${DEFAULT_CATALOGS_URL}/${entry.path}`).then(
    (bytes) => {
      if (!bytes && catalogsRead.get(key) === read) catalogsRead.delete(key);

      return bytes ? checkedCatalog(entry, bytes) : undefined;
    }
  );

  catalogsRead.set(key, read);

  return read;
};

const readCatalogs = async (
  entries: readonly DefaultCatalogEntry[]
): Promise<DefaultCatalog[]> =>
  (await Promise.all(entries.map(readCatalog))).filter(
    (catalog): catalog is DefaultCatalog => catalog !== undefined
  );

export const defaultCatalogs = async (): Promise<DefaultCatalog[]> =>
  readCatalogs(await readIndex());

export const defaultCatalogsFor = async ({
  app,
  kind,
}: {
  app?: string;
  kind?: string;
}): Promise<DefaultCatalog[]> =>
  readCatalogs(
    (await readIndex()).filter(
      (entry) =>
        (app === undefined || entry.app === app) &&
        (kind === undefined || entry.kind === kind)
    )
  );


export const catalogKey = (app: string, id: string): string => `${app}:${id}`;

const isCatalogKey = (key: string): boolean => {
  const at = key.lastIndexOf(":");

  return (
    at > 0 &&
    APP.test(key.slice(0, at)) &&
    CATALOG_ID_PATTERN.test(key.slice(at + 1))
  );
};

const NONE: ReadonlySet<string> = new Set();
let hidden = NONE;
let hiddenRead = false;
let onStorage: ((event: StorageEvent) => void) | undefined;

const storedHidden = (): ReadonlySet<string> => {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? "{}"
    );

    return isRecord(stored)
      ? new Set(
          Object.keys(stored)
            .filter((key) => stored[key] === true && isCatalogKey(key))
            .slice(0, MAX_HIDDEN)
        )
      : NONE;
  } catch {
    return NONE;
  }
};

const announce = (): void => {
  window.dispatchEvent(new Event(HIDDEN_CATALOGS_EVENT));
};

export const hiddenCatalogs = (): ReadonlySet<string> => {
  if (!hiddenRead && typeof window !== "undefined") {
    hiddenRead = true;
    hidden = storedHidden();
    onStorage = ({ key }) => {
      if (key === HIDDEN_CATALOGS_KEY || key === null) {
        hidden = storedHidden();
        announce();
      }
    };
    window.addEventListener("storage", onStorage);
  }

  return hidden;
};

export const hiddenCatalogIds = (app: string): ReadonlySet<string> =>
  new Set(
    [...hiddenCatalogs()]
      .filter((key) => key.startsWith(`${app}:`))
      .map((key) => key.slice(app.length + 1))
  );

const keepHidden = (next: ReadonlySet<string>): void => {
  hidden = next;

  try {
    if (next.size === 0) {
      window.localStorage.removeItem(HIDDEN_CATALOGS_KEY);
    } else {
      window.localStorage.setItem(
        HIDDEN_CATALOGS_KEY,
        JSON.stringify(
          Object.fromEntries([...next].sort().map((key) => [key, true]))
        )
      );
    }
  } catch {
    // empty
  }

  announce();
};

export const hideCatalog = (key: string): void => {
  const now = hiddenCatalogs();

  if (isCatalogKey(key) && !now.has(key) && now.size < MAX_HIDDEN) {
    keepHidden(new Set([...now, key]));
  }
};

export const showCatalog = (key: string): void => {
  const now = hiddenCatalogs();

  if (now.has(key)) {
    keepHidden(new Set([...now].filter((kept) => kept !== key)));
  }
};

export const subscribeHiddenCatalogs = (listener: () => void): (() => void) => {
  hiddenCatalogs();
  window.addEventListener(HIDDEN_CATALOGS_EVENT, listener);

  return () => window.removeEventListener(HIDDEN_CATALOGS_EVENT, listener);
};

export const resetDefaultCatalogs = (): void => {
  indexRead = undefined;
  catalogsRead.clear();
  hidden = NONE;
  hiddenRead = false;
  if (onStorage) window.removeEventListener("storage", onStorage);
  onStorage = undefined;
};
