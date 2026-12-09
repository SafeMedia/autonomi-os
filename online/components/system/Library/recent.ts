import { type ItemSource } from "components/apps/CatalogCrafter/kinds";
import { type RecentItem } from "components/system/Library/types";


export const RECENT_MOST = 12;

const isSource = (value: unknown): value is ItemSource =>
  typeof value === "object" &&
  value !== null &&
  (typeof (value as { address?: unknown }).address === "string" ||
    typeof (value as { path?: unknown }).path === "string");

const sameSource = (one: ItemSource, other: ItemSource): boolean =>
  "address" in one
    ? "address" in other && one.address === other.address
    : "path" in other && one.path === other.path;

export const readRecent = (key: string): RecentItem[] => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");

    if (!Array.isArray(stored)) return [];

    return stored
      .filter(
        (entry): entry is RecentItem =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as RecentItem).title === "string" &&
          typeof (entry as RecentItem).at === "number" &&
          isSource((entry as RecentItem).source)
      )
      .slice(0, RECENT_MOST);
  } catch {
    return [];
  }
};

export const recentTitleOf = (key: string, path: string): string | undefined =>
  readRecent(key)
    .find(({ source }) => "path" in source && source.path === path)
    ?.title.trim() || undefined;

export const noteRecent = (
  key: string,
  item: Omit<RecentItem, "at">
): RecentItem[] => {
  const next = [
    { ...item, at: Date.now() },
    ...readRecent(key).filter(({ source }) => !sameSource(source, item.source)),
  ].slice(0, RECENT_MOST);

  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // empty
  }

  return next;
};

export const clearRecent = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch {
    // empty
  }
};
