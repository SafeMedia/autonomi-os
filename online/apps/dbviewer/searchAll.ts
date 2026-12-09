import { type SqlValue } from "sql.js";
import { isSearchable, type Source } from "apps/dbviewer/openSource";
import {
  type Hit,
  matchedColumn,
  normalizeToken,
  type ParsedQuery,
  snippetParts,
} from "apps/dbviewer/search";


export type Result = {
  columns: string[];
  crumbs: string;
  key: string;
  rank: number;
  rid: number;
  snippet: ReturnType<typeof snippetParts>;
  source: Source;
  table: string;
  title: string;
};

export type SearchOutcome = {
  ms: number;
  page: number;
  pages: number;
  results: Result[];
  total: number;
};

export const MAX_TITLE_LENGTH = 90;
const MAX_PER_SOURCE = 500;

export const cutTitle = (text: string): string =>
  text.length > MAX_TITLE_LENGTH
    ? `${text.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`
    : text;

export const titleOf = (
  row: Readonly<Record<string, SqlValue>> | undefined,
  textColumns: readonly string[],
  words: readonly string[],
  table: string,
  rid: number
): { column?: string; title: string } => {
  if (row) {
    const matched = matchedColumn(row, textColumns, words);
    const column =
      matched ??
      textColumns.find((name) => {
        const value = row[name];

        return typeof value === "string" && value.trim() !== "";
      });
    const value = column === undefined ? undefined : row[column];

    if (typeof value === "string" && value.trim() !== "") {
      return { column, title: cutTitle(value.trim().replaceAll(/\s+/g, " ")) };
    }
  }

  return { title: `${table} row ${rid}` };
};

export const otherColumns = (
  row: Readonly<Record<string, SqlValue>> | undefined,
  textColumns: readonly string[],
  words: readonly string[],
  except?: string
): string[] =>
  row
    ? textColumns.filter((name) => {
        const value = row[name];

        if (name === except || typeof value !== "string") return false;

        const text = normalizeToken(value);

        return words.some((word) => text.includes(word));
      })
    : [];

export const sourceAsked = (source: Source, filters: readonly string[]): boolean =>
  isSearchable(source) &&
  (filters.length === 0 ||
    filters.some((filter) => source.record.name.toLowerCase().includes(filter)));

const dressed = (source: Source, hit: Hit, words: readonly string[]): Result => {
  const { db } = source;
  const textColumns = db ? db.textColumns(hit.tbl) : [];
  let row: Readonly<Record<string, SqlValue>> | undefined;

  try {
    row = db?.row(hit.tbl, hit.rid);
  } catch {
    // empty
  }

  const { column, title } = titleOf(row, textColumns, words, hit.tbl, hit.rid);

  return {
    columns: otherColumns(row, textColumns, words, column),
    crumbs: `${source.record.name} › ${hit.tbl} › row ${hit.rid}`,
    key: `${source.record.id}/${hit.tbl}/${hit.rid}`,
    rank: hit.rank,
    rid: hit.rid,
    snippet: snippetParts(hit.snippet),
    source,
    table: hit.tbl,
    title,
  };
};

export const searchSources = (
  sources: readonly Source[],
  parsed: ParsedQuery,
  page: number,
  perPage: number,
  table?: string
): SearchOutcome => {
  const started = performance.now();
  const match = parsed.match ?? "";
  const only = parsed.tables[0] ?? table;
  const asked = sources.filter((source) => sourceAsked(source, parsed.sources));
  const wanted = Math.min(MAX_PER_SOURCE, perPage * (page + 1));
  let total = 0;
  const hits: { hit: Hit; source: Source }[] = [];

  if (match) {
    asked.forEach((source) => {
      const { index } = source;

      if (!index) return;

      try {
        total += index.count(match, only);
        index.query(match, wanted, 0, only).forEach((hit) => hits.push({ hit, source }));
      } catch {
        // empty
      }
    });
  }

  hits.sort((a, b) => b.hit.rank - a.hit.rank || a.hit.rid - b.hit.rid);

  const pages = Math.max(1, Math.ceil(total / perPage));
  const shown = Math.min(page, pages - 1);
  const results = hits
    .slice(shown * perPage, (shown + 1) * perPage)
    .map(({ hit, source }) => dressed(source, hit, parsed.words));

  return {
    ms: performance.now() - started,
    page: shown,
    pages,
    results,
    total,
  };
};

export const countText = (total: number, ms: number): string =>
  `${total.toLocaleString()} ${total === 1 ? "result" : "results"} (${(ms / 1000).toFixed(2)} s)`;

export const tablesOf = (sources: readonly Source[]): string[] => [
  ...new Set(
    sources
      .filter(isSearchable)
      .flatMap((source) =>
        source.tables.filter(({ kind }) => kind === "table").map(({ name }) => name)
      )
  ),
];
