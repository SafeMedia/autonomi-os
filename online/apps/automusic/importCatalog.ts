import {
  albumKey,
  type Catalog,
  type CatalogPlaylist,
  type CatalogTrack,
  idFromText,
  sourceKey,
} from "apps/automusic/catalog";


export type ImportPlan = {
  addedPlaylists: CatalogPlaylist[];
  addedTracks: CatalogTrack[];
  catalog: Catalog;
  skippedPlaylists: number;
  skippedTracks: number;
};

const freeId = (
  prefix: "a" | "p" | "t",
  id: string,
  taken: Set<string>
): string => {
  let free = id;

  for (let count = 0; taken.has(free); count += 1) {
    free = idFromText(prefix, `import\n${id}\n${count}`);
  }

  taken.add(free);

  return free;
};

const sameTracks = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

export const importCatalog = (target: Catalog, source: Catalog): ImportPlan => {
  const now = new Date().toISOString();
  const tracks = [...target.tracks];
  const trackIds = new Set(tracks.map(({ id }) => id));
  const bySource = new Map<string, string>();
  const listedAs = new Map<string, string>();
  const addedTracks: CatalogTrack[] = [];
  let skippedTracks = 0;

  tracks.forEach(({ id, source: where }) => {
    const key = sourceKey(where);

    if (!bySource.has(key)) bySource.set(key, id);
  });
  source.tracks.forEach((track) => {
    const key = sourceKey(track.source);
    const listed = bySource.get(key);

    if (listed !== undefined) {
      listedAs.set(track.id, listed);
      skippedTracks += 1;
      return;
    }

    const entry: CatalogTrack = {
      ...track,
      addedAt: track.addedAt ?? now,
      id: freeId("t", track.id, trackIds),
    };

    bySource.set(key, entry.id);
    listedAs.set(track.id, entry.id);
    tracks.push(entry);
    addedTracks.push(entry);
  });

  const albums = [...target.albums];
  const albumIds = new Set(albums.map(({ id }) => id));
  const albumKeys = new Set(
    albums.map(({ artist, title }) => albumKey(artist, title))
  );

  source.albums.forEach((album) => {
    const key = albumKey(album.artist, album.title);

    if (albumKeys.has(key)) return;

    albumKeys.add(key);
    albums.push({ ...album, id: freeId("a", album.id, albumIds) });
  });

  const playlists = [...target.playlists];
  const playlistIds = new Set(playlists.map(({ id }) => id));
  const addedPlaylists: CatalogPlaylist[] = [];
  let skippedPlaylists = 0;

  source.playlists.forEach((playlist) => {
    const ids = playlist.tracks.flatMap((id) => {
      const listed = listedAs.get(id);

      return listed === undefined ? [] : [listed];
    });
    const title = playlist.title.trim().toLowerCase();
    const there = playlists.some(
      (other) =>
        sameTracks(other.tracks, ids) &&
        (other.id === playlist.id ||
          other.title.trim().toLowerCase() === title)
    );

    if (there) {
      skippedPlaylists += 1;
      return;
    }

    const entry: CatalogPlaylist = {
      ...playlist,
      addedAt: playlist.addedAt ?? now,
      id: freeId("p", playlist.id, playlistIds),
      tracks: ids,
    };

    playlists.push(entry);
    addedPlaylists.push(entry);
  });

  return {
    addedPlaylists,
    addedTracks,
    catalog:
      addedTracks.length > 0 || addedPlaylists.length > 0
        ? { ...target, albums, playlists, tracks }
        : target,
    skippedPlaylists,
    skippedTracks,
  };
};
