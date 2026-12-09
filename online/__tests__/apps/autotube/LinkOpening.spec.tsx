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
import { shortAddress } from "apps/autotube/format";
import { PROBLEM_TITLE } from "apps/autotube/Home";
import { TRY_AGAIN_LABEL } from "apps/autotube/LinkedPlaylist";
import {
  OPENING_PLAYLIST_TEXT,
  OPENING_VIDEO_TEXT,
} from "apps/autotube/LinkOpening";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import { CONNECTING_TEXT } from "apps/autotube/media";
import {
  type AutonomiFile,
  type LaunchFile,
  type Os,
  type OsDefaultCatalog,
  type OsLink,
  type OsWindow,
} from "apps/autotube/os";
import { loadSettings } from "apps/autotube/settings";
import { DOWNLOADING_TEXT } from "apps/autotube/useLoadCatalog";


const STRANGER = "5".repeat(64);
const NAME = "AutoTube.json";
const SHIPPED = shippedVideosText();
const SHARED_AT = "c".repeat(64);
const TRAM = "a".repeat(64);
const CASTLE = "b".repeat(64);
const BEACH = "d".repeat(64);
const SHARED = {
  playlists: [{ id: "p-1", title: "Trip", videos: ["v-b", "v-a", "v-c"] }],
  title: "Lisbon trip",
  version: 1,
  videos: [
    { id: "v-a", source: { address: TRAM }, title: "Tram 28" },
    { id: "v-b", source: { address: CASTLE }, title: "Castle" },
    { id: "v-c", source: { address: BEACH }, title: "Beach" },
  ],
};
const FREE_AT = "f".repeat(64);
const NIGHT_TITLE = "Night of the Living Dead";
const OLIVER_TITLE = "Oliver Twist";

const freeVideos = (
  fields: Partial<OsDefaultCatalog> = {}
): OsDefaultCatalog => ({
  from: "os",
  hidden: false,
  id: "free-videos",
  kind: "videos",
  text: JSON.stringify({
    playlists: [
      { id: "p-all", title: "All films", videos: ["v-night", "v-oliver"] },
    ],
    title: "Free videos",
    version: 1,
    videos: [
      {
        id: "v-night",
        source: { address: "1".repeat(64) },
        title: NIGHT_TITLE,
      },
      {
        id: "v-oliver",
        source: { address: "2".repeat(64) },
        title: OLIVER_TITLE,
      },
    ],
  }),
  title: "Free videos",
  ...fields,
});

const HOME = ".home, [aria-label='Loading videos']";
const OPENING = ".link-opening";

let fake: FakeOs;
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

const render = async (link?: OsLink, file?: LaunchFile): Promise<void> => {
  fake.emit("launch", { ...(file && { file }), ...(link && { link }) });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
  await settle();
};

const query = (selector: string): HTMLElement | null =>
  container.querySelector<HTMLElement>(selector);

const opening = (): HTMLElement | null => query(OPENING);

const said = (): string | undefined =>
  opening()?.querySelector("[role=status]")?.textContent ?? undefined;

const saysIt = (): boolean => opening() !== null;

const inPagesPlace = (): boolean => {
  const page = query("main.content");

  return page?.childElementCount === 1 && page.firstElementChild === opening();
};

const button = (name: string, within: ParentNode = container): Element => {
  const match = [...within.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  );

  if (!match) throw new Error(`No button "${name}"`);

  return match;
};

const railButton = (name: string): Element =>
  button(name, query("nav.rail") ?? container);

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

const railCurrent = (): string | undefined =>
  query("nav.rail [aria-current=page]")?.textContent ?? undefined;

const cardTitles = (): string[] =>
  [...container.querySelectorAll("[role=link][data-video]")].map(
    (card) => card.getAttribute("aria-label") ?? ""
  );

const rowTitles = (within = "main"): string[] =>
  [...container.querySelectorAll(`${within} .row-title`)].map(
    ({ textContent }) => textContent ?? ""
  );

const downloaded = (): string[] =>
  fake.autonomi.download.mock.calls.map(([address]) => address);
const headed = (): string[] =>
  fake.autonomi.head.mock.calls.map(([address]) => address);

const linkArrives = async (link: OsLink): Promise<void> => {
  act(() => fake.emit("link", { link }));
  await settle();
};

const holdDefaults = (): (() => Promise<void>) => {
  const frame = window as OsWindow;
  const os = frame.os as Os;
  const { catalogs } = os;
  const asked = catalogs?.defaults;
  let answer: (() => void) | undefined;
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });

  if (!catalogs || !asked) throw new Error("No default catalogs");

  frame.os = {
    ...os,
    catalogs: {
      ...catalogs,
      defaults: async () => {
        await answered;

        return asked();
      },
    },
  };

  return async () => {
    act(() => answer?.());
    await settle();
  };
};

const sharesCatalogLater = (): (() => Promise<void>) => {
  const bytes = new TextEncoder().encode(JSON.stringify(SHARED));
  let arrive: (() => void) | undefined;
  const pending = new Promise<AutonomiFile>((resolve) => {
    arrive = () =>
      resolve({
        bytes: new Uint8Array(bytes).buffer,
        contentType: "application/json",
        size: bytes.length,
      });
  });

  fake.autonomi.head.mockResolvedValue({
    contentType: "application/json",
    size: bytes.length,
  });
  fake.autonomi.download.mockImplementation((address) =>
    address === SHARED_AT
      ? pending
      : new Promise(() => {
          // empty
        })
  );

  return async () => {
    act(() => arrive?.());
    await settle();
  };
};

const watchDrawn = (): (() => { home: boolean; opening: boolean }) => {
  const drawn = { home: false, opening: false };
  const look = (records: MutationRecord[]): void =>
    records.forEach(({ addedNodes }) =>
      addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches(OPENING) || node.querySelector(OPENING)) {
          drawn.opening = true;
        }
        if (node.matches(HOME) || node.querySelector(HOME)) drawn.home = true;
      })
    );
  const observer = new MutationObserver(look);

  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    look(observer.takeRecords());
    observer.disconnect();

    return drawn;
  };
};

const pageCss = (): string =>
  [...document.querySelectorAll("style")]
    .map(({ textContent }) => textContent ?? "")
    .join("");

describe("autoTube's pack saying what a link opens until its page shows", () => {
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
  });

  beforeEach(() => {
    window.localStorage.clear();
    act(() => loadSettings());
    forgetChosenFiles();
    fake = installFakeOs();
    fake.autonomi.download.mockReturnValue(
      new Promise(() => {
        // empty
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

  describe("as the window opens by a link", () => {
    it("says it opens the shared video in place of Home while the window's catalogs are read, its top bar and rail as they are, until the video's page shows, which starts by itself", async () => {
      fake.defaults = [freeVideos()];

      const answer = holdDefaults();

      await render({ address: STRANGER, title: "Tram 28" });

      const meanwhile = [
        said(),
        inPagesPlace(),
        opening()?.getAttribute("aria-busy"),
        query(".video-page") === null,
        railCurrent(),
        [...container.querySelectorAll("nav.rail button")].map(
          ({ textContent }) => textContent
        ),
        Boolean(button("AutoTube home")),
        Boolean(button("Search videos")),
      ];

      await answer();

      expect(meanwhile).toStrictEqual([
        OPENING_VIDEO_TEXT,
        true,
        "true",
        true,
        undefined,
        ["Home", "Playlists", "Import", "Settings"],
        true,
        true,
      ]);
      expect([
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        downloaded(),
        saysIt(),
      ]).toStrictEqual(["Tram 28", CONNECTING_TEXT, [STRANGER], false]);
    });

    it("says it opens the shared video while the catalog it was opened with is read, Home never drawn after the launch", async () => {
      const file = fake.addFile(NAME, SHIPPED);
      const frame = window as OsWindow;
      const os = frame.os as Os;
      let release: (() => void) | undefined;

      frame.os = {
        ...os,
        request: (method, params, transfer) =>
          method === "fs.read"
            ? new Promise((resolve, reject) => {
                release = () => {
                  os.request(method, params, transfer)
                    .then(resolve)
                    .catch(reject);
                };
              })
            : os.request(method, params, transfer),
      };
      await render(
        { address: STRANGER },
        { ...file, bytes: undefined as unknown as ArrayBuffer }
      );

      const meanwhile = [said(), inPagesPlace()];
      const drawn = watchDrawn();

      act(() => release?.());
      await settle();

      expect(meanwhile).toStrictEqual([OPENING_VIDEO_TEXT, true]);
      expect(drawn()).toStrictEqual({ home: false, opening: false });
      expect([query("h1")?.textContent, saysIt()]).toStrictEqual([
        shortAddress(STRANGER),
        false,
      ]);
    });

    it("says it opens the shared playlist while the window's catalogs are read, then while the catalog is read, in one place all along, until the playlist's page shows", async () => {
      fake.defaults = [freeVideos()];

      const answer = holdDefaults();
      const arrive = sharesCatalogLater();

      await render({ playlist: SHARED_AT, title: "Road trip" });

      const first = opening();
      const atFirst = [said(), inPagesPlace(), headed()];

      await answer();

      const reading = [
        said(),
        opening() === first,
        inPagesPlace(),
        headed(),
        downloaded(),
      ];

      await arrive();

      expect(atFirst).toStrictEqual([OPENING_PLAYLIST_TEXT, true, []]);
      expect(reading).toStrictEqual([
        OPENING_PLAYLIST_TEXT,
        true,
        true,
        [SHARED_AT],
        [SHARED_AT],
      ]);
      expect([
        query(".playlist-title")?.textContent,
        rowTitles(),
        saysIt(),
      ]).toStrictEqual(["Trip", ["Castle", "Tram 28", "Beach"], false]);
    });

    it("says it opens the shared video where a playlist link names one too, until that video's page shows, its place in the playlist kept", async () => {
      const arrive = sharesCatalogLater();

      await render({ address: TRAM, playlist: SHARED_AT });

      const meanwhile = [said(), inPagesPlace()];

      await arrive();

      expect(meanwhile).toStrictEqual([OPENING_VIDEO_TEXT, true]);
      expect([
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        rowTitles(".up-next"),
        saysIt(),
      ]).toStrictEqual(["Tram 28", CONNECTING_TEXT, ["Beach"], false]);
    });

    it("says it opens the video a later link names in the catalog being read, until that video's page shows, the catalog read once", async () => {
      const arrive = sharesCatalogLater();

      await render({ playlist: SHARED_AT });

      const before = said();

      await linkArrives({ address: CASTLE, playlist: SHARED_AT });

      const later = said();

      await arrive();

      expect([before, later]).toStrictEqual([
        OPENING_PLAYLIST_TEXT,
        OPENING_VIDEO_TEXT,
      ]);
      expect([query("h1")?.textContent, saysIt(), headed()]).toStrictEqual([
        "Castle",
        false,
        [SHARED_AT],
      ]);
    });

    it("shows why the catalog a link names cannot be read in its place, with Try again and Home, as before; Try again reads it on its own page", async () => {
      let refuse: (() => void) | undefined;

      fake.autonomi.head.mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          refuse = () =>
            reject(osError("not-found", "Nothing is stored at that address"));
        })
      );
      await render({ playlist: SHARED_AT });

      const meanwhile = said();

      act(() => refuse?.());
      await settle();

      const failed = [
        saysIt(),
        query("[aria-label=Catalog] h2")?.textContent,
        query("[aria-label=Catalog] [role=alert]")?.textContent,
        [...container.querySelectorAll("[aria-label=Catalog] button")].map(
          ({ textContent }) => textContent
        ),
      ];

      sharesCatalogLater();
      await click(button(TRY_AGAIN_LABEL));

      expect(meanwhile).toBe(OPENING_PLAYLIST_TEXT);
      expect(failed).toStrictEqual([
        false,
        PROBLEM_TITLE,
        "Nothing is stored at that address.",
        [TRY_AGAIN_LABEL, "Home"],
      ]);
      expect([
        saysIt(),
        query(".empty h2")?.textContent,
        query(".empty [role=status]")?.textContent,
      ]).toStrictEqual([false, shortAddress(SHARED_AT), DOWNLOADING_TEXT]);
    });

    it("draws no Home before the playlist of one of the default catalogs a link names: it says what it opens while the default catalogs are read, then shows its page, nothing read from the network", async () => {
      fake.defaults = [freeVideos({ address: FREE_AT })];

      const answer = holdDefaults();

      await render({ playlist: FREE_AT });

      const meanwhile = [said(), inPagesPlace()];
      const drawn = watchDrawn();

      await answer();

      expect(meanwhile).toStrictEqual([OPENING_PLAYLIST_TEXT, true]);
      expect(drawn()).toStrictEqual({ home: false, opening: false });
      expect([
        query(".playlist-title")?.textContent,
        rowTitles(),
        saysIt(),
        headed(),
        downloaded(),
      ]).toStrictEqual([
        "All films",
        [NIGHT_TITLE, OLIVER_TITLE],
        false,
        [],
        [],
      ]);
    });

    it.each([
      ["a plain launch", (): LaunchFile | undefined => undefined],
      [
        "a launch with a file",
        (): LaunchFile | undefined => fake.addFile(NAME, SHIPPED),
      ],
    ])(
      "says nothing on %s, whose catalogs are read on Home",
      async (_case, fileOf) => {
        fake.defaults = [freeVideos()];

        const answer = holdDefaults();
        const drawn = watchDrawn();

        await render(undefined, fileOf());

        const meanwhile = query(HOME) !== null;

        await answer();

        expect(meanwhile).toBe(true);
        expect(drawn()).toStrictEqual({ home: true, opening: false });
        expect([query(".home") !== null, railCurrent()]).toStrictEqual([
          true,
          "Home",
        ]);
      }
    );
  });

  describe("by a later link, the window open already", () => {
    it("says what it opens in place of the page on show until its page shows: a playlist, its catalog read", async () => {
      fake.defaults = [freeVideos()];
      await render();

      const before = [query(".home") !== null, saysIt()];
      const arrive = sharesCatalogLater();

      await linkArrives({ playlist: SHARED_AT, title: "Road trip" });

      const meanwhile = [said(), inPagesPlace()];

      await arrive();

      expect(before).toStrictEqual([true, false]);
      expect(meanwhile).toStrictEqual([OPENING_PLAYLIST_TEXT, true]);
      expect([query(".playlist-title")?.textContent, saysIt()]).toStrictEqual([
        "Trip",
        false,
      ]);
    });

    it("says what it opens while the window's catalogs are read, after a plain launch that said nothing, until the video's page shows", async () => {
      fake.defaults = [freeVideos()];

      const answer = holdDefaults();

      await render();

      const plain = [saysIt(), query("[aria-label='Loading videos']") !== null];

      await linkArrives({ address: STRANGER, title: "Later" });

      const meanwhile = [said(), inPagesPlace()];

      await answer();

      expect(plain).toStrictEqual([false, true]);
      expect(meanwhile).toStrictEqual([OPENING_VIDEO_TEXT, true]);
      expect([query("h1")?.textContent, saysIt()]).toStrictEqual([
        "Later",
        false,
      ]);
    });

    it.each([
      [
        "a video's page at once",
        { address: STRANGER },
        (): string | undefined => query("h1")?.textContent ?? undefined,
        shortAddress(STRANGER),
      ],
      [
        "the playlist of one of the default catalogs at once, nothing read",
        { playlist: FREE_AT },
        (): string | undefined =>
          query(".playlist-title")?.textContent ?? undefined,
        "All films",
      ],
    ])(
      "says nothing where it opens %s",
      async (_case, link, shown, expected) => {
        fake.defaults = [freeVideos({ address: FREE_AT })];
        await render();

        const drawn = watchDrawn();

        await linkArrives(link);

        expect(drawn().opening).toBe(false);
        expect(shown()).toBe(expected);
      }
    );
  });

  describe("gone elsewhere from", () => {
    it.each([
      [
        "the rail's Home: Home",
        (): Element => railButton("Home"),
        (): unknown[] => [query(".home") !== null, railCurrent()],
        [true, "Home"],
      ],
      [
        "the top bar's AutoTube home: Home",
        (): Element => button("AutoTube home"),
        (): unknown[] => [query(".home") !== null, railCurrent()],
        [true, "Home"],
      ],
      [
        "Back: Home, where it was",
        (): Element => button("Back"),
        (): unknown[] => [query(".home") !== null, railCurrent()],
        [true, "Home"],
      ],
      [
        "the rail's Settings: Settings",
        (): Element => railButton("Settings"),
        (): unknown[] => [query(".settings-page") !== null, railCurrent()],
        [true, "Settings"],
      ],
    ])(
      "ends with %s, the catalog read later opening nothing",
      async (_case, way, shown, expected) => {
        fake.defaults = [freeVideos()];

        const arrive = sharesCatalogLater();

        await render({ playlist: SHARED_AT });

        const meanwhile = said();

        await click(way());

        const there = [saysIt(), ...shown()];

        await arrive();

        expect(meanwhile).toBe(OPENING_PLAYLIST_TEXT);
        expect(there).toStrictEqual([false, ...expected]);
        expect([query(".playlist-page") === null, ...shown()]).toStrictEqual([
          true,
          ...expected,
        ]);
      }
    );

    it("ends with a search typed: what it finds on Home", async () => {
      fake.defaults = [freeVideos()];
      sharesCatalogLater();
      await render({ playlist: SHARED_AT });

      const meanwhile = said();
      const search =
        container.querySelector<HTMLInputElement>("input[type=search]");

      if (!search) throw new Error("No search");

      await typeInto(search, "oliver");

      expect(meanwhile).toBe(OPENING_PLAYLIST_TEXT);
      expect([saysIt(), cardTitles()]).toStrictEqual([false, [OLIVER_TITLE]]);
    });

    it("ends with Home as the window opens, Home being on show behind it; the video the link names still opens once the window's catalogs are read, as before", async () => {
      fake.defaults = [freeVideos()];

      const answer = holdDefaults();

      await render({ address: STRANGER, title: "Tram 28" });

      const meanwhile = said();

      await click(railButton("Home"));

      const there = [
        saysIt(),
        query("[aria-label='Loading videos']") !== null,
        railCurrent(),
      ];

      await answer();

      expect(meanwhile).toBe(OPENING_VIDEO_TEXT);
      expect(there).toStrictEqual([false, true, "Home"]);
      expect([query("h1")?.textContent, saysIt()]).toStrictEqual([
        "Tram 28",
        false,
      ]);
    });
  });

  it("names what it says for a screen reader, its ring hidden from one, turning, and still for those who ask for less motion", async () => {
    sharesCatalogLater();
    await render({ playlist: SHARED_AT });

    const shown = opening();
    const css = pageCss();
    const [, app = "", ring = ""] =
      /(\.[\w-]+) \.link-opening \.spinner\s*\{([^}]*)\}/.exec(css) ?? [];
    const [, turning = ""] =
      /animation:\s*([\w-]+)\s+0\.9s linear infinite/.exec(ring) ?? [];

    expect([
      shown?.querySelector("[role=status]")?.textContent,
      shown?.querySelector(".spinner")?.getAttribute("aria-hidden"),
      shown?.querySelector(".spinner")?.textContent,
    ]).toStrictEqual([OPENING_PLAYLIST_TEXT, "true", ""]);
    expect([app, turning]).not.toContain("");
    expect(css).toMatch(
      new RegExp(
        `@keyframes ${turning}\\s*\\{\\s*to\\s*\\{\\s*transform:\\s*rotate\\(360deg\\)`
      )
    );
    expect(css).toMatch(
      new RegExp(
        `@media \\(prefers-reduced-motion: ?reduce\\)\\s*\\{\\s*\\${app} \\*,[^{]*\\{\\s*animation:\\s*none\\s*!important`
      )
    );
  });
});
