/* eslint-disable unicorn/no-null */
import { type Database as SqlDatabase, type SqlValue } from "sql.js";
import { type SourceKind } from "apps/dbviewer/kinds";
import { loadEngine } from "apps/dbviewer/sqlite";
import {
  type Cell,
  exportTables,
  type ImportedTable,
  importTables,
  type Shape,
} from "apps/dbviewer/tables";


export type ColumnInfo = {
  name: string;
  notNull: boolean;
  primaryKey: boolean;
  type: string;
};

export type TableInfo = {
  columns: ColumnInfo[];
  kind: "table" | "view";
  name: string;
  rowCount: number;
  rowid: boolean;
};

export type RowKey = number | Readonly<Record<string, SqlValue>>;

export type Order = { column: string; direction: "asc" | "desc" };

export type RowsQuery = {
  filter?: string;
  limit: number;
  offset: number;
  order?: Order;
  table: string;
};

export type RowsPage = {
  columns: string[];
  keys?: RowKey[];
  rows: SqlValue[][];
  total: number;
};

export type RunResult = {
  changed: number;
  columns: string[];
  ms: number;
  rows: SqlValue[][];
  statements: number;
};

export type SchemaEntry = { kind: string; name: string; sql: string };

export const VIEW_READ_ONLY_TEXT = "A view cannot be edited: edit its tables.";
export const NOT_A_DATABASE_TEXT =
  "The file is not a SQLite database DBViewer reads.";
export const MAX_PAGE_ROWS = 500;
const IMPORT_BATCH = 500;
const CHANGING_STATEMENT = /^\s*(?:insert|update|delete|replace|with)\b/i;
const CHANGING_WORDS = /\b(?:insert|update|delete|replace|create|drop|alter|vacuum|reindex)\b/i;

export const quoteId = (name: string): string =>
  `"${name.replaceAll('"', '""')}"`;

export const isTextType = (declared: string): boolean => {
  const type = declared.toUpperCase();

  if (type === "") return true;
  if (type.includes("BLOB")) return false;
  if (/CHAR|CLOB|TEXT/.test(type)) return true;

  return !/INT|REAL|FLOA|DOUB|NUMERIC|DECIMAL|BOOL/.test(type);
};

const cellText = (cell: SqlValue): Cell => {
  if (cell === null) return null;
  if (cell instanceof Uint8Array) return "";

  return String(cell);
};

const likePattern = (text: string): string =>
  `%${text.replaceAll("\\", String.raw`\\`).replaceAll("%", String.raw`\%`).replaceAll("_", String.raw`\_`)}%`;

export class OpenDatabase {
  public readonly db: SqlDatabase;

  public readonly kind: SourceKind;

  public readonly shape?: Shape;

  public onModified?: (modified: boolean) => void;

  private modifiedNow = false;

  public get modified(): boolean {
    return this.modifiedNow;
  }

  public set modified(value: boolean) {
    const changed = value !== this.modifiedNow;

    this.modifiedNow = value;
    if (changed) this.onModified?.(value);
  }

  public generation = 0;

  private constructor(db: SqlDatabase, kind: SourceKind, shape?: Shape) {
    this.db = db;
    this.kind = kind;
    this.shape = shape;
  }

  public static async open(bytes: Uint8Array, kind: SourceKind): Promise<OpenDatabase> {
    const SQL = await loadEngine();

    if (kind === "sqlite") {
      let db: SqlDatabase | undefined;

      try {
        db = new SQL.Database(bytes);
        db.exec("SELECT count(*) FROM sqlite_master");
      } catch {
        db?.close();
        throw new Error(NOT_A_DATABASE_TEXT);
      }

      return new OpenDatabase(db, kind);
    }

    const { shape, tables } = importTables(bytes, kind);
    const db = new SQL.Database();

    try {
      tables.forEach((table) => OpenDatabase.createImported(db, table));
    } catch (error) {
      db.close();
      throw error;
    }

    return new OpenDatabase(db, kind, shape);
  }

  private static createImported(db: SqlDatabase, table: ImportedTable): void {
    const columns = table.columns.map((column) => `${quoteId(column)} TEXT`);

    db.run(`CREATE TABLE ${quoteId(table.name)} (${columns.join(", ")})`);

    const placeholders = `(${table.columns.map(() => "?").join(", ")})`;

    db.run("BEGIN");
    try {
      for (let start = 0; start < table.rows.length; start += IMPORT_BATCH) {
        const batch = table.rows.slice(start, start + IMPORT_BATCH);
        const sql = `INSERT INTO ${quoteId(table.name)} VALUES ${batch
          .map(() => placeholders)
          .join(", ")}`;

        db.run(sql, batch.flat());
      }
      db.run("COMMIT");
    } catch (error) {
      db.run("ROLLBACK");
      throw error;
    }
  }

  public tables(): TableInfo[] {
    const entries = this.select(
      "SELECT type, name, sql FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name"
    );

    return entries.map(([type, name, sql]) => {
      const tableName = String(name);
      const columns = this.columnsOf(tableName);
      let rowCount = 0;

      try {
        rowCount = Number(this.select(`SELECT count(*) FROM ${quoteId(tableName)}`)[0]?.[0] ?? 0);
      } catch {
        // empty
      }

      return {
        columns,
        kind: type === "view" ? "view" : "table",
        name: tableName,
        rowCount,
        rowid: type === "table" && !/WITHOUT\s+ROWID/i.test(String(sql ?? "")),
      };
    });
  }

  public columnsOf(table: string): ColumnInfo[] {
    return this.select(`PRAGMA table_info(${quoteId(table)})`).map(
      ([, name, type, notNull, , primaryKey]) => ({
        name: String(name),
        notNull: Number(notNull) === 1,
        primaryKey: Number(primaryKey) > 0,
        type: String(type ?? ""),
      })
    );
  }

  public textColumns(table: string): string[] {
    return this.columnsOf(table)
      .filter(({ type }) => isTextType(type))
      .map(({ name }) => name);
  }

  public schema(): SchemaEntry[] {
    return this.select(
      "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END, name"
    ).map(([kind, name, sql]) => ({
      kind: String(kind),
      name: String(name),
      sql: String(sql),
    }));
  }

  private keyOf(table: string): { columns: string[]; kind: "pk" } | { kind: "none" } | { kind: "rowid" } {
    const info = this.tables().find(({ name }) => name === table);

    if (!info || info.kind === "view") return { kind: "none" };
    if (info.rowid) return { kind: "rowid" };

    const columns = info.columns.filter(({ primaryKey }) => primaryKey).map(({ name }) => name);

    return columns.length > 0 ? { columns, kind: "pk" } : { kind: "none" };
  }

  private whereOf(table: string, filter?: string): { params: SqlValue[]; sql: string } {
    const text = (filter ?? "").trim();

    if (!text) return { params: [], sql: "" };
    if (/^where\s/i.test(text)) return { params: [], sql: ` WHERE ${text.slice(6)}` };

    const columns = this.columnsOf(table).map(({ name }) => name);
    const clauses = columns.map((column) => `CAST(${quoteId(column)} AS TEXT) LIKE ? ESCAPE '\\'`);

    return {
      params: columns.map(() => likePattern(text)),
      sql: ` WHERE (${clauses.join(" OR ")})`,
    };
  }

  public rows({ filter, limit, offset, order, table }: RowsQuery): RowsPage {
    const key = this.keyOf(table);
    const where = this.whereOf(table, filter);
    let orderSql = key.kind === "rowid" ? " ORDER BY rowid" : "";

    if (order) {
      orderSql = ` ORDER BY ${quoteId(order.column)} ${order.direction === "desc" ? "DESC" : "ASC"}`;
    }

    const keyColumns = key.kind === "rowid" ? "rowid AS __rid, " : "";
    const sql = `SELECT ${keyColumns}* FROM ${quoteId(table)}${where.sql}${orderSql} LIMIT ? OFFSET ?`;
    const statement = this.db.prepare(sql);
    const rows: SqlValue[][] = [];
    const keys: RowKey[] = [];
    let columns: string[] = [];

    try {
      statement.bind([...where.params, Math.min(limit, MAX_PAGE_ROWS), offset]);
      columns = statement.getColumnNames();
      while (statement.step()) {
        const row = statement.get();

        if (key.kind === "rowid") {
          keys.push(Number(row[0]));
          rows.push(row.slice(1));
        } else {
          if (key.kind === "pk") {
            keys.push(
              Object.fromEntries(key.columns.map((column) => [column, row[columns.indexOf(column)]]))
            );
          }
          rows.push(row);
        }
      }
    } finally {
      statement.free();
    }

    const total = Number(
      this.select(`SELECT count(*) FROM ${quoteId(table)}${where.sql}`, where.params)[0]?.[0] ?? 0
    );

    return {
      columns: key.kind === "rowid" ? columns.slice(1) : columns,
      ...(key.kind !== "none" && { keys }),
      rows,
      total,
    };
  }

  public row(table: string, key: RowKey): Readonly<Record<string, SqlValue>> | undefined {
    const match = this.keyMatch(table, key);
    const statement = this.db.prepare(`SELECT * FROM ${quoteId(table)} WHERE ${match.sql} LIMIT 1`);

    try {
      statement.bind(match.params);

      return statement.step() ? statement.getAsObject() : undefined;
    } finally {
      statement.free();
    }
  }

  private keyMatch(table: string, key: RowKey): { params: SqlValue[]; sql: string } {
    if (typeof key === "number") return { params: [key], sql: "rowid = ?" };

    const columns = Object.keys(key);

    if (columns.length === 0) throw new Error(VIEW_READ_ONLY_TEXT);

    return {
      params: columns.map((column) => key[column]),
      sql: columns.map((column) => `${quoteId(column)} IS ?`).join(" AND "),
    };
  }

  private ensureEditable(table: string): void {
    if (this.keyOf(table).kind === "none") throw new Error(VIEW_READ_ONLY_TEXT);
  }

  public updateCell(table: string, key: RowKey, column: string, value: SqlValue): boolean {
    this.ensureEditable(table);

    const match = this.keyMatch(table, key);

    this.db.run(`UPDATE ${quoteId(table)} SET ${quoteId(column)} = ? WHERE ${match.sql}`, [
      value,
      ...match.params,
    ]);

    const changed = this.db.getRowsModified() > 0;

    if (changed) this.modified = true;

    return changed;
  }

  public insertRow(table: string, values: Readonly<Record<string, SqlValue>> = {}): RowKey {
    this.ensureEditable(table);

    const columns = Object.keys(values);
    const sql =
      columns.length === 0
        ? `INSERT INTO ${quoteId(table)} DEFAULT VALUES`
        : `INSERT INTO ${quoteId(table)} (${columns.map(quoteId).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;

    this.db.run(sql, columns.map((column) => values[column]));
    this.modified = true;

    const key = this.keyOf(table);

    if (key.kind === "pk") {
      return Object.fromEntries(key.columns.map((column) => [column, values[column] ?? null]));
    }

    return Number(this.select("SELECT last_insert_rowid()")[0]?.[0] ?? 0);
  }

  public deleteRow(table: string, key: RowKey): boolean {
    this.ensureEditable(table);

    const match = this.keyMatch(table, key);

    this.db.run(`DELETE FROM ${quoteId(table)} WHERE ${match.sql}`, match.params);

    const changed = this.db.getRowsModified() > 0;

    if (changed) this.modified = true;

    return changed;
  }

  public run(sql: string): RunResult {
    const started = Date.now();
    let changed = 0;
    let statements = 0;
    let columns: string[] = [];
    let rows: SqlValue[][] = [];

    for (const statement of this.db.iterateStatements(sql)) {
      statements += 1;
      try {
        const own = statement.getColumnNames();
        const given: SqlValue[][] = [];

        while (statement.step()) given.push(statement.get());
        if (own.length > 0) {
          columns = own;
          rows = given;
        } else if (CHANGING_STATEMENT.test(statement.getSQL())) {
          changed += this.db.getRowsModified();
        }
      } finally {
        statement.free();
      }
    }

    if (CHANGING_WORDS.test(sql)) this.modified = true;

    return { changed, columns, ms: Date.now() - started, rows, statements };
  }

  public allTables(): ImportedTable[] {
    return this.tables()
      .filter(({ kind }) => kind === "table")
      .map(({ columns, name, rowid }) => {
        const names = columns.map((column) => column.name);
        const rows = this.select(
          `SELECT ${names.map(quoteId).join(", ")} FROM ${quoteId(name)}${rowid ? " ORDER BY rowid" : ""}`
        ).map((row) => row.map(cellText));

        return { columns: names, name, rows };
      });
  }

  public export(): Uint8Array {
    if (this.kind === "sqlite" || !this.shape) {
      const bytes = this.db.export();

      this.generation += 1;

      return bytes;
    }

    return exportTables(this.allTables(), this.shape);
  }

  public select(sql: string, params: SqlValue[] = []): SqlValue[][] {
    const statement = this.db.prepare(sql);

    try {
      statement.bind(params);

      const rows: SqlValue[][] = [];

      while (statement.step()) rows.push(statement.get());

      return rows;
    } finally {
      statement.free();
    }
  }

  public close(): void {
    this.db.close();
  }
}
