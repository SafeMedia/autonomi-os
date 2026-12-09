import { dirname } from "path";
import type * as AutonomiFileActions from "components/system/Files/FileEntry/autonomiFileActions";
import { APP_CATALOG_KIND } from "utils/apps/appCatalog";
import {
  addCatalogBack,
  appRestoreOutcomes,
  askReinstall,
  isCatalogHere,
  NOT_INSTALLED_TEXT,
  noteAppRestore,
  OTHER_APP_TEXT,
  OTHER_KEY_TEXT,
  OTHER_PACK_TEXT,
  ownDataOf,
  putBackApp,
  reinstallProblem,
  reinstallRequestOf,
  resetAppRestore,
  restoredGrants,
  standingOf,
  subscribeAppRestore,
} from "utils/apps/appRestore";
import { type SavedApp } from "utils/apps/appSnapshot";
import type * as AppStorageModule from "utils/apps/appStorage";
import { type AppStorage } from "utils/apps/appStorage";
import type * as FollowedModule from "utils/apps/followedCatalogs";
import type * as ImportedModule from "utils/apps/importedCatalogs";
import { type ImportedCatalog } from "utils/apps/importedCatalogs";
import { validateManifest } from "utils/apps/manifest";
import type * as PackStoreModule from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";


const mockInstalled = new Map<string, InstalledApp>();
const mockStores = new Map<string, AppStorage>();
const mockKept: ImportedCatalog[] = [];
const mockFollowed: { path: string; pointer: string }[] = [];
const mockCalls: string[] = [];
const mockSaveCopy = jest.fn(
  (_fs: unknown, _folder: string, file: { name: string }, _bytes: unknown) =>
    Promise.resolve(file.name)
);
const mockFollow = jest.fn((record: { path: string; pointer: string }) => {
  mockFollowed.push({ path: record.path, pointer: record.pointer });

  return Promise.resolve(record);
});

const changeApp = (
  identity: string,
  change: (app: InstalledApp) => InstalledApp
): Promise<InstalledApp> => {
  const app = mockInstalled.get(identity);

  if (!app) return Promise.reject(new Error("not installed"));

  const next = change(app);

  mockInstalled.set(identity, next);

  return Promise.resolve(next);
};

jest.mock<Partial<typeof PackStoreModule>>("utils/apps/packStore", () => ({
  ...jest.requireActual<typeof PackStoreModule>("utils/apps/packStore"),
  getInstalledApp: (identity: string) =>
    Promise.resolve(mockInstalled.get(identity)),
  grantFolder: (identity: string, folder: string, at?: number) => {
    mockCalls.push(`grantFolder ${folder}`);

    return changeApp(identity, (app) => ({
      ...app,
      folders: [...(app.folders ?? []), { at: at ?? 0, folder }],
    }));
  },
  setAutoAccept: (
    identity: string,
    key: "downloads" | "links",
    on: boolean
  ) => {
    mockCalls.push(`setAutoAccept ${key} ${on}`);

    return changeApp(identity, (app) => ({
      ...app,
      autoAccept: on
        ? [...(app.autoAccept ?? []), key]
        : (app.autoAccept ?? []).filter((each) => each !== key),
    }));
  },
  setGrants: (identity: string, grants: InstalledApp["grants"]) => {
    mockCalls.push("setGrants");

    return changeApp(identity, (app) => ({ ...app, grants }));
  },
  setStorageLimit: (identity: string, limit: number | undefined) => {
    mockCalls.push(`setStorageLimit ${limit}`);

    return changeApp(identity, (app) => ({ ...app, storageLimitBytes: limit }));
  },
}));
jest.mock<Partial<typeof AppStorageModule>>("utils/apps/appStorage", () => ({
  ...jest.requireActual<typeof AppStorageModule>("utils/apps/appStorage"),
  getAppStorage: (identity: string) =>
    Promise.resolve({ ...mockStores.get(identity) }),
  replaceAppStorage: (identity: string, storage: AppStorage) => {
    mockCalls.push("replaceAppStorage");
    mockStores.set(identity, { ...storage });

    return Promise.resolve();
  },
}));
jest.mock<Partial<typeof ImportedModule>>(
  "utils/apps/importedCatalogs",
  () => ({
    addImportedCatalog: (parsed, origin) => {
      const catalog: ImportedCatalog = {
        addedAt: 1,
        apps: parsed.apps,
        key: "address" in origin ? `address:${origin.address}` : origin.path,
        origin,
        skipped: parsed.skipped,
        title: parsed.title,
      };

      mockKept.push(catalog);

      return { catalog, replaced: false, withoutIcons: false };
    },
    importedCatalogs: () => [...mockKept],
  })
);
jest.mock<Partial<typeof FollowedModule>>(
  "utils/apps/followedCatalogs",
  () => ({
    followCatalog: (record) =>
      mockFollow(record) as unknown as ReturnType<
        typeof FollowedModule.followCatalog
      >,
    followedCatalogs: () =>
      mockFollowed as unknown as ReturnType<
        typeof FollowedModule.followedCatalogs
      >,
  })
);
jest.mock<Partial<typeof AutonomiFileActions>>(
  "components/system/Files/FileEntry/autonomiFileActions",
  () => ({
    saveCopy: (
      fs: unknown,
      folder: string,
      file: { name: string },
      bytes: unknown
    ) => mockSaveCopy(fs, folder, file, bytes),
  })
);

const KEY = Buffer.alloc(32, 2).toString("base64url");
const OTHER_KEY = Buffer.alloc(32, 3).toString("base64url");
const SAVED_AT = 1_760_000_000_000;

const hex64 = (value: number): string => value.toString(16).padStart(64, "0");

const MANIFEST = (() => {
  const validation = validateManifest({
    entry: "index.html",
    id: "star-chart",
    name: "Star Chart",
    permissions: [
      { key: "storage" },
      { key: "links" },
      { key: "downloads" },
      { key: "files.folder" },
    ],
    publisher: "Sky Maps",
    sdk: 1,
    version: "1.2.0",
  });

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  return validation.manifest;
})();

const SAVED: SavedApp = {
  address: hex64(0xa1),
  autoAccept: ["links"],
  files: [
    {
      bytes: Uint8Array.from(Buffer.from('{"stars":3}')),
      mtimeMs: SAVED_AT - 10,
      path: "catalogs/stars.json",
    },
  ],
  folders: [
    { at: 5, folder: "/Users/Public/Videos" },
    { at: 6, folder: "/Users/Public/Gone" },
  ],
  grants: { downloads: false, links: true, storage: true },
  id: "star-chart",
  leftOut: { files: 2, paths: ["big.bin", "huge.bin"], settings: false },
  name: "Star Chart",
  packHash: hex64(0xa2),
  publisher: "Sky Maps",
  publisherKey: KEY,
  source: "autonomi",
  storage: { theme: "dark" },
  storageLimitBytes: 20 * 1024 * 1024,
  version: "1.2.0",
};

const installedApp = (changes: Partial<InstalledApp> = {}): InstalledApp => ({
  grants: { downloads: true, links: true, storage: true },
  identity: "star-chart",
  installedAt: 1,
  manifest: MANIFEST,
  packHash: hex64(0xa2),
  publisherKey: KEY,
  source: "autonomi",
  sourceRef: hex64(0xa1),
  updatedAt: 1,
  version: "1.2.0",
  ...changes,
});

const mockFiles = new Map<string, { bytes: Buffer; mtimeMs: number }>();
const mockFolders = new Set<string>(["/Users/Public/Videos"]);
const fs = {
  exists: jest.fn((path: string) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path))
  ),
  mkdirRecursive: jest.fn((path: string) => {
    mockFolders.add(path);

    return Promise.resolve();
  }),
  readFile: jest.fn((path: string) => {
    const file = mockFiles.get(path);

    return file
      ? Promise.resolve(file.bytes)
      : Promise.reject(new Error("ENOENT"));
  }),
  stat: jest.fn((path: string) => {
    const file = mockFiles.get(path);

    return file
      ? Promise.resolve({ mtimeMs: file.mtimeMs, size: file.bytes.length })
      : Promise.reject(new Error("ENOENT"));
  }),
  updateFolder: jest.fn(
    (_folder: string, _newFile?: string, _oldFile?: string) => Promise.resolve()
  ),
  writeFile: jest.fn(
    (path: string, data: Buffer | string, _overwrite?: boolean) => {
      if (!mockFolders.has(dirname(path))) return Promise.resolve(false);

      mockFiles.set(path, { bytes: Buffer.from(data), mtimeMs: Date.now() });

      return Promise.resolve(true);
    }
  ),
};

const catalogBytes = (title: string): Uint8Array =>
  Uint8Array.from(
    Buffer.from(
      JSON.stringify({
        apps: [
          {
            appId: "cool-app",
            id: "a-abcdefghijkl",
            source: { address: hex64(0xee) },
            title: "Cool App",
            version: "1.0.0",
          },
        ],
        kind: APP_CATALOG_KIND,
        title,
        version: 1,
      })
    )
  );

describe("bringing an app of the OS snapshot back", () => {
  beforeEach(() => {
    mockInstalled.clear();
    mockStores.clear();
    mockKept.length = 0;
    mockFollowed.length = 0;
    mockCalls.length = 0;
    mockFiles.clear();
    mockFolders.clear();
    mockFolders.add("/Users/Public/Videos");
    jest.clearAllMocks();
    resetAppRestore();
  });

  describe("how it stands here", () => {
    it("is missing with an address to install it from, or none; installed from the same publisher, by key or else by pack; or from another", () => {
      expect(standingOf(SAVED).kind).toBe("missing");
      expect(standingOf({ ...SAVED, address: undefined }).kind).toBe(
        "no-address"
      );
      expect(standingOf(SAVED, installedApp()).kind).toBe("same");
      expect(
        standingOf(SAVED, installedApp({ publisherKey: OTHER_KEY })).kind
      ).toBe("other");
      expect([
        standingOf({ ...SAVED, publisherKey: undefined }, installedApp()).kind,
        standingOf(
          { ...SAVED, publisherKey: undefined },
          installedApp({ packHash: hex64(1) })
        ).kind,
      ]).toStrictEqual(["same", "other"]);
    });
  });

  describe("a pack downloaded to reinstall it", () => {
    const pack = {
      manifest: MANIFEST,
      packHash: SAVED.packHash,
      publisherKey: KEY,
    };

    it("is it: the same id, the same bytes, the same key", () => {
      expect(reinstallProblem(SAVED, pack)).toBeUndefined();
    });

    it("is not, with another id, other bytes or another key", () => {
      expect([
        reinstallProblem(SAVED, {
          ...pack,
          manifest: { ...MANIFEST, id: "other-app" },
        }),
        reinstallProblem(SAVED, { ...pack, packHash: hex64(9) }),
        reinstallProblem(SAVED, { ...pack, publisherKey: OTHER_KEY }),
        reinstallProblem(
          { ...SAVED, publisherKey: undefined },
          { ...pack, publisherKey: OTHER_KEY }
        ),
      ]).toStrictEqual([
        OTHER_APP_TEXT,
        OTHER_PACK_TEXT,
        OTHER_KEY_TEXT,
        undefined,
      ]);
    });

    it("shows its switches as saved, a permission saved without one on", () => {
      expect(restoredGrants(MANIFEST, SAVED.grants)).toStrictEqual({
        downloads: false,
        "files.folder": true,
        links: true,
        storage: true,
      });
    });
  });

  describe("its settings and data put back", () => {
    it("after a reinstall: the questions, the limit, the folders in this OS, its settings store, its files; not the switches its screen accepted", async () => {
      mockInstalled.set("star-chart", installedApp());

      const text = await putBackApp(SAVED, fs);

      expect(mockCalls).toStrictEqual([
        "setAutoAccept links true",
        "setStorageLimit 20971520",
        "grantFolder /Users/Public/Videos",
        "replaceAppStorage",
      ]);
      expect(mockInstalled.get("star-chart")).toMatchObject({
        autoAccept: ["links"],
        folders: [{ at: 5, folder: "/Users/Public/Videos" }],
        grants: { downloads: true, links: true, storage: true },
        storageLimitBytes: 20 * 1024 * 1024,
      });
      expect(mockStores.get("star-chart")).toStrictEqual({ theme: "dark" });
      expect(
        mockFiles.get("/AppData/star-chart/catalogs/stars.json")?.bytes
      ).toStrictEqual(Buffer.from('{"stars":3}'));
      expect(text).toBe(
        "Its settings and data are back. A folder it was given is not in this OS: give it one again in the App Store. Too large for the snapshot, so not kept: 2 of its files."
      );
    });

    it("with its switches too, and its questions as saved, for an app installed here", async () => {
      mockInstalled.set(
        "star-chart",
        installedApp({ autoAccept: ["downloads"], grants: { storage: false } })
      );

      await putBackApp(
        { ...SAVED, folders: undefined, leftOut: undefined },
        fs,
        { grants: true }
      );

      expect(mockCalls.slice(0, 3)).toStrictEqual([
        "setGrants",
        "setAutoAccept downloads false",
        "setAutoAccept links true",
      ]);
      expect(mockInstalled.get("star-chart")).toMatchObject({
        autoAccept: ["links"],
        grants: SAVED.grants,
      });
    });

    it("puts nothing back for an app not installed here", async () => {
      await expect(putBackApp(SAVED, fs)).resolves.toBe(NOT_INSTALLED_TEXT);
      expect([mockCalls, fs.writeFile.mock.calls]).toStrictEqual([[], []]);
    });

    it("says what could not be put back", async () => {
      mockInstalled.set("star-chart", installedApp());
      fs.writeFile.mockResolvedValueOnce(false);

      await expect(
        putBackApp({ ...SAVED, folders: undefined, leftOut: undefined }, fs)
      ).resolves.toBe(
        "Its settings and data are back, but for 1 of its files, which could not be put back."
      );
    });
  });

  describe("what an app installed here has of its own", () => {
    const FILE = "/AppData/star-chart/catalogs/stars.json";

    it("is nothing to replace with no settings store and no file of the snapshot's here", async () => {
      await expect(ownDataOf(SAVED, SAVED_AT, fs)).resolves.toStrictEqual({
        newer: false,
        replaces: false,
      });
    });

    it("is nothing to replace when it is the snapshot's", async () => {
      mockStores.set("star-chart", { theme: "dark" });
      mockFiles.set(FILE, {
        bytes: Buffer.from('{"stars":3}'),
        mtimeMs: SAVED_AT + 5000,
      });

      await expect(ownDataOf(SAVED, SAVED_AT, fs)).resolves.toStrictEqual({
        newer: false,
        replaces: false,
      });
    });

    it("is to be replaced: another settings store, or a file of other bytes, newer when it changed after the snapshot was saved", async () => {
      mockStores.set("star-chart", { theme: "light" });

      await expect(ownDataOf(SAVED, SAVED_AT, fs)).resolves.toStrictEqual({
        newer: false,
        replaces: true,
      });

      mockStores.clear();
      mockFiles.set(FILE, {
        bytes: Buffer.from('{"stars":4}'),
        mtimeMs: SAVED_AT + 5000,
      });

      await expect(ownDataOf(SAVED, SAVED_AT, fs)).resolves.toStrictEqual({
        newer: true,
        replaces: true,
      });
    });
  });

  describe("the reinstalls asked for", () => {
    it("hold the app the snapshot saved for the App Store, and tell the window how each went", () => {
      const heard = jest.fn();
      const stop = subscribeAppRestore(heard);

      askReinstall(SAVED);
      noteAppRestore("star-chart", { state: "denied" });
      stop();
      noteAppRestore("star-chart", { state: "back", text: "Back." });

      expect(reinstallRequestOf("star-chart")).toBe(SAVED);
      expect(appRestoreOutcomes().get("star-chart")).toStrictEqual({
        state: "back",
        text: "Back.",
      });
      expect(heard).toHaveBeenCalledTimes(2);
    });
  });

  describe("an app catalog added back", () => {
    const io = {
      download: jest.fn((address: string) =>
        Promise.resolve(catalogBytes(`Catalog ${address.slice(-2)}`))
      ),
      readPointer: jest.fn((_address: string) =>
        Promise.resolve({ counter: "3", target: hex64(0xd1) })
      ),
    };

    beforeEach(() => {
      io.download.mockClear();
      io.readPointer.mockClear();
    });

    it("is kept by the address it was added by, read from there", async () => {
      await expect(
        addCatalogBack({ address: hex64(0xc1), title: "Tools" }, fs, io)
      ).resolves.toStrictEqual({ state: "added" });
      expect(io.readPointer).not.toHaveBeenCalled();
      expect(io.download.mock.calls[0][0]).toBe(hex64(0xc1));
      expect(
        mockKept.map(({ origin, title }) => [origin, title])
      ).toStrictEqual([[{ address: hex64(0xc1) }, "Catalog c1"]]);
    });

    it("at a lasting address, has its newest version saved in Documents/Catalogs and followed there", async () => {
      await expect(
        addCatalogBack(
          { address: hex64(0xc2), lasting: true, title: "Games" },
          fs,
          io
        )
      ).resolves.toStrictEqual({ state: "added" });
      expect(io.download.mock.calls[0][0]).toBe(hex64(0xd1));
      expect(mockSaveCopy.mock.calls[0][1]).toBe(
        "/Users/Public/Documents/Catalogs"
      );
      expect(mockFollowed).toStrictEqual([
        {
          path: "/Users/Public/Documents/Catalogs/Catalog d1.json",
          pointer: hex64(0xc2),
        },
      ]);
      expect([
        mockKept[0].origin,
        isCatalogHere({ address: hex64(0xc2), lasting: true, title: "Games" }),
      ]).toStrictEqual([
        { path: "/Users/Public/Documents/Catalogs/Catalog d1.json" },
        true,
      ]);
    });

    it("is left as it is when the App Store has it already, nothing read", async () => {
      mockKept.push({
        addedAt: 1,
        apps: [],
        key: `address:${hex64(0xc1)}`,
        origin: { address: hex64(0xc1) },
        skipped: 0,
        title: "Tools",
      });

      await expect(
        addCatalogBack({ address: hex64(0xc1), title: "Tools" }, fs, io)
      ).resolves.toStrictEqual({ state: "here" });
      expect(io.download).not.toHaveBeenCalled();
    });

    it("says why it could not be: no catalog at its lasting address, or not an app catalog", async () => {
      io.readPointer.mockRejectedValueOnce(new Error("no pointer"));
      io.download.mockResolvedValueOnce(Uint8Array.from(Buffer.from("[1]")));

      const results = [
        await addCatalogBack(
          { address: hex64(0xc3), lasting: true, title: "Gone" },
          fs,
          io
        ),
        await addCatalogBack({ address: hex64(0xc4), title: "Bad" }, fs, io),
      ];

      expect(results.map(({ state }) => state)).toStrictEqual([
        "failed",
        "failed",
      ]);
      expect(results[0]).toStrictEqual({
        state: "failed",
        text: "No catalog is at its lasting address now.",
      });
      expect(mockKept).toStrictEqual([]);
    });
  });
});
