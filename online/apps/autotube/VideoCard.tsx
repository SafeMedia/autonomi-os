import { memo, useContext } from "react";
import { type CatalogVideo } from "apps/autotube/catalog";
import { formatDuration, isLocal, metaLine } from "apps/autotube/functions";
import { PlayGlyph } from "apps/autotube/icons";
import { LibraryContext } from "apps/autotube/libraryContext";
import Thumbnail from "apps/autotube/Thumbnail";


type VideoCardProps = {
  added?: boolean;
  now: number;
  onOpen: (video: CatalogVideo) => void;
  progress?: number;
  video: CatalogVideo;
};

const VideoCard: FC<VideoCardProps> = ({
  added = false,
  now,
  onOpen,
  progress,
  video,
}) => {
  const from = useContext(LibraryContext)?.videoDefaults.get(video.id);

  return (
    <li className="card">
      <div
        aria-label={video.title}
        className="card-link"
        data-added={added || undefined}
        data-video={video.id}
        onClick={() => onOpen(video)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onOpen(video);
          }
        }}
        role="link"
        tabIndex={0}
      >
        <div className="thumb">
          <Thumbnail image={video.thumbnail} video={video} />
          <span aria-hidden="true" className="play-circle">
            <PlayGlyph size={28} />
          </span>
          <div className="badges">
            {isLocal(video) && <span className="badge local">local</span>}
            {video.duration !== undefined && (
              <span className="badge duration">
                {formatDuration(video.duration)}
              </span>
            )}
          </div>
          {progress !== undefined && (
            <div aria-hidden="true" className="progress">
              <span
                className="progress-fill"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          )}
        </div>
        <p className="card-title">{video.title}</p>
        {from && <p className="catalog-name">{from.title}</p>}
        <p className="meta">{metaLine(video, now)}</p>
      </div>
    </li>
  );
};

export default memo(VideoCard);
