/* eslint-disable unicorn/no-null */
import { read as readWorkbook, utils, write as writeWorkbook } from "xlsx";
import { kindOfName, type SourceKind } from "apps/dbviewer/kinds";


export type Cell = null | string;

export type ImportedTable = {
  columns: string[];
  name: string;
  rows: Cell[][];
};

export type Shape =
  | { delimiter: string; header: boolean; kind: "csv" | "tsv"; newline?: string }
  | { form: "array" | "object"; kind: "json" }
  | { kind: "jsonl" }
  | { kind: "xlsx" };

export type Imported = { shape: Shape; tables: ImportedTable[] };

export const SINGLE_TABLE = "data";
export const MAX_TABLES = 200;
export const MAX_COLUMNS = 1000;

export const NOT_JSON_TEXT = "The file is not JSON.";
export const NOT_TABULAR_JSON_TEXT =
  "The JSON is not a list of records, nor an object of lists of records: DBViewer shows nothing of it as a table.";
export const EMPTY_FILE_TEXT = "The file holds no rows.";
export const NOT_XLSX_TEXT = "The file is not an XLSX workbook DBViewer reads.";
export const tooManyColumnsText = (count: number): string =>
  `The file has ${count} columns, more than the ${MAX_COLUMNS} DBViewer shows.`;

export class ImportError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

const CRLF = "\r\n";
const LF = "\n";
const BOM = 0xfe_ff;
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
const encoder = new TextEncoder();

export const textOf = (bytes: Uint8Array): string => {
  const text = decoder.decode(bytes);

  return text.codePointAt(0) === BOM ? text.slice(1) : text;
};


const CANDIDATE_DELIMITERS = [",", "\t", ";", "|"];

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

export const sniffDelimiter = (text: string): string => {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "").slice(0, 10);

  if (lines.length === 0) return ",";

  const scores = CANDIDATE_DELIMITERS.map((delimiter) => {
    const counts = lines.map((line) => countOutsideQuotes(line, delimiter));
    const [first] = counts;
    const consistent = counts.every((count) => count === first);

    return { consistent, count: first, delimiter };
  });
  const best = scores
    .filter(({ consistent, count }) => consistent && count > 0)
    .sort((a, b) => b.count - a.count)[0];

  return best?.delimiter ?? scores.sort((a, b) => b.count - a.count)[0].delimiter;
};

export const parseDelimited = (text: string, delimiter: string): string[][] => {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let at = 0;

  const endField = (): void => {
    record.push(field);
    field = "";
  };
  const endRecord = (): void => {
    endField();
    records.push(record);
    record = [];
  };

  while (at < text.length) {
    const character = text[at];
    let step = 1;

    if (quoted) {
      if (character !== '"') {
        field += character;
      } else if (text[at + 1] === '"') {
        field += '"';
        step = 2;
      } else {
        quoted = false;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      endField();
    } else if (character === "\n") {
      endRecord();
    } else if (character !== "\r") {
      field += character;
    }
    at += step;
  }
  if (field !== "" || record.length > 0 || text.endsWith(delimiter)) endRecord();

  return records.filter((row) => !(row.length === 1 && row[0] === ""));
};

const looksNumeric = (value: string): boolean =>
  value.trim() !== "" && !Number.isNaN(Number(value));

export const hasHeader = (records: readonly string[][]): boolean => {
  if (records.length === 0) return false;

  const [first, ...rest] = records;

  if (first.some((cell) => cell.trim() === "" || looksNumeric(cell))) return false;
  if (rest.length === 0) return true;
  if (new Set(first).size !== first.length) return false;

  return true;
};

const generatedColumns = (count: number): string[] =>
  Array.from({ length: count }, (_cell, index) => `c${index + 1}`);

export const uniqueColumns = (names: readonly string[]): string[] => {
  const seen = new Map<string, number>();

  return names.map((given, index) => {
    const base = given.trim() || `c${index + 1}`;
    const count = seen.get(base.toLowerCase()) ?? 0;

    seen.set(base.toLowerCase(), count + 1);

    return count === 0 ? base : `${base}_${count + 1}`;
  });
};

const tableOfRecords = (
  name: string,
  records: string[][],
  header: boolean
): ImportedTable => {
  const width = Math.max(0, ...records.map((row) => row.length));

  if (width > MAX_COLUMNS) throw new ImportError(tooManyColumnsText(width));

  const columns = uniqueColumns(
    header ? [...records[0], ...generatedColumns(width).slice(records[0].length)] : generatedColumns(width)
  );
  const body = header ? records.slice(1) : records;
  const rows = body.map((row) =>
    columns.map((_column, index) => (index < row.length ? row[index] : null))
  );

  return { columns, name, rows };
};

export const importDelimited = (
  bytes: Uint8Array,
  kind: "csv" | "tsv"
): Imported => {
  const text = textOf(bytes);
  const delimiter = kind === "tsv" ? "\t" : sniffDelimiter(text);
  const records = parseDelimited(text, delimiter);

  if (records.length === 0) throw new ImportError(EMPTY_FILE_TEXT);

  const header = hasHeader(records);

  return {
    shape: {
      delimiter,
      header,
      kind,
      newline: text.includes(CRLF) ? CRLF : LF,
    },
    tables: [tableOfRecords(SINGLE_TABLE, records, header)],
  };
};

const quoted = (cell: Cell, delimiter: string): string => {
  const text = cell ?? "";

  return text.includes(delimiter) ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
    ? `"${text.replaceAll('"', '""')}"`
    : text;
};

export const exportDelimited = (
  table: ImportedTable,
  shape: { delimiter: string; header: boolean; newline?: string }
): Uint8Array => {
  const newline = shape.newline ?? CRLF;
  const lines = [
    ...(shape.header ? [table.columns.map((column) => quoted(column, shape.delimiter)).join(shape.delimiter)] : []),
    ...table.rows.map((row) => row.map((cell) => quoted(cell, shape.delimiter)).join(shape.delimiter)),
  ];

  return encoder.encode(`${lines.join(newline)}${newline}`);
};


const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const cellOf = (value: unknown): Cell => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }

  return JSON.stringify(value);
};

const tableOfRecordList = (name: string, list: unknown[]): ImportedTable => {
  const columns: string[] = [];
  const seen = new Set<string>();

  list.forEach((item) => {
    if (!isRecord(item)) return;
    Object.keys(item).forEach((key) => {
      if (!seen.has(key)) {
        seen.add(key);
        columns.push(key);
      }
    });
  });
  if (columns.length > MAX_COLUMNS) throw new ImportError(tooManyColumnsText(columns.length));
  if (columns.length === 0 && list.length > 0) {
    return { columns: ["value"], name, rows: list.map((item) => [cellOf(item)]) };
  }

  return {
    columns,
    name,
    rows: list.map((item) =>
      columns.map((column) => (isRecord(item) ? cellOf(item[column]) : null))
    ),
  };
};

export const importJson = (bytes: Uint8Array): Imported => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(textOf(bytes));
  } catch {
    throw new ImportError(NOT_JSON_TEXT);
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) throw new ImportError(EMPTY_FILE_TEXT);

    return {
      shape: { form: "array", kind: "json" },
      tables: [tableOfRecordList(SINGLE_TABLE, parsed)],
    };
  }
  if (isRecord(parsed)) {
    const lists = Object.entries(parsed).filter(
      ([, value]) => Array.isArray(value) && value.length > 0 && value.every(isRecord)
    );

    if (lists.length === 0) throw new ImportError(NOT_TABULAR_JSON_TEXT);
    if (lists.length > MAX_TABLES) lists.length = MAX_TABLES;

    return {
      shape: { form: "object", kind: "json" },
      tables: uniqueColumns(lists.map(([key]) => key)).map((name, index) =>
        tableOfRecordList(name, lists[index][1] as unknown[])
      ),
    };
  }

  throw new ImportError(NOT_TABULAR_JSON_TEXT);
};

export const importJsonLines = (bytes: Uint8Array): Imported => {
  const lines = textOf(bytes).split(/\r?\n/).filter((line) => line.trim() !== "");
  const items = lines.map((line) => {
    try {
      return JSON.parse(line) as unknown;
    } catch {
      throw new ImportError(NOT_JSON_TEXT);
    }
  });

  if (items.length === 0) throw new ImportError(EMPTY_FILE_TEXT);

  return { shape: { kind: "jsonl" }, tables: [tableOfRecordList(SINGLE_TABLE, items)] };
};

const valueOf = (cell: Cell): unknown => {
  if (cell === null) return null;
  if (cell === "true") return true;
  if (cell === "false") return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(cell) && Number.isFinite(Number(cell))) {
    return Number(cell);
  }

  return cell;
};

const recordsOf = (table: ImportedTable): Record<string, unknown>[] =>
  table.rows.map((row) =>
    Object.fromEntries(table.columns.map((column, index) => [column, valueOf(row[index])]))
  );

export const exportJson = (
  tables: readonly ImportedTable[],
  shape: { form: "array" | "object" }
): Uint8Array => {
  const value =
    shape.form === "array"
      ? recordsOf(tables[0])
      : Object.fromEntries(tables.map((table) => [table.name, recordsOf(table)]));

  return encoder.encode(`${JSON.stringify(value, null, 2)}\n`);
};

export const exportJsonLines = (table: ImportedTable): Uint8Array =>
  encoder.encode(
    `${recordsOf(table)
      .map((record) => JSON.stringify(record))
      .join("\n")}\n`
  );


const sheetCellText = (cell: unknown): string => {
  if (typeof cell === "string") return cell;
  if (typeof cell === "number" || typeof cell === "boolean") return String(cell);

  return cell !== null && typeof cell === "object" ? JSON.stringify(cell) : "";
};

export const importXlsx = (bytes: Uint8Array): Imported => {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ImportError(NOT_XLSX_TEXT);

  let workbook: ReturnType<typeof readWorkbook>;

  try {
    workbook = readWorkbook(bytes, { type: "array" });
  } catch {
    throw new ImportError(NOT_XLSX_TEXT);
  }

  const names = uniqueColumns(workbook.SheetNames.slice(0, MAX_TABLES));
  const tables = names.flatMap((name, index) => {
    const sheet = workbook.Sheets[workbook.SheetNames[index]];
    const matrix = utils.sheet_to_json<unknown[]>(sheet, {
      blankrows: false,
      defval: null,
      header: 1,
      raw: false,
    });
    const records = matrix.map((row) => row.map(sheetCellText));

    return records.length === 0 ? [] : [tableOfRecords(name, records, hasHeader(records))];
  });

  if (tables.length === 0) throw new ImportError(EMPTY_FILE_TEXT);

  return { shape: { kind: "xlsx" }, tables };
};

export const exportXlsx = (tables: readonly ImportedTable[]): Uint8Array => {
  const workbook = utils.book_new();

  tables.forEach((table) => {
    const sheet = utils.aoa_to_sheet([
      table.columns,
      ...table.rows.map((row) => row.map((cell) => cell ?? "")),
    ]);

    utils.book_append_sheet(workbook, sheet, table.name.slice(0, 31));
  });

  return new Uint8Array(writeWorkbook(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer);
};


export const importTables = (bytes: Uint8Array, kind: Exclude<SourceKind, "sqlite">): Imported => {
  switch (kind) {
    case "csv":
    case "tsv":
      return importDelimited(bytes, kind);
    case "json":
      return importJson(bytes);
    case "jsonl":
      return importJsonLines(bytes);
    default:
      return importXlsx(bytes);
  }
};

export const exportTables = (tables: readonly ImportedTable[], shape: Shape): Uint8Array => {
  switch (shape.kind) {
    case "csv":
    case "tsv":
      return exportDelimited(tables[0], shape);
    case "json":
      return exportJson(tables, shape);
    case "jsonl":
      return exportJsonLines(tables[0]);
    default:
      return exportXlsx(tables);
  }
};

const LINES_LOOKED_AT = 20;

const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .slice(0, LINES_LOOKED_AT);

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
        field.trim() !== "" && /^"?[\w .()%#/-]{1,40}"?$/.test(field.trim())
    );

const isRecordValue = (value: unknown): boolean =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isWorkbookZip = (bytes: Uint8Array): boolean => {
  if (bytes.length < 30 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;

  const nameLength = bytes[26] + bytes[27] * 256;
  const entry = textOf(bytes.subarray(30, 30 + Math.min(nameLength, 64)));

  return (
    entry === "[Content_Types].xml" ||
    entry.startsWith("xl/") ||
    entry.startsWith("_rels/") ||
    entry.startsWith("docProps/")
  );
};

const jsonKindOf = (text: string): SourceKind | undefined => {
  try {
    const root: unknown = JSON.parse(text);

    if (Array.isArray(root)) {
      return root.length > 0 && root.every(isRecordValue) ? "json" : undefined;
    }
    if (isRecordValue(root)) {
      return Object.values(root as Record<string, unknown>).some(
        (value) =>
          Array.isArray(value) && value.length > 0 && value.every(isRecordValue)
      )
        ? "json"
        : undefined;
    }

    return undefined;
  } catch {
    // empty
  }

  const lines = linesOf(text);

  if (lines.length < 2 || !lines.every((line) => line.startsWith("{"))) {
    return undefined;
  }

  try {
    return lines.every((line) => isRecordValue(JSON.parse(line)))
      ? "jsonl"
      : undefined;
  } catch {
    return undefined;
  }
};

export const sniffKind = (bytes: Uint8Array, name: string): SourceKind | undefined => {
  if (bytes.length >= 16 && textOf(bytes.subarray(0, 15)) === "SQLite format 3") return "sqlite";
  if (isWorkbookZip(bytes)) return "xlsx";

  const named = kindOfName(name);

  if (named) return named;

  const text = textOf(bytes);
  const head = text.trimStart();

  if (head.startsWith("[") || head.startsWith("{")) return jsonKindOf(head);

  const lines = linesOf(head);

  if (agreeOn(lines, "\t")) return "tsv";
  if (lines.length >= 3 && agreeOn(lines, ",") && looksLikeHeader(lines[0], ",")) {
    return "csv";
  }

  return undefined;
};
