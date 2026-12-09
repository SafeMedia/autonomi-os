/**
 * @jest-environment node
 */
import initSqlJs from "sql.js";
import type * as AntIndex from "utils/assistant";
import type * as AntDocs from "utils/assistant/docs";
import { type DocPassageHit } from "utils/assistant/docsDb";
import { extractPassages } from "utils/assistant/extract";
import { AntIndexDb, type PassageHit } from "utils/assistant/indexDb";
import {
  bestOfEachFirst,
  docLabel,
  docPassages,
  docSourcesOf,
  filePassages,
  MAX_PASSAGES,
  MAX_PASSAGES_CHARS,
  oncePerSection,
  passageBlock,
  type PassageSearch,
  retrieve,
  type RetrievedPassage,
  sourceLabel,
  sourcesOf,
  withinBudget,
  withinReach,
} from "utils/assistant/retrieve";


jest.mock<Partial<typeof AntIndex>>("utils/assistant", () => ({
  searchAntIndex: () => Promise.resolve([]),
}));
jest.mock<Partial<typeof AntDocs>>("utils/assistant/docs", () => ({
  searchAntDocs: () => Promise.resolve([]),
}));

const DOCS = "/Users/Public/Documents";

const hit = (
  path: string,
  text: string,
  rank: number,
  ord = 1
): PassageHit => ({
  ord,
  path,
  rank,
  text,
});

const docHit = (
  title: string,
  heading: string,
  rank: number,
  origin: DocPassageHit["origin"] = "autonomi",
  text = `${heading} text`
): DocPassageHit => ({
  file:
    origin === "help"
      ? "/System/Ant/os-help.md"
      : "/System/Ant/docs/autonomi-docs.md",
  heading,
  occurrence: 1,
  origin,
  rank,
  text,
  title,
  ...(origin === "autonomi" && {
    url: `https://docs.autonomi.com/${title.toLowerCase().replaceAll(" ", "-")}`,
  }),
});

const files =
  (
    answers: Record<string, PassageHit[]>,
    asked: string[] = []
  ): PassageSearch =>
  (match) => {
    asked.push(match);

    return Promise.resolve(filePassages(answers[match] ?? []));
  };

const knowledge =
  (
    answers: Record<string, DocPassageHit[]>,
    asked: string[] = []
  ): PassageSearch =>
  (match) => {
    asked.push(match);

    return Promise.resolve(docPassages(answers[match] ?? []));
  };

const none: PassageSearch = () => Promise.resolve([]);

const passage = (
  label: string,
  length: number,
  rank = 1
): RetrievedPassage => ({
  label,
  rank,
  source: "files",
  text: "x".repeat(length),
});

describe("retrieval for a question", () => {
  it("asks the strict query, and gives its passages with their files", async () => {
    const asked: string[] = [];
    const retrieval = await retrieve(
      "What about my trip to Lisbon?",
      {},
      {
        docs: none,
        files: files(
          {
            "trip* AND lisbon*": [
              hit(`${DOCS}/lisbon.md`, "Our trip to Lisbon", 2),
            ],
          },
          asked
        ),
      }
    );

    expect(asked).toStrictEqual(["trip* AND lisbon*"]);
    expect(retrieval).toStrictEqual({
      loose: false,
      matched: { docs: 0, files: 1 },
      passages: [
        {
          label: `${DOCS}/lisbon.md`,
          path: `${DOCS}/lisbon.md`,
          rank: 2,
          source: "files",
          text: "Our trip to Lisbon",
        },
      ],
      searched: { docs: false, files: true },
    });
  });

  it("asks the loose query when no source matched the strict one, and gives nothing when it matches nothing", async () => {
    const asked: string[] = [];
    const source = files(
      { "trip* OR porto*": [hit(`${DOCS}/porto.md`, "Porto", 1)] },
      asked
    );

    const found = await retrieve(
      "trip porto",
      {},
      { docs: none, files: source }
    );
    const notFound = await retrieve(
      "sintra palace",
      {},
      { docs: none, files: source }
    );

    expect(asked).toStrictEqual([
      "trip* AND porto*",
      "trip* OR porto*",
      "sintra* AND palace*",
      "sintra* OR palace*",
    ]);
    expect(found).toMatchObject({
      loose: true,
      passages: [{ path: `${DOCS}/porto.md` }],
    });
    expect(notFound.passages).toStrictEqual([]);
  });

  it("asks nothing for a question of stop words, or while no source is wanted", async () => {
    const asked: string[] = [];
    const sources = { docs: knowledge({}, asked), files: files({}, asked) };

    await expect(
      retrieve("What is this?", { docs: true }, sources)
    ).resolves.toMatchObject({
      passages: [],
    });
    await expect(
      retrieve("lisbon", { files: false }, sources)
    ).resolves.toStrictEqual({
      loose: false,
      matched: { docs: 0, files: 0 },
      passages: [],
      searched: { docs: false, files: false },
    });
    expect(asked).toStrictEqual([]);
  });

  it("asks both sources, ranks their passages together, and says how many each matched", async () => {
    const { matched, passages, searched } = await retrieve(
      "upload",
      { docs: true, files: true },
      {
        docs: knowledge({
          "upload*": [
            docHit("Payment Model", "Pay once on upload", 5),
            docHit("Autonomi OS help", "Upload a file", 3, "help"),
          ],
        }),
        files: files({
          "upload*": [
            hit(`${DOCS}/a.md`, "upload notes", 4),
            hit(`${DOCS}/b.md`, "more upload notes", 2),
          ],
        }),
      }
    );

    expect(searched).toStrictEqual({ docs: true, files: true });
    expect(matched).toStrictEqual({ docs: 2, files: 2 });
    expect(passages.map(({ label }) => label)).toStrictEqual([
      "Payment Model › Pay once on upload",
      `${DOCS}/a.md`,
      "Autonomi OS help › Upload a file",
      `${DOCS}/b.md`,
    ]);
  });
});

describe("the best of each origin first", () => {
  it("gives a passage of the documentation when the user's files rank higher and would fill the budget", async () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      hit(`${DOCS}/${index}.md`, `pointer note ${index}`, 20 - index)
    );
    const { passages } = await retrieve(
      "pointer",
      { docs: true, files: true },
      {
        docs: knowledge({
          "pointer*": [docHit("Browser SDK", "Pointers", 2)],
        }),
        files: files({ "pointer*": many }),
      }
    );

    expect(passages).toHaveLength(MAX_PASSAGES);
    expect(passages.filter(({ source }) => source === "docs")).toHaveLength(1);
    expect(passages[1]).toMatchObject({
      label: "Browser SDK › Pointers",
      source: "docs",
    });
  });

  it("gives a passage of the user's files when the documentation ranks higher, and one of the OS's help too", async () => {
    const docs = Array.from({ length: 10 }, (_, index) =>
      docHit(`Page ${index}`, "Uploads", 30 - index)
    );
    const { passages } = await retrieve(
      "uploads",
      { docs: true, files: true },
      {
        docs: knowledge({
          "upload*": [
            ...docs,
            docHit("Autonomi OS help", "Uploads", 1, "help"),
          ],
        }),
        files: files({ "upload*": [hit(`${DOCS}/todo.md`, "uploads", 2)] }),
      }
    );

    expect(passages.map(({ label }) => label).slice(0, 3)).toStrictEqual([
      "Page 0 › Uploads",
      `${DOCS}/todo.md`,
      "Autonomi OS help › Uploads",
    ]);
    expect(passages).toHaveLength(MAX_PASSAGES);
  });

  it("puts the files' and the help's passages before the rest of Autonomi's documentation, after the seats", () => {
    const ranked = [
      ...docPassages([
        docHit("D1", "H", 9),
        docHit("D2", "H", 8),
        docHit("D3", "H", 7),
        docHit("Help", "One", 6, "help"),
        docHit("Help", "Two", 5, "help"),
      ]),
      ...filePassages([hit("/f1", "f1", 4), hit("/f2", "f2", 3)]),
    ];

    expect(bestOfEachFirst(ranked).map(({ label }) => label)).toStrictEqual([
      "D1 › H",
      "Help › One",
      "/f1",
      "Help › Two",
      "/f2",
      "D2 › H",
      "D3 › H",
    ]);
  });

  it("moves the best of each origin to the front in their order of rank, the rest staying in theirs", () => {
    const ranked = [
      ...filePassages([hit("/a", "a", 9), hit("/b", "b", 8)]),
      ...docPassages([docHit("T", "H", 7)]),
      ...filePassages([hit("/c", "c", 6)]),
      ...docPassages([docHit("Help", "S", 5, "help")]),
    ];

    expect(bestOfEachFirst(ranked).map(({ label }) => label)).toStrictEqual([
      "/a",
      "T › H",
      "Help › S",
      "/b",
      "/c",
    ]);
  });
});

describe("no passage for a word alone", () => {
  it("leaves out a passage scoring under 30 % of its origin's best, never an origin's seat", () => {
    const ranked = [
      ...filePassages([hit("/a", "a", 10)]),
      ...docPassages([docHit("T1", "H", 5)]),
      ...filePassages([hit("/c", "c", 3), hit("/b", "b", 2.9)]),
      ...docPassages([docHit("T2", "H", 1), docHit("Help", "S", 0.5, "help")]),
    ];

    expect(withinReach(ranked).map(({ label }) => label)).toStrictEqual([
      "/a",
      "T1 › H",
      "/c",
      "Help › S",
    ]);
  });

  it("gives one passage for each section of the documentation and the help, its best, and every passage of a file", () => {
    const ranked = [
      ...docPassages([
        docHit("gRPC Services", "PrepareUploadResponse (shared)", 6.4),
        docHit("gRPC Services", "PrepareUploadResponse (shared)", 6.4),
        docHit("Token Supply", "Autonomi Foundation", 4.6),
      ]),
      ...filePassages([hit("/notes.md", "one", 3), hit("/notes.md", "two", 2)]),
    ];

    expect(oncePerSection(ranked).map(({ label }) => label)).toStrictEqual([
      "gRPC Services › PrepareUploadResponse (shared)",
      "Token Supply › Autonomi Foundation",
      "/notes.md",
      "/notes.md",
    ]);
  });

  it("asks the sources as before, and gives what is left once the weak and the repeated are out", async () => {
    const { matched, passages } = await retrieve(
      "share",
      { docs: true, files: true },
      {
        docs: knowledge({
          "share*": [
            docHit("Autonomi OS help", "Share a file", 9.8, "help"),
            docHit("gRPC Services", "PrepareUploadResponse (shared)", 6.4),
            docHit("gRPC Services", "PrepareUploadResponse (shared)", 6.4),
            docHit("Token Supply", "Autonomi Foundation", 4.6),
            docHit("Autonomi OS help", "AutoTube", 3.3, "help"),
            docHit("Autonomi OS help", "Old notes", 2, "help"),
          ],
        }),
        files: files({ "share*": [hit(`${DOCS}/share.md`, "share", 1)] }),
      }
    );

    expect(matched).toStrictEqual({ docs: 6, files: 1 });
    expect(passages.map(({ label }) => label)).toStrictEqual([
      "Autonomi OS help › Share a file",
      "gRPC Services › PrepareUploadResponse (shared)",
      `${DOCS}/share.md`,
      "Autonomi OS help › AutoTube",
      "Token Supply › Autonomi Foundation",
    ]);
  });
});

describe("the passages' budget", () => {
  it("gives at most 6 passages", () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      passage(`${DOCS}/${index}.md`, 100)
    );

    expect(withinBudget(many)).toHaveLength(MAX_PASSAGES);
  });

  it("gives at most 7,000 characters as framed, passing over one that does not fit", () => {
    const chosen = withinBudget([
      passage("/a", 3000),
      passage("/b", 3000),
      passage("/c", 3000),
      passage("/d", 500),
    ]);
    const framed = chosen
      .map((one, index) => passageBlock(index + 1, one))
      .join("\n\n");

    expect(chosen.map(({ label }) => label)).toStrictEqual(["/a", "/b", "/d"]);
    expect(framed.length).toBeLessThanOrEqual(MAX_PASSAGES_CHARS);
  });

  it("shares the budget between the two sources", async () => {
    const { passages } = await retrieve(
      "long",
      { docs: true, files: true },
      {
        docs: knowledge({
          "long*": [docHit("Doc", "Long", 3, "autonomi", "y".repeat(3000))],
        }),
        files: files({
          "long*": [
            hit("/a", "x".repeat(3000), 5),
            hit("/b", "x".repeat(3000), 4),
          ],
        }),
      }
    );
    const framed = passages
      .map((one, index) => passageBlock(index + 1, one))
      .join("\n\n");

    expect(passages.map(({ label }) => label)).toStrictEqual([
      "/a",
      "Doc › Long",
    ]);
    expect(framed.length).toBeLessThanOrEqual(MAX_PASSAGES_CHARS);
  });

  it("gives the same passage once", () => {
    expect(withinBudget([passage("/a", 10), passage("/a", 10)])).toHaveLength(
      1
    );
  });

  it("frames a passage as [n] and its label, its text on the next line", () => {
    expect(
      passageBlock(2, { label: `${DOCS}/notes.md`, text: "Tram 28" })
    ).toBe(`[2] ${DOCS}/notes.md\nTram 28`);
  });
});

describe("passages of Ant's knowledge", () => {
  it("are labelled with their title and heading, by their title alone in their intro", () => {
    expect(
      docLabel({ heading: "Pay once on upload", title: "Payment Model" })
    ).toBe("Payment Model › Pay once on upload");
    expect(docLabel({ heading: "Payment Model", title: "Payment Model" })).toBe(
      "Payment Model"
    );
  });

  it("keep where they are: the file, heading, which heading, origin, title and page", () => {
    expect(docPassages([docHit("Payment Model", "Pay once", 2)])).toStrictEqual(
      [
        {
          doc: {
            file: "/System/Ant/docs/autonomi-docs.md",
            heading: "Pay once",
            occurrence: 1,
            origin: "autonomi",
            title: "Payment Model",
            url: "https://docs.autonomi.com/payment-model",
          },
          label: "Payment Model › Pay once",
          rank: 2,
          source: "docs",
          text: "Pay once text",
        },
      ]
    );
  });

  it("make one Sources chip for a page of the documentation, one for each section of the OS's help, and none of the files", () => {
    const passages = [
      ...docPassages([
        docHit("Payment Model", "Pay once", 3),
        docHit("Payment Model", "Why it matters", 2),
        docHit("Autonomi OS help", "Upload a file", 2, "help"),
        docHit("Autonomi OS help", "Share a file", 1, "help"),
      ]),
      ...filePassages([hit("/f.md", "f", 1)]),
    ];

    expect(
      docSourcesOf({ passages }).map(({ heading, title }) => [title, heading])
    ).toStrictEqual([
      ["Payment Model", "Pay once"],
      ["Autonomi OS help", "Upload a file"],
      ["Autonomi OS help", "Share a file"],
    ]);
    expect(sourcesOf({ passages })).toStrictEqual(["/f.md"]);
  });
});

describe("retrieval on a real index", () => {
  it("gives the passages BM25 ranks best, the file with the word most often first", async () => {
    const index = AntIndexDb.create(await initSqlJs());

    index.put(
      { kind: "text", mtime: 1, path: `${DOCS}/a.md`, size: 1 },
      ["a.md", "lisbon once among other words here and there"],
      1
    );
    index.put(
      { kind: "text", mtime: 1, path: `${DOCS}/b.md`, size: 1 },
      ["b.md", "lisbon lisbon lisbon"],
      1
    );
    index.put(
      { kind: "text", mtime: 1, path: `${DOCS}/c.md`, size: 1 },
      ["c.md", "porto"],
      1
    );

    const { passages } = await retrieve(
      "Where did I write about Lisbon?",
      {},
      {
        docs: none,
        files: (match, limit) =>
          Promise.resolve(filePassages(index.search(match, limit))),
      }
    );

    expect(passages.map(({ path }) => path)).toStrictEqual([
      `${DOCS}/b.md`,
      `${DOCS}/a.md`,
    ]);

    index.close();
  });

  it("finds a picture by its name for a photo, its kind's common words in its name passage", async () => {
    const index = AntIndexDb.create(await initSqlJs());
    const put = (path: string, text: string): void => {
      const { kind, passages } = extractPassages(
        { mtime: 1, path, size: 9055 },
        { bytes: new TextEncoder().encode(text), type: "bytes" }
      );

      index.put({ kind, mtime: 1, path, size: 9055 }, passages, 1);
    };

    put("/Users/Public/Pictures/lisbon-beach.jpg", "");
    put(`${DOCS}/backup.ant`, "");
    put(`${DOCS}/notes/lisbon.md`, "Lisbon is built on seven hills.");
    put(`${DOCS}/harbour-photos.txt`, "harbour photos from Porto");

    const { loose, passages } = await retrieve(
      "photo from Lisbon",
      {},
      {
        docs: none,
        files: (match, limit) =>
          Promise.resolve(filePassages(index.search(match, limit))),
      }
    );

    expect(loose).toBe(false);
    expect(passages.map(({ path }) => path)).toStrictEqual([
      "/Users/Public/Pictures/lisbon-beach.jpg",
    ]);

    index.close();
  });
});

describe("a source chip's name", () => {
  it("is the path inside the folder of the user's home, else the name", () => {
    expect(sourceLabel(`${DOCS}/notes/lisbon.md`)).toBe("notes/lisbon.md");
    expect(sourceLabel(`${DOCS}/trips.sqlite`)).toBe("trips.sqlite");
    expect(sourceLabel("/Users/Public/Desktop/todo.txt")).toBe("todo.txt");
    expect(sourceLabel("/elsewhere/file.txt")).toBe("file.txt");
  });
});
