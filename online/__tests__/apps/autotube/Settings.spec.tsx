import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
  shippedVideosText,
} from "__tests__/apps/autotube/fakeOs";
import App from "apps/autotube/App";
import { resetBackgroundSlot } from "apps/autotube/backgroundSlot";
import { getFormattedSize } from "apps/autotube/format";
import { AUTONOMI_FRAME_AT } from "apps/autotube/frames";
import { heldEntries } from "apps/autotube/held";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import { MAX_VIDEO_BYTES, READ_DENIED_TEXT } from "apps/autotube/media";
import {
  type AutonomiFile,
  type AutonomiFrame,
  type AutonomiOptions,
} from "apps/autotube/os";
import { loadPictures } from "apps/autotube/pictures";
import {
  getSettings,
  loadSettings,
  SETTINGS_KEY,
} from "apps/autotube/settings";
import {
  CARD_FRAME_COST_MB,
  CLEAR_HISTORY_QUESTION,
  clearCacheQuestion,
  FRAMES_AT_ONCE,
  loadingPicturesText,
  makingFramesText,
  PICTURES_AT_ONCE,
  stoppedFramesText,
  stoppedPicturesText,
  THUMBNAILS_HELP,
} from "apps/autotube/SettingsPage";
import { cacheSize, keepPicture } from "apps/autotube/thumbnailCache";
import {
  loadQuestionText,
  NOT_A_CATALOG_FILE_TEXT,
  SAVE_LOADED_TEXT,
  TOO_LARGE_FILE_TEXT,
} from "apps/autotube/useLoadCatalog";
import { DURATION_WRITE_MS } from "apps/autotube/VideoPage";
import { WATCH_STATE_KEY } from "apps/autotube/watchState";
import { AUTONOMI_OFF_TEXT } from "utils/connections";


type PendingDownload = {
  address: string;
  options: AutonomiOptions & { maxBytes?: number };
  reject: (error: unknown) => void;
  resolve: (file: AutonomiFile) => void;
};

type PendingFrame = {
  address: string;
  options: AutonomiOptions & { at?: number; maxWidth?: number };
  reject: (error: unknown) => void;
  resolve: (frame: AutonomiFrame) => void;
};

const ADDRESS = "ab".repeat(32);
const NAME = "AutoTube.json";
const FRAME = "data:image/jpeg;base64,/9j/frame";
const SHIPPED = shippedVideosText();
const TALKS = JSON.stringify({
  title: "Talks",
  version: 1,
  videos: [
    { source: { address: "1".repeat(64) }, title: "One" },
    { source: { address: "2".repeat(64) }, title: "Two" },
  ],
});

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const JPEG = fileOf("ffd8ffe000104a46494600010100000100010000", 2000);

const mockCanvas = { lumas: [128] };
const madeVideos: HTMLVideoElement[] = [];

let fake: FakeOs;
const downloads: PendingDownload[] = [];
const frames: PendingFrame[] = [];
let catalogHandle: string;
let container: HTMLDivElement;
let root: Root;
let mounted: boolean;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 10; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const catalogText = (videos: Record<string, unknown>[]): string =>
  JSON.stringify({ version: 1, videos });

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

const button = (name: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const hasButton = (name: string): boolean =>
  [...container.querySelectorAll("button")].some(
    ({ textContent }) => textContent?.trim() === name
  );

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const setValue = async (
  element: HTMLInputElement,
  value: string
): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

const input = (label: string): HTMLInputElement => {
  const element = container.querySelector<HTMLInputElement>(
    `input[aria-label='${label}']`
  );

  if (!element) throw new Error(`No input ${label}`);

  return element;
};

const row = (label: string): HTMLElement => {
  const match = [...container.querySelectorAll<HTMLElement>(".setting")].find(
    (setting) => setting.querySelector(".label")?.textContent === label
  );

  if (!match) throw new Error(`No setting ${label}`);

  return match;
};

const switchOf = (label: string): HTMLButtonElement => {
  const element = row(label).querySelector<HTMLButtonElement>("[role=switch]");

  if (!element) throw new Error(`No switch ${label}`);

  return element;
};

const within = (element: Element, name: string): HTMLButtonElement => {
  const match = [...element.querySelectorAll("button")].find(
    ({ textContent }) => textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const catalogRow = (): (string | undefined)[] =>
  [".value", ".help", ".note-line"].map(
    (part) => row("Catalog file").querySelector(part)?.textContent ?? undefined
  );

const writtenCatalog = (): Record<string, unknown> =>
  JSON.parse(fake.textOf(catalogHandle)) as Record<string, unknown>;

const savedText = (name: string): string =>
  new TextDecoder().decode(
    [...fake.files.values()].find((file) => file.name === name)?.bytes
  );

const requestsOf = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const openSettings = async (catalog = SHIPPED): Promise<void> => {
  const file = fake.addFile(NAME, catalog);

  catalogHandle = file.handle;
  fake.emit("launch", { file });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
  await click(button("Settings"));
};

const askToLoad = async (size = 1234): Promise<void> => {
  fake.autonomi.head.mockResolvedValueOnce({
    contentType: "application/json",
    size,
  });
  await openSettings();
  await setValue(input("Address of a catalog"), ADDRESS);
  await click(button("Load…"));
};

const arrives = async (bytes: Uint8Array): Promise<void> => {
  const pending = downloads.at(-1);

  if (!pending) throw new Error("No download");

  act(() =>
    pending.resolve({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "application/octet-stream",
      size: bytes.length,
    })
  );
  await settle();
};

const frameElement = (): HTMLVideoElement => {
  const element = madeVideos.findLast((made) => !made.isConnected);

  if (!element) throw new Error("No element a frame is read with");

  return element;
};

const fire = async (element: HTMLVideoElement, type: string): Promise<void> => {
  act(() => {
    element.dispatchEvent(new Event(type));
  });
  await settle();
};

const frameRead = async (): Promise<void> => {
  const pending = frames.at(-1);

  if (!pending) throw new Error("No frame asked for");

  act(() =>
    pending.resolve({
      bytes: new Uint8Array(JPEG).buffer,
      contentType: "image/jpeg",
      duration: 200,
      height: 360,
      width: 640,
    })
  );
  await settle();
};

const framesAsked = (): string[] => frames.map(({ address }) => address);

const hasMetadata = (element: HTMLVideoElement): void =>
  Object.entries({ duration: 200, videoHeight: 720, videoWidth: 1280 }).forEach(
    ([name, value]) =>
      Object.defineProperty(element, name, {
        configurable: true,
        value,
        writable: true,
      })
  );

const bare = (
  n: number,
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  addedAt: `2026-10-${String(30 - n).padStart(2, "0")}`,
  id: `v-${n}`,
  source: { address: n.toString(16).padStart(64, "0") },
  title: `Video ${n}`,
  ...fields,
});

const addressOf = (n: number): string => n.toString(16).padStart(64, "0");

const framesRow = (): HTMLElement => row("Thumbnails from videos");

const withThumbnails = (count: number): string =>
  catalogText(
    Array.from({ length: count }, (_, index) => ({
      source: { address: (index + 1).toString(16).padStart(64, "0") },
      thumbnail: { address: (index + 1).toString(16).padStart(64, "a") },
      title: `Video ${index + 1}`,
    }))
  );

const thumbnailAt = (n: number): string => n.toString(16).padStart(64, "a");

const picturesHelp = (): string | undefined =>
  row("Thumbnails on Autonomi").querySelector(".help")?.textContent ??
  undefined;

const picturesValue = (): string | undefined =>
  row("Thumbnails on Autonomi").querySelector(".value")?.textContent ??
  undefined;

const downloadedFrom = (from = 0): string[] =>
  fake.autonomi.download.mock.calls.slice(from).map(([address]) => address);

const downloadsEnd = (bytes?: Uint8Array): void => {
  if (bytes) {
    fake.autonomi.download.mockResolvedValue({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "image/jpeg",
      size: bytes.length,
    });
  } else {
    fake.autonomi.download.mockRejectedValue(
      osError("unreachable", "Could not reach the network")
    );
  }
};

describe("autoTube's settings in its pack", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: undefined,
      matchMedia: undefined,
      ResizeObserver: undefined,
    });
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:null/frame"),
      revokeObjectURL: jest.fn(),
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: jest.fn(),
      play: jest.fn(() => Promise.resolve()),
    });
    Object.assign(HTMLCanvasElement.prototype, {
      getContext: jest.fn(() => ({
        drawImage: jest.fn(),
        getImageData: (
          _x: number,
          _y: number,
          width: number,
          height: number
        ) => {
          const luma =
            mockCanvas.lumas.length > 1
              ? (mockCanvas.lumas.shift() ?? 0)
              : mockCanvas.lumas[0];

          return {
            data: new Uint8ClampedArray(width * height * 4).fill(luma),
          };
        },
      })),
      toDataURL: jest.fn(() => FRAME),
    });

    // eslint-disable-next-line typescript/no-deprecated
    const createElement = document.createElement.bind(document);

    jest
      .spyOn(document, "createElement")
      .mockImplementation((tag: string, options?: ElementCreationOptions) => {
        const element = createElement(tag, options);

        if (element instanceof HTMLVideoElement) madeVideos.push(element);

        return element;
      });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    act(() => loadSettings());
    forgetChosenFiles();
    resetBackgroundSlot();
    fake = installFakeOs();
    downloads.length = 0;
    frames.length = 0;
    madeVideos.length = 0;
    mockCanvas.lumas = [128];
    Object.assign(globalThis, {
      createImageBitmap: jest.fn(() =>
        Promise.resolve({ close: jest.fn(), height: 360, width: 640 })
      ),
    });
    fake.autonomi.frame.mockImplementation(
      (address, options = {}) =>
        new Promise<AutonomiFrame>((resolve, reject) => {
          frames.push({ address, options, reject, resolve });
          options.signal?.addEventListener(
            "abort",
            () => reject(osError("cancelled", "The request was cancelled")),
            { once: true }
          );
        })
    );
    fake.autonomi.download.mockImplementation(
      (address, options = {}) =>
        new Promise<AutonomiFile>((resolve, reject) => {
          downloads.push({ address, options, reject, resolve });
          options.signal?.addEventListener(
            "abort",
            () => reject(osError("cancelled", "The request was cancelled")),
            { once: true }
          );
        })
    );
  });

  afterEach(async () => {
    if (mounted) {
      act(() => root.unmount());
      mounted = false;
    }
    container.remove();
    removeFakeOs();
    await settle();
  });

  it("has its sections: Appearance, Playback, Library, Catalogs, Data and About", async () => {
    await openSettings();

    expect(
      [...container.querySelectorAll(".settings-section h2")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual([
      "Appearance",
      "Playback",
      "Library",
      "Catalogs",
      "Data",
      "About",
    ]);
  });

  describe("appearance", () => {
    it("chooses the theme: System, Light or Dark", async () => {
      await openSettings();

      const choices = [...container.querySelectorAll("[role=radio]")].map(
        (choice) =>
          `${choice.textContent ?? ""}${choice.getAttribute("aria-checked") === "true" ? "*" : ""}`
      );

      await click(button("Dark"));

      expect(choices).toStrictEqual(["System*", "Light", "Dark"]);
      expect(getSettings().autoTubeTheme).toBe("dark");
      expect(query("[data-theme]")?.dataset.theme).toBe("dark");
    });
  });

  describe("playback", () => {
    it("has Autoplay next and Remember where I stopped, both on at first, as switches of their settings", async () => {
      await openSettings();

      const before = [
        switchOf("Autoplay next").getAttribute("aria-checked"),
        switchOf("Remember where I stopped").getAttribute("aria-checked"),
      ];

      await click(switchOf("Autoplay next"));
      await click(switchOf("Remember where I stopped"));

      expect(before).toStrictEqual(["true", "true"]);
      expect([
        getSettings().autoTubeAutoplay,
        getSettings().autoTubeHistory,
      ]).toStrictEqual([false, false]);
      expect(row("Autoplay next").querySelector(".help")?.textContent).toBe(
        "Plays the next video of a playlist when one ends."
      );
    });

    it("has Thumbnails from playback, on at first, as a switch of its setting, saying it uses no network", async () => {
      await openSettings();

      const before = switchOf("Thumbnails from playback").getAttribute(
        "aria-checked"
      );

      await click(switchOf("Thumbnails from playback"));

      expect([
        before,
        switchOf("Thumbnails from playback").getAttribute("aria-checked"),
      ]).toStrictEqual(["true", "false"]);
      expect([
        getSettings().autoTubeThumbnailsFromPlayback,
        getSettings().autoTubeCardFrames,
      ]).toStrictEqual([false, false]);
      expect(
        row("Thumbnails from playback").querySelector(".help")?.textContent
      ).toBe(THUMBNAILS_HELP);
      expect(THUMBNAILS_HELP).toBe(
        "A video with no thumbnail gets the frame it shows a tenth of the way in, taken as it plays. Uses no network."
      );
    });

    it("has Thumbnails for cards, off for a profile that never set it, as a switch of its setting, saying what it costs in words, its numbers in one place", async () => {
      await openSettings();

      const before = switchOf("Thumbnails for cards").getAttribute(
        "aria-checked"
      );

      await click(switchOf("Thumbnails for cards"));

      expect([
        before,
        switchOf("Thumbnails for cards").getAttribute("aria-checked"),
      ]).toStrictEqual(["false", "true"]);
      expect([
        getSettings().autoTubeCardFrames,
        getSettings().autoTubeThumbnailsFromPlayback,
      ]).toStrictEqual([true, true]);
      expect(
        row("Thumbnails for cards").querySelector(".help")?.textContent
      ).toBe(
        `Reads about one or two records of each video, around its middle (roughly ${CARD_FRAME_COST_MB.low}–${CARD_FRAME_COST_MB.high} MB on the network per video). Off: cards without a thumbnail stay plain until you make thumbnails.`
      );
      expect(CARD_FRAME_COST_MB).toStrictEqual({ high: 25, low: 20 });
    });

    it("keeps Thumbnails for cards as a profile set it: on stays on, off stays off", async () => {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeCardFrames: true })
      );
      act(() => loadSettings());
      await openSettings();

      const on = switchOf("Thumbnails for cards").getAttribute("aria-checked");

      act(() => root.unmount());
      mounted = false;
      container.remove();
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeCardFrames: false })
      );
      act(() => loadSettings());
      await openSettings();

      expect([
        on,
        switchOf("Thumbnails for cards").getAttribute("aria-checked"),
      ]).toStrictEqual(["true", "false"]);
    });

    it("sets the volume a video starts at", async () => {
      await openSettings();
      await setValue(input("Default volume"), "40");

      expect(getSettings().autoTubeVolume).toBe(40);
      expect(
        row("Default volume").querySelector(".slider-value")?.textContent
      ).toBe("40%");
    });
  });

  describe("the library", () => {
    it("saves the catalog's title, and leaves it with none once it is emptied", async () => {
      await openSettings();

      const before = input("Title of the catalog").value;

      await setValue(input("Title of the catalog"), "  Lisbon trip ");
      await click(row("Title").querySelector("button") as HTMLButtonElement);

      const saved = writtenCatalog().title;
      const note = row("Title").querySelector(".help")?.textContent;

      await setValue(input("Title of the catalog"), "");
      await click(row("Title").querySelector("button") as HTMLButtonElement);

      expect([before, saved, note]).toStrictEqual([
        (JSON.parse(SHIPPED) as { title: string }).title,
        "Lisbon trip",
        "Title saved.",
      ]);
      expect("title" in writtenCatalog()).toBe(false);
      expect(input("Title of the catalog").placeholder).toBe("No title");
    });

    it("makes a new catalog of a title, empty, saved where the user chooses in the OS's dialog, and uses it from then on", async () => {
      await openSettings();
      await setValue(input("Title of a new catalog"), "Lisbon trip");
      await click(button("Create"));

      const [saved] = requestsOf("pick.save") as {
        bytes: ArrayBuffer;
        name: string;
        type: string;
      }[];

      expect([saved.name, saved.type]).toStrictEqual([
        "Lisbon trip.json",
        "application/json",
      ]);
      expect(JSON.parse(savedText("Lisbon trip.json"))).toStrictEqual({
        playlists: [],
        title: "Lisbon trip",
        version: 1,
        videos: [],
      });
      expect(catalogRow()).toStrictEqual([
        "Lisbon trip.json",
        "0 videos, 0 playlists",
        undefined,
      ]);
      expect(input("Title of the catalog").value).toBe("Lisbon trip");
    });

    it("names a new catalog's file after its title as a file may be named, the title kept as typed", async () => {
      await openSettings();
      await setValue(input("Title of a new catalog"), ".Trip/2026: Lisbon?");
      await click(button("Create"));

      expect((requestsOf("pick.save")[0] as { name: string }).name).toBe(
        "Trip_2026_ Lisbon_.json"
      );
      expect(input("Title of the catalog").value).toBe(".Trip/2026: Lisbon?");
    });

    it("makes nothing, and goes on with the catalog it has, when the OS's dialog is cancelled", async () => {
      // eslint-disable-next-line unicorn/no-null
      fake.saveAs.push(null);
      await openSettings();
      await setValue(input("Title of a new catalog"), "Lisbon trip");
      await click(button("Create"));

      expect(catalogRow()).toStrictEqual([
        NAME,
        "14 videos, 4 playlists",
        undefined,
      ]);
      expect(input("Title of a new catalog").value).toBe("Lisbon trip");
    });

    it("shows the catalog file, with how many videos and playlists it has, and no Reset to default", async () => {
      await openSettings();

      expect(catalogRow()).toStrictEqual([
        NAME,
        "14 videos, 4 playlists",
        undefined,
      ]);
      expect(hasButton("Reset to default")).toBe(false);
    });

    it("uses another catalog chosen in the OS's dialog", async () => {
      fake.picks.push(fake.addFile("Talks.json", TALKS));
      await openSettings();
      await click(button("Choose…"));

      expect(requestsOf("pick.open")).toStrictEqual([{ types: [".json"] }]);
      expect(catalogRow()).toStrictEqual([
        "Talks.json",
        "2 videos, 0 playlists",
        undefined,
      ]);
    });

    it("says why the OS's dialog gave no catalog", async () => {
      fake.failNext.set(
        "pick.open",
        osError("denied", "pick.open needs a recent user gesture")
      );
      await openSettings();
      await click(button("Choose…"));

      expect(catalogRow()[2]).toBe(
        "The catalog could not be opened: pick.open needs a recent user gesture."
      );
    });

    it("loads a catalog from an address only once its size is said and agreed to, then saves it where the user chooses after a click of its own, and uses it", async () => {
      await askToLoad();

      const asked = [query(".confirm p")?.textContent, downloads.length];

      await click(button("Download"));
      await arrives(new TextEncoder().encode(TALKS));

      const downloaded = [
        query(".confirm p")?.textContent,
        downloads[0].options,
      ];

      await click(button("Save…"));

      expect(asked).toStrictEqual([
        loadQuestionText("AutoTube-abababab.json", 1234),
        0,
      ]);
      expect(downloaded).toStrictEqual([
        SAVE_LOADED_TEXT,
        { maxBytes: 16 * 1024 ** 2 },
      ]);
      expect(
        (requestsOf("pick.save") as { name: string }[]).map(({ name }) => name)
      ).toStrictEqual(["AutoTube-abababab.json"]);
      expect(catalogRow()).toStrictEqual([
        "AutoTube-abababab.json",
        "2 videos, 0 playlists",
        undefined,
      ]);
    });

    it("uses the catalog it saved as one AutoTube made: a length learned as a video plays is written to it at once, not held", async () => {
      await askToLoad();
      await click(button("Download"));
      await arrives(new TextEncoder().encode(TALKS));
      await click(button("Save…"));
      await click(button("Home"));
      await click(
        container.querySelector("[role=link][aria-label=One]") as HTMLElement
      );
      await arrives(MP4);

      const page = container.querySelector("video") as HTMLVideoElement;

      jest.useFakeTimers();
      act(() => {
        Object.defineProperty(page, "duration", {
          configurable: true,
          value: 200,
          writable: true,
        });
        page.dispatchEvent(new Event("loadedmetadata"));
        jest.advanceTimersByTime(DURATION_WRITE_MS);
      });
      jest.useRealTimers();
      await settle();

      expect(
        (
          JSON.parse(savedText("AutoTube-abababab.json")) as {
            videos: { duration?: number }[];
          }
        ).videos[0].duration
      ).toBe(200);
      expect(heldEntries()).toStrictEqual([]);
    });

    it("follows a lasting address when the OS resolves pointers: the size and the file read where it leads, the file named after the address typed", async () => {
      const target = "cd".repeat(32);

      fake.pointersOffered = true;
      fake.autonomi.pointer.resolve.mockResolvedValueOnce({ address: target });
      await askToLoad();
      await click(button("Download"));
      await arrives(new TextEncoder().encode(TALKS));
      await click(button("Save…"));

      expect(requestsOf("autonomi.pointer.resolve")).toStrictEqual([
        { address: ADDRESS },
      ]);
      expect(fake.autonomi.head.mock.calls[0][0]).toBe(target);
      expect(downloads[0].address).toBe(target);
      expect(catalogRow()[0]).toBe("AutoTube-abababab.json");
    });

    it.each([
      ["no pointer is at the address", true],
      ["the OS resolves no pointers", false],
    ])("reads a plain address as it is when %s", async (_when, offered) => {
      fake.pointersOffered = offered;
      await askToLoad();

      expect(fake.autonomi.pointer.resolve).toHaveBeenCalledTimes(
        offered ? 1 : 0
      );
      expect(fake.autonomi.head.mock.calls[0][0]).toBe(ADDRESS);
      expect(query(".confirm p")?.textContent).toBe(
        loadQuestionText("AutoTube-abababab.json", 1234)
      );
    });

    it("downloads nothing when Cancel is pressed at the size", async () => {
      await askToLoad();
      await click(button("Cancel"));

      expect(fake.autonomi.download).not.toHaveBeenCalled();
      expect(query(".confirm")).toBeNull();
    });

    it("refuses a file over 16 MB by its size, without downloading it", async () => {
      await askToLoad(16 * 1024 ** 2 + 1);

      expect(query(".settings-section [role=status]")?.textContent).toBe(
        TOO_LARGE_FILE_TEXT
      );
      expect(fake.autonomi.download).not.toHaveBeenCalled();
    });

    it("keeps nothing of a file that is not a catalog, and goes on with the one it has", async () => {
      await askToLoad();
      await click(button("Download"));
      await arrives(new TextEncoder().encode('{"version":2}'));

      expect(query(".settings-section [role=status]")?.textContent).toBe(
        NOT_A_CATALOG_FILE_TEXT(
          "The catalog is not of version 1, the version AutoTube reads."
        )
      );
      expect(requestsOf("pick.save")).toHaveLength(0);
      expect(catalogRow()[0]).toBe(NAME);
    });

    it("says why the OS read nothing at the address", async () => {
      fake.autonomi.head.mockRejectedValueOnce(
        osError(
          "not-found",
          "The file could not be found on the Autonomi network"
        )
      );
      await openSettings();
      await setValue(input("Address of a catalog"), ADDRESS);
      await click(button("Load…"));

      expect(query(".settings-section [role=status]")?.textContent).toBe(
        "The file could not be found on the Autonomi network."
      );
    });

    it("says when reading from the network is switched off for AutoTube", async () => {
      fake.autonomi.head.mockRejectedValueOnce(
        osError("denied", 'autonomi.head needs the "autonomi.read" permission')
      );
      await openSettings();
      await setValue(input("Address of a catalog"), ADDRESS);
      await click(button("Load…"));

      expect(query(".settings-section [role=status]")?.textContent).toBe(
        READ_DENIED_TEXT
      );
    });

    it("says why in the OS's own sentence under Connections set to None", async () => {
      fake.autonomi.head.mockRejectedValueOnce(
        osError("denied", AUTONOMI_OFF_TEXT)
      );
      await openSettings();
      await setValue(input("Address of a catalog"), ADDRESS);
      await click(button("Load…"));

      expect(query(".settings-section [role=status]")?.textContent).toBe(
        AUTONOMI_OFF_TEXT
      );
    });

    it("reads the file again with Reload", async () => {
      await openSettings();

      const file = fake.files.get(catalogHandle);

      if (!file) throw new Error("No catalog");

      fake.files.set(catalogHandle, {
        ...file,
        bytes: new TextEncoder().encode(TALKS),
        modified: file.modified + 1000,
      });
      await click(button("Reload"));

      expect(row("Catalog file").querySelector(".help")?.textContent).toBe(
        "2 videos, 0 playlists"
      );
    });

    it("exports a copy of the file as it is, where the user chooses in the OS's dialog", async () => {
      fake.saveAs.push("mine.json");
      await openSettings();
      await click(button("Export…"));

      const [saved] = requestsOf("pick.save") as {
        bytes: ArrayBuffer;
        name: string;
      }[];

      expect(saved.name).toBe(NAME);
      expect(savedText("mine.json")).toBe(SHIPPED);
      expect(row("Export a copy…").querySelector(".help")?.textContent).toBe(
        "Saved a copy as mine.json."
      );
    });
  });

  describe("data", () => {
    const WATCHED = JSON.stringify({
      positions: { "address:aa": { at: 1, position: 30 } },
      version: 1,
      watched: [{ at: 1, key: "address:aa" }],
    });

    it("clears the watch history once the OS has asked, and agreed", async () => {
      window.localStorage.setItem(WATCH_STATE_KEY, WATCHED);
      await openSettings();
      await click(button("Clear watch history…"));

      expect(requestsOf("dialog.confirm")).toStrictEqual([
        { message: CLEAR_HISTORY_QUESTION },
      ]);
      expect(
        JSON.parse(window.localStorage.getItem(WATCH_STATE_KEY) ?? "")
      ).toStrictEqual({ positions: {}, version: 1, watched: [] });
      expect(row("Watch history").querySelector(".value")?.textContent).toBe(
        "0 watched, 0 places kept"
      );
    });

    it("keeps the watch history when the OS's question is answered no", async () => {
      window.localStorage.setItem(WATCH_STATE_KEY, WATCHED);
      fake.confirmAnswer = false;
      await openSettings();
      await click(button("Clear watch history…"));

      expect(window.localStorage.getItem(WATCH_STATE_KEY)).toBe(WATCHED);
      expect(row("Watch history").querySelector(".value")?.textContent).toBe(
        "1 watched, 1 place kept"
      );
    });

    it("shows the thumbnail cache's size, and clears it once the OS has asked", async () => {
      keepPicture("1".repeat(64), new Uint8Array(100), "image/jpeg");
      keepPicture("2".repeat(64), new Uint8Array(200), "image/png");
      await openSettings();

      const size = row("Thumbnail cache").querySelector(".value")?.textContent;

      await click(button("Clear cache…"));

      expect(size).toBe(`2 pictures, ${getFormattedSize(300)}`);
      expect(requestsOf("dialog.confirm")).toStrictEqual([
        { message: clearCacheQuestion(2, 300) },
      ]);
      expect(cacheSize()).toStrictEqual({ bytes: 0, count: 0 });
      expect(row("Thumbnail cache").querySelector(".value")?.textContent).toBe(
        `0 pictures, ${getFormattedSize(0)}`
      );
    });

    it("keeps the thumbnail cache when the OS's question is answered no", async () => {
      keepPicture("1".repeat(64), new Uint8Array(100), "image/jpeg");
      fake.confirmAnswer = false;
      await openSettings();
      await click(button("Clear cache…"));

      expect(cacheSize()).toStrictEqual({ bytes: 100, count: 1 });
    });
  });

  describe("thumbnails on Autonomi", () => {
    it("downloads them only when asked, keeping those that are pictures", async () => {
      await openSettings(withThumbnails(2));

      const before = downloads.length;

      await click(button("Load thumbnails"));
      await arrives(JPEG);
      await arrives(fileOf("255044462d312e370a25e2e3cfd30a"));

      expect(before).toBe(0);
      expect(downloads.map(({ options }) => options.maxBytes)).toStrictEqual([
        2 * 1024 ** 2,
        2 * 1024 ** 2,
      ]);
      expect(cacheSize().count).toBe(1);
      expect(picturesHelp()).toBe("Loaded 1 of 2; 1 could not be.");
    });

    it("downloads at most 100 a click, then Load more downloads the rest", async () => {
      downloadsEnd(JPEG);
      await openSettings(withThumbnails(PICTURES_AT_ONCE + 20));
      await click(button("Load thumbnails"));

      const first = [fake.autonomi.download.mock.calls.length, picturesHelp()];

      await click(button("Load more"));

      expect(first).toStrictEqual([100, "Loaded 100 of 100."]);
      expect(fake.autonomi.download).toHaveBeenCalledTimes(120);
      expect(picturesValue()).toBe("0 not downloaded");
    });

    it("stops with Cancel: the download under way cancelled, none more asked for", async () => {
      await openSettings(withThumbnails(5));
      await click(button("Load thumbnails"));
      await arrives(JPEG);

      const loading = picturesHelp();

      await click(button("Cancel"));

      expect(loading).toBe(loadingPicturesText(1, 5));
      expect([
        downloads[1]?.options.signal?.aborted,
        downloads.length,
      ]).toStrictEqual([true, 2]);
      expect(picturesHelp()).toBe(stoppedPicturesText(1, 5));
      expect(button("Load more").disabled).toBe(false);
    });

    it.each([
      ["comes whole as it is stopped", "resolve"],
      ["is cancelled", "reject"],
    ])(
      "keeps and counts nothing of a download that %s, and asks for no other",
      async (_how, end) => {
        const controller = new AbortController();

        fake.autonomi.download.mockImplementationOnce(() => {
          controller.abort();

          return end === "resolve"
            ? Promise.resolve({
                bytes: new Uint8Array(JPEG).buffer,
                contentType: "image/jpeg",
                size: JPEG.length,
              })
            : Promise.reject(osError("cancelled", "cancelled"));
        });

        await expect(
          loadPictures(["3".repeat(64), "4".repeat(64)], {
            signal: controller.signal,
          })
        ).resolves.toStrictEqual({ failed: 0, loaded: 0 });
        expect(cacheSize().count).toBe(0);
        expect(fake.autonomi.download).toHaveBeenCalledTimes(1);
      }
    );

    it("stops when Settings is left", async () => {
      await openSettings(withThumbnails(5));
      await click(button("Load thumbnails"));
      await click(button("Home"));

      expect(downloads[0]?.options.signal?.aborted).toBe(true);
      expect(downloads).toHaveLength(1);
    });

    it("goes on past the ones that could not be loaded: Load more tries the next ones, not the same again", async () => {
      downloadsEnd();
      await openSettings(withThumbnails(PICTURES_AT_ONCE + 50));
      await click(button("Load thumbnails"));
      await click(button("Load more"));

      expect(downloadedFrom()).toStrictEqual(
        Array.from({ length: PICTURES_AT_ONCE + 50 }, (_, index) =>
          thumbnailAt(index + 1)
        )
      );
      expect(picturesHelp()).toBe("Loaded 0 of 50; 50 could not be.");
      expect(button("Load thumbnails").disabled).toBe(true);
      expect(hasButton("Retry failed")).toBe(true);
    });

    it("tries again with Retry failed, once some could not be loaded, keeping those that come (missing again, they are tried as any other)", async () => {
      downloadsEnd();
      await openSettings(withThumbnails(3));

      const before = hasButton("Retry failed");

      await click(button("Load thumbnails"));
      downloadsEnd(JPEG);
      await click(button("Retry failed"));

      const retried = [downloadedFrom(3), picturesValue()];

      await click(button("Clear cache…"));

      expect(before).toBe(false);
      expect(retried).toStrictEqual([
        [1, 2, 3].map(thumbnailAt),
        "0 not downloaded",
      ]);
      expect(hasButton("Retry failed")).toBe(false);
      expect(button("Load more").disabled).toBe(false);
    });

    it("keeps the ones that could not be loaded aside while the window is open, Settings left and opened again", async () => {
      downloadsEnd();
      await openSettings(withThumbnails(PICTURES_AT_ONCE + 5));
      await click(button("Load thumbnails"));
      await click(button("Home"));
      await click(button("Settings"));

      const reopened = hasButton("Retry failed");

      await click(button("Load thumbnails"));

      expect(reopened).toBe(true);
      expect(downloadedFrom(PICTURES_AT_ONCE)).toStrictEqual(
        [101, 102, 103, 104, 105].map(thumbnailAt)
      );
    });

    it("sets aside again, a Retry failed stopped, the ones it did not get to", async () => {
      downloadsEnd();
      await openSettings(withThumbnails(3));
      await click(button("Load thumbnails"));
      fake.autonomi.download.mockImplementation(
        (address, options = {}) =>
          new Promise<AutonomiFile>((resolve, reject) => {
            downloads.push({ address, options, reject, resolve });
            options.signal?.addEventListener(
              "abort",
              () => reject(osError("cancelled", "The request was cancelled")),
              { once: true }
            );
          })
      );
      await click(button("Retry failed"));
      await arrives(JPEG);
      await click(button("Cancel"));

      expect(picturesValue()).toBe("2 not downloaded");
      expect(button("Load thumbnails").disabled).toBe(true);
      expect(hasButton("Retry failed")).toBe(true);
    });
  });

  describe("make thumbnails", () => {
    it("makes the frames of the videos with none, 12 at a time, each its middle frame read by the OS, nothing downloaded, saying how far it has got, with Cancel", async () => {
      await openSettings(
        catalogText(Array.from({ length: 14 }, (_, index) => bare(index + 1)))
      );
      await click(button("Make thumbnails"));
      await frameRead();

      const after = framesRow().querySelector(".help")?.textContent;

      await click(within(framesRow(), "Cancel"));

      expect([FRAMES_AT_ONCE, after]).toStrictEqual([
        12,
        makingFramesText(1, 12),
      ]);
      expect(framesRow().querySelector(".help")?.textContent).toBe(
        stoppedFramesText(1, 12)
      );
      expect(framesRow().querySelector(".value")?.textContent).toBe(
        "13 without a thumbnail"
      );
      expect([
        frames.map(({ address, options }) => [
          address,
          options.at,
          options.signal?.aborted,
        ]),
        downloads,
      ]).toStrictEqual([
        [
          [addressOf(1), AUTONOMI_FRAME_AT, false],
          [addressOf(2), AUTONOMI_FRAME_AT, true],
        ],
        [],
      ]);
      expect(
        (writtenCatalog().videos as { thumbnail?: string }[])[0].thumbnail
      ).toBe(FRAME);
    });

    it("stops as Settings is left: the frame under way too, and none after it", async () => {
      await openSettings(catalogText([bare(1), bare(2)]));
      await click(button("Make thumbnails"));
      await click(button("Home"));

      expect(frames).toHaveLength(1);
      expect(frames[0].options.signal?.aborted).toBe(true);
    });

    it("makes the rest with Make more, Thumbnails for cards off as at first, leaving out a video none could be made of", async () => {
      const cardFrames = getSettings().autoTubeCardFrames;

      await openSettings(
        catalogText(Array.from({ length: 14 }, (_, index) => bare(index + 1)))
      );
      await click(button("Make thumbnails"));
      act(() =>
        frames[0].reject(
          osError(
            "failed",
            "No frame could be decoded from the file at that address"
          )
        )
      );
      await settle();

      for (let made = 1; made < FRAMES_AT_ONCE; made += 1) {
        // eslint-disable-next-line no-await-in-loop
        await frameRead();
      }

      const ended = framesRow().querySelector(".help")?.textContent;

      await click(button("Make more"));
      await frameRead();
      await frameRead();

      expect([cardFrames, ended]).toStrictEqual([
        false,
        "Made 11 of 12; 1 could not be.",
      ]);
      expect(framesAsked()).toStrictEqual(
        Array.from({ length: 14 }, (_, index) => addressOf(index + 1))
      );
      expect(framesRow().querySelector(".value")?.textContent).toBe(
        "1 without a thumbnail"
      );
      expect(within(framesRow(), "Make thumbnails").disabled).toBe(true);
    });

    it("makes one frame for the entries of one video, each listed at its address", async () => {
      await openSettings(
        catalogText([bare(1), bare(2, { source: { address: addressOf(1) } })])
      );

      const counted = framesRow().querySelector(".value")?.textContent;

      await click(button("Make thumbnails"));
      await frameRead();

      expect(counted).toBe("1 without a thumbnail");
      expect(frames).toHaveLength(1);
      expect(writtenCatalog().videos).toMatchObject([
        { thumbnail: FRAME },
        { thumbnail: FRAME },
      ]);
    });

    it("asks the OS for the frame of a video larger than AutoTube plays, by its size in the catalog: the OS streams it, nothing is downloaded", async () => {
      await openSettings(
        catalogText([bare(1, { size: MAX_VIDEO_BYTES + 1 }), bare(2)])
      );
      await click(button("Make thumbnails"));
      await frameRead();
      await frameRead();

      expect([framesAsked(), downloads]).toStrictEqual([
        [addressOf(1), addressOf(2)],
        [],
      ]);
      expect(framesRow().querySelector(".help")?.textContent).toBe(
        "Made 2 of 2."
      );
    });

    it("reads no video file of the OS not chosen in the window, never asking for it", async () => {
      await openSettings(
        catalogText([
          bare(1, { source: { path: "/Users/Public/Videos/clip.mp4" } }),
        ])
      );
      await click(button("Make thumbnails"));

      expect([
        requestsOf("pick.open").length,
        requestsOf("fs.read").length,
      ]).toStrictEqual([0, 0]);
      expect(framesRow().querySelector(".help")?.textContent).toBe(
        "Made 0 of 1; 1 could not be."
      );
    });

    it("reads a video file of the OS chosen in the window through its handle at 10 %, muted, passing a black frame by for the one 2 s later, asking nothing of the network, and lets go of it at once", async () => {
      const picked = fake.addFile("clip.mp4", MP4);

      mockCanvas.lumas = [0, 128];
      fake.picks.push(picked);
      await openSettings(
        catalogText([
          bare(1, { source: { path: "/Users/Public/Videos/clip.mp4" } }),
        ])
      );
      await click(button("Home"));
      await click(
        container.querySelector(
          "[role=link][aria-label='Video 1']"
        ) as HTMLElement
      );
      await click(button("Choose clip.mp4…"));
      await click(button("Settings"));
      await click(button("Make thumbnails"));

      const element = frameElement();

      hasMetadata(element);
      await fire(element, "loadedmetadata");

      const first = [element.currentTime, element.muted];

      await fire(element, "seeked");

      const second = element.currentTime;

      await fire(element, "seeked");

      expect([first, second]).toStrictEqual([[20, true], 22]);
      expect(requestsOf("fs.read")).toStrictEqual([
        { handle: picked.handle },
        { handle: catalogHandle },
      ]);
      expect([downloads, frames]).toStrictEqual([[], []]);
      expect(writtenCatalog().videos).toMatchObject([
        { duration: 200, thumbnail: FRAME },
      ]);
      expect([
        element.hasAttribute("src"),
        jest.mocked(URL.revokeObjectURL).mock.calls.at(-1),
      ]).toStrictEqual([false, ["blob:null/frame"]]);
    });
  });

  it("says what AutoTube is and the catalog's version, opening no other app", async () => {
    await openSettings();

    expect(query(".about")?.textContent).toBe(
      "AboutAutoTubePlays videos stored on the Autonomi network.Catalog schema version 1"
    );
  });
});
