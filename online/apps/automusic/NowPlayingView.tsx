import { memo } from "react";
import { artistOf, type CoverRef } from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import {
  DownIcon,
  ExpandIcon,
  HeartIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  RepeatIcon,
  ShuffleIcon,
} from "apps/automusic/icons";
import { progressText } from "apps/automusic/NowPlayingBar";
import SeekBar from "apps/automusic/SeekBar";
import { pageColour } from "apps/automusic/theme";
import { type Player } from "apps/automusic/usePlayer";


export const NOW_PLAYING_TITLE = "Now Playing";
export const UP_NEXT_LIMIT = 3;
export const NOTHING_PLAYING_TEXT = "Nothing is playing.";

type NowPlayingViewProps = {
  cover?: CoverRef;
  fullscreen: boolean;
  liked: boolean;
  onAlbum: () => void;
  onArtist: () => void;
  onBack: () => void;
  onFullscreen: () => void;
  onLike: (liked: boolean) => void;
  player: Player;
};

const NowPlayingView: FC<NowPlayingViewProps> = ({
  cover,
  fullscreen,
  liked,
  onAlbum,
  onArtist,
  onBack,
  onFullscreen,
  onLike,
  player,
}) => {
  const { current, duration, jumpTo, position, repeat, shuffle, status, upcoming } =
    player;
  const playing = status.phase === "playing";
  const busy = progressText(player);
  const upNext = upcoming.slice(0, UP_NEXT_LIMIT);
  const colour = pageColour(current?.album ?? current?.title ?? NOW_PLAYING_TITLE);

  return (
    <section
      aria-label={NOW_PLAYING_TITLE}
      className="np-view"
      style={{ "--am-page-colour": colour } as React.CSSProperties}
    >
      <div className="np-view-bar">
        <button
          aria-label="Back"
          className="round-button muted"
          onClick={onBack}
          title="Esc"
          type="button"
        >
          <DownIcon />
        </button>
        <span className="kind">{NOW_PLAYING_TITLE}</span>
        <button
          aria-label={fullscreen ? "Leave full screen" : "Full screen"}
          aria-pressed={fullscreen}
          className="round-button muted"
          onClick={onFullscreen}
          title="F"
          type="button"
        >
          <ExpandIcon />
        </button>
      </div>
      {current ? (
        <>
          <div className="np-view-cover">
            <Cover cover={cover} name={current.album ?? current.title} />
          </div>
          <div className="np-view-words">
            <button
              className="np-view-title link-button"
              onClick={onAlbum}
              type="button"
            >
              {current.title}
            </button>
            <button
              className="np-view-artist link-button"
              onClick={onArtist}
              type="button"
            >
              {artistOf(current)}
            </button>
          </div>
          {status.phase === "failed" && (
            <div className="np-view-problem">
              <p role="alert">{status.text}</p>
              <button className="pill" onClick={player.retry} type="button">
                Try again
              </button>
            </div>
          )}
          <div className="np-view-controls">
            <button
              aria-label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
              aria-pressed={liked}
              className="icon-button"
              onClick={() => onLike(!liked)}
              type="button"
            >
              <HeartIcon filled={liked} size={28} />
            </button>
            <button
              aria-label={shuffle ? "Shuffle, on" : "Shuffle, off"}
              aria-pressed={shuffle}
              className={`icon-button${shuffle ? " on" : ""}`}
              onClick={player.toggleShuffle}
              type="button"
            >
              <ShuffleIcon size={28} />
            </button>
            <button
              aria-label="Previous"
              className="icon-button"
              onClick={player.previous}
              type="button"
            >
              <PreviousIcon size={32} />
            </button>
            <button
              aria-label={playing ? "Pause" : "Play"}
              className="play-pause np-view-play"
              disabled={Boolean(busy) || status.phase === "failed"}
              onClick={player.toggle}
              type="button"
            >
              {playing ? <PauseIcon size={28} /> : <PlayIcon size={28} />}
            </button>
            <button
              aria-label="Next"
              className="icon-button"
              onClick={player.next}
              type="button"
            >
              <NextIcon size={32} />
            </button>
            <button
              aria-label={`Repeat, ${repeat}`}
              aria-pressed={repeat !== "off"}
              className={`icon-button${repeat === "off" ? "" : " on"}`}
              onClick={player.cycleRepeat}
              type="button"
            >
              <RepeatIcon size={28} />
              {repeat === "one" && <span className="badge">1</span>}
            </button>
          </div>
          <div className="seek np-view-seek">
            {busy ? (
              <span role="status">{busy}</span>
            ) : (
              <SeekBar duration={duration} onSeek={player.seek} position={position} />
            )}
          </div>
          {upNext.length > 0 && (
            <div aria-label="Next up" className="up-next" role="list">
              <span className="kind">Next up</span>
              {upNext.map(({ track }, index) => (
                <button
                  // eslint-disable-next-line react/no-array-index-key
                  key={`${track.id}-${index}`}
                  aria-label={`Play ${track.title} by ${artistOf(track)} now`}
                  className="up-next-row"
                  onClick={() => jumpTo(index)}
                  // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
                  role="listitem"
                  type="button"
                >
                  <Cover cover={track.cover} name={track.album ?? track.title} size={40} />
                  <span className="library-words">
                    <span className="library-name">{track.title}</span>
                    <span className="library-sub">{artistOf(track)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="dim">{NOTHING_PLAYING_TEXT}</p>
      )}
    </section>
  );
};

export default memo(NowPlayingView);
