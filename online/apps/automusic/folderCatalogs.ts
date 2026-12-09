import {
  albumsOf,
  type Catalog,
  MAX_CATALOG_BYTES,
  parseCatalog,
} from "apps/automusic/catalog";
import { type OsFolder } from "apps/automusic/os";


export type CatalogCounts = {
  albums: number;
  playlists: number;
  songs: number;
};

export type FolderCatalog = {
  counts: CatalogCounts;
  name: string;
  title?: string;
};

export const isCatalogName = (name: string): boolean => /\.json$/i.test(name);

export const countsOf = (catalog: Catalog): CatalogCounts => ({
  albums: albumsOf(catalog).length,
  playlists: catalog.playlists.length,
  songs: catalog.tracks.length,
});

const readOne = async (
  folder: OsFolder,
  name: string
): Promise<FolderCatalog | undefined> => {
  try {
    const { bytes } = await folder.read(name);
    const parsed = parseCatalog(
      new TextDecoder().decode(new Uint8Array(bytes))
    );

    if ("problem" in parsed) return undefined;

    const { title } = parsed.catalog;

    return {
      counts: countsOf(parsed.catalog),
      name,
      ...(title !== undefined && { title }),
    };
  } catch {
    return undefined;
  }
};

export const listFolderCatalogs = async (
  folder: OsFolder,
  except?: string
): Promise<FolderCatalog[]> => {
  const names = (await folder.list())
    .filter(
      ({ kind, name, size }) =>
        kind === "file" &&
        name !== except &&
        isCatalogName(name) &&
        size <= MAX_CATALOG_BYTES
    )
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b));
  const catalogs: FolderCatalog[] = [];

  for (const name of names) {
    // eslint-disable-next-line no-await-in-loop
    const read = await readOne(folder, name);

    if (read) catalogs.push(read);
  }

  return catalogs;
};
