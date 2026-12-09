import { basename, dirname, join } from "path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { OTHER_APPS_FOLDER } from "components/apps/AppStore/useShortcuts";
import type * as FileSystemContext from "contexts/fileSystem";
import useOtherAppsShortcuts, {
  OTHER_APPS_MOVED_KEY,
} from "hooks/useOtherAppsShortcuts";
import { OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import type * as PackStore from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";
import { markAppsRegistered } from "utils/apps/registryState";
import { START_MENU_PATH } from "utils/constants";


const mockFiles = new Map<string, string>();
const mockFolders = new Set<string>();
const mockListInstalledApps = jest.fn<Promise<InstalledApp[]>, []>();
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
  updateFolder: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn((path: string, data: Buffer | string) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  }),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useFs: () => ({}) as ReturnType<typeof FileSystemContext.useFs>,
}));
jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  listInstalledApps: () => mockListInstalledApps(),
}));

const [OFFICIAL_KEY] = OFFICIAL_PACK_KEYS;
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64url");
const GAMES = join(START_MENU_PATH, "Games");
const OTHER_APPS = join(START_MENU_PATH, OTHER_APPS_FOLDER);

const installed = (
  identity: string,
  name: string,
  publisherKey?: string
): InstalledApp => ({
  grants: {},
  identity,
  installedAt: 1,
  manifest: {
    entry: "index.html",
    id: identity,
    name,
    permissions: [],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  },
  packHash: "0".repeat(64),
  ...(publisherKey && { publisherKey }),
  source: "autonomi",
  updatedAt: 1,
  version: "1.0.0",
});

const entry = (pid: string): string =>
  `[InternetShortcut]\nBaseURL=${pid}\nComment=by Tests\n`;

const Mover = (): React.ReactElement => {
  useOtherAppsShortcuts();

  return <span />;
};

const start = async (): Promise<void> => {
  const root = createRoot(document.createElement("div"));

  act(() => {
    root.render(<Mover />);
  });
  for (let round = 0; round < 10; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
  act(() => root.unmount());
};

describe("useOtherAppsShortcuts", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    markAppsRegistered();
  });

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    mockFiles.clear();
    mockFolders.clear();
    mockFolders.add(START_MENU_PATH);
    mockFolders.add(GAMES);
  });

  it("moves third-party apps' entries from the top of the menu into Other Apps, once, and leaves the rest where they are", async () => {
    const starChart = join(START_MENU_PATH, "Star Chart.url");
    const superTux = join(START_MENU_PATH, "SuperTux.url");
    const quake = join(GAMES, "Quake III Arena.url");

    mockListInstalledApps.mockResolvedValue([
      installed("star-chart", "Star Chart", OTHER_KEY),
      installed("supertux", "SuperTux", OFFICIAL_KEY),
      installed("quake3", "Quake III Arena", OTHER_KEY),
      installed("sky-maps", "Sky Maps", OTHER_KEY),
    ]);
    mockFiles.set(starChart, entry("app-star-chart"));
    mockFiles.set(superTux, entry("app-supertux"));
    mockFiles.set(quake, entry("app-quake3"));

    await start();

    expect(Object.fromEntries(mockFiles)).toStrictEqual({
      [join(OTHER_APPS, "Star Chart.url")]: entry("app-star-chart"),
      [quake]: entry("app-quake3"),
      [superTux]: entry("app-supertux"),
    });
    expect(localStorage.getItem(OTHER_APPS_MOVED_KEY)).toBe("true");

    mockFiles.delete(join(OTHER_APPS, "Star Chart.url"));
    mockFiles.set(starChart, entry("app-star-chart"));
    mockFs.writeFile.mockClear();

    await start();

    expect(mockFiles.has(starChart)).toBe(true);
    expect(mockFs.writeFile).not.toHaveBeenCalled();
  });

  it("makes no Other Apps in a new browser, where a snapshot's files came back and no third-party app is installed", async () => {
    mockListInstalledApps.mockResolvedValue([
      installed("supertux", "SuperTux", OFFICIAL_KEY),
    ]);
    mockFiles.set(join(START_MENU_PATH, "SuperTux.url"), entry("app-supertux"));

    await start();

    expect(mockFolders.has(OTHER_APPS)).toBe(false);
    expect(mockFs.mkdirRecursive).not.toHaveBeenCalled();
    expect(mockFs.writeFile).not.toHaveBeenCalled();
    expect(localStorage.getItem(OTHER_APPS_MOVED_KEY)).toBe("true");
  });

  it("finishes a move cut off half way, and moving again changes nothing", async () => {
    const atTop = join(START_MENU_PATH, "Star Chart.url");
    const inOtherApps = join(OTHER_APPS, "Star Chart.url");

    mockListInstalledApps.mockResolvedValue([
      installed("star-chart", "Star Chart", OTHER_KEY),
    ]);
    mockFolders.add(OTHER_APPS);
    mockFiles.set(inOtherApps, entry("app-star-chart"));
    mockFiles.set(atTop, entry("app-star-chart"));

    await start();
    localStorage.clear();
    await start();

    expect([...mockFiles.keys()]).toStrictEqual([inOtherApps]);
    expect(mockFs.writeFile).not.toHaveBeenCalled();
  });

  it("tries again on the next start when the installed apps cannot be read", async () => {
    const atTop = join(START_MENU_PATH, "Star Chart.url");

    mockListInstalledApps.mockRejectedValueOnce(new Error("no database"));
    mockFiles.set(atTop, entry("app-star-chart"));

    await start();

    expect(mockFiles.has(atTop)).toBe(true);
    expect(localStorage.getItem(OTHER_APPS_MOVED_KEY)).toBeNull();

    mockListInstalledApps.mockResolvedValue([
      installed("star-chart", "Star Chart", OTHER_KEY),
    ]);

    await start();

    expect([...mockFiles.keys()]).toStrictEqual([
      join(OTHER_APPS, "Star Chart.url"),
    ]);
  });
});
