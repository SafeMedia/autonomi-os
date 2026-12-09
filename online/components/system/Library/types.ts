import {
  type ImageRef,
  type ItemSource,
} from "components/apps/CatalogCrafter/kinds";


export type LibraryItem = {
  catalog?: { path: string; title: string };
  contentType?: string;
  cover?: ImageRef;
  description?: string;
  id: string;
  size?: number;
  source: ItemSource;
  system?: string;
  title: string;
};

export type LibrarySection = {
  defaultCatalog?: { address?: string; app: string; id: string };
  items: LibraryItem[];
  path?: string;
  problem?: string;
  size?: number;
  title: string;
};

export type RecentItem = {
  at: number;
  contentType?: string;
  cover?: string;
  source: ItemSource;
  system?: string;
  title: string;
};

export type LibraryRequest = {
  address: string;
  system?: string;
  title: string;
};

export type LibraryCatalogRequest = {
  address: string;
  title?: string;
};

export type SupportedSystem = {
  core: string;
  extensions: string[];
  name: string;
};

export type LibraryFileSystem = {
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Buffer>;
  stat: (path: string) => Promise<{ mtimeMs: number; size: number }>;
};

export type LibraryStateFileSystem = {
  deletePath: (path: string) => Promise<boolean>;
  exists: (path: string) => Promise<boolean>;
  updateFolder: (
    folder: string,
    newFile?: string,
    oldFile?: string
  ) => Promise<void>;
};

export type LibraryKeptState = {
  discard: (fs: LibraryStateFileSystem, path: string) => Promise<void>;
  discarded: (title: string) => string;
  discardLabel: string;
  has: (fs: LibraryStateFileSystem, path: string) => Promise<boolean>;
  mark: string;
  question: (title: string) => string;
};

export type FolderSetting =
  "boxedWineFolder" | "emulatorFolder" | "pdfFolder" | "v86Folder";

export type LibraryTexts = {
  alreadyOnAutonomi: (address: string) => string;
  catalogsTitle: string;
  checking: string;
  chooseFolder: string;
  chooseFolderFirst: string;
  defaultFolderLabel: string;
  downloading: string;
  downloadLabel: string;
  folderReason: string;
  folderSectionTitle: string;
  folderTitle: string;
  importLabel: string;
  importTitle: string;
  linkedItem: string;
  linkedItemFirst: string;
  noCatalogs: string;
  noItems: string;
  noShareLink: string;
  notDownloaded: string;
  notFound: (path: string) => string;
  notItem: (name: string) => string;
  notSaved: string;
  recentTitle: string;
  saveAsTitle: string;
  setupHeading: string;
  systemsLabel: string;
  uploadLabel: string;
  uploadTitle: string;
  verb: string;
};

export type LibraryConfig = {
  catalogKind: string;
  coverMaxBytes?: number;
  coverOf?: (
    name: string,
    bytes: Uint8Array
  ) => Promise<string | undefined> | string | undefined;
  coversFrom?: (name: string) => boolean;
  defaultExtension?: string;
  defaultFolder: string;
  downloadsCatalog?: { fileName: string; title: string };
  extensionOfType?: (contentType: string) => string | undefined;
  folderName: string;
  folderSetting: FolderSetting;
  hideSystems?: boolean;
  kept?: LibraryKeptState;
  maxBytes: number;
  recentKey: string;
  sourceName: string;
  systemField?: string;
  systems: SupportedSystem[];
  systemsHeadings: [string, string, string];
  texts: LibraryTexts;
  title: string;
  titleOf?: (bytes: Uint8Array) => Promise<string | undefined>;
};
