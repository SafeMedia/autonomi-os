import { folderChoiceOf } from "apps/autotube/folder";
import {
  loadSettings as loadPackSettings,
  getSettings as packSettings,
  SETTINGS_KEY,
} from "apps/autotube/settings";
import { FOLDER_CATALOG_KEY, LAST_CATALOG_KEY } from "apps/autotube/useCatalog";
import { loadWatchState, WATCH_STATE_KEY } from "apps/autotube/watchState";
import type * as AppStorageModule from "utils/apps/appStorage";
import {
  AUTOTUBE_MIGRATED_KEY,
  carryOverAutoTube,
  type LaunchFileSystem,
  migrateAutoTubeData,
  type MigrationReport,
  type MigrationServices,
  OLD_SETTING_KEYS,
  OLD_STATE_PATH,
  osMigrationServices,
  PACK_KEYS,
  parseOldWatchState,
  readOldSettings,
  sessionSettingsRead,
} from "utils/apps/autoTubeMigration";
import { AUTOTUBE_DATA_FOLDER } from "utils/constants";
import { loadSettings, resetSettings, storedSettings } from "utils/settings";


const mockSetAppStorageItem = jest.fn<
  Promise<number>,
  [string, string, string, number, AppStorageModule.AppStorageCondition?]
>(() => Promise.resolve(0));

jest.mock<Partial<typeof AppStorageModule>>("utils/apps/appStorage", () => ({
  getAppStorage: () => Promise.resolve({}),
  setAppStorageItem: (
    identity: string,
    key: string,
    value: string,
    otherBytes: number,
    condition?: AppStorageModule.AppStorageCondition
  ) => mockSetAppStorageItem(identity, key, value, otherBytes, condition),
}));

const KEY = "address:aa";
const OS_APP_STATE =
  '{\n  "version": 1,\n  "positions": {\n    "address:aa": {\n      "at": 7,\n      "duration": 100,\n      "position": 42\n    }\n  },\n  "watched": [\n    {\n      "at": 8,\n      "key": "address:aa"\n    }\n  ]\n}\n';
const STATE = {
  positions: { [KEY]: { at: 7, duration: 100, position: 42 } },
  watched: [{ at: 8, key: KEY }],
};

describe("the OS app's state file", () => {
  it("is read where the OS app kept it, as it wrote it", () => {
    expect(OLD_STATE_PATH).toBe("/Users/Public/Videos/.autotube/state.json");
    expect(parseOldWatchState(OS_APP_STATE)).toStrictEqual(STATE);
  });

  it("is read leniently, as the OS app read it: entries that are not what they should be are left out", () => {
    const text = JSON.stringify({
      positions: {
        bad: { at: "x", position: 1 },
        [KEY]: { at: 7, duration: 100, position: 42 },
      },
      version: 1,
      watched: [{ at: 8, key: KEY }, { key: 3 }],
    });

    expect(parseOldWatchState(text)).toStrictEqual(STATE);
  });

  it("gives the 50 videos watched last, as the OS app kept them", () => {
    const watched = Array.from({ length: 60 }, (_, at) => ({
      at,
      key: `k${at}`,
    }));

    expect(
      parseOldWatchState(JSON.stringify({ version: 1, watched }))
    ).toStrictEqual({ positions: {}, watched: watched.slice(0, 50) });
  });

  it.each(["{", "[]", "null", "1", '"state"'])(
    "cannot be read from %p, as the OS app could not (it started afresh)",
    (text) => {
      expect(parseOldWatchState(text)).toBeUndefined();
    }
  );
});

describe("the OS app's settings in the session", () => {
  it("are the seven the OS had for it", () => {
    expect([...OLD_SETTING_KEYS].sort()).toStrictEqual([
      "autoTubeAutoplay",
      "autoTubeCatalogue",
      "autoTubeHistory",
      "autoTubeSort",
      "autoTubeTheme",
      "autoTubeThumbnailsFromPlayback",
      "autoTubeVolume",
    ]);
  });

  it("are read each with the value the session holds, nothing else of the session", () => {
    expect(
      readOldSettings({
        askToUploadAsked: true,
        autoTubeAutoplay: false,
        autoTubeCatalogue: "/Users/Public/Documents/talks.json",
        autoTubeHistory: false,
        autoTubeSort: "shortest",
        autoTubeTheme: "dark",
        autoTubeThumbnailsFromPlayback: false,
        autoTubeVolume: 40,
      })
    ).toStrictEqual({
      autoTubeAutoplay: false,
      autoTubeCatalogue: "/Users/Public/Documents/talks.json",
      autoTubeHistory: false,
      autoTubeSort: "shortest",
      autoTubeTheme: "dark",
      autoTubeThumbnailsFromPlayback: false,
      autoTubeVolume: 40,
    });
  });

  it("leave out a value the OS did not take (it gave the setting its default)", () => {
    expect([
      readOldSettings({
        autoTubeSort: "random",
        autoTubeTheme: "purple",
        autoTubeVolume: 150,
      }),
      readOldSettings({ autoTubeVolume: 40.5 }),
      readOldSettings({ autoTubeVolume: -1 }),
      readOldSettings({ autoTubeVolume: 101 }),
      readOldSettings({ autoTubeAutoplay: "yes", autoTubeCatalogue: 3 }),
    ]).toStrictEqual([{}, {}, {}, {}, {}]);
  });

  it("take a volume from 0 to 100", () => {
    expect(
      [0, 100].map((volume) => readOldSettings({ autoTubeVolume: volume }))
    ).toStrictEqual([{ autoTubeVolume: 0 }, { autoTubeVolume: 100 }]);
  });
});

const SESSION = {
  askToUploadAsked: true,
  autoTubeAutoplay: false,
  autoTubeCatalogue: "/Users/Public/Videos/Trips/Lisbon.json",
  autoTubeHistory: true,
  autoTubeSort: "shortest",
  autoTubeTheme: "dark",
  autoTubeThumbnailsFromPlayback: false,
  autoTubeVolume: 40,
  backUpListAfterUpload: false,
};
const PACK_SETTINGS =
  '{"autoTubeAutoplay":false,"autoTubeHistory":true,"autoTubeSort":"shortest","autoTubeTheme":"dark","autoTubeThumbnailsFromPlayback":false,"autoTubeVolume":40}';
const LISBON_IN_VIDEOS = JSON.stringify({
  folder: "/Users/Public/Videos",
  path: "Trips/Lisbon.json",
});
const THUMBNAIL = `${AUTOTUBE_DATA_FOLDER}/thumbnails/${"ab".repeat(32)}`;
const OLD_KEYS = [...OLD_SETTING_KEYS];

type World = {
  done: boolean;
  files: Map<string, string>;
  logs: string[];
  refused: Set<string>;
  session?: Record<string, unknown>;
  storage: Record<string, string>;
  unreadable: Set<string>;
};

const world = (session?: Record<string, unknown>): World => ({
  done: false,
  files: new Map([
    [OLD_STATE_PATH, OS_APP_STATE],
    [THUMBNAIL, "picture"],
  ]),
  logs: [],
  refused: new Set(),
  session: session ?? { ...SESSION },
  storage: {},
  unreadable: new Set(),
});

const isUnder = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

type FakeServices = MigrationServices & {
  keep: jest.Mock<Promise<unknown>, [string, string, string?]>;
  storage: jest.Mock<Promise<Record<string, string>>, []>;
};

const servicesOf = (given: World): FakeServices => {
  const at = given;

  return {
    files: {
      deletePath: (path) => {
        const gone = [...at.files.keys()].filter((file) => isUnder(file, path));

        gone.forEach((file) => at.files.delete(file));

        return Promise.resolve(gone.length > 0);
      },
      exists: (path) =>
        Promise.resolve(
          !at.unreadable.has(path) &&
            [...at.files.keys()].some((file) => isUnder(file, path))
        ),
      readdir: (path) => {
        const names = [
          ...new Set(
            [...at.files.keys()]
              .filter((file) => file.startsWith(`${path}/`))
              .map((file) => file.slice(path.length + 1).split("/")[0])
          ),
        ];

        return names.length > 0
          ? Promise.resolve(names)
          : Promise.reject(new Error(`ENOENT: ${path}`));
      },
      readFile: (path) =>
        Promise.resolve(
          Buffer.from(at.unreadable.has(path) ? "" : (at.files.get(path) ?? ""))
        ),
      stat: (path) => {
        const text = at.unreadable.has(path) ? undefined : at.files.get(path);

        return Promise.resolve({
          size: text === undefined ? -1 : Buffer.byteLength(text),
        });
      },
      updateFolder: () => Promise.resolve(),
    },
    forgetSettings: (keys) => {
      keys.forEach((key) => {
        if (at.session) delete at.session[key];
      });
    },
    isDone: () => at.done,
    keep: jest.fn((key: string, value: string, held?: string) => {
      if (at.refused.has(key)) {
        return Promise.reject(new Error("the app's storage quota is full"));
      }

      const now = Object.hasOwn(at.storage, key) ? at.storage[key] : undefined;

      if (now !== value && now !== held) {
        return Promise.reject(new Error(`"${key}" changed meanwhile`));
      }

      at.storage[key] = value;

      return Promise.resolve(0);
    }),
    log: (message) => at.logs.push(message),
    markDone: () => {
      at.done = true;
    },
    sessionSettings: () =>
      Promise.resolve(at.session ? { ...at.session } : undefined),
    storage: jest.fn(() => Promise.resolve({ ...at.storage })),
  };
};

const oldFiles = (at: World): string[] =>
  [...at.files.keys()].filter((path) => isUnder(path, AUTOTUBE_DATA_FOLDER));

const oldSessionKeys = (at: World): string[] =>
  OLD_KEYS.filter((key) => at.session && Object.hasOwn(at.session, key));

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("carrying the OS app's data into its pack", () => {
  it("puts its watch history and settings under the pack's keys, in the pack's shapes, then removes its own", async () => {
    const at = world();
    const report = await migrateAutoTubeData(servicesOf(at));

    expect(report).toStrictEqual<MigrationReport>({
      done: true,
      folderRemoved: true,
      forgotten: OLD_KEYS,
      left: [],
      written: ["settings", "lastCatalogue", "folderCatalogue", "watchState"],
    });
    expect(at.storage).toStrictEqual({
      folderCatalogue: LISBON_IN_VIDEOS,
      lastCatalogue: "Lisbon.json",
      settings: PACK_SETTINGS,
      watchState: OS_APP_STATE,
    });
    expect([oldFiles(at), oldSessionKeys(at)]).toStrictEqual([[], []]);
    expect(at.session).toStrictEqual({
      askToUploadAsked: true,
      backUpListAfterUpload: false,
    });
  });

  it("writes what the pack reads back, by the pack's own modules", async () => {
    const at = world();

    await migrateAutoTubeData(servicesOf(at));
    localStorage.setItem(SETTINGS_KEY, at.storage.settings);
    localStorage.setItem(WATCH_STATE_KEY, at.storage.watchState);
    loadPackSettings();

    expect(PACK_KEYS).toStrictEqual({
      folderCatalog: FOLDER_CATALOG_KEY,
      lastCatalog: LAST_CATALOG_KEY,
      settings: SETTINGS_KEY,
      watchState: WATCH_STATE_KEY,
    });
    expect(packSettings()).toStrictEqual({
      autoTubeAutoplay: false,
      autoTubeCardFrames: false,
      autoTubeHistory: true,
      autoTubeSort: "shortest",
      autoTubeTheme: "dark",
      autoTubeThumbnailsFromPlayback: false,
      autoTubeVolume: 40,
    });
    expect(loadWatchState()).toStrictEqual(STATE);
    expect(folderChoiceOf(at.storage.folderCatalogue)).toStrictEqual({
      folder: "/Users/Public/Videos",
      path: "Trips/Lisbon.json",
    });

    localStorage.clear();
  });

  it("adds to the pack's own settings what they lack, none of its own changed, and leaves what is not the pack's shape where it was", async () => {
    const at = world();

    at.storage = { settings: '{"autoTubeTheme":"light"}', watchState: "own" };

    const report = await migrateAutoTubeData(servicesOf(at));

    expect(report).toMatchObject({
      done: true,
      folderRemoved: false,
      forgotten: OLD_KEYS,
      left: ["watchState"],
      written: ["settings", "lastCatalogue", "folderCatalogue"],
    });
    expect(JSON.parse(at.storage.settings)).toStrictEqual({
      ...(JSON.parse(PACK_SETTINGS) as object),
      autoTubeTheme: "light",
    });
    expect(at.storage.watchState).toBe("own");
    expect(oldFiles(at)).toStrictEqual([OLD_STATE_PATH, THUMBNAIL]);
    expect(at.logs).toHaveLength(2);
  });

  it("adds to the pack's own watch state the places it lacks and the videos watched, the latest time of the two, none of its own changed", async () => {
    const at = world();
    const own = {
      positions: {
        "address:bb": { at: 3, position: 30 },
        [KEY]: { at: 9, position: 12 },
      },
      watched: [{ at: 5, key: "address:bb" }],
    };

    at.storage = {
      watchState: JSON.stringify({ version: 1, ...own }),
    };
    at.files.set(
      OLD_STATE_PATH,
      JSON.stringify({
        positions: {
          "address:cc": { at: 6, position: 50 },
          [KEY]: { at: 7, duration: 100, position: 42 },
        },
        version: 1,
        watched: [
          { at: 8, key: KEY },
          { at: 4, key: "address:bb" },
        ],
      })
    );

    await migrateAutoTubeData(servicesOf(at));

    expect(parseOldWatchState(at.storage.watchState)).toStrictEqual({
      positions: {
        ...own.positions,
        "address:cc": { at: 6, position: 50 },
      },
      watched: [
        { at: 8, key: KEY },
        { at: 5, key: "address:bb" },
      ],
    });
    expect(oldFiles(at)).toStrictEqual([]);
  });

  it("writes nothing over what another tab kept meanwhile, and merges again at the next launch", async () => {
    const at = world();
    const services = servicesOf(at);
    const read = services.storage.getMockImplementation();

    services.storage.mockImplementationOnce(async () => {
      const seen = await (read as () => Promise<Record<string, string>>)();

      at.storage.settings = '{"autoTubeVolume":10}';

      return seen;
    });

    const first = await migrateAutoTubeData(services);
    const kept = at.storage.settings;
    const second = await migrateAutoTubeData(servicesOf(at));

    expect(first?.done).toBe(false);
    expect(kept).toBe('{"autoTubeVolume":10}');
    expect(second?.done).toBe(true);
    expect(JSON.parse(at.storage.settings)).toStrictEqual({
      ...(JSON.parse(PACK_SETTINGS) as object),
      autoTubeVolume: 10,
    });
  });

  it("runs once: a later launch reads and writes nothing", async () => {
    const at = world();

    await migrateAutoTubeData(servicesOf(at));
    at.files.set(OLD_STATE_PATH, OS_APP_STATE);

    const again = servicesOf(at);

    await expect(migrateAutoTubeData(again)).resolves.toBeUndefined();
    expect([again.storage.mock.calls, again.keep.mock.calls]).toStrictEqual([
      [],
      [],
    ]);
    expect(at.files.has(OLD_STATE_PATH)).toBe(true);
  });

  it("cut short once its writes are made, is finished by the next launch, which writes nothing again", async () => {
    const at = world();
    const cut = servicesOf(at);

    cut.storage.mockResolvedValueOnce({}).mockReturnValueOnce(
      new Promise<Record<string, string>>(() => {
        // empty
      })
    );
    migrateAutoTubeData(cut).catch(() => {
      // empty
    });
    await flush();

    const between = [
      Object.keys(at.storage).length,
      oldFiles(at).length,
      oldSessionKeys(at).length,
      at.done,
    ];
    const next = servicesOf(at);
    const report = await migrateAutoTubeData(next);

    expect(between).toStrictEqual([4, 2, 7, false]);
    expect(report).toMatchObject({
      done: true,
      folderRemoved: true,
      forgotten: OLD_KEYS,
      written: [],
    });
    expect(next.keep).not.toHaveBeenCalled();
    expect(at.storage.watchState).toBe(OS_APP_STATE);
  });

  it("cut short half-way through its writes (the pack's limit refused one), carries the rest at the next launch", async () => {
    const at = world();

    at.refused.add("watchState");

    const first = await migrateAutoTubeData(servicesOf(at));

    at.refused.clear();

    const second = await migrateAutoTubeData(servicesOf(at));

    expect(first).toMatchObject({
      done: false,
      folderRemoved: false,
      forgotten: OLD_KEYS,
      written: ["settings", "lastCatalogue", "folderCatalogue"],
    });
    expect(second).toMatchObject({
      done: true,
      folderRemoved: true,
      written: ["watchState"],
    });
    expect([at.storage.settings, at.storage.watchState]).toStrictEqual([
      PACK_SETTINGS,
      OS_APP_STATE,
    ]);
    expect(oldFiles(at)).toStrictEqual([]);
  });

  it.each([
    ["is not JSON", "{ broken"],
    ["is not a state", "[1, 2]"],
    [
      "is larger than the OS app read",
      JSON.stringify({
        pad: "x".repeat(4 * 1024 ** 2),
        positions: {},
        version: 1,
        watched: [],
      }),
    ],
  ])(
    "skips a state file that %s, says so, leaves it, and still counts as done",
    async (_what, text) => {
      const at = world();

      at.files.set(OLD_STATE_PATH, text);

      const report = await migrateAutoTubeData(servicesOf(at));

      expect(report).toMatchObject({
        done: true,
        folderRemoved: false,
        forgotten: OLD_KEYS,
        written: ["settings", "lastCatalogue", "folderCatalogue"],
      });
      expect(at.files.get(OLD_STATE_PATH)).toBe(text);
      expect(at.logs).toStrictEqual([
        expect.stringContaining("could not be read") as string,
      ]);
    }
  );

  it("removes nothing while its state file is listed but cannot be read now (not there, its stat says), and carries it at the next launch", async () => {
    const at = world();

    at.unreadable.add(OLD_STATE_PATH);

    const first = await migrateAutoTubeData(servicesOf(at));
    const kept = oldFiles(at);

    at.unreadable.clear();

    const second = await migrateAutoTubeData(servicesOf(at));

    expect(first).toMatchObject({ done: false, folderRemoved: false });
    expect(kept).toStrictEqual([OLD_STATE_PATH, THUMBNAIL]);
    expect(second).toMatchObject({ done: true, folderRemoved: true });
    expect(at.storage.watchState).toBe(OS_APP_STATE);
  });

  it("removes nothing when its folder cannot be listed, and tries again at the next launch", async () => {
    const at = world();
    const services = servicesOf(at);

    services.files.readdir = () => Promise.reject(new Error("EIO"));

    await expect(migrateAutoTubeData(services)).resolves.toMatchObject({
      done: false,
      folderRemoved: false,
    });
    expect(oldFiles(at)).toStrictEqual([OLD_STATE_PATH, THUMBNAIL]);
  });

  it("removes its folder when it lists no state file (thumbnails only)", async () => {
    const at = world();

    at.files.delete(OLD_STATE_PATH);

    await expect(migrateAutoTubeData(servicesOf(at))).resolves.toMatchObject({
      done: true,
      folderRemoved: true,
    });
    expect(oldFiles(at)).toStrictEqual([]);
  });

  it("carries the state at once and the settings at the next launch when the session is not read yet", async () => {
    const at = world();

    at.session = undefined;

    const first = await migrateAutoTubeData(servicesOf(at));

    at.session = { ...SESSION };

    const second = await migrateAutoTubeData(servicesOf(at));

    expect(first).toMatchObject({
      done: false,
      folderRemoved: true,
      forgotten: [],
      written: ["watchState"],
    });
    expect(second).toMatchObject({
      done: true,
      forgotten: OLD_KEYS,
      written: ["settings", "lastCatalogue", "folderCatalogue"],
    });
  });

  it.each([
    ["no state file", undefined],
    ["an empty state", '{"version":1,"positions":{},"watched":[]}'],
  ])(
    "removes the OS app's folder, carrying nothing, and is done, when it held %s",
    async (_what, state) => {
      const at = world({});

      if (state === undefined) at.files.delete(OLD_STATE_PATH);
      else at.files.set(OLD_STATE_PATH, state);

      await expect(migrateAutoTubeData(servicesOf(at))).resolves.toStrictEqual({
        done: true,
        folderRemoved: true,
        forgotten: [],
        left: [],
        written: [],
      });
      expect([at.files.size, at.storage]).toStrictEqual([0, {}]);
    }
  );

  it.each([
    [
      "in Videos: its name, and its place there, kept with Videos",
      "/Users/Public/Videos/Trips/Lisbon.json",
      {
        folderCatalogue: LISBON_IN_VIDEOS,
        lastCatalogue: "Lisbon.json",
      },
    ],
    [
      "elsewhere in /Users/Public: its name",
      "/Users/Public/Documents/talks.json",
      { lastCatalogue: "talks.json" },
    ],
    [
      "in a hidden folder of Videos: its name",
      "/Users/Public/Videos/.old/a.json",
      { lastCatalogue: "a.json" },
    ],
    ["the OS's own (empty): nothing", "", {}],
    ["outside /Users/Public: nothing", "/AppData/autotube/a.json", {}],
    ["not a plain path: nothing", "/Users/Public/../Videos/a.json", {}],
  ])(
    "carries the catalog the OS app opened %s",
    async (_where, autoTubeCatalogue, keys) => {
      const at = world({ autoTubeCatalogue });

      at.files.clear();

      await migrateAutoTubeData(servicesOf(at));

      expect(at.storage).toStrictEqual(keys);
      expect(oldSessionKeys(at)).toStrictEqual([]);
    }
  );

  it("keeps the 500 most recent places, as the pack does", async () => {
    const at = world({});
    const positions = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [
        `k${index}`,
        { at: index, position: 10 },
      ])
    );

    at.files.set(OLD_STATE_PATH, JSON.stringify({ positions, version: 1 }));
    await migrateAutoTubeData(servicesOf(at));

    const kept = Object.keys(
      (JSON.parse(at.storage.watchState) as { positions: object }).positions
    );

    expect([kept.length, kept.includes("k0"), kept[0]]).toStrictEqual([
      500,
      false,
      "k500",
    ]);
  });

  it("runs one at a time in a page: a launch meanwhile shares the run", async () => {
    const at = world();
    const services = servicesOf(at);
    const [one, two] = await Promise.all([
      carryOverAutoTube(services),
      carryOverAutoTube(services),
    ]);

    expect(one).toBe(two);
    expect(services.keep).toHaveBeenCalledTimes(4);
  });
});

const fs = (folderFiles: Record<string, number> = {}): LaunchFileSystem => ({
  deletePath: jest.fn(() => Promise.resolve(true)),
  exists: (path: string) =>
    Promise.resolve(
      path === "/AppData/autotube" && Object.keys(folderFiles).length > 0
    ),
  readdir: () => Promise.resolve(Object.keys(folderFiles)),
  readFile: () => Promise.reject(new Error("ENOENT")),
  stat: (path: string) =>
    Promise.resolve({
      isDirectory: () => false,
      mtimeMs: 1,
      size: folderFiles[path.slice(path.lastIndexOf("/") + 1)] ?? 0,
    }),
  updateFolder: () => Promise.resolve(),
});

describe("the OS's services for carrying it over", () => {
  afterEach(() => {
    localStorage.clear();
    resetSettings();
    mockSetAppStorageItem.mockClear();
  });

  it("note it done in the OS's localStorage, once per browser profile", () => {
    const services = osMigrationServices(fs());
    const before = services.isDone();

    services.markDone();

    expect([before, services.isDone()]).toStrictEqual([false, true]);
    expect(localStorage.getItem(AUTOTUBE_MIGRATED_KEY)).not.toBeNull();
  });

  it("keep an item in the pack's storage with what its data folder holds counted, as the bridge counts it, only while it holds what it was read holding", async () => {
    const services = osMigrationServices(
      fs({ "a.json.bak": 10, "b.json.bak": 5 })
    );

    await services.keep("settings", "{}");
    await services.keep("watchState", "merged", "own");

    expect(mockSetAppStorageItem.mock.calls).toStrictEqual([
      ["autotube", "settings", "{}", 15, { ifStill: {} }],
      ["autotube", "watchState", "merged", 15, { ifStill: { value: "own" } }],
    ]);
  });

  it("wait for the session's settings, and give up after a while", async () => {
    const waiting = sessionSettingsRead(1000);

    loadSettings({ autoTubeVolume: 40 });

    const read = await waiting;

    resetSettings();

    await expect(sessionSettingsRead(5)).resolves.toBeUndefined();
    expect(read).toStrictEqual({
      antBuiltIn: false,
      antChip: true,
      antDocs: true,
      antFiles: false,
      antFolders: [
        "Desktop",
        "Documents",
        "Downloads",
        "Music",
        "Pictures",
        "Videos",
      ],
      antHelp: true,
      antModel: "",
      antOn: true,
      antPlace: "right",
      antRememberChats: false,
      antWelcomed: false,
      askToUploadAfterChange: false,
      askToUploadAsked: false,
      autoTubeVolume: 40,
      backUpListAfterUpload: false,
      boxedWineFolder: "",
      connections: "all",
      emulatorFolder: "",
      newUploads: "private",
      pdfFolder: "",
      publicFileNewVersions: "",
      v86Folder: "",
    });
  });

  it("forget the session's keys of the OS app", () => {
    loadSettings({ autoTubeTheme: "dark", laterKey: 1 });
    osMigrationServices(fs()).forgetSettings(["autoTubeTheme"]);

    expect(storedSettings()).not.toHaveProperty("autoTubeTheme");
    expect(storedSettings()).toHaveProperty("laterKey", 1);
  });
});
