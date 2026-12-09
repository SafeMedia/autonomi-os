import { exeIcon } from "components/apps/BoxedWine/exeIcon";
import { libraryTexts } from "components/system/Library/texts";
import { type LibraryConfig } from "components/system/Library/types";


export const DEFAULT_FOLDER = "/Users/Public/Documents/Programs";
export const MAX_PROGRAM_BYTES = 512 * 1024 ** 2;
const MAX_ICON_READ_BYTES = 32 * 1024 ** 2;

const ZIP_TYPES = new Set(["application/zip", "application/x-zip-compressed"]);

export const BOXEDWINE_LIBRARY: LibraryConfig = {
  catalogKind: "programs",
  coverMaxBytes: MAX_ICON_READ_BYTES,
  coverOf: (_name, bytes) => exeIcon(bytes),
  coversFrom: (name) => name.toLowerCase().endsWith(".exe"),
  defaultExtension: ".zip",
  defaultFolder: DEFAULT_FOLDER,
  extensionOfType: (contentType) =>
    ZIP_TYPES.has(contentType) ? ".zip" : undefined,
  folderName: "Programs",
  folderSetting: "boxedWineFolder",
  maxBytes: MAX_PROGRAM_BYTES,
  recentKey: "boxedwine-recent",
  sourceName: "BoxedWine",
  systemField: "platform",
  systems: [
    { core: "wine", extensions: [".exe"], name: "Windows program" },
    {
      core: "wine, the largest .exe inside",
      extensions: [".zip"],
      name: "Zipped program",
    },
  ],
  systemsHeadings: ["Kind", "Files", "Runs with"],
  texts: libraryTexts({
    app: "BoxedWine",
    defaultFolderLabel: "Use Documents/Programs",
    extensionNote: ".exe for one program, .zip for a program's folder",
    item: "program",
    items: "programs",
    noItemsHint: "make a programs catalog in the Catalog Crafter",
    recentTitle: "Recently used",
    systemsLabel: "What runs",
    verb: "Run",
    verbs: "runs",
  }),
  title: "BoxedWine",
};
