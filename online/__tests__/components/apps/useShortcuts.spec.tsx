import { basename, dirname, join } from "path";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseCatalog } from "components/apps/AppStore/functions";
import useShortcuts, {
  type ShortcutRequest,
} from "components/apps/AppStore/useShortcuts";
import type * as FileSystemContext from "contexts/fileSystem";
import { setBuiltInApps } from "utils/apps/registryState";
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
});
