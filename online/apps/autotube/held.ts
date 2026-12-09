import {
  type Catalog,
  type CatalogVideo,
  cleanDuration,
  cleanThumbnail,
  sourceKey,
  updateVideos,
} from "apps/autotube/catalog";
import { readStoredJson, writeStoredJson } from "apps/autotube/storage";


export type Learned = { duration?: number; thumbnail?: string };

export type HeldEntry = Learned & { at: number; key: string };

export const HELD_KEY = "held";
export const DEFAULTS_LEARNED_KEY = "defaultsLearned";
export const MAX_HELD = 200;
export const MAX_HELD_CHARACTERS = 2 * 1024 ** 2;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const cleanLearned = ({ duration, thumbnail }: Learned): Learned => {
  const length = cleanDuration(duration);
  const picture = cleanThumbnail(thumbnail);

  return {
    ...(length !== undefined && { duration: length }),
    ...(picture !== undefined && { thumbnail: picture }),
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
          duration:
            typeof entry.duration === "number" ? entry.duration : undefined,
          thumbnail:
            typeof entry.thumbnail === "string" ? entry.thumbnail : undefined,
        });

        return Object.keys(learned).length > 0
          ? [{ at: entry.at, key: entry.key, ...learned }]
          : [];
      })
    : [];

const charactersOf = (entry: HeldEntry): number =>
  entry.key.length + (entry.thumbnail?.length ?? 0) + 64;

export const withLearned = (
  listed: CatalogVideo,
  { duration, thumbnail }: Learned
): CatalogVideo => {
  const newDuration =
    duration !== undefined &&
    (listed.duration === undefined ||
      Math.abs(listed.duration - duration) >= 0.5);
  const newThumbnail =
    thumbnail !== undefined && listed.thumbnail === undefined;

  if (!newDuration && !newThumbnail) return listed;

  return {
    ...listed,
    ...(newDuration && { duration }),
    ...(newThumbnail && { thumbnail }),
  };
};

export const applyLearned = (
  catalog: Catalog,
  learned: readonly HeldEntry[]
): { catalog: Catalog; keys: string[] } => {
  const listed = new Set(
    catalog.videos.map((video) => sourceKey(video.source))
  );
  const entries = learned.filter(({ key }) => listed.has(key));

  return {
    catalog: entries.reduce(
      (current, { duration, key, thumbnail }) =>
        updateVideos(current, key, (video) =>
          withLearned(video, { duration, thumbnail })
        ),
      catalog
    ),
    keys: entries.map(({ key }) => key),
  };
};

export class LearnedStore {
  private readonly storageKey: string;

  public constructor(storageKey: string) {
    this.storageKey = storageKey;
  }

  public apply(catalog: Catalog): { catalog: Catalog; keys: string[] } {
    return applyLearned(catalog, this.entries());
  }

  public drop(keys: readonly string[]): void {
    if (keys.length === 0) return;

    const entries = this.entries();
    const left = entries.filter(({ key }) => !keys.includes(key));

    if (left.length !== entries.length) this.keep(left);
  }

  public entries(): HeldEntry[] {
    return readStoredJson(this.storageKey, entriesOf) ?? [];
  }

  public hold(key: string, learned: Learned, now = Date.now()): void {
    const clean = cleanLearned(learned);

    if (Object.keys(clean).length === 0) return;

    const entries = this.entries();
    const before = entries.find((entry) => entry.key === key);
    const others = entries.filter((entry) => entry.key !== key);

    this.keep([
      ...others,
      {
        ...before,
        ...(clean.duration !== undefined && { duration: clean.duration }),
        ...(before?.thumbnail === undefined &&
          clean.thumbnail !== undefined && { thumbnail: clean.thumbnail }),
        at: now,
        key,
      },
    ]);
  }

  private keep(entries: HeldEntry[]): void {
    const kept = [...entries];
    let characters = kept.reduce((sum, entry) => sum + charactersOf(entry), 0);

    while (
      kept.length > 0 &&
      (kept.length > MAX_HELD || characters > MAX_HELD_CHARACTERS)
    ) {
      characters -= charactersOf(kept.shift() as HeldEntry);
    }

    writeStoredJson(this.storageKey, kept);
  }
}

const held = new LearnedStore(HELD_KEY);

export const defaultsLearned = new LearnedStore(DEFAULTS_LEARNED_KEY);

export const heldEntries = (): HeldEntry[] => held.entries();

export const hold = (key: string, learned: Learned, now = Date.now()): void =>
  held.hold(key, learned, now);

export const applyHeld = (
  catalog: Catalog
): { catalog: Catalog; keys: string[] } => held.apply(catalog);

export const dropHeld = (keys: readonly string[]): void => held.drop(keys);
