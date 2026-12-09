import { useSyncExternalStore } from "react";
import {
  type Catalog,
  type CatalogTrack,
  cleanCover,
  cleanDuration,
  sourceKey,
  updateTracks,
} from "apps/automusic/catalog";
import {
  readStored,
  readStoredJson,
  writeStoredJson,
} from "apps/automusic/storage";


export type Learned = { cover?: string; duration?: number; };

export type HeldEntry = Learned & { at: number; key: string };

export const HELD_KEY = "held";
export const MAX_HELD = 200;
export const MAX_HELD_CHARACTERS = 2 * 1024 ** 2;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const cleanLearned = ({ cover, duration }: Learned): Learned => {
  const length = cleanDuration(duration);
  const picture = cleanCover(cover);

  return {
    ...(length !== undefined && { duration: length }),
    ...(picture !== undefined && { cover: picture }),
  };
};

const entriesOf = (value: unknown): HeldEntry[] =>
  Array.isArray(value)
    ? value.flatMap((entry: unknown) => {
        if (
          !isRecord(entry) ||
          typeof entry.key !== "string" ||
          typeof entry.at !== "number"
        ) {
          return [];
        }

        const learned = cleanLearned({
          cover:
            typeof entry.cover === "string" ? entry.cover : undefined,
          duration:
            typeof entry.duration === "number" ? entry.duration : undefined,
        });

        return Object.keys(learned).length > 0
          ? [{ at: entry.at, key: entry.key, ...learned }]
          : [];
      })
    : [];

export const heldEntries = (): HeldEntry[] =>
  readStoredJson(HELD_KEY, entriesOf) ?? [];

const listeners = new Set<() => void>();
let snapshot: { entries: readonly HeldEntry[]; text?: string } = {
  entries: [],
};

export const heldSnapshot = (): readonly HeldEntry[] => {
  const text = readStored(HELD_KEY);

  if (text !== snapshot.text) snapshot = { entries: heldEntries(), text };

  return snapshot.entries;
};

export const subscribeHeld = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const useHeld = (): readonly HeldEntry[] =>
  useSyncExternalStore(subscribeHeld, heldSnapshot, heldSnapshot);

const charactersOf = (entry: HeldEntry): number =>
  entry.key.length + (entry.cover?.length ?? 0) + 64;

const keep = (entries: HeldEntry[]): void => {
  const kept = [...entries];
  let characters = kept.reduce((sum, entry) => sum + charactersOf(entry), 0);

  while (
    kept.length > 0 &&
    (kept.length > MAX_HELD || characters > MAX_HELD_CHARACTERS)
  ) {
    characters -= charactersOf(kept.shift() as HeldEntry);
  }

  writeStoredJson(HELD_KEY, kept);
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // empty
    }
  });
};

export const withLearned = (
  listed: CatalogTrack,
  { cover, duration }: Learned
): CatalogTrack => {
  const newDuration =
    duration !== undefined &&
    (listed.duration === undefined ||
      Math.abs(listed.duration - duration) >= 0.5);
  const newCover =
    cover !== undefined && listed.cover === undefined;

  if (!newDuration && !newCover) return listed;

  return {
    ...listed,
    ...(newDuration && { duration }),
    ...(newCover && { cover }),
  };
};

export const hold = (key: string, learned: Learned, now = Date.now()): void => {
  const clean = cleanLearned(learned);

  if (Object.keys(clean).length === 0) return;

  const entries = heldEntries();
  const before = entries.find((entry) => entry.key === key);
  const others = entries.filter((entry) => entry.key !== key);

  keep([
    ...others,
    {
      ...before,
      ...(clean.duration !== undefined && { duration: clean.duration }),
      ...(before?.cover === undefined &&
        clean.cover !== undefined && { cover: clean.cover }),
      at: now,
      key,
    },
  ]);
};

export const applyHeld = (
  catalog: Catalog,
  held: readonly HeldEntry[] = heldEntries()
): { catalog: Catalog; keys: string[] } => {
  const listed = new Set(
    catalog.tracks.map((track) => sourceKey(track.source))
  );
  const entries = held.filter(({ key }) => listed.has(key));

  return {
    catalog: entries.reduce(
      (current, { cover, duration, key }) =>
        updateTracks(current, key, (track) =>
          withLearned(track, { cover, duration })
        ),
      catalog
    ),
    keys: entries.map(({ key }) => key),
  };
};

export const dropHeld = (keys: readonly string[]): void => {
  if (keys.length === 0) return;

  const entries = heldEntries();
  const left = entries.filter(({ key }) => !keys.includes(key));

  if (left.length !== entries.length) keep(left);
};
