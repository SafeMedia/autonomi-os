import { createHash } from "crypto";
import { CATALOG_CONNECT_TIMEOUT_MS } from "components/apps/AppStore/catalogSource";
import {
  installBuiltInApp,
  launchPlan,
  LAZY_INSTALL_ERROR_NAME,
  type LazyInstallServices,
} from "components/system/Apps/SandboxedApp/lazyInstall";
import {
  ensureInstalled,
  launchErrorMessage,
  type LaunchServices,
  readyForLaunch,
} from "components/system/Apps/SandboxedApp/useAppLaunch";
import type * as FileSystemContext from "contexts/fileSystem";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import {
  ALREADY_INSTALLED_ERROR_NAME,
  APPS_CHANGED_EVENT,
  type AppsChange,
  type AppsChangeDetail,
  type InstalledApp,
  type InstallOptions,
} from "utils/apps/packStore";
import { builtInAppsFrom } from "utils/apps/registry";
import { type BuiltInApp } from "utils/apps/registryState";


jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: jest.fn(),
}));

const PACK = Uint8Array.from([80, 75, 3, 4, 1, 2, 3]);
const KEY = Buffer.alloc(32, 7).toString("base64url");
const ADDRESS = "c3".repeat(32);

const manifestOf = (id: string): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id,
    name: "Paint",
    permissions: [],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const recordOf = (id: string): InstalledApp => ({
  grants: {},
  identity: id,
  installedAt: 1,
  manifest: manifestOf(id),
  packHash: "1".repeat(64),
  source: "bundled",
  updatedAt: 1,
  version: "1.0.0",
});

const shippedApp = (fields: Record<string, unknown> = {}): BuiltInApp => {
  const [app] = builtInAppsFrom([
    {
      file: "/packs/paint.zip",
      icon: "/System/Icons/paint.webp",
      id: "paint",
      name: "Paint",
      permissions: [],
      publicKey: KEY,
      publisher: "Tests",
      sha256: createHash("sha256").update(PACK).digest("hex"),
      size: PACK.length,
      version: "1.0.0",
      ...fields,
    },
  ]);

  if (!app) throw new Error("catalog entry refused");

  return app;
};

const shipped = shippedApp();
const shippedOnNetwork = shippedApp({ autonomi: ADDRESS });

const downloadError = (reason: string, message: string): Error =>
  Object.assign(new Error(message), { name: "AutonomiDownloadError", reason });

const installedMeanwhile = (installed: InstalledApp): Error =>
  Object.assign(
    new Error(
      `${installed.manifest.name} was installed meanwhile, so this pack was not stored`
    ),
    { installed, name: ALREADY_INSTALLED_ERROR_NAME }
  );

const changeListeners = (calls: readonly (readonly unknown[])[]): unknown[] =>
  calls
    .filter(([type]) => type === APPS_CHANGED_EVENT)
    .map(([, listener]) => listener);

const announce = (change: AppsChange, identity = "paint"): void => {
  window.dispatchEvent(
    new CustomEvent<AppsChangeDetail>(APPS_CHANGED_EVENT, {
      detail: { change, identity },
    })
  );
};

type FakeInstallServices = LazyInstallServices & {
  download: jest.Mock;
  fetchPack: jest.Mock;
  install: jest.Mock;
  log: jest.Mock;
};

const servicesWith = (
  overrides: Partial<LazyInstallServices> = {},
  app = shipped
): FakeInstallServices =>
  ({
    download: jest.fn(() => Promise.resolve(PACK)),
    fetchPack: jest.fn(() => Promise.resolve(PACK)),
    getBuiltInApp: (identity: string) =>
      identity === "paint" ? app : undefined,
    install: jest.fn((_bytes: Uint8Array, _options: InstallOptions) =>
      Promise.resolve(recordOf("paint"))
    ),
    log: jest.fn(),
    ...overrides,
  }) as FakeInstallServices;

const servicesFor = (
  installed: InstalledApp | undefined,
  isShipped: boolean
): LaunchServices & { installBuiltInApp: jest.Mock } => ({
  getInstalledApp: () => Promise.resolve(installed),
  installBuiltInApp: jest.fn((identity: string) =>
    Promise.resolve(recordOf(identity))
  ),
  isBuiltInApp: () => isShipped,
});

const heldInstall = (): {
  finish: (app: InstalledApp) => void;
  install: () => Promise<InstalledApp>;
} => {
  const resolvers: ((app: InstalledApp) => void)[] = [];

  return {
    finish: (app) => resolvers.forEach((resolve) => resolve(app)),
    install: () =>
      new Promise<InstalledApp>((resolve) => {
        resolvers.push(resolve);
      }),
  };
};

describe("launchPlan", () => {
  it.each([
    [true, true, "ready"],
    [true, false, "ready"],
    [false, true, "install"],
    [false, false, "missing"],
  ] as const)("installed %p, shipped %p: %s", (installed, isShipped, plan) => {
    expect(launchPlan(installed, isShipped)).toBe(plan);
  });
});

describe("installBuiltInApp", () => {
  it("installs the shipped pack it downloaded, with the store's options", async () => {
    const services = servicesWith();

    await expect(installBuiltInApp("paint", services)).resolves.toStrictEqual(
      recordOf("paint")
    );
    expect(services.fetchPack).toHaveBeenCalledWith(shipped.entry);
    expect(services.download).not.toHaveBeenCalled();
    expect(services.install).toHaveBeenCalledWith(PACK, {
      expectedIdentity: "paint",
      expectedPublisherKey: KEY,
      ifNotInstalled: true,
      source: "bundled",
      sourceRef: "/packs/paint.zip",
    });
  });

  it("is still a shipped app when its catalog entry has an address", () => {
    expect(shippedOnNetwork.entry).toMatchObject({
      autonomi: ADDRESS,
      id: "paint",
      packUrl: "/packs/paint.zip",
    });
  });

  it("installs a shipped pack from the OS's own copy first, even when its catalog entry has an address", async () => {
    const services = servicesWith({}, shippedOnNetwork);

    await expect(installBuiltInApp("paint", services)).resolves.toMatchObject({
      identity: "paint",
    });
    expect(services.fetchPack).toHaveBeenCalledWith(shippedOnNetwork.entry);
    expect(services.download).not.toHaveBeenCalled();
    expect(services.install).toHaveBeenCalledWith(PACK, {
      expectedIdentity: "paint",
      expectedPublisherKey: KEY,
      ifNotInstalled: true,
      source: "bundled",
      sourceRef: "/packs/paint.zip",
    });
    expect(services.log).not.toHaveBeenCalled();
  });

  it("fetches the pack from its address when the OS's own copy cannot be used, and says so", async () => {
    const services = servicesWith(
      { fetchPack: jest.fn(() => Promise.reject(new Error("503"))) },
      shippedOnNetwork
    );

    await expect(installBuiltInApp("paint", services)).resolves.toMatchObject({
      identity: "paint",
    });
    expect(services.download).toHaveBeenCalledWith(
      ADDRESS,
      expect.objectContaining({
        connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS,
      })
    );
    expect(services.install).toHaveBeenCalledWith(PACK, {
      expectedIdentity: "paint",
      expectedPublisherKey: KEY,
      ifNotInstalled: true,
      source: "autonomi",
      sourceRef: ADDRESS,
    });
    expect(services.log).toHaveBeenCalledWith(
      "Paint: the OS's own copy could not be used (503), so it is fetched from its address"
    );
  });

  it("refuses network bytes that do not match the catalog's sha256", async () => {
    const services = servicesWith(
      {
        download: jest.fn(() => Promise.resolve(Uint8Array.from([1, 2, 3]))),
        fetchPack: jest.fn(() => Promise.reject(new Error("503"))),
      },
      shippedOnNetwork
    );

    await expect(installBuiltInApp("paint", services)).rejects.toMatchObject({
      message:
        "Paint could not be installed: the pack from the Autonomi network does not match the catalog's checksum",
      name: LAZY_INSTALL_ERROR_NAME,
    });
    expect(services.fetchPack).toHaveBeenCalledTimes(1);
    expect(services.install).not.toHaveBeenCalled();
  });

  it.each([
    ["unreachable", "Could not reach the Autonomi network"],
    ["timeout", "The Autonomi network took too long to answer"],
    ["not-found", "Not found on the Autonomi network"],
  ])(
    "lets the network's failure stand when the OS's own copy cannot be used: %s",
    async (reason, message) => {
      const services = servicesWith(
        {
          download: jest.fn(() =>
            Promise.reject(downloadError(reason, message))
          ),
          fetchPack: jest.fn(() => Promise.reject(new Error("503"))),
        },
        shippedOnNetwork
      );

      await expect(installBuiltInApp("paint", services)).rejects.toMatchObject({
        message: `Paint could not be installed: ${message}`,
        name: LAZY_INSTALL_ERROR_NAME,
      });
      expect(services.fetchPack).toHaveBeenCalledTimes(1);
      expect(services.install).not.toHaveBeenCalled();
    }
  );

  it("shares one install between windows opened at the same time", async () => {
    const { finish, install } = heldInstall();
    const services = servicesWith({ install: jest.fn(install) });
    const first = installBuiltInApp("paint", services);
    const second = installBuiltInApp("paint", services);

    expect(second).toBe(first);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    finish(recordOf("paint"));
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    expect(services.install).toHaveBeenCalledTimes(1);
  });

  it("says in a sentence why it failed, and tries again on the next open", async () => {
    const services = servicesWith({
      fetchPack: jest.fn(() =>
        Promise.reject(
          new Error("the downloaded pack does not match the catalog's checksum")
        )
      ),
    });
    const failure = installBuiltInApp("paint", services);

    await expect(failure).rejects.toMatchObject({
      message:
        "Paint could not be installed: the downloaded pack does not match the catalog's checksum",
      name: LAZY_INSTALL_ERROR_NAME,
    });
    expect(services.install).not.toHaveBeenCalled();

    services.fetchPack.mockResolvedValueOnce(PACK);

    await expect(installBuiltInApp("paint", services)).resolves.toMatchObject({
      identity: "paint",
    });
  });

  it("refuses a pack that turns out to hold another app", async () => {
    const services = servicesWith({
      install: jest.fn(() => Promise.resolve(recordOf("not-paint"))),
    });

    await expect(installBuiltInApp("paint", services)).rejects.toMatchObject({
      message:
        "Paint could not be installed: the OS's pack holds a different app",
      name: LAZY_INSTALL_ERROR_NAME,
    });
  });

  it("keeps an app installed while its pack was on the way as it is, and resolves to it for the window to start", async () => {
    const mine: InstalledApp = {
      ...recordOf("paint"),
      source: "autonomi",
      sourceRef: ADDRESS,
      version: "0.9.0",
    };
    const services = servicesWith({
      install: jest.fn(() => Promise.reject(installedMeanwhile(mine))),
    });

    await expect(installBuiltInApp("paint", services)).resolves.toStrictEqual(
      mine
    );
    expect(services.install).toHaveBeenCalledWith(
      PACK,
      expect.objectContaining({ ifNotInstalled: true })
    );
  });

  it("brings back no app installed and uninstalled while its pack was on the way", async () => {
    const services = servicesWith({
      fetchPack: jest.fn(() => {
        announce("installed");
        announce("uninstalled");

        return Promise.resolve(PACK);
      }),
    });

    await expect(installBuiltInApp("paint", services)).rejects.toMatchObject({
      message: "Paint could not be installed: it was uninstalled meanwhile",
      name: LAZY_INSTALL_ERROR_NAME,
    });
    expect(services.install).not.toHaveBeenCalled();
  });

  it("leaves it to the pack store when the app was installed again after an uninstall, and hears no other app", async () => {
    const services = servicesWith({
      fetchPack: jest.fn(() => {
        announce("uninstalled");
        announce("installed");
        announce("uninstalled", "vim");

        return Promise.resolve(PACK);
      }),
    });

    await expect(installBuiltInApp("paint", services)).resolves.toMatchObject({
      identity: "paint",
    });
    expect(services.install).toHaveBeenCalledWith(
      PACK,
      expect.objectContaining({ ifNotInstalled: true })
    );
  });

  it("stops listening for the app's changes once it is done", async () => {
    const add = jest.spyOn(window, "addEventListener");
    const remove = jest.spyOn(window, "removeEventListener");

    await installBuiltInApp("paint", servicesWith());

    const added = changeListeners(add.mock.calls);
    const removed = changeListeners(remove.mock.calls);

    add.mockRestore();
    remove.mockRestore();

    expect(added).toHaveLength(1);
    expect(removed).toStrictEqual(added);
  });

  it("installs nothing for an app the OS does not ship", async () => {
    const services = servicesWith();

    await expect(installBuiltInApp("ruffle", services)).rejects.toThrow(
      "it is not installed"
    );
    expect(services.fetchPack).not.toHaveBeenCalled();
  });
});

describe("ensureInstalled", () => {
  it("uses the installed record when there is one", async () => {
    const services = servicesFor(recordOf("paint"), true);

    await expect(ensureInstalled("paint", services)).resolves.toStrictEqual(
      recordOf("paint")
    );
    expect(services.installBuiltInApp).not.toHaveBeenCalled();
  });

  it("installs a shipped app first", async () => {
    const services = servicesFor(undefined, true);

    await expect(ensureInstalled("paint", services)).resolves.toMatchObject({
      identity: "paint",
    });
    expect(services.installBuiltInApp).toHaveBeenCalledWith("paint");
  });

  it("starts nothing that is neither installed nor shipped", async () => {
    const services = servicesFor(undefined, false);

    await expect(ensureInstalled("paint", services)).rejects.toThrow(
      "it is not installed"
    );
    expect(services.installBuiltInApp).not.toHaveBeenCalled();
  });
});

describe("readyForLaunch", () => {
  it("carries the OS's own AutoTube's data into its pack once the pack is installed, before the launch goes on", async () => {
    const order: string[] = [];
    const services = servicesFor(undefined, true);

    services.installBuiltInApp.mockImplementation((identity: string) => {
      order.push("install");

      return Promise.resolve(recordOf(identity));
    });

    const app = await readyForLaunch("autotube", {
      ...services,
      migrateAutoTube: () => {
        order.push("migrate");

        return Promise.resolve();
      },
    });

    expect([app.identity, order]).toStrictEqual([
      "autotube",
      ["install", "migrate"],
    ]);
  });

  it("carries nothing for another app", async () => {
    const migrateAutoTube = jest.fn(() => Promise.resolve());

    await readyForLaunch("paint", {
      ...servicesFor(recordOf("paint"), true),
      migrateAutoTube,
    });

    expect(migrateAutoTube).not.toHaveBeenCalled();
  });

  it("launches the pack all the same when the carrying over fails, saying so in the console", async () => {
    const error = jest.spyOn(console, "error").mockImplementation();

    await expect(
      readyForLaunch("autotube", {
        ...servicesFor(recordOf("autotube"), true),
        migrateAutoTube: () => Promise.reject(new Error("no IndexedDB")),
      })
    ).resolves.toMatchObject({ identity: "autotube" });
    expect(error).toHaveBeenCalledTimes(1);

    error.mockRestore();
  });
});

describe("launchErrorMessage", () => {
  it("shows an install failure as its own sentence", () => {
    const error = Object.assign(new Error("Paint could not be installed: x"), {
      name: LAZY_INSTALL_ERROR_NAME,
    });

    expect(launchErrorMessage("paint", error)).toBe(
      "Paint could not be installed: x."
    );
  });

  it("names the app and the reason otherwise", () => {
    expect(launchErrorMessage("paint", new Error("it is not installed"))).toBe(
      "paint could not be started: it is not installed."
    );
    expect(launchErrorMessage("paint", "odd")).toBe(
      "paint could not be started: an unknown error."
    );
  });
});
