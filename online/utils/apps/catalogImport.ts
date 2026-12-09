import { basename, dirname, join } from "path";
import {
  CATALOG_FOLDERS,
  type CatalogListFileSystem,
} from "components/apps/CatalogCrafter/catalogList";
import {
  type Catalog,
  catalogFileName,
  type CatalogKind,
  CATALOGS_FOLDER,
  isBuiltInKind,
  KINDS,
  MAX_CATALOG_BYTES,
  parseCatalogText,
  problemClause,
  TOO_LARGE_TEXT,
} from "components/apps/CatalogCrafter/kinds";
import {
  type CopyFileSystem,
  saveCopy,
} from "components/system/Files/FileEntry/autonomiFileActions";
import { iterateFileName } from "components/system/Files/FileManager/functions";
import { downloadFromAutonomi } from "utils/apps/autonomiSource";
import { syncRecordOf } from "utils/apps/fileSync";
import { followCatalog, followedCatalogs } from "utils/apps/followedCatalogs";
import { type PointerState, readPointerState } from "utils/apps/listPointer";


export type CatalogImportFileSystem = CopyFileSystem &
  Pick<CatalogListFileSystem, "readdir"> & {
    mkdirRecursive: (path: string) => Promise<void>;
  };

export type CatalogImport =
  | {
      catalog: Catalog;
      followed: boolean;
      note?: string;
      path: string;
      state: "imported";
    }
  | { catalog?: Catalog; path: string; state: "listed" }
  | { problem: string; state: "refused" };

export const NOT_CATALOG_TEXT = (problem: string): string =>
  `That file is not a catalog: ${problemClause(problem)}`;
export const CATALOG_NOT_SAVED_TEXT = "The catalog could not be saved.";
export const CATALOG_NOT_DOWNLOADED_TEXT =
  "The catalog could not be downloaded.";
export const CATALOG_IMPORTING_TEXT =
  "Downloading the catalog from the Autonomi network…";

const kindName = (kind: CatalogKind): string =>
  isBuiltInKind(kind) ? KINDS[kind].name.toLowerCase() : kind;

const withArticle = (name: string): string =>
  `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;

export const otherKindText = (
  kind: CatalogKind,
  wanted: CatalogKind
): string => {
  const app = isBuiltInKind(kind) ? KINDS[kind].app?.name : undefined;

  return `That is ${withArticle(kindName(kind))} catalog, not ${withArticle(kindName(wanted))} catalog${app ? `: ${app} shows those` : ""}.`;
};

export const importedText = ({
  catalog,
  followed,
  note,
}: Extract<CatalogImport, { state: "imported" }>): string => {
  const count = catalog.items.length;
  const items =
    count === 1 ? catalog.info.itemName : catalog.info.itemNamePlural;
  const title = catalog.title || basename(catalogFileName(catalog), ".json");
  const tail = followed
    ? " Its lasting address is followed: newer versions come by themselves."
    : note
      ? ` ${note}`
      : "";

  return `Imported ${title} (${count} ${items}) into Documents/Catalogs.${tail}`;
};

export const listedText = (path: string): string =>
  `${basename(path)} is in the OS already, in ${dirname(path)}: the library lists it.`;

export const catalogOfKind = (
  bytes: Uint8Array,
  kind: CatalogKind
): { catalog: Catalog } | { problem: string } => {
  const parsed = parseCatalogText(Buffer.from(bytes).toString("utf8"));

  if ("problem" in parsed) return { problem: NOT_CATALOG_TEXT(parsed.problem) };
  if (parsed.catalog.kind !== kind) {
    return { problem: otherKindText(parsed.catalog.kind, kind) };
  }

  return { catalog: parsed.catalog };
};

const fileHolding = async (
  fs: Pick<CatalogImportFileSystem, "readdir">,
  address: string
): Promise<string | undefined> => {
  for (const folder of CATALOG_FOLDERS) {
    // eslint-disable-next-line no-await-in-loop
    const names = await fs.readdir(folder).catch(() => [] as string[]);
    const held = names
      .map((name) => join(folder, name))
      .find((path) => syncRecordOf(path)?.address === address);

    if (held) return held;
  }

  return undefined;
};

const freeName = async (
  exists: CatalogImportFileSystem["exists"],
  name: string
): Promise<string> => {
  for (let copy = 0; copy < 1000; copy += 1) {
    const candidate = copy === 0 ? name : iterateFileName(name, copy);

    // eslint-disable-next-line no-await-in-loop
    if (!(await exists(join(CATALOGS_FOLDER, candidate)))) return candidate;
  }

  throw new Error(CATALOG_NOT_SAVED_TEXT);
};

export const importCatalogFromAddress = async (
  fs: CatalogImportFileSystem,
  address: string,
  kind: CatalogKind
): Promise<CatalogImport> => {
  const following = followedCatalogs().find(
    (record) => record.pointer === address
  );

  if (following) return { path: following.path, state: "listed" };

  let served: PointerState | undefined;

  try {
    served = await readPointerState(address);
  } catch {
    // empty
  }

  const fileAddress = served?.target ?? address;
  const held = await fileHolding(fs, fileAddress);

  if (held) return { path: held, state: "listed" };

  const bytes = await downloadFromAutonomi(fileAddress, {
    maxBytes: MAX_CATALOG_BYTES,
  });
  const read = catalogOfKind(bytes, kind);

  if ("problem" in read) return { problem: read.problem, state: "refused" };

  const { catalog } = read;

  await fs.mkdirRecursive(CATALOGS_FOLDER).catch(() => {
    // empty
  });

  const name = await saveCopy(
    fs,
    CATALOGS_FOLDER,
    { address: fileAddress, name: catalogFileName(catalog) },
    bytes
  );

  if (!name) return { problem: CATALOG_NOT_SAVED_TEXT, state: "refused" };

  const path = join(CATALOGS_FOLDER, name);

  if (!served) return { catalog, followed: false, path, state: "imported" };

  try {
    await followCatalog({
      bytes,
      catalog,
      path,
      pointer: address,
      state: served,
    });

    return { catalog, followed: true, path, state: "imported" };
  } catch (error) {
    return {
      catalog,
      followed: false,
      note: error instanceof Error ? error.message : undefined,
      path,
      state: "imported",
    };
  }
};

export const importCatalogFromFile = async (
  fs: CatalogImportFileSystem,
  path: string,
  kind: CatalogKind
): Promise<CatalogImport> => {
  if ((await fs.stat(path)).size > MAX_CATALOG_BYTES) {
    return { problem: NOT_CATALOG_TEXT(TOO_LARGE_TEXT), state: "refused" };
  }

  const bytes = new Uint8Array(await fs.readFile(path));
  const read = catalogOfKind(bytes, kind);

  if ("problem" in read) return { problem: read.problem, state: "refused" };
  if (CATALOG_FOLDERS.includes(dirname(path))) {
    return { catalog: read.catalog, path, state: "listed" };
  }

  await fs.mkdirRecursive(CATALOGS_FOLDER).catch(() => {
    // empty
  });

  const name = await freeName(fs.exists, basename(path));
  const target = join(CATALOGS_FOLDER, name);

  if (!(await fs.writeFile(target, Buffer.from(bytes), false))) {
    return { problem: CATALOG_NOT_SAVED_TEXT, state: "refused" };
  }

  await fs.updateFolder(CATALOGS_FOLDER, name);

  return {
    catalog: read.catalog,
    followed: false,
    path: target,
    state: "imported",
  };
};
