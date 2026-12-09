import { discardState, hasState } from "components/apps/V86/saveState";
import { libraryTexts } from "components/system/Library/texts";
import { type LibraryConfig } from "components/system/Library/types";


export const FRESH_LABEL = "Start fresh";

export const freshQuestion = (name: string): string =>
  `Start ${name} fresh? The machine's state now and its saved state are lost: it boots again from scratch.`;

export const DEFAULT_FOLDER = "/Users/Public/Documents/Disk images";
export const MAX_IMAGE_BYTES = 512 * 1024 ** 2;

const CD_TYPES = new Set([
  "application/x-cd-image",
  "application/x-iso9660-image",
]);

export const V86_LIBRARY: LibraryConfig = {
  catalogKind: "systems",
  defaultExtension: ".img",
  defaultFolder: DEFAULT_FOLDER,
  extensionOfType: (contentType) =>
    CD_TYPES.has(contentType) ? ".iso" : undefined,
  folderName: "Disk images",
  folderSetting: "v86Folder",
  kept: {
    discard: discardState,
    discarded: (title) =>
      `${title} boots from scratch next time: its saved state is gone.`,
    discardLabel: FRESH_LABEL,
    has: hasState,
    mark: "Resumes",
    question: (title) =>
      `Start ${title} fresh? Its saved state is lost: it boots from scratch next time.`,
  },
  maxBytes: MAX_IMAGE_BYTES,
  recentKey: "v86-recent",
  sourceName: "Virtual x86",
  systemField: "format",
  systems: [
    { core: "cdrom", extensions: [".iso"], name: "CD image" },
    {
      core: "fda or hda, by its size",
      extensions: [".img", ".dsk"],
      name: "Disk image",
    },
    { core: "bzimage", extensions: [".bin"], name: "Linux kernel" },
  ],
  systemsHeadings: ["Kind", "Files", "Boots as"],
  texts: libraryTexts({
    app: "Virtual x86",
    catalog: "systems catalog",
    defaultFolderLabel: "Use Documents/Disk images",
    extensionNote:
      ".iso for a CD, .img for a floppy or a hard disk, .bin for a Linux kernel",
    item: "disk image",
    items: "disk images",
    noItemsHint: "make an operating systems catalog in the Catalog Crafter",
    recentTitle: "Recently used",
    systemsLabel: "What runs",
    verb: "Boot",
    verbs: "boots",
  }),
  title: "Virtual x86",
};
