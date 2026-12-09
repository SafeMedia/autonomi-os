import { useSyncExternalStore } from "react";
import { readStoredJson, removeStored, writeStoredJson } from "apps/automusic/storage";


export const PLAY_STATE_KEY = "playState";
export const MAX_RECENT = 50;
export const MAX_COUNTS = 5000;
export const COUNTED_AT_SECONDS = 30;

export type RecentKind = "album" | "artist" | "liked" | "playlist" | "track";

export type RecentItem = { at: number; id: string; kind: RecentKind };

export type PlayContext =
  | { id: string; kind: "album" | "artist" | "playlist" }
  | { kind: "all" | "liked" | "search" };

export type LastPlayed = {
  at: number;
  context?: PlayContext;
  position: number;
  trackId: string;
};

export type PlayState = {
  counts: Readonly<Record<string, number>>;
  last?: LastPlayed;
  recent: readonly RecentItem[];
};

const EMPTY: PlayState = Object.freeze({ counts: {}, recent: [] });
const KINDS: ReadonlySet<RecentKind> = new Set(["album", "artist", "liked", "playlist", "track"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const contextOf = (value: unknown): PlayContext | undefined => {
  if (!isRecord(value) || typeof value.kind !== "string") return undefined;
  if (["all", "liked", "search"].includes(value.kind)) {
    return { kind: value.kind as "all" | "liked" | "search" };
  }
  if (
    ["album", "artist", "playlist"].includes(value.kind) &&
    typeof value.id === "string"
  ) {
    return { id: value.id, kind: value.kind as "album" | "artist" | "playlist" };
  }

  return undefined;
};

export const parsePlayState = (value: unknown): PlayState => {
  if (!isRecord(value)) return EMPTY;

  const recent = Array.isArray(value.recent)
    ? value.recent
        .filter(
          (item: unknown): item is RecentItem =>
            isRecord(item) &&
            typeof item.id === "string" &&
            KINDS.has(item.kind as RecentKind) &&
            isTime(item.at)
        )
        .map(({ at, id, kind }) => ({ at, id, kind }))
        .slice(0, MAX_RECENT)
    : [];
  const counts = isRecord(value.counts)
    ? Object.fromEntries(
        Object.entries(value.counts)
          .filter(
            ([, count]) => Number.isSafeInteger(count) && (count as number) > 0
          )
          .slice(0, MAX_COUNTS)
      )
    : {};
  const last =
    isRecord(value.last) &&
    typeof value.last.trackId === "string" &&
    isTime(value.last.position) &&
    isTime(value.last.at)
      ? {
          at: value.last.at,
          ...(contextOf(value.last.context) && {
            context: contextOf(value.last.context),
          }),
          position: value.last.position,
          trackId: value.last.trackId,
        }
      : undefined;

  return { counts: counts as Record<string, number>, ...(last && { last }), recent };
};

let state: PlayState = readStoredJson(PLAY_STATE_KEY, parsePlayState) ?? EMPTY;
const listeners = new Set<() => void>();

const publish = (next: PlayState): void => {
  state = next;
  writeStoredJson(PLAY_STATE_KEY, next);
  listeners.forEach((listener) => listener());
};

export const getPlayState = (): PlayState => state;

export const loadPlayState = (): void => {
  state = readStoredJson(PLAY_STATE_KEY, parsePlayState) ?? EMPTY;
  listeners.forEach((listener) => listener());
};

export const noteRecent = (
  kind: RecentKind,
  id: string,
  at = Date.now()
): void => {
  publish({
    ...state,
    recent: [
      { at, id, kind },
      ...state.recent.filter(
        (item) => !(item.kind === kind && item.id === id)
      ),
    ].slice(0, MAX_RECENT),
  });
};

export const notePlayed = (trackId: string): void => {
  const counts: Record<string, number> = {
    ...state.counts,
    [trackId]: (state.counts[trackId] ?? 0) + 1,
  };
  const keys = Object.keys(counts);

  if (keys.length > MAX_COUNTS) {
    keys
      .sort((a, b) => counts[a] - counts[b])
      .slice(0, keys.length - MAX_COUNTS)
      .forEach((key) => {
        delete counts[key];
      });
  }

  publish({ ...state, counts });
};

export const noteLast = (
  trackId: string,
  position: number,
  context?: PlayContext,
  at = Date.now()
): void => {
  publish({
    ...state,
    last: { at, ...(context && { context }), position, trackId },
  });
};

export const forgetLast = (): void => {
  if (!state.last) return;

  const { last: _last, ...rest } = state;

  publish(rest);
};

export const clearPlayState = (): void => {
  state = EMPTY;
  removeStored(PLAY_STATE_KEY);
  listeners.forEach((listener) => listener());
};

export const prunePlayState = (keep: (item: RecentItem) => boolean, trackIds: ReadonlySet<string>): void => {
  const recent = state.recent.filter(keep);
  const counts = Object.fromEntries(
    Object.entries(state.counts).filter(([id]) => trackIds.has(id))
  );
  const last = state.last && trackIds.has(state.last.trackId) ? state.last : undefined;

  if (
    recent.length === state.recent.length &&
    Object.keys(counts).length === Object.keys(state.counts).length &&
    last === state.last
  ) {
    return;
  }

  publish({ counts, ...(last && { last }), recent });
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const usePlayState = (): PlayState =>
  useSyncExternalStore(subscribe, getPlayState, getPlayState);

export const mostPlayed = (
  counts: Readonly<Record<string, number>>,
  limit: number
): string[] =>
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
