import { basename } from "path";
import {
  type BindParams,
  type Database,
  type SqlJsStatic,
  type SqlValue,
} from "sql.js";
import {
  ANT_INDEX_FORMAT,
  type FileKind,
  namePassage,
} from "utils/assistant/extract";
import { bm25, matchinfoOf } from "utils/assistant/fts";


export const INDEX_VERSION = "2";
const RANK_FUNCTION = "ant_rank";

const SCHEMA = `
PRAGMA auto_vacuum = FULL;
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE files (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  size INTEGER NOT NULL,
  mtime INTEGER NOT NULL,
  indexedAt INTEGER NOT NULL,
  passages INTEGER NOT NULL
);
CREATE TABLE passages (
  id INTEGER PRIMARY KEY,
  fileId INTEGER NOT NULL,
  ord INTEGER NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX passages_of_file ON passages (fileId, ord);
CREATE VIRTUAL TABLE passages_fts USING fts4(content="passages", text, tokenize=unicode61 "remove_diacritics=2");
INSERT INTO meta VALUES ('format', '${ANT_INDEX_FORMAT}'), ('version', '${INDEX_VERSION}');
`;

export type IndexedFile = {
  kind: FileKind;
  mtime: number;
  path: string;
  size: number;
};

export type KnownFile = Pick<IndexedFile, "mtime" | "path" | "size">;

export type IndexCounts = { bytes: number; files: number; passages: number };

export type PassageHit = {
  ord: number;
  path: string;
  rank: number;
  text: string;
};

const AT_OR_UNDER = "path = ? OR (path >= ? AND path < ?)";

const FILE_AT_OR_UNDER = "f.path = ? OR (f.path >= ? AND f.path < ?)";

const atOrUnder = (path: string): string[] => [path, `${path}/`, `${path}0`];

export class AntIndexDb {
  private db: Database;

  private readonly SQL: SqlJsStatic;

  private constructor(SQL: SqlJsStatic, db: Database) {
    this.SQL = SQL;
    this.db = db;
    this.registerRank();
  }

  public static create(SQL: SqlJsStatic): AntIndexDb {
    const db = new SQL.Database();

    db.exec(SCHEMA);

    return new AntIndexDb(SQL, db);
  }

  public static load(
    SQL: SqlJsStatic,
    bytes: Uint8Array
  ): AntIndexDb | undefined {
    let db: Database | undefined;

    try {
      const open = new SQL.Database(bytes);

      db = open;

      const meta = new Map(
        (open.exec("SELECT key, value FROM meta")[0]?.values ?? []).map(
          ([key, value]) => [key, value]
        )
      );

      open.exec(
        "SELECT count(*) FROM files; SELECT count(*) FROM passages; SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'a'"
      );

      if (
        meta.get("format") === ANT_INDEX_FORMAT &&
        meta.get("version") === INDEX_VERSION
      ) {
        return new AntIndexDb(SQL, open);
      }
    } catch {
      // empty
    }

    db?.close();

    return undefined;
  }

  private registerRank(): void {
    this.db.create_function(RANK_FUNCTION, (blob: SqlValue) =>
      bm25(matchinfoOf(blob))
    );
  }

  private all(sql: string, params?: BindParams): SqlValue[][] {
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

  private count(sql: string): number {
    return Number(this.all(sql)[0]?.[0] ?? 0);
  }

  private transaction<T>(change: () => T): T {
    this.db.run("BEGIN");

    try {
      const result = change();

      this.db.run("COMMIT");

      return result;
    } catch (error) {
      this.db.run("ROLLBACK");
      throw error;
    }
  }

  private idsAtOrUnder(path: string): number[] {
    return this.all(
      `SELECT id FROM files WHERE ${AT_OR_UNDER}`,
      atOrUnder(path)
    ).map(([id]) => Number(id));
  }

  private deletePassagesOf(fileIds: readonly number[]): void {
    fileIds.forEach((id) => {
      this.db.run(
        "DELETE FROM passages_fts WHERE docid IN (SELECT id FROM passages WHERE fileId = ?)",
        [id]
      );
      this.db.run("DELETE FROM passages WHERE fileId = ?", [id]);
    });
  }

  private deleteFiles(fileIds: readonly number[]): void {
    this.deletePassagesOf(fileIds);
    fileIds.forEach((id) =>
      this.db.run("DELETE FROM files WHERE id = ?", [id])
    );
  }

  public put(
    file: IndexedFile,
    passages: readonly string[],
    indexedAt: number
  ): void {
    this.transaction(() => {
      const [existing] = this.all("SELECT id FROM files WHERE path = ?", [
        file.path,
      ]);
      const values = [
        basename(file.path),
        file.kind,
        file.size,
        file.mtime,
        indexedAt,
        passages.length,
      ];
      let id: number;

      if (existing) {
        id = Number(existing[0]);
        this.deletePassagesOf([id]);
        this.db.run(
          "UPDATE files SET name = ?, kind = ?, size = ?, mtime = ?, indexedAt = ?, passages = ? WHERE id = ?",
          [...values, id]
        );
      } else {
        this.db.run(
          "INSERT INTO files (path, name, kind, size, mtime, indexedAt, passages) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [file.path, ...values]
        );
        id = this.count("SELECT last_insert_rowid()");
      }

      const passage = this.db.prepare(
        "INSERT INTO passages (fileId, ord, text) VALUES (?, ?, ?)"
      );
      const search = this.db.prepare(
        "INSERT INTO passages_fts (docid, text) VALUES (last_insert_rowid(), ?)"
      );

      try {
        passages.forEach((text, ord) => {
          passage.run([id, ord, text]);
          search.run([text]);
        });
      } finally {
        passage.free();
        search.free();
      }
    });
  }

  public remove(path: string): number {
    return this.transaction(() => {
      const ids = this.idsAtOrUnder(path);

      this.deleteFiles(ids);

      return ids.length;
    });
  }

  public move(from: string, to: string): number {
    if (from === to) return 0;

    return this.transaction(() => {
      const moving = this.all(
        `SELECT id, path, kind, size, mtime FROM files WHERE ${AT_OR_UNDER}`,
        atOrUnder(from)
      );
      const movingIds = new Set(moving.map(([id]) => Number(id)));

      this.deleteFiles(
        this.idsAtOrUnder(to).filter((id) => !movingIds.has(id))
      );

      moving.forEach(([id, path, kind, size, mtime]) => {
        const newPath = `${to}${String(path).slice(from.length)}`;
        const name = namePassage(
          { mtime: Number(mtime), path: newPath, size: Number(size) },
          String(kind) as FileKind
        );
        const [first] = this.all(
          "SELECT id FROM passages WHERE fileId = ? AND ord = 0",
          [id]
        );

        this.db.run("UPDATE files SET path = ?, name = ? WHERE id = ?", [
          newPath,
          basename(newPath),
          id,
        ]);

        if (first) {
          const [passageId] = first;

          this.db.run("DELETE FROM passages_fts WHERE docid = ?", [passageId]);
          this.db.run("UPDATE passages SET text = ? WHERE id = ?", [
            name,
            passageId,
          ]);
          this.db.run("INSERT INTO passages_fts (docid, text) VALUES (?, ?)", [
            passageId,
            name,
          ]);
        }
      });

      return moving.length;
    });
  }

  public search(match: string, limit: number, within?: string): PassageHit[] {
    try {
      return this.all(
        `SELECT f.path, p.ord, p.text, ${RANK_FUNCTION}(matchinfo(passages_fts, 'pcnalx')) AS rank FROM passages_fts JOIN passages p ON p.id = passages_fts.docid JOIN files f ON f.id = p.fileId WHERE passages_fts MATCH ?${
          within === undefined ? "" : ` AND (${FILE_AT_OR_UNDER})`
        } ORDER BY rank DESC, p.id LIMIT ?`,
        [match, ...(within === undefined ? [] : atOrUnder(within)), limit]
      ).map(([path, ord, text, rank]) => ({
        ord: Number(ord),
        path: String(path),
        rank: Number(rank),
        text: String(text),
      }));
    } catch {
      return [];
    }
  }

  public firstPassages(within: string, limit: number): PassageHit[] {
    return this.all(
      `SELECT f.path, p.ord, p.text FROM passages p JOIN files f ON f.id = p.fileId WHERE ${FILE_AT_OR_UNDER} ORDER BY p.ord, f.path LIMIT ?`,
      [...atOrUnder(within), limit]
    ).map(([path, ord, text]) => ({
      ord: Number(ord),
      path: String(path),
      rank: 0,
      text: String(text),
    }));
  }

  public known(): KnownFile[] {
    return this.all("SELECT path, size, mtime FROM files ORDER BY path").map(
      ([path, size, mtime]) => ({
        mtime: Number(mtime),
        path: String(path),
        size: Number(size),
      })
    );
  }

  public passagesOf(path: string): string[] {
    return this.all(
      "SELECT p.text FROM passages p JOIN files f ON f.id = p.fileId WHERE f.path = ? ORDER BY p.ord",
      [path]
    ).map(([text]) => String(text));
  }

  public counts(): IndexCounts {
    return {
      bytes: this.count("PRAGMA page_count") * this.count("PRAGMA page_size"),
      files: this.count("SELECT count(*) FROM files"),
      passages: this.count("SELECT count(*) FROM passages"),
    };
  }

  public optimize(): void {
    this.db.run("INSERT INTO passages_fts (passages_fts) VALUES ('optimize')");
  }

  public exportBytes(): Uint8Array {
    const bytes = this.db.export();

    this.registerRank();

    return bytes;
  }

  public clear(): void {
    this.db.close();
    this.db = new this.SQL.Database();
    this.db.exec(SCHEMA);
    this.registerRank();
  }

  public close(): void {
    this.db.close();
  }
}
