import { memo } from "react";
import { type Album, type Artist, type CatalogPlaylist } from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import { defaultAmong, defaultOf, withDefault } from "apps/automusic/defaults";
import { songCount } from "apps/automusic/format";
import {
  AddMusicIcon,
  HeartIcon,
  HomeIcon,
  LibraryIcon,
  PlusIcon,
  SearchIcon,
} from "apps/automusic/icons";
import { type View } from "apps/automusic/useViewHistory";


export type LibraryFilter = "albums" | "artists" | "liked" | "playlists";

export type LibraryEntry =
  | { album: Album; kind: "album" }
  | { artist: Artist; kind: "artist" }
  | { count: number; kind: "playlist"; playlist: CatalogPlaylist; };

type SidebarProps = {
  compact: boolean;
  entries: readonly LibraryEntry[];
  filter?: LibraryFilter;
  go: (view: View) => void;
  likedCount: number;
  onAddMusic: () => void;
  onFilter: (filter?: LibraryFilter) => void;
  onNewPlaylist: () => void;
  view: View;
};

const FILTERS: readonly { filter: LibraryFilter; label: string }[] = [
  { filter: "playlists", label: "Playlists" },
  { filter: "albums", label: "Albums" },
  { filter: "artists", label: "Artists" },
  { filter: "liked", label: "Liked" },
];

const isCurrent = (view: View, entry: LibraryEntry): boolean =>
  (entry.kind === "album" && view.kind === "album" && view.id === entry.album.id) ||
  (entry.kind === "artist" && view.kind === "artist" && view.id === entry.artist.id) ||
  (entry.kind === "playlist" && view.kind === "playlist" && view.id === entry.playlist.id);

const Sidebar: FC<SidebarProps> = ({
  compact,
  entries,
  filter,
  go,
  likedCount,
  onAddMusic,
  onFilter,
  onNewPlaylist,
  view,
}) => (
  <nav aria-label="Main" className={`sidebar${compact ? " compact" : ""}`}>
    <div className="panel nav">
      <button
        aria-current={view.kind === "home" ? "page" : undefined}
        aria-label="Home"
        className="nav-item"
        onClick={() => go({ kind: "home" })}
        type="button"
      >
        <HomeIcon />
        <span className="label">Home</span>
      </button>
      <button
        aria-current={view.kind === "search" ? "page" : undefined}
        aria-label="Search"
        className="nav-item"
        onClick={() => go({ kind: "search" })}
        type="button"
      >
        <SearchIcon />
        <span className="label">Search</span>
      </button>
      <button
        aria-current={view.kind === "import" ? "page" : undefined}
        aria-label="Add music"
        className="nav-item"
        onClick={onAddMusic}
        type="button"
      >
        <AddMusicIcon />
        <span className="label">Add music</span>
      </button>
    </div>
    <div className="panel library">
      <div className="library-head">
        <button
          aria-current={view.kind === "library" ? "page" : undefined}
          aria-label="Your Library"
          className="library-title nav-item"
          onClick={() => go({ kind: "library" })}
          type="button"
        >
          <LibraryIcon />
          <span className="label">Your Library</span>
        </button>
        {!compact && (
          <button
            aria-label="Create a playlist"
            className="round-button muted"
            onClick={onNewPlaylist}
            title="Create a playlist"
            type="button"
          >
            <PlusIcon />
          </button>
        )}
      </div>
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
      <div className="library-list">
        {(filter === undefined ||
          filter === "playlists" ||
          filter === "liked") && (
          <button
            aria-current={view.kind === "liked" ? "page" : undefined}
            aria-label={`Liked Songs, ${songCount(likedCount)}`}
            className="library-item"
            onClick={() => go({ kind: "liked" })}
            type="button"
          >
            <span aria-hidden="true" className="cover liked" style={{ height: 48, width: 48 }}>
              <HeartIcon size={20} filled />
            </span>
            <span className="library-words">
              <span className="library-name">Liked Songs</span>
              <span className="library-sub">
                Playlist · {likedCount} {likedCount === 1 ? "song" : "songs"}
              </span>
            </span>
          </button>
        )}
        {entries.map((entry) => {
          const name =
            entry.kind === "album"
              ? entry.album.title
              : entry.kind === "artist"
                ? entry.artist.name
                : entry.playlist.title;
          const sub = withDefault(
            entry.kind === "album"
              ? `Album · ${entry.album.artist}`
              : entry.kind === "artist"
                ? "Artist"
                : `Playlist · ${entry.count} ${entry.count === 1 ? "song" : "songs"}`,
            entry.kind === "album"
              ? defaultAmong(entry.album.tracks)
              : entry.kind === "artist"
                ? defaultAmong(entry.artist.tracks)
                : defaultOf(entry.playlist)
          );
          const target: View =
            entry.kind === "album"
              ? { id: entry.album.id, kind: "album" }
              : entry.kind === "artist"
                ? { id: entry.artist.id, kind: "artist" }
                : { id: entry.playlist.id, kind: "playlist" };

          return (
            <button
              key={`${entry.kind}-${name}-${target.id}`}
              aria-current={isCurrent(view, entry) ? "page" : undefined}
              aria-label={`${name}, ${sub}`}
              className="library-item"
              onClick={() => go(target)}
              type="button"
            >
              <Cover
                cover={
                  entry.kind === "album"
                    ? entry.album.cover
                    : entry.kind === "artist"
                      ? entry.artist.cover
                      : entry.playlist.cover
                }
                name={name}
                round={entry.kind === "artist"}
                size={48}
              />
              <span className="library-words">
                <span className="library-name">{name}</span>
                <span className="library-sub">{sub}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  </nav>
);

export default memo(Sidebar);
