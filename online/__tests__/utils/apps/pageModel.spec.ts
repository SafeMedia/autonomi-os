import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { renderPage } from "components/apps/AutonomiBrowser/functions";
import {
  hasRecord,
  joinRecord,
  nextRecord,
  type Page,
  type PageRecord,
  pageTitle,
  parsePage,
  plainText,
  serializeInlines,
  serializePage,
  splitRecord,
} from "utils/apps/pageModel";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const OTHER =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const POINTER = "d".repeat(64);
const ID = "1".repeat(32);
const WHEN = "2026-11-22T10:00:00.000Z";
const LATER = "2026-11-23T10:00:00.000Z";
const SITE_DIR = join(
  process.cwd(),
  "public/Users/Public/Documents/Websites/Lighthouse"
);

const roundTrip = (markdown: string): string =>
  serializePage(parsePage(markdown));

const lines = (...parts: string[]): string => `${parts.join("\n")}\n`;

describe("a page as Markdown", () => {
  beforeAll(() => {
    window.marked = jest.requireActual<Window["marked"]>(
      "public/Program Files/Marked/marked.min.js"
    );
    window.DOMPurify = jest.requireActual<Window["DOMPurify"]>(
      "public/Program Files/Marked/purify.min.js"
    );
  });

  it("reads and writes every block kind the browser renders, in one spelling", () => {
    const sample = lines(
      "# Title",
      "",
      `A paragraph with **bold**, *italic*, ~~struck~~ and \`code\`, a [link](autonomi://${ADDRESS}) and a [web link](https://example.com/ "Example").`,
      "",
      "Line one\\",
      "line two",
      "",
      "## Lists",
      "",
      "- one",
      "- two",
      "  - nested",
      "",
      "1. first",
      "2. second",
      "",
      "Then:",
      "",
      "7. seven",
      "8. eight",
      "",
      "Tasks:",
      "",
      "- [x] done",
      "- [ ] not yet",
      "",
      "Apart:",
      "",
      "- apart",
      "",
      "- from each other",
      "",
      "> A quote",
      ">",
      "> > inside",
      "",
      "```js",
      "const x = 1;",
      "```",
      "",
      "| Left | Right |",
      "|:--|--:|",
      "| a | b |",
      "",
      "---",
      "",
      '![Alt text](data:image/png;base64,AAAA "Title")',
      "",
      `![From the network](autonomi://${OTHER})`,
      "",
      "<details>",
      "<summary>More</summary>",
      "",
      "Hidden",
      "",
      "</details>",
      "",
      "Press <kbd>Ctrl</kbd>+<kbd>T</kbd> and H<sub>2</sub>O."
    );

    expect(roundTrip(sample)).toBe(sample);
  });

  it("reads the blocks Marked gives into the model", () => {
    const page = parsePage(
      lines(
        "# Head",
        "",
        "Text **bold *both***",
        "",
        "- [ ] task",
        "",
        "| a |",
        "|---|",
        "| b |"
      )
    );

    expect(page.blocks).toStrictEqual([
      {
        inlines: [{ kind: "text", marks: [], text: "Head" }],
        kind: "heading",
        level: 1,
      },
      {
        inlines: [
          { kind: "text", marks: [], text: "Text " },
          { kind: "text", marks: ["bold"], text: "bold " },
          { kind: "text", marks: ["bold", "italic"], text: "both" },
        ],
        kind: "paragraph",
      },
      {
        items: [
          {
            blocks: [
              {
                inlines: [{ kind: "text", marks: [], text: "task" }],
                kind: "paragraph",
              },
            ],
            checked: false,
          },
        ],
        kind: "list",
        loose: false,
        ordered: false,
        start: 1,
      },
      {
        align: ["none"],
        header: [[{ kind: "text", marks: [], text: "a" }]],
        kind: "table",
        rows: [[[{ kind: "text", marks: [], text: "b" }]]],
      },
    ]);
  });

  it("escapes text that Markdown would read as marks, and only that", () => {
    const page: Page = {
      blocks: [
        {
          inlines: [
            {
              kind: "text",
              marks: [],
              text: "# not a heading, 2 * 3, snake_case, _under_, a [bracket], <b>, AT&T, &copy; and \\ a backslash",
            },
          ],
          kind: "paragraph",
        },
        {
          inlines: [{ kind: "text", marks: [], text: "- not a list" }],
          kind: "paragraph",
        },
        {
          inlines: [{ kind: "text", marks: [], text: "1. not numbered" }],
          kind: "paragraph",
        },
      ],
    };
    const markdown = serializePage(page);

    expect(markdown).toBe(
      lines(
        String.raw`\# not a heading, 2 \* 3, snake_case, \_under\_, a \[bracket\], \<b>, AT&T, \&copy; and \\ a backslash`,
        "",
        String.raw`\- not a list`,
        "",
        String.raw`1\. not numbered`
      )
    );
    expect(parsePage(markdown)).toStrictEqual(page);
    expect(renderPage(markdown).html).toContain(
      String.raw`# not a heading, 2 * 3, snake_case, _under_, a [bracket], &lt;b&gt;, AT&amp;T, &amp;copy; and \ a backslash`
    );
  });

  it("keeps white space outside the marks, where a delimiter takes", () => {
    expect(
      serializeInlines([
        { kind: "text", marks: [], text: "a" },
        { kind: "text", marks: ["bold"], text: " b " },
        { kind: "text", marks: ["code"], text: "`tick`" },
      ])
    ).toBe("a **b** `` `tick` ``");
  });

  it("writes a hard break as a backslash, and as <br> in a table cell", () => {
    const page: Page = {
      blocks: [
        {
          inlines: [
            { kind: "text", marks: [], text: "one" },
            { kind: "break" },
            { kind: "text", marks: [], text: "two" },
          ],
          kind: "paragraph",
        },
        {
          align: ["none"],
          header: [[{ kind: "text", marks: [], text: "a" }]],
          kind: "table",
          rows: [
            [
              [
                { kind: "text", marks: [], text: "b" },
                { kind: "break" },
                { kind: "text", marks: [], text: "c | d" },
              ],
            ],
          ],
        },
      ],
    };
    const markdown = serializePage(page);

    expect(markdown).toBe(
      lines("one\\", "two", "", "| a |", "|---|", String.raw`| b<br>c \| d |`)
    );
    expect(roundTrip(markdown)).toBe(markdown);
  });

  it("drops an empty paragraph and keeps at least one block", () => {
    expect(
      serializePage({ blocks: [{ inlines: [], kind: "paragraph" }] })
    ).toBe("");
    expect(parsePage("").blocks).toStrictEqual([
      { inlines: [], kind: "paragraph" },
    ]);
    expect(parsePage("-\n").blocks[0]).toStrictEqual({
      items: [{ blocks: [{ inlines: [], kind: "paragraph" }] }],
      kind: "list",
      loose: false,
      ordered: false,
      start: 1,
    });
  });

  it("fences code with more backticks than the code has, and keeps an indented block as a fenced one", () => {
    const page: Page = {
      blocks: [{ kind: "code", language: "md", text: "```\nfence\n```" }],
    };
    const markdown = serializePage(page);

    expect(markdown).toBe(lines("````md", "```", "fence", "```", "````"));
    expect(parsePage(markdown)).toStrictEqual(page);
    expect(roundTrip("    indented\n")).toBe(lines("```", "indented", "```"));
  });

  it("reads Windows line ends, entities and a linked picture", () => {
    expect(roundTrip("# A\r\n\r\nB &amp; C\r\n")).toBe(
      lines("# A", "", "B & C")
    );
    expect(
      roundTrip(`[![alt](data:image/png;base64,AA)](autonomi://${ADDRESS})\n`)
    ).toBe(lines(`[![alt](data:image/png;base64,AA)](autonomi://${ADDRESS})`));
  });

  it("titles a page by its first heading, wherever it is, as the browser does", () => {
    expect(
      pageTitle(
        parsePage(lines("Intro", "", "> ## Quoted *heading*", "", "# Later"))
      )
    ).toBe("Quoted heading");
    expect(pageTitle(parsePage("No heading\n"))).toBe("");

    const [first] = parsePage("a ![x](data:image/png;base64,AA) b\n").blocks;

    expect(first.kind === "paragraph" ? plainText(first.inlines) : "").toBe(
      "a  b"
    );
  });

  describe("the publishing record", () => {
    const record: PageRecord = {
      id: ID,
      lasting: POINTER,
      published: WHEN,
      versions: [{ address: ADDRESS, published: WHEN }],
    };

    it("rides at the end of the file as a comment, and reads back", () => {
      const text = joinRecord("# Page\n\nText\n", record);

      expect(text).toBe(
        `# Page\n\nText\n\n<!-- site-maker ${JSON.stringify(record)} -->\n`
      );
      expect(splitRecord(text)).toStrictEqual({
        body: "# Page\n\nText",
        record,
      });
      expect(renderPage(text).html).not.toContain("site-maker");
      expect(renderPage(text).html).not.toContain(POINTER);
    });

    it("reads under the mark it had while Site Maker was called Page Maker, and is written back under the new one", () => {
      const text = `# Page\n\nText\n\n<!-- page-maker ${JSON.stringify(record)} -->\n`;
      const { body, record: read } = splitRecord(text);

      expect({ body, record: read }).toStrictEqual({
        body: "# Page\n\nText",
        record,
      });
      expect(joinRecord(body, read)).toBe(
        joinRecord("# Page\n\nText\n", record)
      );
      expect(joinRecord(body, read)).toContain("<!-- site-maker {");
      expect(renderPage(text).html).not.toContain("page-maker");
    });

    it("writes nothing for a page without one, and drops a comment that does not read", () => {
      expect(joinRecord("# Page\n", undefined)).toBe("# Page\n");
      expect(joinRecord("", { versions: [] })).toBe("");
      expect(hasRecord({ versions: [] })).toBe(false);
      expect(
        splitRecord("# Page\n\n<!-- site-maker {not json} -->\n")
      ).toStrictEqual({
        body: "# Page",
        record: undefined,
      });
      expect(
        splitRecord(
          `# Page\n\n<!-- site-maker {"id":"short","lasting":"${POINTER}","versions":[{"address":"x"}]} -->\n`
        ).record
      ).toStrictEqual({ lasting: POINTER, versions: [] });
    });

    it("keeps a comment of its own that is not at the end as part of the page", () => {
      const text = `<!-- site-maker {"versions":[]} -->\n\n# Page\n`;

      expect(splitRecord(text)).toStrictEqual({ body: text });
    });

    it("makes the record of the next copy: published now, the copy before added to the versions", () => {
      expect(nextRecord(undefined, undefined, WHEN)).toStrictEqual({
        published: WHEN,
        versions: [],
      });
      expect(
        nextRecord({ published: WHEN, versions: [] }, OTHER, LATER)
      ).toStrictEqual({
        published: LATER,
        versions: [{ address: OTHER, published: WHEN }],
      });
      expect(nextRecord(record, ADDRESS, LATER).versions).toStrictEqual(
        record.versions
      );
      expect(nextRecord({ versions: [] }, OTHER, LATER).versions).toStrictEqual(
        []
      );
    });

    it("keeps the lasting address a page is published at, or the one it had", () => {
      expect(
        nextRecord(undefined, undefined, WHEN, { address: POINTER, id: ID })
      ).toStrictEqual({
        id: ID,
        lasting: POINTER,
        published: WHEN,
        versions: [],
      });
      expect(nextRecord(record, OTHER, LATER)).toStrictEqual({
        id: ID,
        lasting: POINTER,
        published: LATER,
        versions: [...record.versions, { address: OTHER, published: WHEN }],
      });
    });
  });

  describe("the example website", () => {
    const pages = readdirSync(SITE_DIR).filter((name) => name.endsWith(".md"));

    it.each(pages)(
      "%s reads and writes to the same page, with the same title",
      (name) => {
        const text = readFileSync(join(SITE_DIR, name), "utf8");
        const once = roundTrip(text);

        expect(roundTrip(once)).toBe(once);
        expect(renderPage(once).title).toBe(renderPage(text).title);
        expect(renderPage(once).autonomiImages).toStrictEqual(
          renderPage(text).autonomiImages
        );
      }
    );
  });
});
