import {
  addVideo,
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  emptyCatalog,
  madeId,
  sourceKey,
} from "apps/autotube/catalog";
import { type DefaultCatalog } from "apps/autotube/defaults";


export type Library = {
  catalog?: Catalog;
  playlistDefaults: ReadonlyMap<string, DefaultCatalog>;
  videoDefaults: ReadonlyMap<string, DefaultCatalog>;
};

const NONE: ReadonlyMap<string, DefaultCatalog> = new Map();

const asItIs = (catalog: Catalog): Catalog => catalog;

export const mergeLibrary = (
  own: Catalog | undefined,
  defaults: readonly DefaultCatalog[],
  learned: (catalog: Catalog) => Catalog = asItIs
): Library => {
  const videoIds = new Set(own?.videos.map(({ id }) => id));
  const ownPlaylistIds = new Set(own?.playlists.map(({ id }) => id));
  const playlistIds = new Set(ownPlaylistIds);
  const bySource = new Map<string, string>();
  const videos: CatalogVideo[] = [];
  const playlists: CatalogPlaylist[] = [];
  const videoDefaults = new Map<string, DefaultCatalog>();
  const playlistDefaults = new Map<string, DefaultCatalog>();
  const seenVideos = new Map<string, number>();
  const seenPlaylists = new Map<string, number>();

  own?.videos.forEach(({ id, source }) => {
    const key = sourceKey(source);

    if (!bySource.has(key)) bySource.set(key, id);
  });

  defaults.forEach((shown) => {
    const catalog = learned(shown.catalog);
    const ids = new Map<string, string>();

    catalog.videos.forEach((video) => {
      const key = sourceKey(video.source);
      const known = bySource.get(key);

      if (known !== undefined) {
        ids.set(video.id, known);
        return;
      }

      const id = videoIds.has(video.id)
        ? madeId("v", `${shown.id}\n${video.id}`, seenVideos, videoIds)
        : video.id;

      videoIds.add(id);
      bySource.set(key, id);
      ids.set(video.id, id);
      videos.push(id === video.id ? video : { ...video, id });
      videoDefaults.set(id, shown);
    });
    catalog.playlists.forEach((playlist) => {
      if (ownPlaylistIds.has(playlist.id)) return;

      const id = playlistIds.has(playlist.id)
        ? madeId("p", `${shown.id}\n${playlist.id}`, seenPlaylists, playlistIds)
        : playlist.id;

      playlistIds.add(id);
      playlists.push({
        ...playlist,
        id,
        videos: playlist.videos.flatMap((listed) => {
          const inLibrary = ids.get(listed);

          return inLibrary === undefined ? [] : [inLibrary];
        }),
      });
      playlistDefaults.set(id, shown);
    });
  });

  if (videos.length === 0 && playlists.length === 0) {
    return { catalog: own, playlistDefaults: NONE, videoDefaults: NONE };
  }

  const base = own ?? emptyCatalog();

  return {
    catalog: {
      ...base,
      playlists: [...base.playlists, ...playlists],
      videos: [...base.videos, ...videos],
    },
    playlistDefaults,
    videoDefaults,
  };
};

export const withOwnEntry = (
  current: Catalog,
  video: CatalogVideo
): { catalog: Catalog; id: string } => {
  const key = sourceKey(video.source);
  const listed = current.videos.find(({ source }) => sourceKey(source) === key);

  if (listed) return { catalog: current, id: listed.id };

  const catalog = addVideo(current, {
    ...video,
    addedAt: video.addedAt ?? new Date().toISOString(),
  });

  return { catalog, id: catalog.videos.at(-1)?.id ?? video.id };
};
