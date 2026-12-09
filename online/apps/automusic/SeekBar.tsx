import { memo } from "react";
import { formatDuration } from "apps/automusic/format";


type SeekBarProps = {
  disabled?: boolean;
  duration: number;
  onSeek: (seconds: number) => void;
  position: number;
};

const SeekBar: FC<SeekBarProps> = ({
  disabled = false,
  duration,
  onSeek,
  position,
}) => {
  const max = duration > 0 ? duration : 1;
  const value = Math.min(position, max);
  const percent = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <>
      <span>{formatDuration(position)}</span>
      <input
        aria-label="Seek"
        aria-valuetext={`${formatDuration(position)} of ${formatDuration(duration)}`}
        className="slider"
        disabled={disabled || duration <= 0}
        max={max}
        min={0}
        onChange={(event) => onSeek(Number(event.target.value))}
        step={1}
        style={{ "--am-slider-value": `${percent}%` } as React.CSSProperties}
        type="range"
        value={value}
      />
      <span>{duration > 0 ? formatDuration(duration) : "–:––"}</span>
    </>
  );
};

export default memo(SeekBar);
