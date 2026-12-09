import { TextDecoder, TextEncoder } from "util";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  albumsOf,
  artistsOf,
  type Catalog,
  type CatalogTrack,
} from "apps/automusic/catalog";
import { popularOf, titleSize } from "apps/automusic/CollectionPage";
import { quickPicksOf } from "apps/automusic/Home";
import { libraryEntries, sortEntries } from "apps/automusic/LibraryPage";
import {
  contextName,
  isPickPlaying,
  sameContext,
  tracksOfContext,
  viewOfContext,
} from "apps/automusic/picks";
import { type RecentItem } from "apps/automusic/playState";
import QueueView, { nextFromText } from "apps/automusic/QueueView";
import SearchPage, {
  BROWSE_TITLE,
  noResultsText,
} from "apps/automusic/SearchPage";
import { columnsFor } from "apps/automusic/Shelf";
import StyledAutoMusic, {
  TOP_BAR_HEIGHT,
} from "apps/automusic/StyledAutoMusic";
import { type ListActions } from "apps/automusic/TrackList";
import { type Player } from "apps/automusic/usePlayer";


// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { TextDecoder, TextEncoder });
// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const track = (
  n: number,
  fields: Partial<CatalogTrack> = {}
): CatalogTrack => ({
  album: "Album One",
  artist: "Band A",
  id: `t-${n}`,
  source: { address: n.toString(16).padStart(64, "0") },
  title: `Song ${n}`,
  ...fields,
});

const CATALOG: Catalog = {
  albums: [],
  liked: [{ at: "2026-10-20T10:00:00Z", track: "t-2" }],
  playlists: [
    {
      addedAt: "2026-10-01T00:00:00Z",
      id: "p-mix",
      title: "Mix",
      tracks: ["t-1", "t-3"],
    },
    {
      addedAt: "2026-10-05T00:00:00Z",
      id: "p-new",
      title: "Newer",
      tracks: [],
    },
  ],
  tracks: [
    track(1, { addedAt: "2026-10-01T00:00:00Z", trackNumber: 1 }),
    track(2, { addedAt: "2026-10-02T00:00:00Z", trackNumber: 2 }),
    track(3, {
      addedAt: "2026-10-03T00:00:00Z",
      album: "Album Two",
      artist: "Solo B",
      genre: "Jazz",
      source: { path: "/Users/Public/Music/other.mp3" },
      title: "Other song",
    }),
  ],
  version: 1,
};
const ALBUMS = albumsOf(CATALOG);
const ARTISTS = artistsOf(CATALOG, ALBUMS);
const albumOne = ALBUMS.find(({ title }) => title === "Album One");
const albumTwo = ALBUMS.find(({ title }) => title === "Album Two");

const noop = (): void => undefined;
const ACTIONS: ListActions = {
  isLiked: () => false,
  onLike: noop,
  onMenu: noop,
  paused: false,
};

let container: HTMLDivElement;
let root: Root | undefined;

const draw = (element: React.JSX.Element): string => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });

  return container.textContent ?? "";
};

const search = (text: string): React.JSX.Element => (
  <SearchPage
    actions={ACTIONS}
    albums={ALBUMS}
    artists={ARTISTS}
    catalog={CATALOG}
    columns={4}
    go={noop}
    onBrowse={noop}
    onPickMenu={noop}
    onPlay={noop}
    onPlayPick={noop}
    text={text}
  />
);

describe("the pages of AutoMusic", () => {
  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = undefined;
    container?.remove();
  });

  it("picks Liked Songs first for Home's quick picks, then what was played last, each once", () => {
    if (!albumOne) throw new Error("No Album One");

    const recent: RecentItem[] = [
      { at: 3, id: albumOne.id, kind: "album" },
      { at: 2, id: "p-mix", kind: "playlist" },
      { at: 1, id: albumOne.id, kind: "album" },
      { at: 0, id: "p-gone", kind: "playlist" },
    ];
    const picks = quickPicksOf(recent, ALBUMS, ARTISTS, CATALOG);

    expect(picks.map(({ kind }) => kind)).toStrictEqual([
      "liked",
      "album",
      "playlist",
    ]);
  });

  it("sizes a hero title by its length, and ranks an artist's popular songs by plays then by age", () => {
    expect(
      ["Short", "x".repeat(30), "x".repeat(60)].map((title) => titleSize(title))
    ).toStrictEqual(["size-l", "size-m", "size-s"]);
    expect(
      popularOf(CATALOG.tracks, { "t-1": 2, "t-2": 5 }).map(({ id }) => id)
    ).toStrictEqual(["t-2", "t-1", "t-3"]);
  });

  it("lists the library's entries by the filter, and orders them", () => {
    const all = libraryEntries(ALBUMS, ARTISTS, CATALOG);
    const playlists = libraryEntries(ALBUMS, ARTISTS, CATALOG, "playlists");
    const recent: RecentItem[] = albumTwo
      ? [{ at: Date.UTC(2026, 9, 25), id: albumTwo.id, kind: "album" }]
      : [];

    expect(all.map(({ kind }) => kind)).toStrictEqual([
      "playlist",
      "playlist",
      "album",
      "album",
      "artist",
      "artist",
    ]);
    expect(playlists).toHaveLength(2);
    expect(
      sortEntries(all, "alphabetical", []).map((entry) =>
        entry.kind === "playlist"
          ? entry.playlist.title
          : entry.kind === "album"
            ? entry.album.title
            : entry.artist.name
      )
    ).toStrictEqual([
      "Album One",
      "Album Two",
      "Band A",
      "Mix",
      "Newer",
      "Solo B",
    ]);
    expect(sortEntries(all, "recents", recent)[0]).toMatchObject({
      kind: "album",
    });
    expect(sortEntries(all, "creator", [])[0]).toMatchObject({ kind: "album" });
  });

  it("names and lists what a play context stands for", () => {
    if (!albumOne) throw new Error("No Album One");

    const album = { id: albumOne.id, kind: "album" } as const;

    expect(
      tracksOfContext(album, CATALOG, ALBUMS, ARTISTS)?.map(({ id }) => id)
    ).toStrictEqual(["t-1", "t-2"]);
    expect(
      tracksOfContext({ kind: "liked" }, CATALOG, ALBUMS, ARTISTS)?.map(
        ({ id }) => id
      )
    ).toStrictEqual(["t-2"]);
    expect(
      contextName({ id: "p-mix", kind: "playlist" }, CATALOG, ALBUMS, ARTISTS)
    ).toBe("Mix");
    expect(viewOfContext(album)).toStrictEqual({
      id: albumOne.id,
      kind: "album",
    });
    expect(sameContext(album, { id: albumOne.id, kind: "album" })).toBe(true);
  });

  it("marks a card as playing only for its own context", () => {
    if (!albumOne || !albumTwo) throw new Error("No albums");

    expect(
      isPickPlaying(
        { album: albumOne, kind: "album" },
        { id: albumOne.id, kind: "album" }
      )
    ).toBe(true);
    expect(
      isPickPlaying(
        { album: albumOne, kind: "album" },
        { id: albumTwo.id, kind: "album" }
      )
    ).toBe(false);
    expect(isPickPlaying({ kind: "liked" }, { kind: "liked" })).toBe(true);
    expect(isPickPlaying({ kind: "liked" }, undefined)).toBe(false);
  });

  it("fits two to six cards in a row by the page's width", () => {
    expect(
      [300, 800, 1200, 2400].map((width) => columnsFor(width))
    ).toStrictEqual([2, 3, 5, 6]);
  });

  it("draws Browse all with the genres, the results of a search, and nothing found", () => {
    expect(draw(search(""))).toContain(BROWSE_TITLE);
    expect(container.textContent).toContain("Jazz");

    act(() => {
      root?.unmount();
    });
    container.remove();

    expect(draw(search("jazz"))).toContain("Other song");
    expect(container.querySelector(".result-title")?.textContent).toBe(
      "Other song"
    );

    act(() => {
      root?.unmount();
    });
    container.remove();

    expect(draw(search("zzz"))).toContain(noResultsText("zzz"));
  });

  it("lays out a search's results under the top bar, the songs beside the top result only where their titles have room, and hides the browser's own clear button", () => {
    draw(<StyledAutoMusic>{search("song")}</StyledAutoMusic>);

    const results = getComputedStyle(
      container.querySelector(".results-top") as HTMLElement
    );
    const cancel = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule): rule is CSSStyleRule => "selectorText" in rule)
      .filter(({ selectorText }) =>
        selectorText.endsWith(
          ".search-field input::-webkit-search-cancel-button"
        )
      )
      .map(({ style }) => style.getPropertyValue("display"));

    expect([
      results.display,
      results.flexWrap,
      results.paddingTop,
    ]).toStrictEqual(["flex", "wrap", `${TOP_BAR_HEIGHT + 8}px`]);
    expect(
      [
        ...container.querySelectorAll<HTMLElement>(".results-top > section"),
      ].map((section) => {
        const { flexGrow, minWidth } = getComputedStyle(section);

        return [section.getAttribute("aria-label"), flexGrow, minWidth];
      })
    ).toStrictEqual([
      ["Top result", "1", "min(100%, 320px)"],
      ["Songs found", "1.4", "min(100%, 720px)"],
    ]);
    expect(cancel).toStrictEqual(["none"]);
  });

  it("draws the queue in its parts: now playing, next in queue, next from the list", () => {
    const player = {
      clearQueue: noop,
      current: CATALOG.tracks[0],
      jumpTo: noop,
      toggle: noop,
      upcoming: [
        { manual: true, track: CATALOG.tracks[2] },
        { track: CATALOG.tracks[1] },
      ],
    } as unknown as Player;
    const text = draw(
      <QueueView actions={ACTIONS} contextName="Album One" player={player} />
    );

    expect(text).toContain("Now playing");
    expect(text).toContain("Next in queue");
    expect(text).toContain(nextFromText("Album One"));
    expect(container.querySelectorAll(".track")).toHaveLength(3);
  });
});
