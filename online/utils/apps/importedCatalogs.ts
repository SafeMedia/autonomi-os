import {
  type CatalogApp,
  parseAppCatalog,
  type ParsedAppCatalog,
} from "utils/apps/appCatalog";


export const IMPORTED_CATALOGS_KEY = "autonomi-os-imported-catalogs";
export const IMPORTED_CATALOGS_EVENT = "autonomi-os-imported-catalogs-changed";
export const MAX_IMPORTED_CATALOGS = 20;
export const MAX_KEPT_BYTES = 1024 ** 2;

export const FULL_TEXT = `There are ${MAX_IMPORTED_CATALOGS} catalogs already: remove one first.`;
export const TOO_MUCH_TEXT = `The App Store keeps at most ${MAX_KEPT_BYTES / 1024 ** 2} MB of app catalogs in this browser, and this one does not fit with the others, even without its apps' icons: remove a catalog first.`;
export const TOO_LARGE_TO_KEEP_TEXT = `The catalog is too large for the App Store to keep in this browser: at most ${MAX_KEPT_BYTES / 1024 ** 2} MB, without its apps' icons.`;
export const NO_ROOM_TEXT =
  "This browser has no room left to keep the catalog.";

export type CatalogOrigin = { address: string } | { path: string };

export type ImportedCatalog = {
  addedAt: number;
  apps: CatalogApp[];
  key: string;
  origin: CatalogOrigin;
  skipped: number;
  title: string;
};

type StoredCatalog = {
  addedAt: number;
  apps: unknown[];
  origin: CatalogOrigin;
  skipped: number;
  title: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const originKey = (origin: CatalogOrigin): string =>
  "address" in origin ? `address:${origin.address}` : `path:${origin.path}`;

const readOrigin = (value: unknown): CatalogOrigin | undefined => {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.address === "string" &&
    /^[\da-f]{64}$/.test(value.address)
  ) {
    return { address: value.address };
  }
  if (typeof value.path === "string" && value.path.startsWith("/")) {
    return { path: value.path };
  }

  return undefined;
};

const storedApp = (app: CatalogApp): Record<string, unknown> => ({
  autonomi: app.address,
  ...(app.description && { description: app.description }),
  ...(app.icon && { icon: app.icon }),
  id: app.id,
  name: app.name,
  permissions: app.manifest.permissions,
  ...(app.publicKey && { publicKey: app.publicKey }),
  publisher: app.publisher,
  ...(app.sha256 && { sha256: app.sha256 }),
  ...(app.size !== undefined && { size: app.size }),
  version: app.version,
});

const toStored = ({
  addedAt,
  apps,
  origin,
  skipped,
  title,
}: ImportedCatalog): StoredCatalog => ({
  addedAt,
  apps: apps.map(storedApp),
  origin,
  skipped,
  title,
});

const fromStored = (stored: unknown): ImportedCatalog | undefined => {
  if (!isRecord(stored) || !Array.isArray(stored.apps)) return undefined;

  const origin = readOrigin(stored.origin);
  const parsed = parseAppCatalog(
    JSON.stringify(stored.apps),
    "App catalog",
    Number.MAX_SAFE_INTEGER
  );

  if (!origin || "problem" in parsed) return undefined;

  return {
    addedAt:
      typeof stored.addedAt === "number" && Number.isFinite(stored.addedAt)
        ? stored.addedAt
        : 0,
    apps: parsed.apps,
    key: originKey(origin),
    origin,
    skipped:
      typeof stored.skipped === "number" && Number.isSafeInteger(stored.skipped)
        ? stored.skipped
        : 0,
    title:
      typeof stored.title === "string" && stored.title
        ? stored.title.slice(0, 200)
        : "App catalog",
  };
};

const readStorage = (): unknown[] => {
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(IMPORTED_CATALOGS_KEY) ?? "[]"
    );

    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const writeStorage = (stored: StoredCatalog[]): boolean => {
  try {
    window.localStorage.setItem(IMPORTED_CATALOGS_KEY, JSON.stringify(stored));

    return true;
  } catch {
    return false;
  }
};

const announce = (): void => {
  window.dispatchEvent(new Event(IMPORTED_CATALOGS_EVENT));
};

export const importedCatalogs = (): ImportedCatalog[] => {
  const stored = readStorage();
  const catalogs = stored.flatMap((value) => {
    const catalog = fromStored(value);

    return catalog ? [catalog] : [];
  });

  if (catalogs.length < stored.length) writeStorage(catalogs.map(toStored));

  return catalogs;
};

const sizeOf = (stored: StoredCatalog[]): number =>
  JSON.stringify(stored).length;

const withoutIcons = (apps: readonly CatalogApp[]): CatalogApp[] =>
  apps.map(({ icon: _icon, ...app }) => app as CatalogApp);

const sizeAlone = (
  parsed: Extract<ParsedAppCatalog, { apps: CatalogApp[] }>,
  origin: CatalogOrigin,
  addedAt: number
): number =>
  sizeOf([
    toStored({
      addedAt,
      apps: withoutIcons(parsed.apps),
      key: "",
      origin,
      skipped: parsed.skipped,
      title: parsed.title,
    }),
  ]);

const ANY_ADDRESS: CatalogOrigin = { address: "0".repeat(64) };

export const fitsKept = (
  parsed: Extract<ParsedAppCatalog, { apps: CatalogApp[] }>,
  path?: string
): boolean =>
  sizeAlone(
    parsed,
    path !== undefined &&
      JSON.stringify({ path }).length > JSON.stringify(ANY_ADDRESS).length
      ? { path }
      : ANY_ADDRESS,
    Number.MAX_SAFE_INTEGER
  ) <= MAX_KEPT_BYTES;

export const addImportedCatalog = (
  parsed: Extract<ParsedAppCatalog, { apps: CatalogApp[] }>,
  origin: CatalogOrigin,
  now = Date.now()
):
  | { catalog: ImportedCatalog; replaced: boolean; withoutIcons: boolean }
  | { problem: string } => {
  const catalogs = importedCatalogs();
  const key = originKey(origin);
  const at = catalogs.findIndex((kept) => kept.key === key);

  if (at === -1 && catalogs.length >= MAX_IMPORTED_CATALOGS) {
    return { problem: FULL_TEXT };
  }

  const addedAt = at === -1 ? now : catalogs[at].addedAt;
  const withApps = (apps: CatalogApp[]): ImportedCatalog[] => {
    const catalog: ImportedCatalog = {
      addedAt,
      apps,
      key,
      origin,
      skipped: parsed.skipped,
      title: parsed.title,
    };

    return at === -1
      ? [...catalogs, catalog]
      : catalogs.map((kept, index) => (index === at ? catalog : kept));
  };
  let next = withApps(parsed.apps);
  let iconsLeftOut = false;

  if (sizeOf(next.map(toStored)) > MAX_KEPT_BYTES) {
    if (sizeAlone(parsed, origin, addedAt) > MAX_KEPT_BYTES) {
      return { problem: TOO_LARGE_TO_KEEP_TEXT };
    }

    next = withApps(withoutIcons(parsed.apps));
    iconsLeftOut = parsed.apps.some(({ icon }) => icon !== undefined);
    if (sizeOf(next.map(toStored)) > MAX_KEPT_BYTES) {
      return { problem: TOO_MUCH_TEXT };
    }
  }
  if (!writeStorage(next.map(toStored))) return { problem: NO_ROOM_TEXT };
  announce();

  return {
    catalog: next.find((kept) => kept.key === key) as ImportedCatalog,
    replaced: at !== -1,
    withoutIcons: iconsLeftOut,
  };
};

export const removeImportedCatalog = (key: string): void => {
  const catalogs = importedCatalogs();

  if (
    catalogs.some((kept) => kept.key === key) &&
    writeStorage(catalogs.filter((kept) => kept.key !== key).map(toStored))
  ) {
    announce();
  }
};

export const subscribeImportedCatalogs = (
  listener: () => void
): (() => void) => {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === IMPORTED_CATALOGS_KEY || event.key === null) listener();
  };

  window.addEventListener(IMPORTED_CATALOGS_EVENT, listener);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(IMPORTED_CATALOGS_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
};
