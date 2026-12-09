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
import {
  DOWNLOAD_CANCELLED_TEXT,
  NOT_SAVED_TEXT,
  PERMISSION_OFF_TEXT,
  SAVE_MAX_BYTES,
  savedText,
  tooLargeToSaveText,
} from "apps/autotube/download";
import { heldEntries } from "apps/autotube/held";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import type * as Media from "apps/autotube/media";
import {
  BUSY_TEXT,
  CANNOT_PLAY_TEXT,
  CONNECTING_TEXT,
  LOCATING_TEXT,
  MAX_VIDEO_BYTES,
  READ_DENIED_TEXT,
  startingText,
  TOO_LARGE_TO_PLAY_TEXT,
} from "apps/autotube/media";
import {
  type AutonomiFile,
  type AutonomiOptions,
  type FileDownloaded,
  type MediaEvent,
  type MediaFrame,
  type MediaRect,
  type MediaState,
  type Os,
  type OsLink,
  type OsMedia,
} from "apps/autotube/os";
import { loadSettings, SETTINGS_KEY } from "apps/autotube/settings";
import {
  chooseText,
  LOCAL_TOO_LARGE_TEXT,
  MEDIA_BUSY_TEXT,
  STOPPED_TEXT,
} from "apps/autotube/usePlayer";
import {
  BLACK_FRAME_TEXT,
  CLICK_FIRST_TEXT,
  clickFirstFromText,
  DURATION_WRITE_MS,
  LINK_COPIED_TEXT,
  linkNotCopiedText,
  NOT_LISTED_TITLE,
  OPEN_IN_BROWSER_LABEL,
  PLAY_LABEL,
  SHARE_LABEL,
  SHARE_LINK_COPIED_TEXT,
  TAP_FOR_SOUND_LABEL,
  THUMBNAIL_TOAST_MS,
} from "apps/autotube/VideoPage";
import { WATCH_STATE_KEY } from "apps/autotube/watchState";
import { AUTONOMI_OFF_TEXT } from "utils/connections";


type Pending = {
  address: string;
  options: AutonomiOptions & { maxBytes?: number };
  reject: (error: unknown) => void;
  resolve: (file: AutonomiFile) => void;
};

type DownloadFiles = NonNullable<Os["autonomi"]["downloadFiles"]>;

type OsDownload = {
  files: Parameters<DownloadFiles>[0];
  options: Parameters<DownloadFiles>[1];
  resolve: (files: FileDownloaded[]) => void;
};

const LEGO = "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const LEGO_TITLE = "LEGO (sample from try.autonomi.com)";
const SHIPPED = shippedVideosText();
const NAME = "AutoTube.json";
const FRAME = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD";
const MIB = 1024 ** 2;

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const PDF = fileOf("255044462d312e370a25e2e3cfd30a");

jest.mock<Partial<typeof Media>>("apps/autotube/media", () => {
  const actual = jest.requireActual<typeof Media>("apps/autotube/media");

  return {
    ...actual,
    unloadMedia: (element: HTMLMediaElement) => {
      actual.unloadMedia(element);
      Object.defineProperties(element, {
        currentTime: { configurable: true, value: 0, writable: true },
        duration: { configurable: true, value: Number.NaN, writable: true },
      });
    },
  };
});

const mockPlay = jest.fn(() => Promise.resolve());
const mockPause = jest.fn();
let objectUrls: number;
const revokedWhilePlaying: (string | undefined)[] = [];
const mockCreateObjectURL = jest.fn((_blob: Blob) => {
  objectUrls += 1;

  return `blob:null/${objectUrls}`;
});
const mockRevokeObjectURL = jest.fn((_url: string) => {
  revokedWhilePlaying.push(
    document.querySelector("video")?.getAttribute("src") ?? undefined
  );
});
const mockCanvas = {
  jpegAt: (_quality: number): string => FRAME,
  lumas: [128],
};
const mockGetImageData = jest.fn(
  (_x: number, _y: number, width: number, height: number) => {
    const luma =
      mockCanvas.lumas.length > 1
        ? (mockCanvas.lumas.shift() ?? 0)
        : mockCanvas.lumas[0];

    return { data: new Uint8ClampedArray(width * height * 4).fill(luma) };
  }
);
const mockGetContext = jest.fn(() => ({
  drawImage: jest.fn(),
  getImageData: mockGetImageData,
}));
const mockToDataURL = jest.fn((_type?: string, quality?: number) =>
  mockCanvas.jpegAt(quality ?? 1)
);

let fake: FakeOs;
const downloads: Pending[] = [];
let container: HTMLDivElement;
let root: Root;
let mounted: boolean;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 8; round += 1) {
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

const render = async (catalog = SHIPPED, link?: OsLink): Promise<void> => {
  fake.emit("launch", {
    file: fake.addFile(NAME, catalog),
    ...(link && {
      arguments:
        link.address === undefined ? [] : [`autonomi://${link.address}`],
      link,
    }),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
};

const closeWindow = (): void => {
  act(() => root.unmount());
  mounted = false;
};

const boxOf = (top: number, bottom: number): DOMRect =>
  ({
    bottom,
    height: bottom - top,
    left: 0,
    right: 640,
    top,
    width: 640,
  }) as DOMRect;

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

const card = (title: string): HTMLElement => {
  const match = [
    ...container.querySelectorAll<HTMLElement>("[role=link][data-video]"),
  ].find((element) => element.getAttribute("aria-label") === title);

  if (!match) throw new Error(`No card "${title}"`);

  return match;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const statusText = (): string | undefined =>
  query(".overlay [role=status]")?.textContent ?? undefined;

const videoElement = (): HTMLVideoElement => {
  const element = container.querySelector("video");

  if (!element) throw new Error("No video");

  return element;
};

const mediaState = (
  values: Partial<{
    currentTime: number;
    duration: number;
    ended: boolean;
    muted: boolean;
    paused: boolean;
    videoHeight: number;
    videoWidth: number;
    volume: number;
  }>
): void => {
  const element = videoElement();

  Object.entries(values).forEach(([name, value]) =>
    Object.defineProperty(element, name, {
      configurable: true,
      value,
      writable: true,
    })
  );
};

const fire = async (type: string): Promise<void> => {
  act(() => {
    videoElement().dispatchEvent(new Event(type));
  });
  await settle();
};

const playsTo = async (currentTime: number): Promise<void> => {
  mediaState({ currentTime });
  await fire("timeupdate");
};

const progress = async (
  phase: string,
  loaded?: number,
  total?: number
): Promise<void> => {
  act(() => downloads.at(-1)?.options.onProgress?.({ loaded, phase, total }));
  await settle();
};

const arrives = async (bytes: Uint8Array = MP4): Promise<void> => {
  const pending = downloads.at(-1);

  if (!pending) throw new Error("No download");

  act(() =>
    pending.resolve({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "video/mp4",
      size: bytes.length,
    })
  );
  await settle();
};

const openLego = async (catalog?: string): Promise<void> => {
  await render(catalog);
  await click(card(LEGO_TITLE));
};

const playLego = async (catalog?: string): Promise<void> => {
  await openLego(catalog);
  await arrives();
  mediaState({
    currentTime: 0,
    duration: Number.NaN,
    paused: false,
    volume: 1,
  });
  await fire("loadedmetadata");
  await fire("loadeddata");
};

const press = async (
  element: Element,
  key: string
): Promise<{ prevented: boolean }> => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
  });

  act(() => {
    element.dispatchEvent(event);
  });
  await settle();

  return { prevented: event.defaultPrevented };
};

const page = (): HTMLElement => {
  const element = query(".video-page");

  if (!element) throw new Error("No video page");

  return element;
};

const keepPlace = (position: number): void => {
  window.localStorage.setItem(
    WATCH_STATE_KEY,
    JSON.stringify({
      positions: { [`address:${LEGO}`]: { at: 1, position } },
      watched: [],
    })
  );
};

const catalogFile = (): {
  videos: { duration?: number; thumbnail?: unknown }[];
} => {
  const [handle] = fake.files.keys();

  return JSON.parse(fake.textOf(handle)) as {
    videos: { duration?: number; thumbnail?: unknown }[];
  };
};

const catalogWrites = (): number =>
  fake.requests.filter(({ method }) => method === "fs.write").length;

const afterTheDelay = (work: () => void): void => {
  jest.useFakeTimers();
  act(() => {
    work();
    jest.advanceTimersByTime(DURATION_WRITE_MS);
  });
  jest.useRealTimers();
};

const BARE = catalogText([
  { id: "v-lego", source: { address: LEGO }, title: LEGO_TITLE },
]);

const playSized = async (): Promise<void> => {
  await playLego(BARE);
  mediaState({ duration: 200, videoHeight: 720, videoWidth: 1280 });
  await fire("loadedmetadata");
};

const TAGGED = catalogText([
  {
    addedAt: "2026-10-01",
    id: "v-1",
    source: { address: "1".repeat(64) },
    tags: ["lego", "talk"],
    title: "One",
  },
  {
    addedAt: "2026-10-02",
    id: "v-2",
    source: { address: "2".repeat(64) },
    tags: ["other"],
    title: "Two",
  },
  {
    addedAt: "2026-10-05",
    id: "v-3",
    source: { address: "3".repeat(64) },
    tags: ["lego"],
    title: "Three",
  },
  {
    addedAt: "2026-10-04",
    id: "v-4",
    source: { address: "4".repeat(64) },
    tags: ["lego", "talk"],
    title: "Four",
  },
]);

const CLIP = catalogText([
  { source: { path: "/Users/Public/Videos/clip.mp4" }, title: "Clip" },
]);

const ok = (): Promise<{ ok: true }> => Promise.resolve({ ok: true });

const notAllowed = (): DOMException =>
  new DOMException("play() needs a click on the page first", "NotAllowedError");

const soundNeedsAClick = (): void => {
  mockPlay.mockImplementation(() => {
    if (videoElement().muted) return Promise.resolve();

    return Promise.reject(notAllowed());
  });
};

const drawsPictures = (): void => {
  Object.assign(globalThis, {
    createImageBitmap: jest.fn(() =>
      Promise.resolve({ close: jest.fn(), height: 360, width: 640 })
    ),
  });
};

describe("autoTube's video page in its pack", () => {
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
      createObjectURL: mockCreateObjectURL,
      revokeObjectURL: mockRevokeObjectURL,
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: mockPause,
      play: mockPlay,
    });
    Object.assign(HTMLCanvasElement.prototype, {
      getContext: mockGetContext,
      toDataURL: mockToDataURL,
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockPlay.mockResolvedValue(undefined);
    window.localStorage.clear();
    act(() => loadSettings());
    forgetChosenFiles();
    fake = installFakeOs();
    downloads.length = 0;
    objectUrls = 0;
    revokedWhilePlaying.length = 0;
    Object.assign(mockCanvas, { jpegAt: () => FRAME, lumas: [128] });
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
    if (mounted) closeWindow();
    container.remove();
    removeFakeOs();
    await settle();
  });

  describe("the player", () => {
    it("downloads the video whole through the OS, saying how far it has got with Stop, then plays it from memory", async () => {
      await openLego();

      const said = [statusText()];

      await progress("locating");
      said.push(statusText());
      await progress("downloading", 12.4 * MIB, 52.4 * MIB);
      said.push(statusText());
      await arrives();
      said.push(statusText());

      expect(said).toStrictEqual([
        "Connecting to the Autonomi network…",
        "Finding the file on the Autonomi network…",
        "Downloading 12 of 52 MB…",
        "Starting the video…",
      ]);
      expect(downloads[0]).toMatchObject({
        address: LEGO,
        options: { maxBytes: MAX_VIDEO_BYTES },
      });
      expect(videoElement().getAttribute("src")).toBe("blob:null/1");
      expect(mockCreateObjectURL).toHaveBeenCalledWith(
        expect.objectContaining({ size: MP4.length, type: "video/mp4" })
      );

      await fire("loadeddata");

      expect(query(".overlay")).toBeNull();
    });

    it("plays as it opens, at the volume of its setting", async () => {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeVolume: 40 })
      );
      act(() => loadSettings());
      await openLego();
      await arrives();

      expect(mockPlay).toHaveBeenCalledTimes(1);
      expect(videoElement().volume).toBeCloseTo(0.4);
    });

    it("stops the download with Stop, saying so, and Try again downloads it again", async () => {
      await openLego();
      await click(button("Stop"));

      const stopped = [statusText(), downloads[0].options.signal?.aborted];

      await click(button("Try again"));

      expect(stopped).toStrictEqual([STOPPED_TEXT, true]);
      expect(fake.autonomi.download).toHaveBeenCalledTimes(2);
      expect(statusText()).toBe("Connecting to the Autonomi network…");
    });

    it("plays nothing of a download that ends after Stop", async () => {
      await openLego();

      const [first] = downloads;

      await click(button("Stop"));
      act(() =>
        first.resolve({
          bytes: new Uint8Array(MP4).buffer,
          contentType: "video/mp4",
          size: MP4.length,
        })
      );
      await settle();

      expect(mockCreateObjectURL).not.toHaveBeenCalled();
      expect(videoElement().hasAttribute("src")).toBe(false);
    });

    it("plays nothing of a download the OS answers just as Stop is pressed", async () => {
      let late: ((file: AutonomiFile) => void) | undefined;

      fake.autonomi.download.mockImplementationOnce(
        () =>
          new Promise<AutonomiFile>((resolve) => {
            late = resolve;
          })
      );
      await openLego();
      await click(button("Stop"));
      act(() =>
        late?.({
          bytes: new Uint8Array(MP4).buffer,
          contentType: "video/mp4",
          size: MP4.length,
        })
      );
      await settle();

      expect(mockCreateObjectURL).not.toHaveBeenCalled();
      expect(statusText()).toBe(STOPPED_TEXT);
    });

    it("says why the video cannot be downloaded, in the OS's sentence, with Try again", async () => {
      await openLego();
      act(() =>
        downloads[0].reject(
          osError("unreachable", "The Autonomi network could not be reached")
        )
      );
      await settle();

      expect(statusText()).toBe("The Autonomi network could not be reached.");
      expect(button("Try again")).toBeDefined();
    });

    it("says when AutoTube downloads two files already, as the OS lets an app", async () => {
      await openLego();
      act(() => downloads[0].reject(osError("busy", "busy")));
      await settle();

      expect(statusText()).toBe(BUSY_TEXT);
    });

    it("says when reading from the network is switched off for AutoTube", async () => {
      await openLego();
      act(() =>
        downloads[0].reject(
          osError(
            "denied",
            'autonomi.download needs the "autonomi.read" permission'
          )
        )
      );
      await settle();

      expect(statusText()).toBe(READ_DENIED_TEXT);
    });

    it.each([
      [
        "its sentence for Connections set to None",
        AUTONOMI_OFF_TEXT,
        AUTONOMI_OFF_TEXT,
      ],
      [
        "that sentence as its client words it",
        AUTONOMI_OFF_TEXT.replace(/\.$/, ""),
        AUTONOMI_OFF_TEXT,
      ],
      ["no sentence", "denied", READ_DENIED_TEXT],
    ])(
      "says a refusal in the OS's own words where it gives some (%s), else in its own",
      async (_given, message, text) => {
        await openLego();
        act(() => downloads[0].reject(osError("denied", message)));
        await settle();

        expect(statusText()).toBe(text);
        expect(button("Try again")).toBeDefined();
      }
    );

    it("refuses a file that is not a video, keeping nothing of it", async () => {
      await openLego();
      await arrives(PDF);

      expect(statusText()).toBe(
        "The file at that address is a PDF document, not a video."
      );
      expect(mockCreateObjectURL).not.toHaveBeenCalled();
    });

    it("refuses a video over 256 MB, by the catalog's size, before anything is downloaded, with Open in Autonomi Browser", async () => {
      await openLego(
        catalogText([
          {
            id: "v-big",
            size: MAX_VIDEO_BYTES + 1,
            source: { address: LEGO },
            title: LEGO_TITLE,
          },
        ])
      );

      const refused = statusText();

      await click(button("Open in Autonomi Browser"));

      expect(refused).toBe(TOO_LARGE_TO_PLAY_TEXT);
      expect(TOO_LARGE_TO_PLAY_TEXT).toBe(
        "This video is larger than 256 MB: AutoTube cannot play it yet; open it in the Autonomi Browser."
      );
      expect(fake.autonomi.download).not.toHaveBeenCalled();
      expect(fake.links).toStrictEqual([`autonomi://${LEGO}`]);
    });

    it("refuses a video the network says is over 256 MB, with Open in Autonomi Browser", async () => {
      await openLego();
      act(() =>
        downloads[0].reject(
          osError("too-large", "The file is too large", 300 * MIB)
        )
      );
      await settle();

      expect(statusText()).toBe(TOO_LARGE_TO_PLAY_TEXT);
      expect(button("Open in Autonomi Browser")).toBeDefined();
    });

    it("says so when the browser cannot play it, letting it go", async () => {
      await playLego();
      await fire("error");

      expect(statusText()).toBe(CANNOT_PLAY_TEXT);
      expect(mockRevokeObjectURL).toHaveBeenCalledWith("blob:null/1");
    });

    it("lets go of the video when the page is left, the element emptied first", async () => {
      await playLego();
      await click(button("Back"));

      expect(mockRevokeObjectURL).toHaveBeenCalledTimes(1);
      expect(revokedWhilePlaying).toStrictEqual([undefined]);
    });

    it("cancels a download under way when the page is left, by Back or by Esc", async () => {
      await openLego();
      await click(button("Back"));
      await click(card(LEGO_TITLE));
      await press(page(), "Escape");

      expect(
        downloads.map(({ options }) => options.signal?.aborted)
      ).toStrictEqual([true, true]);
    });

    it("gives the page the focus back when the Stop that had it goes as the video starts", async () => {
      await openLego();
      act(() => button("Stop").focus());
      await arrives();
      await fire("loadeddata");

      expect(query(".overlay")).toBeNull();
      expect(document.activeElement).toBe(page());
    });

    it("lets go of the video when the window closes, and of one still downloading", async () => {
      await playLego();
      closeWindow();

      expect(mockRevokeObjectURL).toHaveBeenCalledTimes(1);

      await openLego();
      closeWindow();

      expect(downloads.at(-1)?.options.signal?.aborted).toBe(true);
    });
  });

  describe("a video file of the OS", () => {
    it("is played once the user has chosen it in the OS's dialog, which the page asks for by its name", async () => {
      await render(CLIP);
      await click(card("Clip"));

      const asked = statusText();

      fake.picks.push(fake.addFile("clip.mp4", MP4));
      await click(button("Choose clip.mp4…"));

      expect(asked).toBe(chooseText("clip.mp4"));
      expect(fake.requests).toContainEqual({
        method: "pick.open",
        params: { types: [".mp4"] },
      });
      expect(videoElement().getAttribute("src")).toBe("blob:null/1");
      expect(fake.requests.map(({ method }) => method)).toStrictEqual([
        "pick.open",
      ]);
    });

    it("is read through its handle when it is opened again in the window, with no dialog", async () => {
      await render(CLIP);
      await click(card("Clip"));
      fake.picks.push(fake.addFile("clip.mp4", MP4));
      await click(button("Choose clip.mp4…"));
      await click(button("Back"));
      await click(card("Clip"));

      expect(
        fake.requests.filter(({ method }) => method === "pick.open")
      ).toHaveLength(1);
      expect(fake.requests.at(-1)?.method).toBe("fs.read");
      expect(videoElement().getAttribute("src")).toBe("blob:null/2");
    });

    it("is refused when it is not a video, or larger than the OS hands a pack", async () => {
      await render(CLIP);
      await click(card("Clip"));
      fake.picks.push(fake.addFile("clip.mp4", PDF));
      await click(button("Choose clip.mp4…"));

      const notVideo = statusText();

      fake.failNext.set(
        "fs.read",
        osError("quota", "files over 1 GB cannot be read")
      );
      await click(button("Try again"));

      expect(notVideo).toBe("clip.mp4 is a PDF document, not a video.");
      expect(statusText()).toBe(LOCAL_TOO_LARGE_TEXT);
    });

    it("stays asked for when the dialog is cancelled, and says why when the OS refuses it", async () => {
      await render(CLIP);
      await click(card("Clip"));
      await click(button("Choose clip.mp4…"));

      const cancelled = statusText();

      fake.failNext.set(
        "pick.open",
        osError("denied", "pick.open needs a recent user gesture")
      );
      await click(button("Choose clip.mp4…"));

      expect(cancelled).toBe(chooseText("clip.mp4"));
      expect(statusText()).toBe(
        "The file could not be chosen: pick.open needs a recent user gesture."
      );
    });
  });

  describe("its length", () => {
    it("is held a little after it is known while the catalog the user opened is not written yet, and shown at once", async () => {
      await playLego(BARE);
      afterTheDelay(() => {
        mediaState({ duration: 123.45 });
        videoElement().dispatchEvent(new Event("loadedmetadata"));
      });
      await settle();
      await click(button("Back"));

      expect(heldEntries()).toMatchObject([
        { duration: 123.5, key: `address:${LEGO}` },
      ]);
      expect(catalogWrites()).toBe(0);
      expect(card(LEGO_TITLE).querySelector(".duration")?.textContent).toBe(
        "2:03"
      );
    });

    it("is written at once once the catalog has been written in the window (here by Set as thumbnail)", async () => {
      await playLego(BARE);
      mediaState({ duration: 200, videoHeight: 720, videoWidth: 1280 });
      await click(button("Set as thumbnail"));
      afterTheDelay(() => {
        videoElement().dispatchEvent(new Event("loadedmetadata"));
      });
      await settle();

      expect(catalogFile().videos[0]).toMatchObject({
        duration: 200,
        thumbnail: FRAME,
      });
      expect(heldEntries()).toStrictEqual([]);
    });

    it.each([
      ["longer than the catalog takes", 2e7],
      ["endless", Infinity],
    ])("is not kept when it is %s", async (_how, duration) => {
      await playLego(BARE);
      afterTheDelay(() => {
        mediaState({ duration });
        videoElement().dispatchEvent(new Event("loadedmetadata"));
      });
      await click(button("Back"));

      expect(heldEntries()).toStrictEqual([]);
    });

    it("is not kept on the first play of the LEGO video the OS ships: the catalog has it", async () => {
      await playLego();
      mediaState({ duration: 231.32 });
      await fire("loadedmetadata");
      await click(button("Back"));

      expect(heldEntries()).toStrictEqual([]);
      expect(catalogWrites()).toBe(0);
    });

    it("is given as the page is left, if it was not yet", async () => {
      await playLego(BARE);
      mediaState({ duration: 61 });
      await fire("loadedmetadata");
      await click(button("Back"));

      expect(heldEntries()).toMatchObject([{ duration: 61 }]);
    });
  });

  describe("its thumbnail, taken as it plays", () => {
    it("is the frame it shows once it is 10 % in, a JPEG of quality 0.8, given with its length a little later, asking nothing of the network", async () => {
      await playSized();
      await playsTo(19.9);

      const early = mockToDataURL.mock.calls.length;

      afterTheDelay(() => {
        mediaState({ currentTime: 20 });
        videoElement().dispatchEvent(new Event("timeupdate"));
      });
      await settle();

      expect(early).toBe(0);
      expect(mockToDataURL).toHaveBeenCalledWith("image/jpeg", 0.8);
      expect(heldEntries()).toMatchObject([
        { duration: 200, thumbnail: FRAME },
      ]);
      expect(fake.autonomi.download).toHaveBeenCalledTimes(1);
    });

    it("is never a black frame: another is tried 2 s of the video later", async () => {
      mockCanvas.lumas = [2, 128];
      await playSized();
      await playsTo(20);

      const afterBlack = heldEntries();

      await playsTo(21);
      afterTheDelay(() => {
        mediaState({ currentTime: 22 });
        videoElement().dispatchEvent(new Event("timeupdate"));
      });

      expect(afterBlack.some((entry) => "thumbnail" in entry)).toBe(false);
      expect(heldEntries()).toMatchObject([{ thumbnail: FRAME }]);
    });

    it("is not taken with the setting off", async () => {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeThumbnailsFromPlayback: false })
      );
      act(() => loadSettings());
      await playSized();
      afterTheDelay(() => {
        mediaState({ currentTime: 30 });
        videoElement().dispatchEvent(new Event("timeupdate"));
      });

      expect(mockToDataURL).not.toHaveBeenCalled();
    });

    it("leaves a thumbnail the entry has as it is", async () => {
      await playLego();
      mediaState({ duration: 231.34, videoHeight: 720, videoWidth: 1280 });
      await playsTo(30);

      expect(mockToDataURL).not.toHaveBeenCalled();
    });
  });

  describe("set as thumbnail", () => {
    it("takes the frame it shows now, written at once in place of its thumbnail, saying Thumbnail updated a while", async () => {
      await playLego();
      mediaState({ videoHeight: 720, videoWidth: 1280 });
      jest.useFakeTimers();
      await act(async () => {
        button("Set as thumbnail").click();
        await Promise.resolve();
      });
      jest.useRealTimers();
      await settle();

      const toast = query(".player .toast")?.textContent;

      expect(toast).toBe("Thumbnail updated");
      expect(catalogFile().videos[0].thumbnail).toBe(FRAME);
      expect(fake.appData.has(`${NAME}.bak`)).toBe(true);
      expect(THUMBNAIL_TOAST_MS).toBe(4000);
    });

    it("says why when the frame is black, writing nothing", async () => {
      mockCanvas.lumas = [1];
      await playLego();
      mediaState({ videoHeight: 720, videoWidth: 1280 });
      await click(button("Set as thumbnail"));

      expect(query(".note[role=alert]")?.textContent).toBe(BLACK_FRAME_TEXT);
      expect(catalogWrites()).toBe(0);
    });

    it("is off until the video shows a frame", async () => {
      await openLego();

      expect(button("Set as thumbnail").disabled).toBe(true);
      expect(NOT_LISTED_TITLE).toContain("catalog");
    });

    it("says the OS's Replace? kept the catalog as it was, writing nothing", async () => {
      fake.replaceAnswer = false;
      await playLego();
      mediaState({ videoHeight: 720, videoWidth: 1280 });
      await click(button("Set as thumbnail"));

      expect(query(".note[role=alert]")?.textContent).toMatch(
        /^The thumbnail was not saved: You kept the catalog as it was/
      );
      expect(catalogFile().videos[0].thumbnail).not.toBe(FRAME);
    });
  });

  describe("its keys", () => {
    it("play and pause with Space and K", async () => {
      await playLego();
      mediaState({ paused: true });
      await press(page(), " ");
      mediaState({ paused: false });
      await press(page(), "k");

      expect(mockPlay).toHaveBeenCalledTimes(2);
      expect(mockPause).toHaveBeenCalledTimes(1);
    });

    it("go back and on with J, L and the arrows, change the volume and mute", async () => {
      await playLego();
      mediaState({ currentTime: 30, muted: false, volume: 0.5 });
      await press(page(), "j");
      await press(page(), "ArrowRight");
      await press(page(), "ArrowUp");
      await press(page(), "m");

      expect(videoElement().currentTime).toBe(25);
      expect(videoElement().volume).toBeCloseTo(0.6);
      expect(videoElement().muted).toBe(true);
    });

    it("go no further than the page", async () => {
      await playLego();

      const heard = jest.fn();

      document.addEventListener("keydown", heard);
      await press(page(), "k");
      document.removeEventListener("keydown", heard);

      expect(heard).not.toHaveBeenCalled();
    });

    it("go back with Esc", async () => {
      await playLego();
      await press(page(), "Escape");

      expect(query(".video-page")).toBeNull();
    });

    it("leave Space on the focused video to its own controls, and a button its own Space", async () => {
      await playLego();

      const onVideo = await press(videoElement(), " ");
      const onButton = await press(button("Download"), " ");

      expect([onVideo.prevented, onButton.prevented]).toStrictEqual([
        false,
        false,
      ]);
      expect(mockPlay.mock.calls.length + mockPause.mock.calls.length).toBe(1);
    });
  });

  describe("full screen", () => {
    it("has no button of its own: the player's own control shows the video full screen", async () => {
      await playLego();

      expect(
        [...container.querySelectorAll("button")].map(
          ({ textContent }) => textContent
        )
      ).not.toContain("Full screen");
    });

    it("asks the element's own full screen with F for a video the page plays itself (the bootstrap has the OS fill the screen with the window)", async () => {
      const { requestFullscreen: before } = HTMLMediaElement.prototype;
      const requestFullscreen = jest.fn(() => Promise.resolve());

      Object.assign(HTMLMediaElement.prototype, { requestFullscreen });
      try {
        await playLego();
        await press(page(), "f");
      } finally {
        Object.assign(HTMLMediaElement.prototype, {
          requestFullscreen: before,
        });
      }

      expect(requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it("gives the screen back with a second F, and when the page is left, once the OS has filled it with the window", async () => {
      const { requestFullscreen: before } = HTMLMediaElement.prototype;
      const requestFullscreen = jest.fn(() => Promise.resolve());
      const exitFullscreen = jest.fn(() => Promise.resolve());

      Object.assign(HTMLMediaElement.prototype, { requestFullscreen });
      Object.assign(document, { exitFullscreen });
      try {
        await playLego();
        await press(page(), "f");
        act(() => fake.emit("fullscreen", { on: true }));
        await press(page(), "f");
        act(() => fake.emit("fullscreen", { on: false }));
        await press(page(), "f");
        act(() => fake.emit("fullscreen", { on: true }));
        await click(button("Back"));
      } finally {
        Object.assign(HTMLMediaElement.prototype, {
          requestFullscreen: before,
        });
        Reflect.deleteProperty(document, "exitFullscreen");
      }

      expect(requestFullscreen).toHaveBeenCalledTimes(2);
      expect(exitFullscreen).toHaveBeenCalledTimes(2);
      expect(query(".video-page")).toBeNull();
    });

    it("fills the window with the player while the OS shows it full screen, and Esc gives the screen back before it leaves the page", async () => {
      const exitFullscreen = jest.fn(() => Promise.resolve());

      Object.assign(document, { exitFullscreen });
      try {
        await playLego();
        act(() => fake.emit("fullscreen", { on: true }));

        expect(query(".video-page")?.dataset.filled).toBe("true");

        await press(page(), "Escape");

        expect(exitFullscreen).toHaveBeenCalledTimes(1);

        act(() => fake.emit("fullscreen", { on: false }));

        expect(query(".video-page")?.dataset.filled).toBeUndefined();
      } finally {
        Reflect.deleteProperty(document, "exitFullscreen");
      }
    });

    it("goes back with Esc", async () => {
      await playLego();
      await press(page(), "Escape");

      expect(query(".video-page")).toBeNull();
    });
  });

  describe("where it was stopped", () => {
    it("is kept every 5 s while it plays, and as the page is left, in the app's storage", async () => {
      await playLego();
      mediaState({ duration: 231.34 });
      await fire("loadedmetadata");
      await playsTo(42);
      await click(button("Back"));

      const kept = JSON.parse(
        window.localStorage.getItem(WATCH_STATE_KEY) ?? "{}"
      ) as {
        positions: Record<string, { position: number }>;
        watched: { key: string }[];
      };

      expect(kept.positions[`address:${LEGO}`].position).toBe(42);
      expect(kept.watched[0].key).toBe(`address:${LEGO}`);
    });

    it("is gone back to as the video opens, saying so; Start over goes to its start", async () => {
      await playLego();
      mediaState({ duration: 231.34 });
      await fire("loadedmetadata");
      await playsTo(42);
      await click(button("Back"));
      await click(card(LEGO_TITLE));
      await arrives();
      mediaState({ currentTime: 0, duration: 231.34 });
      await fire("loadedmetadata");

      const resumed = [
        videoElement().currentTime,
        query(".toast")?.textContent,
      ];

      await click(button("Start over"));

      expect(resumed).toStrictEqual([42, "Resumed from 0:42·Start over"]);
      expect(videoElement().currentTime).toBe(0);
    });

    it("is not gone back to for a video a link opens that says where to start: it starts there by itself, nothing said of the link while it starts", async () => {
      keepPlace(42);
      await render(SHIPPED, { address: LEGO, start: 90 });

      const starting = statusText();

      await arrives();
      mediaState({ currentTime: 0, duration: 231.34 });
      await fire("loadedmetadata");

      expect(starting).toBe(CONNECTING_TEXT);
      expect(videoElement().currentTime).toBe(90);
      expect(query(".toast")).toBeNull();
    });

    it("is gone back to for a video a link opens that says no start, as it starts by itself", async () => {
      keepPlace(42);
      await render(SHIPPED, { address: LEGO });
      await arrives();
      mediaState({ currentTime: 0, duration: 231.34 });
      await fire("loadedmetadata");

      expect(videoElement().currentTime).toBe(42);
      expect(query(".toast")?.textContent).toBe("Resumed from 0:42·Start over");
    });

    it("is passed over for a start a link gives past the video's end", async () => {
      await render(SHIPPED, { address: LEGO, start: 300 });
      await arrives();
      mediaState({ currentTime: 0, duration: 231.34 });
      await fire("loadedmetadata");

      expect(videoElement().currentTime).toBe(0);
    });

    it("is neither kept nor gone back to while the setting is off", async () => {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeHistory: false })
      );
      act(() => loadSettings());
      await playLego();
      mediaState({ duration: 231.34 });
      await fire("loadedmetadata");
      await playsTo(42);
      await click(button("Back"));

      expect(window.localStorage.getItem(WATCH_STATE_KEY)).toBeNull();
    });

    it("puts the video in Continue watching on the home page, with how far it was watched", async () => {
      await playLego();
      mediaState({ duration: 200 });
      await fire("loadedmetadata");
      await playsTo(50);
      await click(button("Back"));

      expect(query(".shelf .progress-fill")?.getAttribute("style")).toContain(
        "width: 25%"
      );
    });
  });

  describe("opened by a link", () => {
    it("starts by itself, with its sound where the browser allows it", async () => {
      await render(SHIPPED, { address: LEGO });

      const asked = downloads.map(({ address }) => address);

      await arrives();
      await fire("loadeddata");

      expect(asked).toStrictEqual([LEGO]);
      expect(mockPlay).toHaveBeenCalledTimes(1);
      expect([videoElement().muted, statusText()]).toStrictEqual([
        false,
        undefined,
      ]);
      expect(query(".toast.sound")).toBeNull();
    });

    it("starts muted where the browser refuses its sound without a click on the page, Tap for sound over the player giving it back", async () => {
      soundNeedsAClick();
      await render(SHIPPED, { address: LEGO });
      await arrives();
      await fire("loadeddata");

      const muted = [
        videoElement().muted,
        mockPlay.mock.calls.length,
        query(".player .toast.sound")?.textContent,
      ];

      await click(button(TAP_FOR_SOUND_LABEL));

      expect(muted).toStrictEqual([true, 2, TAP_FOR_SOUND_LABEL]);
      expect(videoElement().muted).toBe(false);
      expect(query(".toast.sound")).toBeNull();
    });

    it("says Tap for sound no more once its sound comes back otherwise (M)", async () => {
      soundNeedsAClick();
      await render(SHIPPED, { address: LEGO });
      await arrives();
      await fire("loadeddata");
      await press(page(), "m");

      expect(videoElement().muted).toBe(false);
      expect(query(".toast.sound")).toBeNull();
    });

    it.each([
      ["", undefined, CLICK_FIRST_TEXT],
      [", from where the link starts it", 30, clickFirstFromText(30)],
    ])(
      "waits for Play where the browser refuses even a muted start, saying it asks for a click first%s",
      async (_case, start, text) => {
        mockPlay.mockRejectedValue(notAllowed());
        await render(SHIPPED, {
          address: LEGO,
          ...(start !== undefined && { start }),
        });
        await arrives();
        mediaState({ currentTime: 0, duration: 231.34 });
        await fire("loadedmetadata");
        await fire("loadeddata");

        const waiting = [
          statusText(),
          videoElement().muted,
          videoElement().currentTime,
        ];

        mockPlay.mockResolvedValue(undefined);
        await click(button(PLAY_LABEL));

        expect(waiting).toStrictEqual([text, false, start ?? 0]);
        expect(mockPlay).toHaveBeenCalledTimes(3);
        expect(query(".overlay")).toBeNull();
      }
    );

    it("leaves a video opened from its card as before where the browser refuses it: paused, its own controls there, never muted by itself", async () => {
      mockPlay.mockRejectedValue(notAllowed());
      await openLego();
      await arrives();

      expect([
        statusText(),
        videoElement().muted,
        mockPlay.mock.calls.length,
      ]).toStrictEqual([undefined, false, 1]);
      expect(query(".toast.sound")).toBeNull();
    });
  });

  describe("up next", () => {
    it("lists the videos sharing its tags first, the most shared first, then the latest", async () => {
      await render(TAGGED);
      await click(card("One"));

      expect(
        [...container.querySelectorAll(".up-next .row-title")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual(["Four", "Three", "Two"]);
    });

    it("only suggests them for a video opened from Home: none plays when it ends, autoplay on", async () => {
      await render(TAGGED);
      await click(card("One"));
      await arrives();
      await fire("loadeddata");
      await fire("ended");

      expect(query(".watch-title")?.textContent).toBe("One");
    });

    it("has no column when nothing else can play: the page takes its whole width", async () => {
      await render(BARE);
      await click(card(LEGO_TITLE));

      expect(page().dataset.alone).toBe("true");
      expect(query(".up-next")).toBeNull();
    });
  });

  describe("its actions", () => {
    it("copy its address, Share beside it, and no Open in Autonomi Browser among them", async () => {
      await playLego();
      await click(button("Copy address"));

      const labels = [...page().querySelectorAll(".watch-actions button")].map(
        ({ textContent }) => textContent
      );

      expect(fake.copied).toStrictEqual([LEGO]);
      expect(labels).toStrictEqual([
        "Add to playlist",
        "Set as thumbnail",
        SHARE_LABEL,
        "Copied",
        "Download",
      ]);
      expect(labels).not.toContain(OPEN_IN_BROWSER_LABEL);
    });

    it("share it by copying the link the OS makes for it, with its title and no start, saying so", async () => {
      const url = `/autonomi-os/?app=autotube&address=${LEGO}`;

      fake.shareOffered = true;
      fake.share.link.mockResolvedValue({ url });
      await playLego();
      mediaState({ duration: 231.34 });
      await playsTo(83.6);
      await click(button(SHARE_LABEL));

      expect(fake.share.link.mock.calls).toStrictEqual([
        [{ address: LEGO, title: LEGO_TITLE }],
      ]);
      expect(fake.copied).toStrictEqual([url]);
      expect(page().querySelector(".note[role=status]")?.textContent).toBe(
        LINK_COPIED_TEXT
      );
      expect(fake.share.open).not.toHaveBeenCalled();
    });

    it("share it by copying its autonomi:// link on an older OS, which makes no links", async () => {
      await playLego();
      await click(button(SHARE_LABEL));

      expect(fake.copied).toStrictEqual([`autonomi://${LEGO}`]);
      expect(page().querySelector(".note[role=status]")?.textContent).toBe(
        SHARE_LINK_COPIED_TEXT
      );
    });

    it("offer no Share for a video file of the OS, which has no address", async () => {
      fake.shareOffered = true;
      await render(CLIP);
      await click(card("Clip"));

      expect(
        [...page().querySelectorAll(".watch-actions button")].map(
          ({ textContent }) => textContent
        )
      ).not.toContain(SHARE_LABEL);
    });

    it.each([
      [
        "the OS makes no link of it",
        osError("bad-request", "That is not an Autonomi address"),
        (refusal: Error): void => {
          fake.share.link.mockRejectedValueOnce(refusal);
        },
      ],
      [
        "the clipboard is refused",
        osError("denied", "Copying needs a click in the app"),
        (refusal: Error): void => {
          fake.failNext.set("clipboard.write", refusal);
        },
      ],
    ])(
      "say why its link could not be copied (%s)",
      async (_case, refusal, refuse) => {
        fake.shareOffered = true;
        refuse(refusal);
        await playLego();
        await click(button(SHARE_LABEL));

        expect(page().querySelector(".note[role=alert]")?.textContent).toBe(
          linkNotCopiedText(refusal)
        );
        expect(fake.copied).toStrictEqual([]);
      }
    );

    it("save the video it played to Downloads through the OS, under its title, downloading nothing again", async () => {
      await playLego();
      await click(button("Download"));

      expect(fake.downloads).toStrictEqual([
        { bytes: MP4, name: `${LEGO_TITLE}.mp4`, type: "video/mp4" },
      ]);
      expect(query(".download-state [role=status]")?.textContent).toBe(
        savedText(`${LEGO_TITLE}.mp4`)
      );
      expect(fake.autonomi.download).toHaveBeenCalledTimes(1);
    });

    it("download one not played yet first, saying how far it has got, with Cancel", async () => {
      await openLego(BARE);
      await click(button("Stop"));
      await click(button("Download"));
      await progress("downloading", 3 * MIB, 8 * MIB);

      const said = query(".download-state [role=status]")?.textContent;
      const [, saving] = downloads;

      await click(button("Cancel"));

      expect(said).toBe("Downloading 3 of 8 MB…");
      expect(saving.options).toMatchObject({ maxBytes: SAVE_MAX_BYTES });
      expect(saving.options.signal?.aborted).toBe(true);
      expect(query(".download-state [role=status]")?.textContent).toBe(
        "The download was cancelled."
      );
    });

    it("save a video of 52 MB not played yet, downloaded first: the OS takes up to 1 GB, its bytes moved", async () => {
      await openLego();
      await click(button("Stop"));
      await click(button("Download"));
      await arrives();

      expect(fake.downloads).toStrictEqual([
        { bytes: MP4, name: `${LEGO_TITLE}.mp4`, type: "video/mp4" },
      ]);
      expect(SAVE_MAX_BYTES).toBe(1_000_000_000);
    });

    it("stop a download under way when its page is left", async () => {
      await openLego(BARE);
      await click(button("Stop"));
      await click(button("Download"));
      await click(button("Back"));

      expect(downloads[1].options.signal?.aborted).toBe(true);
    });

    it("save nothing of a video over the 1 GB an app can hand the OS, saying so, with Open in Autonomi Browser", async () => {
      const size = 1_200_000_000;

      await openLego(
        catalogText([
          {
            contentType: "video/mp4",
            size,
            source: { address: LEGO },
            title: LEGO_TITLE,
          },
        ])
      );
      await click(button("Download"));

      const refused = query(".download-state [role=status]")?.textContent;

      await click(
        container.querySelector(".download-state button") as HTMLElement
      );

      expect(refused).toBe(tooLargeToSaveText(size));
      expect(fake.downloads).toStrictEqual([]);
      expect(fake.links).toStrictEqual([`autonomi://${LEGO}`]);
    });

    it("say why the OS refused the download in its own sentence under Connections set to None", async () => {
      await openLego(BARE);
      await click(button("Stop"));
      await click(button("Download"));
      act(() => downloads[1].reject(osError("denied", AUTONOMI_OFF_TEXT)));
      await settle();

      expect(query(".download-state [role=status]")?.textContent).toBe(
        AUTONOMI_OFF_TEXT
      );
      expect(fake.downloads).toStrictEqual([]);
    });

    it("say so when a permission it needs is switched off", async () => {
      fake.failNext.set(
        "download.save",
        osError("denied", 'download.save needs the "downloads" permission')
      );
      await playLego(BARE);
      await click(button("Download"));

      expect(query(".download-state [role=status]")?.textContent).toBe(
        PERMISSION_OFF_TEXT
      );
    });

    it("have the OS download one not played yet and save it on this computer where it does so (downloadFiles), under its title and type, saying how far it is; leaving the page does not stop it", async () => {
      const asked: OsDownload[] = [];
      const downloadFiles = jest.fn<
        ReturnType<DownloadFiles>,
        Parameters<DownloadFiles>
      >(
        (files, options) =>
          new Promise((resolve) => {
            asked.push({
              files,
              options,
              resolve: (results) => resolve({ files: results }),
            });
          })
      );

      fake.autonomi.downloadFiles = downloadFiles;
      await openLego();
      await click(button("Stop"));
      await click(button("Download"));

      const [{ files, options }] = asked;

      act(() =>
        options.onProgress?.({
          loaded: 3 * MIB,
          phase: "downloading",
          total: 8 * MIB,
        })
      );
      await settle();

      const said = query(".download-state [role=status]")?.textContent;

      await click(button("Back"));

      expect([files, options.to]).toStrictEqual([
        [{ address: LEGO, name: `${LEGO_TITLE}.mp4` }],
        "computer",
      ]);
      expect(said).toBe("Downloading 3 of 8 MB…");
      expect(options.signal?.aborted).toBe(false);
      expect(downloads).toHaveLength(1);
      expect(fake.downloads).toStrictEqual([]);
    });

    it("say how a download the OS ran ended: saved under the name it gave, or cancelled", async () => {
      const ends: FileDownloaded[] = [
        { name: `${LEGO_TITLE} (1).mp4`, size: 4000 },
        {
          failure: {
            code: "cancelled",
            message: "Cancelled before it was downloaded.",
          },
        },
      ];

      const downloadFiles = jest.fn<
        ReturnType<DownloadFiles>,
        Parameters<DownloadFiles>
      >(() => Promise.resolve({ files: [ends.shift() as FileDownloaded] }));

      fake.autonomi.downloadFiles = downloadFiles;
      await openLego();
      await click(button("Stop"));
      await click(button("Download"));

      const saved = query(".download-state [role=status]")?.textContent;

      await click(button("Download"));

      expect([
        saved,
        query(".download-state [role=status]")?.textContent,
      ]).toStrictEqual([
        savedText(`${LEGO_TITLE} (1).mp4`),
        DOWNLOAD_CANCELLED_TEXT,
      ]);
    });

    it("say so when the user does not save it at the OS's question", async () => {
      fake.downloadAnswer = false;
      await playLego(BARE);
      await click(button("Download"));

      expect(query(".download-state [role=status]")?.textContent).toBe(
        NOT_SAVED_TEXT
      );
    });

    it("show a tag's videos on the home page", async () => {
      await render(TAGGED);
      await click(card("One"));
      await click(button("talk"));

      expect(
        [...container.querySelectorAll(".card-title")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual(["Four", "One"]);
    });
  });

  describe("played by the OS", () => {
    type FakeMedia = {
      closed: boolean;
      emit: (name: string, change?: Partial<MediaState>) => Promise<void>;
      frame: jest.Mock<Promise<MediaFrame>, [unknown]>;
      fullscreens: (boolean | undefined)[];
      media: OsMedia;
      pauses: number;
      placed: (MediaRect | null)[];
      playAnswer: "muted" | boolean;
      plays: number;
      seeks: number[];
      settings: Record<string, unknown>[];
      state: MediaState;
    };

    const PICTURE = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const fakeMedia = (): FakeMedia => {
      const handlers = new Set<(event: MediaEvent) => void>();
      const remote: FakeMedia = {
        closed: false,
        emit: async (name, change = {}) => {
          remote.state = { ...remote.state, ...change };
          act(() => {
            handlers.forEach((handler) =>
              handler({
                id: "m1",
                name,
                state: remote.state,
                type: "media.event",
              })
            );
          });
          await settle();
        },
        frame: jest.fn((_options: unknown) =>
          Promise.resolve({
            bytes: PICTURE.buffer,
            contentType: "image/jpeg",
            height: 360,
            width: 640,
          })
        ),
        fullscreens: [],
        media: undefined as unknown as OsMedia,
        pauses: 0,
        placed: [],
        playAnswer: true,
        plays: 0,
        seeks: [],
        settings: [],
        state: {
          buffered: 0,
          currentTime: 0,
          duration: Number.NaN,
          ended: false,
          fullscreen: false,
          muted: false,
          paused: true,
          rate: 1,
          videoHeight: 0,
          videoWidth: 0,
          volume: 1,
        },
      };

      remote.media = {
        close: () => {
          remote.closed = true;

          return ok();
        },
        frame: (options) => remote.frame(options),
        fullscreen: (on) => {
          remote.fullscreens.push(on);
          remote.state = {
            ...remote.state,
            fullscreen: on ?? !remote.state.fullscreen,
          };

          return Promise.resolve({ fullscreen: remote.state.fullscreen });
        },
        id: "m1",
        kind: "video",
        mime: "video/mp4",
        on: (handler) => {
          handlers.add(handler);

          return () => handlers.delete(handler);
        },
        pause: () => {
          remote.pauses += 1;
          remote.state = { ...remote.state, paused: true };

          return ok();
        },
        place: (rect) => {
          remote.placed.push(rect);

          return ok();
        },
        play: () => {
          remote.plays += 1;

          const playing =
            remote.playAnswer === "muted"
              ? remote.state.muted
              : remote.playAnswer;

          if (playing) remote.state = { ...remote.state, paused: false };

          return Promise.resolve({ playing });
        },
        seek: (time) => {
          remote.seeks.push(time);
          remote.state = { ...remote.state, currentTime: time };

          return ok();
        },
        set: (values) => {
          remote.settings.push(values);
          remote.state = { ...remote.state, ...values };

          return ok();
        },
        size: 8000,
        state: () => Promise.resolve(remote.state),
        streamed: true,
      };

      return remote;
    };

    const byOs = (): FakeMedia => {
      const remote = fakeMedia();

      fake.media.open.mockResolvedValue(remote.media);

      return remote;
    };

    afterEach(() => {
      Object.assign(globalThis, { createImageBitmap: undefined });
    });

    it("is played by the OS where the OS plays for a pack: opened through os.media, the OS's element over the player once it shows a frame, nothing downloaded", async () => {
      const remote = byOs();

      await openLego();

      const starting = statusText();

      await remote.emit("loadedmetadata", { duration: 120 });
      await remote.emit("loadeddata", { videoHeight: 720, videoWidth: 1280 });

      expect([
        fake.media.open.mock.calls.map(([address]) => address),
        starting,
        statusText(),
        remote.plays,
      ]).toStrictEqual([[LEGO], startingText(), undefined, 1]);
      expect(remote.placed).toStrictEqual([
        { height: 0, width: 0, x: 0, y: 0 },
      ]);
      expect(
        remote.settings.map((values) => Object.keys(values)[0])
      ).toStrictEqual(["muted", "volume"]);
      expect(fake.autonomi.download).not.toHaveBeenCalled();
      expect(query(".player-notes")).toBeNull();
    });

    it("says how far the OS has got as it opens, with Stop, which cancels the open", async () => {
      const remote = fakeMedia();
      let held: AutonomiOptions | undefined;

      fake.media.open.mockImplementation(
        (_address, options) =>
          new Promise<OsMedia>((_resolve, reject) => {
            held = options;
            options?.signal?.addEventListener(
              "abort",
              () => reject(osError("cancelled", "The request was cancelled")),
              { once: true }
            );
          })
      );
      await openLego();

      const connecting = statusText();

      act(() => held?.onProgress?.({ phase: "locating" }));
      await settle();

      const locating = statusText();

      act(() =>
        held?.onProgress?.({
          loaded: 12.4 * MIB,
          phase: "downloading",
          total: 52.4 * MIB,
        })
      );
      await settle();

      const downloading = statusText();

      await click(button("Stop"));

      expect([connecting, locating, downloading]).toStrictEqual([
        CONNECTING_TEXT,
        LOCATING_TEXT,
        "Downloading 12 of 52 MB…",
      ]);
      expect(held?.signal?.aborted).toBe(true);
      expect(statusText()).toBe(STOPPED_TEXT);
      expect(remote.plays).toBe(0);
    });

    it("downloads the video as before where the OS does not play for a pack", async () => {
      await playLego();

      expect(fake.media.open).toHaveBeenCalledTimes(1);
      expect(fake.autonomi.download).toHaveBeenCalledTimes(1);
      expect(statusText()).toBeUndefined();
    });

    it("starts where it was stopped, through the OS, saying so under the player; Start over goes to its start", async () => {
      const first = byOs();

      await openLego();
      await first.emit("loadedmetadata", { duration: 231.34 });
      await first.emit("loadeddata");
      await first.emit("timeupdate", { currentTime: 42 });
      await click(button("Back"));

      const lastPlace = first.placed.at(-1);
      const again = byOs();

      await click(card(LEGO_TITLE));
      await again.emit("loadedmetadata", { duration: 231.34 });
      await again.emit("loadeddata");

      const resumed = [
        [...again.seeks],
        query(".player .toast")?.textContent,
        query(".player-notes .toast")?.textContent,
      ];

      await click(button("Start over"));

      expect(first.closed).toBe(true);
      expect(lastPlace).toBeNull();
      expect(resumed).toStrictEqual([
        [42],
        undefined,
        "Resumed from 0:42·Start over",
      ]);
      expect(again.seeks).toStrictEqual([42, 0]);
    });

    it("plays and pauses with Space and K through the OS, seeks with J and the arrows, and changes its sound", async () => {
      const remote = byOs();

      await openLego();
      await remote.emit("loadeddata");
      await press(page(), "k");
      await remote.emit("pause");
      await press(page(), " ");
      await remote.emit("timeupdate", { currentTime: 30 });
      await press(page(), "j");
      await press(page(), "ArrowRight");
      await press(page(), "ArrowUp");
      await press(page(), "m");

      expect([remote.plays, remote.pauses]).toStrictEqual([2, 1]);
      expect(remote.seeks).toStrictEqual([20, 25]);
      expect(remote.settings.slice(-2)).toStrictEqual([
        { volume: 1 },
        { muted: true },
      ]);
    });

    it("sets the thumbnail from the picture the OS gives of the frame its element shows, saying so under the player", async () => {
      const remote = byOs();

      drawsPictures();
      await openLego(BARE);
      await remote.emit("loadedmetadata", { duration: 200 });
      await remote.emit("loadeddata", { videoHeight: 720, videoWidth: 1280 });
      await click(button("Set as thumbnail"));

      expect(remote.frame).toHaveBeenCalledWith({ maxWidth: 640 });
      expect(query(".player-notes .toast")?.textContent).toBe(
        "Thumbnail updated"
      );
      expect(catalogFile().videos[0].thumbnail).toBe(FRAME);
    });

    it("takes a thumbnail as it plays from the OS's picture, once it is 10 % in, written as the page is left", async () => {
      const remote = byOs();

      drawsPictures();
      await openLego(BARE);
      await remote.emit("loadedmetadata", { duration: 200 });
      await remote.emit("loadeddata", { videoHeight: 720, videoWidth: 1280 });
      await remote.emit("timeupdate", { currentTime: 19.9 });

      const early = remote.frame.mock.calls.length;

      await remote.emit("timeupdate", { currentTime: 20 });
      await click(button("Back"));

      expect(early).toBe(0);
      expect(remote.frame).toHaveBeenCalledTimes(1);
      expect(heldEntries()).toMatchObject([
        { duration: 200, thumbnail: FRAME },
      ]);
    });

    it("lets the file go when the page is left, and when the window closes", async () => {
      const remote = byOs();

      await openLego();
      await remote.emit("loadeddata");
      await press(page(), "Escape");

      const lastPlace = remote.placed.at(-1);
      const again = byOs();

      await click(card(LEGO_TITLE));
      await again.emit("loadeddata");
      closeWindow();

      expect(lastPlace).toBeNull();
      expect(remote.closed).toBe(true);
      expect(again.closed).toBe(true);
    });

    it("hides the OS's element while the player is scrolled partly out of the page's box, lest it cover the top bar", async () => {
      const remote = byOs();

      await openLego();
      await remote.emit("loadeddata");

      const content = query(".content");
      const player = videoElement();
      const scrolled = (top: number): void => {
        jest
          .spyOn(player, "getBoundingClientRect")
          .mockReturnValue(boxOf(top, top + 360));
        act(() => {
          document.dispatchEvent(new Event("scroll"));
        });
      };

      if (!content) throw new Error("No .content");
      content.style.overflowY = "auto";
      for (
        let above = player.parentElement;
        above;
        above = above.parentElement
      ) {
        jest
          .spyOn(above, "getBoundingClientRect")
          .mockReturnValue(above === content ? boxOf(56, 700) : boxOf(0, 1000));
      }
      scrolled(20);

      const hidden = remote.placed.at(-1);

      scrolled(100);

      expect(hidden).toBeNull();
      expect(remote.placed.at(-1)).toStrictEqual({
        height: 360,
        width: 640,
        x: 0,
        y: 100,
      });
    });

    it("starts a video a link opens muted through the OS where the OS's page refuses its sound: muted by media.set, played again; Tap for sound, under the player, gives the sound back", async () => {
      const remote = byOs();

      remote.playAnswer = "muted";
      await render(SHIPPED, { address: LEGO });
      await remote.emit("loadedmetadata", { duration: 120 });
      await remote.emit("loadeddata", { videoHeight: 720, videoWidth: 1280 });

      const muted = [
        remote.settings.filter((values) => "muted" in values),
        remote.plays,
        remote.placed.length,
        query(".player-notes .toast.sound")?.textContent,
      ];

      await click(button(TAP_FOR_SOUND_LABEL));

      expect(muted).toStrictEqual([
        [{ muted: false }, { muted: true }],
        2,
        1,
        TAP_FOR_SOUND_LABEL,
      ]);
      expect(remote.settings.at(-1)).toStrictEqual({ muted: false });
      expect(query(".toast.sound")).toBeNull();
    });

    it("keeps the OS's element hidden, waiting for Play, where the OS's page refuses even a muted start of a video a link opens; Play shows it and plays", async () => {
      const remote = byOs();

      remote.playAnswer = false;
      await render(SHIPPED, { address: LEGO, start: 30 });
      await remote.emit("loadedmetadata", { duration: 120 });
      await remote.emit("loadeddata", { videoHeight: 720, videoWidth: 1280 });

      const waiting = [
        statusText(),
        [...remote.placed],
        remote.settings.filter((values) => "muted" in values),
        remote.seeks,
      ];

      remote.playAnswer = true;
      await click(button(PLAY_LABEL));

      expect(waiting).toStrictEqual([
        clickFirstFromText(30),
        [],
        [{ muted: false }, { muted: true }, { muted: false }],
        [30],
      ]);
      expect([remote.plays, remote.placed, statusText()]).toStrictEqual([
        3,
        [{ height: 0, width: 0, x: 0, y: 0 }],
        undefined,
      ]);
    });

    it("shows the OS's element paused, its controls there, when the browser wants a click on them", async () => {
      const remote = byOs();

      remote.playAnswer = false;
      await openLego();

      expect(statusText()).toBeUndefined();
      expect(remote.placed).toHaveLength(1);
      expect(remote.plays).toBe(1);
    });

    it("says why the OS cannot play it, in the OS's own words: too large, with Open in Autonomi Browser, or as many open as it may", async () => {
      fake.media.open.mockRejectedValueOnce(
        osError(
          "too-large",
          "The video at that address is larger than 8 GB, too large to play here",
          9e9
        )
      );
      await openLego();

      const tooLarge = statusText();

      await click(button(OPEN_IN_BROWSER_LABEL));
      await click(button("Back"));
      fake.media.open.mockRejectedValueOnce(
        osError(
          "busy",
          "an app may have at most 2 files from the Autonomi network open for playing at a time"
        )
      );
      await click(card(LEGO_TITLE));

      expect(tooLarge).toBe(
        "The video at that address is larger than 8 GB, too large to play here."
      );
      expect(fake.links).toStrictEqual([`autonomi://${LEGO}`]);
      expect(statusText()).toBe(MEDIA_BUSY_TEXT);
      expect(button("Try again")).toBeDefined();
      expect(fake.autonomi.download).not.toHaveBeenCalled();
    });

    it("shows the video full screen with F through the OS, and back with F, as the element's own control would", async () => {
      const remote = byOs();

      await openLego();
      await remote.emit("loadeddata");
      await press(page(), "f");
      await remote.emit("fullscreenchange", { fullscreen: true });
      await press(page(), "f");

      expect(remote.fullscreens).toStrictEqual([true, false]);
    });

    it("plays a video over 256 MB through the OS, which the page would not download", async () => {
      const remote = byOs();

      await openLego(
        catalogText([
          {
            id: "v-big",
            size: MAX_VIDEO_BYTES + 1,
            source: { address: LEGO },
            title: LEGO_TITLE,
          },
        ])
      );
      await remote.emit("loadeddata");

      expect(fake.media.open).toHaveBeenCalledTimes(1);
      expect(statusText()).toBeUndefined();
      expect(fake.autonomi.download).not.toHaveBeenCalled();
    });
  });
});
