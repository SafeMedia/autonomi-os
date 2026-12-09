import { act } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import VideoPlayer from "components/apps/VideoPlayer";
import {
  CONTROL_BAR_HEIGHT,
  MENU_BAR_HEIGHT,
  YOUTUBE_TECH,
} from "components/apps/VideoPlayer/config";
import type * as VideoPlayerFunctions from "components/apps/VideoPlayer/functions";
import type * as FileEntryFunctions from "components/system/Files/FileEntry/functions";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as UseWindowSizeModule from "components/system/Window/useWindowSize";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as MenuContext from "contexts/menu";
import {
  type MenuItem,
  type MenuState,
} from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import defaultTheme from "styles/defaultTheme";
import type * as AutonomiMedia from "utils/apps/autonomiMedia";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { INTERNET_OFF_TEXT } from "utils/connections";
import type * as Functions from "utils/functions";
import { getFormattedSize } from "utils/functions";
import { loadSettings, resetSettings } from "utils/settings";


type FakeProcess = {
  autonomiAddress?: string;
  closing?: boolean;
  componentWindow?: HTMLElement;
  libs?: string[];
  url?: string;
};
type Handler = (event: { type: string }) => void;
type Control = { hide: jest.Mock; show: jest.Mock };
type FakePlayer = {
  addClass: (name: string) => void;
  classes: Set<string>;
  controlBar: {
    fullscreenToggle: Control;
    pictureInPictureToggle: Control;
    playToggle: Control & {
      off: (type: string, handler: () => void) => void;
      on: (type: string, handler: () => void) => void;
    };
  };
  currentSrc: () => string;
  currentTime: jest.Mock;
  dispose: jest.Mock;
  duration: jest.Mock;
  element: HTMLElement;
  error: (value?: { code: number }) => { code: number } | undefined;
  exitFullscreen: jest.Mock;
  isDisposed: () => boolean;
  isFullscreen: () => boolean;
  muted: (value?: boolean) => boolean;
  on: (types: string | string[], handler: Handler) => void;
  one: (type: string, handler: Handler) => void;
  pause: jest.Mock;
  paused: () => boolean;
  play: jest.Mock;
  playToggleClick: () => void;
  poster: jest.Mock;
  removeClass: (name: string) => void;
  requestFullscreen: jest.Mock;
  reset: jest.Mock;
  src: jest.Mock;
  state: {
    current?: { src: string; type: string };
    error?: { code: number };
    muted: boolean;
    paused: boolean;
    playResult: () => Promise<void>;
    volume: number;
  };
  tech_: { setCurrentTime: jest.Mock; stopTrackingCurrentTime: jest.Mock };
  toggleClass: (name: string, add?: boolean) => void;
  trigger: (type: string) => void;
  videoHeight: () => number;
  videoWidth: () => number;
  volume: (value?: number) => number;
};
type OpenOptions = Parameters<typeof AutonomiMedia.openAutonomiVideo>[1];
type PendingOpen = {
  address: AutonomiSource.AutonomiFileRef;
  options: NonNullable<OpenOptions>;
  reject: (error: unknown) => void;
  resolve: (video: AutonomiMedia.AutonomiVideo) => void;
};

const PID = "VideoPlayer";
const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const STREAM_SRC = `http://localhost/__autonomi_stream/${"0".repeat(31)}1/file?size=1000&type=video%2Fmp4&name=${ADDRESS}.mp4`;

const mockProcesses: Record<string, FakeProcess> = {};
const mockProcessListeners = new Set<() => void>();
const mockNoProcess: FakeProcess = {};
const mockSetProcess = (changes: FakeProcess): void => {
  mockProcesses[PID] = { ...mockProcesses[PID], ...changes };
  mockProcessListeners.forEach((listener) => listener());
};
const mockSetUrl = jest.fn((_id: string, url: string) =>
  mockSetProcess({ url })
);
const mockArgument = jest.fn();
const mockLinkElement = jest.fn();
let mockMenuState: MenuState;
const mockMenuListeners = new Set<() => void>();
const mockSetMenu = jest.fn((state: MenuState) => {
  mockMenuState = state;
  mockMenuListeners.forEach((listener) => listener());
});
const mockContextMenu = jest.fn((getItems: () => MenuItem[]) => ({
  onContextMenuCapture: (_event?: unknown, rect?: DOMRect) =>
    mockSetMenu({
      items: getItems(),
      x: rect?.x ?? 0,
      y: (rect?.y ?? 0) + (rect?.height ?? 0),
    }),
}));
const mockReadFile = jest.fn((path: string) =>
  Promise.resolve(Buffer.from(`the bytes of ${path}`))
);
const mockUpdateWindowSize = jest.fn();
const mockPrependFileToTitle = jest.fn();
const mockLoadFiles = jest.fn((_files?: string[]) => Promise.resolve());
const mockOpens: PendingOpen[] = [];
const mockFirstFrame = jest.fn(
  (_src: string, _signal: AbortSignal): Promise<number | undefined> =>
    Promise.resolve(undefined)
);
const mockOpenAutonomiVideo = jest.fn(
  (address: AutonomiSource.AutonomiFileRef, options: OpenOptions = {}) =>
    new Promise<AutonomiMedia.AutonomiVideo>((resolve, reject) => {
      mockOpens.push({ address, options, reject, resolve });
      options.signal?.addEventListener(
        "abort",
        () =>
          reject(
            Object.assign(new Error("Opening the video was cancelled"), {
              name: "AbortError",
            })
          ),
        { once: true }
      );
    })
);

const mockStore = <T,>(listeners: Set<() => void>, get: () => T): T =>
  jest
    .requireActual<typeof ReactModule>("react")
    .useSyncExternalStore((listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }, get);

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: (id: string) =>
    mockStore(
      mockProcessListeners,
      () => mockProcesses[id] ?? mockNoProcess
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      argument: mockArgument,
      linkElement: mockLinkElement,
      url: mockSetUrl,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenu: () => mockStore(mockMenuListeners, () => mockMenuState),
  useMenuActions: () =>
    ({
      contextMenu: mockContextMenu,
      setMenu: mockSetMenu,
    }) as unknown as ReturnType<typeof MenuContext.useMenuActions>,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({ readFile: mockReadFile }) as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof UseWindowSizeModule>>(
  "components/system/Window/useWindowSize",
  () => ({
    __esModule: true,
    default: () => ({ updateWindowSize: mockUpdateWindowSize }),
  })
);
jest.mock<Partial<typeof UseTitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () => ({
      appendFileToTitle: jest.fn(),
      prependFileToTitle: mockPrependFileToTitle,
    }),
  })
);
jest.mock<Partial<typeof FileEntryFunctions>>(
  "components/system/Files/FileEntry/functions",
  () => ({ getCoverArt: () => Promise.resolve(Buffer.alloc(0)) })
);
jest.mock<Partial<typeof UseFileDropModule>>(
  "components/system/Files/FileManager/useFileDrop",
  () => ({
    __esModule: true,
    default: () =>
      ({}) as unknown as ReturnType<typeof UseFileDropModule.default>,
  })
);
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  loadFiles: (files?: string[]) => mockLoadFiles(files),
}));
jest.mock<Partial<typeof VideoPlayerFunctions>>(
  "components/apps/VideoPlayer/functions",
  () => ({
    ...jest.requireActual<typeof VideoPlayerFunctions>(
      "components/apps/VideoPlayer/functions"
    ),
    firstFrame: (src: string, signal: AbortSignal) =>
      mockFirstFrame(src, signal),
  })
);
jest.mock<Partial<typeof AutonomiMedia>>("utils/apps/autonomiMedia", () => ({
  ...jest.requireActual<typeof AutonomiMedia>("utils/apps/autonomiMedia"),
  openAutonomiVideo: (
    address: AutonomiSource.AutonomiFileRef,
    options?: OpenOptions
  ) => mockOpenAutonomiVideo(address, options),
}));

const log: string[] = [];
const players: FakePlayer[] = [];
let objectUrls: number;

const control = (): Control => ({
  hide: jest.fn(),
  show: jest.fn(),
});

const fakePlayer = (videoElement: HTMLVideoElement): FakePlayer => {
  const element = videoElement.parentElement as HTMLElement;
  const handlers = new Map<string, Set<Handler>>();
  const playToggleClicks = new Set<() => void>();
  const classes = new Set<string>();
  const state: FakePlayer["state"] = {
    muted: false,
    paused: true,
    playResult: (): Promise<void> => Promise.resolve(),
    volume: 0.5,
  };
  let disposed = false;
  const trigger = (type: string): void =>
    handlers.get(type)?.forEach((handler) => handler({ type }));
  const play = jest.fn(() => {
    if (state.error?.code === 4) {
      return Promise.reject(
        Object.assign(new Error("The element has no supported sources"), {
          name: "NotSupportedError",
        })
      );
    }

    state.paused = false;

    return state.playResult();
  });
  const doReset = (): void => {
    element
      .querySelector("video")
      ?.replaceWith(document.createElement("video"));
    state.current = undefined;
    state.error = undefined;
    state.volume = 1;
  };
  const on = (types: string | string[], handler: Handler): void =>
    [types].flat().forEach((type) => {
      handlers.set(type, (handlers.get(type) ?? new Set()).add(handler));
    });
  const player = {
    addClass: (name: string) => classes.add(name),
    classes,
    controlBar: {
      fullscreenToggle: control(),
      pictureInPictureToggle: control(),
      playToggle: {
        ...control(),
        off: (_type: string, handler: () => void) =>
          playToggleClicks.delete(handler),
        on: (_type: string, handler: () => void) =>
          playToggleClicks.add(handler),
      },
    },
    currentSrc: () => state.current?.src ?? "",
    currentTime: jest.fn((_seconds?: number) => 0),
    dispose: jest.fn(() => {
      disposed = true;
      log.push("dispose");
    }),
    duration: jest.fn(),
    element,
    error: (value?: { code: number }) => {
      if (value !== undefined) {
        state.error = value;
        trigger("error");
      }

      return state.error;
    },
    exitFullscreen: jest.fn(),
    isDisposed: () => disposed,
    isFullscreen: () => false,
    muted: (value?: boolean) => {
      if (value !== undefined) state.muted = value;

      return state.muted;
    },
    on,
    one: (type: string, handler: Handler) => {
      const once: Handler = (event) => {
        handlers.get(type)?.delete(once);
        handler(event);
      };

      on(type, once);
    },
    pause: jest.fn(() => {
      log.push("pause");
      state.paused = true;
    }),
    paused: () => state.paused,
    play,
    playToggleClick: () => playToggleClicks.forEach((handler) => handler()),
    poster: jest.fn(),
    removeClass: (name: string) => classes.delete(name),
    requestFullscreen: jest.fn(),
    reset: jest.fn(() => {
      if (state.paused) {
        log.push("reset");
        doReset();
      } else {
        log.push("reset while playing");
        play()
          .then(doReset)
          .catch(() => log.push("reset never came"));
      }
    }),
    src: jest.fn((source: { src: string; type: string }) => {
      log.push(`src ${source.src}`);
      state.current = source;
    }),
    state,
    tech_: { setCurrentTime: jest.fn(), stopTrackingCurrentTime: jest.fn() },
    toggleClass: (name: string, add?: boolean) =>
      add ? classes.add(name) : classes.delete(name),
    trigger,
    videoHeight: () => 360,
    videoWidth: () => 640,
    volume: (value?: number) => {
      if (value !== undefined) state.volume = value;

      return state.volume;
    },
  };

  return player;
};

const streamVideo = (
  overrides: Partial<AutonomiMedia.AutonomiVideo> = {}
): AutonomiMedia.AutonomiVideo & { close: jest.Mock } => ({
  address: ADDRESS,
  mime: "video/mp4",
  name: "711c7e20…0bb7078a.mp4",
  playerType: "video/mp4",
  size: 1000,
  src: STREAM_SRC,
  streamed: true,
  ...overrides,
  close: jest.fn(() => log.push("close stream")),
});

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (
  url = "",
  {
    autonomiAddress,
    libs = [],
  }: Pick<FakeProcess, "autonomiAddress" | "libs"> = {}
): Promise<void> => {
  mockProcesses[PID] = { autonomiAddress, libs, url };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <section className="window">
          <VideoPlayer id={PID} />
        </section>
      </ThemeProvider>
    );
  });
  act(() =>
    mockSetProcess({
      componentWindow: container.querySelector("section") ?? undefined,
    })
  );
  await settle();
};

const player = (): FakePlayer => {
  const latest = players.at(-1);

  if (!latest) throw new Error("No player");

  return latest;
};

const query = (selector: string): Element | null =>
  container.querySelector(selector);

const panel = (): Element | null => query(".open-panel");

const addressBar = (): Element | null => query(".address-bar");

const addressInput = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>(".autonomi input");

  if (!input) throw new Error("No address field");

  return input;
};

const fileButton = (): HTMLButtonElement => {
  const button = container.querySelector<HTMLButtonElement>(".menu-bar button");

  if (!button) throw new Error("No File button");

  return button;
};

const fileInput = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>("input[type=file]");

  if (!input) throw new Error("No file input");

  return input;
};

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent?.trim() === label ||
      element.getAttribute("aria-label") === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const statusText = (): string | undefined =>
  query("[role=status]")?.textContent ?? undefined;

const alertText = (): string | undefined =>
  query("[role=alert]")?.textContent ?? undefined;

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const closeMenuAsTheClickReachesIt = (): void => {
  if (mockMenuState.items) act(() => mockSetMenu({}));
};

const pressFile = async (): Promise<void> => {
  act(() => {
    fileButton().dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    );
  });
  closeMenuAsTheClickReachesIt();
  await click(fileButton());
};

const chooseMenuItem = async (label: string): Promise<void> => {
  const item = mockMenuState.items?.find((entry) => entry.label === label);

  if (!item?.action) throw new Error(`No menu item "${label}"`);

  act(() => {
    item.action?.();
    mockSetMenu({});
  });
  await settle();
};

const chooseFile = async (file: File): Promise<void> => {
  Object.defineProperty(fileInput(), "files", {
    configurable: true,
    value: [file],
  });
  act(() => {
    fileInput().dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const typeAddress = (value: string): void => {
  const input = addressInput();

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const submitAddress = async (value: string): Promise<void> => {
  typeAddress(value);
  await click(button("Open from Autonomi"));
};

const keyDown = (
  target: Element,
  key: string,
  init: KeyboardEventInit = {}
): void => {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...init,
      })
    );
  });
};

const enterOnFile = async (): Promise<void> => {
  keyDown(fileButton(), "Enter");
  closeMenuAsTheClickReachesIt();
  await click(fileButton());
};

const VIDEO_FILE = new File(["holiday"], "holiday.mp4", { type: "video/mp4" });

describe("the Video Player", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(globalThis, {
      MediaError: {
        MEDIA_ERR_ABORTED: 1,
        MEDIA_ERR_DECODE: 3,
        MEDIA_ERR_NETWORK: 2,
        MEDIA_ERR_SRC_NOT_SUPPORTED: 4,
      },
    });
    Object.assign(URL, {
      createObjectURL: jest.fn(() => {
        objectUrls += 1;

        return `blob:${objectUrls}`;
      }),
      revokeObjectURL: jest.fn((url: string) => log.push(`revoke ${url}`)),
    });
    Object.assign(window, {
      initCodecBox: jest.fn(() => ({
        exit: jest.fn(),
        pause: jest.fn(),
        volume: jest.fn(),
      })),
      videojs: jest.fn(
        (
          videoElement: HTMLVideoElement,
          _options: unknown,
          ready: () => void
        ) => {
          const created = fakePlayer(videoElement);

          players.push(created);
          setTimeout(() => ready.call(created), 0);

          return created;
        }
      ),
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    log.length = 0;
    objectUrls = 0;
    mockMenuState = {};
    mockOpens.length = 0;
  });

  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    await settle();
  });

  describe("the open panel", () => {
    it("takes the place of the icon in the middle while nothing plays", async () => {
      await render();

      expect(panel()?.getAttribute("aria-label")).toBe("Open a video");
      expect(button("Open local file")).toBeInstanceOf(HTMLButtonElement);
      expect(button("Open from Autonomi").disabled).toBe(true);
    });

    it("has a labelled address field like the App Store's", async () => {
      await render();

      const input = addressInput();

      expect(input.labels?.[0]?.textContent).toBe("Autonomi address");
      expect(input).toMatchObject({
        maxLength: 256,
        placeholder: "Autonomi Address",
      });
      expect(input.getAttribute("autocomplete")).toBe("off");
      expect(input.getAttribute("spellcheck")).toBe("false");
    });

    it("stays out of the way of a window opened with a file", async () => {
      await render("/Users/Public/Videos/clip.mp4");

      expect(panel()).toBeNull();
      expect(player().src).toHaveBeenCalledWith({
        src: "blob:1",
        type: "video/mp4",
      });
    });
  });

  describe("the File menu", () => {
    it("opens the OS menu under the button, and closes on a second click", async () => {
      await render();
      jest.spyOn(fileButton(), "getBoundingClientRect").mockReturnValue({
        height: 21,
        width: 34,
        x: 2,
        y: 64,
      } as DOMRect);

      await pressFile();

      expect(mockMenuState).toMatchObject({ x: 2, y: 85 });
      expect(mockMenuState.items?.map(({ label }) => label)).toStrictEqual([
        "Open file",
        "Load Autonomi file",
      ]);
      expect(fileButton().getAttribute("aria-expanded")).toBe("true");

      await pressFile();

      expect(fileButton().getAttribute("aria-expanded")).toBe("false");
      expect(mockMenuState.items).toBeUndefined();
    });

    it("opens and closes with Enter, as with clicks", async () => {
      await render();
      await enterOnFile();

      expect(fileButton().getAttribute("aria-expanded")).toBe("true");

      await enterOnFile();

      expect(fileButton().getAttribute("aria-expanded")).toBe("false");
      expect(mockMenuState.items).toBeUndefined();
    });

    it("is a plain button, not an ARIA menu button, in a named bar", async () => {
      await render();

      expect(fileButton().closest("nav")?.getAttribute("aria-label")).toBe(
        "Menu bar"
      );
      expect(fileButton().hasAttribute("aria-haspopup")).toBe(false);
      expect(query("header")).toBeNull();
    });

    it("opens the browser's file chooser from Open file, Open local file and Play", async () => {
      await render();

      const chooser = jest
        .spyOn(fileInput(), "click")
        .mockReturnValue(undefined);

      await pressFile();
      await chooseMenuItem("Open file");
      await click(button("Open local file"));
      act(() => player().playToggleClick());

      expect(chooser).toHaveBeenCalledTimes(3);
      expect(fileInput().accept).toBe(
        "audio/*,video/*,.avi,.divx,.m4v,.mkv,.mov"
      );
    });

    it("takes Load Autonomi file to the panel's field", async () => {
      await render();
      typeAddress("abc");
      await pressFile();
      await chooseMenuItem("Load Autonomi file");

      expect(document.activeElement).toBe(addressInput());
      expect(addressInput().selectionEnd).toBe(3);
      expect(addressBar()).toBeNull();
    });

    it("shows the address bar over a playing video, Escape giving File the focus back", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");

      expect(addressBar()).not.toBeNull();
      expect(document.activeElement).toBe(addressInput());

      keyDown(addressInput(), "Escape");
      await settle();

      expect(addressBar()).toBeNull();
      expect(document.activeElement).toBe(fileButton());
    });

    it("closes the address bar with its ×", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await click(button("Close"));

      expect(addressBar()).toBeNull();
    });
  });

  describe("a file of this computer", () => {
    it("plays from an object URL, titled by its name, without copying it", async () => {
      await render();
      await chooseFile(VIDEO_FILE);

      expect(URL.createObjectURL).toHaveBeenCalledWith(VIDEO_FILE);
      expect(player().src).toHaveBeenLastCalledWith({
        src: "blob:1",
        type: "video/mp4",
      });
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith("holiday.mp4");
      expect(panel()).toBeNull();
      expect(mockReadFile).not.toHaveBeenCalled();
    });

    it("is let go of once another takes its place", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await chooseFile(new File(["b"], "second.webm", { type: "video/webm" }));

      expect(log).toStrictEqual([
        "pause",
        "reset",
        "src blob:1",
        "pause",
        "reset",
        "revoke blob:1",
        "src blob:2",
      ]);
      expect(player().src).toHaveBeenLastCalledWith({
        src: "blob:2",
        type: "video/webm",
      });
    });

    it("sizes the window with Alt+3 as the auto-size does, both bars counted", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      act(() => player().trigger("canplay"));
      mockUpdateWindowSize.mockClear();
      keyDown(query("section.window") as Element, "3", { altKey: true });

      expect(mockUpdateWindowSize).toHaveBeenCalledWith(
        360 + MENU_BAR_HEIGHT + CONTROL_BAR_HEIGHT,
        640
      );
    });

    it("puts the menu bar into the window's size", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      act(() => player().trigger("canplay"));

      expect(mockUpdateWindowSize).toHaveBeenCalledWith(
        360 + MENU_BAR_HEIGHT + CONTROL_BAR_HEIGHT,
        640
      );
    });
  });

  describe("opening from the Autonomi network", () => {
    it("asks nothing of the network for text that is not an address", async () => {
      await render();
      await submitAddress("not an address");

      expect(mockOpenAutonomiVideo).not.toHaveBeenCalled();
      expect(alertText()).toBe(
        "That is not an Autonomi address (an address is 64 characters, each 0-9 or a-f)."
      );
      expect(addressInput().getAttribute("aria-invalid")).toBe("true");
    });

    it("opens the address as typed, 0x and spaces allowed", async () => {
      await render();
      await submitAddress(` 0x${ADDRESS.toUpperCase()} `);

      expect(mockOpens[0].address).toBe(ADDRESS);
      expect(mockOpens[0].options).not.toHaveProperty("format");
      expect(statusText()).toBe("Connecting to the Autonomi network…");
      expect(button("Cancel")).toBeInstanceOf(HTMLButtonElement);
    });

    it.each([
      [{ phase: "locating" }, "Finding the file on the Autonomi network…"],
      [{ phase: "checking" }, "Checking the file at that address…"],
      [{ kind: "video", phase: "starting" }, "Starting the video…"],
      [{ kind: "audio", phase: "starting" }, "Starting the sound…"],
      [
        {
          kind: "video",
          loaded: 1024 * 1024,
          phase: "downloading",
          total: 3 * 1024 * 1024,
        },
        `Downloading the video from the Autonomi network: ${getFormattedSize(
          1024 * 1024
        )} of ${getFormattedSize(3 * 1024 * 1024)}`,
      ],
      [
        { kind: "audio", loaded: 512, phase: "downloading", total: 1024 },
        `Downloading the sound from the Autonomi network: ${getFormattedSize(
          512
        )} of ${getFormattedSize(1024)}`,
      ],
    ] as [AutonomiMedia.AutonomiVideoProgress, string][])(
      "says what opening is at: %j",
      async (progress, text) => {
        await render();
        await submitAddress(ADDRESS);
        act(() => mockOpens[0].options.onProgress?.(progress));

        expect(statusText()).toBe(text);
      }
    );

    it("opens an address another app opened the window at, as if typed", async () => {
      await render("", { autonomiAddress: ADDRESS });

      expect(mockOpenAutonomiVideo).toHaveBeenCalledTimes(1);
      expect(mockOpens[0].address).toBe(ADDRESS);
      expect(addressInput().value).toBe(ADDRESS);
      expect(statusText()).toBe("Connecting to the Autonomi network…");
    });

    it("plays the video at that address", async () => {
      await render("", { autonomiAddress: ADDRESS });
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();

      expect(player().src).toHaveBeenLastCalledWith({
        src: STREAM_SRC,
        type: "video/mp4",
      });
      expect(addressInput().value).toBe("");
    });

    it("stops on Cancel and says so", async () => {
      await render();
      await submitAddress(ADDRESS);
      await click(button("Cancel"));

      expect(mockOpens[0].options.signal?.aborted).toBe(true);
      expect(alertText()).toBe("Opening the video was cancelled.");
      expect(statusText()).toBeUndefined();
    });

    it("plays the video with its type and name, and says it is starting until it can play", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();

      expect(player().src).toHaveBeenLastCalledWith({
        src: STREAM_SRC,
        type: "video/mp4",
      });
      expect(mockPrependFileToTitle).toHaveBeenLastCalledWith(
        "711c7e20…0bb7078a.mp4"
      );
      expect(statusText()).toBe("Starting the video…");
      expect(mockFirstFrame).not.toHaveBeenCalled();

      act(() => player().trigger("canplay"));

      expect(panel()).toBeNull();
    });

    it("keeps the video playing when an address bar's open fails", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      act(() =>
        mockOpens[0].reject(
          Object.assign(new Error("Not found on the Autonomi network"), {
            name: "AutonomiDownloadError",
            reason: "not-found",
          })
        )
      );
      await settle();

      expect(alertText()).toBe("Not found on the Autonomi network.");
      expect(player().src).toHaveBeenCalledTimes(1);
      expect(player().reset).toHaveBeenCalledTimes(1);
    });

    it("pauses the playing video before the reset, and lets go of the old stream only after it", async () => {
      await render();
      await submitAddress(ADDRESS);

      const first = streamVideo();

      act(() => mockOpens[0].resolve(first));
      await settle();
      act(() => player().trigger("canplay"));
      log.length = 0;
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      act(() =>
        mockOpens[1].resolve(streamVideo({ src: `${STREAM_SRC}&next` }))
      );
      await settle();

      expect(log).toStrictEqual([
        "pause",
        "reset",
        "close stream",
        `src ${STREAM_SRC}&next`,
      ]);
      expect(first.close).toHaveBeenCalledTimes(1);
    });

    it("leaves the focus, and the url, alone when another window took it meanwhile", async () => {
      const elsewhere = document.createElement("button");

      document.body.append(elsewhere);
      await render("/Users/Public/Videos/clip.mp4");
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      act(() => elsewhere.focus());
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();

      expect(player().src).toHaveBeenLastCalledWith({
        src: STREAM_SRC,
        type: "video/mp4",
      });
      expect(document.activeElement).toBe(elsewhere);
      expect(mockSetUrl).not.toHaveBeenCalled();

      elsewhere.remove();
    });

    it("clears that url when the window is next used, so the file can come back", async () => {
      const elsewhere = document.createElement("button");

      document.body.append(elsewhere);
      await render("/Users/Public/Videos/clip.mp4");
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      act(() => elsewhere.focus());
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();
      elsewhere.remove();
      act(() => {
        query("section.window")?.dispatchEvent(
          new Event("dragenter", { bubbles: true })
        );
      });
      await settle();

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, "");

      act(() => mockSetUrl(PID, "/Users/Public/Videos/clip.mp4"));
      await settle();

      expect(mockReadFile).toHaveBeenCalledTimes(2);
      expect(player().src).toHaveBeenLastCalledWith({
        src: "blob:2",
        type: "video/mp4",
      });
    });

    it("keeps the playing video when the new one cannot show a first frame", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      mockFirstFrame.mockResolvedValueOnce(3);

      const video = streamVideo();

      act(() => mockOpens[0].resolve(video));
      await settle();

      expect(player().src).toHaveBeenCalledTimes(1);
      expect(video.close).toHaveBeenCalledTimes(1);
      expect(alertText()).toBe(
        "This browser cannot play the video at that address."
      );
      expect(addressInput().value).toBe(ADDRESS);
    });

    it("lets Cancel stop the check of the new video, the old one playing on", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      mockFirstFrame.mockImplementationOnce(
        (_src, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () =>
              reject(signal.reason as Error)
            );
          })
      );

      const video = streamVideo();

      act(() => mockOpens[0].resolve(video));
      await settle();
      await click(button("Cancel"));

      expect(video.close).toHaveBeenCalledTimes(1);
      expect(alertText()).toBe("Opening the video was cancelled.");
      expect(player().src).toHaveBeenCalledTimes(1);
    });

    it("gives up the open of an address bar that is closed", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      keyDown(addressInput(), "Escape");
      await settle();

      expect(mockOpens[0].options.signal?.aborted).toBe(true);
      expect(player().src).toHaveBeenCalledTimes(1);
      expect(panel()).toBeNull();
      expect(alertText()).toBeUndefined();
    });

    it("keeps the focus in the field while the file opens, so Escape still closes the bar", async () => {
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      typeAddress(ADDRESS);
      button("Open from Autonomi").focus();
      await click(button("Open from Autonomi"));

      expect(button("Open from Autonomi").disabled).toBe(true);
      expect(document.activeElement).toBe(addressInput());

      keyDown(document.activeElement as Element, "Escape");
      await settle();

      expect(addressBar()).toBeNull();
      expect(mockOpens[0].options.signal?.aborted).toBe(true);
    });

    it("lets go of a video that arrives after its address bar was closed", async () => {
      const arriving = Promise.withResolvers<AutonomiMedia.AutonomiVideo>();

      mockOpenAutonomiVideo.mockReturnValueOnce(arriving.promise);
      await render();
      await chooseFile(VIDEO_FILE);
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      await click(button("Close"));

      const video = streamVideo();

      await act(async () => {
        arriving.resolve(video);
        await arriving.promise;
      });
      await settle();

      expect(video.close).toHaveBeenCalledTimes(1);
      expect(player().src).toHaveBeenCalledTimes(1);
    });

    it("lets an open begun while a file of the OS was read go on, and replace it", async () => {
      const read = Promise.withResolvers<Buffer<ArrayBuffer>>();

      mockReadFile.mockReturnValueOnce(read.promise);
      await render("/Users/Public/Videos/big.mp4");
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      await act(async () => {
        read.resolve(Buffer.from("a large video"));
        await read.promise;
      });
      await settle();

      expect(player().src).toHaveBeenLastCalledWith({
        src: "blob:1",
        type: "video/mp4",
      });
      expect(mockOpens[0].options.signal?.aborted).toBe(false);
      expect(statusText()).toBe("Connecting to the Autonomi network…");

      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();

      expect(player().src).toHaveBeenLastCalledWith({
        src: STREAM_SRC,
        type: "video/mp4",
      });
    });

    it("shows a failure reported after an earlier open's notice", async () => {
      await render();
      await submitAddress("not an address");
      mockReadFile.mockRejectedValueOnce(new Error("ENOENT"));
      act(() => mockSetUrl(PID, "/Users/Public/Videos/missing.mp4"));
      await settle();

      expect(alertText()).toBe("That file could not be opened.");
    });

    it("shows a stopped stream's failure, not an earlier failed open's", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();
      act(() => player().trigger("canplay"));
      await pressFile();
      await chooseMenuItem("Load Autonomi file");
      await submitAddress(ADDRESS);
      act(() =>
        mockOpens[1].reject(
          Object.assign(new Error("Not found on the Autonomi network"), {
            name: "AutonomiDownloadError",
            reason: "not-found",
          })
        )
      );
      await settle();
      act(() => {
        player().error({ code: 2 });
      });
      await settle();

      expect(alertText()).toBe(
        "The video stopped: the Autonomi network did not send the next part in time."
      );
    });

    it("shows the big play button when the browser will not start the video", async () => {
      await render();
      await submitAddress(ADDRESS);
      player().state.playResult = () =>
        Promise.reject(
          Object.assign(new Error("play() needs a click"), {
            name: "NotAllowedError",
          })
        );
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();

      expect(player().classes.has("play-prompt")).toBe(true);

      act(() => player().trigger("play"));

      expect(player().classes.has("play-prompt")).toBe(false);
    });

    it("says why a stream stopped, closes it and keeps its address to try again", async () => {
      await render();
      await submitAddress(ADDRESS);

      const video = streamVideo();

      act(() => mockOpens[0].resolve(video));
      await settle();
      act(() => player().trigger("canplay"));
      act(() => {
        player().error({ code: 2 });
      });
      await settle();

      expect(alertText()).toBe(
        "The video stopped: the Autonomi network did not send the next part in time."
      );
      expect(video.close).toHaveBeenCalledTimes(1);
      expect(addressInput().value).toBe(ADDRESS);
    });

    it("says so when the browser cannot decode a stream, which the decoder cannot read", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();
      act(() => {
        player().error({ code: 3 });
      });
      await settle();

      expect(alertText()).toBe(
        "This browser cannot play the video at that address."
      );
      expect(window.initCodecBox).not.toHaveBeenCalled();
    });

    it("gives a whole downloaded file to the decoder", async () => {
      const file = new File(["avi"], `${ADDRESS}.avi`);

      await render();
      await submitAddress(ADDRESS);
      act(() =>
        mockOpens[0].resolve(
          streamVideo({ file, src: "blob:download", streamed: false })
        )
      );
      await settle();
      act(() => {
        player().error({ code: 4 });
      });
      await settle();

      expect(window.initCodecBox).toHaveBeenCalledWith(
        expect.objectContaining({ file })
      );
      expect(log).not.toContain("reset while playing");
      expect(player().error()).toBeUndefined();
    });

    it("stops the decoder, and the player, when a starting video is cancelled", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() =>
        mockOpens[0].resolve(
          streamVideo({
            file: new File(["avi"], `${ADDRESS}.avi`),
            src: "blob:download",
            streamed: false,
          })
        )
      );
      await settle();
      act(() => {
        player().error({ code: 4 });
      });
      await settle();

      const decoder = jest.mocked(window.initCodecBox)?.mock.results[0]
        ?.value as { exit: jest.Mock } | undefined;

      await click(button("Cancel"));

      expect(decoder?.exit).toHaveBeenCalledTimes(1);
      expect(player().state.paused).toBe(true);
      expect(alertText()).toBe("Opening the video was cancelled.");
    });

    it("never starts a decoder whose video was cancelled while its script loaded", async () => {
      const script = Promise.withResolvers<undefined>();

      mockLoadFiles.mockReturnValueOnce(script.promise);
      await render();
      await submitAddress(ADDRESS);
      act(() =>
        mockOpens[0].resolve(
          streamVideo({
            file: new File(["avi"], `${ADDRESS}.avi`),
            src: "blob:download",
            streamed: false,
          })
        )
      );
      await settle();
      act(() => {
        player().error({ code: 4 });
      });
      await settle();
      await click(button("Cancel"));
      await act(async () => {
        script.resolve(undefined);
        await script.promise;
      });

      expect(window.initCodecBox).not.toHaveBeenCalled();
      expect(alertText()).toBe("Opening the video was cancelled.");
    });

    it("takes a cancelled stream out of the player too", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() => mockOpens[0].resolve(streamVideo()));
      await settle();
      log.length = 0;
      await click(button("Cancel"));

      expect(log).toStrictEqual(["close stream", "pause", "reset"]);
      expect(player().currentSrc()).toBe("");
    });
  });

  describe("under Connections that keep the OS off the internet", () => {
    const LIBS = [
      "/Program Files/Video.js/video-js.min.css",
      "/Program Files/Video.js/video.min.js",
      YOUTUBE_TECH,
    ];

    afterEach(() => {
      act(() => resetSettings());
    });

    it("loads video.js without its YouTube tech, which asks YouTube for its player as it loads, and with it under all", async () => {
      const { videojs } = window as unknown as { videojs: unknown };

      Object.assign(window, { videojs: undefined });

      try {
        loadSettings({ connections: "autonomi" });
        await render("", { libs: LIBS });
        act(() => root.unmount());
        container.remove();
        loadSettings({ connections: "all" });
        await render("", { libs: LIBS });
      } finally {
        Object.assign(window, { videojs });
      }

      expect(mockLoadFiles.mock.calls.map(([files]) => files)).toStrictEqual([
        LIBS.slice(0, 2),
        LIBS,
      ]);
    });

    it("says why a YouTube link does not play, and asks YouTube for nothing", async () => {
      loadSettings({ connections: "none" });
      await render("https://www.youtube.com/watch?v=dQw4w9WgXcQ");

      expect(alertText()).toBe(INTERNET_OFF_TEXT);
      expect(player().src).not.toHaveBeenCalled();
    });
  });

  describe("files of the OS", () => {
    it("decodes the file the window was given later, not the one it opened with", async () => {
      await render();
      act(() => mockSetUrl(PID, "/Users/Public/Videos/clip.avi"));
      await settle();
      act(() => {
        player().error({ code: 4 });
      });
      await settle();

      const decoded = jest.mocked(window.initCodecBox)?.mock.calls[0]?.[0];

      expect(mockLoadFiles).toHaveBeenCalledWith([
        "/Program Files/Video.js/codecbox.js/codecbox_init.js",
      ]);
      expect(decoded?.file.name).toBe("clip.avi");
      expect(mockReadFile).toHaveBeenLastCalledWith(
        "/Users/Public/Videos/clip.avi"
      );
      expect(player().error()).toBeUndefined();
    });

    it("decodes a file of the OS again when it comes back to the window", async () => {
      await render();

      for (const path of [
        "/Users/Public/Videos/a.avi",
        "/b.mp4",
        "/Users/Public/Videos/a.avi",
      ]) {
        act(() => mockSetUrl(PID, path));
        // eslint-disable-next-line no-await-in-loop
        await settle();

        if (path.endsWith(".avi")) {
          act(() => {
            player().error({ code: 4 });
          });
          // eslint-disable-next-line no-await-in-loop
          await settle();
        }
      }

      expect(window.initCodecBox).toHaveBeenCalledTimes(2);
      expect(alertText()).toBeUndefined();
    });

    it("never starts the decoder for a window that closed while its script loaded", async () => {
      const script = Promise.withResolvers<undefined>();

      mockLoadFiles.mockReturnValueOnce(script.promise);
      await render();
      act(() => mockSetUrl(PID, "/Users/Public/Videos/clip.avi"));
      await settle();
      act(() => {
        player().error({ code: 4 });
      });
      await settle();
      act(() => mockSetProcess({ closing: true }));
      act(() => root.unmount());
      await act(async () => {
        script.resolve(undefined);
        await script.promise;
      });

      expect(player().dispose).toHaveBeenCalledTimes(1);
      expect(window.initCodecBox).not.toHaveBeenCalled();

      root = createRoot(container);
    });

    it("clears the process url when a file of this computer takes over", async () => {
      await render("/Users/Public/Videos/clip.mp4");
      await chooseFile(VIDEO_FILE);

      expect(mockSetUrl).toHaveBeenLastCalledWith(PID, "");
      expect(log).toContain("revoke blob:1");
    });

    it("makes no object URL of a file still being read when the window closes", async () => {
      const read = Promise.withResolvers<Buffer<ArrayBuffer>>();

      mockReadFile.mockReturnValueOnce(read.promise);
      await render("/Users/Public/Videos/big.mp4");
      act(() => mockSetProcess({ closing: true }));
      act(() => root.unmount());
      await act(async () => {
        read.resolve(Buffer.from("a large video"));
        await read.promise;
      });

      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(player().src).not.toHaveBeenCalled();

      root = createRoot(container);
    });

    it("lets go of the cover pictures of sound files with the files", async () => {
      await render("/Users/Public/Music/one.flac");
      act(() => mockSetUrl(PID, "/Users/Public/Music/two.flac"));
      await settle();

      expect(log).toStrictEqual(
        expect.arrayContaining(["revoke blob:1", "revoke blob:2"])
      );
      expect(player().classes.has("audio-file")).toBe(true);

      act(() => mockSetProcess({ closing: true }));
      act(() => root.unmount());

      expect(log).toStrictEqual(
        expect.arrayContaining(["revoke blob:3", "revoke blob:4"])
      );

      root = createRoot(container);
    });

    it("shows the panel again when a file cannot be read", async () => {
      mockReadFile.mockRejectedValueOnce(new Error("ENOENT"));
      await render("/Users/Public/Videos/missing.mp4");

      expect(alertText()).toBe("That file could not be opened.");
      expect(player().src).not.toHaveBeenCalled();
    });
  });

  describe("keys and the wheel", () => {
    it("leaves keys typed into the address field to it", async () => {
      await render();
      keyDown(addressInput(), " ");
      keyDown(addressInput(), "ArrowLeft");
      keyDown(fileButton(), " ");

      expect(player().play).not.toHaveBeenCalled();
      expect(player().currentTime).not.toHaveBeenCalled();

      keyDown(query("section.window") as Element, " ");

      expect(player().play).toHaveBeenCalledTimes(1);
    });

    it("leaves the wheel over the panel to it", async () => {
      await render();
      act(() => {
        panel()?.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, deltaY: 100 })
        );
      });

      expect(player().state.volume).toBe(0.5);

      act(() => {
        player().element.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, deltaY: 100 })
        );
      });

      expect(player().state.volume).toBeCloseTo(0.4);
    });
  });

  describe("closing", () => {
    it("lets go of the stream and disposes of the player", async () => {
      await render();
      await submitAddress(ADDRESS);

      const video = streamVideo();

      act(() => mockOpens[0].resolve(video));
      await settle();
      act(() => mockSetProcess({ closing: true }));

      expect(video.close).toHaveBeenCalledTimes(1);
      expect(panel()).toBeNull();

      act(() => root.unmount());

      expect(player().dispose).toHaveBeenCalledTimes(1);

      root = createRoot(container);
    });

    it("stops an open in progress", async () => {
      await render();
      await submitAddress(ADDRESS);
      act(() => mockSetProcess({ closing: true }));

      expect(mockOpens[0].options.signal?.aborted).toBe(true);
    });

    it("closes a video that arrives after the window is gone", async () => {
      await render();
      await submitAddress(ADDRESS);

      const video = streamVideo();

      act(() => root.unmount());
      root = createRoot(container);
      await act(async () => {
        mockOpens[0].resolve(video);
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      });

      expect(video.close).toHaveBeenCalledTimes(1);
    });
  });
});
