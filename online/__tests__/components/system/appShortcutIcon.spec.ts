import { type FSModule } from "browserfs/dist/node/core/FS";
import {
  appShortcutIcon,
  getInfoWithExtension,
} from "components/system/Files/FileEntry/functions";
import processDirectory from "contexts/process/directory";
import { markAppsRegistered } from "utils/apps/registryState";
import { EXECUTABLE_ICON, UNKNOWN_ICON_PATH } from "utils/constants";
import { loadSettings, resetSettings } from "utils/settings";


const APP_ICON = "data:image/webp;base64,UklGRg==";

const register = (icon: string): void => {
  processDirectory["app-demo"] = {
    icon,
  } as unknown as (typeof processDirectory)[string];
};

describe("appShortcutIcon", () => {
  afterEach(() => {
    delete processDirectory["app-demo"];
  });

  it("shows the app's own icon once the registry's first pass is over, when the entry was read before it", async () => {
    const shortcut = Buffer.from(
      `[InternetShortcut]\nBaseURL=app-demo\nIconFile=${EXECUTABLE_ICON}\n`
    );
    const fs = {
      lstat: (_path: string, done: (error: undefined, stats: object) => void) =>
        done(undefined, { birthtimeMs: 1, ctimeMs: 2 }),
      readFile: (
        _path: string,
        done: (error: undefined, data: Buffer) => void
      ) => done(undefined, shortcut),
    } as unknown as FSModule;
    const shown: string[] = [];

    getInfoWithExtension(
      fs,
      "/Users/Public/Start Menu/Demo.url",
      ".url",
      (info) => shown.push(info.icon)
    );
    register(APP_ICON);
    markAppsRegistered();
    await Promise.resolve();
    await Promise.resolve();

    expect(shown).toStrictEqual([EXECUTABLE_ICON, APP_ICON]);
  });

  it("shows an installed app's own icon in place of the generic one, or of none", () => {
    register(APP_ICON);

    expect(appShortcutIcon("app-demo", EXECUTABLE_ICON)).toBe(APP_ICON);
    expect(appShortcutIcon("app-demo", "")).toBe(APP_ICON);
  });

  it("keeps the picture a shortcut names, and the generic one until the app is registered", () => {
    expect(appShortcutIcon("app-demo", EXECUTABLE_ICON)).toBe(EXECUTABLE_ICON);

    register(APP_ICON);

    expect(appShortcutIcon("app-demo", "/System/Icons/pinball.webp")).toBe(
      "/System/Icons/pinball.webp"
    );
    expect(appShortcutIcon("Paint", EXECUTABLE_ICON)).toBe(EXECUTABLE_ICON);
  });

  it("does not trade the generic icon for the blank one", () => {
    register(UNKNOWN_ICON_PATH);

    expect(appShortcutIcon("app-demo", EXECUTABLE_ICON)).toBe(EXECUTABLE_ICON);
  });
});

describe("a shortcut to a YouTube video", () => {
  const shortcut = Buffer.from(
    "[InternetShortcut]\nURL=https://www.youtube.com/watch?v=dQw4w9WgXcQ\n"
  );
  const fs = {
    exists: (_path: string, done: (found: boolean) => void) => done(false),
    lstat: (_path: string, done: (error: undefined, stats: object) => void) =>
      done(undefined, { birthtimeMs: 1, ctimeMs: 2 }),
    readFile: (_path: string, done: (error: undefined, data: Buffer) => void) =>
      done(undefined, shortcut),
  } as unknown as FSModule;

  afterEach(() => {
    resetSettings();
  });

  it("asks YouTube for the video's picture under all only", () => {
    const pictures: (string | undefined)[] = [];
    const show = (): void =>
      getInfoWithExtension(
        fs,
        "/Users/Public/Desktop/video.url",
        ".url",
        (info) => {
          if (typeof info.getIcon === "function") {
            info.getIcon(new AbortController().signal);
          } else {
            pictures.push(info.icon);
          }
        }
      );

    loadSettings({});
    show();
    loadSettings({ connections: "autonomi" });
    show();

    expect(pictures[0]).toMatch(/^https:\/\/i\.ytimg\.com\//);
    expect(pictures[1]).toBe(processDirectory.VideoPlayer.icon);
  });
});
