import { join } from "path";
import {
  type CopyFileSystem,
  saveCopy,
} from "components/system/Files/FileEntry/autonomiFileActions";
import { type CatalogKind } from "utils/apps/autoTubeFiles";
import { databaseFileName, type DatabaseKind } from "utils/apps/dbViewerFiles";
import { DATABASES_FOLDER, MUSIC_FOLDER, VIDEOS_FOLDER } from "utils/constants";


export const catalogFolder = (kind: CatalogKind): string =>
  kind === "automusic" ? MUSIC_FOLDER : VIDEOS_FOLDER;

export const loadedName = (
  address: string,
  kind: CatalogKind = "autotube"
): string =>
  `${kind === "automusic" ? "AutoMusic" : "AutoTube"}-${address.slice(0, 8)}.json`;

const keepCopy = async (
  fs: CopyFileSystem,
  folder: string,
  name: string,
  address: string,
  bytes: Buffer
): Promise<string> => {
  const path = join(folder, name);

  if (!(await fs.exists(folder))) await fs.mkdirRecursive?.(folder);

  const same =
    (await fs.exists(path)) &&
    Buffer.from(await fs.readFile(path)).equals(bytes);
  const kept = same
    ? name
    : await saveCopy(fs, folder, { address, name }, bytes);

  if (!kept) throw new Error(`The file could not be kept in ${folder}`);
  if (!same) await fs.updateFolder(folder, kept);

  return join(folder, kept);
};

export const keepDatabaseCopy = (
  fs: CopyFileSystem,
  address: string,
  bytes: Buffer,
  kind: DatabaseKind
): Promise<string> =>
  keepCopy(
    fs,
    DATABASES_FOLDER,
    databaseFileName(address, kind),
    address,
    bytes
  );

export const keepCatalogCopy = async (
  fs: CopyFileSystem,
  address: string,
  bytes: Buffer,
  kind: CatalogKind = "autotube"
): Promise<string> => {
  const folder = catalogFolder(kind);

  return keepCopy(fs, folder, loadedName(address, kind), address, bytes);
};
