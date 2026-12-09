import { readFileSync } from "fs";
import { join } from "path";
import { TextDecoder, TextEncoder } from "util";
import {
  addToPlaylist,
  addTrack,
  albumsOf,
  artistsOf,
  type Catalog,
  emptyCatalog,
  genresOf,
  isLiked,
  likedTracks,
  MAX_COVER_LENGTH,
  moveInPlaylist,
  NOT_A_CATALOG_TEXT,
  NOT_JSON_TEXT,
  parseCatalog,
  playlistTracks,
  removeFromPlaylist,
  removePlaylist,
  removeTrack,
  searchCatalog,
  serializeCatalog,
  setLiked,
  sortTracks,
  totalDuration,
  trackById,
  UNKNOWN_ALBUM,
  UNKNOWN_ARTIST,
  upsertPlaylist,
  WRONG_VERSION_TEXT,
} from "apps/automusic/catalog";
import { problemAfterColon } from "apps/automusic/format";
import { notACatalogText } from "apps/automusic/useLoadCatalog";


// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { TextDecoder, TextEncoder });

const freeMusicText = (): string =>
  readFileSync(
    // eslint-disable-next-line unicorn/prefer-module
    join(__dirname, "../../../public/catalogs/automusic/free-music.json"),
    "utf8"
  );

const ADDRESS =
  "2e36c503096c296a9bb17258fc29dda5d9f5ba9706964000ec0760f9adbc7082";
const OTHER = "a".repeat(64);

const parsed = (text: object | string): Catalog => {
  const result = parseCatalog(
    typeof text === "string" ? text : JSON.stringify(text)
  );

  if ("problem" in result) throw new Error(result.problem);

  return result.catalog;
};

const problemOf = (text: object | string): string => {
  const result = parseCatalog(
    typeof text === "string" ? text : JSON.stringify(text)
  );

  return "problem" in result ? result.problem : "";
};

const library = (): Catalog =>
  parsed({
    liked: [{ at: "2026-10-27T10:00:00Z", track: "t-b1" }, "t-a2", "t-none"],
    playlists: [
      {
        id: "p-road",
        title: "Road trip",
        tracks: [
          "t-a1",
          "t-b1",
          { source: { address: OTHER }, title: "Inline" },
        ],
      },
    ],
    tracks: [
      {
        addedAt: "2026-10-20T10:00:00Z",
        album: "Field recordings",
        artist: "Autonomi samples",
        duration: 252,
        id: "t-a1",
        source: { address: ADDRESS },
        title: "Dawn chorus",
        trackNumber: 1,
        year: 2025,
      },
      {
        addedAt: "2026-10-21T10:00:00Z",
        album: "Field recordings",
        artist: "Autonomi samples",
        duration: 225,
        genre: "Ambient",
        id: "t-a2",
        source: { path: "/Users/Public/Music/three.mp3" },
        title: "Three tones",
        trackNumber: 2,
      },
      {
        addedAt: "2026-10-22T10:00:00Z",
        album: "Late nights",
        artist: "Night Shift",
        cover: "data:image/jpeg;base64,AAAA",
        duration: 300,
        genre: "ambient",
        id: "t-b1",
        source: { address: "b".repeat(64) },
        title: "After hours",
        year: 2024,
      },
      {
        album: "Everyone",
        albumArtist: "Various artists",
        artist: "Night Shift",
        id: "t-c1",
        source: { address: "c".repeat(64) },
        title: "Together",
      },
    ],
    version: 1,
  });

describe("reading a catalog", () => {
  it("reads the default catalog the OS gives, Free music: 51 songs in three playlists, no liked song", () => {
    const catalog = parsed(freeMusicText());

    expect(catalog.tracks).toHaveLength(51);
    expect(catalog.tracks[0]).toMatchObject({
      album: "The Open Goldberg Variations",
      artist: "Johann Sebastian Bach",
      title: "Goldberg Variations: Aria",
    });
    expect(
      catalog.playlists.map(({ title, tracks }) => [title, tracks.length])
    ).toStrictEqual([
      ["Classical", 15],
      ["Instrumental", 18],
      ["Songs", 18],
    ]);
    expect(catalog.liked).toStrictEqual([]);
  });

  it("refuses what is not a catalog at all, by its first problem", () => {
    expect(problemOf("{")).toBe(NOT_JSON_TEXT);
    expect(problemOf([])).toBe(NOT_A_CATALOG_TEXT);
    expect(problemOf({ version: 2 })).toBe(WRONG_VERSION_TEXT);
    expect(problemOf({ tracks: {}, version: 1 })).toBe(NOT_A_CATALOG_TEXT);
  });

  it("refuses a track that is not one, naming it", () => {
    expect(problemOf({ tracks: [{ title: "No source" }], version: 1 })).toMatch(
      /^Track 1 “No source” has no source/
    );
    expect(
      problemOf({
        tracks: [{ source: { address: "nope" }, title: "Bad" }],
        version: 1,
      })
    ).toMatch(/not an Autonomi address/);
    expect(
      problemOf({
        tracks: [
          {
            cover: "https://x/y.jpg",
            source: { address: ADDRESS },
            title: "Web",
          },
        ],
        version: 1,
      })
    ).toMatch(/is on the web/);
    expect(
      problemOf({
        tracks: [{ source: { address: ADDRESS }, title: "Year", year: 12345 }],
        version: 1,
      })
    ).toMatch(/its year is not a whole number from 0 to 9999/);
    expect(
      problemOf({
        playlists: [{ title: "Lost", tracks: ["t-missing"] }],
        tracks: [],
        version: 1,
      })
    ).toMatch(/not the id of a track in the catalog/);
  });

  it("puts its first problem in lower case after the colon of the refusal, the reader's own sentence keeping its capital", () => {
    const problem = problemOf({ tracks: [{ title: "Untitled" }], version: 1 });

    expect([NOT_JSON_TEXT, problem]).toStrictEqual([
      "The catalog is not a JSON file.",
      expect.stringMatching(/^Track 1 “Untitled” has no source/),
    ]);
    expect([
      notACatalogText(NOT_JSON_TEXT),
      notACatalogText(problem),
    ]).toStrictEqual([
      "That file is not a catalog AutoMusic reads: the catalog is not a JSON file.",
      expect.stringMatching(
        /^That file is not a catalog AutoMusic reads: track 1 “Untitled” has no source/
      ),
    ]);
    expect(
      [
        "Two albums have the same id.",
        "AutoMusic plays FLAC.",
        "JSON is text.",
      ].map(problemAfterColon)
    ).toStrictEqual([
      "two albums have the same id.",
      "AutoMusic plays FLAC.",
      "JSON is text.",
    ]);
  });

  it("refuses a cover of 128 KB or more as a data URL", () => {
    expect(
      problemOf({
        tracks: [
          {
            cover: `data:image/jpeg;base64,${"A".repeat(MAX_COVER_LENGTH)}`,
            source: { address: ADDRESS },
            title: "Big",
          },
        ],
        version: 1,
      })
    ).toMatch(/128 KB or more/);
  });

  it("gives items without ids stable ids, lists a track given inside a playlist, and drops liked songs it does not have", () => {
    const first = library();
    const second = library();
    const inline = first.tracks.find(({ title }) => title === "Inline");

    expect(inline?.id).toMatch(/^t-[a-z2-7]{12}$/);
    expect(second.tracks.find(({ title }) => title === "Inline")?.id).toBe(
      inline?.id
    );
    expect(first.playlists[0].tracks).toStrictEqual([
      "t-a1",
      "t-b1",
      inline?.id,
    ]);
    expect(first.liked).toStrictEqual([
      { at: "2026-10-27T10:00:00Z", track: "t-b1" },
      { track: "t-a2" },
    ]);
  });

  it("keeps fields it does not know and a year written as text", () => {
    const catalog = parsed({
      mood: "calm",
      tracks: [
        {
          rating: 5,
          source: { address: ADDRESS },
          title: "Rated",
          year: "1999",
        },
      ],
      version: 1,
    });
    const written = JSON.parse(serializeCatalog(catalog)) as Record<
      string,
      unknown
    >;

    expect(catalog.extra).toStrictEqual({ mood: "calm" });
    expect(catalog.tracks[0].extra).toStrictEqual({ rating: 5 });
    expect(catalog.tracks[0].year).toBe(1999);
    expect(written.mood).toBe("calm");
    expect((written.tracks as Record<string, unknown>[])[0].rating).toBe(5);
  });

  it("writes what it read back the same, the tracks first and the liked songs last", () => {
    const text = serializeCatalog(library());
    const again = parsed(text);

    expect(serializeCatalog(again)).toBe(text);
    expect(Object.keys(JSON.parse(text) as object)).toStrictEqual([
      "version",
      "tracks",
      "albums",
      "playlists",
      "liked",
    ]);
  });
});

describe("albums and artists read off the tracks", () => {
  it("groups the tracks by album artist and album, in disc and track order, with the album's year and cover", () => {
    const albums = albumsOf(library());
    const field = albums.find(({ title }) => title === "Field recordings");

    expect(
      albums.map(({ artist, title }) => `${artist} – ${title}`)
    ).toStrictEqual([
      "Various artists – Everyone",
      "Autonomi samples – Field recordings",
      "Night Shift – Late nights",
      "Unknown artist – Unknown album",
    ]);
    expect(field?.tracks.map(({ title }) => title)).toStrictEqual([
      "Dawn chorus",
      "Three tones",
    ]);
    expect(field?.year).toBe(2025);
    expect(albums.find(({ title }) => title === "Late nights")?.cover).toBe(
      "data:image/jpeg;base64,AAAA"
    );
    expect(albums.every(({ id }) => id.startsWith("a-"))).toBe(true);
  });

  it("lets an album entry give an album its own year and cover", () => {
    const catalog = parsed({
      albums: [
        {
          artist: "Autonomi samples",
          cover: { address: OTHER },
          title: "Field recordings",
          year: 2020,
        },
      ],
      tracks: [
        {
          album: "Field recordings",
          artist: "Autonomi samples",
          source: { address: ADDRESS },
          title: "A",
          year: 2025,
        },
      ],
      version: 1,
    });
    const [album] = albumsOf(catalog);

    expect(album.year).toBe(2020);
    expect(album.cover).toStrictEqual({ address: OTHER });
    expect(album.id).toBe(catalog.albums[0].id);
  });

  it("puts tracks with no artist or album under the unknown ones", () => {
    const catalog = parsed({
      tracks: [{ source: { address: ADDRESS }, title: "Alone" }],
      version: 1,
    });
    const [album] = albumsOf(catalog);

    expect([album.artist, album.title]).toStrictEqual([
      UNKNOWN_ARTIST,
      UNKNOWN_ALBUM,
    ]);
    expect(artistsOf(catalog).map(({ name }) => name)).toStrictEqual([
      UNKNOWN_ARTIST,
    ]);
  });

  it("names every artist, with their tracks and albums, by name", () => {
    const artists = artistsOf(library());
    const night = artists.find(({ name }) => name === "Night Shift");

    expect(artists.map(({ name }) => name)).toStrictEqual([
      "Autonomi samples",
      "Night Shift",
      UNKNOWN_ARTIST,
      "Various artists",
    ]);
    expect(night?.tracks.map(({ title }) => title)).toStrictEqual([
      "After hours",
      "Together",
    ]);
    expect(night?.albums.map(({ title }) => title)).toStrictEqual([
      "Late nights",
    ]);
    expect(night?.cover).toBe("data:image/jpeg;base64,AAAA");
  });

  it("counts the genres in any case, the most common first", () => {
    expect(genresOf(library().tracks)).toStrictEqual([
      { count: 2, genre: "Ambient" },
    ]);
  });
});

describe("changing a catalog", () => {
  it("adds a track (into a playlist too), with a new id when its own is taken", () => {
    const catalog = library();
    const added = addTrack(
      catalog,
      { id: "t-a1", source: { address: OTHER }, title: "Twin" },
      "p-road"
    );
    const twin = added.tracks.find(({ title }) => title === "Twin");

    expect(twin?.id).not.toBe("t-a1");
    expect(added.playlists[0].tracks.at(-1)).toBe(twin?.id);
  });

  it("removes a track from the catalog, its playlists and the liked songs", () => {
    const catalog = removeTrack(library(), "t-b1");

    expect(trackById(catalog, "t-b1")).toBeUndefined();
    expect(catalog.playlists[0].tracks).not.toContain("t-b1");
    expect(isLiked(catalog, "t-b1")).toBe(false);
    expect(removeTrack(catalog, "t-b1")).toBe(catalog);
  });

  it("puts a playlist in, and adds a track to it once", () => {
    let catalog = upsertPlaylist(library(), {
      id: "p-new",
      title: "New",
      tracks: [],
    });

    expect(catalog.playlists.map(({ id }) => id)).toStrictEqual([
      "p-road",
      "p-new",
    ]);
    catalog = addToPlaylist(catalog, "p-new", "t-a1");
    expect(addToPlaylist(catalog, "p-new", "t-a1")).toBe(catalog);
    expect(addToPlaylist(catalog, "p-new", "t-none")).toBe(catalog);
    expect(catalog.playlists[1].tracks).toStrictEqual(["t-a1"]);
  });

  it("moves a track in a playlist, takes one out at a place, and deletes the playlist", () => {
    let catalog = upsertPlaylist(library(), {
      id: "p-new",
      title: "New",
      tracks: ["t-a1", "t-b1"],
    });

    catalog = moveInPlaylist(catalog, "p-new", 1, 0);
    expect(
      playlistTracks(catalog, catalog.playlists[1]).map(({ id }) => id)
    ).toStrictEqual(["t-b1", "t-a1"]);
    catalog = removeFromPlaylist(catalog, "p-new", "t-b1", 0);
    expect(catalog.playlists[1].tracks).toStrictEqual(["t-a1"]);
    catalog = removePlaylist(catalog, "p-new");
    expect(catalog.playlists.map(({ id }) => id)).toStrictEqual(["p-road"]);
    expect(removePlaylist(catalog, "p-new")).toBe(catalog);
  });

  it("likes and unlikes a song, the latest liked first", () => {
    let catalog = setLiked(library(), "t-a1", true, "2026-10-28T00:00:00Z");

    expect(likedTracks(catalog).map(({ id }) => id)).toStrictEqual([
      "t-a1",
      "t-b1",
      "t-a2",
    ]);
    expect(setLiked(catalog, "t-a1", true)).toBe(catalog);
    catalog = setLiked(catalog, "t-a1", false);
    expect(isLiked(catalog, "t-a1")).toBe(false);
    expect(setLiked(catalog, "t-none", true)).toBe(catalog);
  });

  it("starts from an empty catalog with a title", () => {
    expect(emptyCatalog("Mine")).toStrictEqual({
      albums: [],
      liked: [],
      playlists: [],
      title: "Mine",
      tracks: [],
      version: 1,
    });
  });
});

describe("finding and ordering songs", () => {
  it("searches every word over titles, artists, albums and genres, and names the best match", () => {
    const results = searchCatalog(library(), "night");

    expect(results.top).toStrictEqual({
      artist: expect.objectContaining({ name: "Night Shift" }) as unknown,
      kind: "artist",
    });
    expect(results.albums.map(({ title }) => title)).toStrictEqual([
      "Late nights",
    ]);
    expect(results.tracks.map(({ title }) => title)).toStrictEqual([
      "After hours",
      "Together",
    ]);
  });

  it("needs every word, finds playlists, and finds nothing for blank text", () => {
    const catalog = library();

    expect(searchCatalog(catalog, "field dawn").tracks).toHaveLength(1);
    expect(searchCatalog(catalog, "road").top?.kind).toBe("playlist");
    expect(searchCatalog(catalog, "zzz").top).toBeUndefined();
    expect(searchCatalog(catalog, "  ").tracks).toStrictEqual([]);
  });

  it("orders by the time added, those with no time last", () => {
    const { tracks } = library();
    const latest = sortTracks(tracks, "latest");

    expect(latest.map(({ id }) => id).slice(0, 3)).toStrictEqual([
      "t-b1",
      "t-a2",
      "t-a1",
    ]);
    expect(latest).toHaveLength(5);
    expect(sortTracks(tracks, "oldest")[0].id).toBe("t-a1");
  });

  it("orders by title, by artist and by album", () => {
    const { tracks } = library();

    expect(sortTracks(tracks, "title").map(({ title }) => title)).toStrictEqual(
      ["After hours", "Dawn chorus", "Inline", "Three tones", "Together"]
    );
    expect(
      sortTracks(tracks, "artist")
        .map(({ id }) => id)
        .slice(0, 4)
    ).toStrictEqual(["t-a1", "t-a2", "t-c1", "t-b1"]);
    expect(sortTracks(tracks, "album")[0].album).toBe("Everyone");
  });

  it("adds up the lengths it knows", () => {
    expect(totalDuration(library().tracks)).toBe(777);
  });
});
