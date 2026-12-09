import { type LibraryTexts } from "components/system/Library/types";
import { shortAddress } from "utils/apps/autonomiLinks";


export type LibraryWords = {
  app: string;
  catalog?: string;
  defaultFolderLabel: string;
  extensionNote?: string;
  item: string;
  items: string;
  noItemsHint: string;
  recentTitle: string;
  systemsLabel: string;
  verb: string;
  verbs: string;
};

const capital = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

export const libraryTexts = (words: LibraryWords): LibraryTexts => {
  const catalog = words.catalog ?? `${words.item} catalog`;
  const verb = words.verb.toLowerCase();

  return {
    alreadyOnAutonomi: (address) =>
      `This ${words.item} is on Autonomi already, at ${shortAddress(address)}: nothing to upload or pay. The OS now knows the file is there.`,
    catalogsTitle: capital(`${catalog}s`),
    checking: `Checking whether the ${words.item} is on Autonomi already…`,
    chooseFolder: `Choose a folder for your ${words.items}. ${capital(words.items)} downloaded from Autonomi are saved there, and the ${words.item} files in it are listed here.`,
    chooseFolderFirst: `Choose your ${words.item} folder first: a ${words.item} from Autonomi is saved there before it ${words.verbs}.`,
    defaultFolderLabel: words.defaultFolderLabel,
    downloading: `Downloading the ${words.item} from the Autonomi network…`,
    downloadLabel: `Download ${words.item}`,
    folderReason: `Keeps the ${words.items} you download from Autonomi, and lists the ones in it.`,
    folderSectionTitle: `Your ${words.items}`,
    folderTitle: `Choose ${words.app}'s folder`,
    importLabel: `Import ${catalog}`,
    importTitle: `Choose the ${catalog} to import`,
    linkedItem: `Opened from a link: press it to ${verb}.`,
    linkedItemFirst: `The ${words.item} the link names comes first: press it to ${verb}.`,
    noCatalogs: `No ${catalog}s yet. Import one, or make one in the Catalog Crafter.`,
    noItems: `No ${words.items} here yet. Put ${words.item} files in your folder, download one from Autonomi, import a ${catalog}, or ${words.noItemsHint}.`,
    noShareLink: `No share link: the OS knows of no public copy of this ${words.item} on the Autonomi network. ${words.verb} it from its catalog, or upload it.`,
    notDownloaded: `The ${words.item} could not be downloaded.`,
    notFound: (path) =>
      `${path} is not in the OS. Put the ${words.item} there, or change the catalog's source.`,
    notItem: (name) =>
      `${name} is not a ${words.item} ${words.app} ${words.verbs}: see ${words.systemsLabel}.`,
    notSaved: `The ${words.item} could not be saved.`,
    recentTitle: words.recentTitle,
    saveAsTitle: `Save the ${words.item} as${words.extensionNote ? ` (${words.extensionNote})` : ""}`,
    setupHeading: `Your ${words.item} folder`,
    systemsLabel: words.systemsLabel,
    uploadLabel: `Upload ${words.item} to Autonomi`,
    uploadTitle: `Choose the ${words.item} to upload`,
    verb: words.verb,
  };
};

export const NOT_ADDRESS_TEXT =
  "That is not an Autonomi address: 64 hex digits, or an autonomi:// link.";
export const CATALOG_NOT_READ_TEXT = "The catalog's file could not be read.";
export const PUBLIC_NOTE =
  "An upload is public and permanent: anyone with its address can read it.";
export const WITH_THE_OS_TEXT = "Comes with the OS";
export const removeQuestion = (
  title: string,
  name: string,
  folder: string
): string => `Remove ${title}? Its file, ${name}, is deleted from ${folder}.`;
export const removedText = (title: string): string => `Removed ${title}.`;
export const NOT_REMOVED_TEXT = "The catalog's file could not be deleted.";
export const LINK_COPIED_TEXT = "Link copied.";
export const LOOKING_FOR_COPY_TEXT =
  "Looking for this file on the Autonomi network…";
export const LINK_NOT_COPIED_TEXT = "The link could not be copied.";
export const LINKED_TEXT = "Opened from a link: not in your catalogs.";
export const FROM_LINK_TEXT = "From a link";
