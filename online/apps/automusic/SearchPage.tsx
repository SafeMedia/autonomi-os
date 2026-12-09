import { memo, type MouseEvent, useMemo, useState } from "react";
import {
  type Album,
  type Artist,
  artistOf,
  type Catalog,
  type CatalogTrack,
  genresOf,
  searchCatalog,
  sortTracks,
} from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import { PlayIcon } from "apps/automusic/icons";
import PickCard from "apps/automusic/PickCard";
import {
  coverOf,
  coversOf,
  LIKED_SONGS,
  nameOf,
  type Pick,
  subOf,
  viewOf,
} from "apps/automusic/picks";
import { type PlayContext } from "apps/automusic/playState";
import Shelf from "apps/automusic/Shelf";
import { LIKED_COLOUR, placeholderGradient } from "apps/automusic/theme";
import TrackList, { type ListActions } from "apps/automusic/TrackList";
import { type Browse, type View } from "apps/automusic/useViewHistory";


export const BROWSE_TITLE = "Browse all";
export const LOCAL_FILES = "Local files";
export const RECENTLY_ADDED = "Recently added";
export const SONGS_AT_FIRST = 4;
export const RECENT_LIMIT = 50;
export const NO_RESULTS_HELP =
  "Check the spelling, or try fewer words: every word must be found in a song's title, artist, album or genre, or in an album's, an artist's or a playlist's name.";
export const noResultsText = (text: string): string =>
  `No results found for “${text.trim()}”`;

const SEARCH: PlayContext = { kind: "search" };

type SearchPageProps = {
  actions: ListActions;
  albums: readonly Album[];
  artists: readonly Artist[];
  browse?: Browse;
  catalog: Catalog;
  columns: number;
  go: (view: View) => void;
  nowPlaying?: View;
  onBrowse: (text: string) => void;
  onPickMenu: (pick: Pick, event: MouseEvent) => void;
  onPlay: (
    tracks: readonly CatalogTrack[],
    index: number,
    context: PlayContext
  ) => void;
  onPlayPick: (pick: Pick) => void;
  text: string;
};

const NO_SONGS_TEXT_OF: Record<Browse, string> = {
  local: "No song of the library is a file of this OS.",
  recent: "No songs yet.",
};

const SearchPage: FC<SearchPageProps> = ({
  actions,
  albums,
  artists,
  browse,
  catalog,
  columns,
  go,
  nowPlaying,
  onBrowse,
  onPickMenu,
  onPlay,
  onPlayPick,
  text,
}) => {
  const [allSongs, setAllSongs] = useState(false);
  const results = useMemo(
    () => searchCatalog(catalog, text, albums, artists),
    [albums, artists, catalog, text]
  );
  const genres = useMemo(() => genresOf(catalog.tracks), [catalog.tracks]);
  const local = useMemo(
    () =>
      sortTracks(
        catalog.tracks.filter(({ source }) => "path" in source),
        "title"
      ),
    [catalog.tracks]
  );
  const recent = useMemo(
    () => sortTracks(catalog.tracks, "latest").slice(0, RECENT_LIMIT),
    [catalog.tracks]
  );
  const typed = text.trim().length > 0;

  if (!typed && browse) {
    const list = browse === "local" ? local : recent;

    return (
      <>
        <section className="header">
          <h1 className="greeting">
            {browse === "local" ? LOCAL_FILES : RECENTLY_ADDED}
          </h1>
        </section>
        {list.length > 0 ? (
          <TrackList
            actions={actions}
            onPlay={(index) => onPlay(list, index, SEARCH)}
            tracks={list}
            showAlbum
            showCover
          />
        ) : (
          <p className="dim section">{NO_SONGS_TEXT_OF[browse]}</p>
        )}
      </>
    );
  }

  if (!typed) {
    return (
      <>
        <section className="header">
          <h1 className="greeting">{BROWSE_TITLE}</h1>
        </section>
        <div
          className="section browse-tiles"
          style={{ "--am-columns": columns } as React.CSSProperties}
        >
          {genres.map(({ count, genre }) => (
            <button
              key={genre}
              aria-label={`${genre}, ${count} ${count === 1 ? "song" : "songs"}`}
              className="browse-tile"
              onClick={() => onBrowse(genre)}
              style={{ background: placeholderGradient(genre) }}
              type="button"
            >
              {genre}
            </button>
          ))}
          <button
            className="browse-tile"
            onClick={() => go({ kind: "liked" })}
            style={{ background: LIKED_COLOUR }}
            type="button"
          >
            {LIKED_SONGS}
          </button>
          {local.length > 0 && (
            <button
              className="browse-tile"
              onClick={() => go({ browse: "local", kind: "search" })}
              style={{ background: placeholderGradient(LOCAL_FILES) }}
              type="button"
            >
              {LOCAL_FILES}
            </button>
          )}
          <button
            className="browse-tile"
            onClick={() => go({ browse: "recent", kind: "search" })}
            style={{ background: placeholderGradient(RECENTLY_ADDED) }}
            type="button"
          >
            {RECENTLY_ADDED}
          </button>
        </div>
      </>
    );
  }

  const { top, tracks } = results;
  const nothing =
    tracks.length === 0 &&
    results.albums.length === 0 &&
    results.artists.length === 0 &&
    results.playlists.length === 0;

  if (nothing || !top) {
    return (
      <div className="empty" role="status">
        <h2>{noResultsText(text)}</h2>
        <p>{NO_RESULTS_HELP}</p>
      </div>
    );
  }

  const topTrack = top.kind === "track" ? top.track : undefined;
  const topPick: Pick | undefined = top.kind === "track" ? undefined : top;
  const topName = topPick ? nameOf(topPick) : (topTrack?.title ?? "");
  const topSub = topPick
    ? subOf(topPick, catalog)
    : `Song · ${topTrack ? artistOf(topTrack) : ""}`;
  const topTrackCover = topTrack?.cover;
  const playTop = (): void => {
    if (topPick) {
      onPlayPick(topPick);
    } else if (top.kind === "track") {
      onPlay(tracks, tracks.indexOf(top.track), SEARCH);
    }
  };
  const openTop = (): void => {
    if (topPick) {
      go(viewOf(topPick));
    } else {
      playTop();
    }
  };
  const shownTracks = allSongs ? tracks : tracks.slice(0, SONGS_AT_FIRST);

  return (
    <>
      <div className="results-top">
        <section aria-label="Top result" className="section tight">
          <div className="section-head">
            <h2 className="section-title">Top result</h2>
          </div>
          <div
            className="top-result"
            onContextMenu={
              topPick
                ? (event) => {
                    event.preventDefault();
                    onPickMenu(topPick, event);
                  }
                : undefined
            }
          >
            <button
              aria-label={`${topName}, ${topSub}`}
              className="top-open"
              onClick={openTop}
              type="button"
            >
              <Cover
                cover={topPick ? coverOf(topPick) : topTrackCover}
                covers={topPick ? coversOf(topPick, catalog) : undefined}
                name={topName}
                round={topPick?.kind === "artist"}
                size={92}
              />
              <span className="result-title">{topName}</span>
              <span className="result-sub">{topSub}</span>
            </button>
            <span className="top-play">
              <button
                aria-label={`Play ${topName}`}
                className="play-circle"
                onClick={playTop}
                type="button"
              >
                <PlayIcon size={22} />
              </button>
            </span>
          </div>
        </section>
        {tracks.length > 0 && (
          <section aria-label="Songs found" className="section tight">
            <div className="section-head">
              <h2 className="section-title">Songs</h2>
              {tracks.length > SONGS_AT_FIRST && (
                <button
                  className="show-all"
                  onClick={() => setAllSongs((was) => !was)}
                  type="button"
                >
                  {allSongs ? "Show less" : "Show all"}
                </button>
              )}
            </div>
            <TrackList
              actions={actions}
              onPlay={(index) => onPlay(tracks, index, SEARCH)}
              tracks={shownTracks}
              showAlbum
              showCover
            />
          </section>
        )}
      </div>
      {results.albums.length > 0 && (
        <Shelf columns={columns} title="Albums">
          {results.albums.slice(0, columns * 2).map((album) => (
            <PickCard
              key={album.id}
              catalog={catalog}
              go={go}
              nowPlaying={nowPlaying}
              onMenu={onPickMenu}
              onPlay={onPlayPick}
              pick={{ album, kind: "album" }}
            />
          ))}
        </Shelf>
      )}
      {results.artists.length > 0 && (
        <Shelf columns={columns} title="Artists">
          {results.artists.slice(0, columns * 2).map((artist) => (
            <PickCard
              key={artist.id}
              catalog={catalog}
              go={go}
              nowPlaying={nowPlaying}
              onMenu={onPickMenu}
              onPlay={onPlayPick}
              pick={{ artist, kind: "artist" }}
            />
          ))}
        </Shelf>
      )}
      {results.playlists.length > 0 && (
        <Shelf columns={columns} title="Playlists">
          {results.playlists.slice(0, columns * 2).map((playlist) => (
            <PickCard
              key={playlist.id}
              catalog={catalog}
              go={go}
              nowPlaying={nowPlaying}
              onMenu={onPickMenu}
              onPlay={onPlayPick}
              pick={{ kind: "playlist", playlist }}
            />
          ))}
        </Shelf>
      )}
    </>
  );
};


export default memo(SearchPage);
