import { OpenDatabase, type TableInfo } from "apps/dbviewer/database";
import { getFormattedSize, plural } from "apps/dbviewer/format";
import { KIND_NAMES } from "apps/dbviewer/kinds";
import {
  type IndexInfo,
  type IndexLimits,
  SearchIndex,
} from "apps/dbviewer/search";
import { getSettings, INDEX_CHARACTER_LIMIT } from "apps/dbviewer/settings";
import { type SourceRecord } from "apps/dbviewer/sources";


export type SourceStatus =
  | { done: number; kind: "indexing"; total: number }
  | { kind: "failed"; text: string }
  | { kind: "opening" }
  | { kind: "ready" };

export type DiskStamp = { mtimeMs: number; size: number };

export type Source = {
  db?: OpenDatabase;
  disk?: DiskStamp;
  handle?: string;
  index?: SearchIndex;
  indexInfo?: IndexInfo;
  outside?: "computer" | "os";
  record: SourceRecord;
  status: SourceStatus;
  tables: TableInfo[];
};

export const indexLimits = (): IndexLimits => ({
  characters: INDEX_CHARACTER_LIMIT,
  rowsPerTable: getSettings().indexRowsPerTable,
});

export type Opened = { db: OpenDatabase; tables: TableInfo[] };

export const openSourceBytes = async (
  record: SourceRecord,
  bytes: Uint8Array
): Promise<Opened> => {
  const db = await OpenDatabase.open(bytes, record.kind);

  return { db, tables: db.tables() };
};

export const indexSource = async (
  db: OpenDatabase,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<{ index: SearchIndex; info: IndexInfo }> => {
  const index = new SearchIndex(db, indexLimits());
  const info = await index.build(
    ({ done, total }) => onProgress?.(done, total),
    signal
  );

  return { index, info };
};

export const isSearchable = (source: Source): boolean =>
  source.record.inSearch &&
  source.index !== undefined &&
  source.status.kind !== "failed";

export const rowsOf = (source: Source): number =>
  source.tables
    .filter(({ kind }) => kind === "table")
    .reduce((sum, { rowCount }) => sum + rowCount, 0);

export const sourceLine = (source: Source): string => {
  const parts = [KIND_NAMES[source.record.kind]];

  if (source.record.size !== undefined) {
    parts.push(getFormattedSize(source.record.size));
  }
  if (source.tables.length > 0) {
    const tables = source.tables.filter(({ kind }) => kind === "table").length;

    parts.push(
      `${plural(tables, "table")}, ${plural(rowsOf(source), "row")}`
    );
  }

  return parts.join(" · ");
};

export const indexedText = (info: IndexInfo): string | undefined =>
  info.partial
    ? `indexed ${info.indexedRows.toLocaleString()} of ${info.totalRows.toLocaleString()} rows`
    : undefined;

export const indexingText = (done: number, total: number): string =>
  `Indexing ${done.toLocaleString()} of ${total.toLocaleString()} rows…`;

export const statusText = (status: SourceStatus): string | undefined => {
  switch (status.kind) {
    case "failed":
      return status.text;
    case "indexing":
      return indexingText(status.done, status.total);
    case "opening":
      return "Reading the file…";
    default:
      return undefined;
  }
};
