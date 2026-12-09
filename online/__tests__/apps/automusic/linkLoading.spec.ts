import { act } from "react";
import { installFakeOs, osError } from "__tests__/apps/automusic/fakeOs";
import {
  ADDRESS_1,
  ADDRESS_3,
  ALBUM_ONE_LABEL,
  button,
  CATALOG,
  click,
  fake,
  FREE_MUSIC,
  FREE_MUSIC_ADDRESS,
  freeMusic,
  mount,
  query,
  scene,
  settle,
  unmount,
} from "__tests__/apps/automusic/harness";
import { LINKED_PROBLEM_TITLE } from "apps/automusic/LinkedCatalog";
import {
  OPENING_PLAYLIST_TEXT,
  OPENING_SONG_TEXT,
  openingText,
} from "apps/automusic/LinkLoading";
import {
  type AutonomiFile,
  type Os,
  type OsDefaultCatalog,
  type OsEventMap,
  type OsLink,
  type OsWindow,
} from "apps/automusic/os";
import { SETTINGS_TITLE } from "apps/automusic/SettingsPage";


const ADDRESS_9 = "9".repeat(64);
const ROAD_TRIP_ADDRESS = "a".repeat(64);
const OTHER_ADDRESS = "b".repeat(64);
const ROAD_TRIP = JSON.stringify({
  playlists: [
    { id: "p-roadtrip0000", title: "Road trip", tracks: ["t-openroad0000"] },
  ],
  title: "Road trip",
  tracks: [
    {
      album: "Highway",
      artist: "Friend",
      id: "t-openroad0000",
      source: { address: "c".repeat(64) },
      title: "Open road",
    },
  ],
  version: 1,
});
const SHELF_TOP = 480;

let scrolled: [null | string, unknown][];
let pages: string[];

const pageNow = (): string => {
  const page = query(".page") as HTMLElement | undefined;
  const loading = query('.page .link-loading [role="status"]');
  const greeting = query(".page h1.greeting")?.textContent;
  const title = query(".page .hero-title")?.textContent;
  const says = query(".page section.empty h2")?.textContent;

  if (loading) return `Loading: ${loading.textContent ?? ""}`;
  if (query(".page .skeleton-page")) return "Tiles";
  if (greeting === SETTINGS_TITLE) return "Settings";
  if (greeting !== undefined) {
    return page?.scrollTop === SHELF_TOP ? "Home at Free music" : "Home";
  }
  if (title) return `Page: ${title}`;
  if (query('.page section[aria-label="Now Playing"]')) return "Now Playing";

  return says ? `Says: ${says}` : "Other";
};

const notePage = (): void => {
  const now = pageNow();

  if (pages[pages.length - 1] !== now) pages.push(now);
};

const barsShown = (): boolean[] => [
  query('nav[aria-label="Main"]') !== undefined,
  query('.top-bar button[aria-label="Settings"]') !== undefined,
  query("footer.now-playing") !== undefined,
];

const askedFor = (address: string): boolean =>
  fake().media.open.mock.calls.some(([asked]) => asked === address) ||
  fake().autonomi.download.mock.calls.some(([asked]) => asked === address);

const linkGiven = async (link: OsLink): Promise<void> => {
  act(() => fake().emit("link", { link }));
  await settle();
};

const later = <T = void>(): [Promise<T>, (value: T) => Promise<void>] => {
  let settleWith: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    settleWith = resolve;
  });

  return [
    promise,
    async (value) => {
      act(() => settleWith?.(value));
      await settle();
    },
  ];
};

const spinsIn = (rules: readonly CSSRule[]): string[] => [
  ...new Set(
    rules
      .filter((rule): rule is CSSStyleRule => "selectorText" in rule)
      .filter(({ selectorText }) =>
        selectorText.endsWith(".link-loading .spinner")
      )
      .map(({ style }) => style.getPropertyValue("animation"))
  ),
];

const osCatalogs = (): NonNullable<Os["catalogs"]> => {
  const catalogs = (window as OsWindow).os?.catalogs;

  if (!catalogs) throw new Error("No os.catalogs");

  return catalogs;
};

const open = async ({
  defaults = [],
  held = false,
  launch = {},
}: {
  defaults?: OsDefaultCatalog[];
  held?: boolean;
  launch?: OsEventMap["launch"];
} = {}): Promise<() => Promise<void>> => {
  let letGo: () => Promise<void> = settle;

  scene.fake = installFakeOs();
  scene.fake.grants = { "files.folder": true };
  scene.fake.defaultCatalogs = defaults;
  scene.fake.grantFolder();
  scene.fake.addFolderFile("AutoMusic.json", CATALOG);
  if (held) {
    const catalogs = osCatalogs();
    const answer = catalogs.defaults;
    const [answered, letAnswer] = later();

    jest.spyOn(catalogs, "defaults").mockImplementation(async () => {
      await answered;

      return answer();
    });
    letGo = letAnswer;
  }
  scene.fake.emit("launch", launch);
  pages = [];
  await mount(notePage);

  return letGo;
};

const servesLater = (contents: string): (() => Promise<void>) => {
  const bytes = new TextEncoder().encode(contents);
  const [downloaded, letDownload] = later<AutonomiFile>();

  fake().autonomi.head.mockResolvedValue({
    contentType: "application/json",
    size: bytes.length,
  });
  fake().autonomi.download.mockReturnValue(downloaded);

  return () =>
    letDownload({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "application/json",
      size: bytes.length,
    });
};

const holdShow = (): (() => Promise<void>) => {
  const catalogs = osCatalogs();
  const answer = catalogs.show;
  const [answered, letAnswer] = later();

  jest.spyOn(catalogs, "show").mockImplementation(async (id) => {
    await answered;

    return answer(id);
  });

  return letAnswer;
};

describe("the loading view while what a link names opens", () => {
  beforeEach(() => {
    scrolled = [];
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value(this: HTMLElement, options?: unknown) {
        scrolled.push([this.getAttribute("aria-label"), options]);

        const page = this.closest<HTMLElement>(".page");

        if (page) page.scrollTop = SHELF_TOP;
      },
    });
  });

  afterEach(() => {
    unmount();
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("shows it from a launch's link to a song until the song's album page shows, in the page's place, the bars as they are: no tiles, no Home first", async () => {
    const letGo = await open({
      held: true,
      launch: { link: { address: ADDRESS_1, start: 30 } },
    });

    expect([pageNow(), barsShown()]).toStrictEqual([
      `Loading: ${OPENING_SONG_TEXT}`,
      [true, true, true],
    ]);

    await letGo();

    expect(pages).toStrictEqual([
      "Tiles",
      `Loading: ${OPENING_SONG_TEXT}`,
      "Page: Album One",
    ]);
    expect(askedFor(ADDRESS_1)).toBe(true);
  });

  it("shows it from a launch's link to a song the library does not list until Now Playing shows", async () => {
    const letGo = await open({
      held: true,
      launch: { link: { address: ADDRESS_9, title: "A friend's song" } },
    });

    await letGo();

    expect([pages, askedFor(ADDRESS_9)]).toStrictEqual([
      ["Tiles", `Loading: ${OPENING_SONG_TEXT}`, "Now Playing"],
      true,
    ]);
  });

  it("shows it from a launch's link that comes after the default catalogs, no folder chosen: the window ready as the link comes, yet no Home first", async () => {
    scene.fake = installFakeOs();
    scene.fake.defaultCatalogs = [freeMusic()];
    pages = [];
    await mount(notePage);

    expect(pageNow()).toBe("Tiles");

    act(() => fake().emit("launch", { link: { address: ADDRESS_3 } }));
    await settle();

    expect(pages).toStrictEqual([
      "Tiles",
      `Loading: ${OPENING_SONG_TEXT}`,
      "Page: Goldberg Variations",
    ]);
  });

  it("shows it from a launch's link to a shared catalog while the window gets ready and the catalog is read, until its page shows", async () => {
    const letGo = await open({
      held: true,
      launch: { link: { playlist: ROAD_TRIP_ADDRESS, title: "Road trip" } },
    });
    const letBytesCome = servesLater(ROAD_TRIP);

    await letGo();

    expect([
      pageNow(),
      fake().autonomi.head.mock.calls.map(([asked]) => asked),
    ]).toStrictEqual([
      `Loading: ${OPENING_PLAYLIST_TEXT}`,
      [ROAD_TRIP_ADDRESS],
    ]);

    await letBytesCome();

    expect(pages).toStrictEqual([
      "Tiles",
      `Loading: ${OPENING_PLAYLIST_TEXT}`,
      "Page: Road trip",
    ]);
  });

  it("gives its place to why a catalog a launch's link shares cannot be shown", async () => {
    const letGo = await open({
      held: true,
      launch: { link: { playlist: ROAD_TRIP_ADDRESS } },
    });

    await letGo();

    expect([
      pages,
      query('.page section.empty [role="alert"]')?.textContent,
    ]).toStrictEqual([
      [
        "Tiles",
        `Loading: ${OPENING_PLAYLIST_TEXT}`,
        `Says: ${LINKED_PROBLEM_TITLE}`,
      ],
      "No network in tests.",
    ]);
  });

  it("ends when the user goes elsewhere before the window is ready; the link opens once it is, as before", async () => {
    const letGo = await open({
      held: true,
      launch: { link: { address: ADDRESS_1 } },
    });

    await click(button("Settings"));

    expect(pageNow()).toBe("Settings");

    await letGo();

    expect(pages).toStrictEqual([
      "Tiles",
      `Loading: ${OPENING_SONG_TEXT}`,
      "Settings",
      "Page: Album One",
    ]);
  });

  it("shows it for a link for the window open already while the catalog the link shares is read, the bars as they are; going elsewhere ends it", async () => {
    await open();

    const letBytesCome = servesLater(ROAD_TRIP);

    pages = [];
    await linkGiven({ playlist: ROAD_TRIP_ADDRESS, title: "Road trip" });

    expect([pageNow(), barsShown()]).toStrictEqual([
      `Loading: ${OPENING_PLAYLIST_TEXT}`,
      [true, true, true],
    ]);

    await letBytesCome();

    expect(pages).toStrictEqual([
      "Home",
      `Loading: ${OPENING_PLAYLIST_TEXT}`,
      "Page: Road trip",
    ]);

    servesLater(ROAD_TRIP);
    await linkGiven({ playlist: OTHER_ADDRESS });

    expect(pageNow()).toBe(`Loading: ${OPENING_PLAYLIST_TEXT}`);

    await click(button("Home"));

    expect(pageNow()).toBe("Home");
  });

  it("shows none for a song a link names for the window open already: its album page at once", async () => {
    await open();
    pages = [];
    await linkGiven({ address: ADDRESS_1 });

    expect(pages).toStrictEqual(["Home", "Page: Album One"]);
  });

  it("shows none on a plain launch: the tiles while the library is read, then Home", async () => {
    const letGo = await open({ held: true });

    expect(pageNow()).toBe("Tiles");

    await letGo();

    expect(pages).toStrictEqual(["Tiles", "Home"]);
  });

  it("shows a default catalog a link shares for the window open already on Home at its shelf, scrolled into view at once as Home is first drawn: no loading view, no other part of Home first", async () => {
    await open({ defaults: [freeMusic(false, FREE_MUSIC_ADDRESS)] });
    await click(button(ALBUM_ONE_LABEL));
    pages = [];
    await linkGiven({ playlist: FREE_MUSIC_ADDRESS, title: FREE_MUSIC });

    expect(pages).toStrictEqual(["Page: Album One", "Home at Free music"]);
    expect(scrolled).toStrictEqual([
      [FREE_MUSIC, { behavior: "instant", block: "start" }],
    ]);
  });

  it("shows a default catalog a launch's link shares on Home at its shelf once the window is ready, the loading view until then, never Home first", async () => {
    const letGo = await open({
      defaults: [freeMusic(false, FREE_MUSIC_ADDRESS)],
      held: true,
      launch: { link: { playlist: FREE_MUSIC_ADDRESS } },
    });

    await letGo();

    expect(pages).toStrictEqual([
      "Tiles",
      `Loading: ${OPENING_PLAYLIST_TEXT}`,
      "Home at Free music",
    ]);
    expect(fake().autonomi.head).not.toHaveBeenCalled();
  });

  it("keeps it on the Home of a hidden default catalog a link shares until the OS has shown the catalog again, or refused", async () => {
    await open({ defaults: [freeMusic(true, FREE_MUSIC_ADDRESS)] });
    await click(button(ALBUM_ONE_LABEL));

    const letShow = holdShow();

    pages = [];
    await linkGiven({ playlist: FREE_MUSIC_ADDRESS });

    expect(pageNow()).toBe(`Loading: ${OPENING_PLAYLIST_TEXT}`);

    await letShow();

    expect(pages).toStrictEqual([
      "Page: Album One",
      `Loading: ${OPENING_PLAYLIST_TEXT}`,
      "Home at Free music",
    ]);

    await click(button(`Hide ${FREE_MUSIC}`));
    await click(button(ALBUM_ONE_LABEL));
    fake().failNext.set("catalogs.show", osError("denied", "Not now"));
    pages = [];
    await linkGiven({ playlist: FREE_MUSIC_ADDRESS });

    expect([pages, query(".toast")?.textContent]).toStrictEqual([
      ["Page: Album One", `Loading: ${OPENING_PLAYLIST_TEXT}`, "Home"],
      "Free music could not be shown again: Not now.",
    ]);
  });

  it("says its line as a status, its ring hidden from screen readers, turning but still for those who prefer no motion", async () => {
    await open({ held: true, launch: { link: { address: ADDRESS_9 } } });

    const rules = [...document.styleSheets].flatMap((sheet) => [
      ...sheet.cssRules,
    ]);
    const stillFor = rules
      .filter(
        (rule): rule is CSSMediaRule =>
          "media" in rule &&
          (rule as CSSMediaRule).media.mediaText.includes(
            "prefers-reduced-motion: reduce"
          )
      )
      .flatMap((rule) => spinsIn([...rule.cssRules]));

    expect([
      query('.page .link-loading [role="status"]')?.textContent,
      query(".page .link-loading .spinner")?.getAttribute("aria-hidden"),
      spinsIn(rules),
      stillFor,
    ]).toStrictEqual([
      "Opening the shared song…",
      "true",
      ["am-spin 0.9s linear infinite"],
      ["none"],
    ]);
    expect([
      openingText({ address: ADDRESS_9 }),
      openingText({ address: ADDRESS_9, playlist: ROAD_TRIP_ADDRESS }),
      openingText({ playlist: ROAD_TRIP_ADDRESS }),
    ]).toStrictEqual([
      OPENING_SONG_TEXT,
      "Opening the shared playlist…",
      OPENING_PLAYLIST_TEXT,
    ]);
  });
});
