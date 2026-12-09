/**
 * @jest-environment node
 */
import { dirname } from "path";
import InMemory from "browserfs/dist/node/backend/InMemory";
import MountableFileSystem from "browserfs/dist/node/backend/MountableFileSystem";
import OverlayFS from "browserfs/dist/node/backend/OverlayFS";
import { type BFSCallback } from "browserfs/dist/node/core/file_system";
import FS from "browserfs/dist/node/core/FS";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import {
  MAX_APP_BYTES,
  MAX_APP_FILE_BYTES,
  MAX_APPS_BYTES,
  MAX_LEFT_OUT_PATHS,
  mergeSavedApps,
  mergeSavedCatalogs,
  readSavedApp,
  readSavedApps,
  readSavedCatalogs,
  type SavedApp,
  savedAppFields,
  savedAppsHere,
  savedCatalogFields,
  savedCatalogsHere,
  savedDataBytes,
  savedText,
  withoutData,
} from "utils/apps/appSnapshot";
import type * as AppStorageModule from "utils/apps/appStorage";
import { type AppStorage } from "utils/apps/appStorage";
import type * as FileSyncModule from "utils/apps/fileSync";
import { type SyncRecord } from "utils/apps/fileSync";
import type * as FollowedModule from "utils/apps/followedCatalogs";
import type * as ImportedModule from "utils/apps/importedCatalogs";
import { type ImportedCatalog } from "utils/apps/importedCatalogs";
import { validateManifest } from "utils/apps/manifest";
import { OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import type * as PackStoreModule from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";
import { type AntFilesStorage } from "utils/apps/privateAntFiles";


const mockInstalled: InstalledApp[] = [];
const mockStores = new Map<string, AppStorage>();
const mockImported: ImportedCatalog[] = [];
const mockFollowed: { path: string; pointer: string }[] = [];
const mockRecords = new Map<string, SyncRecord>();

jest.mock<Partial<typeof PackStoreModule>>("utils/apps/packStore", () => ({
  ...jest.requireActual<typeof PackStoreModule>("utils/apps/packStore"),
  listInstalledApps: () => Promise.resolve([...mockInstalled]),
}));
jest.mock<Partial<typeof AppStorageModule>>("utils/apps/appStorage", () => ({
  ...jest.requireActual<typeof AppStorageModule>("utils/apps/appStorage"),
  getAppStorage: (identity: string) =>
    Promise.resolve({ ...mockStores.get(identity) }),
}));
jest.mock<Partial<typeof ImportedModule>>(
  "utils/apps/importedCatalogs",
  () => ({
    importedCatalogs: () => [...mockImported],
    MAX_IMPORTED_CATALOGS: 20,
  })
);
jest.mock<Partial<typeof FollowedModule>>(
  "utils/apps/followedCatalogs",
  () => ({
    followedCatalogs: () =>
      mockFollowed as unknown as ReturnType<
        typeof FollowedModule.followedCatalogs
      >,
  })
);
jest.mock<Partial<typeof FileSyncModule>>("utils/apps/fileSync", () => ({
  ...jest.requireActual<typeof FileSyncModule>("utils/apps/fileSync"),
  syncRecordOf: (path: string) => mockRecords.get(path),
}));

const [OFFICIAL_KEY] = OFFICIAL_PACK_KEYS;
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64url");
const KIB = 1024;

const hex64 = (value: number): string => value.toString(16).padStart(64, "0");

const installed = (
  identity: string,
  changes: Partial<InstalledApp> = {}
): InstalledApp => {
  const validation = validateManifest({
    entry: "index.html",
    id: identity,
    name: `App ${identity}`,
    permissions: [{ key: "storage" }, { key: "links" }, { key: "downloads" }],
    publisher: "Star Maps",
    sdk: 1,
    version: "1.2.0",
  });

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  return {
    grants: { downloads: true, links: false, storage: true },
    identity,
    installedAt: 1,
    manifest: validation.manifest,
    packHash: hex64(identity.length),
    publisherKey: OTHER_KEY,
    source: "autonomi",
    sourceRef: hex64(0xa000 + identity.length),
    updatedAt: 2,
    version: "1.2.0",
    ...changes,
  };
};

const create = <T>(make: (made: BFSCallback<T>) => void): Promise<T> =>
  new Promise((resolve, reject) => {
    make((error, made) =>
      error || !made ? reject(error ?? new Error("Not made")) : resolve(made)
    );
  });

const call = (
  run: (finished: (error?: Error | null) => void) => void
): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    run((error) => (error ? reject(error) : resolve()));
  });

let fs: FS;
let rootFs: RootFileSystem;

const exists = (path: string): Promise<boolean> =>
  new Promise((resolve) => {
    fs.exists(path, resolve);
  });

const put = async (path: string, bytes: number | string): Promise<void> => {
  const missing: string[] = [];

  for (let at = dirname(path); at !== "/"; at = dirname(at)) {
    // eslint-disable-next-line no-await-in-loop
    if (await exists(at)) break;
    missing.unshift(at);
  }
  const made = fs;

  for (const folder of missing) {
    // eslint-disable-next-line no-await-in-loop
    await call((finished) => made.mkdir(folder, finished));
  }
  await call((finished) =>
    made.writeFile(
      path,
      typeof bytes === "number" ? Buffer.alloc(bytes, 7) : Buffer.from(bytes),
      finished
    )
  );
};

const readFile = (path: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    fs.readFile(path, (error, data) =>
      error || !data ? reject(error ?? new Error(path)) : resolve(data)
    );
  });

const storage = (): AntFilesStorage => ({ readFile, rootFs });

const pathsOf = (app: SavedApp): string[] => app.files.map(({ path }) => path);

const kept = (
  origin: ImportedCatalog["origin"],
  title: string
): ImportedCatalog => ({
  addedAt: 1,
  apps: [],
  key: "address" in origin ? `address:${origin.address}` : origin.path,
  origin,
  skipped: 0,
  title,
});
const savedApp = (id: string, changes: Partial<SavedApp> = {}): SavedApp => ({
  address: hex64(10),
  autoAccept: ["downloads"],
  files: [
    {
      bytes: Uint8Array.from(Buffer.from("Orion")),
      mtimeMs: 1_700_000_000_000,
      path: "notes/orion.txt",
    },
  ],
  folders: [{ at: 3, folder: "/Users/Public/Music" }],
  grants: { downloads: true, storage: false },
  id,
  leftOut: { files: 1, paths: ["big.bin"], settings: false },
  name: `App ${id}`,
  packHash: hex64(11),
  publisher: "Star Maps",
  publisherKey: OTHER_KEY,
  source: "autonomi",
  storage: { zoom: "2" },
  storageLimitBytes: 20 * 1024 * 1024,
  version: "1.2.0",
  ...changes,
});
const throughList = (value: unknown): unknown => {
  const text = JSON.stringify(value);

  return JSON.parse(text) as unknown;
};

describe("what the OS snapshot keeps of the apps", () => {
  beforeEach(async () => {
    mockInstalled.length = 0;
    mockStores.clear();
    mockImported.length = 0;
    mockFollowed.length = 0;
    mockRecords.clear();

    const readable = await create<InMemory>((made) =>
      InMemory.Create({}, made)
    );
    const writable = await create<InMemory>((made) =>
      InMemory.Create({}, made)
    );
    const overlay = await create<OverlayFS>((made) =>
      OverlayFS.Create({ readable, writable }, made)
    );

    rootFs = (await create<MountableFileSystem>((made) =>
      MountableFileSystem.Create({ "/": overlay }, made)
    )) as unknown as RootFileSystem;
    fs = new FS();
    fs.initialize(rootFs);
  });

  describe("savedAppsHere", () => {
    it("keeps each third-party app with its settings, its address, its settings store and its data files, and none of the OS's or the official packs", async () => {
      mockInstalled.push(
        installed("star-chart", {
          autoAccept: ["links"],
          folders: [{ at: 5, folder: "/Users/Public/Videos" }],
          storageLimitBytes: 20 * 1024 * 1024,
        }),
        installed("sky-maps", { source: "file", sourceRef: "sky.zip" }),
        installed("supertux", { publisherKey: OFFICIAL_KEY }),
        installed("paint", { publisherKey: undefined })
      );
      mockStores.set("star-chart", { theme: "dark", zoom: "2" });
      await put("/AppData/star-chart/catalogs/stars.json", '{"stars":3}');
      await put("/AppData/star-chart/notes.txt", "Orion");

      const apps = await savedAppsHere(storage());

      expect(apps.map(({ id }) => id)).toStrictEqual([
        "sky-maps",
        "star-chart",
      ]);
      expect(apps[1]).toStrictEqual({
        address: hex64(0xa000 + "star-chart".length),
        autoAccept: ["links"],
        files: [
          {
            bytes: Uint8Array.from(Buffer.from('{"stars":3}')),
            mtimeMs: expect.any(Number) as number,
            path: "catalogs/stars.json",
          },
          {
            bytes: Uint8Array.from(Buffer.from("Orion")),
            mtimeMs: expect.any(Number) as number,
            path: "notes.txt",
          },
        ],
        folders: [{ at: 5, folder: "/Users/Public/Videos" }],
        grants: { downloads: true, links: false, storage: true },
        id: "star-chart",
        name: "App star-chart",
        packHash: hex64("star-chart".length),
        publisher: "Star Maps",
        publisherKey: OTHER_KEY,
        source: "autonomi",
        storage: { theme: "dark", zoom: "2" },
        storageLimitBytes: 20 * 1024 * 1024,
        version: "1.2.0",
      });
      expect(apps[0]).toMatchObject({ files: [], source: "file", storage: {} });
      expect(apps[0].address).toBeUndefined();
    });

    it("leaves out a file over 256 KB and what is past an app's 1 MB, naming them, its settings store first", async () => {
      mockInstalled.push(installed("star-chart"));
      mockStores.set("star-chart", { big: "x".repeat(100 * KIB) });
      await put("/AppData/star-chart/a.bin", MAX_APP_FILE_BYTES + 1);
      for (const name of ["b", "c", "d", "e", "f"]) {
        // eslint-disable-next-line no-await-in-loop
        await put(`/AppData/star-chart/${name}.bin`, 250 * KIB);
      }

      const [app] = await savedAppsHere(storage());

      expect(pathsOf(app)).toStrictEqual(["b.bin", "c.bin", "d.bin"]);
      expect(app.storage).toBeDefined();
      expect(app.leftOut).toStrictEqual({
        files: 3,
        paths: ["a.bin", "e.bin", "f.bin"],
        settings: false,
      });
      expect(savedDataBytes(app)).toBeLessThanOrEqual(MAX_APP_BYTES);
    });

    it("keeps no more than 4 MB of all the apps, the apps by id, and leaves a settings store that does not fit out whole", async () => {
      const ids = ["a1", "a2", "a3", "a4", "a5"];

      mockInstalled.push(...ids.map((id) => installed(id)));
      for (const id of ids) {
        for (const name of ["1", "2", "3", "4"]) {
          // eslint-disable-next-line no-await-in-loop
          await put(`/AppData/${id}/${name}.bin`, 250 * KIB);
        }
      }
      mockStores.set("a5", { big: "y".repeat(100 * KIB) });

      const apps = await savedAppsHere(storage());
      const total = apps.reduce((sum, app) => sum + savedDataBytes(app), 0);

      expect(total).toBeLessThanOrEqual(MAX_APPS_BYTES);
      expect(apps.slice(0, 4).every((app) => app.files.length === 4)).toBe(
        true
      );
      expect(apps[4]).toMatchObject({
        files: [],
        leftOut: { files: 4, settings: true },
      });
      expect(apps[4].storage).toBeUndefined();
    });

    it("names at most 50 paths of what it left out, counting them all", async () => {
      mockInstalled.push(installed("star-chart"));
      for (let index = 0; index < MAX_LEFT_OUT_PATHS + 5; index += 1) {
        // eslint-disable-next-line no-await-in-loop
        await put(
          `/AppData/star-chart/${String(index).padStart(3, "0")}.bin`,
          MAX_APP_FILE_BYTES + 1
        );
      }

      const [app] = await savedAppsHere(storage());

      expect(app.leftOut?.files).toBe(MAX_LEFT_OUT_PATHS + 5);
      expect(app.leftOut?.paths).toHaveLength(MAX_LEFT_OUT_PATHS);
    });

    it("keeps no files without the OS's file system", async () => {
      mockInstalled.push(installed("star-chart"));
      await put("/AppData/star-chart/notes.txt", "Orion");

      const [app] = await savedAppsHere(undefined);

      expect([app.files, app.leftOut]).toStrictEqual([[], undefined]);
    });
  });

  describe("savedCatalogsHere", () => {
    it("keeps each by the address it is read at: added by it, followed at it, or uploaded at it as a public file", () => {
      const followedPath = "/Users/Public/Documents/Catalogs/Games.json";
      const uploadedPath = "/Users/Public/Documents/apps.json";

      mockImported.push(
        kept({ address: hex64(1) }, "Tools"),
        kept({ path: followedPath }, "Games"),
        kept({ path: uploadedPath }, "Mine"),
        kept({ path: "/Users/Public/Desktop/local.json" }, "Local"),
        kept({ path: "/Users/Public/Desktop/secret.json" }, "Secret"),
        kept({ address: hex64(1) }, "Tools again")
      );
      mockFollowed.push({ path: followedPath, pointer: hex64(2) });
      mockRecords.set(uploadedPath, {
        address: hex64(3),
        blake3: hex64(4),
        contentType: "application/json",
        mtimeMs: 1,
        name: "apps.json",
        path: uploadedPath,
        size: 10,
        uploadedAt: 1,
      });
      mockRecords.set("/Users/Public/Desktop/secret.json", {
        blake3: hex64(5),
        contentType: "application/json",
        dataMap: Buffer.from("map").toString("base64"),
        mtimeMs: 1,
        name: "secret.json",
        path: "/Users/Public/Desktop/secret.json",
        size: 10,
        uploadedAt: 1,
      });

      expect(savedCatalogsHere()).toStrictEqual([
        { address: hex64(1), title: "Tools" },
        { address: hex64(2), lasting: true, title: "Games" },
        { address: hex64(3), title: "Mine" },
      ]);
    });
  });

  describe("in the list", () => {
    it("reads back as written, an app's every field and a catalog's", () => {
      const apps = [
        savedApp("star-chart"),
        savedApp("sky-maps", { address: undefined, source: "file" }),
      ];
      const catalogs = [
        { address: hex64(1), title: "Tools" },
        { address: hex64(2), lasting: true, title: "Games" },
      ];

      expect(
        readSavedApps(throughList(apps.map(savedAppFields)))
      ).toStrictEqual(
        apps.map((each) =>
          each.address ? each : (({ address: _none, ...rest }) => rest)(each)
        )
      );
      expect(
        readSavedCatalogs(throughList(catalogs.map(savedCatalogFields)))
      ).toStrictEqual(catalogs);
    });

    it("passes by what it does not read as it writes, keeping the rest: the list's files come back all the same", () => {
      const good = savedAppFields(savedApp("star-chart"));

      expect(
        readSavedApps([
          good,
          { ...good, id: "x", packHash: "not a hash" },
          {
            ...good,
            files: [{ data: "AA==", mtimeMs: 1, path: "../up.txt" }],
            id: "y",
          },
          { ...good, id: "z", source: "elsewhere" },
          "an app",
        ]).map(({ id }) => id)
      ).toStrictEqual(["star-chart"]);
      expect(readSavedApps({ apps: "none" })).toStrictEqual([]);
      expect(
        readSavedCatalogs([
          { address: "short", title: "Bad" },
          { title: "None" },
        ])
      ).toStrictEqual([]);
    });

    it("passes by a switch this OS does not know, as a later OS may write one", () => {
      const read = readSavedApp({
        ...savedAppFields(savedApp("star-chart")),
        grants: { downloads: true, "time.travel": true },
      });

      expect(read?.grants).toStrictEqual({ downloads: true });
    });

    it("merges this browser's apps first, then the list's others, their data dropped and named once it no longer fits", () => {
      const here = [savedApp("b", { version: "2.0.0" })];
      const big = savedApp("c", {
        files: Array.from({ length: 16 }, (_, index) => ({
          bytes: new Uint8Array(250 * KIB),
          mtimeMs: 1,
          path: `${index}.bin`,
        })),
        leftOut: undefined,
      });
      const fuller = savedApp("d", {
        files: [{ bytes: new Uint8Array(250 * KIB), mtimeMs: 1, path: "x" }],
        leftOut: undefined,
      });
      const merged = mergeSavedApps(here, [
        savedApp("b", { version: "1.0.0" }),
        big,
        fuller,
        savedApp("a"),
      ]);

      expect(merged.map(({ id, version }) => `${id} ${version}`)).toStrictEqual(
        ["a 1.2.0", "b 2.0.0", "c 1.2.0", "d 1.2.0"]
      );
      expect(merged[2].files).toHaveLength(16);
      expect(merged[3]).toMatchObject({
        files: [],
        leftOut: { files: 1, paths: ["x"], settings: true },
      });
      expect(
        mergeSavedCatalogs(
          [{ address: hex64(1), title: "Here" }],
          [
            { address: hex64(1), title: "There" },
            { address: hex64(2), title: "Other" },
          ]
        )
      ).toStrictEqual([
        { address: hex64(1), title: "Here" },
        { address: hex64(2), title: "Other" },
      ]);
    });

    it("is the same text for the same apps and catalogs, whatever their order, and none for none", () => {
      const one = savedApp("a");
      const two = savedApp("b", {
        storage: Object.fromEntries([
          ["b", "2"],
          ["a", "1"],
        ]),
      });

      expect(savedText([one, two], [])).toBe(
        savedText(
          [
            two,
            {
              ...one,
              grants: Object.fromEntries([
                ["storage", false],
                ["downloads", true],
              ]),
            },
          ],
          []
        )
      );
      expect(savedText([one], [])).not.toBe(
        savedText([{ ...one, storage: { zoom: "3" } }], [])
      );
      expect(savedText([], [])).toBe("");
      expect(withoutData(one)).toMatchObject({
        files: [],
        leftOut: {
          files: 2,
          paths: ["big.bin", "notes/orion.txt"],
          settings: true,
        },
      });
    });
  });
});
