import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  type ImageRef,
  MAX_CATALOG_BYTES,
  parseCatalog,
  serializeCatalog,
  TOO_LARGE_TEXT,
} from "apps/autotube/catalog";


export const SHARED_CONTENT_TYPE = "application/json";

export type SharedCatalog = {
  catalog: Catalog;
  leftOut: CatalogVideo[];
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
  embed: (path: string) => Promise<string | undefined>
): Promise<{ problem: string } | SharedCatalog> => {
  const picture = async (image?: ImageRef): Promise<ImageRef | undefined> => {
    if (image === undefined || typeof image === "string") return image;

    return "address" in image ? { address: image.address } : embed(image.path);
  };
  const leftOut = catalog.videos.filter(({ source }) => "path" in source);
  const kept = catalog.videos.flatMap((video) =>
    "address" in video.source ? [{ address: video.source.address, video }] : []
  );
  const keptIds = new Set(kept.map(({ video }) => video.id));
  const videos = await Promise.all(
    kept.map(async ({ address, video }): Promise<CatalogVideo> =>
      defined({
        addedAt: video.addedAt,
        author: video.author,
        contentType: video.contentType,
        description: video.description,
        duration: video.duration,
        id: video.id,
        publishedAt: video.publishedAt,
        size: video.size,
        source: { address },
        tags: video.tags,
        thumbnail: await picture(video.thumbnail),
        title: video.title,
      })
    )
  );
  const playlists = await Promise.all(
    catalog.playlists.map(async (playlist): Promise<CatalogPlaylist> =>
      defined({
        addedAt: playlist.addedAt,
        cover: await picture(playlist.cover),
        description: playlist.description,
        id: playlist.id,
        tags: playlist.tags,
        title: playlist.title,
        videos: playlist.videos.filter((id) => keptIds.has(id)),
      })
    )
  );
  const text = serializeCatalog(
    defined({ playlists, title: catalog.title, version: 1, videos })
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
  `AutoTube-${address.slice(0, 8)}.json`;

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
