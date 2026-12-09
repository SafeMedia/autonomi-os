/**
 * @jest-environment node
 */
import {
  emptySources,
  fileNameFor,
  isPlainFile,
  MAX_RECENT,
  newSourceId,
  NOT_A_RECORD_TEXT,
  NOT_JSON_TEXT,
  noteRecentQuery,
  parseSources,
  removeSource,
  serializeSources,
  sourceByAddress,
  sourceByFile,
  sourceById,
  type SourceRecord,
  SOURCES_VERSION,
  type SourcesIndex,
  updateSource,
  upsertSource,
  withVersion,
  WRONG_VERSION_TEXT,
} from "apps/dbviewer/sources";


const ADDRESS = "a".repeat(64);
const OTHER = "b".repeat(64);
const BOM = String.fromCodePoint(0xfe_ff);

const source = (over: Partial<SourceRecord> = {}): SourceRecord => ({
  addedAt: "2026-10-31T10:00:00.000Z",
  address: ADDRESS,
  file: "people.sqlite",
  id: "s-aaaaaaaaaaaa",
  inSearch: true,
  kind: "sqlite",
  name: "People",
  size: 4096,
  versions: [],
  ...over,
});

const indexIn = (text: string): SourcesIndex => {
  const parsed = parseSources(text);

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed.index;
};

const problemIn = (text: string): string | undefined => {
  const parsed = parseSources(text);

  return "problem" in parsed ? parsed.problem : undefined;
};

describe("the record of sources", () => {
  it("is written and read back as it was", () => {
    const index: SourcesIndex = {
      recent: ["apple", "pie"],
      sources: [
        source(),
        source({
          address: OTHER,
          file: "lists/data.csv",
          id: "s-bbbbbbbbbbbb",
          inSearch: false,
          kind: "csv",
          name: "Data",
          versions: [
            { address: OTHER, at: "2026-10-31T11:00:00.000Z", size: 12 },
          ],
        }),
      ],
      version: SOURCES_VERSION,
    };

    expect(indexIn(serializeSources(index))).toStrictEqual(index);
    expect(serializeSources(index).endsWith("\n")).toBe(true);
  });

  it("reads strictly: what is not a source is left out, an id counts once", () => {
    const text = JSON.stringify({
      sources: [
        source(),
        { id: "s-x" },
        "nope",
        source({ name: "Again" }),
        source({ file: "../escape.db", id: "s-cccccccccccc" }),
        source({ id: "s-dddddddddddd", kind: "exe" as "csv" }),
      ],
      version: 1,
    });

    expect(indexIn(text).sources.map(({ name }) => name)).toStrictEqual([
      "People",
    ]);
    expect(indexIn(text).recent).toStrictEqual([]);
  });

  it("keeps the fields it does not know, and writes them back", () => {
    const text = JSON.stringify({
      sources: [{ ...source(), colour: "red" }],
      theme: "dark",
      version: 1,
    });
    const index = indexIn(text);

    expect(index.sources[0].extra).toStrictEqual({ colour: "red" });
    expect(index.extra).toStrictEqual({ theme: "dark" });
    expect(JSON.parse(serializeSources(index))).toMatchObject({
      sources: [{ colour: "red", name: "People" }],
      theme: "dark",
    });
  });

  it("takes an address in either case, drops a bad one, and fills what is missing", () => {
    const { sources } = indexIn(
      JSON.stringify({
        sources: [
          {
            ...source({ address: ADDRESS.toUpperCase() }),
            inSearch: undefined,
          },
          {
            ...source({ id: "s-bbbbbbbbbbbb" }),
            addedAt: "yesterday",
            address: "zzz",
            versions: [
              { address: OTHER, at: "2026-10-31T11:00:00.000Z" },
              { at: "x" },
              3,
            ],
          },
        ],
        version: 1,
      })
    );

    expect(sources[0].address).toBe(ADDRESS);
    expect(sources[0].inSearch).toBe(true);
    expect(sources[1].address).toBeUndefined();
    expect(sources[1].addedAt).toBe("1970-01-01T00:00:00.000Z");
    expect(sources[1].versions).toStrictEqual([
      { address: OTHER, at: "2026-10-31T11:00:00.000Z" },
    ]);
  });

  it("names the problem of a file that is not the record", () => {
    expect(problemIn("nope")).toBe(NOT_JSON_TEXT);
    expect(problemIn("{}")).toBe(NOT_A_RECORD_TEXT);
    expect(problemIn('{"version":2,"sources":[]}')).toBe(WRONG_VERSION_TEXT);
    expect(indexIn(`${BOM}{"version":1,"sources":[]}`)).toStrictEqual(
      emptySources()
    );
  });
});

describe("changes to the record", () => {
  const index: SourcesIndex = { ...emptySources(), sources: [source()] };

  it("adds a source, or puts it in place of the one with its id", () => {
    const added = upsertSource(
      index,
      source({ id: "s-bbbbbbbbbbbb", name: "Second" })
    );
    const replaced = upsertSource(added, source({ name: "First" }));

    expect(added.sources.map(({ name }) => name)).toStrictEqual([
      "People",
      "Second",
    ]);
    expect(replaced.sources.map(({ name }) => name)).toStrictEqual([
      "First",
      "Second",
    ]);
    expect(index.sources).toHaveLength(1);
  });

  it("changes and removes a source", () => {
    const changed = updateSource(index, "s-aaaaaaaaaaaa", (listed) => ({
      ...listed,
      inSearch: false,
    }));

    expect(changed.sources[0].inSearch).toBe(false);
    expect(removeSource(changed, "s-aaaaaaaaaaaa").sources).toStrictEqual([]);
    expect(removeSource(changed, "s-nobody").sources).toHaveLength(1);
  });

  it("notes a version uploaded: the latest address, the version kept", () => {
    const version = {
      address: OTHER,
      at: "2026-10-31T12:00:00.000Z",
      size: 8192,
    };
    const noted = withVersion(index, "s-aaaaaaaaaaaa", version);

    expect(noted.sources[0].address).toBe(OTHER);
    expect(noted.sources[0].versions).toStrictEqual([version]);
    expect(sourceByAddress(noted, OTHER.toUpperCase())?.id).toBe(
      "s-aaaaaaaaaaaa"
    );
    expect(sourceByAddress(noted, ADDRESS)).toBeUndefined();
  });

  it("notes the recent queries, each once, the latest first, so many of them", () => {
    let noted = noteRecentQuery(index, " apple ");

    noted = noteRecentQuery(noted, "pie");
    noted = noteRecentQuery(noted, "apple");

    expect(noted.recent).toStrictEqual(["apple", "pie"]);
    expect(noteRecentQuery(noted, "   ")).toBe(noted);

    const many = Array.from(
      { length: MAX_RECENT + 5 },
      (_, at) => `q${at}`
    ).reduce(noteRecentQuery, index);

    expect(many.recent).toHaveLength(MAX_RECENT);
    expect(many.recent[0]).toBe(`q${MAX_RECENT + 4}`);
  });

  it("finds a source by id, address or file", () => {
    expect(sourceById(index, "s-aaaaaaaaaaaa")?.name).toBe("People");
    expect(sourceByAddress(index, ADDRESS)?.name).toBe("People");
    expect(sourceByFile(index, "people.sqlite")?.name).toBe("People");
    expect(sourceByFile(index, "other.sqlite")).toBeUndefined();
  });

  it("names a downloaded file by its address and kind, and gives new ids", () => {
    expect(fileNameFor(ADDRESS, "sqlite")).toBe("aaaaaaaa.sqlite");
    expect(fileNameFor(OTHER, "jsonl")).toBe("bbbbbbbb.jsonl");
    expect(newSourceId()).toMatch(/^s-[a-z2-7]{12}$/);
    expect(newSourceId()).not.toBe(newSourceId());
  });

  it("takes plain paths in the folder only", () => {
    expect(["a.db", "lists/a.csv"].map(isPlainFile)).toStrictEqual([
      true,
      true,
    ]);
    expect(
      ["", "/a.db", "../a.db", "a//b", "./a", 3].map(isPlainFile)
    ).toStrictEqual([false, false, false, false, false, false]);
  });
});
