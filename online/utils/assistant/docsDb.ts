import {
  type BindParams,
  type Database,
  type SqlJsStatic,
  type SqlValue,
} from "sql.js";
import { bm25, matchinfoOf } from "utils/assistant/fts";


export const ANT_DOCS_FORMAT = "autonomi-os-ant-docs";
export const ANT_DOCS_VERSION = "1";
export const HELP_SOURCE = "os-help";

export type DocsOrigin = "autonomi" | "help";

export const DOCS_ORIGINS: readonly DocsOrigin[] = ["autonomi", "help"];

export type DocPassageHit = {
  file: string;
  heading: string;
  occurrence: number;
  origin: DocsOrigin;
  rank: number;
  text: string;
  title: string;
  url?: string;
};

export type DocsSummary = {
  docs: number;
  passages: number;
  snapshot?: string;
};

const RANK_FUNCTION = "ant_rank";

const ORIGIN_CONDITION: Readonly<Record<DocsOrigin, string>> = {
  autonomi: "d.source <> ?",
  help: "d.source = ?",
};

export class AntDocsDb {
  private readonly db: Database;

  private constructor(db: Database) {
    this.db = db;
    this.db.create_function(RANK_FUNCTION, (blob: SqlValue) =>
      bm25(matchinfoOf(blob))
    );
  }

  public static load(
    SQL: SqlJsStatic,
    bytes: Uint8Array
  ): AntDocsDb | undefined {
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
        "SELECT count(*) FROM docs; SELECT count(*) FROM passages; SELECT count(*) FROM passages_fts WHERE passages_fts MATCH 'a'"
      );

      if (
        meta.get("format") === ANT_DOCS_FORMAT &&
        meta.get("version") === ANT_DOCS_VERSION
      ) {
        open.exec("PRAGMA query_only = ON");

        return new AntDocsDb(open);
      }
    } catch {
      // empty
    }

    db?.close();

    return undefined;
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

  public search(
    match: string,
    limit: number,
    origins: readonly DocsOrigin[] = DOCS_ORIGINS
  ): DocPassageHit[] {
    try {
      return DOCS_ORIGINS.filter((origin) => origins.includes(origin))
        .flatMap((origin) =>
          this.all(
            `SELECT d.title, d.url, d.file, p.heading, p.occurrence, p.text, ${RANK_FUNCTION}(matchinfo(passages_fts, 'pcnalx')) AS rank FROM passages_fts JOIN passages p ON p.id = passages_fts.docid JOIN docs d ON d.id = p.docId WHERE passages_fts MATCH ? AND ${ORIGIN_CONDITION[origin]} ORDER BY rank DESC, p.id LIMIT ?`,
            [match, HELP_SOURCE, limit]
          ).map(
            ([title, url, file, heading, occurrence, text, rank]) =>
              ({
                file: String(file),
                heading: String(heading),
                occurrence: Number(occurrence),
                origin,
                rank: Number(rank),
                text: String(text),
                title: String(title),
                ...(typeof url === "string" && url && { url }),
              }) satisfies DocPassageHit
          )
        )
        .sort((a, b) => b.rank - a.rank);
    } catch {
      return [];
    }
  }

  public summary(): DocsSummary {
    const meta = new Map(
      this.all("SELECT key, value FROM meta").map(([key, value]) => [
        String(key),
        String(value),
      ])
    );
    const snapshot = meta.get("snapshot");

    return {
      docs: Number(this.all("SELECT count(*) FROM docs")[0]?.[0] ?? 0),
      passages: Number(this.all("SELECT count(*) FROM passages")[0]?.[0] ?? 0),
      ...(snapshot && { snapshot }),
    };
  }

  public close(): void {
    this.db.close();
  }
}
