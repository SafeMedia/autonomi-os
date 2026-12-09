import { basename, dirname, extname } from "path";
import { type Database, type SqlJsStatic, type SqlValue } from "sql.js";
import { antEntryName, decodeManifest } from "utils/apps/antManifest";
import {
  capText,
  cutPassages,
  MAX_FILE_TEXT_CHARS,
  tidyText,
} from "utils/assistant/fts";
import { HOME } from "utils/constants";
import { formatStorageSize } from "utils/storageSize";


export const MAX_INDEXED_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TEXT_BYTES = 8 * 1024 * 1024;
export const MAX_PDF_PAGES = 200;
export const MAX_TABLE_ROWS = 200;
const MAX_VALUE_CHARS = 300;
const MAX_JSON_DEPTH = 32;
export const ANT_INDEX_FORMAT = "autonomi-os-ant-index";

export type FileKind =
  | "ant"
  | "archive"
  | "code"
  | "csv"
  | "database"
  | "html"
  | "json"
  | "jsonl"
  | "other"
  | "pdf"
  | "picture"
  | "sound"
  | "text"
  | "tsv"
  | "video"
  | "xml";

const KINDS: Readonly<Record<string, FileKind>> = {
  ".7z": "archive",
  ".aac": "sound",
  ".ant": "ant",
  ".avi": "video",
  ".avif": "picture",
  ".bmp": "picture",
  ".bz2": "archive",
  ".c": "code",
  ".cpp": "code",
  ".css": "code",
  ".csv": "csv",
  ".db": "database",
  ".flac": "sound",
  ".gif": "picture",
  ".go": "code",
  ".gz": "archive",
  ".h": "code",
  ".heic": "picture",
  ".htm": "html",
  ".html": "html",
  ".ico": "picture",
  ".ini": "text",
  ".iso": "archive",
  ".java": "code",
  ".jpeg": "picture",
  ".jpg": "picture",
  ".js": "code",
  ".json": "json",
  ".jsonl": "jsonl",
  ".jsx": "code",
  ".jxl": "picture",
  ".log": "text",
  ".m4a": "sound",
  ".m4v": "video",
  ".markdown": "text",
  ".md": "text",
  ".mid": "sound",
  ".midi": "sound",
  ".mjs": "code",
  ".mkv": "video",
  ".mov": "video",
  ".mp3": "sound",
  ".mp4": "video",
  ".oga": "sound",
  ".ogg": "sound",
  ".ogv": "video",
  ".opus": "sound",
  ".pdf": "pdf",
  ".png": "picture",
  ".py": "code",
  ".rar": "archive",
  ".rs": "code",
  ".sh": "code",
  ".sql": "code",
  ".sqlite": "database",
  ".svg": "picture",
  ".tar": "archive",
  ".tgz": "archive",
  ".tif": "picture",
  ".tiff": "picture",
  ".toml": "text",
  ".ts": "code",
  ".tsv": "tsv",
  ".tsx": "code",
  ".txt": "text",
  ".wav": "sound",
  ".webm": "video",
  ".webp": "picture",
  ".xml": "xml",
  ".xz": "archive",
  ".yaml": "text",
  ".yml": "text",
  ".zip": "archive",
};

const KIND_WORDS: Readonly<Record<FileKind, string>> = {
  ant: "Autonomi file",
  archive: "archive (zip)",
  code: "code",
  csv: "table",
  database: "database",
  html: "web page",
  json: "JSON",
  jsonl: "JSON lines",
  other: "file",
  pdf: "PDF",
  picture: "picture (photo, image)",
  sound: "sound (audio, music, song)",
  text: "text",
  tsv: "table",
  video: "video (film, movie, clip)",
  xml: "XML",
};

const READ_KINDS: ReadonlySet<FileKind> = new Set([
  "ant",
  "code",
  "csv",
  "database",
  "html",
  "json",
  "jsonl",
  "pdf",
  "text",
  "tsv",
  "xml",
]);

export const kindOf = (path: string): FileKind =>
  KINDS[extname(path).toLowerCase()] ?? "other";

export const isReadKind = (kind: FileKind): boolean => READ_KINDS.has(kind);

export type FileFacts = {
  mtime: number;
  nameOnly?: boolean;
  path: string;
  size: number;
};

export type FileContent =
  | { bytes: Uint8Array; type: "bytes" }
  | { pages: string[]; type: "pages" }
  | { type: "none" };

export const folderOf = (path: string): string => {
  const folder = dirname(path);

  return folder.startsWith(`${HOME}/`) ? folder.slice(HOME.length + 1) : folder;
};

const dayOf = (time: number): string => {
  const date = new Date(time);

  return Number.isFinite(date.getTime()) && time > 0
    ? date.toISOString().slice(0, 10)
    : "";
};

export const namePassage = (
  { mtime, path, size }: Pick<FileFacts, "mtime" | "path" | "size">,
  kind: FileKind
): string =>
  [
    basename(path),
    folderOf(path),
    KIND_WORDS[kind],
    formatStorageSize(size),
    dayOf(mtime),
  ]
    .filter(Boolean)
    .join(" · ");

const startsWithBytes = (
  bytes: Uint8Array,
  prefix: readonly number[]
): boolean => prefix.every((byte, index) => bytes[index] === byte);

// eslint-disable-next-line no-control-regex -- control characters are what it looks for
const BINARY_CHARACTERS = /[\u0000-\u0008\u000E-\u001F\u007F]/g;
const SNIFF_CHARS = 64 * 1024;

const looksLikeText = (text: string): boolean => {
  const sample = text.slice(0, SNIFF_CHARS);

  if (sample.includes("\u0000")) return false;

  const controls = sample.match(BINARY_CHARACTERS)?.length ?? 0;

  return controls <= Math.max(2, sample.length / 1000);
};

export const decodeText = (bytes: Uint8Array): string | undefined => {
  let encoding = "utf8";
  let start = 0;

  if (startsWithBytes(bytes, [0xef, 0xbb, 0xbf])) {
    start = 3;
  } else if (startsWithBytes(bytes, [0xff, 0xfe])) {
    encoding = "utf-16le";
    start = 2;
  } else if (startsWithBytes(bytes, [0xfe, 0xff])) {
    encoding = "utf-16be";
    start = 2;
  }

  const read = bytes.subarray(start, start + MAX_TEXT_BYTES);
  let text = new TextDecoder(encoding).decode(read);

  if (encoding === "utf8" && text.includes("\uFFFD")) {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(read);
    } catch {
      text = new TextDecoder("windows-1252").decode(read);
    }
  }

  return looksLikeText(text) ? text : undefined;
};

const LATIN1_ENTITIES =
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(
    " "
  );

const ENTITIES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    LATIN1_ENTITIES.map((name, index) => [
      name,
      String.fromCodePoint(160 + index),
    ])
  ),
  amp: "&",
  apos: "'",
  bull: "•",
  euro: "€",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  rsquo: "’",
  trade: "™",
};

export const decodeEntities = (text: string): string =>
  text.replaceAll(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z][\da-z]{1,30}));/gi,
    (whole, decimal?: string, hex?: string, name?: string) => {
      if (name !== undefined) {
        return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
      }

      const code =
        decimal === undefined
          ? Number.parseInt(hex ?? "", 16)
          : Number(decimal);

      return code > 0 &&
        code <= 0x10_ff_ff &&
        (code < 0xd8_00 || code > 0xdf_ff)
        ? String.fromCodePoint(code)
        : whole;
    }
  );

const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "br",
  "caption",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "td",
  "th",
  "title",
  "tr",
  "ul",
]);

export const htmlToText = (html: string): string =>
  decodeEntities(
    html
      .replaceAll(/<!--[\s\S]*?-->/g, " ")
      .replaceAll(
        /<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
        " "
      )
      .replaceAll(/<\/?([a-z][\w:-]*)\b[^>]*>/gi, (_tag, name: string) =>
        BLOCK_ELEMENTS.has(name.toLowerCase()) ? "\n" : " "
      )
      .replaceAll(/<[^>]*>/g, " ")
  );

export const xmlToText = (xml: string): string =>
  decodeEntities(
    xml
      .replaceAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_section, text: string) =>
        text.replaceAll("<", "&lt;")
      )
      .replaceAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/gi, " ")
      .replaceAll(
        /<([\w:.-]+)\b[^>]*>([^<]*)<\/\1\s*>/g,
        (_element, name: string, text: string) =>
          text.trim() ? `\n${name}: ${text.trim()}\n` : "\n"
      )
      .replaceAll(/<[^>]*>/g, "\n")
  ).replaceAll(/\n\s*\n/g, "\n");

const oneLine = (value: string): string => {
  const line = value.replaceAll(/\s+/g, " ").trim();

  return line.length > MAX_VALUE_CHARS
    ? `${line.slice(0, MAX_VALUE_CHARS - 1)}…`
    : line;
};

class Lines {
  private readonly lines: string[] = [];

  private length = 0;

  public add(line: string): void {
    if (this.full()) return;

    this.lines.push(line);
    this.length += line.length + 1;
  }

  public full(): boolean {
    return this.length >= MAX_FILE_TEXT_CHARS;
  }

  public text(): string {
    return this.lines.join("\n");
  }
}

const isPlainValue = (value: unknown): value is boolean | number | string =>
  typeof value === "string" ||
  typeof value === "number" ||
  typeof value === "boolean";

const walkJson = (
  value: unknown,
  path: string,
  lines: Lines,
  depth: number
): void => {
  if (lines.full() || depth > MAX_JSON_DEPTH) return;

  if (isPlainValue(value)) {
    const text = oneLine(String(value));

    if (text) lines.add(path ? `${path}: ${text}` : text);
  } else if (Array.isArray(value)) {
    if (value.every((item) => isPlainValue(item) || item === null)) {
      const items = oneLine(value.filter(isPlainValue).map(String).join(", "));

      if (items) lines.add(path ? `${path}: ${items}` : items);
    } else {
      value.forEach((item, index) => {
        if (index > 0) lines.add("");
        walkJson(item, path, lines, depth + 1);
      });
    }
  } else if (typeof value === "object" && value !== null) {
    Object.entries(value).forEach(([key, item]) =>
      walkJson(item, path ? `${path}.${key}` : key, lines, depth + 1)
    );
  }
};

export const jsonToText = (text: string): string | undefined => {
  let value: unknown;

  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }

  const lines = new Lines();

  walkJson(value, "", lines, 0);

  return lines.text();
};

export const jsonLinesToText = (text: string): string => {
  const lines = new Lines();

  text.split(/\r?\n/).forEach((line) => {
    if (!line.trim() || lines.full()) return;

    let value: unknown;

    try {
      value = JSON.parse(line) as unknown;
    } catch {
      lines.add(line);
      lines.add("");
      return;
    }

    walkJson(value, "", lines, 0);
    lines.add("");
  });

  return lines.text();
};

export const parseDelimited = (text: string, delimiter: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let at = 0; at < text.length; at += 1) {
    const character = text[at];

    if (quoted) {
      if (character === '"' && text[at + 1] === '"') {
        field += '"';
        at += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field === "") {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[at + 1] === "\n") at += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
};

export const delimitedToText = (text: string, delimiter: string): string => {
  const [header = [], ...rows] = parseDelimited(text, delimiter);
  const columns = header.map(
    (name, index) => oneLine(name) || `column ${index + 1}`
  );
  const lines = new Lines();

  if (rows.length === 0) return header.map(oneLine).join(" · ");

  lines.add(`Columns: ${columns.join(", ")}`);
  rows.forEach((cells) => {
    const line = cells
      .map((cell, index) => {
        const value = oneLine(cell);

        return value
          ? `${columns[index] ?? `column ${index + 1}`}: ${value}`
          : "";
      })
      .filter(Boolean)
      .join(" · ");

    if (line) lines.add(line);
  });

  return lines.text();
};

const cellText = (value: SqlValue): string =>
  value === null || value instanceof Uint8Array ? "" : oneLine(String(value));

const quoteId = (name: string): string => `"${name.replaceAll('"', '""')}"`;

const rowsOf = (db: Database, sql: string): SqlValue[][] => {
  try {
    return db.exec(sql)[0]?.values ?? [];
  } catch {
    return [];
  }
};

const SHADOW_SUFFIXES = [
  "_config",
  "_content",
  "_data",
  "_docsize",
  "_idx",
  "_segdir",
  "_segments",
  "_stat",
];

export const databaseToText = (
  SQL: SqlJsStatic,
  bytes: Uint8Array
): string | undefined => {
  let db: Database | undefined;

  try {
    const open = new SQL.Database(bytes);

    db = open;

    const tables =
      open.exec(
        String.raw`SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\_%' ESCAPE '\' ORDER BY name`
      )[0]?.values ?? [];
    const virtual = tables
      .filter(([, sql]) => /^\s*create\s+virtual\s+table/i.test(String(sql)))
      .map(([name]) => String(name));
    const isShadow = (name: string): boolean =>
      virtual.some((table) =>
        SHADOW_SUFFIXES.some((suffix) => name === `${table}${suffix}`)
      );
    const own = rowsOf(
      open,
      "SELECT value FROM meta WHERE key = 'format'"
    ).some(([value]) => value === ANT_INDEX_FORMAT);

    if (own) return "";

    const lines = new Lines();

    tables
      .map(([name]) => String(name))
      .filter((name) => !isShadow(name))
      .forEach((name, index) => {
        const columns = rowsOf(open, `PRAGMA table_info(${quoteId(name)})`).map(
          ([, column]) => String(column)
        );

        if (index > 0) lines.add("");
        lines.add(`Table ${name}: ${columns.join(", ")}`);
        rowsOf(
          open,
          `SELECT * FROM ${quoteId(name)} LIMIT ${MAX_TABLE_ROWS}`
        ).forEach((cells) => {
          const line = cells
            .map((cell, at) => {
              const value = cellText(cell);

              return value
                ? `${columns[at] ?? `column ${at + 1}`}: ${value}`
                : "";
            })
            .filter(Boolean)
            .join(" · ");

          if (line) lines.add(line);
        });
      });

    return lines.text();
  } catch {
    return undefined;
  } finally {
    db?.close();
  }
};

export const antToText = (bytes: Uint8Array): string | undefined => {
  try {
    const manifest = decodeManifest(bytes);
    const lines = new Lines();

    if (manifest.name) lines.add(`Folder: ${manifest.name}`);
    manifest.entries.forEach((entry) => {
      const size =
        entry.size === undefined ? "" : formatStorageSize(Number(entry.size));
      const where =
        entry.source.kind === "public"
          ? `address ${entry.source.address}`
          : "a private file";

      lines.add(
        [antEntryName(entry) ?? "a file", size, where]
          .filter(Boolean)
          .join(" · ")
      );
    });

    return lines.text();
  } catch {
    return undefined;
  }
};

export const pdfPagesToText = (pages: readonly string[]): string =>
  pages
    .slice(0, MAX_PDF_PAGES)
    .map((page, index) => ({ number: index + 1, text: page.trim() }))
    .filter(({ text }) => text)
    .map(({ number, text }) => `Page ${number}\n${text}`)
    .join("\n\n");

const textOfBytes = (
  kind: FileKind,
  bytes: Uint8Array,
  SQL?: SqlJsStatic
): string | undefined => {
  switch (kind) {
    case "ant":
      return antToText(bytes);
    case "database":
      return SQL ? databaseToText(SQL, bytes) : undefined;
    case "code":
    case "text":
      return decodeText(bytes);
    case "csv":
    case "tsv": {
      const text = decodeText(bytes);

      return text === undefined
        ? undefined
        : delimitedToText(text, kind === "tsv" ? "\t" : ",");
    }
    case "html": {
      const text = decodeText(bytes);

      return text === undefined ? undefined : htmlToText(text);
    }
    case "json": {
      const text = decodeText(bytes);

      return text === undefined ? undefined : (jsonToText(text) ?? text);
    }
    case "jsonl": {
      const text = decodeText(bytes);

      return text === undefined ? undefined : jsonLinesToText(text);
    }
    case "xml": {
      const text = decodeText(bytes);

      return text === undefined ? undefined : xmlToText(text);
    }
    default:
      return undefined;
  }
};

export type Extracted = { kind: FileKind; passages: string[] };

export const extractPassages = (
  facts: FileFacts,
  content: FileContent,
  SQL?: SqlJsStatic
): Extracted => {
  const kind = kindOf(facts.path);
  const passages = [namePassage(facts, kind)];
  const readable =
    !facts.nameOnly && isReadKind(kind) && facts.size <= MAX_INDEXED_FILE_BYTES;
  let text: string | undefined;

  if (readable && content.type === "pages" && kind === "pdf") {
    text = pdfPagesToText(content.pages);
  } else if (readable && content.type === "bytes" && kind !== "pdf") {
    text = textOfBytes(kind, content.bytes, SQL);
  }

  if (text) passages.push(...cutPassages(capText(tidyText(text))));

  return { kind, passages };
};
