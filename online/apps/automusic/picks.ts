import {
  type Album,
  type Artist,
  type Catalog,
  type CatalogPlaylist,
  type CatalogTrack,
  type CoverRef,
  likedTracks,
  playlistTracks,
} from "apps/automusic/catalog";
import {
  defaultAmong,
  type DefaultMark,
  defaultOf,
  withDefault,
} from "apps/automusic/defaults";
import { songCount } from "apps/automusic/format";
import { type PlayContext, type RecentItem } from "apps/automusic/playState";
import { type View } from "apps/automusic/useViewHistory";


export type Pick =
  | { album: Album; kind: "album" }
  | { artist: Artist; kind: "artist" }
  | { kind: "liked" }
  | { kind: "playlist"; playlist: CatalogPlaylist };

export const LIKED_SONGS = "Liked Songs";

export const nameOf = (pick: Pick): string => {
  switch (pick.kind) {
    case "album":
      return pick.album.title;
    case "artist":
      return pick.artist.name;
    case "playlist":
      return pick.playlist.title;
    default:
      return LIKED_SONGS;
  }
};

export const idOf = (pick: Pick): string => {
  switch (pick.kind) {
    case "album":
      return pick.album.id;
    case "artist":
      return pick.artist.id;
    case "playlist":
      return pick.playlist.id;
    default:
      return "liked";
  }
};

export const keyOf = (pick: Pick): string => `${pick.kind}:${idOf(pick)}`;

export const viewOf = (pick: Pick): View => {
  switch (pick.kind) {
    case "album":
      return { id: pick.album.id, kind: "album" };
    case "artist":
      return { id: pick.artist.id, kind: "artist" };
    case "playlist":
      return { id: pick.playlist.id, kind: "playlist" };
    default:
      return { kind: "liked" };
  }
};

export const contextOf = (pick: Pick): PlayContext =>
  pick.kind === "liked"
    ? { kind: "liked" }
    : { id: idOf(pick), kind: pick.kind };

export const tracksOf = (pick: Pick, catalog: Catalog): CatalogTrack[] => {
  switch (pick.kind) {
    case "album":
      return pick.album.tracks;
    case "artist":
      return pick.artist.tracks;
    case "playlist":
      return playlistTracks(catalog, pick.playlist);
    default:
      return likedTracks(catalog);
  }
};

export const coverOf = (pick: Pick): CoverRef | undefined => {
  switch (pick.kind) {
    case "album":
      return pick.album.cover;
    case "artist":
      return pick.artist.cover;
    case "playlist":
      return pick.playlist.cover;
    default:
      return undefined;
  }
};

export const coversOf = (
  pick: Pick,
  catalog: Catalog
): (CoverRef | undefined)[] | undefined =>
  pick.kind === "playlist"
    ? playlistTracks(catalog, pick.playlist).map(({ cover }) => cover)
    : undefined;

export const defaultOfPick = (pick: Pick): DefaultMark | undefined => {
  switch (pick.kind) {
    case "album":
      return defaultAmong(pick.album.tracks);
    case "artist":
      return defaultAmong(pick.artist.tracks);
    case "playlist":
      return defaultOf(pick.playlist);
    default:
      return undefined;
  }
};

export const subOf = (pick: Pick, catalog: Catalog): string => {
  const mark = defaultOfPick(pick);

  switch (pick.kind) {
    case "album":
      return withDefault(
        pick.album.year
          ? `${pick.album.year} · ${pick.album.artist}`
          : pick.album.artist,
        mark
      );
    case "artist":
      return withDefault("Artist", mark);
    case "playlist":
      return withDefault(
        `Playlist · ${songCount(pick.playlist.tracks.length)}`,
        mark
      );
    default:
      return `Playlist · ${songCount(catalog.liked.length)}`;
  }
};

export const isPickPlaying = (pick: Pick, nowPlaying?: View): boolean => {
  if (!nowPlaying) return false;

  const view = viewOf(pick);

  if (view.kind !== nowPlaying.kind) return false;

  return "id" in view ? "id" in nowPlaying && view.id === nowPlaying.id : true;
};

export const resolvePick = (
  item: RecentItem,
  albums: readonly Album[],
  artists: readonly Artist[],
  catalog: Catalog
): Pick | undefined => {
  switch (item.kind) {
    case "album": {
      const album = albums.find(({ id }) => id === item.id);

      return album ? { album, kind: "album" } : undefined;
    }
    case "artist": {
      const artist = artists.find(({ id }) => id === item.id);

      return artist ? { artist, kind: "artist" } : undefined;
    }
    case "playlist": {
      const playlist = catalog.playlists.find(({ id }) => id === item.id);

      return playlist ? { kind: "playlist", playlist } : undefined;
    }
    case "liked":
      return catalog.liked.length > 0 ? { kind: "liked" } : undefined;
    default:
      return undefined;
  }
};

export const pickOfView = (
  view: View,
  albums: readonly Album[],
  artists: readonly Artist[],
  catalog: Catalog
): Pick | undefined => {
  switch (view.kind) {
    case "album": {
      const album = albums.find(({ id }) => id === view.id);

      return album ? { album, kind: "album" } : undefined;
    }
    case "artist": {
      const artist = artists.find(({ id }) => id === view.id);

      return artist ? { artist, kind: "artist" } : undefined;
    }
    case "playlist": {
      const playlist = catalog.playlists.find(({ id }) => id === view.id);

      return playlist ? { kind: "playlist", playlist } : undefined;
    }
    case "liked":
      return { kind: "liked" };
    default:
      return undefined;
  }
};

export const tracksOfContext = (
  context: PlayContext | undefined,
  catalog: Catalog,
  albums: readonly Album[],
  artists: readonly Artist[]
): CatalogTrack[] | undefined => {
  if (!context) return undefined;

  switch (context.kind) {
    case "album":
      return albums.find(({ id }) => id === context.id)?.tracks;
    case "artist":
      return artists.find(({ id }) => id === context.id)?.tracks;
    case "playlist": {
      const playlist = catalog.playlists.find(({ id }) => id === context.id);

      return playlist ? playlistTracks(catalog, playlist) : undefined;
    }
    case "liked":
      return likedTracks(catalog);
    case "all":
      return catalog.tracks;
    default:
      return undefined;
  }
};

export const contextName = (
  context: PlayContext | undefined,
  catalog: Catalog,
  albums: readonly Album[],
  artists: readonly Artist[]
): string | undefined => {
  if (!context) return undefined;

  switch (context.kind) {
    case "album":
      return albums.find(({ id }) => id === context.id)?.title;
    case "artist":
      return artists.find(({ id }) => id === context.id)?.name;
    case "playlist":
      return catalog.playlists.find(({ id }) => id === context.id)?.title;
    case "liked":
      return LIKED_SONGS;
    case "all":
      return "your library";
    default:
      return "the search";
  }
};

export const viewOfContext = (context?: PlayContext): undefined | View => {
  if (!context) return undefined;

  switch (context.kind) {
    case "album":
      return { id: context.id, kind: "album" };
    case "artist":
      return { id: context.id, kind: "artist" };
    case "playlist":
      return { id: context.id, kind: "playlist" };
    case "liked":
      return { kind: "liked" };
    default:
      return undefined;
  }
};

export const sameContext = (a?: PlayContext, b?: PlayContext): boolean =>
  a !== undefined &&
  b !== undefined &&
  a.kind === b.kind &&
  ("id" in a ? "id" in b && a.id === b.id : true);
