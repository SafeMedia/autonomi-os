import {
  type Catalog,
  type CatalogAlbum,
  type CatalogPlaylist,
  type CatalogTrack,
  type CoverRef,
  MAX_CATALOG_BYTES,
  parseCatalog,
  serializeCatalog,
  TOO_LARGE_TEXT,
} from "apps/automusic/catalog";


export const SHARED_CONTENT_TYPE = "application/json";

export type SharedCatalog = {
  catalog: Catalog;
  leftOut: CatalogTrack[];
  text: string;
};

const defined = <T extends object>(item: T): T =>
  Object.fromEntries(
    Object.entries(item).filter(([, value]) => value !== undefined)
  ) as T;

export const byteLength = (text: string): number =>
  new TextEncoder().encode(text).length;

export const sharedCatalog = async (
  catalog: Catalog,
  embed: (path: string) => Promise<string | undefined>,
  only?: { playlist: CatalogPlaylist; title?: string }
): Promise<{ problem: string } | SharedCatalog> => {
  const picture = async (cover?: CoverRef): Promise<CoverRef | undefined> => {
    if (cover === undefined || typeof cover === "string") return cover;

    return "address" in cover ? { address: cover.address } : embed(cover.path);
  };
  const wanted = only ? new Set(only.playlist.tracks) : undefined;
  const chosen = catalog.tracks.filter(
    (track) => wanted === undefined || wanted.has(track.id)
  );
  const leftOut = chosen.filter(({ source }) => "path" in source);
  const kept = chosen.flatMap((track) =>
    "address" in track.source
      ? [{ address: track.source.address, track }]
      : []
  );
  const keptIds = new Set(kept.map(({ track }) => track.id));
  const tracks = await Promise.all(
    kept.map(
      async ({ address, track }): Promise<CatalogTrack> =>
        defined({
          addedAt: track.addedAt,
          album: track.album,
          albumArtist: track.albumArtist,
          artist: track.artist,
          contentType: track.contentType,
          cover: await picture(track.cover),
          discNumber: track.discNumber,
          duration: track.duration,
          genre: track.genre,
          id: track.id,
          size: track.size,
          source: { address },
          title: track.title,
          trackNumber: track.trackNumber,
          year: track.year,
        })
    )
  );
  const albumsOfKept = new Set(
    tracks.map((track) => `${(track.albumArtist ?? track.artist ?? "").toLowerCase()}\n${(track.album ?? "").toLowerCase()}`)
  );
  const albums = await Promise.all(
    catalog.albums
      .filter((album) =>
        albumsOfKept.has(`${album.artist.toLowerCase()}\n${album.title.toLowerCase()}`)
      )
      .map(
        async (album): Promise<CatalogAlbum> =>
          defined({
            artist: album.artist,
            cover: await picture(album.cover),
            id: album.id,
            title: album.title,
            year: album.year,
          })
      )
  );
  const playlists = await Promise.all(
    (only ? [only.playlist] : catalog.playlists).map(
      async (playlist): Promise<CatalogPlaylist> =>
        defined({
          addedAt: playlist.addedAt,
          cover: await picture(playlist.cover),
          description: playlist.description,
          id: playlist.id,
          title: playlist.title,
          tracks: playlist.tracks.filter((id) => keptIds.has(id)),
        })
    )
  );
  const liked = catalog.liked.filter(({ track }) => keptIds.has(track));
  const text = serializeCatalog(
    defined({
      albums,
      liked,
      playlists,
      title: only ? (only.title ?? only.playlist.title) : catalog.title,
      tracks,
      version: 1,
    })
  );

  if (byteLength(text) > MAX_CATALOG_BYTES) {
    return { problem: TOO_LARGE_TEXT };
  }

  const parsed = parseCatalog(text);

  return "problem" in parsed
    ? parsed
    : { catalog: parsed.catalog, leftOut, text };
};

export const loadedName = (address: string): string =>
  `AutoMusic-${address.slice(0, 8)}.json`;

export type Share = { address: string; at: string };

export const withShare = (catalog: Catalog, share: Share): Catalog => {
  const before = catalog.extra?.shared;

  return {
    ...catalog,
    extra: {
      ...catalog.extra,
      shared: [...(Array.isArray(before) ? (before as unknown[]) : []), share],
    },
  };
};
