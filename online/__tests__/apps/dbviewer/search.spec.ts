/**
 * @jest-environment node
 */
import { OpenDatabase } from "apps/dbviewer/database";
import {
  bm25,
  COLUMN_SEPARATOR,
  MARK_END,
  MARK_START,
  matchedColumn,
  normalizeToken,
  parseQuery,
  SearchIndex,
  snippetParts,
} from "apps/dbviewer/search";
import { loadEngine } from "apps/dbviewer/sqlite";


const LIMITS = { characters: 64 * 1024 * 1024, rowsPerTable: 0 };
const DOCS = [
  "Apple pie · A pie of apples and cream",
  "Cheese · Cream cheese on toast",
  "Three apples · apple apple apple",
];
const NOTE = "Cream of the crop";

const fixture = async (): Promise<OpenDatabase> => {
  const SQL = await loadEngine();
  const db = new SQL.Database();

  db.run("CREATE TABLE docs (title TEXT, body TEXT, n INTEGER)");
  db.run(
    "INSERT INTO docs VALUES ('Apple pie', 'A pie of apples and cream', 1), ('Cheese', 'Cream cheese on toast', 2), ('Three apples', 'apple apple apple', 3)"
  );
  db.run("CREATE TABLE notes (text)");
  db.run("INSERT INTO notes VALUES ('Cream of the crop'), (NULL)");
  db.run("CREATE TABLE numbers (n INTEGER)");
  db.run("INSERT INTO numbers VALUES (1), (2)");

  const bytes = db.export();

  db.close();

  return OpenDatabase.open(bytes, "sqlite");
};

const matchinfo = (hits: number, docs: number, length = 10): Uint32Array =>
  Uint32Array.from([1, 1, 100, 10, length, hits, hits * docs, docs]);

const ridsOf = (index: SearchIndex, match: string, table?: string): number[] =>
  index.query(match, 10, 0, table).map(({ rid }) => rid);

describe("the query language", () => {
  it("turns words, phrases, exclusions and filters into FTS4's syntax", () => {
    expect(parseQuery("Apple pie", true)).toStrictEqual({
      match: "apple AND pie*",
      sources: [],
      tables: [],
      words: ["apple", "pie"],
    });
    expect(
      parseQuery('"new york" -tax table:Sales source:Books', false)
    ).toStrictEqual({
      match: '("new york") NOT tax',
      sources: ["books"],
      tables: ["sales"],
      words: ["new", "york"],
    });
    expect(parseQuery("-tax", true).match).toBeUndefined();
    expect(parseQuery("e-mail", false).match).toBe('"e mail"');
    expect(parseQuery("  ", true)).toStrictEqual({
      sources: [],
      tables: [],
      words: [],
    });
  });

  it("folds case and diacritics as the tokenizer does", () => {
    expect(normalizeToken("Crème Brûlée!")).toBe("creme brulee");
    expect(normalizeToken("naïve_café")).toBe("naive cafe");
    expect(parseQuery("Crème", false).match).toBe("creme");
  });

  it("scores BM25 from matchinfo", () => {
    expect(bm25(matchinfo(0, 1))).toBe(0);
    expect(bm25(matchinfo(3, 5))).toBeGreaterThan(bm25(matchinfo(1, 5)));
    expect(bm25(matchinfo(1, 2))).toBeGreaterThan(bm25(matchinfo(1, 50)));
    expect(bm25(matchinfo(1, 5, 5))).toBeGreaterThan(bm25(matchinfo(1, 5, 40)));
    expect(bm25(new Uint32Array(0))).toBe(0);
  });

  it("splits a snippet into plain text and marked matches", () => {
    expect(snippetParts(`a ${MARK_START}b${MARK_END} c`)).toStrictEqual([
      { marked: false, text: "a " },
      { marked: true, text: "b" },
      { marked: false, text: " c" },
    ]);
    expect(snippetParts("")).toStrictEqual([]);
  });

  it("finds the column that holds a word", () => {
    const row = { body: "A pie of apples", n: 1, title: "Apple pie" };

    expect(matchedColumn(row, ["title", "body"], ["pie"])).toBe("title");
    expect(matchedColumn(row, ["body", "title"], ["apples"])).toBe("body");
    expect(matchedColumn(row, ["title", "body", "n"], ["1"])).toBeUndefined();
  });
});

describe("the index of a database", () => {
  let open: OpenDatabase;
  let index: SearchIndex;

  beforeEach(async () => {
    open = await fixture();
    index = new SearchIndex(open, LIMITS);
  });

  afterEach(() => {
    open.close();
  });

  it("indexes every table's text columns, with progress, and counts the characters", async () => {
    const seen: number[] = [];

    expect(index.isStale()).toBe(true);

    const info = await index.build(({ done }) => seen.push(done));

    expect(info).toStrictEqual({
      characters: [...DOCS, NOTE].join("").length,
      indexedRows: 5,
      partial: false,
      tables: [
        { indexed: 3, name: "docs", rows: 3 },
        { indexed: 2, name: "notes", rows: 2 },
      ],
      totalRows: 5,
    });
    expect(seen.at(-1)).toBe(5);
    expect(index.isStale()).toBe(false);
    expect(COLUMN_SEPARATOR).toBe(" · ");
  });

  it("ranks the rows with more of the words first, and marks the snippet", async () => {
    await index.build();

    const hits = index.query("apple", 10, 0);

    expect(hits.map(({ rid, tbl }) => `${tbl}:${rid}`)).toStrictEqual([
      "docs:3",
      "docs:1",
    ]);
    expect(hits[0].rank).toBeGreaterThan(hits[1].rank);
    expect(hits[1].snippet).toBe(
      `${MARK_START}Apple${MARK_END} pie · A pie of apples and cream`
    );
    expect(index.count("apple")).toBe(2);
  });

  it("filters by table, pages, and keeps to phrases and exclusions", async () => {
    await index.build();

    expect(index.count("cream")).toBe(3);
    expect(index.count("cream", "notes")).toBe(1);
    expect(index.query("cream", 1, 1)).toHaveLength(1);
    expect(
      ridsOf(index, parseQuery("apple -cream", false).match ?? "")
    ).toStrictEqual([3]);
    expect(index.count('"cream cheese"')).toBe(1);
  });

  it("finds text with diacritics from a query without them, and the other way", async () => {
    open.run("INSERT INTO notes VALUES ('Crème brûlée')");
    await index.build();

    expect(index.count("creme")).toBe(1);
    expect(index.count(parseQuery("brûlée", false).match ?? "")).toBe(1);
    expect(index.count("crème")).toBe(1);
  });

  it("keeps to the row limit, and says the index is partial", async () => {
    const limited = new SearchIndex(open, { ...LIMITS, rowsPerTable: 2 });
    const info = await limited.build();

    expect(info.tables).toStrictEqual([
      { indexed: 2, name: "docs", rows: 3 },
      { indexed: 2, name: "notes", rows: 2 },
    ]);
    expect(info.indexedRows).toBe(4);
    expect(info.partial).toBe(true);
    expect(limited.count("apple")).toBe(1);
  });

  it("keeps to the character limit, leaving the tables after it out", async () => {
    const limited = new SearchIndex(open, { ...LIMITS, characters: 10 });
    const info = await limited.build();

    expect(info.tables).toStrictEqual([
      { indexed: 3, name: "docs", rows: 3 },
      { indexed: 0, name: "notes", rows: 2 },
    ]);
    expect(info.partial).toBe(true);
    expect(limited.count("crop")).toBe(0);
  });

  it("stops when asked, and leaves the tables after as not indexed", async () => {
    const controller = new AbortController();
    const info = await index.build(() => controller.abort(), controller.signal);

    expect(info.tables).toStrictEqual([
      { indexed: 3, name: "docs", rows: 3 },
      { indexed: 0, name: "notes", rows: 2 },
    ]);
    expect(info.partial).toBe(true);

    const before = new AbortController();

    before.abort();

    const nothing = await new SearchIndex(open, LIMITS).build(
      undefined,
      before.signal
    );

    expect(nothing.indexedRows).toBe(0);
    expect(nothing.totalRows).toBe(5);
  });

  it("indexes a table again after it changed", async () => {
    await index.build();
    open.run("UPDATE docs SET body = 'banana split' WHERE rowid = 3");
    index.reindexTable("docs");

    expect(index.count("banana")).toBe(1);
    expect(index.count("apple")).toBe(1);
    expect(index.info.characters).toBe(
      Number(open.select("SELECT SUM(length(text)) FROM temp.dv_search")[0][0])
    );
    expect(index.info.indexedRows).toBe(5);
  });

  it("forgets a table that is gone", async () => {
    await index.build();
    open.run("DROP TABLE notes");
    index.reindexTable("notes");

    expect(index.count("crop")).toBe(0);
    expect(index.info.tables.map(({ name }) => name)).toStrictEqual(["docs"]);
    expect(index.info.totalRows).toBe(3);
  });

  it("is stale once the database was exported, and starts afresh", async () => {
    await index.build();
    open.export();

    expect(index.isStale()).toBe(true);
    expect(index.count("apple")).toBe(0);

    await index.build();

    expect(index.count("apple")).toBe(2);
    expect(index.isStale()).toBe(false);
  });
});
