import { MAX_CATALOG_BYTES } from "components/apps/CatalogCrafter/kinds";
import { catalogItems } from "components/system/Library/items";
import {
  type LibraryCatalogRequest,
  type LibraryConfig,
  type LibraryItem,
  type LibrarySection,
} from "components/system/Library/types";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  downloadFromAutonomi,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";
import {
  CATALOG_NOT_DOWNLOADED_TEXT,
  catalogOfKind,
} from "utils/apps/catalogImport";
import { catalogKey, defaultCatalogsFor } from "utils/apps/defaultCatalogs";
import { readPointerState } from "utils/apps/listPointer";
import { type LaunchLink } from "utils/apps/protocol";
import {
  linkSystemOf,
  linkTitleOf,
  shareBaseFor,
  shareUrlFor,
} from "utils/apps/shareLinks";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { PROCESS_DELIMITER } from "utils/constants";


export type LinkedRead =
  | { key: string; state: "default" }
  | { problem: string; state: "failed" }
  | { section: LibrarySection; state: "read" }
  | { state: "reading" };

export type LinkedCatalog = {
  address: string;
  item?: LibraryItem;
  read: LinkedRead;
  title: string;
};

export const linkedTitle = ({
  address,
  title,
}: LibraryCatalogRequest): string => title || shortAddress(address);

export const catalogFailureText = (error: unknown): string =>
  isAutonomiDownloadError(error)
    ? `${error.message}.`
    : error instanceof Error && error.message
      ? error.message
      : CATALOG_NOT_DOWNLOADED_TEXT;

export const readLinkedCatalog = async (
  request: LibraryCatalogRequest,
  config: LibraryConfig
): Promise<Exclude<LinkedRead, { state: "reading" }>> => {
  if (!autonomiAllowed()) {
    return { problem: AUTONOMI_OFF_TEXT, state: "failed" };
  }

  const { address } = request;
  const builtIn = (
    await defaultCatalogsFor({ kind: config.catalogKind }).catch(() => [])
  ).find(({ autonomi }) => autonomi === address);

  if (builtIn) {
    return { key: catalogKey(builtIn.app, builtIn.id), state: "default" };
  }

  let target: string | undefined;

  try {
    target = (await readPointerState(address))?.target;
  } catch {
    // empty
  }

  try {
    const bytes = await downloadFromAutonomi(target ?? address, {
      maxBytes: MAX_CATALOG_BYTES,
    });
    const read = catalogOfKind(bytes, config.catalogKind);

    if ("problem" in read) return { problem: read.problem, state: "failed" };

    return {
      section: {
        items: catalogItems(
          config,
          read.catalog,
          `autonomi://${address}`,
          `link:${address}`
        ),
        size: bytes.byteLength,
        title: read.catalog.title || linkedTitle(request),
      },
      state: "read",
    };
  } catch (error) {
    return { problem: catalogFailureText(error), state: "failed" };
  }
};

export const linkAppOf = (id: string): string =>
  id.split(PROCESS_DELIMITER)[0].toLowerCase();

export const shareLinkOf = (id: string, link: LaunchLink): string =>
  shareUrlFor(
    {
      ...link,
      system: linkSystemOf(link.system),
      title: linkTitleOf(link.title),
    },
    linkAppOf(id),
    shareBaseFor(window.location)
  );

export const copyLink = async (url: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(url);

    return true;
  } catch {
    return false;
  }
};
