import { memo, type MouseEvent } from "react";
import { type CoverRef } from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import { HeartIcon, PlayIcon } from "apps/automusic/icons";


type CardProps = {
  cover?: CoverRef;
  covers?: readonly (CoverRef | undefined)[];
  liked?: boolean;
  name: string;
  onContextMenu?: (event: MouseEvent) => void;
  onOpen: () => void;
  onPlay?: () => void;
  playing?: boolean;
  round?: boolean;
  sub?: string;
};

const Card: FC<CardProps> = ({
  cover,
  covers,
  liked = false,
  name,
  onContextMenu,
  onOpen,
  onPlay,
  playing = false,
  round = false,
  sub,
}) => (
  <div
    className={`card${playing ? " playing" : ""}`}
    onContextMenu={onContextMenu}
  >
    <button
      aria-label={sub ? `${name}, ${sub}` : name}
      className="card-open"
      onClick={onOpen}
      type="button"
    >
      {liked ? (
        <span aria-hidden="true" className="cover liked">
          <HeartIcon size={40} filled />
        </span>
      ) : (
        <Cover cover={cover} covers={covers} name={name} round={round} />
      )}
      <span className="card-title">{name}</span>
      {sub && <span className="card-sub">{sub}</span>}
    </button>
    {onPlay && (
      <span className="card-play">
        <button
          aria-label={`Play ${name}`}
          className="play-circle"
          onClick={(event) => {
            event.stopPropagation();
            onPlay();
          }}
          type="button"
        >
          <PlayIcon size={22} />
        </button>
      </span>
    )}
  </div>
);

export default memo(Card);
