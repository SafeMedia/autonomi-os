import { basename, dirname, join } from "path";
import {
  type Catalog,
  type CatalogKind,
  CATALOGS_FOLDER,
  type KindInfo,
  MAX_CATALOG_BYTES,
  parseCatalogText,
  PUBLIC_FOLDER,
} from "components/apps/CatalogCrafter/kinds";


export type CatalogListFileSystem = {
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Buffer>;
  stat: (path: string) => Promise<{ mtimeMs: number; size: number }>;
};

export type ListedCatalog = {
  folder: string;
  info: KindInfo;
  items: number;
  kind: CatalogKind;
  modified: number;
  name: string;
  path: string;
  size: number;
  title: string;
};

export const CATALOG_FOLDERS: readonly string[] = Object.freeze([
  CATALOGS_FOLDER,
  `${PUBLIC_FOLDER}/Videos`,
  `${PUBLIC_FOLDER}/Music`,
  `${PUBLIC_FOLDER}/Documents`,
  `${PUBLIC_FOLDER}/Desktop`,
  `${PUBLIC_FOLDER}/Downloads`,
  `${PUBLIC_FOLDER}/Pictures`,
]);

const MOST_FILES = 500;

export const readCatalogFile = async (
  fs: Pick<CatalogListFileSystem, "readFile">,
  path: string,
  kinds: readonly KindInfo[] = []
): Promise<Catalog | undefined> => {
  try {
    const parsed = parseCatalogText(
      (await fs.readFile(path)).toString("utf8"),
      kinds
    );

    return "catalog" in parsed ? parsed.catalog : undefined;
  } catch {
    return undefined;
  }
};

const listedOf = async (
  fs: CatalogListFileSystem,
  path: string,
  kinds: readonly KindInfo[]
): Promise<ListedCatalog | undefined> => {
  let stats: { mtimeMs: number; size: number };

  try {
    stats = await fs.stat(path);
  } catch {
    return undefined;
  }
  if (stats.size > MAX_CATALOG_BYTES) return undefined;

  const catalog = await readCatalogFile(fs, path, kinds);

  return (
    catalog && {
      folder: dirname(path),
      info: catalog.info,
      items: catalog.items.length,
      kind: catalog.kind,
      modified: stats.mtimeMs,
      name: basename(path),
      path,
      size: stats.size,
      title: catalog.title,
    }
  );
};

export const findCatalogs = async (
  fs: CatalogListFileSystem,
  kinds: readonly KindInfo[] = []
): Promise<ListedCatalog[]> => {
  const found: ListedCatalog[] = [];

  for (const folder of CATALOG_FOLDERS) {
    // eslint-disable-next-line no-await-in-loop
    const names = (await fs.readdir(folder).catch(() => [] as string[]))
      .filter((name) => name.toLowerCase().endsWith(".json"))
      .sort((one, other) => one.localeCompare(other))
      .slice(0, MOST_FILES);

    for (const name of names) {
      // eslint-disable-next-line no-await-in-loop
      const listed = await listedOf(fs, join(folder, name), kinds);

      if (listed) found.push(listed);
    }
  }

  return found;
};
