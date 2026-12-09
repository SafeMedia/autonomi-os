/**
 * @jest-environment node
 */
import { DBVIEWER_PACK_ID, dbViewerProcess } from "utils/apps/dbViewerApp";
import {
  databaseFileName,
  databaseKindOf,
  isSqliteFile,
  isXlsxFile,
} from "utils/apps/dbViewerFiles";


const encoder = new TextEncoder();
const bytesOf = (text: string): Uint8Array => encoder.encode(text);
const SQLITE = new Uint8Array([...bytesOf("SQLite format 3"), 0, 1, 2, 3]);
const XLSX = new Uint8Array([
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
const ADDRESS = "f".repeat(64);
const of = (text: string): string | undefined =>
  databaseKindOf(bytesOf(text), text);

describe("dbViewerProcess", () => {
  it("is the pack's process, installed or not", () => {
    expect([DBVIEWER_PACK_ID, dbViewerProcess()]).toStrictEqual([
      "dbviewer",
      "app-dbviewer",
    ]);
  });
});

describe("databaseKindOf", () => {
  it("tells SQLite and XLSX by their first bytes", () => {
    expect(isSqliteFile(SQLITE)).toBe(true);
    expect(isXlsxFile(XLSX)).toBe(true);
    expect(databaseKindOf(SQLITE)).toBe("sqlite");
    expect(databaseKindOf(XLSX)).toBe("xlsx");
    expect(
      databaseKindOf(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))
    ).toBeUndefined();
  });

  it("tells JSON records and JSON Lines, but not a catalog nor other JSON", () => {
    expect(of('[{"id":1},{"id":2}]')).toBe("json");
    expect(of('{"people":[{"id":1}],"count":1}')).toBe("json");
    expect(of('{"a":1}\n{"a":2}\n')).toBe("jsonl");
    expect(of('{"version":1,"tracks":[]}')).toBeUndefined();
    expect(["[]", "[1,2]", '{"a":1}', "3"].map(of)).toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("tells TSV and CSV whose lines agree on their delimiter, and leaves prose a page", () => {
    expect(of("a\tb\n1\t2\n")).toBe("tsv");
    expect(of("id,name,city\n1,Ann,Lisbon\n2,Bob,Porto\n")).toBe("csv");
    expect(of("id,name\n1,Ann\n")).toBeUndefined();
    expect(
      of(
        "# A page\n\nOne, two, three.\nFour, five, six.\nSeven, eight, nine.\n"
      )
    ).toBeUndefined();
    expect(
      of("Hello there,\nthis is prose, with commas,\nand lines, that agree.\n")
    ).toBeUndefined();
  });

  it("names a copy by the address and the kind", () => {
    expect(databaseFileName(ADDRESS, "sqlite")).toBe(
      "DBViewer-ffffffff.sqlite"
    );
    expect(databaseFileName(ADDRESS, "jsonl")).toBe("DBViewer-ffffffff.jsonl");
  });
});
