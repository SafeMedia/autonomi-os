import { memo, useContext } from "react";
import { type CatalogVideo } from "apps/autotube/catalog";
import { formatDuration, isLocal, metaLine } from "apps/autotube/functions";
import { LibraryContext } from "apps/autotube/libraryContext";
import Thumbnail from "apps/autotube/Thumbnail";


type VideoRowProps = {
  current?: boolean;
  index?: number;
  now: number;
  onOpen: (video: CatalogVideo) => void;
  video: CatalogVideo;
};

const VideoRow: FC<VideoRowProps> = ({
  current = false,
  index,
  now,
  onOpen,
  video,
}) => {
  const from = useContext(LibraryContext)?.videoDefaults.get(video.id);

  return (
    <li className="video-row-item">
      <div
        aria-current={current || undefined}
        aria-label={video.title}
        className={index === undefined ? "video-row" : "video-row with-index"}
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
        {index !== undefined && (
          <span aria-hidden="true" className="row-index">
            {index}
          </span>
        )}
        <div className="thumb row-thumb">
          <Thumbnail image={video.thumbnail} video={video} />
          <div className="badges">
            {isLocal(video) && <span className="badge local">local</span>}
            {video.duration !== undefined && (
              <span className="badge duration">
                {formatDuration(video.duration)}
              </span>
            )}
          </div>
        </div>
        <div className="row-words">
          <p className="row-title">{video.title}</p>
          {from && <p className="catalog-name">{from.title}</p>}
          <p className="meta">{metaLine(video, now)}</p>
        </div>
      </div>
    </li>
  );
};

export default memo(VideoRow);
