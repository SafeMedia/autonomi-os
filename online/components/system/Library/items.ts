import { basename, dirname, extname, join } from "path";
import {
  CATALOG_FOLDERS,
  findCatalogs,
  readCatalogFile,
} from "components/apps/CatalogCrafter/catalogList";
import {
  type Catalog,
  MAX_CATALOG_BYTES,
  parseCatalogText,
  TOO_LARGE_TEXT,
} from "components/apps/CatalogCrafter/kinds";
import { CATALOG_NOT_READ_TEXT } from "components/system/Library/texts";
import {
  type LibraryConfig,
  type LibraryFileSystem,
  type LibraryItem,
  type LibrarySection,
} from "components/system/Library/types";
import { type FileChange } from "contexts/fileSystem/fileChanges";
import { catalogOfKind, NOT_CATALOG_TEXT } from "utils/apps/catalogImport";
import { lastingOf } from "utils/apps/catalogLasting";
import {
  DEFAULT_CATALOGS_URL,
  defaultCatalogsFor,
} from "utils/apps/defaultCatalogs";
import { syncPath, syncRecordOf, type SyncSnapshot } from "utils/apps/fileSync";
import { type FollowedCatalog } from "utils/apps/followedCatalogs";
import { linkSystemOf } from "utils/apps/shareLinks";
import { getExtension } from "utils/functions";


export type ListedSection = LibrarySection & { lasting?: string };

const MOST_FILES = 1000;

export const extensionsOf = (config: LibraryConfig): string[] =>
  config.systems.flatMap(({ extensions }) => extensions);

export const systemOfFile = (
  config: LibraryConfig,
  name: string
): string | undefined => {
  const extension = getExtension(name);

  return config.systems.find(({ extensions }) => extensions.includes(extension))
    ?.name;
};

export const systemNamed = (
  config: LibraryConfig,
  system?: string
): string | undefined => {
  if (!system) return undefined;

  const wanted = system.toLowerCase();
  const known = config.systems.find(
    ({ core, extensions, name }) =>
      core.toLowerCase() === wanted ||
      name.toLowerCase() === wanted ||
      extensions.includes(`.${wanted}`)
  );

  return known?.name ?? system;
};

export const systemWordOf = (
  config: LibraryConfig,
  name: string
): string | undefined => {
  const extension = getExtension(name);
  const known = config.systems.find(({ extensions }) =>
    extensions.includes(extension)
  );

  if (!known) return undefined;

  return [known.core, extension.slice(1)]
    .map((word) => linkSystemOf(word))
    .find(
      (word) => word !== undefined && systemNamed(config, word) === known.name
    );
};

export const isItemName = (config: LibraryConfig, name: string): boolean =>
  systemOfFile(config, name) !== undefined;

export const isCatalogFile = (path: string): boolean =>
  getExtension(path) === ".json";

export const itemFileName = (
  config: LibraryConfig,
  item: Pick<LibraryItem, "contentType" | "source" | "system" | "title">
): string => {
  if ("path" in item.source) return basename(item.source.path);

  const system = systemNamed(config, item.system);
  const extension =
    config.systems.find(({ name }) => name === system)?.extensions[0] ??
    (item.contentType
      ? config.extensionOfType?.(item.contentType)
      : undefined) ??
    config.defaultExtension ??
    "";
  const base =
    item.title
      .replaceAll(/[\p{Cc}"*/:<>?\\|]/gu, " ")
      .replaceAll(/\s+/g, " ")
      .trim()
      .slice(0, 80) || item.source.address.slice(0, 12);

  return extension && base.toLowerCase().endsWith(extension.toLowerCase())
    ? base
    : `${base}${extension}`;
};

export const heldCopyOf = async (
  fs: Pick<LibraryFileSystem, "readdir">,
  folder: string,
  address: string
): Promise<string | undefined> => {
  if (!folder) return undefined;

  const names = await fs.readdir(folder).catch(() => [] as string[]);

  return names
    .map((name) => join(folder, name))
    .find((path) => syncRecordOf(path)?.address === address);
};

export const catalogItems = (
  config: LibraryConfig,
  catalog: Catalog,
  path: string,
  idPrefix: string
): LibraryItem[] =>
  catalog.items.map((item) => {
    const named = config.systemField
      ? item.fields[config.systemField]
      : undefined;

    return {
      catalog: { path, title: catalog.title },
      contentType: item.contentType,
      cover: item.image,
      description: item.description,
      id: `${idPrefix}:${item.id}`,
      size: item.size,
      source: item.source,
      system:
        systemNamed(config, typeof named === "string" ? named : undefined) ??
        ("path" in item.source
          ? systemOfFile(config, item.source.path)
          : undefined),
      title: item.title,
    };
  });

const defaultsRead = new Map<string, Catalog | undefined>();

export const defaultSections = async (
  config: LibraryConfig
): Promise<LibrarySection[]> => {
  const catalogs = await defaultCatalogsFor({ kind: config.catalogKind }).catch(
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

      return catalog?.kind === config.catalogKind
        ? [
            {
              defaultCatalog: {
                app,
                id,
                ...(autonomi && { address: autonomi }),
              },
              items: catalogItems(
                config,
                { ...catalog, title },
                url,
                `default:${app}:${id}`
              ),
              path: url,
              size,
              title,
            },
          ]
        : [];
    }
  );
};

export const handedSection = async (
  fs: LibraryFileSystem,
  path: string,
  config: LibraryConfig
): Promise<ListedSection> => {
  let read: { catalog: Catalog } | { problem: string };
  let size: number | undefined;

  try {
    ({ size } = await fs.stat(path));
    read =
      size > MAX_CATALOG_BYTES
        ? { problem: NOT_CATALOG_TEXT(TOO_LARGE_TEXT) }
        : catalogOfKind(
            new Uint8Array(await fs.readFile(path)),
            config.catalogKind
          );
  } catch {
    read = { problem: CATALOG_NOT_READ_TEXT };
  }

  if ("problem" in read) {
    return { items: [], path, problem: read.problem, title: basename(path) };
  }

  const lasting = lastingOf(read.catalog.rest)?.address;

  return {
    items: catalogItems(config, read.catalog, path, `catalog:${path}`),
    ...(lasting && { lasting }),
    path,
    size,
    title: read.catalog.title || basename(path, ".json"),
  };
};

export const shareAddressOf = (
  { defaultCatalog, lasting, path }: ListedSection,
  followed: readonly Pick<FollowedCatalog, "path" | "pointer">[],
  { records }: Pick<SyncSnapshot, "records">
): string | undefined => {
  if (defaultCatalog) return defaultCatalog.address;

  const key = syncPath(path);

  if (!key) return undefined;

  const following = followed.find((record) => record.path === path);

  if (following) return following.pointer;

  const address = records.get(key)?.address;

  return address && (lasting ?? address);
};

const changedPaths = (change: FileChange): string[] => {
  switch (change.type) {
    case "folder": {
      const { folder, newFile, oldFile } = change;
      const named = [newFile, oldFile].filter((name): name is string =>
        Boolean(name)
      );

      return named.length > 0
        ? named.map((name) => join(folder, name))
        : [folder];
    }
    case "moved":
      return [change.from, change.to];
    default:
      return [change.path];
  }
};

export const touchesLibrary = (
  change: FileChange,
  config: LibraryConfig,
  folder: string,
  handed?: string
): boolean => {
  const folders = folder ? [...CATALOG_FOLDERS, folder] : CATALOG_FOLDERS;

  return changedPaths(change).some(
    (path) =>
      path === handed ||
      (extname(path).toLowerCase() === ".json" &&
        CATALOG_FOLDERS.includes(dirname(path))) ||
      (Boolean(folder) &&
        dirname(path) === folder &&
        isItemName(config, path)) ||
      folders.some((listed) => listed === path || listed.startsWith(`${path}/`))
  );
};

export const folderItems = async (
  fs: LibraryFileSystem,
  folder: string,
  config: LibraryConfig
): Promise<LibraryItem[]> => {
  const names = (await fs.readdir(folder).catch(() => [] as string[]))
    .filter((name) => isItemName(config, name))
    .sort((one, other) => one.localeCompare(other))
    .slice(0, MOST_FILES);
  const items: LibraryItem[] = [];

  for (const name of names) {
    const path = `${folder}/${name}`;
    let size: number | undefined;

    try {
      // eslint-disable-next-line no-await-in-loop
      size = (await fs.stat(path)).size;
    } catch {
      // empty
    }

    items.push({
      id: `folder:${path}`,
      size,
      source: { path },
      system: systemOfFile(config, name),
      title: name.replace(/\.[^.]+$/, ""),
    });
  }

  return items;
};

export const librarySections = async (
  fs: LibraryFileSystem,
  folder: string,
  config: LibraryConfig
): Promise<ListedSection[]> => {
  const sections: ListedSection[] = [];
  const listed = (await findCatalogs(fs).catch(() => [])).filter(
    ({ kind }) => kind === config.catalogKind
  );

  for (const { path, size, title } of listed) {
    // eslint-disable-next-line no-await-in-loop
    const catalog = await readCatalogFile(fs, path);

    if (catalog) {
      const lasting = lastingOf(catalog.rest)?.address;

      sections.push({
        items: catalogItems(config, catalog, path, `catalog:${path}`),
        ...(lasting && { lasting }),
        path,
        size,
        title: catalog.title || title,
      });
    }
  }

  const own = folder ? await folderItems(fs, folder, config) : [];

  if (own.length > 0 || sections.length === 0) {
    sections.push({ items: own, title: config.texts.folderSectionTitle });
  }

  return sections;
};
