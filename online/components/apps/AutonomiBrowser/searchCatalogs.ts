import { basename, dirname, extname } from "path";
import {
  CATALOG_FOLDERS,
  type CatalogListFileSystem,
  findCatalogs,
  readCatalogFile,
} from "components/apps/CatalogCrafter/catalogList";
import {
  type Catalog,
  type CatalogItem,
  KINDS,
  parseCatalogText,
} from "components/apps/CatalogCrafter/kinds";
import { type FileChange } from "contexts/fileSystem/fileChanges";
import {
  DEFAULT_CATALOGS_URL,
  defaultCatalogsFor,
} from "utils/apps/defaultCatalogs";


export const SEARCH_KIND = KINDS.addresses.kind;

export const STARTER_CATALOG = {
  app: "AutonomiBrowser",
  id: "known-addresses",
} as const;

export const CHANGES_SETTLE_MS = 250;

export type SearchCatalog = {
  defaultCatalog?: { address?: string; app: string; id: string };
  folder?: string;
  items: CatalogItem[];
  key: string;
  name: string;
  path: string;
  size: number;
  title: string;
};

const defaultsRead = new Map<string, Catalog | undefined>();

export const defaultSearchCatalogs = async (): Promise<SearchCatalog[]> => {
  const catalogs = await defaultCatalogsFor({ kind: SEARCH_KIND }).catch(
    () => []
  );

  return catalogs.flatMap(
    ({ app, autonomi, id, path, sha256, size, text, title }) => {
      if (!defaultsRead.has(sha256)) {
        const parsed = parseCatalogText(text);

        defaultsRead.set(
          sha256,
          "catalog" in parsed ? parsed.catalog : undefined
        );
      }

      const catalog = defaultsRead.get(sha256);
      const url = `${DEFAULT_CATALOGS_URL}/${path}`;

      return catalog?.kind === SEARCH_KIND
        ? [
            {
              defaultCatalog: {
                app,
                id,
                ...(autonomi && { address: autonomi }),
              },
              items: catalog.items,
              key: url,
              name: basename(path),
              path: url,
              size,
              title,
            },
          ]
        : [];
    }
  );
};

export const ownSearchCatalogs = async (
  fs: CatalogListFileSystem
): Promise<SearchCatalog[]> => {
  const listed = (await findCatalogs(fs).catch(() => [])).filter(
    ({ kind }) => kind === SEARCH_KIND
  );
  const catalogs: SearchCatalog[] = [];

  for (const { folder, name, path, size, title } of listed) {
    // eslint-disable-next-line no-await-in-loop
    const catalog = await readCatalogFile(fs, path);

    if (catalog) {
      catalogs.push({
        folder,
        items: catalog.items,
        key: path,
        name,
        path,
        size,
        title: catalog.title || title || basename(name, ".json"),
      });
    }
  }

  return catalogs;
};

const changedPaths = (change: FileChange): string[] => {
  switch (change.type) {
    case "folder": {
      const { folder, newFile, oldFile } = change;
      const named = [newFile, oldFile].filter((name): name is string =>
        Boolean(name)
      );

      return named.length > 0
        ? named.map((name) => `${folder}/${name}`)
        : [folder];
    }
    case "moved":
      return [change.from, change.to];
    default:
      return [change.path];
  }
};

export const touchesSearchCatalogs = (change: FileChange): boolean =>
  changedPaths(change).some(
    (path) =>
      (extname(path).toLowerCase() === ".json" &&
        CATALOG_FOLDERS.includes(dirname(path))) ||
      CATALOG_FOLDERS.some(
        (folder) => folder === path || folder.startsWith(`${path}/`)
      )
  );

export const countText = (addresses: number, catalogs: number): string =>
  `${addresses} ${addresses === 1 ? "address" : "addresses"} in ${catalogs} ${catalogs === 1 ? "catalog" : "catalogs"}`;
