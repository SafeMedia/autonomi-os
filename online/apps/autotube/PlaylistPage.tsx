import { memo, useState } from "react";
import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  videoById,
} from "apps/autotube/catalog";
import CatalogLine from "apps/autotube/CatalogLine";
import { coverOf, playlistSummary, shuffled } from "apps/autotube/functions";
import { PlayGlyph } from "apps/autotube/icons";
import Thumbnail from "apps/autotube/Thumbnail";
import VideoRow from "apps/autotube/VideoRow";


const LONG_DESCRIPTION = 200;

type PlaylistPageProps = {
  catalog: Catalog;
  current?: string;
  from?: string;
  line?: React.JSX.Element;
  now: number;
  onHide?: () => Promise<void>;
  onPlay: (video: CatalogVideo, at: number, queue?: string[]) => void;
  onTag: (tag: string) => void;
  playlist: CatalogPlaylist;
};

const PlaylistPage: FC<PlaylistPageProps> = ({
  catalog,
  current,
  from,
  line,
  now,
  onHide,
  onPlay,
  onTag,
  playlist,
}) => {
  const [expanded, setExpanded] = useState(false);
  const entries = playlist.videos.flatMap((id, at) => {
    const video = videoById(catalog, id);

    return video ? [{ at, video }] : [];
  });
  const videos = entries.map(({ video }) => video);
  const [first] = entries;
  const longDescription =
    (playlist.description?.length ?? 0) > LONG_DESCRIPTION ||
    (playlist.description?.split("\n").length ?? 0) > 3;
  const shuffle = (): void => {
    const queue = shuffled(videos.map(({ id }) => id));
    const start = videos.find(({ id }) => id === queue[0]);

    if (start) onPlay(start, 0, queue);
  };

  return (
    <div aria-label={playlist.title} className="playlist-page" role="region">
      <header className="playlist-header">
        <div className="thumb playlist-cover">
          <Thumbnail image={coverOf(playlist, videos)} />
        </div>
        <div className="playlist-words">
          <h1 className="playlist-title">{playlist.title}</h1>
          {from && onHide && <CatalogLine onHide={onHide} title={from} />}
          {line}
          {playlist.description && (
            <div
              className="playlist-description"
              data-clamped={!expanded || undefined}
            >
              <p className="description-text">{playlist.description}</p>
              {longDescription && (
                <button
                  className="text-button"
                  onClick={() => setExpanded((shown) => !shown)}
                  type="button"
                >
                  {expanded ? "Show less" : "Show more"}
                </button>
              )}
            </div>
          )}
          {playlist.tags.length > 0 && (
            <div aria-label="Tags" className="tags" role="toolbar">
              {playlist.tags.map((tag) => (
                <button
                  key={tag}
                  className="chip"
                  onClick={() => onTag(tag)}
                  title={`Videos tagged ${tag}`}
                  type="button"
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
          <p className="meta playlist-summary">{playlistSummary(videos)}</p>
          <div className="playlist-actions">
            <button
              className="pill primary"
              disabled={!first}
              onClick={() => first && onPlay(first.video, first.at)}
              type="button"
            >
              <PlayGlyph size={18} />
              Play all
            </button>
            <button
              className="pill"
              disabled={videos.length < 2}
              onClick={shuffle}
              type="button"
            >
              Shuffle
            </button>
          </div>
        </div>
      </header>
      {videos.length > 0 ? (
        <ul aria-label="Videos of the playlist" className="rows playlist-rows">
          {entries.map(({ at, video }, index) => (
            <VideoRow
              key={`${at}:${video.id}`}
              current={video.id === current}
              index={index + 1}
              now={now}
              onOpen={(chosen) => onPlay(chosen, at)}
              video={video}
            />
          ))}
        </ul>
      ) : (
        <p className="meta">This playlist has no videos yet.</p>
      )}
    </div>
  );
};

export default memo(PlaylistPage);
