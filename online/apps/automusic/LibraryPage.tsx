import { memo, type MouseEvent } from "react";
import {
  type Album,
  type Artist,
  type Catalog,
} from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import { defaultOf } from "apps/automusic/defaults";
import { HeartIcon, PlusIcon } from "apps/automusic/icons";
import PickCard from "apps/automusic/PickCard";
import {
  coverOf,
  isPickPlaying,
  keyOf,
  nameOf,
  type Pick,
  subOf,
  viewOf,
} from "apps/automusic/picks";
import { type RecentItem } from "apps/automusic/playState";
import { type LibraryEntry, type LibraryFilter } from "apps/automusic/Sidebar";
import { type View } from "apps/automusic/useViewHistory";


export type LibrarySort = "alphabetical" | "creator" | "recents";
export type LibraryLayout = "grid" | "list";

export const SORTS: readonly { label: string; sort: LibrarySort }[] = [
  { label: "Recents", sort: "recents" },
  { label: "Alphabetical", sort: "alphabetical" },
  { label: "Creator", sort: "creator" },
];
export const FILTERS: readonly { filter: LibraryFilter; label: string }[] = [
  { filter: "playlists", label: "Playlists" },
  { filter: "albums", label: "Albums" },
  { filter: "artists", label: "Artists" },
  { filter: "liked", label: "Liked" },
];
export const EMPTY_LIBRARY_TEXT = "Nothing in your library yet.";
export const LIBRARY_TITLE = "Your Library";

const ORDER = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export const libraryEntries = (
  albums: readonly Album[],
  artists: readonly Artist[],
  catalog: Catalog,
  filter?: LibraryFilter
): LibraryEntry[] => {
  const entries: LibraryEntry[] = [];

  if (!filter || filter === "playlists") {
    catalog.playlists.forEach((playlist) =>
      entries.push({ count: playlist.tracks.length, kind: "playlist", playlist })
    );
  }
  if (!filter || filter === "albums") {
    albums.forEach((album) => entries.push({ album, kind: "album" }));
  }
  if (!filter || filter === "artists") {
    artists.forEach((artist) => entries.push({ artist, kind: "artist" }));
  }

  return entries;
};

export const entryPick = (entry: LibraryEntry): Pick => {
  switch (entry.kind) {
    case "album":
      return { album: entry.album, kind: "album" };
    case "artist":
      return { artist: entry.artist, kind: "artist" };
    default:
      return { kind: "playlist", playlist: entry.playlist };
  }
};

const creatorOf = (entry: LibraryEntry): string => {
  switch (entry.kind) {
    case "album":
      return entry.album.artist;
    case "artist":
      return entry.artist.name;
    default:
      return defaultOf(entry.playlist)?.title ?? "You";
  }
};

const entryName = (entry: LibraryEntry): string => nameOf(entryPick(entry));

export const sortEntries = (
  entries: readonly LibraryEntry[],
  sort: LibrarySort,
  recent: readonly RecentItem[]
): LibraryEntry[] => {

  switch (sort) {
    case "alphabetical":
      return [...entries].sort((a, b) => ORDER.compare(entryName(a), entryName(b)));
    case "creator":
      return [...entries].sort(
        (a, b) =>
          ORDER.compare(creatorOf(a), creatorOf(b)) ||
          ORDER.compare(entryName(a), entryName(b))
      );
    default: {
      const playedAt = new Map(
        recent.map((item) => [`${item.kind}:${item.id}`, item.at])
      );
      const timeOf = (entry: LibraryEntry): number =>
        playedAt.get(keyOf(entryPick(entry))) ??
        (entry.kind === "playlist" && entry.playlist.addedAt
          ? Date.parse(entry.playlist.addedAt) || 0
          : 0);

      return [...entries].sort(
        (a, b) => timeOf(b) - timeOf(a) || ORDER.compare(entryName(a), entryName(b))
      );
    }
  }
};

type LibraryPageProps = {
  catalog: Catalog;
  columns: number;
  entries: readonly LibraryEntry[];
  filter?: LibraryFilter;
  go: (view: View) => void;
  layout: LibraryLayout;
  likedCount: number;
  nowPlaying?: View;
  onAddMusic: () => void;
  onFilter: (filter?: LibraryFilter) => void;
  onLayout: (layout: LibraryLayout) => void;
  onNewPlaylist: () => void;
  onPickMenu: (pick: Pick, event: MouseEvent) => void;
  onPlayPick: (pick: Pick) => void;
  onSort: (sort: LibrarySort) => void;
  sort: LibrarySort;
};

const LibraryPage: FC<LibraryPageProps> = ({
  catalog,
  columns,
  entries,
  filter,
  go,
  layout,
  likedCount,
  nowPlaying,
  onAddMusic,
  onFilter,
  onLayout,
  onNewPlaylist,
  onPickMenu,
  onPlayPick,
  onSort,
  sort,
}) => {
  const liked: Pick = { kind: "liked" };
  const showLiked =
    filter === undefined || filter === "playlists" || filter === "liked";
  const picks: Pick[] = [
    ...(showLiked ? [liked] : []),
    ...entries.map(entryPick),
  ];
  const empty = picks.length === 0;

  return (
    <>
      <section className="header">
        <h1 className="greeting">{LIBRARY_TITLE}</h1>
      </section>
      <div className="toolbar">
        <div className="chips">
          {FILTERS.map(({ filter: own, label }) => (
            <button
              key={own}
              aria-pressed={filter === own}
              className="chip"
              onClick={() => onFilter(filter === own ? undefined : own)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <label className="dim">
            <span className="visually-hidden">Sort by</span>
            <select
              className="select"
              onChange={(event) => onSort(event.target.value as LibrarySort)}
              value={sort}
            >
              {SORTS.map(({ label, sort: own }) => (
                <option key={own} value={own}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-pressed={layout === "list"}
            className="chip"
            onClick={() => onLayout("list")}
            type="button"
          >
            List
          </button>
          <button
            aria-pressed={layout === "grid"}
            className="chip"
            onClick={() => onLayout("grid")}
            type="button"
          >
            Grid
          </button>
          <button
            aria-label="Create a playlist"
            className="round-button muted"
            onClick={onNewPlaylist}
            title="Create a playlist"
            type="button"
          >
            <PlusIcon />
          </button>
          <button className="pill" onClick={onAddMusic} type="button">
            Add music
          </button>
        </div>
      </div>
      {empty && (
        <div className="empty">
          <p>{EMPTY_LIBRARY_TEXT}</p>
          <div className="buttons">
            <button className="pill primary" onClick={onAddMusic} type="button">
              Add music
            </button>
          </div>
        </div>
      )}
      {!empty && layout === "grid" && (
        <div className="section">
          <div
            className="shelf"
            style={{ "--am-columns": columns } as React.CSSProperties}
          >
            {picks.map((pick) => (
              <PickCard
                key={keyOf(pick)}
                catalog={catalog}
                go={go}
                nowPlaying={nowPlaying}
                onMenu={onPickMenu}
                onPlay={onPlayPick}
                pick={pick}
              />
            ))}
          </div>
        </div>
      )}
      {!empty && layout === "list" && (
        <div aria-label={LIBRARY_TITLE} className="page-list" role="list">
          {picks.map((pick) => {
            const name = nameOf(pick);
            const sub = subOf(pick, catalog);
            const playing = isPickPlaying(pick, nowPlaying);

            return (
              <button
                key={keyOf(pick)}
                aria-current={playing ? "true" : undefined}
                aria-label={`${name}, ${sub}`}
                className="library-item"
                onClick={() => go(viewOf(pick))}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onPickMenu(pick, event);
                }}
                // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
                role="listitem"
                type="button"
              >
                {pick.kind === "liked" ? (
                  <span
                    aria-hidden="true"
                    className="cover liked"
                    style={{ height: 48, width: 48 }}
                  >
                    <HeartIcon size={20} filled />
                  </span>
                ) : (
                  <Cover
                    cover={coverOf(pick)}
                    name={name}
                    round={pick.kind === "artist"}
                    size={48}
                  />
                )}
                <span className="library-words">
                  <span className="library-name">{name}</span>
                  <span className="library-sub">
                    {pick.kind === "liked" ? `Playlist · ${likedCount} ${likedCount === 1 ? "song" : "songs"}` : sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
};

export default memo(LibraryPage);
