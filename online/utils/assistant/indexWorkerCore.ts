import { type SqlJsStatic } from "sql.js";
import {
  AntDocsDb,
  type DocPassageHit,
  type DocsOrigin,
  type DocsSummary,
} from "utils/assistant/docsDb";
import {
  extractPassages,
  type FileContent,
  type FileFacts,
} from "utils/assistant/extract";
import {
  AntIndexDb,
  type IndexCounts,
  type KnownFile,
  type PassageHit,
} from "utils/assistant/indexDb";


export type IndexRequest =
  | { bytes: Uint8Array; id: number; type: "docsOpen"; wasmUrl?: string }
  | { bytes?: Uint8Array; id: number; type: "open"; wasmUrl?: string }
  | {
      content: FileContent;
      facts: FileFacts;
      id: number;
      indexedAt: number;
      type: "index";
    }
  | { from: string; id: number; to: string; type: "move" }
  | {
      id: number;
      limit: number;
      match: string;
      origins: DocsOrigin[];
      type: "docsSearch";
    }
  | {
      id: number;
      limit: number;
      match: string;
      type: "search";
      within?: string;
    }
  | { id: number; limit: number; type: "first"; within: string }
  | { id: number; path: string; type: "remove" }
  | { id: number; type: "clear" }
  | { id: number; type: "counts" }
  | { id: number; type: "export" }
  | { id: number; type: "known" }
  | { id: number; type: "optimize" };

export type IndexResults = {
  clear: IndexCounts;
  counts: IndexCounts;
  docsOpen: DocsSummary;
  docsSearch: DocPassageHit[];
  export: Uint8Array;
  first: PassageHit[];
  index: IndexCounts;
  known: KnownFile[];
  move: IndexCounts;
  open: IndexCounts & { loaded: boolean };
  optimize: IndexCounts;
  remove: IndexCounts;
  search: PassageHit[];
};

export type IndexResponse =
  | { error: string; id: number; ok: false }
  | { id: number; ok: true; result: IndexResults[keyof IndexResults] };

export type SqlLoader = (wasmUrl?: string) => Promise<SqlJsStatic>;

const NOT_OPEN_TEXT = "The index is not open";
const DOCS_NOT_OPEN_TEXT = "The documentation is not open";
const NOT_DOCS_TEXT = "That is not Ant's index of the documentation";

export type IndexHandler = (request: IndexRequest) => Promise<IndexResponse>;

export const createIndexHandler = (loadSql: SqlLoader): IndexHandler => {
  let SQL: Promise<SqlJsStatic> | undefined;
  let index: AntIndexDb | undefined;
  let docs: AntDocsDb | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const opened = (): AntIndexDb => {
    if (!index) throw new Error(NOT_OPEN_TEXT);

    return index;
  };
  const engineFor = (wasmUrl?: string): Promise<SqlJsStatic> => {
    SQL ??= loadSql(wasmUrl).catch((error: unknown) => {
      SQL = undefined;
      throw error;
    });

    return SQL;
  };

  const run = async (
    request: IndexRequest
  ): Promise<IndexResults[keyof IndexResults]> => {
    switch (request.type) {
      case "docsOpen": {
        const engine = await engineFor(request.wasmUrl);
        const loaded = AntDocsDb.load(engine, request.bytes);

        if (!loaded) throw new Error(NOT_DOCS_TEXT);

        docs?.close();
        docs = loaded;

        return docs.summary();
      }
      case "docsSearch":
        if (!docs) throw new Error(DOCS_NOT_OPEN_TEXT);

        return docs.search(request.match, request.limit, request.origins);
      case "open": {
        const engine = await engineFor(request.wasmUrl);
        const loaded = request.bytes
          ? AntIndexDb.load(engine, request.bytes)
          : undefined;

        index?.close();
        index = loaded ?? AntIndexDb.create(engine);

        return { ...index.counts(), loaded: loaded !== undefined };
      }
      case "index": {
        const db = opened();
        const { kind, passages } = extractPassages(
          request.facts,
          request.content,
          await SQL
        );

        db.put(
          {
            kind,
            mtime: request.facts.mtime,
            path: request.facts.path,
            size: request.facts.size,
          },
          passages,
          request.indexedAt
        );

        return db.counts();
      }
      case "remove":
        opened().remove(request.path);

        return opened().counts();
      case "move":
        opened().move(request.from, request.to);

        return opened().counts();
      case "search":
        return opened().search(request.match, request.limit, request.within);
      case "first":
        return opened().firstPassages(request.within, request.limit);
      case "known":
        return opened().known();
      case "counts":
        return opened().counts();
      case "export":
        return opened().exportBytes();
      case "optimize":
        opened().optimize();

        return opened().counts();
      case "clear":
        opened().clear();

        return opened().counts();
      default:
        throw new Error("Unknown request");
    }
  };

  return (request) => {
    const answer = queue.then(async (): Promise<IndexResponse> => {
      try {
        return { id: request.id, ok: true, result: await run(request) };
      } catch (error) {
        return {
          error: error instanceof Error ? error.message : String(error),
          id: request.id,
          ok: false,
        };
      }
    });

    queue = answer;

    return answer;
  };
};
