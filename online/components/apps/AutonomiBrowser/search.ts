import { type CatalogItem } from "components/apps/CatalogCrafter/kinds";


export type SearchEntry = {
  address: string;
  author?: string;
  catalog: { key: string; title: string };
  contentType?: string;
  description?: string;
  size?: number;
  tags: string[];
  title: string;
  website?: string;
};

export type SearchResult = { entry: SearchEntry; score: number };

export type MarkedPiece = { match: boolean; text: string };

export const MAX_SNIPPET_LENGTH = 220;
const SNIPPET_LEAD = 60;

const textField = (item: CatalogItem, key: string): string | undefined => {
  const value = item.fields[key];

  return typeof value === "string" && value ? value : undefined;
};

export const entriesOf = (
  catalogs: readonly {
    items: readonly CatalogItem[];
    key: string;
    title: string;
  }[]
): SearchEntry[] => {
  const seen = new Set<string>();
  const entries: SearchEntry[] = [];

  catalogs.forEach(({ items, key, title }) =>
    items.forEach((item) => {
      if (!("address" in item.source)) return;

      const address = item.source.address.toLowerCase();

      if (seen.has(address)) return;

      seen.add(address);
      entries.push({
        address,
        author: textField(item, "author"),
        catalog: { key, title },
        ...(item.contentType && { contentType: item.contentType }),
        ...(item.description && { description: item.description }),
        ...(item.size !== undefined && { size: item.size }),
        tags: item.tags ?? [],
        title: item.title,
        website: textField(item, "website"),
      });
    })
  );

  return entries;
};

export const queryWords = (query: string): string[] => [
  ...new Set(query.toLowerCase().split(/\s+/).filter(Boolean)),
];

const wordScore = (entry: SearchEntry, word: string): number => {
  const title = entry.title.toLowerCase();
  const tags = entry.tags.map((tag) => tag.toLowerCase());
  let score = 0;

  if (title === word) score += 6;
  else if (title.split(/\s+/).includes(word)) score += 4;
  else if (title.includes(word)) score += 3;
  if (tags.includes(word)) score += 3;
  else if (tags.some((tag) => tag.includes(word))) score += 2;
  if (entry.website?.toLowerCase().includes(word)) score += 2;
  if (entry.author?.toLowerCase().includes(word)) score += 2;
  if (entry.description?.toLowerCase().includes(word)) score += 1;
  if (entry.address.startsWith(word)) score += 1;

  return score;
};

export const searchEntries = (
  entries: readonly SearchEntry[],
  query: string
): SearchResult[] => {
  const words = queryWords(query);

  if (words.length === 0) return [];

  return entries
    .map((entry) => {
      let score = 0;

      for (const word of words) {
        const found = wordScore(entry, word);

        if (found === 0) return { entry, score: 0 };

        score += found;
      }

      return { entry, score };
    })
    .filter(({ score }) => score > 0)
    .sort((one, other) => other.score - one.score);
};

export const luckyPick = (
  entries: readonly SearchEntry[],
  random = Math.random()
): SearchEntry | undefined =>
  entries.length === 0
    ? undefined
    : entries[
        Math.min(entries.length - 1, Math.floor(random * entries.length))
      ];

export const markMatches = (
  text: string,
  words: readonly string[]
): MarkedPiece[] => {
  if (!text) return [];

  const lower = text.toLowerCase();
  const pieces: MarkedPiece[] = [];
  let at = 0;

  while (at < text.length) {
    let next = -1;
    let length = 0;

    for (const word of words) {
      const index = word ? lower.indexOf(word, at) : -1;

      if (
        index !== -1 &&
        (next === -1 ||
          index < next ||
          (index === next && word.length > length))
      ) {
        next = index;
        length = word.length;
      }
    }

    if (next === -1) {
      pieces.push({ match: false, text: text.slice(at) });
      break;
    }
    if (next > at) pieces.push({ match: false, text: text.slice(at, next) });
    pieces.push({ match: true, text: text.slice(next, next + length) });
    at = next + length;
  }

  return pieces;
};

export const snippetOf = (
  description: string | undefined,
  words: readonly string[]
): string => {
  const text = (description ?? "").replace(/\s+/g, " ").trim();

  if (text.length <= MAX_SNIPPET_LENGTH) return text;

  const lower = text.toLowerCase();
  const first = Math.min(
    ...words
      .map((word) => (word ? lower.indexOf(word) : -1))
      .filter((index) => index !== -1)
  );
  let start = 0;

  if (Number.isFinite(first) && first > MAX_SNIPPET_LENGTH - SNIPPET_LEAD) {
    const space = lower.lastIndexOf(" ", first - SNIPPET_LEAD);

    start = space === -1 ? first - SNIPPET_LEAD : space + 1;
  }

  const room = MAX_SNIPPET_LENGTH - (start > 0 ? 1 : 0) - 1;
  let end = Math.min(text.length, start + room);

  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);

    if (space > start + room / 2) end = space;
  }

  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
};
