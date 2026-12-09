import { memo } from "react";
import { artistOf, type CoverRef } from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import {
  ExpandIcon,
  HeartIcon,
  NextIcon,
  NoteIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  QueueIcon,
  RepeatIcon,
  ShuffleIcon,
  StopIcon,
  VolumeIcon,
} from "apps/automusic/icons";
import {
  CONNECTING_TEXT,
  downloadingText,
  LOCATING_TEXT,
  STARTING_TEXT,
} from "apps/automusic/media";
import SeekBar from "apps/automusic/SeekBar";
import { type Player, READING_TEXT } from "apps/automusic/usePlayer";


export const NOTHING_PLAYING_TITLE = "Nothing playing";
export const NOTHING_PLAYING_HELP = "Choose a song to start";
export const CHOOSE_FILE_HELP = "A file of this OS, outside the folder:";

type NowPlayingBarProps = {
  cover?: CoverRef;
  liked: boolean;
  onAlbum: () => void;
  onArtist: () => void;
  onLike: (liked: boolean) => void;
  onNowPlaying: () => void;
  onQueue: () => void;
  player: Player;
  queueOpen: boolean;
};

export const progressText = (player: Player): string | undefined => {
  const { status } = player;

  if (status.phase !== "starting") return undefined;

  switch (status.progress.phase) {
    case "downloading":
      return downloadingText(status.progress.loaded, status.progress.total);
    case "connecting":
      return CONNECTING_TEXT;
    case "locating":
      return LOCATING_TEXT;
    case "reading":
      return READING_TEXT;
    default:
      return STARTING_TEXT;
  }
};

const repeatLabel = (repeat: Player["repeat"]): string => {
  switch (repeat) {
    case "all":
      return "Repeat, all";
    case "one":
      return "Repeat, one";
    default:
      return "Repeat, off";
  }
};

const NowPlayingBar: FC<NowPlayingBarProps> = ({
  cover,
  liked,
  onAlbum,
  onArtist,
  onLike,
  onNowPlaying,
  onQueue,
  player,
  queueOpen,
}) => {
  const { current, duration, muted, position, repeat, shuffle, status, volume } =
    player;
  const busy = progressText(player);
  const playing = status.phase === "playing";
  const level = muted ? 0 : volume / 100;
  let words: React.JSX.Element;

  if (status.phase === "failed") {
    words = (
      <>
        <span className="np-title problem" role="alert" title={status.text}>
          {status.text}
        </span>
        <span className="np-artist">
          <button className="link-button" onClick={player.retry} type="button">
            Try again
          </button>
        </span>
      </>
    );
  } else if (status.phase === "choose") {
    words = (
      <>
        <span className="np-title">{status.name}</span>
        <span className="np-artist">
          {CHOOSE_FILE_HELP}{" "}
          <button className="link-button" onClick={player.choose} type="button">
            Choose it…
          </button>
        </span>
      </>
    );
  } else if (current) {
    words = (
      <>
        <button
          className="np-title link-button"
          onClick={onAlbum}
          type="button"
        >
          {current.title}
        </button>
        <button
          className="np-artist link-button"
          onClick={onArtist}
          type="button"
        >
          {artistOf(current)}
        </button>
      </>
    );
  } else {
    words = (
      <>
        <span className="np-title">{NOTHING_PLAYING_TITLE}</span>
        <span className="np-artist">{NOTHING_PLAYING_HELP}</span>
      </>
    );
  }

  return (
    <footer aria-label="Now playing" className="now-playing">
      <div className="left">
        {current ? (
          <button
            aria-label={`${current.album ?? current.title}, the album`}
            className="icon-button"
            onClick={onAlbum}
            style={{ padding: 0 }}
            type="button"
          >
            <Cover
              cover={cover}
              name={current.album ?? current.title}
              size={56}
            />
          </button>
        ) : (
          <span aria-hidden="true" className="cover" style={{ height: 56, width: 56 }}>
            <NoteIcon />
          </span>
        )}
        <div className="np-words">{words}</div>
        {current && (
          <button
            aria-label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
            aria-pressed={liked}
            className="icon-button"
            onClick={() => onLike(!liked)}
            type="button"
          >
            <HeartIcon filled={liked} />
          </button>
        )}
      </div>
      <div className="centre">
        <div className="controls">
          <button
            aria-label={shuffle ? "Shuffle, on" : "Shuffle, off"}
            aria-pressed={shuffle}
            className={`icon-button${shuffle ? " on" : ""}`}
            onClick={player.toggleShuffle}
            type="button"
          >
            <ShuffleIcon />
          </button>
          <button
            aria-label="Previous"
            className="icon-button"
            disabled={!current}
            onClick={player.previous}
            type="button"
          >
            <PreviousIcon />
          </button>
          <button
            aria-label={playing ? "Pause" : "Play"}
            className="play-pause"
            disabled={!current || Boolean(busy) || status.phase === "failed"}
            onClick={player.toggle}
            type="button"
          >
            {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          </button>
          <button
            aria-label="Next"
            className="icon-button"
            disabled={!current}
            onClick={player.next}
            type="button"
          >
            <NextIcon />
          </button>
          <button
            aria-label={repeatLabel(repeat)}
            aria-pressed={repeat !== "off"}
            className={`icon-button${repeat === "off" ? "" : " on"}`}
            onClick={player.cycleRepeat}
            type="button"
          >
            <RepeatIcon />
            {repeat === "one" && <span className="badge">1</span>}
          </button>
        </div>
        <div className="seek">
          {busy ? (
            <>
              <span role="status">{busy}</span>
              <div
                aria-label="Downloading"
                className="progress busy"
                role="progressbar"
              >
                <span className="progress-fill" />
              </div>
              <button
                aria-label="Stop"
                className="icon-button"
                onClick={player.stop}
                type="button"
              >
                <StopIcon />
              </button>
            </>
          ) : (
            <SeekBar
              disabled={!current}
              duration={duration}
              onSeek={player.seek}
              position={position}
            />
          )}
        </div>
      </div>
      <div className="right">
        <button
          aria-label="Queue"
          aria-pressed={queueOpen}
          className={`icon-button queue-button${queueOpen ? " on" : ""}`}
          onClick={onQueue}
          type="button"
        >
          <QueueIcon />
        </button>
        <button
          aria-label={muted ? "Unmute" : "Mute"}
          className="icon-button"
          onClick={player.toggleMute}
          type="button"
        >
          <VolumeIcon level={level} />
        </button>
        <input
          aria-label="Volume"
          className="slider volume"
          max={100}
          min={0}
          onChange={(event) => player.setVolume(Number(event.target.value))}
          step={1}
          style={
            { "--am-slider-value": `${muted ? 0 : volume}%` } as React.CSSProperties
          }
          type="range"
          value={muted ? 0 : volume}
        />
        <button
          aria-label="Now Playing view"
          className="icon-button"
          disabled={!current}
          onClick={onNowPlaying}
          type="button"
        >
          <ExpandIcon />
        </button>
      </div>
    </footer>
  );
};

export default memo(NowPlayingBar);
