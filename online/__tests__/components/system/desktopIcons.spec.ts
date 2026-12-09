import { join } from "path";
import {
  readStartMenuApps,
  type StartMenuReader,
} from "components/system/Files/FileManager/desktopIcons";
import { START_MENU_PATH } from "utils/constants";


const GAMES = join(START_MENU_PATH, "Games");
const shortcut = (pid: string, icon: string): Buffer =>
  Buffer.from(`[InternetShortcut]\nBaseURL=${pid}\nIconFile=${icon}\n`);
const notFound = (path: string): Error =>
  Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });

type Fixture = {
  files: Record<string, Buffer>;
  folders: Record<string, string[]>;
};

type MockReader = StartMenuReader & {
  readFile: jest.Mock<Promise<Buffer>, [string]>;
  stat: jest.Mock<Promise<{ isDirectory: () => boolean }>, [string]>;
};

const readerOf = ({ files, folders }: Fixture): MockReader => ({
  readdir: jest.fn((path: string) =>
    path in folders
      ? Promise.resolve(folders[path])
      : Promise.reject(notFound(path))
  ),
  readFile: jest.fn((path: string) =>
    path in files
      ? Promise.resolve(files[path])
      : Promise.reject(notFound(path))
  ),
  stat: jest.fn((path: string) =>
    path in folders || path in files
      ? Promise.resolve({ isDirectory: () => path in folders })
      : Promise.reject(notFound(path))
  ),
});

describe("the Start Menu's apps for Add Desktop Icon", () => {
  it("takes a shortcut the OS ships from the shortcut cache, with its icon, and never reads it", async () => {
    const reader = readerOf({
      files: {},
      folders: { [START_MENU_PATH]: ["Settings.url", "Terminal.url"] },
    });

    await expect(readStartMenuApps(reader)).resolves.toStrictEqual([
      {
        icon: "/System/Icons/settings.webp",
        name: "Settings",
        path: join(START_MENU_PATH, "Settings.url"),
      },
      {
        icon: "/System/Icons/xterm.webp",
        name: "Terminal",
        path: join(START_MENU_PATH, "Terminal.url"),
      },
    ]);
    expect(reader.readFile).not.toHaveBeenCalled();
    expect(reader.stat).not.toHaveBeenCalled();
  });

  it("reads a shortcut the cache does not know, one the App Store wrote", async () => {
    const path = join(START_MENU_PATH, "Doom.url");
    const reader = readerOf({
      files: { [path]: shortcut("app-doom", "/System/Icons/doom.webp") },
      folders: { [START_MENU_PATH]: ["Doom.url"] },
    });

    await expect(readStartMenuApps(reader)).resolves.toStrictEqual([
      { icon: "/System/Icons/doom.webp", name: "Doom", path },
    ]);
    expect(reader.readFile).toHaveBeenCalledWith(path);
    expect(reader.stat).not.toHaveBeenCalled();
  });

  it("lists a folder's apps one level down, folders first, each in order of name", async () => {
    const reader = readerOf({
      files: {
        [join(GAMES, "Quake.url")]: shortcut(
          "app-quake3",
          "/System/Icons/q3.webp"
        ),
      },
      folders: {
        [GAMES]: ["Quake.url", "Chess.url", "Deeper"],
        [join(GAMES, "Deeper")]: ["Hidden.url"],
        [START_MENU_PATH]: ["Vim.url", "Games", "App Store.url", "notes.txt"],
      },
    });

    const entries = await readStartMenuApps(reader);

    expect(entries.map((entry) => entry.name)).toStrictEqual([
      "Games",
      "App Store",
      "Vim",
    ]);
    expect(
      "apps" in entries[0] ? entries[0].apps.map(({ name }) => name) : []
    ).toStrictEqual(["Chess", "Quake"]);
    expect(reader.stat.mock.calls.map(([path]) => path)).toStrictEqual([
      join(START_MENU_PATH, "Games"),
      join(START_MENU_PATH, "notes.txt"),
    ]);
  });

  it("leaves out a shortcut that cannot be read and a folder with no app, and lists nothing for a Start Menu it cannot read", async () => {
    const reader = readerOf({
      files: {},
      folders: {
        [join(START_MENU_PATH, "Empty")]: ["readme.txt"],
        [START_MENU_PATH]: ["Broken.url", "Empty", "Settings.url"],
      },
    });

    const entries = await readStartMenuApps(reader);

    expect(entries.map((entry) => entry.name)).toStrictEqual(["Settings"]);
    await expect(
      readStartMenuApps(readerOf({ files: {}, folders: {} }))
    ).resolves.toStrictEqual([]);
  });
});
