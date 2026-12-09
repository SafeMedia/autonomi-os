import {
  type BuiltInKind,
  isBuiltInKind,
  KINDS,
  parseCatalogText,
} from "components/apps/CatalogCrafter/kinds";
import { linkTitleOf } from "utils/apps/shareLinks";


export type OfferedKind = Extract<
  BuiltInKind,
  | "addresses"
  | "apps"
  | "documents"
  | "flash"
  | "games"
  | "programs"
  | "systems"
>;

const OFFERED_KINDS: ReadonlySet<string> = new Set<OfferedKind>([
  "addresses",
  "apps",
  "documents",
  "flash",
  "games",
  "programs",
  "systems",
]);

export type CraftedCatalog = {
  count: number;
  kind: OfferedKind;
  title: string;
};

export const CATALOG_OFFERS: Readonly<
  Record<OfferedKind, { heading: string; text: string }>
> = {
  addresses: {
    heading: "An address catalog",
    text: "A list of files on the Autonomi network, each with the words that describe it, for AutoSearch to search. Importing it keeps a copy in Documents/Catalogs; at a lasting address, it is followed, so its newer versions come by themselves.",
  },
  apps: {
    heading: "An app catalog",
    text: "A list of apps on the Autonomi network, to install from the App Store. The App Store shows it first: nothing is added until you add it there.",
  },
  documents: {
    heading: "A documents catalog",
    text: "A list of documents on the Autonomi network, to read in the PDF viewer. The PDF viewer shows it first: nothing is kept until you import it there.",
  },
  flash: {
    heading: "A Flash catalog",
    text: "A list of Flash movies and games on the Autonomi network, to play in the Flash Player. The Flash Player shows it first: nothing is kept until you import it there.",
  },
  games: {
    heading: "A games catalog",
    text: "A list of games on the Autonomi network, to play in the emulator. The emulator shows it first: nothing is kept until you import it there.",
  },
  programs: {
    heading: "A programs catalog",
    text: "A list of programs on the Autonomi network, to run in BoxedWine. BoxedWine shows it first: nothing is kept until you import it there.",
  },
  systems: {
    heading: "An operating systems catalog",
    text: "A list of operating systems on the Autonomi network, to run in Virtual x86. Virtual x86 shows it first: nothing is kept until you import it there.",
  },
};

export const IMPORT_INTO_SEARCH_LABEL = "Import into AutoSearch";

export const offeredApp = (kind: OfferedKind): { name: string; pid: string } =>
  KINDS[kind].app ?? { name: KINDS[kind].name, pid: "" };

export const offerLabel = (kind: OfferedKind): string =>
  kind === "addresses"
    ? IMPORT_INTO_SEARCH_LABEL
    : `Open in ${offeredApp(kind).name}`;

export const listsText = ({ count, kind, title }: CraftedCatalog): string => {
  const { itemName, itemNamePlural } = KINDS[kind];
  const name = linkTitleOf(title);

  return `${name ? `“${name}”` : "It"} lists ${count} ${count === 1 ? itemName : itemNamePlural}.`;
};

export const craftedCatalogOf = (text: string): CraftedCatalog | undefined => {
  const parsed = parseCatalogText(text);

  if (!("catalog" in parsed)) return undefined;

  const { info, items, kind, title } = parsed.catalog;

  return isBuiltInKind(kind) && info === KINDS[kind] && OFFERED_KINDS.has(kind)
    ? { count: items.length, kind: kind as OfferedKind, title }
    : undefined;
};
