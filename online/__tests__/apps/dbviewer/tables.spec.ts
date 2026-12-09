/**
 * @jest-environment node
 */
/* eslint-disable unicorn/no-null */
import {
  EMPTY_FILE_TEXT,
  exportTables,
  exportXlsx,
  hasHeader,
  importDelimited,
  ImportError,
  importJson,
  importJsonLines,
  importTables,
  importXlsx,
  MAX_COLUMNS,
  NOT_JSON_TEXT,
  NOT_TABULAR_JSON_TEXT,
  NOT_XLSX_TEXT,
  parseDelimited,
  SINGLE_TABLE,
  sniffDelimiter,
  sniffKind,
  textOf,
  tooManyColumnsText,
  uniqueColumns,
} from "apps/dbviewer/tables";


const encoder = new TextEncoder();
const decoder = new TextDecoder();
const bytesOf = (text: string): Uint8Array => encoder.encode(text);
const textOfBytes = (bytes: Uint8Array): string => decoder.decode(bytes);
const BOM = String.fromCodePoint(0xfe_ff);
const WORKBOOK = new Uint8Array([
  0x50,
  0x4b,
  3,
  4,
  20,
  0,
  0,
  0,
  8,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  19,
  0,
  0,
  0,
  ...bytesOf("[Content_Types].xml"),
]);

describe("delimited text", () => {
  it("parses quotes, doubled quotes and newlines inside quotes", () => {
    expect(
      parseDelimited('a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",z\r\n', ",")
    ).toStrictEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["two\nlines", "z"],
    ]);
  });

  it("passes over empty lines and keeps empty fields", () => {
    expect(parseDelimited("a,,c\n\n,b,\n", ",")).toStrictEqual([
      ["a", "", "c"],
      ["", "b", ""],
    ]);
  });

  it("sniffs the delimiter the lines agree on", () => {
    expect(sniffDelimiter("a;b;c\n1;2;3\n")).toBe(";");
    expect(sniffDelimiter("a\tb\n1\t2\n")).toBe("\t");
    expect(sniffDelimiter('"x,y",z\n"1,2",3\n')).toBe(",");
    expect(sniffDelimiter("")).toBe(",");
  });

  it("tells a header from the first row", () => {
    expect(
      hasHeader([
        ["id", "name"],
        ["1", "Ann"],
      ])
    ).toBe(true);
    expect(hasHeader([["1", "Ann"]])).toBe(false);
    expect(
      hasHeader([
        ["id", "id"],
        ["1", "2"],
      ])
    ).toBe(false);
    expect(
      hasHeader([
        ["id", ""],
        ["1", "2"],
      ])
    ).toBe(false);
    expect(hasHeader([["only"]])).toBe(true);
  });

  it("makes column names unique and never empty", () => {
    expect(uniqueColumns(["a", "a", "", "A"])).toStrictEqual([
      "a",
      "a_2",
      "c3",
      "A_3",
    ]);
  });

  it("imports CSV with a header, short rows padded with NULL", () => {
    const { shape, tables } = importDelimited(
      bytesOf("id,name,note\n1,Ann,hi\n2,Bob\n"),
      "csv"
    );

    expect(shape).toStrictEqual({
      delimiter: ",",
      header: true,
      kind: "csv",
      newline: "\n",
    });
    expect(tables).toHaveLength(1);
    expect(tables[0].name).toBe(SINGLE_TABLE);
    expect(tables[0].columns).toStrictEqual(["id", "name", "note"]);
    expect(tables[0].rows).toStrictEqual([
      ["1", "Ann", "hi"],
      ["2", "Bob", null],
    ]);
  });

  it("imports TSV, CSV without a header, and CSV with semicolons", () => {
    const tsv = importDelimited(bytesOf("1\tAnn\n2\tBob\n"), "tsv");

    expect(tsv.shape).toStrictEqual({
      delimiter: "\t",
      header: false,
      kind: "tsv",
      newline: "\n",
    });
    expect(tsv.tables[0].columns).toStrictEqual(["c1", "c2"]);
    expect(importDelimited(bytesOf("a;b\n1;2\n"), "csv").shape).toStrictEqual({
      delimiter: ";",
      header: true,
      kind: "csv",
      newline: "\n",
    });
    expect(
      importDelimited(bytesOf(`${BOM}a,b\n1,2\n`), "csv").tables[0].columns
    ).toStrictEqual(["a", "b"]);
  });

  it("refuses an empty file and too many columns", () => {
    const wide = Array.from(
      { length: MAX_COLUMNS + 1 },
      (_, i) => `c${i}`
    ).join(",");

    expect(() => importDelimited(bytesOf("\n\n"), "csv")).toThrow(
      EMPTY_FILE_TEXT
    );
    expect(() => importDelimited(bytesOf("\n\n"), "csv")).toThrow(ImportError);
    expect(() => importDelimited(bytesOf(`${wide}\n`), "csv")).toThrow(
      tooManyColumnsText(MAX_COLUMNS + 1)
    );
  });

  it("writes delimited text back in the shape it was read, its line ends kept, quoting what needs it", () => {
    const imported = importDelimited(
      bytesOf('a,b\n"x, y","say ""hi"""\n'),
      "csv"
    );
    const text = textOfBytes(exportTables(imported.tables, imported.shape));

    expect(text).toBe('a,b\n"x, y","say ""hi"""\n');
    expect(importDelimited(bytesOf(text), "csv").tables[0].rows).toStrictEqual(
      imported.tables[0].rows
    );
    expect(
      textOfBytes(
        exportTables(
          [{ columns: ["a", "b"], name: "data", rows: [["1", null]] }],
          {
            delimiter: "\t",
            header: false,
            kind: "tsv",
          }
        )
      )
    ).toBe("1\t\r\n");
  });
});

describe("jSON", () => {
  it("reads a list of records, the columns in the order first seen, values as text", () => {
    const { shape, tables } = importJson(
      bytesOf(
        '[{"id":1,"name":"Ann","ok":true},{"name":"Bob","tags":["a","b"],"id":null}]'
      )
    );

    expect(shape).toStrictEqual({ form: "array", kind: "json" });
    expect(tables[0].name).toBe(SINGLE_TABLE);
    expect(tables[0].columns).toStrictEqual(["id", "name", "ok", "tags"]);
    expect(tables[0].rows).toStrictEqual([
      ["1", "Ann", "true", null],
      [null, "Bob", null, '["a","b"]'],
    ]);
  });

  it("reads an object of lists as one table per key", () => {
    const { shape, tables } = importJson(
      bytesOf('{"people":[{"n":1}],"skip":3,"pets":[{"p":"cat"}]}')
    );

    expect(shape).toStrictEqual({ form: "object", kind: "json" });
    expect(tables.map(({ name }) => name)).toStrictEqual(["people", "pets"]);
    expect(tables[1].rows).toStrictEqual([["cat"]]);
  });

  it("reads a list of plain values under one column", () => {
    const { tables } = importJson(bytesOf('[1,"two",null]'));

    expect(tables[0].columns).toStrictEqual(["value"]);
    expect(tables[0].rows).toStrictEqual([["1"], ["two"], [null]]);
  });

  it("refuses what is not JSON, nor tabular", () => {
    expect(() => importJson(bytesOf("nope"))).toThrow(NOT_JSON_TEXT);
    expect(() => importJson(bytesOf("3"))).toThrow(NOT_TABULAR_JSON_TEXT);
    expect(() => importJson(bytesOf("[]"))).toThrow(EMPTY_FILE_TEXT);
    expect(() => importJson(bytesOf('{"a":1}'))).toThrow(NOT_TABULAR_JSON_TEXT);
  });

  it("writes JSON back with numbers and booleans restored", () => {
    const imported = importJson(
      bytesOf('{"people":[{"id":1,"name":"Ann","ok":true,"gone":null}]}')
    );

    expect(
      JSON.parse(textOfBytes(exportTables(imported.tables, imported.shape)))
    ).toStrictEqual({ people: [{ gone: null, id: 1, name: "Ann", ok: true }] });
  });

  it("reads and writes JSON Lines", () => {
    const imported = importJsonLines(bytesOf('{"a":1}\n\n{"a":2,"b":"x"}\n'));

    expect(imported.shape).toStrictEqual({ kind: "jsonl" });
    expect(imported.tables[0].rows).toStrictEqual([
      ["1", null],
      ["2", "x"],
    ]);
    expect(textOfBytes(exportTables(imported.tables, imported.shape))).toBe(
      '{"a":1,"b":null}\n{"a":2,"b":"x"}\n'
    );
    expect(() => importJsonLines(bytesOf("{\nnope\n"))).toThrow(NOT_JSON_TEXT);
    expect(() => importJsonLines(bytesOf("\n"))).toThrow(EMPTY_FILE_TEXT);
  });
});

describe("xLSX", () => {
  it("writes a workbook and reads it back, one table per sheet", () => {
    const bytes = exportXlsx([
      {
        columns: ["id", "name"],
        name: "People",
        rows: [
          ["1", "Ann"],
          ["2", null],
        ],
      },
      { columns: ["k"], name: "Keys", rows: [["x"]] },
    ]);
    const { shape, tables } = importXlsx(bytes);

    expect(shape).toStrictEqual({ kind: "xlsx" });
    expect(tables.map(({ name }) => name)).toStrictEqual(["People", "Keys"]);
    expect(tables[0].columns).toStrictEqual(["id", "name"]);
    expect(tables[0].rows).toStrictEqual([
      ["1", "Ann"],
      ["2", ""],
    ]);
    expect(tables[1].rows).toStrictEqual([["x"]]);
  });

  it("refuses bytes that are no workbook", () => {
    expect(() => importXlsx(bytesOf("not a zip"))).toThrow(NOT_XLSX_TEXT);
    expect(() => importXlsx(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toThrow(
      NOT_XLSX_TEXT
    );
  });
});

describe("kinds", () => {
  it("reads by kind and writes by shape", () => {
    const imported = importTables(bytesOf('{"a":1}\n'), "jsonl");

    expect(imported.shape.kind).toBe("jsonl");
    expect(textOfBytes(exportTables(imported.tables, imported.shape))).toBe(
      '{"a":1}\n'
    );
  });

  it("tells SQLite by its header, a workbook by its zip, else by the name", () => {
    const header = new Uint8Array([...bytesOf("SQLite format 3"), 0, 1, 2]);

    expect(sniffKind(header, "x.csv")).toBe("sqlite");
    expect(sniffKind(bytesOf("a,b\n1,2\n"), "data.ndjson")).toBe("jsonl");
    expect(sniffKind(WORKBOOK, "blob")).toBe("xlsx");
    expect(
      sniffKind(new Uint8Array([0x50, 0x4b, 3, 4]), "blob")
    ).toBeUndefined();
  });

  it("tells JSON, JSON Lines, TSV and CSV by their first bytes", () => {
    expect(sniffKind(bytesOf('[{"a":1}]'), "blob")).toBe("json");
    expect(sniffKind(bytesOf('{"a":1}\n{"a":2}\n'), "blob")).toBe("jsonl");
    expect(sniffKind(bytesOf("a\tb\n1\t2\n"), "blob")).toBe("tsv");
    expect(sniffKind(bytesOf("id,name\n1,Ann\n2,Bob\n"), "blob")).toBe("csv");
    expect(
      sniffKind(
        bytesOf(
          "Hello there,\nthis is prose, with commas,\nand lines, that agree.\n"
        ),
        "blob"
      )
    ).toBeUndefined();
  });

  it("drops a byte order mark from a file's text", () => {
    expect(textOf(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe("a");
  });
});
