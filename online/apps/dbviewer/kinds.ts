
export type SourceKind = "csv" | "json" | "jsonl" | "sqlite" | "tsv" | "xlsx";

export const SOURCE_KINDS: readonly SourceKind[] = [
  "sqlite",
  "csv",
  "tsv",
  "json",
  "jsonl",
  "xlsx",
];

export const KIND_NAMES: Readonly<Record<SourceKind, string>> = {
  csv: "CSV",
  json: "JSON",
  jsonl: "JSON Lines",
  sqlite: "SQLite",
  tsv: "TSV",
  xlsx: "XLSX",
};

export const KIND_EXTENSIONS: Readonly<Record<SourceKind, readonly string[]>> =
  {
    csv: [".csv"],
    json: [".json"],
    jsonl: [".jsonl", ".ndjson"],
    sqlite: [".sqlite", ".sqlite3", ".db"],
    tsv: [".tsv", ".tab"],
    xlsx: [".xlsx"],
  };

export const KIND_CONTENT_TYPES: Readonly<Record<SourceKind, string>> = {
  csv: "text/csv",
  json: "application/json",
  jsonl: "application/x-ndjson",
  sqlite: "application/vnd.sqlite3",
  tsv: "text/tab-separated-values",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const DATABASE_TYPES: readonly string[] = SOURCE_KINDS.flatMap(
  (kind) => KIND_EXTENSIONS[kind]
);

export const MAX_FILE_BYTES = 1_000_000_000;
export const MAX_FILE_TEXT = "1 GB";

export const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");

  return dot > 0 ? name.slice(dot).toLowerCase() : "";
};

export const kindOfName = (name: string): SourceKind | undefined => {
  const extension = extensionOf(name);

  return SOURCE_KINDS.find((kind) => KIND_EXTENSIONS[kind].includes(extension));
};

export const isDatabaseName = (name: string): boolean =>
  kindOfName(name) !== undefined;

export const KINDS_TEXT =
  "SQLite (.sqlite, .db), CSV, TSV, JSON, JSON Lines and XLSX, up to 1 GB.";
