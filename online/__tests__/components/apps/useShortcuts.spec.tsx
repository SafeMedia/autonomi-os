import { basename, dirname, join } from "path";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseCatalog } from "components/apps/AppStore/functions";
import useShortcuts, {
  OTHER_APPS_FOLDER,
  shortcutFolderOf,
  type ShortcutMove,
  type ShortcutRequest,
} from "components/apps/AppStore/useShortcuts";
import type * as FileSystemContext from "contexts/fileSystem";
import { OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import { setBuiltInApps } from "utils/apps/registryState";
import { isThirdPartyApp } from "utils/apps/thirdPartyApps";
import { START_MENU_PATH } from "utils/constants";


const mockFiles = new Map<string, string>();
const mockFolders = new Set<string>();
const mockFs = {
  deletePath: jest.fn((path: string) =>
    Promise.resolve(mockFiles.delete(path))
  ),
  exists: jest.fn((path: string) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path))
  ),
  mkdirRecursive: jest.fn((path: string) => {
    mockFolders.add(path);

    return Promise.resolve();
  }),
  readdir: jest.fn((directory: string) =>
    mockFolders.has(directory)
      ? Promise.resolve(
          [...mockFiles.keys(), ...mockFolders]
            .filter((path) => dirname(path) === directory)
            .map((path) => basename(path))
        )
      : Promise.reject(new Error("ENOTDIR"))
  ),
  readFile: jest.fn((path: string) => {
    const contents = mockFiles.get(path);

    return contents === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(contents));
  }),
  rmdir: jest.fn((path: string) =>
    [...mockFiles.keys(), ...mockFolders].some(
      (entry) => dirname(entry) === path
    )
      ? Promise.reject(new Error("ENOTEMPTY"))
      : Promise.resolve(mockFolders.delete(path))
  ),
  updateFolder: jest.fn(
    (_folder: string, _newFile?: string, _oldFile?: string) => Promise.resolve()
  ),
  writeFile: jest.fn(
    (path: string, data: Buffer | string, _overwrite?: boolean) => {
      mockFiles.set(path, data.toString());

      return Promise.resolve(true);
    }
  ),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));

const GAMES = join(START_MENU_PATH, "Games");
const BUNDLED_SHORTCUT = join(GAMES, "Space Cadet.url");
const REQUEST: ShortcutRequest = {
  icon: "/System/Icons/pinball.webp",
  id: "space-cadet",
  name: "Space Cadet",
  pid: "app-space-cadet",
  publisher: "Tests",
};
const OTHER_APPS = join(START_MENU_PATH, OTHER_APPS_FOLDER);
const AT_TOP = join(START_MENU_PATH, "Space Cadet.url");
const IN_OTHER_APPS = join(OTHER_APPS, "Space Cadet.url");
const THIRD_PARTY: ShortcutRequest = { ...REQUEST, folder: OTHER_APPS_FOLDER };
const MOVE: ShortcutMove = {
  folder: OTHER_APPS_FOLDER,
  id: "space-cadet",
  name: "Space Cadet",
  pid: "app-space-cadet",
};
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64url");

type Shortcuts = ReturnType<typeof useShortcuts>;

let shortcuts: Shortcuts;
let root: Root;
let container: HTMLDivElement;

const capture = (value: Shortcuts): void => {
  shortcuts = value;
};

const Harness: FC = () => {
  const value = useShortcuts();

  useEffect(() => capture(value), [value]);

  return <span hidden />;
};

const shortcutFile = (pid: string): string =>
  `[InternetShortcut]\r\nBaseURL=${pid}\r\nComment=3D Pinball\r\n`;

describe("shortcuts in the Start Menu", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockFiles.clear();
    mockFolders.clear();
    mockFolders.add(START_MENU_PATH);
    mockFolders.add(GAMES);
    jest.clearAllMocks();
    container = document.createElement("div");
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    setBuiltInApps([]);
  });

  it("keeps the shortcut an app already has in a Start Menu folder", async () => {
    mockFiles.set(BUNDLED_SHORTCUT, shortcutFile("app-space-cadet"));

    await expect(shortcuts.writeShortcut(REQUEST)).resolves.toBe(
      BUNDLED_SHORTCUT
    );
    expect(mockFs.writeFile).not.toHaveBeenCalled();
    expect(mockFiles.get(BUNDLED_SHORTCUT)).toBe(
      shortcutFile("app-space-cadet")
    );
  });

  it("writes one for an app without, and not over another app's", async () => {
    const taken = join(START_MENU_PATH, "Space Cadet.url");

    mockFiles.set(taken, shortcutFile("SpaceCadetClone"));

    await expect(shortcuts.writeShortcut(REQUEST)).resolves.toBe(
      join(START_MENU_PATH, "Space Cadet (space-cadet).url")
    );
    expect(mockFiles.get(taken)).toBe(shortcutFile("SpaceCadetClone"));
    await expect(shortcuts.writeShortcut(REQUEST)).resolves.toBe(
      join(START_MENU_PATH, "Space Cadet (space-cadet).url")
    );
    expect(mockFs.writeFile).toHaveBeenCalledTimes(1);
  });

  it("removes an app's shortcuts wherever they are in the menu", async () => {
    const other = join(START_MENU_PATH, "Paint.url");

    mockFiles.set(BUNDLED_SHORTCUT, shortcutFile("app-space-cadet"));
    mockFiles.set(
      join(START_MENU_PATH, "Pinball.url"),
      shortcutFile("app-space-cadet")
    );
    mockFiles.set(other, shortcutFile("app-paint"));

    await shortcuts.removeShortcuts("app-space-cadet");

    expect([...mockFiles.keys()]).toStrictEqual([other]);
    expect(mockFs.updateFolder).toHaveBeenCalledWith(
      GAMES,
      undefined,
      "Space Cadet.url"
    );
  });

  it("keeps the shortcut of an app the OS ships when it is uninstalled", async () => {
    setBuiltInApps(
      parseCatalog([
        {
          file: "/packs/space-cadet.zip",
          id: "space-cadet",
          name: "Space Cadet",
          permissions: [],
          publisher: "Tests",
          sha256: "b".repeat(64),
          size: 1,
          version: "1.0.0",
        },
      ]).map((entry) => ({ entry }))
    );
    mockFiles.set(BUNDLED_SHORTCUT, shortcutFile("app-space-cadet"));

    await shortcuts.removeShortcuts("app-space-cadet");

    expect(mockFiles.has(BUNDLED_SHORTCUT)).toBe(true);
    expect(mockFs.deletePath).not.toHaveBeenCalled();
  });

  describe("a third-party app's, in Other Apps", () => {
    it("is written in Other Apps, made for it, the menu told of the folder and the folder of the shortcut", async () => {
      await expect(shortcuts.writeShortcut(THIRD_PARTY)).resolves.toBe(
        IN_OTHER_APPS
      );
      expect(mockFolders.has(OTHER_APPS)).toBe(true);
      expect(mockFs.mkdirRecursive).toHaveBeenCalledWith(OTHER_APPS);
      expect(mockFs.updateFolder.mock.calls).toStrictEqual([
        [START_MENU_PATH, OTHER_APPS_FOLDER],
        [OTHER_APPS, "Space Cadet.url"],
      ]);
      expect(mockFiles.has(AT_TOP)).toBe(false);
    });

    it("leaves no Other Apps behind when no shortcut could be written in it", async () => {
      mockFs.writeFile
        .mockRejectedValueOnce(new Error("The quota has been exceeded"))
        .mockRejectedValueOnce(new Error("The quota has been exceeded"));

      await expect(
        shortcuts.writeShortcut(THIRD_PARTY)
      ).resolves.toBeUndefined();
      expect(mockFolders.has(OTHER_APPS)).toBe(false);
      expect(mockFs.updateFolder).not.toHaveBeenCalledWith(
        START_MENU_PATH,
        OTHER_APPS_FOLDER
      );
    });

    it("moves from the top of the menu into Other Apps on an install or update, its bytes as they were, and is not written twice", async () => {
      const before = `${shortcutFile("app-space-cadet")}IconFile=/System/Icons/pinball.webp\r\n`;

      mockFiles.set(AT_TOP, before);

      await expect(shortcuts.writeShortcut(THIRD_PARTY)).resolves.toBe(
        IN_OTHER_APPS
      );
      await expect(shortcuts.writeShortcut(THIRD_PARTY)).resolves.toBe(
        IN_OTHER_APPS
      );
      expect([...mockFiles]).toStrictEqual([[IN_OTHER_APPS, before]]);
      expect(mockFs.writeFile).toHaveBeenCalledTimes(1);
      expect(mockFs.updateFolder).toHaveBeenCalledWith(
        START_MENU_PATH,
        undefined,
        "Space Cadet.url"
      );
    });

    it("moves on its own (as at start), and moving again does no harm: the one in Other Apps stays, one left at the top beside it goes", async () => {
      mockFiles.set(AT_TOP, shortcutFile("app-space-cadet"));

      await expect(shortcuts.moveShortcut(MOVE)).resolves.toBe(IN_OTHER_APPS);

      mockFiles.set(AT_TOP, shortcutFile("app-space-cadet"));

      await expect(shortcuts.moveShortcut(MOVE)).resolves.toBe(IN_OTHER_APPS);
      await expect(shortcuts.moveShortcut(MOVE)).resolves.toBe(IN_OTHER_APPS);
      expect([...mockFiles.keys()]).toStrictEqual([IN_OTHER_APPS]);
      expect(mockFs.writeFile).toHaveBeenCalledTimes(1);
    });

    it("takes the name with its id in Other Apps when another app has its name there", async () => {
      const taken = shortcutFile("app-star-chart");

      mockFolders.add(OTHER_APPS);
      mockFiles.set(IN_OTHER_APPS, taken);
      mockFiles.set(AT_TOP, shortcutFile("app-space-cadet"));

      await expect(shortcuts.moveShortcut(MOVE)).resolves.toBe(
        join(OTHER_APPS, "Space Cadet (space-cadet).url")
      );
      expect(mockFiles.get(IN_OTHER_APPS)).toBe(taken);
      expect(mockFiles.has(AT_TOP)).toBe(false);
    });

    it("moves none it should not: of an app without one, one in another folder, one the OS ships, and writes nothing", async () => {
      const paint = join(START_MENU_PATH, "Paint.url");

      mockFiles.set(paint, shortcutFile("app-paint"));
      mockFiles.set(BUNDLED_SHORTCUT, shortcutFile("app-space-cadet"));

      const moved = await Promise.all([
        shortcuts.moveShortcut({
          ...MOVE,
          id: "star-chart",
          name: "Star Chart",
          pid: "app-star-chart",
        }),
        shortcuts.moveShortcut(MOVE),
        shortcuts.moveShortcut({
          ...MOVE,
          id: "paint",
          name: "Paint",
          pid: "app-paint",
        }),
      ]);

      expect(moved).toStrictEqual([undefined, undefined, undefined]);
      expect([...mockFiles.keys()].sort()).toStrictEqual(
        [BUNDLED_SHORTCUT, paint].sort()
      );
      expect([
        mockFolders.has(OTHER_APPS),
        mockFs.writeFile.mock.calls.length,
      ]).toStrictEqual([false, 0]);
      expect(mockFs.readFile).not.toHaveBeenCalledWith(paint);
    });

    it("is found, and moved on an update, where the user deleted one the OS ships and the App Store wrote it in its place", async () => {
      const vim = join(START_MENU_PATH, "Vim.url");
      const vimClone: ShortcutRequest = {
        ...THIRD_PARTY,
        id: "vim-clone",
        name: "Vim",
        pid: "app-vim-clone",
      };

      mockFiles.set(vim, shortcutFile("app-vim-clone"));

      await expect(shortcuts.writeShortcut(vimClone)).resolves.toBe(
        join(OTHER_APPS, "Vim.url")
      );
      expect([...mockFiles.keys()]).toStrictEqual([
        join(OTHER_APPS, "Vim.url"),
      ]);

      await shortcuts.removeShortcuts("app-vim-clone");

      expect([mockFiles.size, mockFolders.has(OTHER_APPS)]).toStrictEqual([
        0,
        false,
      ]);
    });

    it("goes when the app is uninstalled, and Other Apps with the last shortcut in it", async () => {
      const starChart = join(OTHER_APPS, "Star Chart.url");

      mockFolders.add(OTHER_APPS);
      mockFiles.set(IN_OTHER_APPS, shortcutFile("app-space-cadet"));
      mockFiles.set(starChart, shortcutFile("app-star-chart"));

      await shortcuts.removeShortcuts("app-space-cadet");

      expect([
        mockFiles.has(IN_OTHER_APPS),
        mockFiles.has(starChart),
        mockFolders.has(OTHER_APPS),
      ]).toStrictEqual([false, true, true]);
      expect(mockFs.rmdir).not.toHaveBeenCalled();

      await shortcuts.removeShortcuts("app-star-chart");

      expect([mockFiles.size, mockFolders.has(OTHER_APPS)]).toStrictEqual([
        0,
        false,
      ]);
      expect(mockFs.updateFolder).toHaveBeenLastCalledWith(
        START_MENU_PATH,
        undefined,
        OTHER_APPS_FOLDER
      );
    });

    it("is changed one at a time: two apps of one name installed at once take a name each", async () => {
      const paths = await Promise.all([
        shortcuts.writeShortcut(THIRD_PARTY),
        shortcuts.writeShortcut({
          ...THIRD_PARTY,
          id: "space-cadet-2",
          pid: "app-space-cadet-2",
        }),
      ]);

      expect(paths).toStrictEqual([
        IN_OTHER_APPS,
        join(OTHER_APPS, "Space Cadet (space-cadet-2).url"),
      ]);
      expect(mockFiles.get(IN_OTHER_APPS)).toContain(
        "BaseURL=app-space-cadet\n"
      );
      expect(mockFs.mkdirRecursive).toHaveBeenCalledTimes(1);
    });
  });

  describe("which apps are third-party", () => {
    it("is one the OS does not ship, unless one of its official keys signed it", () => {
      const [officialKey] = OFFICIAL_PACK_KEYS;

      expect([
        isThirdPartyApp({ identity: "star-chart", publisherKey: OTHER_KEY }),
        isThirdPartyApp({ identity: "star-chart" }),
        isThirdPartyApp({ identity: "quake3", publisherKey: OTHER_KEY }),
        isThirdPartyApp({ identity: "supertux", publisherKey: officialKey }),
        isThirdPartyApp({ identity: "paint" }),
        isThirdPartyApp({ identity: "paint", publisherKey: OTHER_KEY }),
      ]).toStrictEqual([true, true, true, false, false, false]);
      expect([
        shortcutFolderOf({ identity: "star-chart", publisherKey: OTHER_KEY }),
        shortcutFolderOf({ identity: "supertux", publisherKey: officialKey }),
      ]).toStrictEqual([OTHER_APPS_FOLDER, undefined]);
    });
  });
});
