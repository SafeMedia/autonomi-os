import { memo, useContext } from "react";
import {
  type Catalog,
  type CatalogPlaylist,
  playlistVideos,
} from "apps/autotube/catalog";
import { coverOf, playlistSummary } from "apps/autotube/functions";
import { PlaylistsIcon } from "apps/autotube/icons";
import { LibraryContext } from "apps/autotube/libraryContext";
import Thumbnail from "apps/autotube/Thumbnail";


export const NO_PLAYLISTS_TEXT = "No playlists yet";
export const NO_PLAYLISTS_HELP =
  "A catalog can hold playlists; on a video's page, Add to playlist makes one.";

type PlaylistsViewProps = {
  catalog?: Catalog;
  columns: number;
  onOpen: (playlist: CatalogPlaylist) => void;
};

const PlaylistsView: FC<PlaylistsViewProps> = ({
  catalog,
  columns,
  onOpen,
}) => {
  const library = useContext(LibraryContext);

  if (!catalog) {
    return (
      <section aria-busy="true" aria-label="Playlists" className="empty" />
    );
  }

  if (catalog.playlists.length === 0) {
    return (
      <section aria-label="Playlists" className="empty">
        <PlaylistsIcon />
        <h2 className="section-title">{NO_PLAYLISTS_TEXT}</h2>
        <p>{NO_PLAYLISTS_HELP}</p>
      </section>
    );
  }

  return (
    <section aria-label="Playlists">
      <h1 className="page-title page-heading">Playlists</h1>
      <ul
        className="grid"
        style={{ "--columns": columns } as React.CSSProperties}
      >
        {catalog.playlists.map((playlist) => {
          const videos = playlistVideos(catalog, playlist);
          const from = library?.playlistDefaults.get(playlist.id);

          return (
            <li key={playlist.id} className="card">
              <div
                aria-label={playlist.title}
                className="card-link playlist-card"
                data-playlist={playlist.id}
                onClick={() => onOpen(playlist)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onOpen(playlist);
                  }
                }}
                role="link"
                tabIndex={0}
              >
                <div className="stack">
                  <div className="thumb">
                    <Thumbnail image={coverOf(playlist, videos)} />
                  </div>
                </div>
                <p className="card-title">{playlist.title}</p>
                {from && <p className="catalog-name">{from.title}</p>}
                <p className="meta">{playlistSummary(videos)}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default memo(PlaylistsView);
