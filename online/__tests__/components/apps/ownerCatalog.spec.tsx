import { generateKeyPairSync } from "crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import * as builder from "scripts/buildPacks";
import { ThemeProvider } from "styled-components";
import {
  CATALOG_CONNECT_TIMEOUT_MS,
  type CatalogFetchServices,
  catalogSourcePlan,
  checkCatalogHash,
  fetchCatalogBytes,
  fetchCatalogPack,
} from "components/apps/AppStore/catalogSource";
import {
  type CatalogEntry,
  catalogOwnerKeysFrom,
  type InstalledAppLike,
  mergeCatalog,
  offersOwnerRelease,
  OWNER_RELEASE_NOTE,
  parseCatalog,
  parseCatalogEntry,
} from "components/apps/AppStore/functions";
import InstallScreen from "components/apps/AppStore/InstallScreen";
import {
  installBuiltInApp,
  LAZY_INSTALL_ERROR_NAME,
  type LazyInstallServices,
} from "components/system/Apps/SandboxedApp/lazyInstall";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { type InstalledApp } from "utils/apps/packStore";
import { builtInAppsFrom } from "utils/apps/registry";
import { keyFingerprint } from "utils/apps/signature";


jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

type BuildPaths = {
  iconsDir: string;
  outDir: string;
  packsDir: string;
  programFilesDir: string;
};
type Builder = {
  buildPacks: (
    packs: Record<string, { folder: string; icon: string }>,
    paths: BuildPaths,
    signingKey: {
      development?: boolean;
      fingerprint: string;
      publicKey: string;
      sign: (bytes: Uint8Array) => Uint8Array;
    },
    options: { warn: (line: string) => void }
  ) => unknown[];
};

const { buildPacks } = builder as unknown as Builder;

const ADDRESS = "ab".repeat(32);
const OWNER_KEY = generateKeyPairSync("ed25519").publicKey.export({
  format: "jwk",
}).x as string;
const OTHER_KEY = Buffer.alloc(32, 9).toString("base64url");
const OWNER_NAME = "Demo Games Ltd";
const PACK = Uint8Array.from([80, 75, 3, 4, 1, 2, 3]);
const PERMISSIONS = [
  { key: "storage", reason: "Keeps the high scores." },
  { key: "pointerLock" },
];
const OWNER_FIELDS = {
  autonomi: ADDRESS,
  fingerprint: keyFingerprint(OWNER_KEY),
  icon: "/System/Icons/quake3.webp",
  id: "quake3",
  name: "Quake III Arena",
  owner: true,
  permissions: PERMISSIONS,
  publicKey: OWNER_KEY,
  publisher: OWNER_NAME,
  version: "1.0.0",
};

const ownerEntryWith = (fields: Record<string, unknown> = {}): CatalogEntry => {
  const entry = parseCatalogEntry({ ...OWNER_FIELDS, ...fields });

  if (!entry) throw new Error("owner entry refused");

  return entry;
};

const OWNER_ENTRY = ownerEntryWith();

const UNREACHABLE = Object.assign(
  new Error("Could not reach the Autonomi network"),
  { name: "AutonomiDownloadError", reason: "unreachable" }
);

type FakeServices = Required<CatalogFetchServices> & {
  download: jest.Mock;
  fetchLocal: jest.Mock;
  log: jest.Mock<void, [string]>;
};

const servicesWith = (
  download: () => Promise<Uint8Array> = () => Promise.resolve(PACK)
): FakeServices => ({
  download: jest.fn(download),
  fetchLocal: jest.fn(() => Promise.resolve(PACK)),
  log: jest.fn(),
});

describe("owners' entries in the catalog", () => {
  it("keeps the entry the builder writes for an owner's upload", () => {
    const base = mkdtempSync(join(tmpdir(), "owner-entry-"));
    const paths = {
      iconsDir: join(base, "icons"),
      outDir: join(base, "out"),
      packsDir: join(base, "packs"),
      programFilesDir: join(base, "program-files"),
    };

    try {
      mkdirSync(join(paths.packsDir, "quake3"), { recursive: true });
      mkdirSync(join(paths.programFilesDir, "Quake3"), { recursive: true });
      mkdirSync(paths.iconsDir, { recursive: true });
      writeFileSync(
        join(paths.packsDir, "quake3", "manifest.json"),
        JSON.stringify({
          entry: "index.html",
          icon: "icon.webp",
          id: "quake3",
          name: "Quake III Arena",
          permissions: PERMISSIONS,
          publisher: "Autonomi OS",
          sdk: 1,
          version: "1.0.0",
        })
      );
      writeFileSync(join(paths.programFilesDir, "Quake3", "index.html"), "");
      writeFileSync(join(paths.iconsDir, "quake3.webp"), "RIFF");
      writeFileSync(
        join(paths.packsDir, "publishing.json"),
        JSON.stringify({ quake3: { publishedBy: "owner" } })
      );
      writeFileSync(
        join(paths.packsDir, "autonomi-addresses.json"),
        JSON.stringify({
          quake3: {
            address: ADDRESS,
            publicKey: OWNER_KEY,
            publisher: OWNER_NAME,
          },
        })
      );
      buildPacks(
        { quake3: { folder: "Quake3", icon: "quake3.webp" } },
        paths,
        {
          development: true,
          fingerprint: "0000 0000 0000 0000",
          publicKey: OTHER_KEY,
          sign: () => new Uint8Array(64),
        },
        { warn: jest.fn() }
      );

      const [entry] = parseCatalog(
        JSON.parse(readFileSync(join(paths.outDir, "index.json"), "utf8"))
      );

      expect(entry).toStrictEqual({ ...OWNER_ENTRY, shipped: false });
      expect(entry).not.toHaveProperty("packUrl");
      expect(entry).not.toHaveProperty("sha256");
    } finally {
      rmSync(base, { force: true, recursive: true });
    }
  });

  it.each([
    ["owner set to false", { owner: false }],
    ["owner set to a word", { owner: "yes" }],
    ["a sha256", { sha256: "a".repeat(64) }],
    ["a file of the OS's own", { file: "/packs/quake3.zip" }],
    ["no address", { autonomi: undefined }],
    ["no key", { publicKey: undefined }],
    ["a malformed key", { publicKey: "short" }],
    ["no publisher", { publisher: undefined }],
  ])("drops an owner's entry with %s", (_label, fields) => {
    expect(parseCatalogEntry({ ...OWNER_FIELDS, ...fields })).toBeUndefined();
  });

  it("still drops an entry of the OS's own without a sha256", () => {
    expect(
      parseCatalogEntry({
        file: "/packs/vim.zip",
        id: "vim",
        name: "Vim",
        permissions: [],
        publisher: "Tests",
        size: 10,
        version: "1.0.0",
      })
    ).toBeUndefined();
  });

  it("registers an owner's pack as an app the OS ships", () => {
    expect(builtInAppsFrom([OWNER_FIELDS])).toStrictEqual([
      { entry: OWNER_ENTRY },
    ]);
  });
});

describe("where an owner's pack comes from", () => {
  it.each([
    ["an app the OS ships", { builtIn: true }],
    ["any other app", { builtIn: false }],
    [
      "an app pinned to the owner's key",
      { builtIn: true, pinnedKey: OWNER_KEY },
    ],
    [
      "an app pinned to another key",
      { builtIn: true, pinnedKey: OTHER_KEY },
    ],
  ])("is the owner's address only for %s", (_label, options) => {
    expect(catalogSourcePlan(OWNER_ENTRY, options)).toStrictEqual({
      address: ADDRESS,
      kind: "owner",
    });
  });

  it("downloads from the address, checks no sha256 and installs with the owner's key and the catalog's permissions", async () => {
    const services = servicesWith();

    await expect(
      fetchCatalogBytes(
        OWNER_ENTRY,
        catalogSourcePlan(OWNER_ENTRY, { builtIn: true }),
        services
      )
    ).resolves.toStrictEqual({
      bytes: PACK,
      options: {
        catalogOwner: true,
        expectedPublisherKey: OWNER_KEY,
        grants: { pointerLock: true, storage: true },
        source: "autonomi",
        sourceRef: ADDRESS,
      },
    });
    expect(services.download.mock.calls).toStrictEqual([
      [ADDRESS, { connectTimeoutMs: CATALOG_CONNECT_TIMEOUT_MS }],
    ]);
    expect(services.fetchLocal).not.toHaveBeenCalled();
  });

  it("downloads the owner's upload for an app pinned to another key too", async () => {
    const services = servicesWith();

    await expect(
      fetchCatalogBytes(
        OWNER_ENTRY,
        catalogSourcePlan(OWNER_ENTRY, {
          builtIn: true,
          pinnedKey: OTHER_KEY,
        }),
        services
      )
    ).resolves.toMatchObject({
      bytes: PACK,
      options: { catalogOwner: true, expectedPublisherKey: OWNER_KEY },
    });
    expect(services.download).toHaveBeenCalledTimes(1);
    expect(services.fetchLocal).not.toHaveBeenCalled();
  });

  it("never falls back to the OS's copy when the network cannot be reached", async () => {
    const services = servicesWith(() => Promise.reject(UNREACHABLE));

    await expect(
      fetchCatalogBytes(
        OWNER_ENTRY,
        { address: ADDRESS, kind: "owner" },
        services
      )
    ).rejects.toBe(UNREACHABLE);
    expect(services.fetchLocal).not.toHaveBeenCalled();
    expect(services.log).not.toHaveBeenCalled();
  });

  it("refuses an empty download, and an entry that names no key", async () => {
    const empty = servicesWith(() => Promise.resolve(new Uint8Array(0)));
    const noKey = servicesWith();

    await expect(
      fetchCatalogBytes(OWNER_ENTRY, { address: ADDRESS, kind: "owner" }, empty)
    ).rejects.toThrow("the pack is empty");
    await expect(
      fetchCatalogBytes(
        { ...OWNER_ENTRY, publicKey: undefined },
        { address: ADDRESS, kind: "owner" },
        noKey
      )
    ).rejects.toThrow(
      "the catalog does not say where and by whom the pack was published"
    );
    expect(noKey.download).not.toHaveBeenCalled();
  });

  it("never takes the OS's copy for an entry without a sha256 or a pack URL", async () => {
    const fetchPack = jest.fn();

    await expect(checkCatalogHash(OWNER_ENTRY, PACK)).rejects.toThrow(
      "the catalog gives no checksum for the pack"
    );
    await expect(fetchCatalogPack(OWNER_ENTRY, fetchPack)).rejects.toThrow(
      "the OS serves no copy of the pack"
    );
    expect(fetchPack).not.toHaveBeenCalled();
  });
});

describe("opening an owner's pack for the first time", () => {
  const INSTALLED = { identity: "quake3" } as InstalledApp;

  const lazyServices = (
    download: () => Promise<Uint8Array>
  ): LazyInstallServices & { fetchPack: jest.Mock; install: jest.Mock } => ({
    download: jest.fn(download),
    fetchPack: jest.fn(() => Promise.resolve(PACK)),
    getBuiltInApp: (identity) =>
      identity === "quake3" ? { entry: OWNER_ENTRY } : undefined,
    install: jest.fn(() => Promise.resolve(INSTALLED)),
    log: jest.fn(),
  });

  it("installs the owner's upload with the owner's key and the catalog's permissions", async () => {
    const services = lazyServices(() => Promise.resolve(PACK));

    await expect(installBuiltInApp("quake3", services)).resolves.toBe(
      INSTALLED
    );
    expect(services.install.mock.calls).toStrictEqual([
      [
        PACK,
        {
          catalogOwner: true,
          expectedIdentity: "quake3",
          expectedPublisherKey: OWNER_KEY,
          grants: { pointerLock: true, storage: true },
          ifNotInstalled: true,
          source: "autonomi",
          sourceRef: ADDRESS,
        },
      ],
    ]);
    expect(services.fetchPack).not.toHaveBeenCalled();
  });

  it("says why it cannot install without the network, and installs nothing else", async () => {
    const services = lazyServices(() => Promise.reject(UNREACHABLE));

    await expect(installBuiltInApp("quake3", services)).rejects.toMatchObject({
      message:
        "Quake III Arena could not be installed: Could not reach the Autonomi network",
      name: LAZY_INSTALL_ERROR_NAME,
    });
    expect(services.fetchPack).not.toHaveBeenCalled();
    expect(services.install).not.toHaveBeenCalled();
  });
});

const BUNDLED_COPY: InstalledAppLike = {
  grants: { pointerLock: true, storage: true },
  identity: "quake3",
  manifest: { ...OWNER_ENTRY.manifest, publisher: "Autonomi OS" },
  publisherKey: OTHER_KEY,
  version: "1.0.0",
};

describe("the owner's upload in the store list", () => {
  it("is offered as an update over a copy signed with another key, at the same version too", () => {
    expect(offersOwnerRelease(OWNER_ENTRY, BUNDLED_COPY)).toBe(true);
    expect(mergeCatalog([OWNER_ENTRY], [BUNDLED_COPY])[0].state).toBe("update");
  });

  it("is not offered once the app is pinned to the owner's key, nor for an entry of the OS's own", () => {
    const ownersCopy = { ...BUNDLED_COPY, publisherKey: OWNER_KEY };
    const ours = { ...OWNER_ENTRY, owner: undefined, publicKey: OWNER_KEY };

    expect(offersOwnerRelease(OWNER_ENTRY, ownersCopy)).toBe(false);
    expect(mergeCatalog([OWNER_ENTRY], [ownersCopy])[0].state).toBe(
      "installed"
    );
    expect(offersOwnerRelease(ours, BUNDLED_COPY)).toBe(false);
    expect(offersOwnerRelease(OWNER_ENTRY)).toBe(false);
  });
});

describe("the install screen of an owner's pack", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows the owner's name and key fingerprint, and the address", () => {
    const [app] = mergeCatalog([OWNER_ENTRY], []);

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <InstallScreen
            app={app}
            busy={false}
            onAccept={jest.fn()}
            onDeny={jest.fn()}
          />
        </ThemeProvider>
      );
    });

    expect(container.querySelector(".publisher")?.textContent).toBe(
      `${OWNER_NAME} · key ${keyFingerprint(OWNER_KEY)}`
    );
    expect(container.querySelector(".source")?.textContent).toBe(
      "From the Autonomi network · abababab…abababab"
    );
    expect(container.textContent).toContain("Version 1.0.0");
    expect(container.querySelector(".owner-release")).toBeNull();
  });

  it("says that the owner's upload replaces the copy the OS bundled and keeps the app's data", () => {
    const [app] = mergeCatalog([OWNER_ENTRY], [BUNDLED_COPY]);

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <InstallScreen
            app={app}
            busy={false}
            onAccept={jest.fn()}
            onDeny={jest.fn()}
          />
        </ThemeProvider>
      );
    });

    expect(container.querySelector(".publisher")?.textContent).toBe(
      `${OWNER_NAME} · key ${keyFingerprint(OWNER_KEY)}`
    );
    expect(container.querySelector(".owner-release")?.textContent).toBe(
      OWNER_RELEASE_NOTE
    );
    expect(OWNER_RELEASE_NOTE).toBe(
      "From its publisher: it replaces the installed copy, which is signed with another key. The app keeps its settings and files."
    );
    expect(container.textContent).toContain("Version 1.0.0");
    expect(container.textContent).not.toContain("Reinstall");
  });
});

describe("catalogOwnerKeysFrom", () => {
  it("lists the key of every owner entry, also of an app the OS does not ship", () => {
    const ownerKey = Buffer.alloc(32, 9).toString("base64url");
    const owned = {
      autonomi: "c".repeat(64),
      id: "owned-game",
      name: "Owned Game",
      owner: true,
      permissions: [],
      publicKey: ownerKey,
      publisher: "Game Studio",
      shipped: false,
      version: "1.0.0",
    };

    expect([
      ...catalogOwnerKeysFrom([{ id: "not-an-entry" }, owned]),
    ]).toStrictEqual([["owned-game", ownerKey]]);
  });

  it.each([undefined, {}, "x"])("has nothing for %p", (catalog) => {
    expect(catalogOwnerKeysFrom(catalog).size).toBe(0);
  });
});
