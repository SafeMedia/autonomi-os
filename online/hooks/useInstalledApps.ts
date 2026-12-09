import { useEffect } from "react";
import {
  catalogOwnerKeysFrom,
  PACKS_INDEX_URL,
} from "components/apps/AppStore/functions";
import { type AppManifest } from "utils/apps/manifest";
import {
  APPS_CHANGED_EVENT,
  type AppsChange,
  type AppsChangeDetail,
  getPackFile,
  type InstalledApp,
  listInstalledApps,
} from "utils/apps/packStore";
import {
  builtInAppsFrom,
  registerBuiltInApp,
  registerInstalledApp,
  unregisterInstalledApp,
} from "utils/apps/registry";
import {
  type BuiltInApp,
  markAppsRegistered,
  setBuiltInApps,
  setCatalogOwnerKeys,
} from "utils/apps/registryState";
import { withBasePath } from "utils/basePath";
import { blobToBase64 } from "utils/functions";


const ICON_MAX_BYTES = 512 * 1024;
const ICON_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/webp",
]);
export const FIRST_PASS_TIMEOUT_MS = 10_000;
export const REGISTRY_SYNC_DELAY_MS = 250;

const UNSHOWN_CHANGES: ReadonlySet<AppsChange> = new Set([
  "folders",
  "storage",
  "uploads",
]);

export const changesRegistry = (detail?: AppsChangeDetail): boolean =>
  !detail || !UNSHOWN_CHANGES.has(detail.change);

export const throttled = (
  run: () => void,
  delayMs: number
): { ask: () => void; stop: () => void } => {
  let timer: number | undefined;
  let again = false;
  const settle = (): void => {
    timer = undefined;

    if (again) {
      again = false;
      run();
      timer = window.setTimeout(settle, delayMs);
    }
  };

  return {
    ask: () => {
      if (timer === undefined) {
        run();
        timer = window.setTimeout(settle, delayMs);
      } else {
        again = true;
      }
    },
    stop: () => window.clearTimeout(timer),
  };
};

const iconCache = new Map<string, Promise<string | undefined>>();

type IconSource = Pick<InstalledApp, "packHash"> & {
  manifest: Pick<AppManifest, "icon">;
};

const readIcon = async ({
  manifest,
  packHash,
}: IconSource): Promise<string | undefined> => {
  if (!manifest.icon) return undefined;

  try {
    const blob = await getPackFile(packHash, manifest.icon);

    if (
      !blob ||
      blob.size === 0 ||
      blob.size > ICON_MAX_BYTES ||
      !ICON_TYPES.has(blob.type)
    ) {
      return undefined;
    }

    const dataUrl = await blobToBase64(blob);

    return dataUrl.startsWith(`data:${blob.type};base64,`)
      ? dataUrl
      : undefined;
  } catch {
    return undefined;
  }
};

export const loadAppIcon = (app: IconSource): Promise<string | undefined> => {
  const key = `${app.packHash}:${app.manifest.icon ?? ""}`;
  let icon = iconCache.get(key);

  if (!icon) {
    icon = readIcon(app);
    iconCache.set(key, icon);
  }

  return icon;
};

export const loadBuiltInApps = async (
  fetchCatalog: (url: string) => Promise<Response> = (url) =>
    fetch(url, { cache: "no-cache" })
): Promise<BuiltInApp[]> => {
  const response = await fetchCatalog(withBasePath(PACKS_INDEX_URL));

  if (!response.ok) {
    throw new Error(
      `${PACKS_INDEX_URL} could not be read (${response.status})`
    );
  }

  const catalog: unknown = await response.json();

  if (!Array.isArray(catalog)) {
    throw new TypeError(`${PACKS_INDEX_URL} is not a list of apps`);
  }

  setCatalogOwnerKeys(catalogOwnerKeysFrom(catalog));

  return builtInAppsFrom(catalog);
};

export const placeholdersFor = (
  builtIn: readonly BuiltInApp[],
  installed: readonly Pick<InstalledApp, "identity">[]
): BuiltInApp[] => {
  const installedIds = new Set(installed.map(({ identity }) => identity));

  return builtIn.filter(({ entry }) => !installedIds.has(entry.id));
};

export const installedAppIcon = (
  app: InstalledApp,
  builtIn: readonly BuiltInApp[],
  packIcon: (app: InstalledApp) => Promise<string | undefined> = loadAppIcon
): Promise<string | undefined> => {
  const shipped = builtIn.find(({ entry }) => entry.id === app.identity)?.entry;

  if (!shipped?.icon) return packIcon(app);

  const catalogKey = shipped.publicKey;
  const isCatalogPack =
    app.source === "bundled" ||
    (catalogKey !== undefined && app.publisherKey === catalogKey);

  return isCatalogPack ? Promise.resolve(shipped.icon) : packIcon(app);
};

export const syncInstalledApps = async (
  registered: Set<string>,
  builtIn: readonly BuiltInApp[] = [],
  readInstalled: () => Promise<InstalledApp[]> = listInstalledApps
): Promise<void> => {
  let apps: InstalledApp[];

  try {
    apps = await readInstalled();
  } catch (error) {
    builtIn
      .filter(({ entry }) => !registered.has(entry.id))
      .forEach((placeholder) => {
        registerBuiltInApp(placeholder);
        registered.add(placeholder.entry.id);
      });

    throw error;
  }

  const placeholders = placeholdersFor(builtIn, apps);
  const current = new Set([
    ...apps.map(({ identity }) => identity),
    ...placeholders.map(({ entry }) => entry.id),
  ]);

  registered.forEach((identity) => {
    if (!current.has(identity)) {
      unregisterInstalledApp(identity);
      registered.delete(identity);
    }
  });

  placeholders.forEach((placeholder) => {
    registerBuiltInApp(placeholder);
    registered.add(placeholder.entry.id);
  });

  await Promise.all(
    apps.map(async (app) => {
      registerInstalledApp(app, await installedAppIcon(app, builtIn));
      registered.add(app.identity);
    })
  );
};

const registeredApps = new Set<string>();

const useInstalledApps = (): void => {
  useEffect(() => {
    let active = true;
    let pending = Promise.resolve();
    let catalog: Promise<BuiltInApp[]> | undefined;
    const readCatalog = (): Promise<BuiltInApp[]> => {
      if (!catalog) {
        const loading = loadBuiltInApps().catch((error: unknown) => {
          console.error(
            "The catalog of built-in apps could not be read",
            error
          );
          if (catalog === loading) catalog = undefined;

          return [] as BuiltInApp[];
        });

        catalog = loading;
      }

      return catalog;
    };
    const firstPassTimer = window.setTimeout(
      markAppsRegistered,
      FIRST_PASS_TIMEOUT_MS
    );
    const sync = (): void => {
      pending = pending.then(async () => {
        if (!active) return;

        try {
          const builtIn = await readCatalog();

          setBuiltInApps(builtIn);
          await syncInstalledApps(registeredApps, builtIn);
        } catch (error) {
          console.error("Installed apps could not be registered", error);
        } finally {
          if (active) markAppsRegistered();
        }
      });
    };

    const resync = throttled(sync, REGISTRY_SYNC_DELAY_MS);
    const onChange = (event: Event): void => {
      const { detail } = event as CustomEvent<AppsChangeDetail | undefined>;

      if (changesRegistry(detail)) resync.ask();
    };

    sync();
    window.addEventListener(APPS_CHANGED_EVENT, onChange);

    return () => {
      active = false;
      window.clearTimeout(firstPassTimer);
      resync.stop();
      window.removeEventListener(APPS_CHANGED_EVENT, onChange);
    };
  }, []);
};

export default useInstalledApps;
