import { displayText } from "components/apps/AppStore/functions";


export const BOOKMARKS_URL = "about:bookmarks";
export const BOOKMARKS_TITLE = "Bookmarks";

export const SEARCH_URL = "about:search";
export const SEARCH_TITLE = "AutoSearch";
export const MAX_QUERY_LENGTH = 200;
const SEARCH_QUERY_PREFIX = `${SEARCH_URL}?q=`;

export const CATALOGS_URL = "about:catalogs";
export const CATALOGS_TITLE = "Search catalogs";

export const SITE_MAKER_URL = "about:site-maker";
export const SITE_MAKER_TITLE = "Site Maker";
export const SITE_MAKER_ICON = "/System/Icons/site_maker.webp";
export const OLD_SITE_MAKER_URL = "about:page-maker";

export const MAX_SITE_MAKER_NAME = 40;

export type SearchUrl = `${typeof SEARCH_URL}?q=${string}`;

export type BuiltInUrl =
  | SearchUrl
  | typeof BOOKMARKS_URL
  | typeof CATALOGS_URL
  | typeof OLD_SITE_MAKER_URL
  | typeof SEARCH_URL
  | typeof SITE_MAKER_URL;

const TITLES: Record<Exclude<BuiltInUrl, SearchUrl>, string> = {
  [BOOKMARKS_URL]: BOOKMARKS_TITLE,
  [CATALOGS_URL]: CATALOGS_TITLE,
  [OLD_SITE_MAKER_URL]: SITE_MAKER_TITLE,
  [SEARCH_URL]: SEARCH_TITLE,
  [SITE_MAKER_URL]: SITE_MAKER_TITLE,
};
const BUILT_IN_URLS: ReadonlySet<string> = new Set(Object.keys(TITLES));

export const normalizeQuery = (text: string): string =>
  displayText(text.replace(/\s+/g, " "), MAX_QUERY_LENGTH);

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const isResultsUrl = (url: string): url is SearchUrl =>
  url.startsWith(SEARCH_QUERY_PREFIX);

export const searchUrl = (query: string): "" | SearchUrl => {
  const words = normalizeQuery(query);

  return words ? `${SEARCH_QUERY_PREFIX}${encodeURIComponent(words)}` : "";
};

export const isSearchUrl = (url: string): boolean =>
  url === "" || url === SEARCH_URL || isResultsUrl(url);

export const searchQueryOf = (url: string): string =>
  isResultsUrl(url)
    ? normalizeQuery(decoded(url.slice(SEARCH_QUERY_PREFIX.length)))
    : "";

export const searchTitle = (query: string): string =>
  query ? `${query} · ${SEARCH_TITLE}` : SEARCH_TITLE;

export const isBuiltInUrl = (url: unknown): url is BuiltInUrl =>
  typeof url === "string" && (BUILT_IN_URLS.has(url) || isResultsUrl(url));

export const isSiteMakerUrl = (url: string): boolean =>
  url === SITE_MAKER_URL || url === OLD_SITE_MAKER_URL;

export const typedBuiltInUrl = (text: string): BuiltInUrl | undefined => {
  const trimmed = text.trim();
  const typed = trimmed.toLowerCase();

  if (isResultsUrl(typed)) {
    return (
      searchUrl(decoded(trimmed.slice(SEARCH_QUERY_PREFIX.length))) ||
      SEARCH_URL
    );
  }
  if (!isBuiltInUrl(typed)) return undefined;

  return isSiteMakerUrl(typed) ? SITE_MAKER_URL : typed;
};

export const builtInTitle = (url: BuiltInUrl): string =>
  isResultsUrl(url) ? searchTitle(searchQueryOf(url)) : TITLES[url];

export const BUILT_IN_TEXT = "Built into the browser";

export const siteMakerTitle = (name?: string): string => {
  const shown = displayText(name, 200);

  if (!shown) return SITE_MAKER_TITLE;

  const short =
    shown.length > MAX_SITE_MAKER_NAME
      ? `${shown.slice(0, MAX_SITE_MAKER_NAME - 1).trimEnd()}…`
      : shown;

  return `${short} · ${SITE_MAKER_TITLE}`;
};
