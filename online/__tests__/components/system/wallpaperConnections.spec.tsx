import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as Handlers from "components/system/Desktop/Wallpapers/handlers";
import { type WallpaperHandler } from "components/system/Desktop/Wallpapers/types";
import useWallpaper, {
  WALLPAPER_NOTICE_TITLE,
} from "components/system/Desktop/Wallpapers/useWallpaper";
import { endNotice, getNotices } from "components/system/Notices/functions";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as SessionContext from "contexts/session";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { PICTURES_FOLDER, SLIDESHOW_FILE } from "utils/constants";
import type * as Functions from "utils/functions";
import { loadSettings, resetSettings } from "utils/settings";


const mockWallpaper = { image: "APOD" };
const mockSetWallpaper = jest.fn();
const mockApod = jest.fn(() =>
  Promise.resolve({
    fallbackBackground: "",
    newWallpaperFit: "fit",
    updateTimeout: 86_400_000,
    wallpaperUrl: "",
  })
);
const mockWorker = {
  current: { addEventListener: jest.fn(), postMessage: jest.fn() },
};
const mockFiles: Record<string, string> = {};

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setWallpaper: mockSetWallpaper }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
  useSessionLoaded: () => true,
  useWallpaperFit: () => "fill",
  useWallpaperImage: () => mockWallpaper.image,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      exists: (path: string) => Promise.resolve(path in mockFiles),
      lstat: jest.fn(),
      readdir: () => Promise.resolve([]),
      readFile: (path: string) =>
        Promise.resolve(Buffer.from(mockFiles[path] ?? "")),
      updateFolder: jest.fn(),
      writeFile: jest.fn(() => Promise.resolve(true)),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof UseWorkerModule>>("hooks/useWorker", () => ({
  __esModule: true,
  default: (() => mockWorker) as unknown as typeof UseWorkerModule.default,
}));
jest.mock<Partial<typeof Handlers>>(
  "components/system/Desktop/Wallpapers/handlers",
  () => ({
    wallpaperHandler: {
      APOD: (() => mockApod()) as unknown as WallpaperHandler,
    },
  })
);
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  fitImageToDecodeLimit: (url: string) => Promise.resolve(url),
}));

const Desktop = (): React.JSX.Element => {
  const desktopRef = useRef<HTMLElement | null>(null);

  useWallpaper(desktopRef);

  return <main ref={desktopRef} />;
};

let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        })
    );
  }
};

const show = async (wallpaper: string): Promise<void> => {
  mockWallpaper.image = wallpaper;
  root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Desktop />
      </ThemeProvider>
    )
  );
  await settle();
};

const wallpaperNotices = (): string[] =>
  getNotices()
    .filter(({ title }) => title === WALLPAPER_NOTICE_TITLE)
    .map(({ text = "" }) => text);

const backgrounds = (): string =>
  ["--before-background", "--after-background"]
    .map((name) => document.documentElement.style.getPropertyValue(name))
    .join(" ");

describe("the wallpapers of the internet under Connections", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(globalThis, { CSS: { escape: (text: string) => text } });
    Object.assign(window, {
      matchMedia: () => ({
        addEventListener: jest.fn(),
        matches: false,
        removeEventListener: jest.fn(),
      }),
      ResizeObserver: class {
        public disconnect = jest.fn();

        public observe = jest.fn();

        public unobserve = jest.fn();
      },
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    loadSettings({});
  });

  afterEach(() => {
    act(() => root.unmount());
    resetSettings();
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
    document.documentElement.removeAttribute("style");
  });

  it("asks for the picture of the day under all, as before", async () => {
    await show("APOD");

    expect(mockApod).toHaveBeenCalledTimes(1);
    expect(wallpaperNotices()).toStrictEqual([]);
  });

  it.each(["autonomi", "none"])(
    "asks for no picture of the day under %s and keeps the wallpaper chosen, the notice saying why",
    async (level) => {
      loadSettings({ connections: level });
      await show("APOD");

      expect(mockApod).not.toHaveBeenCalled();
      expect(mockSetWallpaper).not.toHaveBeenCalled();
      expect(wallpaperNotices()).toStrictEqual([INTERNET_OFF_TEXT]);
    }
  );

  it("starts no Stable Diffusion under none, which would download its model, and keeps the wallpaper chosen", async () => {
    loadSettings({ connections: "none" });
    await show("STABLE_DIFFUSION");

    expect(mockWorker.current.postMessage).not.toHaveBeenCalled();
    expect(mockSetWallpaper).not.toHaveBeenCalled();
    expect(wallpaperNotices()).toStrictEqual([INTERNET_OFF_TEXT]);
  });

  it("shows a slideshow's own pictures under autonomi and skips those of other websites, the notice saying why", async () => {
    mockFiles[`${PICTURES_FOLDER}/${SLIDESHOW_FILE}`] = JSON.stringify([
      "https://example.org/far.jpg",
      "/Users/Public/Pictures/near.jpg",
    ]);
    loadSettings({ connections: "autonomi" });
    await show("SLIDESHOW");

    expect(backgrounds()).toContain("/Users/Public/Pictures/near.jpg");
    expect(backgrounds()).not.toContain("example.org");
    expect(wallpaperNotices()).toStrictEqual([INTERNET_OFF_TEXT]);
  });
});
