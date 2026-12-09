import {
  type FakeOs,
  installFakeOs,
  removeFakeOs,
} from "__tests__/apps/automusic/fakeOs";
import {
  ADDRESS_1,
  ADDRESS_2,
  ADDRESS_3,
  ADDRESS_4,
  ARIA_ID,
  CATALOG,
  CLASSICAL_ID,
  DEFAULT_CATALOG,
  FIRST_ID,
  FREE_MUSIC,
  FREE_MUSIC_ADDRESS,
  FREE_MUSIC_ID,
  freeMusic,
} from "__tests__/apps/automusic/harness";
import {
  albumsOf,
  type Catalog,
  type CatalogTrack,
  NOT_JSON_TEXT,
  parseCatalog,
  sourceKey,
} from "apps/automusic/catalog";
import { CatalogFile } from "apps/automusic/catalogFile";
import {
  adoptTrack,
  defaultAmong,
  type DefaultCatalog,
  defaultOf,
  hasDefaults,
  leftOutText,
  mergeLibrary,
  readDefaults,
} from "apps/automusic/defaults";
import { heldEntries, heldSnapshot } from "apps/automusic/held";


const MARK = { id: FREE_MUSIC_ID, title: FREE_MUSIC };

const parsed = (text: string): Catalog => {
  const result = parseCatalog(text);

  if ("problem" in result) throw new Error(result.problem);

  return result.catalog;
};

const free = (): DefaultCatalog => ({
  catalog: parsed(DEFAULT_CATALOG),
  from: "os",
  hidden: false,
  id: FREE_MUSIC_ID,
  text: DEFAULT_CATALOG,
  title: FREE_MUSIC,
});

const at = (library: Catalog | undefined, address: string): CatalogTrack[] =>
  (library?.tracks ?? []).filter(
    ({ source }) => "address" in source && source.address === address
  );

const titled = (library: Catalog | undefined, title: string): CatalogTrack => {
  const found = library?.tracks.find((track) => track.title === title);

  if (!found) throw new Error(`No song ${title}`);

  return found;
};

describe("the library: the user's catalog with the default catalogs", () => {
  it("is the user's catalog itself with no default shown, and nothing with neither", () => {
    const own = parsed(CATALOG);

    expect(mergeLibrary(own, [], [])).toBe(own);
    expect(mergeLibrary(undefined, [], [])).toBeUndefined();
  });

  it("holds a default's songs, albums and playlists with no catalog of the user's, each marked with its catalog", () => {
    const library = mergeLibrary(undefined, [free()], []);

    expect(library?.tracks.map(({ title }) => title)).toStrictEqual([
      "Aria",
      "Variation 1",
      "First song, as the default lists it",
    ]);
    expect(library?.tracks.map((track) => defaultOf(track))).toStrictEqual([
      MARK,
      MARK,
      MARK,
    ]);
    expect(
      library?.playlists.map((playlist) => [playlist.id, defaultOf(playlist)])
    ).toStrictEqual([[CLASSICAL_ID, MARK]]);
    expect(
      albumsOf(library ?? parsed(CATALOG)).map(({ title, tracks }) => [
        title,
        defaultAmong(tracks)?.title,
      ])
    ).toStrictEqual([
      ["Album One", FREE_MUSIC],
      ["Goldberg Variations", FREE_MUSIC],
    ]);
    expect(library?.liked).toStrictEqual([]);
  });

  it("lists the user's songs first, and a default's song at an address the user's catalog lists once, as the user's entry, in the default's playlist too", () => {
    const own = parsed(CATALOG);
    const library = mergeLibrary(own, [free()], []);
    const classical = library?.playlists.find(({ id }) => id === CLASSICAL_ID);

    expect(library?.tracks.slice(0, 3)).toStrictEqual(own.tracks);
    expect([at(library, ADDRESS_1), defaultOf(own.tracks[0])]).toStrictEqual([
      [own.tracks[0]],
      undefined,
    ]);
    expect([classical?.tracks[0], classical?.tracks[2]]).toStrictEqual([
      ARIA_ID,
      FIRST_ID,
    ]);
    expect([library?.title, library?.liked]).toStrictEqual([
      "Test music",
      own.liked,
    ]);
  });

  it("shows a default's song whose id the user's catalog has under an id of its own, the same each time", () => {
    const own = parsed(CATALOG);
    const library = mergeLibrary(own, [free()], []);
    const again = mergeLibrary(own, [free()], []);
    const variation = titled(library, "Variation 1");

    expect(variation.id).not.toBe(FIRST_ID);
    expect(variation.id).toMatch(/^t-[a-z2-7]{12}$/);
    expect(titled(again, "Variation 1").id).toBe(variation.id);
    expect(
      library?.playlists.find(({ id }) => id === CLASSICAL_ID)?.tracks[1]
    ).toBe(variation.id);
    expect(new Set(library?.tracks.map(({ id }) => id)).size).toBe(
      library?.tracks.length
    );
  });

  it("shows a default's playlist the user's catalog has a copy of once, as the user's", () => {
    const own = parsed(
      JSON.stringify({
        ...(JSON.parse(CATALOG) as object),
        playlists: [
          { id: CLASSICAL_ID, title: "Classical", tracks: [FIRST_ID] },
        ],
      })
    );
    const library = mergeLibrary(own, [free()], []);
    const classical = library?.playlists.filter(
      ({ id }) => id === CLASSICAL_ID
    );

    expect(classical).toStrictEqual(own.playlists);
    expect(classical?.map((playlist) => defaultOf(playlist))).toStrictEqual([
      undefined,
    ]);
  });

  it("shows a song two default catalogs list once, as the first's", () => {
    const more: DefaultCatalog = {
      ...free(),
      catalog: parsed(
        JSON.stringify({
          tracks: [
            {
              id: "t-again",
              source: { address: ADDRESS_3 },
              title: "Aria again",
            },
          ],
          version: 1,
        })
      ),
      id: "more-music",
      title: "More music",
    };
    const library = mergeLibrary(undefined, [free(), more], []);

    expect(at(library, ADDRESS_3).map(({ title }) => title)).toStrictEqual([
      "Aria",
    ]);
  });
});

describe("a default's song copied into the user's catalog", () => {
  it("is the default's entry, under the id the default gives it, the user's own from then on", () => {
    const own = parsed(CATALOG);
    const aria = titled(mergeLibrary(own, [free()], []), "Aria");
    const { catalog, id } = adoptTrack(own, aria);
    const copy = catalog.tracks[catalog.tracks.length - 1];

    expect(id).toBe(ARIA_ID);
    expect(copy).toStrictEqual(parsed(DEFAULT_CATALOG).tracks[0]);
    expect(defaultOf(copy)).toBeUndefined();
    expect(titled(mergeLibrary(catalog, [free()], []), "Aria")).toBe(copy);
    expect(adoptTrack(catalog, aria)).toStrictEqual({ catalog, id: ARIA_ID });
  });

  it("gets a new id where the user's catalog has the default's for another song", () => {
    const own = parsed(CATALOG);
    const variation = titled(mergeLibrary(own, [free()], []), "Variation 1");
    const { catalog, id } = adoptTrack(own, variation);

    expect(id).not.toBe(FIRST_ID);
    expect(id).not.toBe(variation.id);
    expect(at(catalog, ADDRESS_4).map((track) => track.id)).toStrictEqual([id]);
    expect(
      catalog.tracks.filter((track) => track.id === FIRST_ID)
    ).toStrictEqual([own.tracks[0]]);
  });

  it("is not made for a song the user's catalog lists", () => {
    const own = parsed(CATALOG);

    expect(adoptTrack(own, own.tracks[0])).toStrictEqual({
      catalog: own,
      id: FIRST_ID,
    });
  });
});

describe("what AutoMusic learns of a default catalog's song", () => {
  let fake: FakeOs;
  let file: CatalogFile;
  let handle: string;

  beforeEach(() => {
    fake = installFakeOs();
    ({ handle } = fake.addFile("AutoMusic.json", CATALOG, { writable: true }));
    file = new CatalogFile({
      bytes: new TextEncoder().encode(CATALOG),
      handle,
      made: true,
      name: "AutoMusic.json",
    });
  });

  afterEach(() => {
    removeFakeOs();
    localStorage.clear();
  });

  it("is held in AutoMusic's storage and shown with the song, never written to the default nor to the user's catalog", async () => {
    const given = free();
    const before = fake.requests.length;

    file.learn(sourceKey({ address: ADDRESS_4 }), { duration: 412 });
    await file.change((current) => current);

    expect(
      fake.requests
        .slice(before)
        .map(({ method }) => method)
        .filter((method) => method !== "fs.stat" && method !== "fs.read")
    ).toStrictEqual([]);
    expect(fake.textOf(handle)).toBe(CATALOG);
    expect(heldEntries()).toStrictEqual([
      {
        at: expect.any(Number) as number,
        duration: 412,
        key: `address:${ADDRESS_4}`,
      },
    ]);
    expect(
      titled(
        mergeLibrary(file.getState().catalog, [given], heldSnapshot()),
        "Variation 1"
      ).duration
    ).toBe(412);
    expect([given.catalog.tracks[1].duration, given.text]).toStrictEqual([
      undefined,
      DEFAULT_CATALOG,
    ]);
  });

  it("is written into the user's copy of the song, with the write that makes it", async () => {
    file.learn(sourceKey({ address: ADDRESS_4 }), { duration: 412 });

    const variation = titled(
      mergeLibrary(file.getState().catalog, [free()], heldSnapshot()),
      "Variation 1"
    );

    await file.change((current) => adoptTrack(current, variation).catalog);

    expect(at(parsed(fake.textOf(handle)), ADDRESS_4)[0]?.duration).toBe(412);
    expect(heldEntries()).toStrictEqual([]);
  });

  it("of a song the user's catalog lists is written into it, as before", async () => {
    file.learn(sourceKey({ address: ADDRESS_2 }), { duration: 200 });
    await file.change((current) => current);

    expect(at(parsed(fake.textOf(handle)), ADDRESS_2)[0]?.duration).toBe(200);
    expect(heldEntries()).toStrictEqual([]);
  });
});

describe("the default catalogs the OS gives", () => {
  let fake: FakeOs;

  beforeEach(() => {
    fake = installFakeOs();
  });

  afterEach(() => {
    removeFakeOs();
    jest.restoreAllMocks();
  });

  it("are those of kind music, each read as a catalog and hidden or not; one that is no catalog is left out, the console says why", async () => {
    const said = jest.spyOn(console, "info").mockImplementation(() => {
      // empty
    });

    fake.defaultCatalogs = [
      freeMusic(true),
      { ...freeMusic(), id: "free-videos", kind: "videos" },
      { ...freeMusic(), id: "broken", text: "{", title: "Broken" },
    ];

    const read = await readDefaults();

    expect(
      read.map(({ catalog, from, hidden, id, title }) => [
        id,
        title,
        from,
        hidden,
        catalog.tracks.length,
      ])
    ).toStrictEqual([[FREE_MUSIC_ID, FREE_MUSIC, "os", true, 3]]);
    expect(said).toHaveBeenCalledWith(leftOutText("Broken", NOT_JSON_TEXT));
    expect((await readDefaults(read))[0].catalog).toBe(read[0].catalog);
  });

  it("keep the address on Autonomi the OS gives a default catalog where it is one, and none that is not", async () => {
    fake.defaultCatalogs = [
      freeMusic(false, FREE_MUSIC_ADDRESS),
      { ...freeMusic(), id: "none" },
      {
        ...freeMusic(),
        address: FREE_MUSIC_ADDRESS.toUpperCase(),
        id: "upper",
      },
      { ...freeMusic(), address: FREE_MUSIC_ADDRESS.slice(2), id: "short" },
      {
        ...freeMusic(),
        address: `autonomi://${FREE_MUSIC_ADDRESS}`,
        id: "url",
      },
    ];

    const read = await readDefaults();

    expect(read.map(({ address, id }) => [id, address])).toStrictEqual([
      [FREE_MUSIC_ID, FREE_MUSIC_ADDRESS],
      ["none", undefined],
      ["upper", undefined],
      ["short", undefined],
      ["url", undefined],
    ]);
    expect(read.slice(1).some((one) => "address" in one)).toBe(false);
  });

  it("are none in an OS before them", async () => {
    expect(hasDefaults()).toBe(true);

    fake.dropCatalogs();

    expect(hasDefaults()).toBe(false);
    await expect(readDefaults()).resolves.toStrictEqual([]);
  });
});
