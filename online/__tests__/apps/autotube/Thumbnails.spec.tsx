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
  PICTURE_TRIES,
  PICTURES_AT_A_TIME,
} from "apps/autotube/autoThumbnails";
import { resetBackgroundSlot } from "apps/autotube/backgroundSlot";
import { FRAMES_PER_OPEN } from "apps/autotube/frameMaker";
import { AUTONOMI_FRAME_AT } from "apps/autotube/frames";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import { MAX_VIDEO_BYTES } from "apps/autotube/media";
import {
  type AutonomiFile,
  type AutonomiFrame,
  type AutonomiOptions,
} from "apps/autotube/os";
import { MAX_PICTURE_DOWNLOAD } from "apps/autotube/pictures";
import { loadSettings, setSetting } from "apps/autotube/settings";
import { cachedPicture, keepPicture } from "apps/autotube/thumbnailCache";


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

const NAME = "AutoTube.json";
const FRAME = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD";
const SHIPPED = shippedVideosText();

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const JPEG = fileOf("ffd8ffe000104a46494600010100000100010000", 2000);
const PDF = fileOf("255044462d312e370a25e2e3cfd30a");

const mockCanvas = { lumas: [128] };
const madeVideos: HTMLVideoElement[] = [];
const observed = new Map<Element, IntersectionObserverCallback>();

class FakeIntersectionObserver {
  private readonly callback: IntersectionObserverCallback;

  public constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }

  public disconnect(): void {
    observed.forEach((callback, element) => {
      if (callback === this.callback) observed.delete(element);
    });
  }

  public observe(element: Element): void {
    observed.set(element, this.callback);
  }
}

let fake: FakeOs;
const downloads: PendingDownload[] = [];
const frames: PendingFrame[] = [];
const asks: string[] = [];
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

const addressOf = (n: number): string => n.toString(16).padStart(64, "0");

const picture = (n: number): string => n.toString(16).padStart(64, "a");

const video = (
  n: number,
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  addedAt: `2026-10-${String(30 - n).padStart(2, "0")}`,
  id: `v-${n}`,
  source: { address: addressOf(n) },
  thumbnail: { address: picture(n) },
  title: `Video ${n}`,
  ...fields,
});

const bare = (
  n: number,
  fields: Record<string, unknown> = {}
): Record<string, unknown> => video(n, { thumbnail: undefined, ...fields });

const render = async (catalog = SHIPPED): Promise<void> => {
  const file = fake.addFile(NAME, catalog);

  catalogHandle = file.handle;
  fake.emit("launch", { file });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
};

const button = (name: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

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

const card = (title: string): HTMLElement => {
  const match = [
    ...container.querySelectorAll<HTMLElement>("[role=link][data-video]"),
  ].find((element) => element.getAttribute("aria-label") === title);

  if (!match) throw new Error(`No card "${title}"`);

  return match;
};

const placeholderOf = (title: string): Element => {
  const placeholder = card(title).querySelector("[data-placeholder]");

  if (!placeholder) throw new Error(`No placeholder on "${title}"`);

  return placeholder;
};

const shownOn = (title: string): string | undefined =>
  card(title).querySelector("[data-placeholder]")
    ? "placeholder"
    : (card(title).querySelector("img")?.getAttribute("src") ?? undefined);

const comesIntoView = async (
  element: Element,
  inView = true
): Promise<void> => {
  act(() =>
    observed.get(element)?.(
      [
        {
          isIntersecting: inView,
          target: element,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver
    )
  );
  await settle();
};

const downloaded = (): string[] => downloads.map(({ address }) => address);

const downloadEnds = async (index: number, bytes = JPEG): Promise<void> => {
  act(() =>
    downloads[index].resolve({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "application/octet-stream",
      size: bytes.length,
    })
  );
  await settle();
};

const downloadFails = async (index: number): Promise<void> => {
  act(() =>
    downloads[index].reject(osError("not-found", "The file could not be found"))
  );
  await settle();
};

const jpegUrl = (bytes: Uint8Array): string =>
  `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;

const framesAsked = (): string[] => frames.map(({ address }) => address);

const osFrame = (): AutonomiFrame => ({
  bytes: new Uint8Array(JPEG).buffer,
  contentType: "image/jpeg",
  duration: 200,
  height: 360,
  width: 640,
});

const frameEnds = async (index: number): Promise<void> => {
  act(() => frames[index].resolve(osFrame()));
  await settle();
};

const frameFails = async (
  index: number,
  error = osError(
    "failed",
    "No frame could be decoded from the file at that address"
  )
): Promise<void> => {
  act(() => frames[index].reject(error));
  await settle();
};

const frameRead = async (): Promise<void> => frameEnds(frames.length - 1);

const written = (): Record<string, [unknown, unknown]> =>
  Object.fromEntries(
    (
      JSON.parse(fake.textOf(catalogHandle)) as {
        videos: { duration?: number; thumbnail?: unknown; title: string }[];
      }
    ).videos.map(({ duration, thumbnail, title }) => [
      title,
      [thumbnail, duration],
    ])
  );

const goTo = async (section: "Home" | "Settings"): Promise<void> => {
  const railButton = [...container.querySelectorAll("nav button")].find(
    ({ textContent }) => textContent === section
  );

  if (!railButton) throw new Error(`No rail button "${section}"`);

  await click(railButton);
};

describe("autoTube's thumbnails in its pack, as their cards are shown", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: FakeIntersectionObserver,
      matchMedia: undefined,
      ResizeObserver: undefined,
    });
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:null/video"),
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
    asks.length = 0;
    madeVideos.length = 0;
    mockCanvas.lumas = [128];
    Object.assign(globalThis, {
      createImageBitmap: jest.fn(() =>
        Promise.resolve({ close: jest.fn(), height: 720, width: 1280 })
      ),
    });
    fake.autonomi.download.mockImplementation(
      (address, options = {}) =>
        new Promise<AutonomiFile>((resolve, reject) => {
          asks.push(address);
          downloads.push({ address, options, reject, resolve });
          options.signal?.addEventListener(
            "abort",
            () => reject(osError("cancelled", "The request was cancelled")),
            { once: true }
          );
        })
    );
    fake.autonomi.frame.mockImplementation(
      (address, options = {}) =>
        new Promise<AutonomiFrame>((resolve, reject) => {
          asks.push(address);
          frames.push({ address, options, reject, resolve });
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
    observed.clear();
    await settle();
  });

  afterAll(() => {
    Object.assign(window, { IntersectionObserver: undefined });
  });

  describe("a picture at an Autonomi address", () => {
    it("is downloaded through the OS once its card comes into view, then shown from the cache", async () => {
      await render(catalogText([video(1)]));

      const before = downloaded();

      await comesIntoView(placeholderOf("Video 1"));

      const asked = downloads.map(({ address, options }) => [
        address,
        options.maxBytes,
      ]);

      await downloadEnds(0);

      expect(before).toStrictEqual([]);
      expect(asked).toStrictEqual([[picture(1), MAX_PICTURE_DOWNLOAD]]);
      expect(cachedPicture(picture(1))).toBe(jpegUrl(JPEG));
      expect(shownOn("Video 1")).toBe(jpegUrl(JPEG));
    });

    it("is downloaded one at a time, in the order the cards came into view, the next once one ends", async () => {
      await render(catalogText([video(1), video(2), video(3)]));
      await comesIntoView(placeholderOf("Video 3"));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));

      const first = downloaded();

      await downloadEnds(0);

      expect(PICTURES_AT_A_TIME).toBe(1);
      expect(first).toStrictEqual([picture(3)]);
      expect(downloaded()).toStrictEqual([picture(3), picture(1)]);
    });

    it("is not downloaded when its card leaves the view before its turn", async () => {
      await render(catalogText([video(1), video(2), video(3)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));
      await comesIntoView(placeholderOf("Video 2"), false);
      await comesIntoView(placeholderOf("Video 3"));
      await downloadEnds(0);
      await downloadEnds(1);

      expect(downloaded()).toStrictEqual([picture(1), picture(3)]);
      expect(shownOn("Video 2")).toBe("placeholder");
    });

    it("is tried once more when it could not be downloaded, then not again while the window is open: the placeholder stays", async () => {
      await render(catalogText([video(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await downloadFails(0);
      await downloadFails(1);
      await comesIntoView(placeholderOf("Video 1"), false);
      await comesIntoView(placeholderOf("Video 1"));

      expect(PICTURE_TRIES).toBe(2);
      expect(downloaded()).toStrictEqual([picture(1), picture(1)]);
      expect(shownOn("Video 1")).toBe("placeholder");
    });

    it("is tried the second time when its card is shown again, if it had left the view meanwhile", async () => {
      await render(catalogText([video(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 1"), false);
      await downloadFails(0);

      const once = downloaded();

      await comesIntoView(placeholderOf("Video 1"));
      await downloadEnds(1);

      expect(once).toStrictEqual([picture(1)]);
      expect(downloaded()).toStrictEqual([picture(1), picture(1)]);
      expect(shownOn("Video 1")).toBe(jpegUrl(JPEG));
    });

    it("is not kept when its bytes are no picture the window shows", async () => {
      await render(catalogText([video(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await downloadEnds(0, PDF);

      expect(cachedPicture(picture(1))).toBeUndefined();
      expect(downloaded()).toStrictEqual([picture(1), picture(1)]);
    });

    it("is drawn smaller first when it is larger than the cache keeps a picture", async () => {
      const large = fileOf("ffd8ffe000104a46494600010100000100010000", 300_000);

      await render(catalogText([video(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await downloadEnds(0, large);

      expect(globalThis.createImageBitmap).toHaveBeenCalledTimes(1);
      expect(cachedPicture(picture(1))).toBe(FRAME);
    });

    it("is not downloaded when it is in the cache by its turn (Settings loaded it, say), nor while no card shows it", async () => {
      await render(catalogText([video(1), video(2), video(3), video(4)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));
      await comesIntoView(placeholderOf("Video 3"));
      act(() => {
        keepPicture(picture(2), JPEG, "image/jpeg");
      });
      await downloadEnds(0);

      expect(downloaded()).toStrictEqual([picture(1), picture(3)]);
      expect(shownOn("Video 4")).toBe("placeholder");
    });

    it("is not downloaded again when the picture kept fails to show: its placeholder stays", async () => {
      keepPicture(picture(1), JPEG, "image/jpeg");
      await render(catalogText([video(1)]));
      act(() => {
        card("Video 1").querySelector("img")?.dispatchEvent(new Event("error"));
      });
      await settle();
      await comesIntoView(placeholderOf("Video 1"));

      expect(downloaded()).toStrictEqual([]);
      expect(shownOn("Video 1")).toBe("placeholder");
    });

    it("leaves the download under way when the window closes, and starts none", async () => {
      await render(catalogText([video(1), video(2)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));
      act(() => root.unmount());
      mounted = false;
      await settle();

      expect(
        downloads.map(({ options }) => options.signal?.aborted)
      ).toStrictEqual([true]);
      expect(downloaded()).toStrictEqual([picture(1)]);
    });

    it("leaves the OS's other download to a video opened: it is asked for at once", async () => {
      await render(catalogText([video(1), video(2)]));
      await comesIntoView(placeholderOf("Video 1"));
      await click(card("Video 2"));

      expect(
        downloads.map(({ address, options }) => [
          address,
          options.signal?.aborted,
        ])
      ).toStrictEqual([
        [picture(1), false],
        [addressOf(2), false],
      ]);
    });
  });

  describe("with the pictures Settings sets aside", () => {
    it("is set aside after its two tries, as Settings sets aside those it could not load: its Retry failed tries it again", async () => {
      await render(catalogText([video(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await downloadFails(0);
      await downloadFails(1);
      await goTo("Settings");
      await click(button("Retry failed"));
      await downloadEnds(2);
      await goTo("Home");

      expect(downloaded()).toStrictEqual([picture(1), picture(1), picture(1)]);
      expect(shownOn("Video 1")).toBe(jpegUrl(JPEG));
    });

    it("is not tried by its card once Settings could not load it", async () => {
      await render(catalogText([video(1)]));
      await goTo("Settings");
      await click(button("Load thumbnails"));
      await downloadFails(0);
      await goTo("Home");
      await comesIntoView(placeholderOf("Video 1"));

      expect(downloaded()).toStrictEqual([picture(1)]);
      expect(shownOn("Video 1")).toBe("placeholder");
    });
  });

  describe("a frame of a video with no thumbnail, Thumbnails for cards off as at first", () => {
    it("is not read by itself as its card comes into view: the card stays plain, nothing asked of the OS, the pictures at addresses downloaded as ever", async () => {
      await render(catalogText([bare(1), video(2)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));

      expect(framesAsked()).toStrictEqual([]);
      expect(downloaded()).toStrictEqual([picture(2)]);
      expect(shownOn("Video 1")).toBe("placeholder");
    });

    it("is not read for the catalog the OS ships, every card in view: nothing is asked of the OS, every video's thumbnail being in the catalog", async () => {
      await render();

      const cards = [...container.querySelectorAll("[role=link][data-video]")];

      for (const shown of cards) {
        // eslint-disable-next-line no-await-in-loop
        await comesIntoView(shown);
      }

      expect(cards).toHaveLength(14);
      expect(
        container.querySelectorAll("[role=link][data-video] [data-placeholder]")
      ).toHaveLength(0);
      expect(
        [
          "LEGO (sample from try.autonomi.com)",
          "Night of the Living Dead (1968)",
        ].map((title) => shownOn(title)?.slice(0, 23))
      ).toStrictEqual(["data:image/jpeg;base64,", "data:image/jpeg;base64,"]);
      expect([asks, fake.autonomi.head.mock.calls]).toStrictEqual([[], []]);
    });

    it("is read by Make thumbnails, in Settings, one at a time, and written with its length", async () => {
      await render(catalogText([bare(1), bare(2)]));
      await comesIntoView(placeholderOf("Video 1"));
      await goTo("Settings");
      await click(button("Make thumbnails"));

      const first = framesAsked();

      await frameRead();
      await frameRead();

      expect(first).toStrictEqual([addressOf(1)]);
      expect(framesAsked()).toStrictEqual([addressOf(1), addressOf(2)]);
      expect([written()["Video 1"], written()["Video 2"]]).toStrictEqual([
        [FRAME, 200],
        [FRAME, 200],
      ]);
    });
  });

  describe("a frame of a video with no thumbnail", () => {
    beforeEach(() => {
      act(() => setSetting("autoTubeCardFrames", true));
    });

    it("is asked of the OS as its card comes into view: the video's middle, read by streaming it, nothing downloaded; drawn as a thumbnail and written with its length", async () => {
      await render(catalogText([bare(1)]));
      await comesIntoView(placeholderOf("Video 1"));

      const asked = frames.map(({ address, options }) => [
        address,
        options.at,
        options.maxWidth,
      ]);

      await frameEnds(0);

      expect([asked, downloaded(), madeVideos]).toStrictEqual([
        [[addressOf(1), AUTONOMI_FRAME_AT, undefined]],
        [],
        [],
      ]);
      expect(AUTONOMI_FRAME_AT).toBe(0.5);
      expect(
        jest.mocked(globalThis.createImageBitmap).mock.calls[0][0]
      ).toMatchObject({ size: JPEG.length, type: "image/jpeg" });
      expect(written()["Video 1"]).toStrictEqual([FRAME, 200]);
      expect(shownOn("Video 1")).toBe(FRAME);
    });

    it("is kept in the catalog: shown from it in a window opened anew, nothing more asked of the OS", async () => {
      await render(catalogText([bare(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await frameEnds(0);
      act(() => root.unmount());
      container.remove();
      await render(fake.textOf(catalogHandle));

      expect(shownOn("Video 1")).toBe(FRAME);
      expect(framesAsked()).toStrictEqual([addressOf(1)]);
    });

    it("is read one at a time, in the order the cards came into view, and no more than 12 each time the catalog is opened", async () => {
      await render(
        catalogText(Array.from({ length: 14 }, (_, index) => bare(index + 1)))
      );

      for (const n of [3, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
        // eslint-disable-next-line no-await-in-loop
        await comesIntoView(placeholderOf(`Video ${n}`));
      }

      const atFirst = framesAsked();

      for (let made = 0; made < FRAMES_PER_OPEN; made += 1) {
        // eslint-disable-next-line no-await-in-loop
        await frameRead();
      }

      expect(atFirst).toStrictEqual([addressOf(3)]);
      expect(framesAsked()).toStrictEqual(
        [3, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(addressOf)
      );
      expect(shownOn("Video 13")).toBe("placeholder");
    });

    it("waits for the pictures asked for meanwhile: they go first", async () => {
      await render(catalogText([bare(1), video(2), bare(3)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 3"));
      await comesIntoView(placeholderOf("Video 2"));
      await frameRead();
      await downloadEnds(0);

      expect(asks).toStrictEqual([addressOf(1), picture(2), addressOf(3)]);
    });

    it("is not read while the setting is off; the one being read stops as it is turned off, and is read again once it is on", async () => {
      act(() => setSetting("autoTubeCardFrames", false));
      await render(catalogText([bare(1)]));
      await comesIntoView(placeholderOf("Video 1"));

      const whileOff = framesAsked();

      act(() => setSetting("autoTubeCardFrames", true));
      await settle();
      act(() => setSetting("autoTubeCardFrames", false));
      await settle();

      const stopped = frames[0]?.options.signal?.aborted;

      act(() => setSetting("autoTubeCardFrames", true));
      await settle();
      await frameRead();

      expect([whileOff, stopped]).toStrictEqual([[], true]);
      expect(framesAsked()).toStrictEqual([addressOf(1), addressOf(1)]);
      expect(written()["Video 1"]).toStrictEqual([FRAME, 200]);
    });

    it.each([
      ["the OS decodes no frame of it", async () => frameFails(0)],
      [
        "the OS cannot reach the network",
        async () =>
          frameFails(
            0,
            osError("unreachable", "Could not reach the Autonomi network")
          ),
      ],
      [
        "the picture the OS gives cannot be drawn",
        async () => {
          jest
            .mocked(globalThis.createImageBitmap)
            .mockRejectedValueOnce(new Error("Not a picture"));
          await frameEnds(0);
        },
      ],
      [
        "the frame the OS gives is black",
        async () => {
          mockCanvas.lumas = [0, 128];
          await frameEnds(0);
        },
      ],
    ])(
      "is not read again while the window is open when %s: the next is read, and its placeholder stays",
      async (_why, fails) => {
        await render(catalogText([bare(1), bare(2)]));
        await comesIntoView(placeholderOf("Video 1"));
        await comesIntoView(placeholderOf("Video 2"));
        await fails();
        await comesIntoView(placeholderOf("Video 1"), false);
        await comesIntoView(placeholderOf("Video 1"));
        await frameRead();

        expect(framesAsked()).toStrictEqual([addressOf(1), addressOf(2)]);
        expect(written()["Video 1"]).toStrictEqual([undefined, undefined]);
        expect(shownOn("Video 1")).toBe("placeholder");
      }
    );

    it("is asked for again when the OS had no room for it (busy), as no failure of the video's", async () => {
      await render(catalogText([bare(1)]));
      await comesIntoView(placeholderOf("Video 1"));
      await frameFails(
        0,
        osError("busy", "an app may read one frame at a time")
      );
      await comesIntoView(placeholderOf("Video 1"), false);
      await comesIntoView(placeholderOf("Video 1"));
      await frameRead();

      expect(framesAsked()).toStrictEqual([addressOf(1), addressOf(1)]);
      expect(written()["Video 1"]).toStrictEqual([FRAME, 200]);
    });

    it("is not read of a video file of the OS not chosen in the window: the next is read, and its placeholder stays", async () => {
      await render(
        catalogText([
          bare(1, { source: { path: "/Users/Public/Videos/clip.mp4" } }),
          bare(2),
        ])
      );
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));

      expect(
        fake.requests.filter(({ method }) =>
          ["fs.read", "pick.open"].includes(method)
        )
      ).toStrictEqual([]);
      expect(framesAsked()).toStrictEqual([addressOf(2)]);
      expect(shownOn("Video 1")).toBe("placeholder");
    });

    it("is not read when its card leaves the view before its turn", async () => {
      await render(catalogText([bare(1), bare(2), bare(3)]));
      await comesIntoView(placeholderOf("Video 1"));
      await comesIntoView(placeholderOf("Video 2"));
      await comesIntoView(placeholderOf("Video 3"));
      await comesIntoView(placeholderOf("Video 2"), false);
      await frameRead();

      expect(framesAsked()).toStrictEqual([addressOf(1), addressOf(3)]);
    });

    it("is read 12 times again for another catalog opened", async () => {
      fake.picks.push(fake.addFile("Other.json", catalogText([bare(20)])));
      await render(
        catalogText(Array.from({ length: 13 }, (_, index) => bare(index + 1)))
      );

      for (let n = 1; n <= 13; n += 1) {
        // eslint-disable-next-line no-await-in-loop
        await comesIntoView(placeholderOf(`Video ${n}`));
      }
      for (let made = 0; made < FRAMES_PER_OPEN; made += 1) {
        // eslint-disable-next-line no-await-in-loop
        await frameRead();
      }

      const first = framesAsked().length;

      await goTo("Settings");
      await click(button("Choose…"));
      await goTo("Home");
      await comesIntoView(placeholderOf("Video 20"));

      expect(first).toBe(12);
      expect(framesAsked().at(-1)).toBe(addressOf(20));
    });

    it("is not read while a video's page is on show: the one being read stops, the video opened is downloaded whole to play, and the frame is read again back home", async () => {
      await render(catalogText([bare(1), bare(2)]));
      await comesIntoView(placeholderOf("Video 1"));
      await click(card("Video 2"));

      const stopped = frames[0]?.options.signal?.aborted;
      const played = downloads.map(({ address, options }) => [
        address,
        options.maxBytes,
      ]);

      await click(button("Back"));
      await comesIntoView(placeholderOf("Video 1"));

      expect([stopped, played]).toStrictEqual([
        true,
        [[addressOf(2), MAX_VIDEO_BYTES]],
      ]);
      expect(framesAsked()).toStrictEqual([addressOf(1), addressOf(1)]);
    });
  });

  describe("make thumbnails, in Settings", () => {
    it("stops a frame read by itself first, then reads its own", async () => {
      act(() => setSetting("autoTubeCardFrames", true));
      await render(catalogText([bare(1), bare(2)]));
      await comesIntoView(placeholderOf("Video 2"));
      await goTo("Settings");
      await click(button("Make thumbnails"));

      expect(frames[0]?.options.signal?.aborted).toBe(true);
      expect(framesAsked()).toStrictEqual([addressOf(2), addressOf(1)]);
    });
  });
});
