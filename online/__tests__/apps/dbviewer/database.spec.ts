/**
 * @jest-environment node
 */
import {
  isTextType,
  NOT_A_DATABASE_TEXT,
  OpenDatabase,
  quoteId,
  VIEW_READ_ONLY_TEXT,
} from "apps/dbviewer/database";
import { engineVersion, loadEngine } from "apps/dbviewer/sqlite";
import { NOT_TABULAR_JSON_TEXT } from "apps/dbviewer/tables";


const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesOf = (text: string): Uint8Array => encoder.encode(text);
const textOf = (bytes: Uint8Array): string => decoder.decode(bytes);

const fixture = async (): Promise<Uint8Array> => {
  const SQL = await loadEngine();
  const db = new SQL.Database();

  db.run(
    "CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER, note)"
  );
  db.run(
    "INSERT INTO people (name, age, note) VALUES ('Ada', 36, 'maths'), ('Brian', 41, NULL), ('Chloé', 29, 'crème')"
  );
  db.run("CREATE TABLE pairs (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID");
  db.run("INSERT INTO pairs VALUES ('a', 'one'), ('b', 'two')");
  db.run("CREATE VIEW adults AS SELECT name FROM people WHERE age >= 30");
  db.run("CREATE INDEX people_name ON people (name)");

  try {
    return db.export();
  } finally {
    db.close();
  }
};

const names = (open: OpenDatabase, table: string, filter?: string): unknown[] =>
  open.rows({ filter, limit: 10, offset: 0, table }).rows.map((row) => row[1]);

describe("a SQLite file open in DBViewer", () => {
  let open: OpenDatabase;

  beforeEach(async () => {
    open = await OpenDatabase.open(await fixture(), "sqlite");
  });

  afterEach(() => {
    open.close();
  });

  it("lists tables before views, with columns and row counts", () => {
    const tables = open.tables();

    expect(
      tables.map(({ kind, name, rowCount, rowid }) => [
        kind,
        name,
        rowCount,
        rowid,
      ])
    ).toStrictEqual([
      ["table", "pairs", 2, false],
      ["table", "people", 3, true],
      ["view", "adults", 2, false],
    ]);
    expect(tables[1].columns).toStrictEqual([
      { name: "id", notNull: false, primaryKey: true, type: "INTEGER" },
      { name: "name", notNull: true, primaryKey: false, type: "TEXT" },
      { name: "age", notNull: false, primaryKey: false, type: "INTEGER" },
      { name: "note", notNull: false, primaryKey: false, type: "" },
    ]);
    expect(open.textColumns("people")).toStrictEqual(["name", "note"]);
  });

  it("pages rows in an order, with their keys and the total", () => {
    const page = open.rows({
      limit: 2,
      offset: 0,
      order: { column: "age", direction: "desc" },
      table: "people",
    });

    expect(page.columns).toStrictEqual(["id", "name", "age", "note"]);
    expect(page.rows.map((row) => row[1])).toStrictEqual(["Brian", "Ada"]);
    expect(page.keys).toStrictEqual([2, 1]);
    expect(page.total).toBe(3);
    expect(
      open
        .rows({ limit: 10, offset: 2, table: "people" })
        .rows.map((row) => row[1])
    ).toStrictEqual(["Chloé"]);
  });

  it("filters by text in any column, or by a WHERE clause", () => {
    expect(names(open, "people", "ad")).toStrictEqual(["Ada"]);
    expect(
      open.rows({ filter: "ad", limit: 10, offset: 0, table: "people" }).total
    ).toBe(1);
    expect(names(open, "people", "where age < 40")).toStrictEqual([
      "Ada",
      "Chloé",
    ]);
    expect(names(open, "people", "36")).toStrictEqual(["Ada"]);
    expect(names(open, "people", "100%")).toStrictEqual([]);
  });

  it("addresses a WITHOUT ROWID table by its key, and a view not at all", () => {
    expect(
      open.rows({ limit: 10, offset: 0, table: "pairs" }).keys
    ).toStrictEqual([{ k: "a" }, { k: "b" }]);
    expect(
      open.rows({ limit: 10, offset: 0, table: "adults" }).keys
    ).toBeUndefined();
    expect(open.row("pairs", { k: "b" })).toStrictEqual({ k: "b", v: "two" });
    expect(() => open.updateCell("adults", 1, "name", "x")).toThrow(
      VIEW_READ_ONLY_TEXT
    );
    expect(() => open.insertRow("adults")).toThrow(VIEW_READ_ONLY_TEXT);
  });

  it("changes a cell, adds and deletes rows, and says it is modified", () => {
    expect(open.modified).toBe(false);
    expect(open.updateCell("people", 1, "name", "Ada L.")).toBe(true);
    expect(open.insertRow("people", { name: "Dan" })).toBe(4);
    expect(open.insertRow("pairs", { k: "c", v: "three" })).toStrictEqual({
      k: "c",
    });
    expect(open.deleteRow("people", 2)).toBe(true);
  });

  it("reflects the edits, and refuses what the schema refuses", () => {
    open.updateCell("people", 1, "name", "Ada L.");
    open.deleteRow("people", 2);

    expect(open.row("people", 1)?.name).toBe("Ada L.");
    expect(open.row("people", 2)).toBeUndefined();
    expect(open.deleteRow("people", 2)).toBe(false);
    expect(open.modified).toBe(true);
    expect(() => open.insertRow("people")).toThrow(/NOT NULL/);
  });

  it("runs the console's statements, counting the rows changed and giving the last rows", () => {
    const result = open.run(
      "UPDATE people SET age = age + 1; SELECT name FROM people WHERE age > 37 ORDER BY name"
    );

    expect(result.statements).toBe(2);
    expect(result.changed).toBe(3);
    expect(result.columns).toStrictEqual(["name"]);
    expect(result.rows).toStrictEqual([["Brian"]]);
    expect(open.modified).toBe(true);
  });

  it("stops the console at the first statement that fails", () => {
    expect(() =>
      open.run("INSERT INTO people (name) VALUES ('Eve'); SELEC 1")
    ).toThrow(/syntax error/);
    expect(open.rows({ limit: 10, offset: 0, table: "people" }).total).toBe(4);
    expect(open.run("CREATE TABLE t (x)").changed).toBe(0);
  });

  it("gives the schema, tables first", () => {
    const schema = open.schema();

    expect(schema.map(({ kind, name }) => `${kind} ${name}`)).toStrictEqual([
      "table pairs",
      "table people",
      "index people_name",
      "view adults",
    ]);
    expect(schema[1].sql).toContain("CREATE TABLE people");
  });

  it("exports bytes that open again, with the edits, and counts the connection anew", async () => {
    open.updateCell("people", 3, "note", "crêpes");

    const bytes = open.export();
    const again = await OpenDatabase.open(bytes, "sqlite");

    try {
      expect(open.generation).toBe(1);
      expect(again.row("people", 3)?.note).toBe("crêpes");
      expect(again.tables().map(({ name }) => name)).toStrictEqual([
        "pairs",
        "people",
        "adults",
      ]);
      expect(open.rows({ limit: 10, offset: 0, table: "people" }).total).toBe(
        3
      );
    } finally {
      again.close();
    }
  });

  it("refuses bytes that are no database", async () => {
    await expect(
      OpenDatabase.open(
        bytesOf("not a database at all, just some text"),
        "sqlite"
      )
    ).rejects.toThrow(NOT_A_DATABASE_TEXT);
  });
});

describe("a file of another kind open in DBViewer", () => {
  it("imports CSV into one table of TEXT columns and writes it back in the same shape", async () => {
    const open = await OpenDatabase.open(
      bytesOf("id,name\n1,Ann\n2,Bob\n"),
      "csv"
    );

    try {
      expect(
        open
          .tables()
          .map(({ columns, name, rowCount }) => [
            name,
            rowCount,
            columns.map(({ type }) => type),
          ])
      ).toStrictEqual([["data", 2, ["TEXT", "TEXT"]]]);
      expect(
        open.rows({ limit: 10, offset: 0, table: "data" }).rows
      ).toStrictEqual([
        ["1", "Ann"],
        ["2", "Bob"],
      ]);
      open.updateCell("data", 2, "name", "Bo, B");
      expect(textOf(open.export())).toBe('id,name\n1,Ann\n2,"Bo, B"\n');
      expect(open.shape).toStrictEqual({
        delimiter: ",",
        header: true,
        kind: "csv",
        newline: "\n",
      });
      expect(open.generation).toBe(0);
    } finally {
      open.close();
    }
  });

  it("imports JSON's lists as tables and writes JSON back", async () => {
    const open = await OpenDatabase.open(
      bytesOf(
        '{"people":[{"id":1,"name":"Ann"}],"pets":[{"name":"Rex","legs":4}]}'
      ),
      "json"
    );

    try {
      expect(open.tables().map(({ name }) => name)).toStrictEqual([
        "people",
        "pets",
      ]);
      open.insertRow("pets", { legs: "3", name: "Tripod" });
      expect(JSON.parse(textOf(open.export()))).toStrictEqual({
        people: [{ id: 1, name: "Ann" }],
        pets: [
          { legs: 4, name: "Rex" },
          { legs: 3, name: "Tripod" },
        ],
      });
    } finally {
      open.close();
    }
  });

  it("refuses a file of the wrong shape with the kind's sentence", async () => {
    await expect(OpenDatabase.open(bytesOf("3"), "json")).rejects.toThrow(
      NOT_TABULAR_JSON_TEXT
    );
  });
});

describe("the engine and its helpers", () => {
  it("says SQLite's version", async () => {
    await expect(engineVersion()).resolves.toMatch(/^3\.\d+\.\d+$/);
  });

  it("quotes identifiers", () => {
    expect(quoteId('a"b')).toBe('"a""b"');
    expect(quoteId("plain")).toBe('"plain"');
  });

  it("tells the declared types that hold text", () => {
    expect(
      ["", "TEXT", "VARCHAR(20)", "DATE", "CLOB"].map(isTextType)
    ).toStrictEqual([true, true, true, true, true]);
    expect(
      ["INTEGER", "REAL", "BLOB", "NUMERIC", "BOOLEAN"].map(isTextType)
    ).toStrictEqual([false, false, false, false, false]);
  });
});
