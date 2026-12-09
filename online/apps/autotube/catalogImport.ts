import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  madeId,
  sourceKey,
} from "apps/autotube/catalog";


export type ImportPlan = {
  playlists: CatalogPlaylist[];
  skipped: number;
  videos: CatalogVideo[];
};

export type ImportTold = { playlists: number; videos: number };

const sameVideos = (a: readonly string[], b: readonly string[]): boolean => {
  const first = new Set(a);
  const second = new Set(b);

  return first.size === second.size && [...first].every((id) => second.has(id));
};

export const planImport = (
  current: Catalog,
  imported: Catalog,
  now = new Date().toISOString()
): ImportPlan => {
  const videoIds = new Set(current.videos.map(({ id }) => id));
  const bySource = new Map<string, string>();
  const ids = new Map<string, string>();
  const seenVideos = new Map<string, number>();
  const videos: CatalogVideo[] = [];
  let skipped = 0;

  current.videos.forEach(({ id, source }) => {
    const key = sourceKey(source);

    if (!bySource.has(key)) bySource.set(key, id);
  });

  imported.videos.forEach((video) => {
    const key = sourceKey(video.source);
    const known = bySource.get(key);

    if (known !== undefined) {
      ids.set(video.id, known);
      skipped += 1;
      return;
    }

    const id = videoIds.has(video.id)
      ? madeId("v", key, seenVideos, videoIds)
      : video.id;

    videoIds.add(id);
    bySource.set(key, id);
    ids.set(video.id, id);
    videos.push({ ...video, addedAt: video.addedAt ?? now, id });
  });

  const playlistIds = new Set(current.playlists.map(({ id }) => id));
  const seenPlaylists = new Map<string, number>();
  const playlists: CatalogPlaylist[] = [];

  imported.playlists.forEach((playlist) => {
    const listed = playlist.videos.flatMap((inImport) => {
      const inCatalog = ids.get(inImport);

      return inCatalog === undefined ? [] : [inCatalog];
    });
    const own = current.playlists.find(({ id }) => id === playlist.id);

    if (own && sameVideos(own.videos, listed)) return;

    const id = playlistIds.has(playlist.id)
      ? madeId(
          "p",
          `${playlist.id}\n${playlist.title}`,
          seenPlaylists,
          playlistIds
        )
      : playlist.id;

    playlistIds.add(id);
    playlists.push({ ...playlist, id, videos: listed });
  });

  return { playlists, skipped, videos };
};

export const importingCatalog =
  (imported: Catalog, told?: ImportTold) =>
  (current: Catalog): Catalog => {
    const { playlists, videos } = planImport(current, imported);

    if (told) {
      Object.assign(told, {
        playlists: playlists.length,
        videos: videos.length,
      });
    }
    if (videos.length === 0 && playlists.length === 0) return current;

    return {
      ...current,
      playlists: [...current.playlists, ...playlists],
      videos: [...current.videos, ...videos],
    };
  };
