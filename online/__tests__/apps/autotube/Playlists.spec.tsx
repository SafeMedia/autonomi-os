import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/autotube/fakeOs";
import { addedText } from "apps/autotube/AddToPlaylist";
import App from "apps/autotube/App";
import { KEPT_AS_IT_WAS_TEXT } from "apps/autotube/catalogFile";
import { type AutonomiFile } from "apps/autotube/os";
import { NO_PLAYLISTS_TEXT } from "apps/autotube/PlaylistsView";
import { loadSettings, SETTINGS_KEY } from "apps/autotube/settings";


const downloads: ((file: AutonomiFile) => void)[] = [];
let fake: FakeOs;

const MP4 = new Uint8Array(
  Buffer.from(
    "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174",
    "hex"
  )
);
const COVER = "data:image/png;base64,iVBORw0KGgo=";
const THUMB = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

const video = (
  n: number,
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  addedAt: `2026-10-0${n}`,
  id: `v-${n}`,
  source: { address: String(n).repeat(64) },
  title: `Video ${n}`,
  ...fields,
});

const CATALOG = {
  playlists: [
    {
      description: "Three of them",
      id: "p-trio",
      tags: ["lego", "talk"],
      title: "Trio",
      videos: ["v-1", "v-2", "v-3"],
    },
    { cover: COVER, id: "p-solo", title: "Solo", videos: ["v-3"] },
  ],
  version: 1,
  videos: [
    video(1, { duration: 600, tags: ["lego"], thumbnail: THUMB }),
    video(2, { duration: 125, tags: ["talk"] }),
    video(3, { duration: 30, tags: ["lego"] }),
  ],
};

let container: HTMLDivElement;
let root: Root;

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

const render = async (catalog: object = CATALOG): Promise<void> => {
  fake.emit("launch", {
    file: fake.addFile("AutoTube.json", JSON.stringify(catalog)),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  await settle();
};

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

const all = (selector: string): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(selector),
];

const button = (name: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const link = (name: string): HTMLElement => {
  const match = all("[role=link]").find(
    (element) => element.getAttribute("aria-label") === name
  );

  if (!match) throw new Error(`No link "${name}"`);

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

const typeInto = async (
  input: HTMLInputElement,
  value: string
): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
};

const upNext = (): (null | string)[] =>
  all(".up-next [role=link]").map((row) => row.getAttribute("aria-label"));

const written = (): {
  playlists: { id: string; title: string; videos: string[] }[];
} => {
  const [handle] = fake.files.keys();

  return JSON.parse(fake.textOf(handle)) as {
    playlists: { id: string; title: string; videos: string[] }[];
  };
};

const openPlaylist = async (title: string): Promise<void> => {
  await click(button("Playlists"));
  await click(link(title));
};

const streamArrives = async (): Promise<void> => {
  act(() =>
    downloads.at(-1)?.({
      bytes: new Uint8Array(MP4).buffer,
      contentType: "video/mp4",
      size: MP4.length,
    })
  );
  await settle();
};

const ends = async (): Promise<void> => {
  act(() => {
    query("video")?.dispatchEvent(new Event("ended"));
  });
  await settle();
};

describe("autoTube's playlists in its pack", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: undefined,
      matchMedia: undefined,
      ResizeObserver: undefined,
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: jest.fn(),
      play: jest.fn(() => Promise.resolve()),
    });
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:null/video"),
      revokeObjectURL: jest.fn(),
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    act(() => loadSettings());
    downloads.length = 0;
    fake = installFakeOs();
    fake.autonomi.download.mockImplementation(
      (_address, options = {}) =>
        new Promise<AutonomiFile>((resolve, reject) => {
          downloads.push(resolve);
          options.signal?.addEventListener(
            "abort",
            () => reject(osError("cancelled", "The request was cancelled")),
            { once: true }
          );
        })
    );
  });

  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    removeFakeOs();
    await settle();
    jest.restoreAllMocks();
  });

  describe("the playlists page", () => {
    it("lists the playlists as stacked cards, with how many videos and their total time", async () => {
      await render();
      await click(button("Playlists"));

      expect(
        all(".playlist-card .card-title").map(({ textContent }) => textContent)
      ).toStrictEqual(["Trio", "Solo"]);
      expect(
        all(".playlist-card .meta").map(({ textContent }) => textContent)
      ).toStrictEqual(["3 videos · 12 min", "1 video · 30 s"]);
      expect(all(".playlist-card .stack")).toHaveLength(2);
    });

    it("shows a playlist's cover, else its first video's thumbnail", async () => {
      await render();
      await click(button("Playlists"));

      expect(
        all(".playlist-card img").map((image) => image.getAttribute("src"))
      ).toStrictEqual([THUMB, COVER]);
    });

    it("draws each card's two layers of surface under its cover, in a stack of their own, not over it", async () => {
      await render();
      await click(button("Playlists"));

      const layers = [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .filter((rule): rule is CSSStyleRule => "selectorText" in rule)
        .filter(({ selectorText }) =>
          /\.stack::(?:after|before)/.test(selectorText)
        )
        .map(({ style }) => style.getPropertyValue("z-index"))
        .filter(Boolean);

      expect([
        getComputedStyle(query(".playlist-card .stack") as HTMLElement)
          .isolation,
        getComputedStyle(query(".playlist-card .thumb") as HTMLElement)
          .position,
        [...new Set(layers)],
      ]).toStrictEqual(["isolate", "relative", ["-1"]]);
    });

    it("says there are none yet when the catalog has none", async () => {
      await render({ version: 1, videos: [video(1)] });
      await click(button("Playlists"));

      expect(query("h2")?.textContent).toBe(NO_PLAYLISTS_TEXT);
    });
  });

  describe("a playlist's page", () => {
    it("has a header: its title, description, tags, count and time, Play all and Shuffle", async () => {
      await render();
      await openPlaylist("Trio");

      expect(query(".playlist-title")?.textContent).toBe("Trio");
      expect(query(".playlist-header .description-text")?.textContent).toBe(
        "Three of them"
      );
      expect(
        all(".playlist-header .chip").map(({ textContent }) => textContent)
      ).toStrictEqual(["lego", "talk"]);
      expect(query(".playlist-summary")?.textContent).toBe("3 videos · 12 min");
      expect([
        button("Play all").disabled,
        button("Shuffle").disabled,
      ]).toStrictEqual([false, false]);
    });

    it("has its cover 16:9 at 240 px wide, not stretched to the header's height", async () => {
      await render();
      await openPlaylist("Trio");

      const cover = getComputedStyle(query(".playlist-cover") as HTMLElement);

      expect([
        cover.alignSelf,
        cover.width,
        cover.aspectRatio.replace(/\s/g, ""),
      ]).toStrictEqual(["flex-start", "240px", "16/9"]);
    });

    it("lists its videos in order, each with its place, length and title", async () => {
      await render();
      await openPlaylist("Trio");

      expect(
        all(".playlist-rows [role=link]").map((row) => [
          row.querySelector(".row-index")?.textContent,
          row.querySelector(".duration")?.textContent,
          row.querySelector(".row-title")?.textContent,
        ])
      ).toStrictEqual([
        ["1", "10:00", "Video 1"],
        ["2", "2:05", "Video 2"],
        ["3", "0:30", "Video 3"],
      ]);
    });

    it("plays all from the first, Up next being the rest in order, from the playlist", async () => {
      await render();
      await openPlaylist("Trio");
      await click(button("Play all"));

      expect(query("h1")?.textContent).toBe("Video 1");
      expect(upNext()).toStrictEqual(["Video 2", "Video 3"]);
      expect(query(".up-next-from")?.textContent).toBe("From Trio");
    });

    it("plays the next of the playlist when one ends", async () => {
      await render();
      await openPlaylist("Trio");
      await click(button("Play all"));
      await streamArrives();
      await ends();

      expect(query("h1")?.textContent).toBe("Video 2");
      expect(upNext()).toStrictEqual(["Video 3"]);
    });

    it("plays nothing more once the last of the playlist ends, its page with no Up next column", async () => {
      await render();
      await openPlaylist("Trio");
      await click(link("Video 3"));
      await streamArrives();
      await ends();

      expect(query("h1")?.textContent).toBe("Video 3");
      expect(fake.autonomi.download).toHaveBeenCalledTimes(1);
      expect(query(".up-next")).toBeNull();
      expect(query(".video-page")?.dataset.alone).toBe("true");
    });

    it.each([
      ["apart", ["v-1", "v-2", "v-1"], ["Video 1", "Video 2", "Video 1"]],
      ["in a row", ["v-2", "v-1", "v-1"], ["Video 2", "Video 1", "Video 1"]],
    ])(
      "plays a playlist listing a video twice (%s) to its end, each at its place",
      async (_how, order, titles) => {
        await render({
          ...CATALOG,
          playlists: [{ id: "p-twice", title: "Twice", videos: order }],
        });
        await openPlaylist("Twice");
        await click(button("Play all"));

        const played: (null | string | undefined)[] = [];

        for (let round = 0; round < 3; round += 1) {
          played.push(query("h1")?.textContent);
          // eslint-disable-next-line no-await-in-loop
          await streamArrives();
          // eslint-disable-next-line no-await-in-loop
          await ends();
        }

        expect(played).toStrictEqual(titles);
        expect(query("h1")?.textContent).toBe(titles[2]);
        expect(fake.autonomi.download).toHaveBeenCalledTimes(3);
      }
    );

    it("plays nothing more when one ends while autoplay is off", async () => {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ autoTubeAutoplay: false })
      );
      act(() => loadSettings());
      await render();
      await openPlaylist("Trio");
      await click(button("Play all"));
      await streamArrives();
      await ends();

      expect(query("h1")?.textContent).toBe("Video 1");
      expect(fake.autonomi.download).toHaveBeenCalledTimes(1);
    });

    it("plays them shuffled with Shuffle", async () => {
      jest.spyOn(Math, "random").mockReturnValue(0);
      await render();
      await openPlaylist("Trio");
      await click(button("Shuffle"));

      expect(query("h1")?.textContent).toBe("Video 2");
      expect(upNext()).toStrictEqual(["Video 3", "Video 1"]);
    });

    it("opens a video of its list in the playlist", async () => {
      await render();
      await openPlaylist("Trio");
      await click(link("Video 2"));

      expect(query("h1")?.textContent).toBe("Video 2");
      expect(upNext()).toStrictEqual(["Video 3"]);
    });

    it("marks the video last played from it", async () => {
      await render();
      await openPlaylist("Trio");
      await click(link("Video 2"));
      await click(button("Back"));

      expect(
        all(".playlist-rows [aria-current=true]").map((row) =>
          row.getAttribute("aria-label")
        )
      ).toStrictEqual(["Video 2"]);
    });

    it("shows a long description in three lines first, all of it with Show more", async () => {
      await render({
        ...CATALOG,
        playlists: [{ description: "a\nb\nc\nd", title: "Long", videos: [] }],
      });
      await openPlaylist("Long");

      const clamped = query(".playlist-description")?.dataset.clamped;

      await click(button("Show more"));

      expect(clamped).toBe("true");
      expect(query(".playlist-description")?.dataset.clamped).toBeUndefined();
    });

    it("shows the videos of one of its tags on the home page", async () => {
      await render();
      await openPlaylist("Trio");
      await click(button("talk"));

      expect(
        all(".grid [role=link]").map((card) => card.getAttribute("aria-label"))
      ).toStrictEqual(["Video 2"]);
    });
  });

  describe("add to playlist", () => {
    it("adds the video to a playlist, writing it to the catalog; one listing it already is marked", async () => {
      await render();
      await click(link("Video 1"));
      await click(button("Add to playlist"));

      const trio = button("Trio");

      await click(button("Solo"));

      expect([trio.disabled, trio.getAttribute("aria-pressed")]).toStrictEqual([
        true,
        "true",
      ]);
      expect(written().playlists[1].videos).toStrictEqual(["v-3", "v-1"]);
      expect(query(".popover [role=status]")?.textContent).toBe(
        addedText("Solo")
      );
    });

    it("makes a new playlist with the video", async () => {
      await render();
      await click(link("Video 2"));
      await click(button("Add to playlist"));
      await click(button("New playlist…"));
      await typeInto(
        container.querySelector(
          "input[aria-label='Title of the new playlist']"
        ) as HTMLInputElement,
        " Favourites "
      );
      await click(button("Create"));

      const made = written().playlists[2];

      expect([made.title, made.videos]).toStrictEqual(["Favourites", ["v-2"]]);
      expect(made.id).toMatch(/^p-[2-7a-z]{12}$/);
      expect(query(".popover [role=status]")?.textContent).toBe(
        addedText("Favourites")
      );
    });

    it("makes a new playlist with a title the catalog reads back, what is not text left out", async () => {
      await render();
      await click(link("Video 2"));
      await click(button("Add to playlist"));
      await click(button("New playlist…"));
      await typeInto(
        container.querySelector(
          "input[aria-label='Title of the new playlist']"
        ) as HTMLInputElement,
        "Fav\u0007ourites\u0000"
      );
      await click(button("Create"));

      expect(written().playlists[2]?.title).toBe("Favourites");
      expect(query(".popover [role=status]")?.textContent).toBe(
        addedText("Favourites")
      );
    });

    it("says so when the OS's Replace? kept the catalog the user opened as it was, writing nothing", async () => {
      fake.replaceAnswer = false;
      await render();
      await click(link("Video 1"));
      await click(button("Add to playlist"));
      await click(button("Solo"));

      expect(query(".popover [role=status]")?.textContent).toBe(
        KEPT_AS_IT_WAS_TEXT
      );
      expect(written().playlists[1].videos).toStrictEqual(["v-3"]);
    });

    it("closes with Esc, the page staying", async () => {
      await render();
      await click(link("Video 1"));
      await click(button("Add to playlist"));
      act(() => {
        button("Trio").dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
        );
      });
      await settle();

      expect(query(".popover")).toBeNull();
      expect(query("h1")?.textContent).toBe("Video 1");
    });
  });
});
