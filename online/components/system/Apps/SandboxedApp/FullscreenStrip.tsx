import { memo } from "react";


export const EXIT_FULLSCREEN_LABEL = "Exit full screen";

type FullscreenStripProps = {
  name: string;
  onExit: () => void;
};

const FullscreenStrip: FC<FullscreenStripProps> = ({ name, onExit }) => (
  <div
    aria-label={`${name}, full screen`}
    className="fullscreen-strip"
    role="toolbar"
  >
    <span>{name}</span>
    <button onClick={onExit} type="button">
      {EXIT_FULLSCREEN_LABEL}
    </button>
  </div>
);

export default memo(FullscreenStrip);
