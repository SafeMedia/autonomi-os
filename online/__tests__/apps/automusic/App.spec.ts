import { act } from "react";
import {
  ADDRESS_1,
  ADDRESS_2,
  ALBUM_ONE_LABEL,
  button,
  buttonByText,
  CATALOG,
  chooseFiles,
  CLASSICAL_LABEL,
  click,
  fake,
  field,
  FIRST_ID,
  freeMusic,
  menuLabels,
  mount,
  mountInOs,
  mountWithCatalog,
  openContextMenu,
  playedByOs,
  pressKey,
  query,
  queryAll,
  rowTitles,
  searchField,
  settle,
  text,
  type,
  unmount,
} from "__tests__/apps/automusic/harness";
import {
  addedFromText,
  CHOOSE_FOLDER_LABEL,
  CLICK_FIRST_TEXT,
  FOLDER_TITLE,
  NOT_IN_OS_TEXT,
  OPEN_CATALOG_FIRST_TEXT,
  OPEN_CATALOG_LABEL,
} from "apps/automusic/App";
import { NOT_JSON_TEXT, parseCatalog } from "apps/automusic/catalog";
import { OWN_CATALOG_TITLE } from "apps/automusic/folder";
import { shortAddress } from "apps/automusic/format";
import {
  EMPTY_TITLE,
  greetingFor,
  LOAD_ADDRESS_LABEL,
} from "apps/automusic/Home";
import {
  addCatalogLabel,
  CATALOG_ADDRESS_LABEL,
  CATALOG_TAB,
  IMPORT_TITLE,
  skippedSongsText,
} from "apps/automusic/ImportSheet";
import {
  ADD_LINKED_LABEL,
  LINKED_LINE_TEXT,
  LINKED_PROBLEM_TITLE,
  TRY_AGAIN_LABEL,
} from "apps/automusic/LinkedCatalog";
import {
  ADDRESS_FIELD_LABEL,
  BY_ADDRESS_LABEL,
  COMPUTER_FILE_LABEL,
  FILE_FIELD_LABEL,
  OPEN_LABEL,
  OS_FILE_LABEL,
} from "apps/automusic/OpenCatalog";
import { type OsLink } from "apps/automusic/os";
import { clearPlayState, noteLast } from "apps/automusic/playState";
import { BROWSE_TITLE } from "apps/automusic/SearchPage";
import { loadedName } from "apps/automusic/share";
import { THEME_TOKENS } from "apps/automusic/theme";
import {
  loadQuestionText,
  notACatalogText,
} from "apps/automusic/useLoadCatalog";


const ADDRESS_5 = "5".repeat(64);
const FRIEND = JSON.stringify({
  title: "A friend's music",
  tracks: [
    {
      album: "Shared album",
      artist: "Friend",
      id: "t-ffffffffffff",
      source: { address: "6".repeat(64) },
      title: "Shared song",
    },
  ],
  version: 1,
});

const requested = (method: string): unknown[] =>
  fake()
    .requests.filter((request) => request.method === method)
    .map(({ params }) => params);

const ADDRESS_9 = "9".repeat(64);
const ROAD_TRIP_ADDRESS = "a".repeat(64);
const HIGHWAY_ADDRESS = "b".repeat(64);
const MIXTAPES_ADDRESS = "e".repeat(64);
const OPEN_ROAD_ADDRESS = "c".repeat(64);
const EXIT_ADDRESS = "d".repeat(64);
const ROAD_TRIP = JSON.stringify({
  playlists: [
    {
      id: "p-roadtrip0000",
      title: "Road trip",
      tracks: ["t-openroad0000", FIRST_ID],
    },
  ],
  title: "Road trip",
  tracks: [
    {
      album: "Highway",
      artist: "Friend",
      duration: 200,
      id: "t-openroad0000",
      source: { address: OPEN_ROAD_ADDRESS },
      title: "Open road",
      trackNumber: 1,
    },
    {
      album: "Album One",
      artist: "Band A",
      duration: 120,
      id: FIRST_ID,
      source: { address: ADDRESS_1 },
      title: "First song",
      trackNumber: 1,
    },
  ],
  version: 1,
});
const HIGHWAY = JSON.stringify({
  playlists: [
    {
      id: "a-highway00000",
      title: "Highway",
      tracks: ["t-exit00000000", "t-openroad0000"],
    },
  ],
  title: "Highway",
  tracks: [
    {
      album: "Highway",
      artist: "Friend",
      id: "t-exit00000000",
      source: { address: EXIT_ADDRESS },
      title: "Exit",
      trackNumber: 2,
    },
    {
      album: "Highway",
      artist: "Friend",
      id: "t-openroad0000",
      source: { address: OPEN_ROAD_ADDRESS },
      title: "Open road",
      trackNumber: 1,
    },
  ],
  version: 1,
});

const MIXTAPES = JSON.stringify({
  playlists: [
    { id: "p-one000000000", title: "One", tracks: ["t-openroad0000"] },
    { id: "p-two000000000", title: "Two", tracks: ["t-exit00000000"] },
  ],
  tracks: [
    {
      album: "Highway",
      artist: "Friend",
      id: "t-exit00000000",
      source: { address: EXIT_ADDRESS },
      title: "Exit",
    },
    {
      album: "Lanes",
      artist: "Friend",
      id: "t-openroad0000",
      source: { address: OPEN_ROAD_ADDRESS },
      title: "Open road",
    },
  ],
  version: 1,
});

const serves = (contents: string): void => {
  const bytes = new TextEncoder().encode(contents);

  fake().autonomi.head.mockResolvedValue({
    contentType: "application/json",
    size: bytes.length,
  });
  fake().autonomi.download.mockResolvedValue({
    bytes: new Uint8Array(bytes).buffer,
    contentType: "application/json",
    size: bytes.length,
  });
};

const askedFor = (address: string): boolean =>
  fake().media.open.mock.calls.some(([asked]) => asked === address) ||
  fake().autonomi.download.mock.calls.some(([asked]) => asked === address);

const askedAnything = (): boolean =>
  fake().autonomi.head.mock.calls.length > 0 ||
  fake().autonomi.download.mock.calls.length > 0 ||
  fake().media.open.mock.calls.length > 0;

const inBar = (): [string, string] => [
  query(".now-playing .np-title")?.textContent ?? "",
  query('.now-playing input[aria-label="Seek"]')?.getAttribute(
    "aria-valuetext"
  ) ?? "",
];

const playButton = (): string | undefined =>
  query(".now-playing .play-pause")?.getAttribute("aria-label") ?? undefined;

const nowPlayingTitle = (): string | undefined =>
  query('section[aria-label="Now Playing"] .np-view-title')?.textContent ??
  undefined;

const currentRow = (): string | undefined =>
  query('.track[aria-current="true"] .track-title')?.firstChild?.textContent ??
  undefined;

const sidebarNames = (): string[] =>
  queryAll('nav[aria-label="Main"] .library-name').map(
    (name) => name.textContent ?? ""
  );

const linkGiven = async (link: OsLink): Promise<void> => {
  act(() => fake().emit("link", { link }));
  await settle();
};

describe("the window of AutoMusic", () => {
  afterEach(unmount);

  it("draws the sidebar (Home, Search, Add music), the search field and the now-playing bar in the dark theme", async () => {
    const app = await mountInOs();

    expect(app.dataset.theme).toBe("dark");
    expect(
      queryAll('nav[aria-label="Main"] .nav .nav-item').map((item) =>
        item.getAttribute("aria-label")
      )
    ).toStrictEqual(["Home", "Search", "Add music"]);
    expect(text()).toContain("Your Library");
    expect(searchField()).toBeDefined();
    expect(app.querySelector(".now-playing .np-title")?.textContent).toBe(
      "Nothing playing"
    );
  });

  it("opens Add music from the sidebar's entry under Search, a button the keyboard reaches, and Esc closes it", async () => {
    await mountWithCatalog();

    const add = button("Add music");

    expect([add.tagName, add.tabIndex]).toStrictEqual(["BUTTON", 0]);

    await click(add);

    expect(query('[role="dialog"] h2')?.textContent).toBe(IMPORT_TITLE);
    expect(button("Add music").getAttribute("aria-current")).toBe("page");

    await pressKey("Escape", document);

    expect(query('[role="dialog"]')).toBeUndefined();
  });

  it("asks for a folder first, and makes an empty catalog of the user's own in the one chosen", async () => {
    await mountInOs({ "files.folder": true });

    expect(text()).toContain(FOLDER_TITLE);

    const choose = queryAll("button").find(
      (candidate) => candidate.textContent === CHOOSE_FOLDER_LABEL
    );

    expect(choose).toBeDefined();
    if (choose) await click(choose);

    expect(fake().requests.some(({ method }) => method === "pick.folder")).toBe(
      true
    );
    expect(parseCatalog(fake().folderText("AutoMusic.json"))).toStrictEqual({
      catalog: {
        albums: [],
        liked: [],
        playlists: [],
        title: OWN_CATALOG_TITLE,
        tracks: [],
        version: 1,
      },
    });
    expect(text()).toContain(EMPTY_TITLE);
  });

  it("says it runs inside the OS when window.os is missing", async () => {
    await mount();

    expect(text()).toContain(NOT_IN_OS_TEXT);
  });

  it("shows the folder's catalog: the greeting, the library and the shelves", async () => {
    await mountWithCatalog();

    expect(text()).toContain(greetingFor(new Date().getHours()));
    expect(button(ALBUM_ONE_LABEL)).toBeDefined();
    expect(button("Band A, Artist")).toBeDefined();
    expect(button("Liked Songs, 1 song")).toBeDefined();
    expect(text()).toContain("Albums");
  });

  it("searches as it is typed, the best match first", async () => {
    await mountWithCatalog();
    await type(searchField(), "band");

    expect(text()).toContain("Top result");
    expect(query(".result-title")?.textContent).toBe("Band A");
    expect(text()).toContain("First song");

    await type(searchField(), "");

    expect(text()).toContain(BROWSE_TITLE);
    expect(text()).toContain("Jazz");
  });

  it("opens an album from the sidebar, its songs numbered, and a song's menu", async () => {
    await mountWithCatalog();
    await click(button(ALBUM_ONE_LABEL));

    expect(query(".hero-title")?.textContent).toBe("Album One");
    expect(queryAll(".track")).toHaveLength(2);
    expect(query(".track .number")?.textContent).toBe("1");

    const [row] = queryAll(".track");

    await openContextMenu(row);

    expect(menuLabels()).toStrictEqual(
      expect.arrayContaining([
        "Add to queue",
        "Go to artist",
        "Save to Liked Songs",
        "Copy Autonomi address",
      ])
    );

    await pressKey("Escape", document);

    expect(query('[role="menu"]')).toBeUndefined();
  });

  it("goes to the search on /, with the field focused", async () => {
    await mountWithCatalog();
    await pressKey("/");

    expect(text()).toContain(BROWSE_TITLE);
    expect(document.activeElement).toBe(searchField());
  });

  it("offers three ways to open a catalog instead of the OS's dialog at once, the dialog one of them", async () => {
    await mountInOs();
    fake().picks = [fake().addFile("mine.json", CATALOG)];
    await click(buttonByText(OPEN_CATALOG_LABEL));

    expect(requested("pick.open")).toHaveLength(0);
    expect(
      [OS_FILE_LABEL, BY_ADDRESS_LABEL, COMPUTER_FILE_LABEL].map(
        (label) => buttonByText(label).tagName
      )
    ).toStrictEqual(["BUTTON", "BUTTON", "BUTTON"]);

    await click(buttonByText(OS_FILE_LABEL));

    expect(requested("pick.open")).toStrictEqual([{ types: [".json"] }]);
    expect(button(ALBUM_ONE_LABEL)).toBeDefined();
  });

  it("opens a catalog by its Autonomi address: its size asked first, the file saved and used", async () => {
    await mountInOs();

    const bytes = new TextEncoder().encode(FRIEND);

    fake().autonomi.head.mockResolvedValue({
      contentType: "application/json",
      size: bytes.length,
    });
    fake().autonomi.download.mockResolvedValue({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "application/json",
      size: bytes.length,
    });
    await click(buttonByText(OPEN_CATALOG_LABEL));
    await click(buttonByText(BY_ADDRESS_LABEL));

    expect(field(ADDRESS_FIELD_LABEL).placeholder).toBe("Autonomi Address");

    await type(field(ADDRESS_FIELD_LABEL), ADDRESS_5);
    await click(buttonByText(OPEN_LABEL));

    expect(text()).toContain(
      loadQuestionText(loadedName(ADDRESS_5), bytes.length)
    );
    expect(fake().autonomi.download).not.toHaveBeenCalled();

    await click(buttonByText("Download"));

    expect(requested("pick.save")).toMatchObject([
      { name: loadedName(ADDRESS_5) },
    ]);
    expect(button("Shared album, Album · Friend")).toBeDefined();
  });

  it("opens a catalog file of this computer, saved as a downloaded one is and used, and refuses one that is no catalog", async () => {
    await mountInOs();
    await click(buttonByText(OPEN_CATALOG_LABEL));
    await chooseFiles(field(FILE_FIELD_LABEL), [
      new File(["not json"], "notes.json", { type: "application/json" }),
    ]);

    expect(text()).toContain(notACatalogText(NOT_JSON_TEXT));
    expect(requested("pick.save")).toHaveLength(0);

    await chooseFiles(field(FILE_FIELD_LABEL), [
      new File([FRIEND], "friend.json", { type: "application/json" }),
    ]);

    expect(requested("pick.save")).toMatchObject([{ name: "friend.json" }]);
    expect(button("Shared album, Album · Friend")).toBeDefined();
  });

  it("offers the same ways from Home's Load a catalog by address, the address box open", async () => {
    await mountWithCatalog(
      JSON.stringify({ title: "Empty", tracks: [], version: 1 })
    );

    expect(text()).toContain(EMPTY_TITLE);

    await click(buttonByText(LOAD_ADDRESS_LABEL));

    expect(field(ADDRESS_FIELD_LABEL).placeholder).toBe("Autonomi Address");
    expect(buttonByText(OS_FILE_LABEL)).toBeDefined();
    expect(buttonByText(COMPUTER_FILE_LABEL)).toBeDefined();
  });

  it("shows the ways on Home from the toast that asks for a catalog of the user's own", async () => {
    await mountInOs({}, [freeMusic()]);
    await click(button(CLASSICAL_LABEL));
    await click(button("Save Aria to Liked Songs"));

    expect(text()).toContain(OPEN_CATALOG_FIRST_TEXT);

    await click(buttonByText(OPEN_CATALOG_LABEL));

    expect(query('section[aria-label="Your catalog"]')).toBeDefined();
    expect(buttonByText(OS_FILE_LABEL)).toBeDefined();
    expect(buttonByText(BY_ADDRESS_LABEL)).toBeDefined();
  });

  it("plays the song a launch's link names at once, on its album's page, with no click", async () => {
    await mountWithCatalog(CATALOG, [], {
      link: { address: ADDRESS_1, start: 30 },
    });

    expect([query(".hero-title")?.textContent, currentRow()]).toStrictEqual([
      "Album One",
      "First song",
    ]);
    expect(askedFor(ADDRESS_1)).toBe(true);
  });

  it("takes the launch's link first, and the song its arguments name on an OS before share links, played at once too", async () => {
    await mountWithCatalog(CATALOG, [], {
      arguments: [`autonomi://${ADDRESS_2}`],
      link: { address: ADDRESS_1 },
    });

    expect([currentRow(), askedFor(ADDRESS_2)]).toStrictEqual([
      "First song",
      false,
    ]);

    unmount();
    await mountWithCatalog(CATALOG, [], {
      arguments: [`autonomi://${ADDRESS_2}`],
    });

    expect([
      query(".hero-title")?.textContent,
      currentRow(),
      askedFor(ADDRESS_2),
    ]).toStrictEqual(["Album One", "Second song", true]);
  });

  it("plays a song the library does not list as an entry of its own on Now Playing, named by the link, kept out of the catalog", async () => {
    await mountWithCatalog(CATALOG, [], {
      link: { address: ADDRESS_9, start: 12, title: "A friend's song" },
    });

    expect([nowPlayingTitle(), askedFor(ADDRESS_9)]).toStrictEqual([
      "A friend's song",
      true,
    ]);
    expect(fake().folderText("AutoMusic.json")).toBe(CATALOG);
  });

  it("plays the song a link names from where the link starts it, once its length is known, and another from its top", async () => {
    await mountWithCatalog();

    const played = playedByOs();

    await linkGiven({ address: ADDRESS_1, start: 30 });
    await played.emit("loadedmetadata", { duration: 120 });

    expect([playButton(), played.seeks, inBar()]).toStrictEqual([
      "Pause",
      [30],
      ["First song", "0:30 of 2:00"],
    ]);

    await linkGiven({ address: ADDRESS_2 });
    await played.emit("loadedmetadata", { duration: 90 });

    expect([playButton(), played.seeks, inBar()]).toStrictEqual([
      "Pause",
      [30],
      ["Second song", "0:00 of 1:30"],
    ]);
  });

  it("leaves a song a link started ready in the bar when the browser asks for a click first, says so once, and plays it on the next press", async () => {
    await mountWithCatalog();

    const played = playedByOs(false);

    await linkGiven({ address: ADDRESS_1, start: 30 });
    await played.emit("loadedmetadata", { duration: 120 });

    expect([
      playButton(),
      query(".toast")?.textContent,
      inBar(),
      played.seeks,
    ]).toStrictEqual([
      "Play",
      CLICK_FIRST_TEXT,
      ["First song", "0:30 of 2:00"],
      [30],
    ]);
    expect([
      query(".hero-title")?.textContent,
      fake().folderText("AutoMusic.json"),
    ]).toStrictEqual(["Album One", CATALOG]);

    played.playing = true;
    await click(button("Play"));

    expect([
      playButton(),
      played.plays,
      fake().media.open.mock.calls.length,
    ]).toStrictEqual(["Pause", 2, 1]);
  });

  it("opens a later link in the window open already the same way, each link anew, a song with no title by its address", async () => {
    await mountWithCatalog();
    await linkGiven({ address: ADDRESS_2 });

    expect(currentRow()).toBe("Second song");

    await click(button("Home"));
    await linkGiven({ address: ADDRESS_2 });

    expect(query(".hero-title")?.textContent).toBe("Album One");

    await linkGiven({ address: ADDRESS_9 });

    expect([nowPlayingTitle(), askedFor(ADDRESS_9)]).toStrictEqual([
      shortAddress(ADDRESS_9),
      true,
    ]);
  });

  it("plays nothing by itself for a song in the bar opened otherwise: the last song heard, at launch", async () => {
    noteLast(FIRST_ID, 42);
    await mountWithCatalog();

    expect([inBar(), playButton(), askedAnything()]).toStrictEqual([
      ["First song", "0:42 of 2:00"],
      "Play",
      false,
    ]);

    clearPlayState();
  });

  it("reads a playlist a link shares as the link comes, and shows it on a page of its own, kept out of the library", async () => {
    await mountWithCatalog();
    serves(ROAD_TRIP);

    const listed = sidebarNames();

    await linkGiven({ playlist: ROAD_TRIP_ADDRESS, title: "Road trip" });

    expect(fake().autonomi.head.mock.calls[0][0]).toBe(ROAD_TRIP_ADDRESS);
    expect([
      query(".hero .kind")?.textContent,
      query(".hero-title")?.textContent,
      rowTitles(),
      text().includes(LINKED_LINE_TEXT),
    ]).toStrictEqual([
      "Playlist · Shared",
      "Road trip",
      ["Open road", "First song"],
      true,
    ]);
    expect([
      inBar()[0],
      sidebarNames(),
      fake().folderText("AutoMusic.json"),
      askedFor(OPEN_ROAD_ADDRESS),
    ]).toStrictEqual(["Nothing playing", listed, CATALOG, false]);
  });

  it("says why the catalog a launch's link shares cannot be shown, with Try again", async () => {
    await mountWithCatalog(CATALOG, [], {
      link: { playlist: ROAD_TRIP_ADDRESS, title: "Road trip" },
    });

    expect([
      query("section.empty h2")?.textContent,
      query('section.empty [role="alert"]')?.textContent,
    ]).toStrictEqual([LINKED_PROBLEM_TITLE, "No network in tests."]);

    serves("not json");
    await click(buttonByText(TRY_AGAIN_LABEL));

    expect(query('section.empty [role="alert"]')?.textContent).toBe(
      notACatalogText(NOT_JSON_TEXT)
    );

    serves(ROAD_TRIP);
    await click(buttonByText(TRY_AGAIN_LABEL));

    expect(query(".hero-title")?.textContent).toBe("Road trip");
  });

  it("adds a playlist a link shares to the library through Add music's A catalog, with it read", async () => {
    await mountWithCatalog();
    serves(ROAD_TRIP);
    await linkGiven({ playlist: ROAD_TRIP_ADDRESS, title: "Road trip" });
    await click(buttonByText(ADD_LINKED_LABEL));

    expect([
      query('[role="dialog"] h2')?.textContent,
      query('[role="tab"][aria-selected="true"]')?.textContent,
      field(CATALOG_ADDRESS_LABEL).value,
    ]).toStrictEqual([IMPORT_TITLE, CATALOG_TAB, ROAD_TRIP_ADDRESS]);
    expect([
      text().includes("Road trip: 2 songs on 2 albums, 1 playlist."),
      text().includes(skippedSongsText(1)),
      fake().autonomi.download.mock.calls.length,
    ]).toStrictEqual([true, true, 1]);

    await click(buttonByText(addCatalogLabel(1, 1)));

    expect(text()).toContain(addedFromText(1, 1, "Road trip"));
    expect(
      (
        JSON.parse(fake().folderText("AutoMusic.json")) as {
          playlists: { title: string }[];
        }
      ).playlists.map(({ title }) => title)
    ).toStrictEqual(["Mix", "Road trip"]);
  });

  it("plays the song a playlist's link names once the playlist is read, from where the link starts it", async () => {
    await mountWithCatalog();
    serves(ROAD_TRIP);

    const played = playedByOs();

    await linkGiven({
      address: OPEN_ROAD_ADDRESS,
      playlist: ROAD_TRIP_ADDRESS,
      start: 45,
    });
    await played.emit("loadedmetadata", { duration: 200 });

    expect([currentRow(), playButton(), played.seeks]).toStrictEqual([
      "Open road",
      "Pause",
      [45],
    ]);
    expect(inBar()).toStrictEqual(["Open road", "0:45 of 3:20"]);
  });

  it("shows an album a link shares on its album's page (one of no playlist too), and a catalog of more than one playlist whole", async () => {
    await mountWithCatalog();
    serves(HIGHWAY);
    await linkGiven({ playlist: HIGHWAY_ADDRESS, title: "Highway" });

    expect([
      query(".hero .kind")?.textContent,
      query(".hero-title")?.textContent,
      rowTitles(),
    ]).toStrictEqual(["Album · Shared", "Highway", ["Open road", "Exit"]]);

    serves(FRIEND);
    await linkGiven({ playlist: "f".repeat(64) });

    expect([
      query(".hero .kind")?.textContent,
      query(".hero-title")?.textContent,
    ]).toStrictEqual(["Album · Shared", "Shared album"]);

    serves(MIXTAPES);
    await linkGiven({ playlist: MIXTAPES_ADDRESS, title: "Mixtapes" });

    expect([
      query(".hero .kind")?.textContent,
      query(".hero-title")?.textContent,
      rowTitles(),
    ]).toStrictEqual(["Playlist · Shared", "Mixtapes", ["Exit", "Open road"]]);
  });

  it("greets by the hour, as Spotify's home page does", () => {
    expect(
      [0, 11, 12, 17, 18, 23].map((hour) => greetingFor(hour))
    ).toStrictEqual([
      "Good morning",
      "Good morning",
      "Good afternoon",
      "Good afternoon",
      "Good evening",
      "Good evening",
    ]);
  });

  it("gives both themes every token of the design, the accent green with dark ink on it", () => {
    const names = Object.keys(THEME_TOKENS.dark).sort();

    expect(Object.keys(THEME_TOKENS.light).sort()).toStrictEqual(names);
    expect(THEME_TOKENS.dark["--am-accent"]).toBe("#1ED760");
    expect(THEME_TOKENS.dark["--am-on-accent"]).toBe("#000000");
  });
});
