import {
  addTrack,
  albumKey,
  type Catalog,
  type CatalogPlaylist,
  type CatalogTrack,
  emptyCatalog,
  idFromText,
  MAX_CATALOG_BYTES,
  parseCatalog,
  sourceKey,
  TOO_LARGE_TEXT,
} from "apps/automusic/catalog";
import { applyHeld, type HeldEntry } from "apps/automusic/held";
import { inOs, os } from "apps/automusic/os";
import { sayInConsole } from "apps/automusic/sayInConsole";


export type DefaultCatalog = {
  address?: string;
  catalog: Catalog;
  from: string;
  hidden: boolean;
  id: string;
  text: string;
  title: string;
};

export type DefaultMark = { id: string; title: string };

export const MUSIC_KIND = "music";

export const leftOutText = (title: string, problem: string): string =>
  `AutoMusic left out the default catalog ${title}: ${problem}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const CATALOG_ADDRESS = /^[\da-f]{64}$/;

export const hasDefaults = (): boolean =>
  inOs() && typeof os().catalogs?.defaults === "function";

export const readDefaults = async (
  known: readonly DefaultCatalog[] = []
): Promise<DefaultCatalog[]> => {
  const given: unknown = await os().catalogs?.defaults();
  const seen = new Set<string>();

  return (Array.isArray(given) ? given : []).flatMap(
    (one: unknown): DefaultCatalog[] => {
      if (
        !isRecord(one) ||
        one.kind !== MUSIC_KIND ||
        typeof one.id !== "string" ||
        typeof one.text !== "string" ||
        seen.has(one.id)
      ) {
        return [];
      }

      const { id, text } = one;
      const title =
        typeof one.title === "string" && one.title.trim()
          ? one.title.trim()
          : id;
      const address =
        typeof one.address === "string" && CATALOG_ADDRESS.test(one.address)
          ? one.address
          : undefined;
      const shown = {
        ...(address !== undefined && { address }),
        from: one.from === "pack" ? "pack" : "os",
        hidden: one.hidden === true,
        id,
        text,
        title,
      };
      const before = known.find(
        (catalog) => catalog.id === id && catalog.text === text
      );

      seen.add(id);
      if (before) return [{ ...shown, catalog: before.catalog }];

      const parsed =
        text.length > MAX_CATALOG_BYTES
          ? { problem: TOO_LARGE_TEXT }
          : parseCatalog(text);

      if ("problem" in parsed) {
        sayInConsole(leftOutText(title, parsed.problem));

        return [];
      }

      return [{ ...shown, catalog: parsed.catalog }];
    }
  );
};

const marks = new WeakMap<CatalogPlaylist | CatalogTrack, DefaultMark>();
const givenIds = new WeakMap<CatalogTrack, string>();

export const defaultOf = (
  item: CatalogPlaylist | CatalogTrack
): DefaultMark | undefined => marks.get(item);

export const defaultAmong = (
  tracks: readonly CatalogTrack[]
): DefaultMark | undefined => {
  const found = tracks.find((track) => marks.has(track));

  return found && marks.get(found);
};

export const withDefault = (line: string, mark?: DefaultMark): string =>
  mark ? `${line} · ${mark.title}` : line;

const freeId = (
  prefix: "a" | "p" | "t",
  id: string,
  catalogId: string,
  taken: Set<string>
): string => {
  let free = id;

  for (let count = 0; taken.has(free); count += 1) {
    free = idFromText(prefix, `${catalogId}\n${id}\n${count}`);
  }

  taken.add(free);

  return free;
};

export const mergeLibrary = (
  own: Catalog | undefined,
  shown: readonly DefaultCatalog[],
  held: readonly HeldEntry[]
): Catalog | undefined => {
  if (shown.length === 0) return own;

  const base = own ?? emptyCatalog();
  const tracks = [...base.tracks];
  const playlists = [...base.playlists];
  const albums = [...base.albums];
  const trackIds = new Set(tracks.map(({ id }) => id));
  const ownPlaylists = new Set(playlists.map(({ id }) => id));
  const playlistIds = new Set(ownPlaylists);
  const albumIds = new Set(albums.map(({ id }) => id));
  const albumKeys = new Set(
    albums.map(({ artist, title }) => albumKey(artist, title))
  );
  const bySource = new Map<string, string>();

  tracks.forEach(({ id, source }) => {
    const key = sourceKey(source);

    if (!bySource.has(key)) bySource.set(key, id);
  });
  shown.forEach(({ catalog, id: catalogId, title }) => {
    const mark: DefaultMark = { id: catalogId, title };
    const listedAs = new Map<string, string>();
    const { catalog: learned } = applyHeld(catalog, held);

    learned.tracks.forEach((track) => {
      const key = sourceKey(track.source);
      const listed = bySource.get(key);

      if (listed !== undefined) {
        listedAs.set(track.id, listed);
        return;
      }

      const id = freeId("t", track.id, catalogId, trackIds);
      const entry = id === track.id ? track : { ...track, id };

      marks.set(entry, mark);
      if (entry !== track) givenIds.set(entry, track.id);
      bySource.set(key, id);
      listedAs.set(track.id, id);
      tracks.push(entry);
    });
    learned.playlists.forEach((playlist) => {
      if (ownPlaylists.has(playlist.id)) return;

      const entry: CatalogPlaylist = {
        ...playlist,
        id: freeId("p", playlist.id, catalogId, playlistIds),
        tracks: playlist.tracks.flatMap((id) => {
          const listed = listedAs.get(id);

          return listed === undefined ? [] : [listed];
        }),
      };

      marks.set(entry, mark);
      playlists.push(entry);
    });
    learned.albums.forEach((album) => {
      const key = albumKey(album.artist, album.title);

      if (albumKeys.has(key)) return;

      const id = freeId("a", album.id, catalogId, albumIds);

      albumKeys.add(key);
      albums.push(id === album.id ? album : { ...album, id });
    });
  });

  return { ...base, albums, playlists, tracks };
};

export const readOnlyLibrary = (
  catalog: Catalog,
  mark: DefaultMark,
  held: readonly HeldEntry[]
): Catalog =>
  mergeLibrary(
    undefined,
    [
      {
        catalog,
        from: "link",
        hidden: false,
        id: mark.id,
        text: "",
        title: mark.title,
      },
    ],
    held
  ) ?? catalog;

export const ownIdOf = (
  own: Catalog,
  track: CatalogTrack
): string | undefined => {
  const key = sourceKey(track.source);

  return (
    own.tracks.find(
      ({ id, source }) => id === track.id && sourceKey(source) === key
    ) ?? own.tracks.find(({ source }) => sourceKey(source) === key)
  )?.id;
};

export const adoptTrack = (
  own: Catalog,
  track: CatalogTrack
): { catalog: Catalog; id: string } => {
  const listed = ownIdOf(own, track);

  if (listed !== undefined) return { catalog: own, id: listed };

  const catalog = addTrack(own, {
    ...track,
    id: givenIds.get(track) ?? track.id,
  });

  return { catalog, id: catalog.tracks[catalog.tracks.length - 1].id };
};

export const adoptTracks = (
  own: Catalog,
  tracks: readonly CatalogTrack[]
): { catalog: Catalog; ids: string[] } =>
  tracks.reduce<{ catalog: Catalog; ids: string[] }>(
    (kept, track) => {
      const { catalog, id } = adoptTrack(kept.catalog, track);

      return { catalog, ids: [...kept.ids, id] };
    },
    { catalog: own, ids: [] }
  );
