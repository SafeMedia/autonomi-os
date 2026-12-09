import { type CatalogVideo, sourceKey } from "apps/autotube/catalog";
import { readStored, writeStored } from "apps/autotube/storage";


export const WATCH_STATE_KEY = "watchState";
export const MAX_WATCHED = 50;
export const MAX_POSITIONS = 500;
export const MIN_RESUME_SECONDS = 5;
export const DONE_SHARE = 0.95;
export const MAX_CONTINUE = 12;
const MAX_STATE_CHARACTERS = 2 * 1024 ** 2;

export type WatchPosition = { at: number; duration?: number; position: number };

export type WatchState = {
  positions: Readonly<Record<string, WatchPosition>>;
  watched: readonly { at: number; key: string }[];
};

export const EMPTY_WATCH_STATE: WatchState = Object.freeze({
  positions: Object.freeze({}),
  watched: Object.freeze([]),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export const parseWatchState = (text: string): WatchState => {
  let read: unknown;

  try {
    read = JSON.parse(text);
  } catch {
    return EMPTY_WATCH_STATE;
  }

  if (!isRecord(read)) return EMPTY_WATCH_STATE;

  const positions = isRecord(read.positions)
    ? Object.fromEntries(
        Object.entries(read.positions).flatMap(([key, value]) =>
          isRecord(value) &&
          isTime(value.position) &&
          isTime(value.at) &&
          (value.duration === undefined || isTime(value.duration))
            ? [
                [
                  key,
                  {
                    at: value.at,
                    ...(value.duration !== undefined && {
                      duration: value.duration,
                    }),
                    position: value.position,
                  },
                ],
              ]
            : []
        )
      )
    : {};
  const watched = Array.isArray(read.watched)
    ? read.watched
        .filter(
          (entry: unknown): entry is { at: number; key: string } =>
            isRecord(entry) && typeof entry.key === "string" && isTime(entry.at)
        )
        .map(({ at, key }) => ({ at, key }))
        .slice(0, MAX_WATCHED)
    : [];

  return { positions, watched };
};

export const serializeWatchState = (state: WatchState): string =>
  `${JSON.stringify(
    Object.fromEntries([
      ["version", 1],
      ["positions", state.positions],
      ["watched", state.watched],
    ]),
    undefined,
    2
  )}\n`;

export const withPosition = (
  state: WatchState,
  key: string,
  position: number,
  duration: number | undefined,
  now = Date.now()
): WatchState => {
  const known = duration !== undefined && Number.isFinite(duration);
  const done = known && position >= duration * DONE_SHARE;
  const { [key]: _left, ...others } = state.positions;

  if (position < MIN_RESUME_SECONDS || done) {
    return key in state.positions ? { ...state, positions: others } : state;
  }

  const kept = Object.entries(others)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, MAX_POSITIONS - 1);

  return {
    ...state,
    positions: Object.fromEntries([
      [
        key,
        {
          at: now,
          ...(known && { duration }),
          position: Math.round(position * 10) / 10,
        },
      ],
      ...kept,
    ]),
  };
};

export const withWatched = (
  state: WatchState,
  key: string,
  now = Date.now()
): WatchState => ({
  ...state,
  watched: [
    { at: now, key },
    ...state.watched.filter((entry) => entry.key !== key),
  ].slice(0, MAX_WATCHED),
});

export const resumePoint = (
  state: WatchState,
  key: string
): number | undefined => state.positions[key]?.position;

export const continueWatching = (
  state: WatchState,
  videos: readonly CatalogVideo[]
): { progress: number; video: CatalogVideo }[] => {
  const byKey = new Map(
    videos.map((video) => [sourceKey(video.source), video])
  );

  return Object.entries(state.positions)
    .sort(([, a], [, b]) => b.at - a.at)
    .flatMap(([key, { duration, position }]) => {
      const video = byKey.get(key);
      const length = duration ?? video?.duration;

      return video
        ? [
            {
              progress: length ? Math.min(1, position / length) : 0,
              video,
            },
          ]
        : [];
    })
    .slice(0, MAX_CONTINUE);
};

export const loadWatchState = (): WatchState => {
  const text = readStored(WATCH_STATE_KEY);

  return text === undefined || text.length > MAX_STATE_CHARACTERS
    ? EMPTY_WATCH_STATE
    : parseWatchState(text);
};

export const saveWatchState = (
  change: (current: WatchState) => WatchState
): undefined | WatchState => {
  const updated = change(loadWatchState());

  return writeStored(WATCH_STATE_KEY, serializeWatchState(updated))
    ? updated
    : undefined;
};
