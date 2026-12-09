/**
 * @jest-environment node
 */
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseQuery, questionQuery } from "utils/assistant/fts";
import { AntIndexDb, type IndexedFile } from "utils/assistant/indexDb";


const DOCS = "/Users/Public/Documents";

let SQL: SqlJsStatic;

const file = (path: string, size = 100, mtime = 1): IndexedFile => ({
  kind: "text",
  mtime,
  path,
  size,
});

const pathsFor = (index: AntIndexDb, query: string): string[] =>
  index.search(parseQuery(query) ?? "", 10).map(({ path }) => path);

describe("the index of Ant in SQLite", () => {
  let index: AntIndexDb;

  beforeAll(async () => {
    SQL = await initSqlJs();
  });

  beforeEach(() => {
    index = AntIndexDb.create(SQL);
  });

  afterEach(() => {
    index.close();
  });

  it("keeps a file's passages in order, the name passage first, and finds them", () => {
    index.put(
      file(`${DOCS}/lisbon.md`),
      ["lisbon.md · Documents", "Tram 28 to Belém"],
      5
    );

    expect(index.passagesOf(`${DOCS}/lisbon.md`)).toStrictEqual([
      "lisbon.md · Documents",
      "Tram 28 to Belém",
    ]);
    expect(index.search("belem", 10)).toStrictEqual([
      expect.objectContaining({
        ord: 1,
        path: `${DOCS}/lisbon.md`,
        text: "Tram 28 to Belém",
      }),
    ]);
    expect(index.counts()).toMatchObject({ files: 1, passages: 2 });
  });

  it("replaces a file's passages when it is indexed again, forgetting the old words", () => {
    index.put(file(`${DOCS}/notes.txt`), ["notes.txt", "Porto wine"], 1);
    index.put(
      file(`${DOCS}/notes.txt`, 200, 2),
      ["notes.txt", "Lisbon tram"],
      2
    );

    expect(pathsFor(index, "porto")).toStrictEqual([]);
    expect(pathsFor(index, "tram")).toStrictEqual([`${DOCS}/notes.txt`]);
    expect(index.known()).toStrictEqual([
      { mtime: 2, path: `${DOCS}/notes.txt`, size: 200 },
    ]);
  });

  it("ranks by BM25: more hits, rarer words and shorter passages first", () => {
    index.put(
      file(`${DOCS}/a.txt`),
      ["a.txt", "lisbon trip once among many other words here"],
      1
    );
    index.put(file(`${DOCS}/b.txt`), ["b.txt", "lisbon lisbon lisbon trip"], 1);
    index.put(file(`${DOCS}/c.txt`), ["c.txt", "porto trip"], 1);

    expect(pathsFor(index, "lisbon")).toStrictEqual([
      `${DOCS}/b.txt`,
      `${DOCS}/a.txt`,
    ]);
    expect(
      index.search(questionQuery("lisbon trip").loose ?? "", 10)[0]?.path
    ).toBe(`${DOCS}/b.txt`);
    expect(pathsFor(index, "trip -lisbon")).toStrictEqual([`${DOCS}/c.txt`]);
  });

  it("takes out a file, or every file under a folder, and nothing beside it", () => {
    index.put(file(`${DOCS}/trips/lisbon.md`), ["x", "lisbon"], 1);
    index.put(file(`${DOCS}/trips/porto/wine.md`), ["x", "porto"], 1);
    index.put(file(`${DOCS}/trips2.md`), ["x", "lisbon"], 1);

    expect(index.remove(`${DOCS}/trips`)).toBe(2);
    expect(index.known().map(({ path }) => path)).toStrictEqual([
      `${DOCS}/trips2.md`,
    ]);
    expect(pathsFor(index, "porto")).toStrictEqual([]);
    expect(index.counts()).toMatchObject({ files: 1, passages: 2 });
  });

  it("follows a rename: the passages kept, the name passage written again, what was there gone", () => {
    index.put(
      file(`${DOCS}/old/lisbon.md`, 2048, Date.UTC(2026, 9, 1)),
      ["lisbon.md · Documents/old", "tram 28"],
      1
    );
    index.put(file(`${DOCS}/new/other.md`), ["other.md", "replaced"], 1);
    index.put(file(`${DOCS}/new`), ["new", "a file where the folder goes"], 1);

    expect(index.move(`${DOCS}/old`, `${DOCS}/new`)).toBe(1);
    expect(index.known().map(({ path }) => path)).toStrictEqual([
      `${DOCS}/new/lisbon.md`,
    ]);
    expect(index.passagesOf(`${DOCS}/new/lisbon.md`)).toStrictEqual([
      "lisbon.md · Documents/new · text · 2 KB · 2026-10-01",
      "tram 28",
    ]);
    expect(pathsFor(index, "old")).toStrictEqual([]);
    expect(pathsFor(index, "replaced")).toStrictEqual([]);
  });

  it("searches one file's passages, or a folder's files', and nothing beside them", () => {
    index.put(file(`${DOCS}/trips/lisbon.md`), ["lisbon.md", "lisbon tram"], 1);
    index.put(file(`${DOCS}/trips/porto.md`), ["porto.md", "lisbon train"], 1);
    index.put(file(`${DOCS}/trips2.md`), ["trips2.md", "lisbon boat"], 1);

    const inFile = index.search("lisbon", 10, `${DOCS}/trips/lisbon.md`);
    const inFolder = index.search("lisbon", 10, `${DOCS}/trips`);

    expect(inFile.map(({ text }) => text)).toStrictEqual([
      "lisbon.md",
      "lisbon tram",
    ]);
    expect(new Set(inFolder.map(({ path }) => path))).toStrictEqual(
      new Set([`${DOCS}/trips/lisbon.md`, `${DOCS}/trips/porto.md`])
    );
    expect(index.search("lisbon", 10, `${DOCS}/elsewhere.md`)).toStrictEqual(
      []
    );
  });

  it("gives a file's first passages in order, the name passage first, and a folder's files' names first", () => {
    index.put(
      file(`${DOCS}/trips/lisbon.md`),
      ["lisbon.md", "first", "second"],
      1
    );
    index.put(file(`${DOCS}/trips/porto.md`), ["porto.md", "wine"], 1);
    index.put(file(`${DOCS}/trips2.md`), ["trips2.md", "boat"], 1);

    expect(index.firstPassages(`${DOCS}/trips/lisbon.md`, 2)).toStrictEqual([
      { ord: 0, path: `${DOCS}/trips/lisbon.md`, rank: 0, text: "lisbon.md" },
      { ord: 1, path: `${DOCS}/trips/lisbon.md`, rank: 0, text: "first" },
    ]);
    expect(
      index.firstPassages(`${DOCS}/trips`, 3).map(({ text }) => text)
    ).toStrictEqual(["lisbon.md", "porto.md", "first"]);
    expect(index.firstPassages(`${DOCS}/none.md`, 2)).toStrictEqual([]);
  });

  it("answers a query FTS4 cannot read with nothing", () => {
    index.put(file(`${DOCS}/a.txt`), ["a"], 1);

    expect(index.search("AND OR", 10)).toStrictEqual([]);
  });

  it("is exported as a SQLite file and loaded from it, ranking still", () => {
    index.put(
      file(`${DOCS}/lisbon.md`, 10, 7),
      ["lisbon.md", "tram 28 lisbon"],
      1
    );
    index.optimize();

    const bytes = index.exportBytes();
    const loaded = AntIndexDb.load(SQL, bytes);

    expect(pathsFor(index, "tram")).toStrictEqual([`${DOCS}/lisbon.md`]);
    expect(loaded?.known()).toStrictEqual([
      { mtime: 7, path: `${DOCS}/lisbon.md`, size: 10 },
    ]);
    expect(loaded?.search("tram", 5)[0]?.rank).toBeGreaterThan(0);
    expect(loaded?.counts().bytes).toBe(bytes.length);

    loaded?.close();
  });

  it("refuses to load bytes that are not an index of this version", () => {
    const other = new SQL.Database();

    other.run("CREATE TABLE meta (key TEXT, value TEXT)");
    other.run(
      "INSERT INTO meta VALUES ('format', 'autonomi-os-ant-index'), ('version', '0')"
    );

    expect(AntIndexDb.load(SQL, other.export())).toBeUndefined();
    expect(
      AntIndexDb.load(SQL, new TextEncoder().encode("not sqlite"))
    ).toBeUndefined();

    other.close();
  });

  it("is emptied by clear", () => {
    index.put(file(`${DOCS}/a.txt`), ["a", "lisbon"], 1);
    index.clear();

    expect(index.counts()).toMatchObject({ files: 0, passages: 0 });
    expect(pathsFor(index, "lisbon")).toStrictEqual([]);
  });
});
