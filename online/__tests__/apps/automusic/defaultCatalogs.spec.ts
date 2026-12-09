import { act } from "react";
import { installFakeOs, osError } from "__tests__/apps/automusic/fakeOs";
import {
  ADDRESS_3,
  ADDRESS_4,
  ALBUM_ONE_LABEL,
  ARIA_ID,
  button,
  buttonByText,
  CATALOG,
  CLASSICAL_LABEL,
  click,
  fake,
  FIRST_ID,
  FREE_MUSIC,
  FREE_MUSIC_ADDRESS,
  FREE_MUSIC_ID,
  freeMusic,
  GOLDBERG_LABEL,
  menuItem,
  menuLabels,
  mount,
  mountInOs,
  mountWithCatalog,
  openContextMenu,
  OTHER_ID,
  playedByOs,
  query,
  queryAll,
  rowTitles,
  scene,
  searchField,
  SECOND_ID,
  settle,
  text,
  type,
  unmount,
} from "__tests__/apps/automusic/harness";
import {
  CHOOSE_FOLDER_FIRST_TEXT,
  CHOOSE_FOLDER_LABEL,
  FOLDER_NOTICE_TEXT,
  FOLDER_TITLE,
  hiddenText,
  UNDO_LABEL,
} from "apps/automusic/App";
import { type Catalog, parseCatalog } from "apps/automusic/catalog";
import {
  CATALOGS_TITLE,
  SHOW_HIDDEN_LABEL,
  WITH_OS_TEXT,
} from "apps/automusic/CatalogsSection";
import { OWN_CATALOG_TITLE } from "apps/automusic/folder";
import { shortAddress } from "apps/automusic/format";
import {
  ADD_LINKED_LABEL,
  LINKED_LINE_TEXT,
  LINKED_PROBLEM_TITLE,
} from "apps/automusic/LinkedCatalog";
import { type OsLink } from "apps/automusic/os";


const written = (): Catalog => {
  const result = parseCatalog(fake().folderText("AutoMusic.json"));

  if ("problem" in result) throw new Error(result.problem);

  return result.catalog;
};

const writtenAt = (address: string): Catalog["tracks"] =>
  written().tracks.filter(
    ({ source }) => "address" in source && source.address === address
  );

const likedIds = (): string[] => written().liked.map(({ track }) => track);

const rows = (): [string[], string[]] => [
  rowTitles(),
  queryAll(".track .track-title").map((title) =>
    [...title.querySelectorAll(".tag")]
      .map((tag) => tag.textContent ?? "")
      .join(",")
  ),
];

const askedFor = (address: string): boolean =>
  fake().media.open.mock.calls.some(([asked]) => asked === address) ||
  fake().autonomi.download.mock.calls.some(([asked]) => asked === address);

const menuHas = (labels: readonly string[]): string[] =>
  menuLabels().filter((label) => labels.includes(label));

const askedAnything = (): boolean =>
  fake().autonomi.head.mock.calls.length > 0 ||
  fake().autonomi.download.mock.calls.length > 0 ||
  fake().media.open.mock.calls.length > 0;

const linkGiven = async (link: OsLink): Promise<void> => {
  act(() => fake().emit("link", { link }));
  await settle();
};

const freeMusicOnHome = (): boolean[] => [
  query("h1.greeting") !== undefined,
  query(`section[aria-label="${FREE_MUSIC}"]`) !== undefined,
];

const inBar = (): string | undefined =>
  query(".now-playing .np-title")?.textContent ?? undefined;

describe("the default catalogs in AutoMusic's window", () => {
  afterEach(unmount);

  it("shows a default catalog from the start, with no folder chosen: its shelf with Hide, its entries marked, the folder asked for beside it", async () => {
    await mountInOs({ "files.folder": true }, [freeMusic()]);

    expect([
      text().includes(FOLDER_TITLE),
      text().includes(FOLDER_NOTICE_TEXT),
    ]).toStrictEqual([false, true]);
    expect(
      query(
        `section[aria-label="${FREE_MUSIC}"] button[aria-label="Hide ${FREE_MUSIC}"]`
      )
    ).toBeDefined();
    expect(() => [
      button(CLASSICAL_LABEL),
      button(GOLDBERG_LABEL),
    ]).not.toThrow();

    await type(searchField(), "goldberg");

    expect(rows()).toStrictEqual([
      ["Aria", "Variation 1"],
      ["", ""],
    ]);
  });

  it("plays a default catalog's song with no folder: the OS is asked for it at its address", async () => {
    await mountInOs({ "files.folder": true }, [freeMusic()]);
    await click(button("Play Classical"));

    expect(askedFor(ADDRESS_3)).toBe(true);
    expect(
      fake().requests.some(({ method }) => method.startsWith("folder."))
    ).toBe(false);
  });

  it("shows a default catalog with the folder's catalog: a song both list shows once, as the user's; the default's playlist read-only", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await click(button(ALBUM_ONE_LABEL));

    expect(rows()).toStrictEqual([
      ["First song", "Second song"],
      ["", ""],
    ]);

    await click(button(CLASSICAL_LABEL));

    expect(rows()).toStrictEqual([
      ["Aria", "Variation 1", "First song"],
      ["", "", ""],
    ]);
    expect([
      query(".hero .kind")?.textContent,
      query("h1.hero-title")?.textContent,
    ]).toStrictEqual([`Playlist · ${FREE_MUSIC}`, "Classical"]);

    await click(button("More options for Classical"));

    expect(
      menuHas([
        "Play",
        "Add to queue",
        "Change cover…",
        "Share this playlist…",
        "Delete playlist",
      ])
    ).toStrictEqual(["Play", "Add to queue", "Share this playlist…"]);
  });

  it("makes a new folder catalog empty: the default's songs show beside it, none written into it", async () => {
    await mountInOs({ "files.folder": true }, [freeMusic()]);
    await click(buttonByText(CHOOSE_FOLDER_LABEL));

    expect(written()).toMatchObject({ title: OWN_CATALOG_TITLE, tracks: [] });
    expect(text()).not.toContain(FOLDER_NOTICE_TEXT);
    expect(button(CLASSICAL_LABEL)).toBeDefined();
  });

  it("copies a default song's entry into the user's catalog when it is liked: liked there, shown once, the user's from then on", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await click(button(CLASSICAL_LABEL));
    await click(button("Save Aria to Liked Songs"));

    expect(writtenAt(ADDRESS_3)).toMatchObject([
      { album: "Goldberg Variations", id: ARIA_ID, title: "Aria" },
    ]);
    expect(likedIds()).toStrictEqual([SECOND_ID, ARIA_ID]);
    expect(rows()).toStrictEqual([
      ["Aria", "Variation 1", "First song"],
      ["", "", ""],
    ]);
    expect(() => [
      button("Remove Aria from Liked Songs"),
      button("Liked Songs, 2 songs"),
    ]).not.toThrow();
  });

  it("gives the copy of a liked default song an id of its own where the user's catalog has the default's", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await click(button(CLASSICAL_LABEL));
    await click(button("Save Variation 1 to Liked Songs"));

    const [variation] = writtenAt(ADDRESS_4);

    expect(variation?.id).not.toBe(FIRST_ID);
    expect(likedIds()).toStrictEqual([SECOND_ID, variation?.id]);
    expect(
      written()
        .tracks.filter(({ id }) => id === FIRST_ID)
        .map(({ title }) => title)
    ).toStrictEqual(["First song"]);
    expect(button("Remove Variation 1 from Liked Songs")).toBeDefined();
  });

  it("copies a default song's entry into the user's catalog when it is put in a playlist of theirs", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await click(button(CLASSICAL_LABEL));
    await openContextMenu(queryAll(".track")[0]);

    expect(
      menuHas([
        "New playlist",
        "Mix",
        "Classical",
        "Remove from this playlist",
        "Edit details…",
        "Download",
        "Remove from library",
      ])
    ).toStrictEqual(["New playlist", "Mix", "Download"]);

    await click(menuItem("Mix"));

    expect(
      written().playlists.find(({ title }) => title === "Mix")?.tracks
    ).toStrictEqual([FIRST_ID, OTHER_ID, ARIA_ID]);
    expect(writtenAt(ADDRESS_3).map(({ id }) => id)).toStrictEqual([ARIA_ID]);
  });

  it("asks for a folder first when a default song is liked with none, and saves nothing", async () => {
    await mountInOs({ "files.folder": true }, [freeMusic()]);
    await click(button(CLASSICAL_LABEL));
    await click(button("Save Aria to Liked Songs"));

    expect(text()).toContain(CHOOSE_FOLDER_FIRST_TEXT);
    expect(
      fake().requests.some(({ method }) =>
        ["folder.write", "fs.write"].includes(method)
      )
    ).toBe(false);

    await click(buttonByText(CHOOSE_FOLDER_LABEL));

    expect(written().tracks).toStrictEqual([]);
    expect(button("Save Aria to Liked Songs")).toBeDefined();
  });

  it("hides a default catalog beside its name, as the OS keeps it", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await click(button(`Hide ${FREE_MUSIC}`));

    expect([
      fake().requests.filter(({ method }) => method === "catalogs.hide"),
      fake().defaultCatalogs[0].hidden,
    ]).toStrictEqual([
      [{ method: "catalogs.hide", params: { id: FREE_MUSIC_ID } }],
      true,
    ]);
    expect(text()).toContain(hiddenText(FREE_MUSIC));
    expect(query(`section[aria-label="${FREE_MUSIC}"]`)).toBeUndefined();
    expect(() => button(CLASSICAL_LABEL)).toThrow(/No button/);
    expect(button(ALBUM_ONE_LABEL)).toBeDefined();
  });

  it("lists a hidden default catalog in Settings under Show hidden catalogs, and shows it again", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(true)]);
    await click(button("Settings"));

    expect([
      text().includes(CATALOGS_TITLE),
      text().includes("AutoMusic.json · 3 songs"),
    ]).toStrictEqual([true, true]);
    expect(() => button(CLASSICAL_LABEL)).toThrow(/No button/);

    await click(buttonByText(SHOW_HIDDEN_LABEL));
    await click(button(`Show ${FREE_MUSIC}`));

    expect([
      fake().requests.filter(({ method }) => method === "catalogs.show"),
      fake().defaultCatalogs[0].hidden,
    ]).toStrictEqual([
      [{ method: "catalogs.show", params: { id: FREE_MUSIC_ID } }],
      false,
    ]);
    expect(() => [
      button(CLASSICAL_LABEL),
      button(`Hide ${FREE_MUSIC}`),
    ]).not.toThrow();
  });

  it("hears another window hide a default catalog, and Undo after Hide shows it again", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    fake().setHidden(FREE_MUSIC_ID, true);
    await settle();

    expect(() => button(CLASSICAL_LABEL)).toThrow(/No button/);

    fake().setHidden(FREE_MUSIC_ID, false);
    await settle();
    await click(button(`Hide ${FREE_MUSIC}`));
    await click(buttonByText(UNDO_LABEL));

    expect(fake().defaultCatalogs[0].hidden).toBe(false);
    expect(button(CLASSICAL_LABEL)).toBeDefined();
  });

  it("shows the folder's catalog alone in an OS without default catalogs, as before them", async () => {
    scene.fake = installFakeOs();
    scene.fake.dropCatalogs();
    scene.fake.grants = { "files.folder": true };
    scene.fake.grantFolder();
    scene.fake.addFolderFile("AutoMusic.json", CATALOG);
    scene.fake.emit("launch", {});
    await mount();

    expect(button(ALBUM_ONE_LABEL)).toBeDefined();
    expect(text()).not.toContain(FREE_MUSIC);
    expect(
      fake().requests.some(({ method }) => method.startsWith("catalogs."))
    ).toBe(false);

    await click(button("Settings"));

    expect([
      text().includes(CATALOGS_TITLE),
      text().includes(WITH_OS_TEXT),
    ]).toStrictEqual([true, false]);
  });
});

describe("a link to a default catalog, by its address on Autonomi", () => {
  let scrolled: Element[];

  beforeEach(() => {
    scrolled = [];
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value(this: Element) {
        scrolled.push(this);
      },
    });
  });

  afterEach(() => {
    unmount();
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("shows the catalog where it is, its shelf on Home scrolled into view: nothing read, no page of its own, nothing to add", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(false, FREE_MUSIC_ADDRESS)]);
    await click(button(ALBUM_ONE_LABEL));
    await linkGiven({ playlist: FREE_MUSIC_ADDRESS, title: FREE_MUSIC });

    expect([
      freeMusicOnHome(),
      scrolled.map((element) => element.getAttribute("aria-label")),
      text().includes(LINKED_LINE_TEXT),
      text().includes(ADD_LINKED_LABEL),
    ]).toStrictEqual([[true, true], [FREE_MUSIC], false, false]);
    expect([
      askedAnything(),
      inBar(),
      fake().folderText("AutoMusic.json"),
      fake().requests.some(({ method }) => method === "catalogs.show"),
    ]).toStrictEqual([false, "Nothing playing", CATALOG, false]);
  });

  it("shows a hidden catalog a launch's link shares again, as the OS keeps it: its shelf on Home, nothing read", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(true, FREE_MUSIC_ADDRESS)], {
      link: { playlist: FREE_MUSIC_ADDRESS, title: FREE_MUSIC },
    });

    expect([
      fake().requests.filter(({ method }) => method === "catalogs.show"),
      fake().defaultCatalogs[0].hidden,
    ]).toStrictEqual([
      [{ method: "catalogs.show", params: { id: FREE_MUSIC_ID } }],
      false,
    ]);
    expect([
      freeMusicOnHome(),
      scrolled.map((element) => element.getAttribute("aria-label")),
      askedAnything(),
    ]).toStrictEqual([[true, true], [FREE_MUSIC], false]);
    expect(button(CLASSICAL_LABEL)).toBeDefined();
  });

  it("plays the song the link names as the library lists it, from where the link starts it, the catalog shown again and on Home", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(true, FREE_MUSIC_ADDRESS)]);

    const played = playedByOs();

    await linkGiven({
      address: ADDRESS_3,
      playlist: FREE_MUSIC_ADDRESS,
      start: 45,
    });
    await played.emit("loadedmetadata", { duration: 300 });

    expect([inBar(), played.seeks, freeMusicOnHome()]).toStrictEqual([
      "Aria",
      [45],
      [true, true],
    ]);
    expect([
      fake().media.open.mock.calls.map(([asked]) => asked),
      fake().autonomi.head.mock.calls.length,
      fake().autonomi.download.mock.calls.length,
    ]).toStrictEqual([[ADDRESS_3], 0, 0]);

    await click(button(GOLDBERG_LABEL));

    expect([
      query('.track[aria-current="true"] .track-title')?.firstChild
        ?.textContent,
      query(".play-circle.big")?.getAttribute("aria-label"),
    ]).toStrictEqual(["Aria", "Pause Goldberg Variations"]);
  });

  it("plays a song the link names that the library does not list as an entry of its own, Home on show", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(false, FREE_MUSIC_ADDRESS)]);
    playedByOs();

    const address = "9".repeat(64);

    await linkGiven({ address, playlist: FREE_MUSIC_ADDRESS });

    expect([inBar(), freeMusicOnHome()]).toStrictEqual([
      shortAddress(address),
      [true, true],
    ]);
    expect(fake().autonomi.head).not.toHaveBeenCalled();
  });

  it("says when the OS refuses to show the catalog again, Home on show", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(true, FREE_MUSIC_ADDRESS)]);
    fake().failNext.set("catalogs.show", osError("denied", "Not now"));
    await linkGiven({ playlist: FREE_MUSIC_ADDRESS });

    expect([
      query(".toast")?.textContent,
      fake().defaultCatalogs[0].hidden,
      freeMusicOnHome(),
      askedAnything(),
    ]).toStrictEqual([
      "Free music could not be shown again: Not now.",
      true,
      [true, false],
      false,
    ]);
  });

  it("reads a link to that address from the network, as before, where the OS gives the catalog no address", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await linkGiven({ playlist: FREE_MUSIC_ADDRESS, title: FREE_MUSIC });

    expect([
      fake().autonomi.head.mock.calls.map(([asked]) => asked),
      query("section.empty h2")?.textContent,
      scrolled,
    ]).toStrictEqual([[FREE_MUSIC_ADDRESS], LINKED_PROBLEM_TITLE, []]);
  });

  it("reads any other catalog a link shares from the network, as before", async () => {
    const other = "a".repeat(64);

    await mountWithCatalog(CATALOG, [freeMusic(false, FREE_MUSIC_ADDRESS)]);
    await linkGiven({ playlist: other, title: "Road trip" });

    expect([
      fake().autonomi.head.mock.calls.map(([asked]) => asked),
      query("section.empty h2")?.textContent,
      scrolled,
    ]).toStrictEqual([[other], LINKED_PROBLEM_TITLE, []]);
  });
});
