import processDirectory from "contexts/process/directory";
import {
  changesRegistry,
  installedAppIcon,
  loadBuiltInApps,
  placeholdersFor,
  REGISTRY_SYNC_DELAY_MS,
  syncInstalledApps,
  throttled,
} from "hooks/useInstalledApps";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import { type InstalledApp } from "utils/apps/packStore";
import { builtInAppsFrom } from "utils/apps/registry";
import {
  type BuiltInApp,
  getCatalogOwnerKey,
  setCatalogOwnerKeys,
} from "utils/apps/registryState";


const manifestOf = (value: Record<string, unknown>): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    permissions: [],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
    ...value,
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const installedApp = (
  id: string,
  source: InstalledApp["source"] = "bundled"
): InstalledApp => {
  const manifest = manifestOf({ id, name: `Installed ${id}` });

  return {
    grants: {},
    identity: id,
    installedAt: 1,
    manifest,
    packHash: "e".repeat(64),
    source,
    updatedAt: 1,
    version: manifest.version,
  };
};

const CATALOG = [
  {
    file: "/packs/shipped-paint.zip",
    icon: "/System/Icons/paint.webp",
    id: "shipped-paint",
    name: "Shipped Paint",
    permissions: [],
    publisher: "Tests",
    sha256: "f".repeat(64),
    size: 5,
    version: "1.0.0",
    window: { defaultSize: { height: 400, width: 500 } },
  },
  {
    file: "/packs/shipped-vim.zip",
    icon: "/System/Icons/vim.webp",
    id: "shipped-vim",
    name: "Shipped Vim",
    permissions: [],
    publisher: "Tests",
    sha256: "f".repeat(64),
    size: 5,
    version: "1.0.0",
  },
];
const BUILT_IN: BuiltInApp[] = builtInAppsFrom(CATALOG);
const IDS = ["shipped-paint", "shipped-vim", "store-app"];
const KEY = Buffer.alloc(32, 9).toString("base64url");
const OTHER_KEY = Buffer.alloc(32, 10).toString("base64url");

const fromNetwork = (publisherKey: string): InstalledApp => ({
  ...installedApp("shipped-paint", "autonomi"),
  publisherKey,
  sourceRef: "b".repeat(64),
});

const entryOf = (id: string): Record<string, unknown> | undefined => {
  const entry = processDirectory[`app-${id}`];

  if (!entry) return undefined;

  const { Component: _component, ...rest } = entry;

  return rest;
};

describe("placeholdersFor", () => {
  it("leaves out the shipped apps that are installed", () => {
    expect(
      placeholdersFor(BUILT_IN, [installedApp("shipped-vim")]).map(
        ({ entry }) => entry.id
      )
    ).toStrictEqual(["shipped-paint"]);
    expect(placeholdersFor([], [installedApp("x-app")])).toStrictEqual([]);
  });
});

describe("installedAppIcon", () => {
  const packIcon = jest.fn((_app: InstalledApp) =>
    Promise.resolve("data:image/webp;base64,AA==")
  );

  beforeEach(() => packIcon.mockClear());

  it("keeps the catalog's icon for a shipped app installed from the OS", async () => {
    await expect(
      installedAppIcon(installedApp("shipped-paint"), BUILT_IN, packIcon)
    ).resolves.toBe("/System/Icons/paint.webp");
    expect(packIcon).not.toHaveBeenCalled();
  });

  it("reads the pack's own icon otherwise", async () => {
    await expect(
      installedAppIcon(
        installedApp("shipped-paint", "autonomi"),
        BUILT_IN,
        packIcon
      )
    ).resolves.toBe("data:image/webp;base64,AA==");
    await expect(
      installedAppIcon(installedApp("store-app"), BUILT_IN, packIcon)
    ).resolves.toBe("data:image/webp;base64,AA==");
  });

  it("keeps the catalog's icon for a shipped app installed from its Autonomi copy", async () => {
    const shippedOnNetwork = builtInAppsFrom([
      { ...CATALOG[0], autonomi: "b".repeat(64), publicKey: KEY },
    ]);

    await expect(
      installedAppIcon(fromNetwork(KEY), shippedOnNetwork, packIcon)
    ).resolves.toBe("/System/Icons/paint.webp");
    await expect(
      installedAppIcon(fromNetwork(OTHER_KEY), shippedOnNetwork, packIcon)
    ).resolves.toBe("data:image/webp;base64,AA==");
  });
});

describe("syncInstalledApps", () => {
  afterEach(() => {
    IDS.forEach((id) => delete processDirectory[`app-${id}`]);
  });

  it("registers a placeholder for every shipped app that is not installed", async () => {
    const registered = new Set<string>();

    await syncInstalledApps(registered, BUILT_IN, () =>
      Promise.resolve([installedApp("shipped-vim")])
    );

    expect(entryOf("shipped-paint")).toStrictEqual({
      autoSizing: true,
      backgroundColor: "#000",
      defaultSize: { height: 400, width: 500 },
      icon: "/System/Icons/paint.webp",
      preferProcessIcon: true,
      title: "Shipped Paint",
    });
    expect(entryOf("shipped-vim")).toMatchObject({
      icon: "/System/Icons/vim.webp",
      title: "Installed shipped-vim",
    });
    expect([...registered].sort()).toStrictEqual([
      "shipped-paint",
      "shipped-vim",
    ]);
  });

  it("puts the placeholder back when a shipped app is uninstalled, and drops other apps", async () => {
    const registered = new Set<string>();

    await syncInstalledApps(registered, BUILT_IN, () =>
      Promise.resolve([
        installedApp("shipped-paint"),
        installedApp("store-app"),
      ])
    );
    expect(entryOf("shipped-paint")?.title).toBe("Installed shipped-paint");
    expect(entryOf("store-app")).toBeDefined();

    await syncInstalledApps(registered, BUILT_IN, () => Promise.resolve([]));

    expect(entryOf("shipped-paint")?.title).toBe("Shipped Paint");
    expect(entryOf("store-app")).toBeUndefined();
    expect(registered.has("store-app")).toBe(false);
  });

  it("still registers the shipped apps when the installed ones cannot be read", async () => {
    const registered = new Set<string>(["store-app"]);

    processDirectory["app-store-app"] = { ...processDirectory.Marked };

    await expect(
      syncInstalledApps(registered, BUILT_IN, () =>
        Promise.reject(new Error("no IndexedDB"))
      )
    ).rejects.toThrow("no IndexedDB");

    expect(entryOf("shipped-paint")?.title).toBe("Shipped Paint");
    expect(entryOf("shipped-vim")?.title).toBe("Shipped Vim");
    expect(entryOf("store-app")).toBeDefined();
  });

  it("registers only installed apps without a catalog", async () => {
    await syncInstalledApps(new Set(), [], () =>
      Promise.resolve([installedApp("store-app", "url")])
    );

    expect(entryOf("store-app")?.title).toBe("Installed store-app");
    expect(entryOf("shipped-paint")).toBeUndefined();
  });
});

describe("loadBuiltInApps", () => {
  const realFetch = window.fetch;

  afterEach(() => {
    window.fetch = realFetch;
  });

  it("revalidates the OS's catalog and reads its shipped apps, those with an address too", async () => {
    const fetchCatalog = jest.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve({
        json: () =>
          Promise.resolve([
            ...CATALOG,
            { ...CATALOG[0], autonomi: "b".repeat(64), id: "network-app" },
          ]),
        ok: true,
        status: 200,
      } as Response)
    );

    window.fetch = fetchCatalog as unknown as typeof fetch;

    const apps = await loadBuiltInApps();

    expect(fetchCatalog).toHaveBeenCalledWith("/packs/index.json", {
      cache: "no-cache",
    });
    expect(apps.map(({ entry }) => entry.id)).toStrictEqual([
      "shipped-paint",
      "shipped-vim",
      "network-app",
    ]);
    expect(apps[0].window).toStrictEqual({
      defaultSize: { height: 400, width: 500 },
    });
  });

  it("keeps the owner keys of the apps the OS does not ship", async () => {
    const ownerKey = Buffer.alloc(32, 9).toString("base64url");
    const apps = await loadBuiltInApps(() =>
      Promise.resolve({
        json: () =>
          Promise.resolve([
            ...CATALOG,
            {
              autonomi: "c".repeat(64),
              id: "owned-game",
              name: "Owned Game",
              owner: true,
              permissions: [],
              publicKey: ownerKey,
              publisher: "Game Studio",
              shipped: false,
              version: "1.0.0",
            },
          ]),
        ok: true,
        status: 200,
      } as Response)
    );

    try {
      expect(apps.map(({ entry }) => entry.id)).not.toContain("owned-game");
      expect(getCatalogOwnerKey("owned-game")).toBe(ownerKey);
    } finally {
      setCatalogOwnerKeys(new Map());
    }
  });

  it("fails when the catalog cannot be read", async () => {
    await expect(
      loadBuiltInApps(() =>
        Promise.resolve({ ok: false, status: 404 } as Response)
      )
    ).rejects.toThrow("/packs/index.json could not be read (404)");
  });

  it.each([
    ["an object", '{"error":"Not found"}'],
    ["text", '"Not found"'],
    ["a number", "404"],
    ["null", "null"],
  ])(
    "fails when the catalog is JSON of %s, not a list of apps, as when it cannot be read",
    async (_, body) => {
      const loading = loadBuiltInApps(() =>
        Promise.resolve({
          json: () => Promise.resolve(JSON.parse(body) as unknown),
          ok: true,
          status: 200,
        } as Response)
      );

      await expect(loading).rejects.toThrow(TypeError);
      await expect(loading).rejects.toThrow("/packs/index.json");
    }
  );

  it("keeps the owner keys it read before when the catalog is not a list", async () => {
    setCatalogOwnerKeys(new Map([["owned-game", KEY]]));

    try {
      await expect(
        loadBuiltInApps(() =>
          Promise.resolve({
            json: () => Promise.resolve({ apps: CATALOG }),
            ok: true,
            status: 200,
          } as Response)
        )
      ).rejects.toThrow(TypeError);
      expect(getCatalogOwnerKey("owned-game")).toBe(KEY);
    } finally {
      setCatalogOwnerKeys(new Map());
    }
  });
});

describe("the syncs a burst of changes makes", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("syncs for the changes the process directory shows, not for an app's uploads, folders or storage limit", () => {
    expect(
      (
        [
          "grants",
          "installed",
          "uninstalled",
          "updated",
          "uploads",
          "folders",
          "storage",
        ] as const
      ).map((change) => changesRegistry({ change, identity: "tube" }))
    ).toStrictEqual([true, true, true, true, false, false, false]);
    expect(changesRegistry()).toBe(true);
  });

  it("syncs at once, then once more after a burst, never once per change", () => {
    jest.useFakeTimers();

    const sync = jest.fn();
    const resync = throttled(sync, REGISTRY_SYNC_DELAY_MS);

    Array.from({ length: 200 }, () => resync.ask());

    const atOnce = sync.mock.calls.length;

    jest.advanceTimersByTime(REGISTRY_SYNC_DELAY_MS * 4);
    resync.stop();

    expect(atOnce).toBe(1);
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
