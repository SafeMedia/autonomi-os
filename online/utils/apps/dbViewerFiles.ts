import { isCatalogText } from "utils/apps/autoTubeFiles";


export type DatabaseKind = "csv" | "json" | "jsonl" | "sqlite" | "tsv" | "xlsx";

export const DATABASE_EXTENSIONS: Readonly<Record<DatabaseKind, string>> = {
  csv: ".csv",
  json: ".json",
  jsonl: ".jsonl",
  sqlite: ".sqlite",
  tsv: ".tsv",
  xlsx: ".xlsx",
};

export const DATABASE_NAMES: Readonly<Record<DatabaseKind, string>> = {
  csv: "A CSV table",
  json: "A JSON data file",
  jsonl: "A JSON Lines data file",
  sqlite: "A SQLite database",
  tsv: "A TSV table",
  xlsx: "An XLSX workbook",
};

const SQLITE_HEADER = "SQLite format 3";
const LINES_LOOKED_AT = 20;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asciiOf = (bytes: Uint8Array, length: number): string =>
  String.fromCodePoint(...bytes.subarray(0, Math.min(length, bytes.length)));

export const isSqliteFile = (bytes: Uint8Array): boolean =>
  bytes.length >= 16 && asciiOf(bytes, 15) === SQLITE_HEADER;

export const isXlsxFile = (bytes: Uint8Array): boolean => {
  if (bytes.length < 30 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;

  const nameLength = bytes[26] + bytes[27] * 256;
  const name = asciiOf(bytes.subarray(30), nameLength);

  return (
    name === "[Content_Types].xml" ||
    name.startsWith("xl/") ||
    name.startsWith("_rels/") ||
    name === "docProps/app.xml"
  );
};

const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .slice(0, LINES_LOOKED_AT);

const countOutsideQuotes = (line: string, delimiter: string): number => {
  let count = 0;
  let quoted = false;

  for (const character of line) {
    if (character === '"') {
      quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      count += 1;
    }
  }

  return count;
};

const agreeOn = (lines: readonly string[], delimiter: string): boolean => {
  if (lines.length < 2) return false;

  const [first] = lines.map((line) => countOutsideQuotes(line, delimiter));

  return (
    first > 0 &&
    lines.every((line) => countOutsideQuotes(line, delimiter) === first)
  );
};

const looksLikeHeader = (line: string, delimiter: string): boolean =>
  line
    .split(delimiter)
    .every(
      (field) =>
        /^"?[\w .()%#/-]{1,40}"?$/.test(field.trim()) && field.trim() !== ""
    );

const jsonDatabaseKind = (text: string): DatabaseKind | undefined => {
  if (isCatalogText(text)) return undefined;

  try {
    const root: unknown = JSON.parse(text);

    if (Array.isArray(root)) {
      return root.length > 0 && root.every(isRecord) ? "json" : undefined;
    }
    if (isRecord(root)) {
      return Object.values(root).some(
        (value) =>
          Array.isArray(value) && value.length > 0 && value.every(isRecord)
      )
        ? "json"
        : undefined;
    }
  } catch {
    // empty
  }

  const lines = linesOf(text);

  if (lines.length >= 2 && lines.every((line) => line.startsWith("{"))) {
    try {
      return lines.every((line) => isRecord(JSON.parse(line)))
        ? "jsonl"
        : undefined;
    } catch {
      return undefined;
    }
  }

  return undefined;
};

export const databaseKindOf = (
  bytes: Uint8Array,
  text?: string
): DatabaseKind | undefined => {
  if (isSqliteFile(bytes)) return "sqlite";
  if (isXlsxFile(bytes)) return "xlsx";
  if (text === undefined) return undefined;

  const trimmed = text.trimStart();

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    return jsonDatabaseKind(trimmed);
  }

  const lines = linesOf(text);

  if (agreeOn(lines, "\t")) return "tsv";
  if (
    lines.length >= 3 &&
    agreeOn(lines, ",") &&
    looksLikeHeader(lines[0], ",")
  ) {
    return "csv";
  }

  return undefined;
};

export const databaseFileName = (address: string, kind: DatabaseKind): string =>
  `DBViewer-${address.slice(0, 8)}${DATABASE_EXTENSIONS[kind]}`;
