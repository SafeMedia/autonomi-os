import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/autotube/fakeOs";
import { addedText, NEW_PLAYLIST_TEXT } from "apps/autotube/AddToPlaylist";
import App from "apps/autotube/App";
import { emptyCatalog, sourceKey } from "apps/autotube/catalog";
import {
  HIDE_LABEL,
  hideLabel,
  notHiddenText,
} from "apps/autotube/CatalogLine";
import {
  CATALOGS_TITLE,
  HIDDEN_CATALOGS_LABEL,
  showLabel,
} from "apps/autotube/CatalogsSection";
import { OWN_CATALOG_TITLE } from "apps/autotube/folder";
import { defaultsLearned, heldEntries } from "apps/autotube/held";
import {
  CHOOSE_FOLDER_LABEL,
  FOLDER_TITLE,
  NO_CATALOG_TITLE,
  OWN_CATALOG_TEXT,
  OWN_FOLDER_TEXT,
} from "apps/autotube/Home";
import {
  IMPORT_LABEL,
  NOT_IN_LIBRARY_TEXT,
} from "apps/autotube/LinkedPlaylist";
import { OPENING_PLAYLIST_TEXT } from "apps/autotube/LinkOpening";
import { OPEN_CATALOG_LABEL } from "apps/autotube/OpenCatalog";
import {
  type AutonomiFile,
  type AutonomiOptions,
  type OsDefaultCatalog,
  type OsLink,
} from "apps/autotube/os";
import { loadWatchState } from "apps/autotube/watchState";


const NIGHT = "a".repeat(64);
const OLIVER = "b".repeat(64);
const LEGO = "c".repeat(64);
const OWN = "d".repeat(64);
const THUMB = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const NIGHT_TITLE = "Night of the Living Dead";
const OLIVER_TITLE = "Oliver Twist";
const LEGO_TITLE = "LEGO";
const MP4 = new Uint8Array(
  Buffer.from(
    "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174",
    "hex"
  )
);

const FREE_CATALOG = {
  playlists: [
    {
      id: "p-films",
      title: "Public domain films",
      videos: ["v-night", "v-oliver"],
    },
    { id: "p-samples", title: "Samples", videos: ["v-lego"] },
  ],
  title: "Free videos",
  version: 1,
  videos: [
    {
      addedAt: "2026-11-10",
      duration: 5738,
      id: "v-night",
      source: { address: NIGHT },
      tags: ["film"],
      thumbnail: THUMB,
      title: NIGHT_TITLE,
    },
    {
      addedAt: "2026-11-09",
      duration: 4254,
      id: "v-oliver",
      source: { address: OLIVER },
      tags: ["film"],
      thumbnail: THUMB,
      title: OLIVER_TITLE,
    },
    {
      addedAt: "2026-11-08",
      id: "v-lego",
      source: { address: LEGO },
      title: LEGO_TITLE,
    },
  ],
};
const FREE_TEXT = JSON.stringify(FREE_CATALOG);
const ONE_PLAYLIST_TEXT = JSON.stringify({
  ...FREE_CATALOG,
  playlists: [
    {
      id: "p-all",
      title: "All films",
      videos: ["v-night", "v-oliver", "v-lego"],
    },
  ],
});
const FREE_AT = "f".repeat(64);
const SHARED_AT = "e".repeat(64);

const freeVideos = (
  fields: Partial<OsDefaultCatalog> = {}
): OsDefaultCatalog => ({
  from: "os",
  hidden: false,
  id: "free-videos",
  kind: "videos",
  text: FREE_TEXT,
  title: "Free videos",
  ...fields,
});

let fake: FakeOs;
let container: HTMLDivElement;
let root: Root;
const downloads: {
  address: string;
  resolve: (file: AutonomiFile) => void;
}[] = [];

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

const render = async (told?: string[], link?: OsLink): Promise<void> => {
  fake.emit("launch", {
    ...(told && { arguments: told }),
    ...(link && { link }),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  await settle();
};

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

const hasButton = (name: string): boolean => {
  try {
    return Boolean(button(name));
  } catch {
    return false;
  }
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

const links = (kind: "playlist" | "video"): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(`[role=link][data-${kind}]`),
];

const cardTitles = (): string[] =>
  links("video").map((card) => card.getAttribute("aria-label") ?? "");

const rowTitles = (within = "main"): string[] =>
  [...container.querySelectorAll(`${within} .row-title`)].map(
    ({ textContent }) => textContent ?? ""
  );

const searchBox = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>("input[type=search]");

  if (!input) throw new Error("No search");

  return input;
};

const linkArrives = async (link: OsLink): Promise<void> => {
  act(() => fake.emit("link", { link }));
  await settle();
};

const link = (kind: "playlist" | "video", title: string): HTMLElement => {
  const match = links(kind).find(
    (element) => element.getAttribute("aria-label") === title
  );

  if (!match) throw new Error(`No ${kind} "${title}"`);

  return match;
};

const defaultsSection = (): string =>
  [...container.querySelectorAll(".settings-section")].find(
    (element) =>
      element.querySelector(".section-title")?.textContent === CATALOGS_TITLE
  )?.textContent ?? "";

const hideElsewhere = (hidden: boolean): void =>
  act(() =>
    fake.changeDefaults((current) =>
      current.map((listed) => ({ ...listed, hidden }))
    )
  );

const markOf = (element: HTMLElement): string | undefined =>
  element.querySelector(".catalog-name")?.textContent ?? undefined;

const networkReads = (): string[][] => [
  fake.autonomi.head.mock.calls.map(([address]) => address),
  downloads.map(({ address }) => address),
];

const requested = (method: string): unknown[] =>
  fake.requests
    .filter((request) => request.method === method)
    .map(({ params }) => params);

const writes = (): unknown[] => [
  ...requested("fs.write"),
  ...requested("folder.write"),
];

const folderCatalog = (): {
  playlists: { title: string; videos: string[] }[];
  title?: string;
  videos: Record<string, unknown>[];
} =>
  JSON.parse(fake.folderText("AutoTube.json")) as {
    playlists: { title: string; videos: string[] }[];
    title?: string;
    videos: Record<string, unknown>[];
  };

const withFolder = (catalog?: object): void => {
  fake.grants["files.folder"] = true;
  fake.grantFolder();
  if (catalog) fake.addFolderFile("AutoTube.json", JSON.stringify(catalog));
};

const ownCatalog = (
  videos: Record<string, unknown>[],
  playlists: Record<string, unknown>[] = []
): object => ({ playlists, title: "My videos", version: 1, videos });

const videoElement = (): HTMLVideoElement => {
  const element = container.querySelector("video");

  if (!element) throw new Error("No video");

  return element;
};

const mediaState = (
  values: Partial<{ currentTime: number; duration: number; paused: boolean }>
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

const plays = async (): Promise<void> => {
  const pending = downloads.at(-1);

  if (!pending) throw new Error("No download");

  act(() =>
    pending.resolve({
      bytes: new Uint8Array(MP4).buffer,
      contentType: "video/mp4",
      size: MP4.length,
    })
  );
  await settle();
  mediaState({ currentTime: 0, duration: Number.NaN, paused: false });
  await fire("loadedmetadata");
  await fire("loadeddata");
};

describe("autoTube's default catalogs in its pack", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      IntersectionObserver: undefined,
      ResizeObserver: undefined,
    });
    Object.assign(URL, {
      createObjectURL: () => "blob:null/1",
      revokeObjectURL: jest.fn(),
    });
    Object.assign(HTMLMediaElement.prototype, {
      load: jest.fn(),
      pause: jest.fn(),
      play: () => Promise.resolve(),
    });
  });

  beforeEach(() => {
    localStorage.clear();
    downloads.length = 0;
    fake = installFakeOs();
    fake.defaults = [freeVideos()];
    fake.autonomi.download.mockImplementation(
      (address: string, options: AutonomiOptions = {}) =>
        new Promise<AutonomiFile>((resolve, reject) => {
          downloads.push({ address, resolve });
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
  });

  describe("with no folder chosen", () => {
    it("shows the default catalog's videos from the start, each marked with its title, a folder asked for above them for the user's own", async () => {
      fake.grants["files.folder"] = true;
      await render();

      const note = query(".home-note");

      expect(cardTitles().sort()).toStrictEqual(
        [LEGO_TITLE, NIGHT_TITLE, OLIVER_TITLE].sort()
      );
      expect(links("video").map(markOf)).toStrictEqual([
        "Free videos",
        "Free videos",
        "Free videos",
      ]);
      expect([
        note?.getAttribute("aria-label"),
        note?.textContent?.includes(OWN_FOLDER_TEXT),
        hasButton(CHOOSE_FOLDER_LABEL),
      ]).toStrictEqual(["Folder", true, true]);
      expect([
        container.textContent?.includes(FOLDER_TITLE),
        fake.folderFiles.size,
        requested("catalogs.defaults").length,
      ]).toStrictEqual([false, 0, 1]);
    });

    it("shows them while AutoTube may have no folder too, a catalog of the user's own asked for above them", async () => {
      await render();

      expect(cardTitles()).toHaveLength(3);
      expect(query(".home-note")?.textContent).toContain(OWN_CATALOG_TEXT);
      expect(button(OPEN_CATALOG_LABEL)).toBeDefined();
      expect(
        [...container.querySelectorAll("h2")].map(
          ({ textContent }) => textContent
        )
      ).not.toContain(NO_CATALOG_TITLE);
    });

    it("plays a default video with no folder: the OS gives it by its address", async () => {
      await render();
      await click(link("video", NIGHT_TITLE));

      expect(requested("media.open")).toStrictEqual([{ address: NIGHT }]);
      expect(downloads.map(({ address }) => address)).toStrictEqual([NIGHT]);
      expect(query(".watch-title")?.textContent).toBe(NIGHT_TITLE);
      expect(query(".catalog-line")?.textContent).toContain("Free videos");
    });

    it("finds the default videos in a search, and lists the default playlists, marked, and Up next from them", async () => {
      await render();
      await typeInto(
        container.querySelector<HTMLInputElement>(
          "input[type=search]"
        ) as HTMLInputElement,
        "oliver"
      );

      const found = cardTitles();

      await typeInto(
        container.querySelector<HTMLInputElement>(
          "input[type=search]"
        ) as HTMLInputElement,
        ""
      );
      await click(button("Playlists"));

      const playlists = links("playlist").map((card) => [
        card.getAttribute("aria-label"),
        markOf(card),
      ]);

      await click(link("playlist", "Public domain films"));
      await click(link("video", NIGHT_TITLE));

      expect(found).toStrictEqual([OLIVER_TITLE]);
      expect(playlists).toStrictEqual([
        ["Public domain films", "Free videos"],
        ["Samples", "Free videos"],
      ]);
      expect(
        [...container.querySelectorAll(".up-next .row-title")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([OLIVER_TITLE]);
    });

    it("opens a default video's page when the window is opened for its address, its entry the default catalog's", async () => {
      await render([`autonomi://${NIGHT}`]);

      expect(query(".watch-title")?.textContent).toBe(NIGHT_TITLE);
      expect(query(".catalog-line")?.textContent).toContain("Free videos");
    });
  });

  describe("with a folder", () => {
    it("shows the default catalog's videos with the folder's, the user's unmarked, and writes nothing of them", async () => {
      withFolder(ownCatalog([{ source: { address: OWN }, title: "Mine" }]));
      await render();

      expect(cardTitles()).toContain("Mine");
      expect(
        links("video").map((card) => [
          card.getAttribute("aria-label"),
          markOf(card),
        ])
      ).toStrictEqual(
        expect.arrayContaining([
          ["Mine", undefined],
          [NIGHT_TITLE, "Free videos"],
        ])
      );
      expect(cardTitles()).toHaveLength(4);
      expect(query(".home-note")).toBeNull();
      expect(writes()).toStrictEqual([]);
    });

    it("makes a new folder's catalog empty, the default videos shown with it", async () => {
      fake.grants["files.folder"] = true;
      await render();
      await click(button(CHOOSE_FOLDER_LABEL));

      expect(folderCatalog()).toStrictEqual({
        ...emptyCatalog(),
        title: OWN_CATALOG_TITLE,
      });
      expect(cardTitles()).toHaveLength(3);
      expect(query(".home-note")).toBeNull();
      expect(requested("files.text")).toStrictEqual([]);
    });
  });

  describe("read-only", () => {
    it("copies a default video's entry into the user's catalog, by its address, as it is added to a playlist, the page staying on it", async () => {
      withFolder();
      await render();
      await click(link("video", NIGHT_TITLE));
      await click(button("Add to playlist"));
      await click(button(NEW_PLAYLIST_TEXT));
      await typeInto(
        container.querySelector<HTMLInputElement>(
          "[aria-label='Title of the new playlist']"
        ) as HTMLInputElement,
        "Watch later"
      );
      await click(button("Create"));

      const said = query(".popover-status")?.textContent;
      const line = query(".catalog-line");
      const { playlists, videos } = folderCatalog();

      await click(button("Home"));

      expect(said).toBe(addedText("Watch later"));
      expect(videos).toStrictEqual([
        {
          addedAt: "2026-11-10",
          duration: 5738,
          id: "v-night",
          source: { address: NIGHT },
          tags: ["film"],
          thumbnail: THUMB,
          title: NIGHT_TITLE,
        },
      ]);
      expect(
        playlists.map(({ title, videos: listed }) => [title, listed])
      ).toStrictEqual([["Watch later", ["v-night"]]]);
      expect([
        line === null,
        cardTitles().filter((title) => title === NIGHT_TITLE).length,
        markOf(link("video", NIGHT_TITLE)),
        fake.defaults?.[0].text === FREE_TEXT,
      ]).toStrictEqual([true, 1, undefined, true]);
    });

    it("copies a default video's entry with its thumbnail set, the user's own change (Set as thumbnail)", async () => {
      Object.assign(HTMLCanvasElement.prototype, {
        getContext: () => ({
          drawImage: jest.fn(),
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4).fill(128),
          }),
        }),
        toDataURL: () => THUMB.replace("Rg==", "Rh=="),
      });
      withFolder();
      await render();
      await click(link("video", LEGO_TITLE));
      await plays();
      mediaState({ currentTime: 12 });
      Object.defineProperties(videoElement(), {
        videoHeight: { configurable: true, value: 720 },
        videoWidth: { configurable: true, value: 1280 },
      });
      await click(button("Set as thumbnail"));

      expect(folderCatalog().videos).toStrictEqual([
        {
          addedAt: "2026-11-08",
          id: "v-lego",
          source: { address: LEGO },
          thumbnail: THUMB.replace("Rg==", "Rh=="),
          title: LEGO_TITLE,
        },
      ]);
      expect(fake.defaults?.[0].text).toBe(FREE_TEXT);
    });

    it("shows a video of the user's catalog at a default video's address once, as the user's, and a copy of a default playlist once", async () => {
      withFolder(
        ownCatalog(
          [{ id: "v-old", source: { address: NIGHT }, title: "Night (mine)" }],
          [{ id: "p-samples", title: "Samples (mine)", videos: ["v-old"] }]
        )
      );
      await render();

      const titles = cardTitles();

      await click(button("Playlists"));

      const playlists = links("playlist").map((card) =>
        card.getAttribute("aria-label")
      );

      await click(link("playlist", "Public domain films"));

      expect(titles.sort()).toStrictEqual(
        ["Night (mine)", LEGO_TITLE, OLIVER_TITLE].sort()
      );
      expect(playlists).toStrictEqual([
        "Samples (mine)",
        "Public domain films",
      ]);
      expect(
        [...container.querySelectorAll(".playlist-rows .row-title")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual(["Night (mine)", OLIVER_TITLE]);
    });

    it("keeps what it learns of a default video in its own storage, never in a catalog: its length, where it was stopped", async () => {
      withFolder();
      await render();

      const before = fake.folderText("AutoTube.json");

      await click(link("video", LEGO_TITLE));
      await plays();
      mediaState({ currentTime: 30, duration: 61 });
      await fire("loadedmetadata");
      mediaState({ currentTime: 30, paused: true });
      await fire("pause");
      await click(button("Back"));

      expect(defaultsLearned.entries()).toMatchObject([
        { duration: 61, key: sourceKey({ address: LEGO }) },
      ]);
      expect(
        loadWatchState().positions[sourceKey({ address: LEGO })]
      ).toMatchObject({ position: 30 });
      expect([
        heldEntries().length,
        fake.folderText("AutoTube.json") === before,
        fake.defaults?.[0].text === FREE_TEXT,
      ]).toStrictEqual([0, true, true]);
      expect([
        link("video", LEGO_TITLE).querySelector(".duration")?.textContent,
        query("[aria-label='Continue watching']")?.textContent?.includes(
          LEGO_TITLE
        ),
      ]).toStrictEqual(["1:01", true]);
    });
  });

  describe("hidden", () => {
    it("is hidden beside its title on a page of it: its videos go, the window goes home, and Settings shows it again from Hidden catalogs", async () => {
      await render();
      await click(link("video", NIGHT_TITLE));
      await click(button(hideLabel("Free videos")));

      const hidden = [query(".video-page") === null, cardTitles()];

      await click(button("Settings"));

      const summary = query(".hidden-catalogs summary")?.textContent;

      await click(button(showLabel("Free videos")));
      await click(button("Home"));

      expect(requested("catalogs.hide")).toStrictEqual([{ id: "free-videos" }]);
      expect(hidden).toStrictEqual([true, []]);
      expect(summary).toBe(HIDDEN_CATALOGS_LABEL);
      expect(requested("catalogs.show")).toStrictEqual([{ id: "free-videos" }]);
      expect(cardTitles()).toHaveLength(3);
    });

    it("is hidden beside its title on a default playlist's page, the window going to the playlists", async () => {
      await render();
      await click(button("Playlists"));
      await click(link("playlist", "Samples"));
      await click(button(hideLabel("Free videos")));

      expect(requested("catalogs.hide")).toStrictEqual([{ id: "free-videos" }]);
      expect(query(".playlist-page")).toBeNull();
      expect(links("playlist")).toStrictEqual([]);
    });

    it("is hidden and shown again in Settings, which lists each default catalog with what it holds", async () => {
      await render();
      await click(button("Settings"));

      const listed = defaultsSection();

      await click(button(hideLabel("Free videos")));

      const afterHide = [
        hasButton(hideLabel("Free videos")),
        defaultsSection().includes(HIDDEN_CATALOGS_LABEL),
      ];

      await click(button(showLabel("Free videos")));

      expect([
        listed.includes("Free videos"),
        listed.includes("3 videos, 2 playlists"),
      ]).toStrictEqual([true, true]);
      expect(afterHide).toStrictEqual([false, true]);
      expect([
        hasButton(hideLabel("Free videos")),
        hasButton(showLabel("Free videos")),
      ]).toStrictEqual([true, false]);
    });

    it("follows the catalogs hidden and shown again in another window (the OS tells it)", async () => {
      await render();
      hideElsewhere(true);
      await settle();

      const whileHidden = cardTitles();

      hideElsewhere(false);
      await settle();

      expect(whileHidden).toStrictEqual([]);
      expect(cardTitles()).toHaveLength(3);
      expect(requested("catalogs.defaults")).toHaveLength(3);
    });

    it("stays shown, saying why, when the OS refuses to hide it", async () => {
      fake.failNext.set(
        "catalogs.hide",
        osError("denied", "The catalog may not be hidden")
      );
      await render();
      await click(link("video", NIGHT_TITLE));
      await click(button(hideLabel("Free videos")));

      expect(query(".watch-title")?.textContent).toBe(NIGHT_TITLE);
      expect(query("[role=alert]")?.textContent).toBe(
        notHiddenText(new Error("The catalog may not be hidden"))
      );
    });
  });

  describe("a link to one", () => {
    beforeEach(() => {
      fake.defaults = [freeVideos({ address: FREE_AT })];
    });

    it("shows it where the library has it, nothing read from the network, no Import: Home, each of its videos on show, marked", async () => {
      await render([], { playlist: FREE_AT, title: "Free videos" });

      expect(cardTitles().sort()).toStrictEqual(
        [LEGO_TITLE, NIGHT_TITLE, OLIVER_TITLE].sort()
      );
      expect(links("video").map(markOf)).toStrictEqual([
        "Free videos",
        "Free videos",
        "Free videos",
      ]);
      expect([
        query(".playlist-page") === null,
        query("[aria-busy=true]") === null,
        container.textContent?.includes(NOT_IN_LIBRARY_TEXT),
        hasButton(IMPORT_LABEL),
      ]).toStrictEqual([true, true, false, false]);
      expect(networkReads()).toStrictEqual([[], []]);
    });

    it("goes home for a later link, the window open already, letting go of the search and the tag that hid its videos", async () => {
      await render();
      await click(button("film"));
      await typeInto(searchBox(), "oliver");

      const narrowed = cardTitles();

      await click(button("Settings"));
      await linkArrives({ playlist: FREE_AT });

      expect(narrowed).toStrictEqual([OLIVER_TITLE]);
      expect(query(".settings-page")).toBeNull();
      expect(cardTitles().sort()).toStrictEqual(
        [LEGO_TITLE, NIGHT_TITLE, OLIVER_TITLE].sort()
      );
      expect([
        searchBox().value,
        button("All").getAttribute("aria-pressed"),
      ]).toStrictEqual(["", "true"]);
      expect(networkReads()).toStrictEqual([[], []]);
    });

    it("shows its playlist's page, the library's, with its line and Hide, where it is that one playlist", async () => {
      fake.defaults = [
        freeVideos({ address: FREE_AT, text: ONE_PLAYLIST_TEXT }),
      ];
      await render([], { playlist: FREE_AT });

      expect([
        query(".playlist-title")?.textContent,
        query(".catalog-line")?.textContent,
        rowTitles(),
        hasButton(IMPORT_LABEL),
      ]).toStrictEqual([
        "All films",
        `Free videos${HIDE_LABEL}`,
        [NIGHT_TITLE, OLIVER_TITLE, LEGO_TITLE],
        false,
      ]);
      expect(networkReads()).toStrictEqual([[], []]);
    });

    it("shows it again where the user hid it, as the OS keeps it for every window", async () => {
      fake.defaults = [freeVideos({ address: FREE_AT, hidden: true })];
      await render();

      const whileHidden = cardTitles();

      await linkArrives({ playlist: FREE_AT });

      expect(whileHidden).toStrictEqual([]);
      expect(requested("catalogs.show")).toStrictEqual([{ id: "free-videos" }]);
      expect(cardTitles()).toHaveLength(3);
      expect(networkReads()).toStrictEqual([[], []]);
    });

    it("opens the page of the video the link names too, its entry the default catalog's, the video alone downloaded; Back shows home", async () => {
      await render([`autonomi://${NIGHT}`], {
        address: NIGHT,
        playlist: FREE_AT,
      });

      const onPage = [
        query(".watch-title")?.textContent,
        query(".catalog-line")?.textContent,
        requested("media.open"),
        networkReads(),
      ];

      await click(button("Back"));

      expect(onPage).toStrictEqual([
        NIGHT_TITLE,
        `Free videos${HIDE_LABEL}`,
        [{ address: NIGHT }],
        [[], [NIGHT]],
      ]);
      expect(cardTitles()).toHaveLength(3);
    });

    it("opens the video a link names in one the user hid once it is shown again: its entry the default catalog's, none of the link's own", async () => {
      fake.defaults = [freeVideos({ address: FREE_AT, hidden: true })];
      await render([`autonomi://${OLIVER}`], {
        address: OLIVER,
        playlist: FREE_AT,
        title: "Free videos",
      });

      expect(requested("catalogs.show")).toStrictEqual([{ id: "free-videos" }]);
      expect([
        query(".watch-title")?.textContent,
        query(".catalog-line")?.textContent,
      ]).toStrictEqual([OLIVER_TITLE, `Free videos${HIDE_LABEL}`]);
    });

    it("opens the video the link names too at its place in that one playlist, Up next the rest of it; Back shows the playlist", async () => {
      fake.defaults = [
        freeVideos({ address: FREE_AT, text: ONE_PLAYLIST_TEXT }),
      ];
      await render([], { address: OLIVER, playlist: FREE_AT });

      const onPage = [
        query(".watch-title")?.textContent,
        rowTitles(".up-next"),
        query(".up-next-from")?.textContent,
      ];

      await click(button("Back"));

      expect(onPage).toStrictEqual([
        OLIVER_TITLE,
        [LEGO_TITLE],
        "From All films",
      ]);
      expect(query(".playlist-title")?.textContent).toBe("All films");
    });

    it.each([
      [
        "another catalog, the default ones at their addresses",
        (): void => {
          fake.defaults = [freeVideos({ address: FREE_AT })];
        },
        SHARED_AT,
      ],
      [
        "a default catalog's address, on an older OS, which gives the default catalogs none",
        (): void => {
          fake.defaults = [freeVideos()];
        },
        FREE_AT,
      ],
    ])(
      "reads the catalog a link names from the network as before, with Import (%s)",
      async (_case, given, address) => {
        const shared = new TextEncoder().encode(
          JSON.stringify({
            title: "Lisbon trip",
            version: 1,
            videos: [{ id: "v-tram", source: { address: OWN }, title: "Tram" }],
          })
        );

        given();
        fake.autonomi.head.mockResolvedValue({
          contentType: "application/json",
          size: shared.length,
        });
        await render([], { playlist: address });

        const reading = query("[aria-busy=true] [role=status]")?.textContent;

        act(() =>
          downloads.at(-1)?.resolve({
            bytes: new Uint8Array(shared).buffer,
            contentType: "application/json",
            size: shared.length,
          })
        );
        await settle();

        expect(reading).toBe(OPENING_PLAYLIST_TEXT);
        expect(networkReads()).toStrictEqual([[address], [address]]);
        expect(query(".catalog-line")?.textContent).toBe(
          `${NOT_IN_LIBRARY_TEXT}${IMPORT_LABEL}`
        );
        expect(requested("catalogs.show")).toStrictEqual([]);
      }
    );
  });

  describe("an OS without default catalogs", () => {
    it("shows the folder's catalog alone, made empty when it has none, and asks the pack for no starter", async () => {
      fake.defaults = undefined;
      withFolder();
      await render();

      expect(folderCatalog()).toStrictEqual({
        ...emptyCatalog(),
        title: OWN_CATALOG_TITLE,
      });
      expect(cardTitles()).toStrictEqual([]);
      expect(requested("files.text")).toStrictEqual([]);
      expect(requested("catalogs.defaults")).toStrictEqual([]);
    });

    it("asks for a folder on the whole page with no folder chosen, as before", async () => {
      fake.defaults = undefined;
      fake.grants["files.folder"] = true;
      await render();

      expect(container.textContent).toContain(FOLDER_TITLE);
      expect(query(".home-note")).toBeNull();
    });
  });
});
