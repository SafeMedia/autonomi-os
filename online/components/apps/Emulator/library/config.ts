import { type Core, emulatorCores } from "components/apps/Emulator/config";
import { ndsIcon } from "components/apps/Emulator/library/ndsIcon";
import { libraryTexts } from "components/system/Library/texts";
import {
  type LibraryConfig,
  type SupportedSystem,
} from "components/system/Library/types";


export const DEFAULT_FOLDER = "/Users/Public/Documents/Games";
export const MAX_ROM_BYTES = 256 * 1024 ** 2;

export const supportedSystems = (): SupportedSystem[] =>
  Object.entries(emulatorCores).map(
    ([name, { core, ext }]: [string, Core]) => ({
      core,
      extensions: ext,
      name,
    })
  );

export const EMULATOR_LIBRARY: LibraryConfig = {
  catalogKind: "games",
  coverMaxBytes: MAX_ROM_BYTES,
  coverOf: (_name, bytes) => ndsIcon(bytes),
  coversFrom: (name) => name.toLowerCase().endsWith(".nds"),
  defaultFolder: DEFAULT_FOLDER,
  folderName: "Games",
  folderSetting: "emulatorFolder",
  maxBytes: MAX_ROM_BYTES,
  recentKey: "emulator-recent",
  sourceName: "Emulator",
  systemField: "system",
  systems: supportedSystems(),
  systemsHeadings: ["System", "ROM files", "Core"],
  texts: libraryTexts({
    app: "the emulator",
    defaultFolderLabel: "Use Documents/Games",
    extensionNote: "its extension says the system",
    item: "ROM",
    items: "ROMs",
    noItemsHint: "make a games catalog in the Catalog Crafter",
    recentTitle: "Recently played",
    systemsLabel: "Supported systems",
    verb: "Play",
    verbs: "plays",
  }),
  title: "Emulator",
};
