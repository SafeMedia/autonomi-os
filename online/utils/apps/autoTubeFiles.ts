import { basename } from "path";
import { HOME } from "utils/constants";


export const MAX_CATALOG_FILE_BYTES = 16 * 1024 ** 2;

const BOM = "﻿";

export type CatalogKind = "automusic" | "autotube";

export const catalogKindOf = (text: string): CatalogKind | undefined => {
  try {
    const root: unknown = JSON.parse(
      text.startsWith(BOM) ? text.slice(1) : text
    );

    if (
      typeof root !== "object" ||
      root === null ||
      (root as Record<string, unknown>).version !== 1
    ) {
      return undefined;
    }
    if (Array.isArray((root as Record<string, unknown>).videos)) {
      return "autotube";
    }

    return Array.isArray((root as Record<string, unknown>).tracks)
      ? "automusic"
      : undefined;
  } catch {
    return undefined;
  }
};

export const isCatalogText = (text: string): boolean =>
  catalogKindOf(text) !== undefined;

export const mayBeAutoTubeFile = (path: string): boolean => {
  const name = basename(path).toLowerCase();

  return (
    (path.startsWith(`${HOME}/`) && name.endsWith(".json")) ||
    name.endsWith(".json.bak")
  );
};
