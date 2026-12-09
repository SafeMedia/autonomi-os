import { type SqlValue } from "sql.js";
import { type OpenDatabase, quoteId } from "apps/dbviewer/database";


export const INDEX_TABLE = "dv_search";
export const INDEX_SLICE = 2000;
export const COLUMN_SEPARATOR = " · ";
export const MARK_START = "\u0001";
export const MARK_END = "\u0002";
export const SNIPPET_TOKENS = 24;
const K1 = 1.2;
const B = 0.75;

export type IndexLimits = {
  characters: number;
  rowsPerTable: number;
};

export type IndexProgress = { done: number; total: number };

type Indexed = { characters: number; rows: number };

export type IndexInfo = {
  characters: number;
  indexedRows: number;
  partial: boolean;
  tables: { indexed: number; name: string; rows: number }[];
  totalRows: number;
};

export type Hit = {
  rank: number;
  rid: number;
  snippet: string;
  tbl: string;
};

export type ParsedQuery = {
  match?: string;
  sources: string[];
  tables: string[];
  words: string[];
};

export const normalizeToken = (text: string): string =>
  text
    .normalize("NFD")
    .replaceAll(/\p{M}+/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const parseQuery = (text: string, prefix: boolean): ParsedQuery => {
  const parts = [...text.matchAll(/"([^"]*)"|(\S+)/g)];
  const positives: string[] = [];
  const negatives: string[] = [];
  const words: string[] = [];
  const tables: string[] = [];
  const sources: string[] = [];

  parts.forEach((part, index) => {
    const quotedText = part[1];
    const raw = part[2];
    const last = index === parts.length - 1;

    if (quotedText !== undefined) {
      const phrase = normalizeToken(quotedText);

      if (phrase) {
        positives.push(`"${phrase}"`);
        words.push(...phrase.split(" "));
      }
      return;
    }

    const filter = /^(table|source):(.+)$/i.exec(raw);

    if (filter) {
      (filter[1].toLowerCase() === "table" ? tables : sources).push(filter[2].toLowerCase());
      return;
    }

    const negative = raw.startsWith("-");
    const token = normalizeToken(negative ? raw.slice(1) : raw);

    if (!token) return;

    const terms = token.split(" ");

    if (negative) {
      negatives.push(...terms);
    } else {
      words.push(...terms);
      positives.push(
        terms.length > 1
          ? `"${token}"`
          : last && prefix
            ? `${token}*`
            : token
      );
    }
  });

  if (positives.length === 0) return { sources, tables, words };

  const wanted = positives.join(" AND ");
  const match =
    negatives.length === 0
      ? wanted
      : `(${wanted})${negatives.map((term) => ` NOT ${term}`).join("")}`;

  return { match, sources, tables, words };
};

export const bm25 = (info: Uint32Array): number => {
  const phrases = info[0];
  const columns = info[1];
  const rows = info[2];
  let score = 0;

  for (let column = 0; column < columns; column += 1) {
    const averageLength = info[3 + column];
    const length = info[3 + columns + column];

    for (let phrase = 0; phrase < phrases; phrase += 1) {
      const at = 3 + 2 * columns + 3 * (phrase * columns + column);
      const hits = info[at];
      const rowsWithHits = info[at + 2];

      if (hits > 0) {
        const idf = Math.log(1 + (rows - rowsWithHits + 0.5) / (rowsWithHits + 0.5));
        const normalized = averageLength > 0 ? length / averageLength : 1;

        score += (idf * (hits * (K1 + 1))) / (hits + K1 * (1 - B + B * normalized));
      }
    }
  }

  return score;
};

const matchinfoOf = (blob: SqlValue): Uint32Array =>
  blob instanceof Uint8Array
    ? new Uint32Array(blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength - (blob.byteLength % 4)))
    : new Uint32Array(0);

const settled = (info: IndexInfo): IndexInfo => ({
  ...info,
  indexedRows: info.tables.reduce((sum, entry) => sum + entry.indexed, 0),
  partial: info.tables.some((entry) => entry.indexed < entry.rows),
  totalRows: info.tables.reduce((sum, entry) => sum + entry.rows, 0),
});

const breathe = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

export class SearchIndex {
  public info: IndexInfo = {
    characters: 0,
    indexedRows: 0,
    partial: false,
    tables: [],
    totalRows: 0,
  };

  private readonly open: OpenDatabase;

  private readonly limits: IndexLimits;

  private generation = -1;

  public constructor(open: OpenDatabase, limits: IndexLimits) {
    this.open = open;
    this.limits = limits;
  }

  public isStale(): boolean {
    return this.generation !== this.open.generation;
  }

  private prepare(): void {
    if (!this.isStale()) return;

    this.open.db.run(`DROP TABLE IF EXISTS temp.${INDEX_TABLE}`);
    this.open.db.run(
      `CREATE VIRTUAL TABLE temp.${INDEX_TABLE} USING fts4(text, tbl, rid, notindexed=tbl, notindexed=rid, tokenize=unicode61 "remove_diacritics=2")`
    );
    this.open.db.create_function("dv_rank", (blob: SqlValue) => bm25(matchinfoOf(blob)));
    this.generation = this.open.generation;
    this.info = { characters: 0, indexedRows: 0, partial: false, tables: [], totalRows: 0 };
  }

  private indexable(): { name: string; rowCount: number }[] {
    return this.open
      .tables()
      .filter(({ kind, name }) => kind === "table" && this.open.textColumns(name).length > 0);
  }

  public async build(
    onProgress?: (progress: IndexProgress) => void,
    signal?: AbortSignal
  ): Promise<IndexInfo> {
    this.prepare();
    this.open.db.run(`DELETE FROM temp.${INDEX_TABLE}`);

    const tables = this.indexable();
    const total = tables.reduce((sum, { rowCount }) => sum + rowCount, 0);
    const info: IndexInfo = { characters: 0, indexedRows: 0, partial: false, tables: [], totalRows: total };
    let done = 0;
    const onRows = (rows: number): void => {
      done += rows;
      onProgress?.({ done, total });
    };

    for (const table of tables) {
      const added = signal?.aborted
        ? { characters: 0, rows: 0 }
        : // eslint-disable-next-line no-await-in-loop
          await this.indexTable(
            table.name,
            this.limits.characters - info.characters,
            onRows,
            signal
          );

      info.characters += added.characters;
      info.tables.push({ indexed: added.rows, name: table.name, rows: table.rowCount });
    }

    this.info = settled(info);

    return this.info;
  }

  public reindexTable(table: string): void {
    this.prepare();

    const spent = this.info.characters - this.charactersOf(table);

    this.open.db.run(`DELETE FROM temp.${INDEX_TABLE} WHERE tbl = ?`, [table]);

    const info: IndexInfo = {
      ...this.info,
      characters: spent,
      tables: this.info.tables.filter(({ name }) => name !== table),
    };
    const current = this.indexable().find(({ name }) => name === table);

    if (current) {
      const done = this.indexTableSync(table, this.limits.characters - spent);

      info.characters += done.characters;
      info.tables.push({ indexed: done.rows, name: table, rows: current.rowCount });
    }

    this.info = settled(info);
  }

  private charactersOf(table: string): number {
    return Number(
      this.open.select(`SELECT COALESCE(SUM(length(text)), 0) FROM temp.${INDEX_TABLE} WHERE tbl = ?`, [table])[0]?.[0] ?? 0
    );
  }

  private rowCap(): number {
    return this.limits.rowsPerTable > 0 ? this.limits.rowsPerTable : Number.POSITIVE_INFINITY;
  }

  private async indexTable(
    table: string,
    charactersLeft: number,
    onRows: (rows: number) => void,
    signal?: AbortSignal
  ): Promise<Indexed> {
    const columns = this.open.textColumns(table);
    const cap = this.rowCap();
    const done: Indexed = { characters: 0, rows: 0 };

    while (done.rows < cap && done.characters < charactersLeft) {
      if (signal?.aborted) break;

      const slice = Math.min(INDEX_SLICE, cap - done.rows);
      const added = this.indexSlice(table, columns, done.rows, slice);

      if (added.rows === 0) break;

      done.rows += added.rows;
      done.characters += added.characters;
      onRows(added.rows);
      // eslint-disable-next-line no-await-in-loop
      await breathe();
    }

    return done;
  }

  private indexTableSync(table: string, charactersLeft: number): Indexed {
    const columns = this.open.textColumns(table);
    const cap = this.rowCap();
    const done: Indexed = { characters: 0, rows: 0 };

    while (done.rows < cap && done.characters < charactersLeft) {
      const slice = Math.min(INDEX_SLICE, cap - done.rows);
      const added = this.indexSlice(table, columns, done.rows, slice);

      if (added.rows === 0) break;

      done.rows += added.rows;
      done.characters += added.characters;
    }

    return done;
  }

  private indexSlice(table: string, columns: string[], offset: number, limit: number): Indexed {
    const rows = this.open.select(
      `SELECT rowid, ${columns.map(quoteId).join(", ")} FROM ${quoteId(table)} ORDER BY rowid LIMIT ? OFFSET ?`,
      [limit, offset]
    );
    const added: Indexed = { characters: 0, rows: rows.length };

    if (rows.length === 0) return added;

    const statement = this.open.db.prepare(`INSERT INTO temp.${INDEX_TABLE} (text, tbl, rid) VALUES (?, ?, ?)`);

    this.open.db.run("BEGIN");
    try {
      rows.forEach(([rid, ...cells]) => {
        const text = cells
          .map((cell) => (cell === null || cell instanceof Uint8Array ? "" : String(cell)))
          .filter((cell) => cell !== "")
          .join(COLUMN_SEPARATOR);

        if (text !== "") {
          statement.run([text, table, Number(rid)]);
          added.characters += text.length;
        }
      });
      this.open.db.run("COMMIT");
    } catch (error) {
      this.open.db.run("ROLLBACK");
      throw error;
    } finally {
      statement.free();
    }

    return added;
  }

  public reindexRow(table: string, rid: number): void {
    this.prepare();
    this.open.db.run(
      `DELETE FROM temp.${INDEX_TABLE} WHERE tbl = ? AND rid = ?`,
      [table, rid]
    );

    const columns = this.open.textColumns(table);

    if (columns.length === 0) return;

    try {
      const [row] = this.open.select(
        `SELECT ${columns.map(quoteId).join(", ")} FROM ${quoteId(table)} WHERE rowid = ?`,
        [rid]
      );
      const text = (row ?? [])
        .map((cell) =>
          cell === null || cell instanceof Uint8Array ? "" : String(cell)
        )
        .filter((cell) => cell !== "")
        .join(COLUMN_SEPARATOR);

      if (text !== "") {
        this.open.db.run(
          `INSERT INTO temp.${INDEX_TABLE} (text, tbl, rid) VALUES (?, ?, ?)`,
          [text, table, rid]
        );
      }
    } catch {
      // empty
    }
  }

  public count(match: string, table?: string): number {
    this.prepare();

    return Number(
      this.open.select(
        `SELECT count(*) FROM temp.${INDEX_TABLE} WHERE ${INDEX_TABLE} MATCH ?${table ? " AND tbl = ?" : ""}`,
        table ? [match, table] : [match]
      )[0]?.[0] ?? 0
    );
  }

  public query(match: string, limit: number, offset: number, table?: string): Hit[] {
    this.prepare();

    return this.open
      .select(
        `SELECT tbl, rid, snippet(${INDEX_TABLE}, ?, ?, '…', 0, ?) AS snip, dv_rank(matchinfo(${INDEX_TABLE}, 'pcnalx')) AS rank FROM temp.${INDEX_TABLE} WHERE ${INDEX_TABLE} MATCH ?${table ? " AND tbl = ?" : ""} ORDER BY rank DESC, rid LIMIT ? OFFSET ?`,
        [MARK_START, MARK_END, SNIPPET_TOKENS, match, ...(table ? [table] : []), limit, offset]
      )
      .map(([tbl, rid, snippet, rank]) => ({
        rank: Number(rank),
        rid: Number(rid),
        snippet: String(snippet ?? ""),
        tbl: String(tbl),
      }));
  }
}

export type SnippetPart = { marked: boolean; text: string };

export const snippetParts = (snippet: string): SnippetPart[] => {
  const parts: SnippetPart[] = [];
  let rest = snippet;

  while (rest !== "") {
    const start = rest.indexOf(MARK_START);
    const end = start === -1 ? -1 : rest.indexOf(MARK_END, start + 1);

    if (end === -1) {
      parts.push({ marked: false, text: rest });
      break;
    }
    if (start > 0) parts.push({ marked: false, text: rest.slice(0, start) });
    parts.push({ marked: true, text: rest.slice(start + 1, end) });
    rest = rest.slice(end + 1);
  }

  return parts;
};

export const matchedColumn = (
  row: Readonly<Record<string, SqlValue>>,
  columns: readonly string[],
  words: readonly string[]
): string | undefined =>
  columns.find((column) => {
    const value = row[column];

    if (typeof value !== "string") return false;

    const text = normalizeToken(value);

    return words.some((word) => text.includes(word));
  });
