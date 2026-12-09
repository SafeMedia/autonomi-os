import { memo, type MouseEvent } from "react";
import { artistOf, type CatalogTrack } from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import { formatDuration } from "apps/automusic/format";
import { ClockIcon, HeartIcon, MoreIcon, PlayIcon } from "apps/automusic/icons";


export type MenuPoint = { x: number; y: number };

export type TrackPlace =
  | { id: string; index: number; kind: "playlist" }
  | { index: number; kind: "queue" };

export type ListActions = {
  currentId?: string;
  isLiked: (track: CatalogTrack) => boolean;
  onLike: (track: CatalogTrack, liked: boolean) => void;
  onMenu: (track: CatalogTrack, at: MenuPoint, place?: TrackPlace) => void;
  paused: boolean;
};

export const pointOf = (event: MouseEvent): MenuPoint => ({
  x: event.clientX,
  y: event.clientY,
});

export const underButton = (button: HTMLElement): MenuPoint => {
  const box = button.getBoundingClientRect();

  return { x: box.left, y: box.bottom + 4 };
};

export const menuPoint = (event: MouseEvent<HTMLElement>): MenuPoint =>
  event.detail === 0 ? underButton(event.currentTarget) : pointOf(event);

type TrackListProps = {
  actions: ListActions;
  numbered?: boolean;
  onPlay: (index: number) => void;
  placeOf?: (index: number) => TrackPlace;
  showAlbum?: boolean;
  showCover?: boolean;
  tracks: readonly CatalogTrack[];
};

const TrackList: FC<TrackListProps> = ({
  actions,
  numbered = false,
  onPlay,
  placeOf,
  showAlbum = false,
  showCover = false,
  tracks,
}) => {
  const { currentId, isLiked, onLike, onMenu, paused } = actions;

  return (
    <div
      aria-label="Songs"
      className={`tracks${showAlbum ? "" : " no-album"}`}
      role="table"
    >
      <div className="track-head" role="row">
        <span role="columnheader">#</span>
        <span role="columnheader">Title</span>
        {showAlbum && <span role="columnheader">Album</span>}
        <span role="columnheader" />
        <span className="duration" role="columnheader">
          <ClockIcon />
          <span className="visually-hidden">Length</span>
        </span>
        <span role="columnheader" />
      </div>
      {tracks.map((track, index) => {
        const current = track.id === currentId;
        const liked = isLiked(track);
        const local = "path" in track.source;
        const place = placeOf?.(index);
        const rowKey = `${track.id}-${index}`;

        return (
          <div
            key={rowKey}
            aria-current={current ? "true" : undefined}
            className={`track${current ? " current" : ""}`}
            onContextMenu={(event) => {
              event.preventDefault();
              onMenu(track, pointOf(event), place);
            }}
            onDoubleClick={() => onPlay(index)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.target === event.currentTarget) {
                onPlay(index);
              }
            }}
            role="row"
            tabIndex={0}
          >
            <span className="index" role="cell">
              {current && !paused ? (
                <span aria-label="Playing" className="playing-bars" role="img">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
              ) : (
                <>
                  <span className="number">
                    {numbered ? (track.trackNumber ?? index + 1) : index + 1}
                  </span>
                  <button
                    aria-label={`Play ${track.title}`}
                    className="play-glyph icon-button"
                    onClick={() => onPlay(index)}
                    tabIndex={-1}
                    type="button"
                  >
                    <PlayIcon size={14} />
                  </button>
                </>
              )}
            </span>
            <span className="track-words" role="cell">
              {showCover && (
                <Cover
                  cover={track.cover}
                  name={track.album ?? track.title}
                  size={40}
                />
              )}
              <span style={{ minWidth: 0 }}>
                <span className="track-title">
                  {track.title}
                  {local && <span className="tag">Local</span>}
                </span>
                <span className="artist">{artistOf(track)}</span>
              </span>
            </span>
            {showAlbum && (
              <span className="album" role="cell">
                {track.album ?? ""}
              </span>
            )}
            <span role="cell">
              <button
                aria-label={
                  liked
                    ? `Remove ${track.title} from Liked Songs`
                    : `Save ${track.title} to Liked Songs`
                }
                aria-pressed={liked}
                className={`icon-button${liked ? "" : " more"}`}
                onClick={() => onLike(track, !liked)}
                type="button"
              >
                <HeartIcon filled={liked} size={16} />
              </button>
            </span>
            <span className="duration" role="cell">
              {track.duration === undefined
                ? "–:––"
                : formatDuration(track.duration)}
            </span>
            <span role="cell">
              <button
                aria-label={`More options for ${track.title}`}
                className="icon-button more"
                onClick={(event) => onMenu(track, menuPoint(event), place)}
                type="button"
              >
                <MoreIcon size={16} />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
};

export default memo(TrackList);
