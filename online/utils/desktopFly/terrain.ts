
import { TASKBAR_HEIGHT } from "utils/constants";
import { type Ledge } from "utils/desktopFly/fly";

type ScreenLedge = {
  id: number;
  x0: number;
  x1: number;
  y: number;
  z: number;
};

type TerrainRect = {
  bottom: number;
  id: number;
  left: number;
  right: number;
  top: number;
  z: number;
};

const windowIds = new WeakMap<Element, number>();
let nextWindowId = 1;

const idFor = (element: Element): number => {
  let id = windowIds.get(element);

  if (id === undefined) {
    id = nextWindowId;
    nextWindowId += 1;
    windowIds.set(element, id);
  }

  return id;
};

const MIN_LEDGE_WIDTH = 24;
const ICON_HEIGHT = 4;
const TASKBAR_HEIGHT_Z = 7;
const WINDOW_BASE_Z = 12;
const WINDOW_STACK_STEP = 5;
const WINDOW_MAX_Z = 40;
const MENU_Z = 46;
const ICON_LIST_SELECTOR = "main > ol";
const ICON_SELECTOR = `${ICON_LIST_SELECTOR} > li`;
const MENU_SELECTOR = "#__next > nav";

const collectRects = (width: number, height: number): TerrainRect[] => {
  const rects: TerrainRect[] = [];
  const addElement = (element: Element, zOverride?: number): void => {
    const { style } = element as HTMLElement;

    if (style.pointerEvents === "none") return;

    const { bottom, left, right, top } = element.getBoundingClientRect();

    if (right - left < MIN_LEDGE_WIDTH || bottom <= top) return;
    if (top < 4 || top > height - TASKBAR_HEIGHT) return;

    const z =
      zOverride ??
      Number.parseInt(
        style.zIndex || window.getComputedStyle(element).zIndex,
        10
      );

    rects.push({
      bottom,
      id: idFor(element),
      left: Math.max(left, 0),
      right: Math.min(right, width),
      top,
      z: Number.isNaN(z) ? 0 : z,
    });
  };

  document
    .querySelectorAll("main .react-draggable")
    .forEach((element) => addElement(element));

  const webamp = document.querySelector("#webamp");

  if (webamp instanceof HTMLElement) {
    const webampZ = Number.parseInt(window.getComputedStyle(webamp).zIndex, 10);

    webamp
      .querySelectorAll(".window")
      .forEach((element) =>
        addElement(element, Number.isNaN(webampZ) ? 0 : webampZ)
      );
  }

  return rects.sort((a, b) => b.z - a.z);
};

const subtractSpans = (
  x0: number,
  x1: number,
  occluders: TerrainRect[]
): [number, number][] => {
  let spans: [number, number][] = [[x0, x1]];

  occluders.forEach(({ left, right }) => {
    spans = spans.flatMap(([start, end]) => {
      if (right <= start || left >= end) return [[start, end]];

      const parts: [number, number][] = [];

      if (left > start) parts.push([start, left]);
      if (right < end) parts.push([right, end]);

      return parts;
    });
  });

  return spans;
};

type ScreenRect = {
  bottom: number;
  id: number;
  left: number;
  right: number;
  top: number;
};

type TerrainSense = {
  ledges: ScreenLedge[];
  rects: ScreenRect[];
};

let iconPerches: ScreenLedge[] | undefined;
let iconObserver: MutationObserver | undefined;
let observedIconList: Element | undefined;

const invalidateIconPerches = (): void => {
  iconPerches = undefined;
};

export const resetTerrainCache = (): void => {
  iconObserver?.disconnect();
  iconObserver = undefined;
  observedIconList = undefined;
  window.removeEventListener("resize", invalidateIconPerches);
  invalidateIconPerches();
};

const collectIconPerches = (height: number): ScreenLedge[] => {
  const list = document.querySelector(ICON_LIST_SELECTOR) ?? undefined;

  if (observedIconList !== list) {
    iconObserver?.disconnect();
    if (!iconObserver) {
      iconObserver = new MutationObserver(invalidateIconPerches);
      window.addEventListener("resize", invalidateIconPerches, {
        passive: true,
      });
    }
    if (list) {
      iconObserver.observe(list, {
        attributes: true,
        childList: true,
        subtree: true,
      });
    }
    observedIconList = list;
    invalidateIconPerches();
  }

  if (!iconPerches) {
    const perches: ScreenLedge[] = [];

    document.querySelectorAll(ICON_SELECTOR).forEach((element) => {
      const { left, right, top } = element.getBoundingClientRect();

      if (right - left >= MIN_LEDGE_WIDTH && top > 4 && top < height) {
        perches.push({
          id: idFor(element),
          x0: left + 4,
          x1: right - 4,
          y: top,
          z: ICON_HEIGHT,
        });
      }
    });
    iconPerches = perches;
  }

  return iconPerches;
};

const collectPerches = (height: number): ScreenLedge[] => {
  const icons = collectIconPerches(height);
  const menu = document.querySelector(MENU_SELECTOR);

  if (!(menu instanceof HTMLElement) || menu.offsetHeight === 0) return icons;

  const { left, right, top } = menu.getBoundingClientRect();

  if (right - left < MIN_LEDGE_WIDTH) return icons;

  return [
    ...icons,
    { id: idFor(menu), x0: left, x1: right, y: top, z: MENU_Z },
  ];
};

export const senseTerrain = (width: number, height: number): TerrainSense => {
  const out: ScreenLedge[] = [
    {
      id: 0,
      x0: 0,
      x1: width,
      y: height - TASKBAR_HEIGHT,
      z: TASKBAR_HEIGHT_Z,
    },
  ];
  const rects = collectRects(width, height);

  rects.forEach((rect, i) => {
    const occluders = rects
      .slice(0, i)
      .filter((other) => other.top <= rect.top && other.bottom > rect.top);
    const stacked = rects.length - 1 - i;
    const z = Math.min(
      WINDOW_BASE_Z + stacked * WINDOW_STACK_STEP,
      WINDOW_MAX_Z
    );

    subtractSpans(rect.left, rect.right, occluders).forEach(([x0, x1]) => {
      if (x1 - x0 >= MIN_LEDGE_WIDTH) {
        out.push({ id: rect.id, x0, x1, y: rect.top, z });
      }
    });
  });

  return {
    ledges: [...out, ...collectPerches(height)],
    rects,
  };
};

export const ledgesToScene = (
  ledges: ScreenLedge[],
  width: number,
  height: number
): Ledge[] =>
  ledges.map(({ id, x0, x1, y, z }) => ({
    id,
    x0: x0 - width / 2,
    x1: x1 - width / 2,
    y: height / 2 - y,
    z,
  }));
