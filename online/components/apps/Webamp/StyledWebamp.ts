import { m as motion } from "motion/react";
import styled from "styled-components";

type StyledWebampProps = {
  $minimized: boolean;
  $zIndex: number;
};

const StyledWebamp = styled(motion.div)<StyledWebampProps>`
  inset: 0;
  pointer-events: none;
  position: absolute;
  z-index: ${({ $zIndex }) => $zIndex};

  > #webamp {
    pointer-events: ${({ $minimized }) => ($minimized ? "none" : "auto")};
    transform: scale(var(--webamp-scale, 1));
    transform-origin: 0 0;
  }

  .scale-handle {
    height: 12px;
    pointer-events: auto;
    position: absolute;
    touch-action: none;
    width: 12px;
    z-index: 1;

    &.nwse {
      cursor: nwse-resize;
    }

    &.nesw {
      cursor: nesw-resize;
    }
  }
`;

export default StyledWebamp;
