import {
  entriesOf,
  luckyPick,
  markMatches,
  MAX_SNIPPET_LENGTH,
  queryWords,
  searchEntries,
  snippetOf,
} from "components/apps/AutonomiBrowser/search";
import {
  countText,
  SEARCH_KIND,
  STARTER_CATALOG,
  touchesSearchCatalogs,
} from "components/apps/AutonomiBrowser/searchCatalogs";
import { CATALOG_FOLDERS } from "components/apps/CatalogCrafter/catalogList";
import {
  type CatalogItem,
  CATALOGS_FOLDER,
  KINDS,
} from "components/apps/CatalogCrafter/kinds";


const ADDRESS_A = "a".repeat(64);
const ADDRESS_B = "b".repeat(64);
const ADDRESS_C = "c".repeat(64);

const item = (
  title: string,
  source: CatalogItem["source"],
  rest: Partial<Omit<CatalogItem, "source" | "title">> = {}
): CatalogItem => ({
  extra: {},
  fields: {},
  id: `w-${title.toLowerCase().replaceAll(/\W/g, "")}`,
  source,
  title,
  ...rest,
});

const SITES = {
  items: [
    item(
      "Lighthouse",
      { address: ADDRESS_A },
      {
        description: "An example website of seven pages.",
        fields: { author: "Autonomi OS", website: "Lighthouse" },
        tags: ["website", "example"],
      }
    ),
    item(
      "Sailing notes",
      { address: ADDRESS_B.toUpperCase() },
      {
        description: "Notes on sailing by a lighthouse keeper.",
        tags: ["sea"],
      }
    ),
    item("A file of the OS", { path: "/Users/Public/Documents/notes.md" }),
  ],
  key: "/Users/Public/Documents/Catalogs/Sites.json",
  title: "Sites",
};
const MORE = {
  items: [
    item("Lighthouse again", { address: ADDRESS_A }),
    item("Harbor", { address: ADDRESS_C }, { fields: { website: "Sea" } }),
  ],
  key: "/Users/Public/Documents/Catalogs/More.json",
  title: "More",
};

describe("the entries AutoSearch searches", () => {
  it("are the items of the catalogs that name a file by its address, each address once as the first catalog lists it, with their catalog, lower-case addresses, and the kind's fields", () => {
    const entries = entriesOf([SITES, MORE]);

    expect(
      entries.map(({ address, catalog, title }) => [
        title,
        address,
        catalog.title,
      ])
    ).toStrictEqual([
      ["Lighthouse", ADDRESS_A, "Sites"],
      ["Sailing notes", ADDRESS_B, "Sites"],
      ["Harbor", ADDRESS_C, "More"],
    ]);
    expect(entries[0]).toMatchObject({
      author: "Autonomi OS",
      description: "An example website of seven pages.",
      tags: ["website", "example"],
      website: "Lighthouse",
    });
    expect(entries[1].tags).toStrictEqual(["sea"]);
    expect([
      entries[2].website,
      entries[2].author,
      entries[2].tags,
    ]).toStrictEqual(["Sea", undefined, []]);
  });

  it("are none of no catalogs", () => {
    expect(entriesOf([])).toStrictEqual([]);
  });
});

describe("a query", () => {
  it("is its words, in lower case, each once", () => {
    expect(queryWords("  Lighthouse  keeper lighthouse ")).toStrictEqual([
      "lighthouse",
      "keeper",
    ]);
    expect(queryWords("   ")).toStrictEqual([]);
  });

  it("matches the entries every word is found in, the title and the tags before the website and the author, before the description; none for no words", () => {
    const entries = entriesOf([SITES, MORE]);
    const titles = (query: string): string[] =>
      searchEntries(entries, query).map(({ entry }) => entry.title);

    expect(
      [
        "lighthouse",
        "LIGHTHOUSE keeper",
        "sea",
        "example website",
        "autonomi",
        "harbor sea",
        "nothing of the sort",
        "",
      ].map(titles)
    ).toStrictEqual([
      ["Lighthouse", "Sailing notes"],
      ["Sailing notes"],
      ["Sailing notes", "Harbor"],
      ["Lighthouse"],
      ["Lighthouse"],
      ["Harbor"],
      [],
      [],
    ]);
  });

  it("finds an address by its first characters, and scores a whole title above a part of one", () => {
    const entries = entriesOf([
      {
        items: [
          item("Sea birds", { address: ADDRESS_A }),
          item("Seaside", { address: ADDRESS_B }),
          item("Birds of the sea", { address: ADDRESS_C }),
        ],
        key: "k",
        title: "Birds",
      },
    ]);

    expect(
      searchEntries(entries, "sea").map(({ entry, score }) => [
        entry.title,
        score,
      ])
    ).toStrictEqual([
      ["Sea birds", 4],
      ["Birds of the sea", 4],
      ["Seaside", 3],
    ]);
    expect(
      searchEntries(entries, "sea birds").map(({ entry }) => entry.title)
    ).toStrictEqual(["Sea birds", "Birds of the sea"]);
    expect(
      searchEntries(entries, "bbbb").map(({ entry }) => entry.title)
    ).toStrictEqual(["Seaside"]);
  });
});

describe("a lucky pick", () => {
  it("picks an entry by a number from 0 up to 1, and none of none", () => {
    const entries = entriesOf([SITES]);

    expect(luckyPick(entries, 0)?.title).toBe("Lighthouse");
    expect(luckyPick(entries, 0.99)?.title).toBe("Sailing notes");
    expect(luckyPick(entries, 1)?.title).toBe("Sailing notes");
    expect(luckyPick([], 0.5)).toBeUndefined();
  });
});

describe("the words marked in a text", () => {
  it("are each piece that is a word of the query, in any case, the earliest first and the longest of two at one place", () => {
    expect(
      markMatches("The Lighthouse keeper's light", ["light", "lighthouse"])
    ).toStrictEqual([
      { match: false, text: "The " },
      { match: true, text: "Lighthouse" },
      { match: false, text: " keeper's " },
      { match: true, text: "light" },
    ]);
    expect(markMatches("plain", ["zzz"])).toStrictEqual([
      { match: false, text: "plain" },
    ]);
    expect(markMatches("", ["a"])).toStrictEqual([]);
    expect(markMatches("aa", [""])).toStrictEqual([
      { match: false, text: "aa" },
    ]);
  });
});

describe("a snippet", () => {
  const long = `${"Early words. ".repeat(20)}The match is here, near the end. ${"Later words. ".repeat(10)}`;

  it("is the description on one line when it is short, and empty for none", () => {
    expect(snippetOf("Notes on\n  sailing.", ["sailing"])).toBe(
      "Notes on sailing."
    );
    expect(snippetOf(undefined, ["a"])).toBe("");
  });

  it("is cut at words to the longest shown, from a little before the first word of the query when that is further on, with … where it is cut", () => {
    const fromStart = snippetOf(long, ["early"]);
    const fromMatch = snippetOf(long, ["match"]);

    expect([
      fromStart.startsWith("Early words."),
      fromStart.endsWith("…"),
      fromStart.length <= MAX_SNIPPET_LENGTH,
    ]).toStrictEqual([true, true, true]);
    expect([
      fromMatch.startsWith("…"),
      fromMatch.includes("The match is here"),
      fromMatch.endsWith("…"),
      fromMatch.length <= MAX_SNIPPET_LENGTH,
    ]).toStrictEqual([true, true, true, true]);
    expect(snippetOf(long, ["nowhere"]).startsWith("Early words.")).toBe(true);
  });
});

describe("the catalogs AutoSearch searches", () => {
  it("are of the addresses kind, the OS's own the starter one", () => {
    expect(SEARCH_KIND).toBe(KINDS.addresses.kind);
    expect(STARTER_CATALOG).toStrictEqual({
      app: "AutonomiBrowser",
      id: "known-addresses",
    });
  });

  it("are read again for a .json file changed in a folder the crafter looks in, or one of those folders, and for nothing else", () => {
    expect(
      [
        { path: `${CATALOGS_FOLDER}/Sites.json`, type: "changed" as const },
        { path: `${CATALOGS_FOLDER}/Sites.json`, type: "removed" as const },
        {
          folder: CATALOGS_FOLDER,
          newFile: "More.json",
          type: "folder" as const,
        },
        {
          folder: "/Users/Public/Desktop",
          oldFile: "a.JSON",
          type: "folder" as const,
        },
        {
          from: "/Users/Public/Downloads/a.json",
          to: "/Users/Public/Documents/b.json",
          type: "moved" as const,
        },
        { path: "/Users/Public/Documents", type: "removed" as const },
        { path: "/Users/Public", type: "changed" as const },
        { path: `${CATALOGS_FOLDER}/notes.md`, type: "changed" as const },
        {
          path: "/Users/Public/Documents/Websites/a.json",
          type: "changed" as const,
        },
        {
          folder: "/Users/Public/Pictures/Holiday",
          newFile: "a.json",
          type: "folder" as const,
        },
      ].map(touchesSearchCatalogs)
    ).toStrictEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(CATALOG_FOLDERS).toContain(CATALOGS_FOLDER);
  });

  it("say how much is searched", () => {
    expect([countText(1, 1), countText(12, 2), countText(0, 0)]).toStrictEqual([
      "1 address in 1 catalog",
      "12 addresses in 2 catalogs",
      "0 addresses in 0 catalogs",
    ]);
  });
});
