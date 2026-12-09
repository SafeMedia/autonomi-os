import { EMULATOR_LIBRARY } from "components/apps/Emulator/library/config";
import {
  extensionsOf,
  folderItems,
  isItemName,
  itemFileName,
  librarySections as sectionsOf,
  systemNamed as systemNamedIn,
  systemOfFile as systemOfFileIn,
} from "components/system/Library/items";
import {
  type LibraryFileSystem,
  type LibraryItem,
  type LibrarySection,
} from "components/system/Library/types";

export {
  DEFAULT_FOLDER,
  supportedSystems,
} from "components/apps/Emulator/library/config";
export type {
  LibraryFileSystem,
  LibrarySection,
} from "components/system/Library/types";


export type LibraryGame = LibraryItem;

export const FOLDER_SECTION_TITLE = EMULATOR_LIBRARY.texts.folderSectionTitle;

export const romExtensions = (): string[] => extensionsOf(EMULATOR_LIBRARY);

export const systemOfFile = (name: string): string | undefined =>
  systemOfFileIn(EMULATOR_LIBRARY, name);

export const systemNamed = (system?: string): string | undefined =>
  systemNamedIn(EMULATOR_LIBRARY, system);

export const isRomName = (name: string): boolean =>
  isItemName(EMULATOR_LIBRARY, name);

export const romFileName = (
  game: Partial<LibraryGame> & Pick<LibraryGame, "source" | "title">
): string => itemFileName(EMULATOR_LIBRARY, game);

export const folderGames = (
  fs: LibraryFileSystem,
  folder: string
): Promise<LibraryGame[]> => folderItems(fs, folder, EMULATOR_LIBRARY);

export const librarySections = (
  fs: LibraryFileSystem,
  folder: string
): Promise<LibrarySection[]> => sectionsOf(fs, folder, EMULATOR_LIBRARY);
