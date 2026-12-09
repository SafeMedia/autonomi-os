import styled from "styled-components";
import { ANT_FOOTPRINT } from "components/system/Ant/StyledAnt";
import { TASKBAR_HEIGHT } from "utils/constants";


export const CORNER_Z_INDEX = 9000;
export const CORNER_MARGIN = 12;

type StyledCornerProps = {
  $aboveAnt: boolean;
  $giveWay: boolean;
};

const StyledCorner = styled.div<StyledCornerProps>`
  align-items: flex-end;
  bottom: ${({ $aboveAnt }) =>
    TASKBAR_HEIGHT + CORNER_MARGIN + ($aboveAnt ? ANT_FOOTPRINT : 0)}px;
  display: flex;
  flex-direction: column;
  max-width: calc(100% - ${2 * CORNER_MARGIN}px);
  pointer-events: none;
  position: fixed;
  right: ${CORNER_MARGIN}px;
  z-index: ${({ $giveWay }) => ($giveWay ? 0 : CORNER_Z_INDEX)};
`;

export default StyledCorner;
