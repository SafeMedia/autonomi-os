import {
  ANT_FOOTPRINT,
  ANT_MARGIN,
  ANT_SIDE,
} from "components/system/Ant/StyledAnt";
import { type WindowState } from "contexts/session/types";
import { TASKBAR_HEIGHT } from "utils/constants";
import { pxToNum } from "utils/functions";
import { type AntPlace } from "utils/settings";


export const PANEL_SIZE = Object.freeze({ height: 560, width: 380 });
export const PANEL_MIN_SIZE = Object.freeze({ height: 320, width: 300 });

export type PanelRect = { height: number; width: number; x: number; y: number };

export type Desktop = { height: number; width: number };

export const desktopNow = (): Desktop => ({
  height: Math.max(0, window.innerHeight - TASKBAR_HEIGHT),
  width: window.innerWidth,
});

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(value, high));

export const panelRect = (
  state: undefined | WindowState,
  place: AntPlace,
  desktop: Desktop
): PanelRect => {
  const { position, size } = state ?? {};
  const below = ANT_MARGIN + (place === "taskbar" ? 0 : ANT_FOOTPRINT);
  const width = clamp(
    size ? pxToNum(size.width) : PANEL_SIZE.width,
    Math.min(PANEL_MIN_SIZE.width, desktop.width),
    desktop.width
  );
  const height = clamp(
    size
      ? pxToNum(size.height)
      : Math.min(
          PANEL_SIZE.height,
          Math.max(desktop.height - below, PANEL_MIN_SIZE.height)
        ),
    Math.min(PANEL_MIN_SIZE.height, desktop.height),
    desktop.height
  );
  const besideAnt = {
    x: place === "left" ? ANT_SIDE : desktop.width - width - ANT_SIDE,
    y: desktop.height - height - below,
  };

  return {
    height,
    width,
    x: clamp(position?.x ?? besideAnt.x, 0, desktop.width - width),
    y: clamp(position?.y ?? besideAnt.y, 0, desktop.height - height),
  };
};

export const windowStateOf = ({
  height,
  width,
  x,
  y,
}: PanelRect): WindowState => ({
  position: { x, y },
  size: { height, width },
});
