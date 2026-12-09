import { useSyncExternalStore } from "react";
import { displayText } from "components/apps/AppStore/functions";
import {
  builtInTitle,
  type BuiltInUrl,
  isBuiltInUrl,
  OLD_SITE_MAKER_URL,
  SITE_MAKER_URL,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  BUILT_IN_BOOKMARKS,
  EXAMPLES,
} from "components/apps/AutonomiBrowser/config";
import { shortAddress } from "utils/apps/autonomiLinks";


export const BROWSER_BOOKMARKS_KEY = "autonomi-os-browser-bookmarks";
export const MAX_BOOKMARKS = 500;
export const MAX_BOOKMARK_NAME = 200;
const MAX_DESCRIPTION = 500;
const MAX_ICON_PATH = 200;

type BookmarkText = {
  description?: string;
  icon?: string;
  name: string;
};

export type FileBookmark = BookmarkText & {
  address: string;
};

export type PageBookmark = BookmarkText & {
  address?: undefined;
  url: BuiltInUrl;
};

export type Bookmark = FileBookmark | PageBookmark;

type Stored = {
  bookmarks: readonly Bookmark[];
  offered: readonly string[];
};

const HEX_64 = /^[\da-f]{64}$/;
const NONE: readonly Bookmark[] = [];
const NOTHING: Stored = { bookmarks: NONE, offered: [] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown, max: number): string | undefined =>
  displayText(value, max) || undefined;

export const isPageBookmark = (bookmark: Bookmark): bookmark is PageBookmark =>
  bookmark.address === undefined;

export const bookmarkKey = (bookmark: Bookmark): string =>
  isPageBookmark(bookmark) ? bookmark.url : bookmark.address;

export const bookmarkOf = (value: unknown): Bookmark | undefined => {
  if (!isRecord(value)) return undefined;

  const description = textOf(value.description, MAX_DESCRIPTION);
  const icon =
    typeof value.icon === "string" && value.icon.startsWith("/")
      ? textOf(value.icon, MAX_ICON_PATH)
      : undefined;
  const about = {
    ...(description && { description }),
    ...(icon && { icon }),
  };

  if (value.address === undefined && isBuiltInUrl(value.url)) {
    return {
      ...about,
      name: textOf(value.name, MAX_BOOKMARK_NAME) ?? builtInTitle(value.url),
      url: value.url,
    };
  }

  if (typeof value.address !== "string" || !HEX_64.test(value.address)) {
    return undefined;
  }

  return {
    address: value.address,
    ...about,
    name: textOf(value.name, MAX_BOOKMARK_NAME) ?? shortAddress(value.address),
  };
};

const bookmarksOf = (value: unknown): Bookmark[] => {
  const kept: Bookmark[] = [];
  const seen = new Set<string>();

  if (Array.isArray(value)) {
    value.forEach((entry: unknown) => {
      const bookmark = bookmarkOf(entry);

      if (
        bookmark &&
        !seen.has(bookmarkKey(bookmark)) &&
        kept.length < MAX_BOOKMARKS
      ) {
        seen.add(bookmarkKey(bookmark));
        kept.push(bookmark);
      }
    });
  }

  return kept;
};

const offeredOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (entry: unknown): entry is string =>
              typeof entry === "string" &&
              (HEX_64.test(entry) || isBuiltInUrl(entry))
          )
        ),
      ]
    : [];

export const SUPERSEDED_EXAMPLES: ReadonlyMap<string, string> = new Map([
  [
    "e9f125d5ed28c166da6537183f350c27c6fe7b2c9f98a0a858260148b1d97038",
    "a498aa8b3c89e98a80edd85a4609fbf870a12dabca68225e8908f0d1c16d22f8",
  ],
]);

const superseded = (stored: Stored): Stored => {
  const keys = new Set(stored.bookmarks.map(bookmarkKey));
  const offered = new Set(stored.offered);
  const following = [...SUPERSEDED_EXAMPLES].filter(
    ([old, next]) => keys.has(old) || (offered.has(old) && !offered.has(next))
  );

  if (following.length === 0) return stored;

  following.forEach(([, next]) => offered.add(next));

  return {
    bookmarks: stored.bookmarks.flatMap((bookmark): Bookmark[] => {
      if (isPageBookmark(bookmark)) return [bookmark];

      const next = SUPERSEDED_EXAMPLES.get(bookmark.address);

      if (next === undefined) return [bookmark];
      if (keys.has(next)) return [];

      keys.add(next);

      return [{ ...bookmark, address: next }];
    }),
    offered: [...offered],
  };
};

export const MOVED_PAGES: ReadonlyMap<BuiltInUrl, BuiltInUrl> = new Map([
  [OLD_SITE_MAKER_URL, SITE_MAKER_URL],
]);

const ownBookmarkOf = (url: BuiltInUrl): Bookmark =>
  bookmarksOf(BUILT_IN_BOOKMARKS).find(
    (bookmark) => bookmarkKey(bookmark) === url
  ) ?? { name: builtInTitle(url), url };

const moved = (stored: Stored): Stored => {
  const keys = new Set(stored.bookmarks.map(bookmarkKey));
  const offered = new Set(stored.offered);
  const following = [...MOVED_PAGES].filter(
    ([old, next]) => keys.has(old) || (offered.has(old) && !offered.has(next))
  );

  if (following.length === 0) return stored;

  following.forEach(([, next]) => offered.add(next));

  return {
    bookmarks: stored.bookmarks.flatMap((bookmark): Bookmark[] => {
      const next = isPageBookmark(bookmark)
        ? MOVED_PAGES.get(bookmark.url)
        : undefined;

      if (next === undefined) return [bookmark];
      if (keys.has(next)) return [];

      keys.add(next);

      return [ownBookmarkOf(next)];
    }),
    offered: [...offered],
  };
};

const defaults = (): readonly Bookmark[] => [
  ...BUILT_IN_BOOKMARKS,
  ...EXAMPLES,
];

const placed = (
  bookmarks: readonly Bookmark[],
  added: readonly Bookmark[]
): Bookmark[] => {
  const room = added.slice(0, Math.max(0, MAX_BOOKMARKS - bookmarks.length));

  return [
    ...room.filter(isPageBookmark),
    ...bookmarks,
    ...room.filter((bookmark) => !isPageBookmark(bookmark)),
  ];
};

const readStorage = (): Stored | undefined => {
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(BROWSER_BOOKMARKS_KEY) ?? "null"
    );

    return isRecord(value)
      ? {
          bookmarks: bookmarksOf(value.bookmarks),
          offered: offeredOf(value.offered),
        }
      : undefined;
  } catch {
    return undefined;
  }
};

const writeStorage = (stored: Stored): boolean => {
  try {
    window.localStorage.setItem(BROWSER_BOOKMARKS_KEY, JSON.stringify(stored));

    return true;
  } catch {
    return false;
  }
};

const withExamples = (stored: Stored): Stored => {
  const offered = new Set(stored.offered);
  const keys = new Set(stored.bookmarks.map(bookmarkKey));
  const added: Bookmark[] = [];

  bookmarksOf(defaults()).forEach((bookmark) => {
    const key = bookmarkKey(bookmark);

    if (offered.has(key)) return;

    offered.add(key);
    if (!keys.has(key)) added.push(bookmark);
  });

  return offered.size === stored.offered.length
    ? stored
    : { bookmarks: placed(stored.bookmarks, added), offered: [...offered] };
};

let state = NOTHING;
let loaded = false;
const listeners = new Set<() => void>();
let onStorage: ((event: StorageEvent) => void) | undefined;

const announce = (): void => listeners.forEach((listener) => listener());

const current = (stored?: Stored): Stored =>
  withExamples(superseded(moved(stored ?? NOTHING)));

const read = (): Stored => current(readStorage());

const load = (): Stored => {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;

    const stored = readStorage();

    state = current(stored);
    if (state !== stored) writeStorage(state);

    onStorage = ({ key }) => {
      if (key === BROWSER_BOOKMARKS_KEY || key === null) {
        state = read();
        announce();
      }
    };
    window.addEventListener("storage", onStorage);
  }

  return state;
};

const save = (next: Stored): void => {
  state = next;
  writeStorage(next);
  announce();
};

export const browserBookmarks = (): readonly Bookmark[] => load().bookmarks;

export const serverBrowserBookmarks = (): readonly Bookmark[] => NONE;

export const subscribeBrowserBookmarks = (
  listener: () => void
): (() => void) => {
  load();
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const useBrowserBookmarks = (): readonly Bookmark[] =>
  useSyncExternalStore(
    subscribeBrowserBookmarks,
    browserBookmarks,
    serverBrowserBookmarks
  );

export const isBookmarked = (key: string): boolean =>
  load().bookmarks.some((bookmark) => bookmarkKey(bookmark) === key);

const defaultOf = (key: string): Bookmark | undefined =>
  bookmarksOf(defaults()).find((entry) => bookmarkKey(entry) === key);

export const addBookmark = (bookmark: Bookmark): boolean => {
  const { bookmarks, offered } = load();
  const kept = bookmarkOf(defaultOf(bookmarkKey(bookmark)) ?? bookmark);

  if (
    !kept ||
    bookmarks.some((other) => bookmarkKey(other) === bookmarkKey(kept)) ||
    bookmarks.length >= MAX_BOOKMARKS
  ) {
    return false;
  }

  save({ bookmarks: [...bookmarks, kept], offered });

  return true;
};

export const removeBookmark = (key: string): void => {
  const { bookmarks, offered } = load();

  if (bookmarks.some((bookmark) => bookmarkKey(bookmark) === key)) {
    save({
      bookmarks: bookmarks.filter((bookmark) => bookmarkKey(bookmark) !== key),
      offered,
    });
  }
};

export const missingExamplesOf = (
  bookmarks: readonly Bookmark[]
): readonly Bookmark[] => {
  const keys = new Set(bookmarks.map(bookmarkKey));

  return defaults().filter((entry) => !keys.has(bookmarkKey(entry)));
};

export const missingExamples = (): readonly Bookmark[] =>
  missingExamplesOf(load().bookmarks);

export const restoreExamples = (): void => {
  const missing = missingExamples();

  if (missing.length === 0) return;

  const { bookmarks, offered } = load();

  save({
    bookmarks: placed(bookmarks, bookmarksOf(missing)),
    offered: [...new Set([...offered, ...missing.map(bookmarkKey)])],
  });
};

export const resetBrowserBookmarks = (): void => {
  if (onStorage) window.removeEventListener("storage", onStorage);

  onStorage = undefined;
  loaded = false;
  state = NOTHING;
};
