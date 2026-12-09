import { type Position } from "react-rnd";
import {
  type Action,
  type Middleware,
  type Track,
  type URLTrack,
} from "webamp";
import { sayConnectionsOff } from "components/apps/Settings/connectionsNotice";
import {
  type ButterChurnPresets,
  type ButterChurnWebampPreset,
  type SkinData,
  type WebampCI,
  type WebampGenWindow,
} from "components/apps/Webamp/types";
import { connectionKindOf, internetAllowed } from "utils/connections";
import { MP3_MIME_TYPE, TASKBAR_HEIGHT } from "utils/constants";
import {
  bufferToBlob,
  cleanUpBufferUrl,
  loadFiles,
  viewHeight,
} from "utils/functions";
import { sayInConsole } from "utils/sayInConsole";

const BROKEN_PRESETS = new Set([
  "Flexi - alien fish pond",
  "Geiss - Spiral Artifact",
]);

const excludeTaskbarFromBounds: Middleware =
  () => (next: (action: Action) => unknown) => (action: Action) =>
    next(
      action.type === "BROWSER_WINDOW_SIZE_CHANGED"
        ? {
            ...action,
            height: Math.min(
              action.height,
              Math.floor(
                (viewHeight() - TASKBAR_HEIGHT) / (window.__webampScale || 1)
              )
            ),
          }
        : action
    );

export const BASE_WEBAMP_OPTIONS: {
  __customMiddlewares: Middleware[];
  availableSkins: { name: string; url: string }[];
} = {
  __customMiddlewares: [excludeTaskbarFromBounds],
  availableSkins: [],
};

const BASE_WINDOW_SIZE = {
  height: 116,
  width: 275,
};

const CONTAINER_WINDOW = "#webamp";

export const MAIN_WINDOW = "#main-window";

export const PLAYLIST_WINDOW = "#playlist-window";

export const cleanBufferOnSkinLoad = (
  webamp: WebampCI,
  url = ""
): Promise<void> =>
  webamp.skinIsLoaded().then(() => {
    if (url) cleanUpBufferUrl(url);
  });

export const closeEqualizer = (webamp: WebampCI): void => {
  webamp.store.dispatch({
    type: "CLOSE_WINDOW",
    windowId: "equalizer",
  });
};

export const enabledMilkdrop = (webamp: WebampCI): void => {
  webamp.store.dispatch({
    open: false,
    type: "ENABLE_MILKDROP",
  });
};

export const MAX_SKIN_DATA_LENGTH = 16 * 1024 * 1024;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const BASE64_DATA_URL =
  /^data:[\w.+-]+\/[\w.+-]+(?:;[\w.+-]+=[\w.+-]+)*;base64,[\d+/A-Za-z]*={0,2}$/;
const LEAVES_CSS_URL = /["'()<>\\\p{Cc}]/u;

const isCssUrl = (value: unknown): boolean =>
  typeof value === "string" &&
  (BASE64_DATA_URL.test(value) || !LEAVES_CSS_URL.test(value));

const isSkinCursor = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (isObject(value) &&
    ((value.type === "cur" && isCssUrl(value.url)) || value.type === "ani"));

const isText = (value: unknown): boolean => typeof value === "string";

const isLetterWidth = (value: unknown): boolean =>
  value === null || (typeof value === "number" && Number.isFinite(value));

type Check = (value: unknown) => boolean;

const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);

const objectOf =
  (check: Check): Check =>
  (value) =>
    isObject(value) && Object.values(value).every(check);

const arrayOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);

export const SKIN_DATA_SHAPE: Readonly<Record<string, Check>> = {
  skinColors: arrayOf(isText),
  skinCursors: orNull(objectOf(isSkinCursor)),
  skinGenExColors: orNull(objectOf(isText)),
  skinGenLetterWidths: orNull(objectOf(isLetterWidth)),
  skinImages: objectOf(isCssUrl),
  skinPlaylistStyle: orNull(objectOf(orNull(isText))),
  skinRegion: objectOf(orNull(arrayOf(isText))),
};

export const skinDataOf = (text: string): SkinData | undefined => {
  if (text.length > MAX_SKIN_DATA_LENGTH) return undefined;

  let data: unknown;

  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }

  if (!isObject(data)) return undefined;

  const fields = data;

  return Object.entries(SKIN_DATA_SHAPE).every(
    ([key, fits]) => Object.hasOwn(fields, key) && fits(fields[key])
  )
    ? fields
    : undefined;
};

export const setSkinData = (webamp: WebampCI, data: SkinData): void => {
  webamp.store.dispatch({
    data,
    type: "SET_SKIN_DATA",
  });
};

export const skinDataNotWebampsText = (path: string): string =>
  `[Webamp] ${path} is not skin data Webamp wrote: it is left as it is, and Webamp's own skin shown.`;

export const skinDataNotTakenText = (path: string): string =>
  `[Webamp] ${path} could not be given to Webamp: it is left as it is, and not given to it again while the OS is open (Webamp shows its own skin when it is opened again).`;

export const giveSkinDataBack = (
  webamp: WebampCI,
  text: string,
  path: string,
  refused: Set<string>
): boolean => {
  if (refused.has(text)) {
    sayInConsole(skinDataNotTakenText(path));
    return false;
  }

  const data = skinDataOf(text);

  if (!data) {
    sayInConsole(skinDataNotWebampsText(path));
    return false;
  }

  try {
    setSkinData(webamp, data);
  } catch (error) {
    refused.add(text);
    sayInConsole(skinDataNotTakenText(path), error);
    return false;
  }

  return true;
};

const loadButterchurn = (webamp: WebampCI, butterchurn: unknown): void => {
  webamp.store.dispatch({
    butterchurn,
    type: "GOT_BUTTERCHURN",
  });
};

const loadButterchurnPresets = (
  webamp: WebampCI,
  presets: ButterChurnWebampPreset[]
): void =>
  webamp.store.dispatch({
    presets,
    type: "GOT_BUTTERCHURN_PRESETS",
  });

const getButterchurnPresetIndex = (webamp: WebampCI): number => {
  const { presetHistory = [], presets = [] } =
    webamp.store.getState()?.milkdrop || {};

  if (presets.length === 0) return -1;

  const index = Math.floor(Math.random() * presets.length);
  const preset = presets[index];

  return preset.name &&
    !BROKEN_PRESETS.has(preset.name) &&
    !presetHistory.slice(-5).includes(index)
    ? index
    : getButterchurnPresetIndex(webamp);
};

export const loadButterchurnPreset = (webamp: WebampCI): void => {
  const index = getButterchurnPresetIndex(webamp);

  if (index === -1) return;

  webamp.store.dispatch({
    addToHistory: true,
    index,
    type: "PRESET_REQUESTED",
  });
  webamp.store.dispatch({
    index,
    type: "SELECT_PRESET_AT_INDEX",
  });
};

let cycleTimerId = 0;

export const stopPresetCycle = (): void => window.clearInterval(cycleTimerId);

const cycleButterchurnPresets = (webamp: WebampCI): void => {
  stopPresetCycle();
  cycleTimerId = window.setInterval(() => loadButterchurnPreset(webamp), 20000);
};

export const getWebampElement = (): HTMLDivElement | null =>
  document.querySelector<HTMLDivElement>(CONTAINER_WINDOW);

export const updateWebampPosition = (
  webamp: WebampCI,
  { x, y }: Position
): void => {
  const { height, width } = BASE_WINDOW_SIZE;

  webamp.store.dispatch({
    positions: {
      main: { x, y },
      milkdrop: { x: 0 - width, y: 0 - height },
      playlist: { x, y: height + y },
    },
    type: "UPDATE_WINDOW_POSITIONS",
  });
};

export const focusWindow = (webamp: WebampCI, window: string): void =>
  webamp.store.dispatch({
    type: "SET_FOCUSED_WINDOW",
    window,
  });

export const unFocus = (webamp: WebampCI): void =>
  webamp.store.dispatch({
    type: "SET_FOCUSED_WINDOW",
    window: "",
  });

export const parseTrack = async (
  file: Buffer,
  fileName: string
): Promise<Track> => {
  const { parseBuffer } = await import("music-metadata-browser");
  const {
    common: { album = "", artist = "", title = fileName },
    format: { duration = 0 },
  } = await parseBuffer(
    file,
    {
      mimeType: MP3_MIME_TYPE,
      size: file.length,
    },
    { duration: true, skipCovers: true, skipPostHeaders: true }
  );

  return {
    blob: bufferToBlob(file, "audio/mpeg"),
    duration: Math.floor(duration),
    metaData: { album, artist, title },
  };
};

export const createM3uPlaylist = (tracks: URLTrack[]): string => {
  const m3uPlaylist = tracks.map((track): string => {
    const trackUrl = track.url ? `\n${track.url}` : "";
    let title = track.defaultName;

    if (track.metaData?.artist) {
      if (track.metaData?.title) {
        title = `${track.metaData.artist} - ${track.metaData.title}`;
      } else if (title) {
        title = `${track.metaData.artist} - ${title}`;
      }
    } else if (track.metaData?.title) {
      title = track.metaData.title;
    }

    return trackUrl
      ? `#EXTINF:${track.duration ?? -1},${title || ""}${trackUrl}`
      : "";
  });

  return `${["#EXTM3U", ...m3uPlaylist.filter(Boolean)].join("\n")}\n`;
};

const MAX_PLAYLIST_ITEMS = 1000;

export const tracksFromPlaylist = async (
  data: string,
  extension: string,
  defaultName?: string
): Promise<Track[]> => {
  const { ASX, M3U, PLS } = await import("playlist-parser");
  // eslint-disable-next-line @typescript-eslint/no-duplicate-type-constituents
  const parser: Record<string, typeof ASX | typeof M3U | typeof PLS> = {
    ".asx": ASX,
    ".m3u": M3U,
    ".pls": PLS,
  };
  const tracks =
    parser[extension]
      ?.parse(data)
      .filter(Boolean)
      .slice(0, MAX_PLAYLIST_ITEMS) ?? [];

  const listed = tracks.map(
    ({ artist = "", file = "", length = 0, title = "" }) => {
      const [parsedArtist, parsedTitle] = [artist.trim(), title.trim()];

      return {
        duration: Math.max(length, 0),
        metaData: {
          album: parsedTitle || defaultName,
          artist: parsedArtist,
          title: parsedTitle,
        },
        url: file,
      };
    }
  );

  if (internetAllowed()) return listed;

  const local = listed.filter(({ url }) => connectionKindOf(url) !== "web");

  if (local.length < listed.length) sayConnectionsOff("Webamp");

  return local;
};

type MetadataGetter = () => Promise<Track["metaData"]>;

type MetadataProvider = (url: string) => MetadataGetter;

const removeCData = (string = ""): string =>
  string.replace(/<!\[CDATA\[|\]\]>/g, "");

const somaFmNowPlaying = async (url: string): Promise<Track["metaData"]> => {
  const { pathname } = new URL(url);
  const [channel] = pathname.replace("/", "").split("-");
  const xmlPlaylist = await (
    await fetch(`https://somafm.com/songs/${channel}.xml`, {
      cache: "no-cache",
      credentials: "omit",
      keepalive: false,
      mode: "cors",
      referrerPolicy: "no-referrer",
      // eslint-disable-next-line unicorn/no-null
      window: null,
    })
  ).text();
  const songNode = new DOMParser()
    .parseFromString(xmlPlaylist, "application/xml")
    .querySelector("song");
  const artist = songNode?.querySelector("artist")?.innerHTML;
  const title = songNode?.querySelector("title")?.innerHTML;

  return {
    artist: removeCData(artist),
    title: removeCData(title),
  };
};

const streamingMetadataProviders: Record<string, MetadataProvider> = {
  "somafm.com": (url: string) => async () =>
    internetAllowed() ? somaFmNowPlaying(url) : undefined,
};

export const getMetadataProvider = (url: string): MetadataGetter | void => {
  const { host } = new URL(url);
  const [, domain, tld] = host.split(".");

  return streamingMetadataProviders[`${domain}.${tld}`]?.(url);
};


export const DEFAULT_WEBAMP_SCALE = 2;
export const MIN_WEBAMP_SCALE = 1;
export const MAX_WEBAMP_SCALE = 8;

type Size = { height: number; width: number };

const START_SIZE: Size = {
  height: BASE_WINDOW_SIZE.height * 2,
  width: BASE_WINDOW_SIZE.width,
};

export type WebampBox = {
  bottom: number;
  left: number;
  right: number;
  top: number;
};

type WebampState = ReturnType<WebampCI["store"]["getState"]>;

export const webampScaleStep = (devicePixelRatio = 1): number =>
  1 / Math.max(1, Math.round(devicePixelRatio));

const roundToStep = (value: number, step: number): number =>
  Math.round(value / step) * step;

const floorToStep = (value: number, step: number): number =>
  Math.floor(value / step + 1e-9) * step;

export const webampViewport = (): Size => ({
  height: window.innerHeight - TASKBAR_HEIGHT,
  width: window.innerWidth,
});

const windowSize = (
  { canDouble = false, shade = false, size = [0, 0] }: WebampGenWindow,
  doubled: boolean
): Size => {
  const factor = doubled && canDouble ? 2 : 1;
  const [columns, rows] = size;

  return {
    height: (shade ? 14 : BASE_WINDOW_SIZE.height + 29 * rows) * factor,
    width: (BASE_WINDOW_SIZE.width + 25 * columns) * factor,
  };
};

export const webampBox = (state: WebampState): undefined | WebampBox => {
  const doubled = state.display?.doubled === true;
  const desktopMilkdrop = state.milkdrop?.display === "DESKTOP";

  return Object.entries(state.windows?.genWindows ?? {}).reduce<
    undefined | WebampBox
  >((box, [windowId, genWindow]) => {
    if (
      !genWindow?.open ||
      !genWindow.position ||
      (windowId === "milkdrop" && desktopMilkdrop)
    ) {
      return box;
    }

    const { height, width } = windowSize(genWindow, doubled);
    const { x, y } = genWindow.position;

    return {
      bottom: Math.max(box?.bottom ?? -Infinity, y + height),
      left: Math.min(box?.left ?? Infinity, x),
      right: Math.max(box?.right ?? -Infinity, x + width),
      top: Math.min(box?.top ?? Infinity, y),
    };
  }, undefined);
};

export const webampPositions = (state: WebampState): Record<string, Position> =>
  Object.fromEntries(
    Object.entries(state.windows?.genWindows ?? {}).flatMap(
      ([windowId, genWindow]) =>
        genWindow?.position ? [[windowId, genWindow.position]] : []
    )
  );

const onDesktop = (value: number, room: number): number =>
  Math.min(Math.max(0, value), Math.max(0, room));

export const webampStartLayout = ({
  position,
  scale,
  step,
  viewport,
}: {
  position?: Position;
  scale?: number;
  step: number;
  viewport: Size;
}): { main: Position; scale: number } => {
  const fits = floorToStep(
    Math.min(
      viewport.width / START_SIZE.width,
      viewport.height / START_SIZE.height,
      MAX_WEBAMP_SCALE
    ),
    step
  );
  const preferred =
    typeof scale === "number" && Number.isFinite(scale)
      ? floorToStep(scale, step)
      : DEFAULT_WEBAMP_SCALE;
  const startScale = Math.max(MIN_WEBAMP_SCALE, Math.min(preferred, fits));
  const width = START_SIZE.width * startScale;
  const height = START_SIZE.height * startScale;
  const { x, y } = position ?? {
    x: Math.floor(viewport.width / 2 - width / 2),
    y: Math.floor(viewport.height / 2 - height / 2),
  };

  return {
    main: {
      x: Math.round(onDesktop(x, viewport.width - width) / startScale),
      y: Math.round(onDesktop(y, viewport.height - height) / startScale),
    },
    scale: startScale,
  };
};

export type ScaleCorner = { x: -1 | 1; y: -1 | 1 };

type Point = { x: number; y: number };

export type ScaleDrag = {
  anchor: Point;
  corner: ScaleCorner;
  grab: Point;
  positions: Record<string, Position>;
  scale: number;
  size: Size;
};

export const startScaleDrag = (
  box: WebampBox,
  scale: number,
  corner: ScaleCorner,
  pointer: Point,
  positions: Record<string, Position>
): ScaleDrag => {
  const [anchorX, cornerX] =
    corner.x > 0 ? [box.left, box.right] : [box.right, box.left];
  const [anchorY, cornerY] =
    corner.y > 0 ? [box.top, box.bottom] : [box.bottom, box.top];

  return {
    anchor: { x: anchorX * scale, y: anchorY * scale },
    corner,
    grab: { x: pointer.x - cornerX * scale, y: pointer.y - cornerY * scale },
    positions,
    scale,
    size: { height: box.bottom - box.top, width: box.right - box.left },
  };
};

const anchoredPositions = (
  positions: Record<string, Position>,
  anchor: Point,
  scale: number,
  nextScale: number
): Record<string, Position> => {
  const shift = {
    x: Math.round(anchor.x / nextScale - anchor.x / scale),
    y: Math.round(anchor.y / nextScale - anchor.y / scale),
  };

  return Object.fromEntries(
    Object.entries(positions).map(([windowId, { x, y }]) => [
      windowId,
      { x: x + shift.x, y: y + shift.y },
    ])
  );
};

export const moveScaleDrag = (
  { anchor, corner, grab, positions, scale, size }: ScaleDrag,
  pointer: Point,
  step: number,
  viewport: Size
): { positions: Record<string, Position>; scale: number } => {
  const { height, width } = size;
  const wanted = {
    x: (pointer.x - grab.x - anchor.x) * corner.x,
    y: (pointer.y - grab.y - anchor.y) * corner.y,
  };
  const closest =
    (wanted.x * width + wanted.y * height) / (width ** 2 + height ** 2);
  const offDesktop = (at: number, edge: number): boolean =>
    at < -scale / 2 || at > edge + scale / 2;
  const fits =
    offDesktop(anchor.x, viewport.width) ||
    offDesktop(anchor.y, viewport.height)
      ? 0
      : Math.min(
          (corner.x > 0 ? viewport.width - anchor.x : anchor.x) / width,
          (corner.y > 0 ? viewport.height - anchor.y : anchor.y) / height,
          MAX_WEBAMP_SCALE
        );
  const largest = Math.max(
    MIN_WEBAMP_SCALE,
    floorToStep(Math.max(fits, Math.min(scale, MAX_WEBAMP_SCALE)), step)
  );
  const nextScale = Math.min(
    largest,
    Math.max(MIN_WEBAMP_SCALE, roundToStep(closest, step))
  );

  return {
    positions: anchoredPositions(positions, anchor, scale, nextScale),
    scale: nextScale,
  };
};

export const fitWebampToDesktop = (
  box: WebampBox,
  positions: Record<string, Position>,
  scale: number,
  preferred: number,
  step: number,
  viewport: Size
): { positions: Record<string, Position>; scale: number } | undefined => {
  const fits = Math.min(
    viewport.width / (box.right - box.left),
    viewport.height / (box.bottom - box.top)
  );
  const nextScale = Math.max(
    MIN_WEBAMP_SCALE,
    Math.min(floorToStep(preferred, step), floorToStep(fits, step))
  );

  if (nextScale === scale || (nextScale < scale && fits >= scale)) {
    return undefined;
  }

  return {
    positions: anchoredPositions(
      positions,
      { x: box.left * scale, y: box.top * scale },
      scale,
      nextScale
    ),
    scale: nextScale,
  };
};

const shiftOnto = (start: number, end: number, room: number): number =>
  start < 0 ? -start : Math.max(Math.min(0, room - end), -start);

export const webampOnDesktop = (
  box: WebampBox,
  positions: Record<string, Position>,
  scale: number,
  viewport: Size
): Record<string, Position> | undefined => {
  const shift = {
    x: shiftOnto(box.left, box.right, Math.floor(viewport.width / scale)),
    y: shiftOnto(box.top, box.bottom, Math.floor(viewport.height / scale)),
  };

  if (shift.x === 0 && shift.y === 0) return undefined;

  return Object.fromEntries(
    Object.entries(positions).map(([windowId, { x, y }]) => [
      windowId,
      { x: x + shift.x, y: y + shift.y },
    ])
  );
};

export const keepWebampOnDesktop = (webamp: WebampCI): void => {
  const state = webamp.store.getState();
  const box = webampBox(state);
  const positions =
    box &&
    webampOnDesktop(
      box,
      webampPositions(state),
      window.__webampScale || 1,
      webampViewport()
    );

  if (positions) {
    webamp.store.dispatch({ positions, type: "UPDATE_WINDOW_POSITIONS" });
  }
};

export const SCALE_HANDLE = { inside: 3, outside: 9, size: 12 };

export const scaleHandlePosition = (
  box: WebampBox,
  scale: number,
  corner: ScaleCorner,
  viewport: Size
): { left: number; top: number } => {
  const { inside, outside, size } = SCALE_HANDLE;
  const left =
    corner.x > 0 ? box.right * scale - inside : box.left * scale - outside;
  const top =
    corner.y > 0 ? box.bottom * scale - inside : box.top * scale - outside;

  const clamped = {
    left: Math.min(Math.max(0, left), viewport.width - size),
    top: Math.min(Math.max(0, top), viewport.height - size),
  };

  return clamped.left !== left && clamped.top !== top ? { left, top } : clamped;
};

const documentSize = (): Size => {
  const { body, documentElement } = document;

  return {
    height: Math.max(
      body.scrollHeight,
      documentElement.scrollHeight,
      body.offsetHeight,
      documentElement.offsetHeight,
      body.clientHeight,
      documentElement.clientHeight
    ),
    width: Math.max(
      body.scrollWidth,
      documentElement.scrollWidth,
      body.offsetWidth,
      documentElement.offsetWidth,
      body.clientWidth,
      documentElement.clientWidth
    ),
  };
};

export const setWebampBrowserSize = (webamp: WebampCI, scale: number): void => {
  const { height, width } = documentSize();

  webamp.store.dispatch({
    height: Math.floor(height / scale),
    type: "BROWSER_WINDOW_SIZE_CHANGED",
    width: Math.floor(width / scale),
  });
};

export const loadMilkdropWhenNeeded = (webamp: WebampCI): void => {
  const unsubscribe = webamp.store.subscribe(() => {
    const { milkdrop, windows } = webamp.store.getState();

    if (windows?.genWindows?.milkdrop?.open && !milkdrop?.butterchurn) {
      loadFiles(["/Program Files/Webamp/butterchurn.min.js"]).then(() => {
        if (!window.butterchurn?.default) return;

        loadButterchurn(webamp, window.butterchurn.default);

        const { main: mainWindow, playlist } = windows.genWindows || {};
        const { x = 0, y = 0 } =
          (playlist?.open ? playlist?.position : mainWindow?.position) || {};

        webamp.store.dispatch({
          positions: {
            milkdrop: {
              x,
              y: y + BASE_WINDOW_SIZE.height,
            },
          },
          type: "UPDATE_WINDOW_POSITIONS",
        });
        keepWebampOnDesktop(webamp);

        unsubscribe();

        webamp.store.subscribe(() => {
          const webampDesktop = document.body.querySelector(
            ":scope > .webamp-desktop"
          );
          const main = document.querySelector("main");

          if (!webampDesktop || !main) return;

          main
            .querySelectorAll(":scope > .webamp-desktop")
            .forEach((node) => node.remove());
          main.append(webampDesktop);
        });

        import("butterchurn-presets").then(({ default: presets }) => {
          const resolvedPresets: ButterChurnWebampPreset[] = Object.entries(
            presets as ButterChurnPresets
          ).map(([name, preset]) => ({
            name,
            preset,
          }));

          loadButterchurnPresets(webamp, resolvedPresets);
          loadButterchurnPreset(webamp);
          cycleButterchurnPresets(webamp);
        });
      });
    }
  });
};
