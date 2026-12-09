import {
  type CatalogFetchServices,
  catalogSourcePlan,
  fetchCatalogBytes,
  fetchCatalogPack,
} from "components/apps/AppStore/catalogSource";
import {
  type AutonomiDownloadOptions,
  downloadFromAutonomi,
} from "utils/apps/autonomiSource";
import {
  alreadyInstalledApp,
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
  type InstalledApp,
  type InstallOptions,
  installPackFromBytes,
} from "utils/apps/packStore";
import { type BuiltInApp, getBuiltInApp } from "utils/apps/registryState";


export const LAZY_INSTALL_ERROR_NAME = "LazyInstallError";

export type LaunchPlan = "install" | "missing" | "ready";

export const launchPlan = (
  installed: boolean,
  shipped: boolean
): LaunchPlan => {
  if (installed) return "ready";

  return shipped ? "install" : "missing";
};

const installError = (name: string, reason: string): Error => {
  const error = new Error(`${name} could not be installed: ${reason}`);

  error.name = LAZY_INSTALL_ERROR_NAME;

  return error;
};

const reasonOf = (error: unknown): string =>
  (error instanceof Error ? error.message : "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim()
    .slice(0, 200) || "an unknown error";

export type InstallProgress =
  | { loaded: number; phase: "downloading"; total: number }
  | { phase: "connecting" }
  | { phase: "installing" };

export type LazyInstallServices = {
  download: (
    address: string,
    options?: AutonomiDownloadOptions
  ) => Promise<Uint8Array>;
  fetchPack: (
    entry: Parameters<CatalogFetchServices["fetchLocal"]>[0],
    onProgress?: (loaded: number, total: number) => void
  ) => ReturnType<CatalogFetchServices["fetchLocal"]>;
  getBuiltInApp: (identity: string) => BuiltInApp | undefined;
  install: (
    bytes: Uint8Array,
    options: InstallOptions
  ) => Promise<InstalledApp>;
  log?: (message: string) => void;
};

const SERVICES: LazyInstallServices = {
  download: (address, options) => downloadFromAutonomi(address, options),
  fetchPack: (entry, onProgress) =>
    fetchCatalogPack(entry, undefined, onProgress),
  getBuiltInApp,
  install: installPackFromBytes,
};

const installs = new Map<string, Promise<InstalledApp>>();

export const installBuiltInApp = (
  identity: string,
  services: LazyInstallServices = SERVICES,
  onProgress?: (progress: InstallProgress) => void
): Promise<InstalledApp> => {
  const running = installs.get(identity);

  if (running) return running;

  const install = (async (): Promise<InstalledApp> => {
    const shipped = services.getBuiltInApp(identity);

    if (!shipped) throw new Error("it is not installed");

    const { entry } = shipped;
    let uninstalled = false;
    const changed = (event: Event): void => {
      const { detail } = event as CustomEvent<AppsChangeDetail | undefined>;

      if (detail?.identity !== identity) return;
      if (detail.change === "uninstalled") uninstalled = true;
      else if (detail.change === "installed") uninstalled = false;
    };
    let app: InstalledApp;

    window.addEventListener(APPS_CHANGED_EVENT, changed);

    try {
      const { bytes, options } = await fetchCatalogBytes(
        entry,
        catalogSourcePlan(entry, { builtIn: true }),
        {
          download: (address, downloadOptions) =>
            services.download(address, {
              ...downloadOptions,
              ...(onProgress && {
                onProgress: (progress) =>
                  onProgress(
                    progress.phase === "downloading"
                      ? progress
                      : { phase: "connecting" }
                  ),
              }),
            }),
          fetchLocal: (pack) =>
            onProgress
              ? services.fetchPack(pack, (loaded, total) =>
                  onProgress({ loaded, phase: "downloading", total })
                )
              : services.fetchPack(pack),
          ...(services.log && { log: services.log }),
        }
      );

      if (uninstalled) throw new Error("it was uninstalled meanwhile");

      onProgress?.({ phase: "installing" });
      app = await services.install(bytes, {
        ...options,
        expectedIdentity: identity,
        ifNotInstalled: true,
      });
    } catch (error) {
      const installed = alreadyInstalledApp(error);

      if (installed) return installed;

      throw installError(entry.name, reasonOf(error));
    } finally {
      window.removeEventListener(APPS_CHANGED_EVENT, changed);
    }

    if (app.identity !== identity) {
      throw installError(entry.name, "the OS's pack holds a different app");
    }

    return app;
  })();

  const forget = (): void => {
    if (installs.get(identity) === install) installs.delete(identity);
  };

  installs.set(identity, install);
  install
    .catch(() => {
      // empty
    })
    .finally(forget);

  return install;
};
