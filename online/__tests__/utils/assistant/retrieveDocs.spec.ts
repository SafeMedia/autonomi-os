/**
 * @jest-environment node
 */
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as docsScript from "scripts/antDocsIndex";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import type * as AntIndex from "utils/assistant";
import type * as AntDocs from "utils/assistant/docs";
import { AntDocsDb } from "utils/assistant/docsDb";
import {
  docPassages,
  type PassageSearch,
  retrieve,
} from "utils/assistant/retrieve";


jest.mock<Partial<typeof AntIndex>>("utils/assistant", () => ({
  searchAntIndex: () => Promise.resolve([]),
}));
jest.mock<Partial<typeof AntDocs>>("utils/assistant/docs", () => ({
  searchAntDocs: () => Promise.resolve([]),
}));

type DocsScript = {
  antDocuments: (read: (path: string) => string | undefined) => unknown;
  buildDocsDatabase: (SQL: SqlJsStatic, built: unknown) => Uint8Array;
};

const ANT_FOLDER = join(process.cwd(), "public/System/Ant");
const none: PassageSearch = () => Promise.resolve([]);

const read = (path: string): string | undefined => {
  const at = join(ANT_FOLDER, path);

  return existsSync(at) ? readFileSync(at, "utf8") : undefined;
};

let knowledge: PassageSearch;
let db: AntDocsDb;

const asked = async (question: string): Promise<string[]> =>
  (
    await retrieve(
      question,
      { docs: true, files: false },
      { docs: knowledge, files: none }
    )
  ).passages.map(({ label }) => label);

const ofTheDocumentation = (labels: readonly string[]): number =>
  labels.filter((label) => !label.startsWith("Autonomi OS help")).length;

describe("the knowledge Ant is given on the real index, for a word alone", () => {
  beforeAll(async () => {
    const script = docsScript as unknown as DocsScript;
    const SQL = await initSqlJs();

    db = AntDocsDb.load(
      SQL,
      script.buildDocsDatabase(SQL, script.antDocuments(read))
    ) as AntDocsDb;
    knowledge = (match, limit) =>
      Promise.resolve(docPassages(db.search(match, limit)));
  });

  afterAll(() => {
    db.close();
  });

  it("gives how do I share a file the help on sharing and on what an upload costs, and the documentation's seat alone", async () => {
    const labels = await asked("how do I share a file");

    expect(labels.slice(0, 3)).toStrictEqual(
      expect.arrayContaining([
        "Autonomi OS help › Share a file",
        "Autonomi OS help › Share a link",
      ])
    );
    expect(labels).toContain(
      "Autonomi OS help › Upload a file, and what it costs"
    );
    expect(ofTheDocumentation(labels)).toBe(1);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.join("\n")).not.toContain("Token Supply");
  });

  it("gives Where are the Settings? the help's Settings first, and Configure production settings once", async () => {
    const labels = await asked("Where are the Settings?");

    expect(labels[0]).toBe("Autonomi OS help › Settings");
    expect(
      labels.filter((label) => label.includes("Configure production settings"))
    ).toHaveLength(1);
    expect(ofTheDocumentation(labels)).toBe(1);
    expect(labels.length).toBeGreaterThan(2);
  });
});
