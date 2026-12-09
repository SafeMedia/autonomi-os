import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
  shippedVideosText,
} from "__tests__/apps/autotube/fakeOs";
import App, { addedCatalogText } from "apps/autotube/App";
import { NOT_JSON_TEXT } from "apps/autotube/catalog";
import { shortAddress } from "apps/autotube/format";
import { PROBLEM_TITLE } from "apps/autotube/Home";
import { addCatalogLabel, CATALOG_TAB_LABEL } from "apps/autotube/ImportSheet";
import {
  IMPORT_LABEL,
  NOT_IN_LIBRARY_TEXT,
  TRY_AGAIN_LABEL,
} from "apps/autotube/LinkedPlaylist";
import { OPENING_PLAYLIST_TEXT } from "apps/autotube/LinkOpening";
import { forgetChosenFiles } from "apps/autotube/localFiles";
import { CONNECTING_TEXT } from "apps/autotube/media";
import {
  type AutonomiFile,
  type Os,
  type OsLink,
  type OsWindow,
} from "apps/autotube/os";
import { loadSettings } from "apps/autotube/settings";
import {
  DOWNLOADING_TEXT,
  NOT_A_CATALOG_FILE_TEXT,
} from "apps/autotube/useLoadCatalog";
import { SHARE_LABEL } from "apps/autotube/VideoPage";


const LEGO = "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const LEGO_TITLE = "LEGO (sample from try.autonomi.com)";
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
const TWO_PLAYLISTS = [
  ...SHARED.playlists,
  { id: "p-2", title: "Day two", videos: ["v-c"] },
];

let fake: FakeOs;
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

const render = async (
  launchArguments: string[],
  catalog: false | string = SHIPPED,
  link?: OsLink
): Promise<void> => {
  const named = link === undefined ? {} : { link };

  if (catalog === false) {
    fake.emit("launch", { arguments: launchArguments, ...named });
  } else {
    const file = fake.addFile(NAME, catalog);

    catalogHandle = file.handle;
    fake.emit("launch", { arguments: launchArguments, file, ...named });
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<App />));
  mounted = true;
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

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const downloaded = (): string[] =>
  fake.autonomi.download.mock.calls.map(([address]) => address);

const headed = (): string[] =>
  fake.autonomi.head.mock.calls.map(([address]) => address);

const rowTitles = (within = "main"): string[] =>
  [...container.querySelectorAll(`${within} .row-title`)].map(
    ({ textContent }) => textContent ?? ""
  );

const catalogWrites = (): number =>
  fake.requests.filter(({ method }) => method === "fs.write").length;

const linkArrives = async (link: OsLink): Promise<void> => {
  act(() => fake.emit("link", { link }));
  await settle();
};

const sharesCatalogLater = (): (() => void) => {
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

  return () => act(() => arrive?.());
};

const sharesCatalog = (text = JSON.stringify(SHARED)): void => {
  const bytes = new TextEncoder().encode(text);

  fake.autonomi.head.mockResolvedValue({
    contentType: "application/json",
    size: bytes.length,
  });
  fake.autonomi.download.mockImplementation((address) =>
    address === SHARED_AT
      ? Promise.resolve({
          bytes: new Uint8Array(bytes).buffer,
          contentType: "application/json",
          size: bytes.length,
        })
      : new Promise(() => {
          // empty
        })
  );
};

type Written = {
  playlists: { videos: string[] }[];
  videos: { id: string; source: unknown }[];
};

const writtenCatalog = (): Written =>
  JSON.parse(fake.textOf(catalogHandle)) as Written;

const unnamedButtons = (): string[] =>
  [...container.querySelectorAll("button")]
    .filter(
      (element) =>
        !element.textContent?.trim() &&
        !element.getAttribute("aria-label")?.trim() &&
        !element.getAttribute("aria-labelledby")
    )
    .map((element) => element.outerHTML.slice(0, 80));

describe("autoTube's pack opened for a video", () => {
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

  it("opens the page of a video asked for by its address, which starts by itself", async () => {
    await render([LEGO.toUpperCase()]);

    expect([
      query("h1")?.textContent,
      query(".overlay [role=status]")?.textContent,
      downloaded(),
    ]).toStrictEqual([LEGO_TITLE, CONNECTING_TEXT, [LEGO]]);
  });

  it("waits for the catalog being read to open the video's entry in it", async () => {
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
    fake.emit("launch", {
      arguments: [LEGO],
      file: { ...file, bytes: undefined as unknown as ArrayBuffer },
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<App />));
    mounted = true;
    await settle();

    const whileRead = query("h1")?.textContent;

    act(() => release?.());
    await settle();

    expect(whileRead).toBeUndefined();
    expect(query("h1")?.textContent).toBe(LEGO_TITLE);
  });

  it("opens the video asked for once only: the catalog read again leaves the page on show", async () => {
    await render([STRANGER]);
    await click(button("Settings"));
    await click(button("Reload"));

    expect(query(".settings-page")).not.toBeNull();
    expect(query(".video-page")).toBeNull();
  });

  it("takes the first argument that is an Autonomi address or link, and none else", async () => {
    await render(["--open", "hello", `autonomi://${LEGO}`, STRANGER]);

    expect(query("h1")?.textContent).toBe(LEGO_TITLE);
  });

  it("stays home when no argument is an address", async () => {
    await render(["--open", "hello"]);

    expect(query(".video-page")).toBeNull();
    expect(downloaded()).toStrictEqual([]);
  });

  it("opens a video the catalog does not have as a temporary entry, writing nothing", async () => {
    await render([STRANGER]);

    expect(query("h1")?.textContent).toBe(shortAddress(STRANGER));
    expect(downloaded()).toStrictEqual([STRANGER]);
    expect(
      fake.requests.filter(({ method }) => method === "fs.write")
    ).toStrictEqual([]);
  });

  it("opens a video with no catalog open as a temporary entry", async () => {
    await render([STRANGER], false);

    expect(query("h1")?.textContent).toBe(shortAddress(STRANGER));
    expect(downloaded()).toStrictEqual([STRANGER]);
  });

  it("adds a temporary video to the catalog with Add to playlist", async () => {
    await render([STRANGER]);
    await click(button("Add to playlist"));
    await click(button("Samples"));

    const written = writtenCatalog();

    expect(written.videos.at(-1)?.source).toStrictEqual({ address: STRANGER });
    expect(written.playlists[0].videos).toStrictEqual([
      "v-ymws4ym6f2iu",
      written.videos.at(-1)?.id,
    ]);
  });

  it("adds a temporary video to a playlist by the entry its address has by then, adding none", async () => {
    await render([STRANGER]);

    const listed = JSON.parse(SHIPPED) as {
      videos: Record<string, unknown>[];
    };
    const file = fake.files.get(catalogHandle);

    if (!file) throw new Error("No catalog");

    listed.videos.push({
      id: "v-there",
      source: { address: STRANGER },
      title: "Already",
    });
    fake.files.set(catalogHandle, {
      ...file,
      bytes: new TextEncoder().encode(JSON.stringify(listed)),
      modified: file.modified + 1000,
    });
    await click(button("Add to playlist"));
    await click(button("Samples"));

    const written = writtenCatalog();

    expect(written.videos.map(({ id }) => id)).toStrictEqual(
      listed.videos.map(({ id }) => id)
    );
    expect(written.videos.at(-1)?.id).toBe("v-there");
    expect(written.playlists[0].videos).toStrictEqual([
      "v-ymws4ym6f2iu",
      "v-there",
    ]);
  });

  it("names every button of every page", async () => {
    await render([LEGO]);

    const onVideo = unnamedButtons();

    await click(button("Home"));

    const onHome = unnamedButtons();

    await click(button("Import"));

    const onImport = unnamedButtons();

    await click(button("Close"));
    await click(button("Playlists"));

    const onPlaylists = unnamedButtons();

    await click(button("Settings"));

    const onSettings = unnamedButtons();

    await click(button("Share…"));

    expect([onVideo, onHome, onImport, onPlaylists, onSettings]).toStrictEqual([
      [],
      [],
      [],
      [],
      [],
    ]);
    expect(unnamedButtons()).toStrictEqual([]);
  });

  describe("by a link", () => {
    it("opens the video a link names, by the link's title where the library has none, starting it by itself, with nothing said of the link while it starts", async () => {
      await render([`autonomi://${STRANGER}`], SHIPPED, {
        address: STRANGER,
        start: 83,
        title: "Tram 28",
      });

      expect([
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        downloaded(),
      ]).toStrictEqual(["Tram 28", CONNECTING_TEXT, [STRANGER]]);
      expect(catalogWrites()).toBe(0);
    });

    it("reads the link before the arguments, which an older OS sends alone", async () => {
      await render([`autonomi://${LEGO}`], SHIPPED, {
        address: STRANGER,
        title: "Tram 28",
      });

      expect(query("h1")?.textContent).toBe("Tram 28");
    });

    it("opens the video an older OS names in its arguments alone by its short address, starting it by itself too", async () => {
      await render([`autonomi://${STRANGER}`]);

      expect([
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        downloaded(),
      ]).toStrictEqual([shortAddress(STRANGER), CONNECTING_TEXT, [STRANGER]]);
    });

    it("names a video the library lists by its entry there, whatever the link calls it", async () => {
      await render([LEGO], SHIPPED, { address: LEGO, title: "Something else" });

      expect(query("h1")?.textContent).toBe(LEGO_TITLE);
    });

    it.each([
      [
        "under the link's title",
        { title: "Tram 28" },
        { address: STRANGER, title: "Tram 28" },
      ],
      [
        "under no title where it has only its address, short",
        {},
        { address: STRANGER },
      ],
    ])(
      "shares a video a link opened by copying a link of its own, %s",
      async (_case, named, shared) => {
        fake.shareOffered = true;
        await render([`autonomi://${STRANGER}`], SHIPPED, {
          address: STRANGER,
          ...named,
        });
        await click(button(SHARE_LABEL));

        expect(fake.share.link.mock.calls).toStrictEqual([[shared]]);
        expect(fake.copied).toHaveLength(1);
      }
    );

    it("shows the playlist of a catalog a link names at once, in its order, read as Import reads one, none of its videos downloaded", async () => {
      sharesCatalog();
      await render([], SHIPPED, { playlist: SHARED_AT, title: "Road trip" });

      expect(query(".playlist-title")?.textContent).toBe("Trip");
      expect(rowTitles()).toStrictEqual(["Castle", "Tram 28", "Beach"]);
      expect(query(".catalog-line")?.textContent).toBe(
        `${NOT_IN_LIBRARY_TEXT}${IMPORT_LABEL}`
      );
      expect([headed(), downloaded()]).toStrictEqual([
        [SHARED_AT],
        [SHARED_AT],
      ]);
      expect(catalogWrites()).toBe(0);
    });

    it.each([
      ["the link's title", { title: "Road trip" }, "Road trip"],
      [
        "its address, short, while the link gives no title",
        {},
        shortAddress(SHARED_AT),
      ],
    ])(
      "says what it does while it reads the catalog a link names again (Try again), under %s",
      async (_case, named, heading) => {
        const arrive = sharesCatalogLater();

        fake.autonomi.head.mockRejectedValueOnce(
          osError("not-found", "Nothing is stored at that address")
        );
        await render([], SHIPPED, { playlist: SHARED_AT, ...named });
        await click(button(TRY_AGAIN_LABEL));

        const reading = [
          query(".empty h2")?.textContent,
          query(".empty [role=status]")?.textContent,
          query(".empty")?.getAttribute("aria-busy"),
        ];

        arrive();
        await settle();

        expect(reading).toStrictEqual([heading, DOWNLOADING_TEXT, "true"]);
        expect(query(".playlist-title")?.textContent).toBe("Trip");
      }
    );

    it.each([
      [
        "two playlists",
        { ...SHARED, playlists: TWO_PLAYLISTS },
        {},
        "Lisbon trip",
      ],
      [
        "videos outside its only playlist",
        {
          ...SHARED,
          playlists: [{ id: "p-1", title: "Trip", videos: ["v-b", "v-a"] }],
        },
        {},
        "Lisbon trip",
      ],
      ["no playlist", { ...SHARED, playlists: [] }, {}, "Lisbon trip"],
      [
        "no title of its own: the link's",
        { playlists: TWO_PLAYLISTS, version: 1, videos: SHARED.videos },
        { title: "Road trip" },
        "Road trip",
      ],
      [
        "no title of its own, nor the link's: its address, short",
        { playlists: TWO_PLAYLISTS, version: 1, videos: SHARED.videos },
        {},
        shortAddress(SHARED_AT),
      ],
    ])(
      "shows all the videos of a catalog a link names, in its order, where it is not one playlist alone (%s)",
      async (_case, shared, named, title) => {
        sharesCatalog(JSON.stringify(shared));
        await render([], SHIPPED, { playlist: SHARED_AT, ...named });

        expect(query(".playlist-title")?.textContent).toBe(title);
        expect(rowTitles()).toStrictEqual(["Tram 28", "Castle", "Beach"]);
      }
    );

    it("keeps the playlist a link shows out of the library and the catalog: nothing written, its videos and playlist on no page of the user's", async () => {
      sharesCatalog();
      await render([], SHIPPED, { playlist: SHARED_AT });
      await click(button("Home"));

      const cards = [...container.querySelectorAll("[data-video]")].map(
        (card) => card.getAttribute("aria-label")
      );

      await click(button("Playlists"));

      expect(cards).toContain(LEGO_TITLE);
      expect(cards).not.toContain("Tram 28");
      expect(
        [...container.querySelectorAll(".card-title")].map(
          ({ textContent }) => textContent
        )
      ).not.toContain("Trip");
      expect(catalogWrites()).toBe(0);
    });

    it("plays a video of the playlist a link shows as it is clicked, Up next the rest of that playlist", async () => {
      sharesCatalog();
      await render([], SHIPPED, { playlist: SHARED_AT });
      act(() => {
        container
          .querySelector<HTMLElement>("[role=link][aria-label='Tram 28']")
          ?.click();
      });
      await settle();

      expect([
        query("h1")?.textContent,
        rowTitles(".up-next"),
        query(".up-next-from")?.textContent,
        downloaded(),
      ]).toStrictEqual(["Tram 28", ["Beach"], "From Trip", [SHARED_AT, TRAM]]);
    });

    it("names Up next of a video of all a catalog's videos as their page names them: by the link's title, the catalog having none", async () => {
      sharesCatalog(
        JSON.stringify({
          playlists: TWO_PLAYLISTS,
          version: 1,
          videos: SHARED.videos,
        })
      );
      await render([], SHIPPED, { playlist: SHARED_AT, title: "Road trip" });
      act(() => {
        container
          .querySelector<HTMLElement>("[role=link][aria-label='Tram 28']")
          ?.click();
      });
      await settle();

      expect([
        rowTitles(".up-next"),
        query(".up-next-from")?.textContent,
      ]).toStrictEqual([["Castle", "Beach"], "From Road trip"]);
    });

    it("opens the page of the video a playlist link names too as soon as the playlist is read, starting it by itself; Back shows the playlist", async () => {
      sharesCatalog();
      await render([`autonomi://${TRAM}`], SHIPPED, {
        address: TRAM,
        playlist: SHARED_AT,
        start: 30,
      });

      const onPage = [
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        rowTitles(".up-next"),
        query(".up-next-from")?.textContent,
        downloaded(),
      ];

      await click(button("Back"));

      expect(onPage).toStrictEqual([
        "Tram 28",
        CONNECTING_TEXT,
        ["Beach"],
        "From Trip",
        [SHARED_AT, TRAM],
      ]);
      expect(query(".playlist-title")?.textContent).toBe("Trip");
    });

    it("opens a video a playlist link names that the catalog does not list by its address alone, once the playlist is read", async () => {
      sharesCatalog();
      await render([], SHIPPED, {
        address: STRANGER,
        playlist: SHARED_AT,
      });

      expect([
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        downloaded(),
      ]).toStrictEqual([
        shortAddress(STRANGER),
        CONNECTING_TEXT,
        [SHARED_AT, STRANGER],
      ]);
    });

    it.each([
      [
        "the OS finds nothing there",
        (): void => {
          sharesCatalog();
          fake.autonomi.head.mockRejectedValueOnce(
            osError("not-found", "Nothing is stored at that address")
          );
        },
        "Nothing is stored at that address.",
      ],
      [
        "the file is no catalog",
        (): void => sharesCatalog("hello"),
        NOT_A_CATALOG_FILE_TEXT(NOT_JSON_TEXT),
      ],
    ])(
      "says why the catalog a link names cannot be read, as Import says it, with Try again and Home (%s)",
      async (_case, given, text) => {
        given();
        await render([], SHIPPED, { playlist: SHARED_AT });

        const failed = [
          query("[aria-label=Catalog] h2")?.textContent,
          query("[aria-label=Catalog] [role=alert]")?.textContent,
          [...container.querySelectorAll("[aria-label=Catalog] button")].map(
            ({ textContent }) => textContent
          ),
        ];

        sharesCatalog();
        await click(button(TRY_AGAIN_LABEL));

        expect(failed).toStrictEqual([
          PROBLEM_TITLE,
          text,
          [TRY_AGAIN_LABEL, "Home"],
        ]);
        expect(query(".playlist-title")?.textContent).toBe("Trip");
      }
    );

    it("imports the catalog a link shows only through Import's A catalog, which has it found, on Add", async () => {
      sharesCatalog();
      await render([], SHIPPED, { playlist: SHARED_AT });
      await click(button(IMPORT_LABEL));

      const sheet = query("[role=dialog][aria-modal=true]");
      const shown = [
        sheet?.querySelector("[role=tab][aria-selected=true]")?.textContent,
        sheet?.querySelector<HTMLInputElement>("input[id$=catalog-address]")
          ?.value,
        sheet?.querySelector("[aria-label='Catalog found'] strong")
          ?.textContent,
        catalogWrites(),
      ];

      await click(button(addCatalogLabel(3, 1)));

      const written = writtenCatalog();

      expect(shown).toStrictEqual([
        CATALOG_TAB_LABEL,
        SHARED_AT,
        "Lisbon trip",
        0,
      ]);
      expect(
        written.videos.slice(-3).map(({ source }) => source)
      ).toStrictEqual([
        { address: TRAM },
        { address: CASTLE },
        { address: BEACH },
      ]);
      expect(query(".added-toast")?.textContent).toContain(
        addedCatalogText(3, 1, "Lisbon trip")
      );
      expect(downloaded()).toStrictEqual([SHARED_AT]);
    });

    it("opens what a later link names in the window open already: a video, started by itself, then a playlist, read at once", async () => {
      sharesCatalog();
      await render([]);
      await linkArrives({ address: STRANGER, title: "Later" });

      const first = [
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
        downloaded(),
      ];

      await linkArrives({ playlist: SHARED_AT, title: "Road trip" });

      expect(first).toStrictEqual(["Later", CONNECTING_TEXT, [STRANGER]]);
      expect(query(".playlist-title")?.textContent).toBe("Trip");
      expect(downloaded()).toStrictEqual([STRANGER, SHARED_AT]);
    });

    it("opens a video again for each later link to it, its page left meanwhile", async () => {
      await render([]);
      await linkArrives({ address: STRANGER });
      await click(button("Back"));

      const left = query(".video-page");

      await linkArrives({ address: STRANGER });

      expect(left).toBeNull();
      expect(query("h1")?.textContent).toBe(shortAddress(STRANGER));
    });

    it("goes nowhere when the catalog a link names is read after its page was left, the video it names not opened", async () => {
      const arrive = sharesCatalogLater();

      await render([], SHIPPED, { address: TRAM, playlist: SHARED_AT });
      await click(button("Home"));
      arrive();
      await settle();

      expect(query(".video-page")).toBeNull();
      expect(query(".playlist-page")).toBeNull();
      expect(downloaded()).toStrictEqual([SHARED_AT]);
    });

    it("opens the video a later link names in a playlist being read once it is read, reading it once", async () => {
      const arrive = sharesCatalogLater();

      await render([], SHIPPED, { playlist: SHARED_AT });

      const reading = query(".link-opening [role=status]")?.textContent;

      await linkArrives({ address: CASTLE, playlist: SHARED_AT });
      arrive();
      await settle();

      expect(reading).toBe(OPENING_PLAYLIST_TEXT);
      expect(query("h1")?.textContent).toBe("Castle");
      expect([headed(), downloaded()]).toStrictEqual([
        [SHARED_AT],
        [SHARED_AT, CASTLE],
      ]);
    });

    it("opens the video a later playlist link names at once where the window has read that playlist already", async () => {
      sharesCatalog();
      await render([], SHIPPED, { playlist: SHARED_AT });
      await click(button("Home"));
      await linkArrives({ address: CASTLE, playlist: SHARED_AT });

      const onPage = [
        query("h1")?.textContent,
        query(".overlay [role=status]")?.textContent,
      ];

      await click(button("Back"));

      expect(onPage).toStrictEqual(["Castle", CONNECTING_TEXT]);
      expect(query(".playlist-title")?.textContent).toBe("Trip");
      expect(downloaded()).toStrictEqual([SHARED_AT, CASTLE]);
    });

    it("reads the catalog a later link names again where it could not be read before", async () => {
      sharesCatalog();
      fake.autonomi.head.mockRejectedValueOnce(
        osError("not-found", "Nothing is stored at that address")
      );
      await render([], SHIPPED, { playlist: SHARED_AT });

      const failed = query("[aria-label=Catalog] [role=alert]")?.textContent;

      await click(button("Home"));
      await linkArrives({ playlist: SHARED_AT });

      expect(failed).toBe("Nothing is stored at that address.");
      expect(query(".playlist-title")?.textContent).toBe("Trip");
      expect(headed()).toStrictEqual([SHARED_AT, SHARED_AT]);
    });
  });
});
