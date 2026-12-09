import type * as Idb from "idb";
import {
  appDataOwner,
  copyFileOrigins,
  getFileOrigin,
  holdsInternet,
  isAppDataPath,
  moveFileOrigins,
  onlineImagesBlockFor,
  onlineImagesNotice,
  originPath,
  readSourceOf,
  recordAppWrite,
  recordFileOrigin,
  recordsWrite,
  rememberReadSource,
  removeFileOrigins,
  type WritingApp,
} from "utils/apps/fileOrigins";
import {
  type AppManifest,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import type * as PackStore from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";
import { type BuiltInApp, setBuiltInApps } from "utils/apps/registryState";


const mockEntries = new Map<string, unknown>();
const mockFailures = { reads: 0 };
const mockGetInstalledApp = jest.fn<
  Promise<InstalledApp | undefined>,
  [string]
>();

class FakeKeyRange {
  public lower: string;

  public lowerOpen: boolean;

  public upper: string | undefined;

  public upperOpen: boolean;

  public constructor(
    lower: string,
    upper: string | undefined,
    lowerOpen: boolean,
    upperOpen: boolean
  ) {
    this.lower = lower;
    this.upper = upper;
    this.lowerOpen = lowerOpen;
    this.upperOpen = upperOpen;
  }

  public static bound(
    lower: string,
    upper: string,
    lowerOpen = false,
    upperOpen = false
  ): FakeKeyRange {
    return new FakeKeyRange(lower, upper, lowerOpen, upperOpen);
  }

  public static lowerBound(lower: string, open = false): FakeKeyRange {
    return new FakeKeyRange(lower, undefined, open, false);
  }

  public includes(key: string): boolean {
    const above = this.lowerOpen ? key > this.lower : key >= this.lower;
    const below =
      this.upper === undefined ||
      (this.upperOpen ? key < this.upper : key <= this.upper);

    return above && below;
  }
}

const mockKeysIn = (range?: FakeKeyRange): string[] =>
  [...mockEntries.keys()].filter((key) => !range || range.includes(key)).sort();

jest.mock<Partial<typeof Idb>>("idb", () => {
  const store = {
    delete: (query: FakeKeyRange | string): Promise<void> => {
      (typeof query === "string" ? [query] : mockKeysIn(query)).forEach((key) =>
        mockEntries.delete(key)
      );

      return Promise.resolve();
    },
    get: (key: string): Promise<unknown> => {
      if (mockFailures.reads > 0) {
        mockFailures.reads -= 1;

        return Promise.reject(new Error("the map could not be read"));
      }

      return Promise.resolve(mockEntries.get(key));
    },
    getAll: (range: FakeKeyRange): Promise<unknown[]> =>
      Promise.resolve(mockKeysIn(range).map((key) => mockEntries.get(key))),
    getAllKeys: (range: FakeKeyRange): Promise<string[]> =>
      Promise.resolve(mockKeysIn(range)),
    put: (value: unknown, key: string): Promise<void> => {
      mockEntries.set(key, value);

      return Promise.resolve();
    },
  };

  const openDB = (
    _name: string,
    _version: number,
    { upgrade }: { upgrade: (db: unknown) => void }
  ): Promise<unknown> => {
    upgrade({ createObjectStore: jest.fn() });

    return Promise.resolve({
      close: jest.fn(),
      put: (_store: string, value: unknown, key: string) =>
        store.put(value, key),
      transaction: () => ({ done: Promise.resolve(), store }),
    });
  };

  return { openDB: openDB as unknown as typeof Idb.openDB };
});

jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  getInstalledApp: (identity: string) => mockGetInstalledApp(identity),
}));

const manifestOf = (permissions: unknown[], id = "notes"): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id,
    name: id === "notes" ? "Notes Pro" : "Web Reader",
    permissions,
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const OFFLINE = manifestOf([{ key: "files" }, { key: "storage" }]);
const ASKS_HOSTS = manifestOf([
  { key: "files" },
  { hosts: ["example.com"], key: "internet.hosts" },
]);
const ASKS_ANY = manifestOf([{ key: "files" }, { key: "internet.any" }]);

const appOf = (manifest: AppManifest, grants: Grants): WritingApp => ({
  grants,
  identity: manifest.id,
  manifest,
});

const installed = (manifest: AppManifest, grants: Grants): InstalledApp =>
  ({
    ...appOf(manifest, grants),
    installedAt: 1,
    packHash: "a".repeat(64),
    source: "file",
    updatedAt: 1,
  }) as unknown as InstalledApp;

const DOC = "/Users/Public/Documents/notes.md";

describe("which app made a file", () => {
  beforeAll(() => {
    Object.assign(globalThis, { IDBKeyRange: FakeKeyRange, indexedDB: {} });
  });

  beforeEach(() => {
    mockEntries.clear();
    mockFailures.reads = 0;
    mockGetInstalledApp.mockReset();
    mockGetInstalledApp.mockResolvedValue(undefined);
    setBuiltInApps([]);
  });

  afterAll(() => {
    const scope = globalThis as unknown as Record<string, unknown>;

    delete scope.IDBKeyRange;
    delete scope.indexedDB;
  });

  describe("paths and who is recorded", () => {
    it.each([
      [
        "/Users/Public/Documents/../Desktop/a.md/",
        "/Users/Public/Desktop/a.md",
      ],
      ["//a//b", "/a/b"],
      ["/", "/"],
      ["relative/a.md", undefined],
      ["", undefined],
      [42, undefined],
      ["/a\0b", undefined],
      [`/${"a".repeat(5000)}`, undefined],
    ])("normalises %p to %p", (path, expected) => {
      expect(originPath(path)).toBe(expected);
    });

    it.each([
      ["/AppData", true, undefined],
      ["/AppData/notes/x.md", true, "notes"],
      ["/AppData/space-cadet/scores/top.txt", true, "space-cadet"],
      ["/AppDataX/notes", false, undefined],
      ["/AppData/Not An Id/x", true, undefined],
      ["/Users/AppData/notes/x", false, undefined],
    ])(
      "knows whether %s is in an app's own folder (%p) and whose (%p)",
      (path, inAppData, owner) => {
        expect(isAppDataPath(path)).toBe(inAppData);
        expect(appDataOwner(path)).toBe(owner);
      }
    );

    it.each([
      ["no internet permission", OFFLINE, { files: true }, false],
      [
        "hosts asked, switched off",
        ASKS_HOSTS,
        { "internet.hosts": false },
        false,
      ],
      ["hosts granted", ASKS_HOSTS, { "internet.hosts": true }, true],
      ["any host granted", ASKS_ANY, { "internet.any": true }, true],
      ["a grant it never asked for", OFFLINE, { "internet.any": true }, false],
    ])(
      "counts only a granted internet permission: %s",
      (_label, manifest, grants: Grants, expected) => {
        expect(holdsInternet(manifest, grants)).toBe(expected);
      }
    );

    it.each([
      [
        "an app without internet permission, a user path",
        OFFLINE,
        {},
        DOC,
        true,
      ],
      [
        "an app whose internet permission is switched off",
        ASKS_HOSTS,
        { "internet.hosts": false },
        DOC,
        true,
      ],
      [
        "an app with some hosts",
        ASKS_HOSTS,
        { "internet.hosts": true },
        DOC,
        false,
      ],
      ["an app with any host", ASKS_ANY, { "internet.any": true }, DOC, false],
      ["its own data folder", OFFLINE, {}, "/AppData/notes/draft.md", false],
      ["no usable path", OFFLINE, {}, "notes.md", false],
    ])(
      "records a write by %s: %s",
      (_label, manifest, grants: Grants, path, expected) => {
        expect(recordsWrite({ grants, manifest }, path)).toBe(expected);
      }
    );

    it("says who made the file and what is blocked", () => {
      expect(onlineImagesNotice("Notes Pro")).toBe(
        "This file was made by Notes Pro, which has no internet access. Online images are blocked."
      );
      expect(onlineImagesNotice("")).toBe(
        "This file was made by an app, which has no internet access. Online images are blocked."
      );
    });
  });

  describe("the map", () => {
    it("records a bridge write from an app without internet access, and only then", async () => {
      await recordAppWrite(appOf(OFFLINE, { files: true }), DOC);
      await recordAppWrite(
        appOf(ASKS_ANY, { "internet.any": true }),
        "/Users/Public/Documents/web.md"
      );
      await recordAppWrite(appOf(OFFLINE, {}), "/AppData/notes/cache.md");

      expect([...mockEntries.keys()]).toStrictEqual([DOC]);
      await expect(getFileOrigin(DOC)).resolves.toMatchObject({
        appId: "notes",
      });
    });

    it("refuses an entry without a file path or an app id", async () => {
      await expect(recordFileOrigin("/", "notes")).rejects.toThrow(TypeError);
      await expect(recordFileOrigin("x.md", "notes")).rejects.toThrow(
        TypeError
      );
      await expect(recordFileOrigin(DOC, "Not An Id")).rejects.toThrow(
        TypeError
      );
      expect(mockEntries.size).toBe(0);
    });

    it("lets a bridge write fail when the map cannot be written", async () => {
      mockEntries.set = () => {
        throw new Error("quota");
      };

      try {
        await expect(recordAppWrite(appOf(OFFLINE, {}), DOC)).rejects.toThrow(
          "quota"
        );
      } finally {
        mockEntries.set = Map.prototype.set;
      }
    });

    it("finds a file's own entry, else the nearest folder above it with one", async () => {
      await recordFileOrigin("/Users/Public/Notes", "notes", 5);
      await recordFileOrigin("/Users/Public/Notes/a/b.md", "reader", 9);

      await expect(
        getFileOrigin("/Users/Public/Notes/a/b.md")
      ).resolves.toStrictEqual({
        appId: "reader",
        at: 9,
      });
      await expect(
        getFileOrigin("/Users/Public/Notes/a/c.md")
      ).resolves.toStrictEqual({
        appId: "notes",
        at: 5,
      });
      await expect(
        getFileOrigin("/Users/Public/NotesX/c.md")
      ).resolves.toBeUndefined();
      await expect(
        getFileOrigin("/Users/Public/x.md")
      ).resolves.toBeUndefined();
    });

    it("moves a file's entry with it", async () => {
      await recordFileOrigin(DOC, "notes", 7);
      await moveFileOrigins(DOC, "/Users/Public/Desktop/renamed.md");

      expect([...mockEntries.entries()]).toStrictEqual([
        ["/Users/Public/Desktop/renamed.md", { appId: "notes", at: 7 }],
      ]);
    });

    it("moves a folder's entries, rebased, and nothing that only shares its name's start", async () => {
      await recordFileOrigin("/Users/Public/Docs/a.md", "notes", 1);
      await recordFileOrigin("/Users/Public/Docs/deep/b.html", "notes", 2);
      await recordFileOrigin("/Users/Public/DocsOld/c.md", "notes", 3);
      await moveFileOrigins("/Users/Public/Docs", "/Users/Public/Desktop/Docs");

      expect([...mockEntries.keys()].sort()).toStrictEqual([
        "/Users/Public/Desktop/Docs/a.md",
        "/Users/Public/Desktop/Docs/deep/b.html",
        "/Users/Public/DocsOld/c.md",
      ]);
    });

    it("gives a file moved out of a recorded folder that folder's origin", async () => {
      await recordFileOrigin("/Users/Public/Notes", "notes", 4);
      await moveFileOrigins("/Users/Public/Notes/a.md", "/Users/Public/a.md");

      await expect(getFileOrigin("/Users/Public/a.md")).resolves.toStrictEqual({
        appId: "notes",
        at: 4,
      });
    });

    it("copies entries and keeps the original's", async () => {
      await recordFileOrigin(DOC, "notes", 7);
      await copyFileOrigins(DOC, "/Users/Public/Desktop/copy.md");

      await expect(getFileOrigin(DOC)).resolves.toStrictEqual({
        appId: "notes",
        at: 7,
      });
      await expect(
        getFileOrigin("/Users/Public/Desktop/copy.md")
      ).resolves.toStrictEqual({
        appId: "notes",
        at: 7,
      });
    });

    it("does nothing for a file no app wrote", async () => {
      await copyFileOrigins("/Users/Public/mine.md", "/Users/Public/copy.md");
      await moveFileOrigins("/Users/Public/mine.md", "/Users/Public/moved.md");

      expect(mockEntries.size).toBe(0);
    });

    it("drops the entries of what is deleted, and only those", async () => {
      await recordFileOrigin("/Users/Public/Docs/a.md", "notes", 1);
      await recordFileOrigin("/Users/Public/Docs", "notes", 1);
      await recordFileOrigin("/Users/Public/DocsOld/c.md", "notes", 3);
      await removeFileOrigins("/Users/Public/Docs");

      expect([...mockEntries.keys()]).toStrictEqual([
        "/Users/Public/DocsOld/c.md",
      ]);
    });

    it("copies a file out of an app's data folder as made by that app", async () => {
      mockGetInstalledApp.mockResolvedValue(
        installed(OFFLINE, { files: true })
      );
      await copyFileOrigins(
        "/AppData/notes/export.md",
        "/Users/Public/export.md"
      );

      await expect(
        getFileOrigin("/Users/Public/export.md")
      ).resolves.toMatchObject({
        appId: "notes",
      });
    });

    it("remembers which file a buffer the OS read came from", () => {
      const read = new Uint8Array([1]);

      rememberReadSource(read, DOC);

      expect(readSourceOf(read)).toBe(DOC);
      expect(readSourceOf(new Uint8Array([1]))).toBeUndefined();
    });
  });

  describe("what a viewer is told", () => {
    it("shows a file no app wrote as always", async () => {
      await expect(onlineImagesBlockFor(DOC)).resolves.toBeUndefined();
    });

    it("blocks a recorded file and names the installed app", async () => {
      mockGetInstalledApp.mockResolvedValue(installed(OFFLINE, {}));
      await recordFileOrigin(DOC, "notes");

      await expect(onlineImagesBlockFor(DOC)).resolves.toStrictEqual({
        appName: "Notes Pro",
      });
      expect(mockGetInstalledApp).toHaveBeenCalledWith("notes");
    });

    it("blocks a recorded file even after its app got internet access", async () => {
      mockGetInstalledApp.mockResolvedValue(
        installed(ASKS_ANY, { "internet.any": true })
      );
      await recordFileOrigin(DOC, "notes");

      await expect(onlineImagesBlockFor(DOC)).resolves.toStrictEqual({
        appName: "Notes Pro",
      });
    });

    it("names an app that is not installed by its catalog name, else by its id", async () => {
      setBuiltInApps([
        {
          entry: { id: "notes", name: "Notes (catalog)" },
        } as unknown as BuiltInApp,
      ]);
      await recordFileOrigin(DOC, "notes");
      await recordFileOrigin("/Users/Public/b.md", "gone-app");

      await expect(onlineImagesBlockFor(DOC)).resolves.toStrictEqual({
        appName: "Notes (catalog)",
      });
      await expect(
        onlineImagesBlockFor("/Users/Public/b.md")
      ).resolves.toStrictEqual({
        appName: "gone-app",
      });
    });

    it("blocks a file in an app's own folder unless that app has internet access", async () => {
      mockGetInstalledApp.mockResolvedValue(
        installed(OFFLINE, { files: true })
      );

      await expect(
        onlineImagesBlockFor("/AppData/notes/readme.md")
      ).resolves.toStrictEqual({ appName: "Notes Pro" });

      mockGetInstalledApp.mockResolvedValue(
        installed(ASKS_HOSTS, { "internet.hosts": true })
      );

      await expect(
        onlineImagesBlockFor("/AppData/notes/readme.md")
      ).resolves.toBeUndefined();

      mockGetInstalledApp.mockResolvedValue(undefined);

      await expect(
        onlineImagesBlockFor("/AppData/notes/readme.md")
      ).resolves.toStrictEqual({ appName: "notes" });
    });

    it("blocks when an entry cannot be read as one", async () => {
      mockEntries.set(DOC, { appId: 42, at: "soon" });

      await expect(onlineImagesBlockFor(DOC)).resolves.toStrictEqual({
        appName: "an app",
      });
    });

    it("fails closed: a map that cannot be read blocks", async () => {
      const logged = jest.spyOn(console, "error").mockImplementation(() => {
        // empty
      });

      mockFailures.reads = 1;

      try {
        await expect(onlineImagesBlockFor(DOC)).resolves.toStrictEqual({
          appName: "an app",
        });
        expect(logged).toHaveBeenCalledTimes(1);
      } finally {
        logged.mockRestore();
      }
    });

    it("never blocks without IndexedDB, where no app can be installed", async () => {
      const scope = globalThis as unknown as Record<string, unknown>;
      const saved = scope.indexedDB;

      await recordFileOrigin(DOC, "notes");
      delete scope.indexedDB;

      try {
        await expect(onlineImagesBlockFor(DOC)).resolves.toBeUndefined();
        await expect(removeFileOrigins(DOC)).resolves.toBeUndefined();
        await expect(
          moveFileOrigins(DOC, "/Users/Public/x.md")
        ).resolves.toBeUndefined();
        expect([...mockEntries.keys()]).toStrictEqual([DOC]);
      } finally {
        scope.indexedDB = saved;
      }
    });
  });
});
