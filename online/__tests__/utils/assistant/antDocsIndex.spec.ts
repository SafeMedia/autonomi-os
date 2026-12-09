/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import * as scriptModule from "scripts/antDocsIndex";
import initSqlJs, { type SqlValue } from "sql.js";
import { AntDocsDb } from "utils/assistant/docsDb";
import { cutPassages, tidyText } from "utils/assistant/fts";


type Built = {
  bytes: number;
  changed: string[];
  date?: string;
  docs: number;
  out: string;
  passages: number;
  written: boolean;
};
type Script = {
  buildDocsIndex: (options: { folder: string; out?: string }) => Promise<Built>;
  cutPassages: (text: string, max?: number) => string[];
  tidyText: (text: string) => string;
};

const script = scriptModule as unknown as Script;

const PART_1 = [
  "> This is part 1 of 2 of the full documentation (pages 1–4 of 5).",
  "> Next part: https://docs.autonomi.com/llms-full.txt/1",
  "",
  "# Autonomi Docs",
  "",
  "Understanding the network.",
  "",
  "<table><tr><td><h3>Start a Node</h3></td><td>Add your spare <b>hard drive</b> space &#x26; earn</td></tr></table>",
  "",
  "# FAQs",
  "",
  '{% hint style="info" %}',
  "**Reads are free.** See the [token page](/token).",
  "{% endhint %}",
  "",
  "## Can I delete a file?",
  "",
  "No: uploads are permanent.",
  "",
  "```sh",
  "# not a heading: a comment in code",
  "ant file upload notes.txt",
  "```",
  "",
  "# Payment Model",
  "",
  "You pay once, when you upload.",
  "",
  "# FAQs",
  "",
  "Questions about the token.",
  "",
  "## Can I delete a file?",
  "",
  "Tokens are not files.",
  "",
  "---",
  "",
  "[Next Page](https://docs.autonomi.com/llms-full.txt/1)",
  "",
].join("\n");
const PART_2 =
  "> This is part 2 of 2 of the full documentation.\n\n# Glossary\n\n**Chunk**: a piece of a file.\n";
const PAGES = [
  "# Autonomi",
  "",
  "## Learn",
  "",
  "- [Autonomi Docs](https://docs.autonomi.com/index.md): The start.",
  "- [FAQs](https://docs.autonomi.com/introduction/faqs.md)",
  "- [Payment Model](https://docs.autonomi.com/developers/core-concepts/payment-model.md)",
  "- [FAQs](https://docs.autonomi.com/token/faqs.md)",
  "- [Glossary](https://docs.autonomi.com/glossary.md)",
  "",
].join("\n");
const DEVELOPERS =
  "# Autonomi Developers\n\n> Give your agent Autonomi.\n\n## Operating rules\n\n- Reads are free.\n- Writes cost real money.\n";
const FACTS = JSON.stringify({
  _meta: { maintainer: "someone" },
  cli: {
    commands: { cost: "ant file cost <file>", verified: true },
    sources: ["https://docs.autonomi.com"],
  },
  network: { name: "Autonomi", reads_are_free: true, verified_date: "x" },
  registry_checks: [{ url: "https://pypi.org/pypi/antd/json" }],
});
const SKILL =
  '---\nname: autonomi\ndescription: "Use the Autonomi network for the user."\nlicense: MIT OR Apache-2.0\n---\n\n# Autonomi\n\nAutonomi is a data network.\n\n## Keys and money\n\nNever ask for a private key.\n';
const LONG_SECTION = Array.from(
  { length: 12 },
  (_, index) =>
    `Paragraph ${index + 1} of the long section says what the OS does with files, in plain words, at some length.`
).join("\n\n");
const HELP = `# Autonomi OS help\n\nThe OS runs in your browser.\n\n## DBViewer\n\nReads, searches and edits database files.\n\n## A long section\n\n${LONG_SECTION}\n`;

const DOCS_FILES: Record<
  string,
  { licence: string; text: string; url: string }
> = {
  "autonomi-developers.md": {
    licence: "Not stated by the site",
    text: DEVELOPERS,
    url: "https://developers.autonomi.com/llms.txt",
  },
  "autonomi-docs-2.md": {
    licence: "Not stated by the site",
    text: PART_2,
    url: "https://docs.autonomi.com/llms-full.txt/1",
  },
  "autonomi-docs-pages.md": {
    licence: "Not stated by the site",
    text: PAGES,
    url: "https://docs.autonomi.com/llms.txt",
  },
  "autonomi-docs.md": {
    licence: "Not stated by the site",
    text: PART_1,
    url: "https://docs.autonomi.com/llms-full.txt",
  },
  "autonomi-facts.json": {
    licence: "Not stated by the site",
    text: FACTS,
    url: "https://developers.autonomi.com/facts.json",
  },
  "skill/LICENSE-MIT": {
    licence: "MIT OR Apache-2.0",
    text: "MIT License\n",
    url: "https://raw.githubusercontent.com/WithAutonomi/skills/c0ffee/LICENSE-MIT",
  },
  "skill/SKILL.md": {
    licence: "MIT OR Apache-2.0",
    text: SKILL,
    url: "https://raw.githubusercontent.com/WithAutonomi/skills/c0ffee/skills/autonomi/SKILL.md",
  },
};

let folder: string;

const write = (path: string, text: string): void => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), text);
};

const NOTICE =
  "> Autonomi OS: this copy of docs.autonomi.com's text is as fetched on 2026-11-04 except that its 2 pictures were removed (they were links to other websites). Licence: Apache-2.0 OR MIT, see licences/.";

const writeFixture = (withSnapshot = true, notice = ""): void => {
  write("os-help.md", HELP);

  if (!withSnapshot) return;

  const files = Object.entries(DOCS_FILES).map(
    ([path, file]): [string, (typeof DOCS_FILES)[string]] => [
      path,
      notice && path.endsWith(".md")
        ? { ...file, text: `${notice}\n\n${file.text}` }
        : file,
    ]
  );

  files.forEach(([path, { text }]) => write(`docs/${path}`, text));
  write(
    "docs/SNAPSHOT.json",
    JSON.stringify({
      date: "2026-11-04",
      files: files.map(([path, { licence, text, url }]) => ({
        bytes: Buffer.byteLength(text),
        licence,
        path,
        sha256: createHash("sha256").update(text).digest("hex"),
        source: "fixture",
        url,
      })),
      sources: [{ commit: "c0ffee", name: "github.com/WithAutonomi/skills" }],
    })
  );
};

const rows = async (sql: string): Promise<SqlValue[][]> => {
  const SQL = await initSqlJs();
  const db = new SQL.Database(readFileSync(join(folder, "docs.sqlite")));

  try {
    return db.exec(sql)[0]?.values ?? [];
  } finally {
    db.close();
  }
};

const build = (): Promise<Built> => script.buildDocsIndex({ folder });

const load = async (): Promise<AntDocsDb> => {
  writeFixture();
  await build();

  return AntDocsDb.load(
    await initSqlJs(),
    readFileSync(join(folder, "docs.sqlite"))
  ) as AntDocsDb;
};

describe("the index of the documentation and the OS's help (Ant's docs)", () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "ant-docs-index-"));
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  describe("built from a snapshot", () => {
    it("makes the same bytes from the same files, and writes only when they change", async () => {
      writeFixture();

      const first = await build();
      const bytes = readFileSync(first.out);
      const second = await build();
      const again = readFileSync(second.out);

      write("os-help.md", `${HELP}\n## Another\n\nMore help.\n`);

      const third = await build();

      expect(first).toMatchObject({ date: "2026-11-04", written: true });
      expect(second.written).toBe(false);
      expect(again.equals(bytes)).toBe(true);
      expect(third.written).toBe(true);
    });

    it("holds the tables of its format", async () => {
      writeFixture();

      const { docs, passages } = await build();

      expect(
        Object.fromEntries(await rows("SELECT key, value FROM meta"))
      ).toStrictEqual({
        docs: String(docs),
        format: "autonomi-os-ant-docs",
        passages: String(passages),
        snapshot: "2026-11-04",
        version: "1",
      });
      expect(
        (await rows("PRAGMA table_info(docs)")).map(([, name]) => name)
      ).toStrictEqual(["id", "source", "title", "url", "licence", "file"]);
      expect(
        (await rows("PRAGMA table_info(passages)")).map(([, name]) => name)
      ).toStrictEqual(["id", "docId", "heading", "occurrence", "text"]);
      await expect(
        rows("SELECT sql FROM sqlite_master WHERE name = 'passages_fts'")
      ).resolves.toStrictEqual([
        [
          'CREATE VIRTUAL TABLE passages_fts USING fts4(content="", title, heading, text, tokenize=unicode61 "remove_diacritics=2")',
        ],
      ]);
    });

    it("cuts the documentation at its pages, each with its URL from the pages' list, in order", async () => {
      writeFixture();
      await build();

      await expect(
        rows(
          "SELECT title, url, file FROM docs WHERE source = 'autonomi-docs' ORDER BY id"
        )
      ).resolves.toStrictEqual([
        [
          "Autonomi Docs",
          "https://docs.autonomi.com/",
          "/System/Ant/docs/autonomi-docs.md",
        ],
        [
          "FAQs",
          "https://docs.autonomi.com/introduction/faqs",
          "/System/Ant/docs/autonomi-docs.md",
        ],
        [
          "Payment Model",
          "https://docs.autonomi.com/developers/core-concepts/payment-model",
          "/System/Ant/docs/autonomi-docs.md",
        ],
        [
          "FAQs",
          "https://docs.autonomi.com/token/faqs",
          "/System/Ant/docs/autonomi-docs.md",
        ],
        [
          "Glossary",
          "https://docs.autonomi.com/glossary",
          "/System/Ant/docs/autonomi-docs-2.md",
        ],
      ]);
    });

    it("gives each passage its section's heading, and which heading of that text in its file it is", async () => {
      writeFixture();
      await build();

      await expect(
        rows(
          "SELECT p.heading, p.occurrence, p.text FROM passages p JOIN docs d ON d.id = p.docId WHERE d.title = 'FAQs' ORDER BY p.id"
        )
      ).resolves.toStrictEqual([
        ["FAQs", 1, "Reads are free. See the token page."],
        [
          "Can I delete a file?",
          1,
          "No: uploads are permanent.\n\n# not a heading: a comment in code\nant file upload notes.txt",
        ],
        ["FAQs", 2, "Questions about the token."],
        ["Can I delete a file?", 2, "Tokens are not files."],
      ]);
    });

    it("makes Markdown plain: HTML's tags out, its entities read, a part's own lines and its Next Page link left out", async () => {
      writeFixture();
      await build();

      const texts = (await rows("SELECT text FROM passages ORDER BY id")).map(
        ([text]) => String(text)
      );

      expect(texts[0]).toBe(
        "Understanding the network.\n\nStart a Node\nAdd your spare hard drive space & earn"
      );
      expect(texts.join("\n")).not.toContain("part 1 of 2");
      expect(texts.join("\n")).not.toContain("Next Page");
      expect(texts.join("\n")).not.toContain("{%");
    });

    it("cuts a section into passages of at most 800 characters, exactly as Ant cuts the user's files", async () => {
      writeFixture();
      await build();

      const long = (
        await rows(
          "SELECT text FROM passages WHERE heading = 'A long section' ORDER BY id"
        )
      ).map(([text]) => String(text));
      const samples = [
        LONG_SECTION,
        "One line.\nAnother line.\n\n\n\nA paragraph after blank lines.   With  spaces.",
        `${"word ".repeat(400)}\n\n${"x".repeat(1900)}`,
      ];

      expect(long.length).toBeGreaterThan(1);
      expect(long.every((text) => text.length <= 800)).toBe(true);
      expect(long).toStrictEqual(cutPassages(LONG_SECTION));
      expect(samples.map((text) => script.cutPassages(text))).toStrictEqual(
        samples.map((text) => cutPassages(text))
      );
      expect(samples.map((text) => script.tidyText(text))).toStrictEqual(
        samples.map((text) => tidyText(text))
      );
    });

    it("gives the facts by their top keys, without the keys about checking them, and the skill with its description first", async () => {
      writeFixture();
      await build();

      await expect(
        rows(
          "SELECT p.heading, p.text FROM passages p JOIN docs d ON d.id = p.docId WHERE d.title = 'Autonomi facts' ORDER BY p.id"
        )
      ).resolves.toStrictEqual([
        ["cli", "commands.cost: ant file cost <file>"],
        ["network", "name: Autonomi\nreads_are_free: true"],
      ]);
      await expect(
        rows(
          "SELECT d.title, p.heading, p.text FROM passages p JOIN docs d ON d.id = p.docId WHERE d.source = 'autonomi-skill' ORDER BY p.id"
        )
      ).resolves.toStrictEqual([
        [
          "Autonomi",
          "Autonomi",
          "Use the Autonomi network for the user.\n\nAutonomi is a data network.",
        ],
        ["Autonomi", "Keys and money", "Never ask for a private key."],
      ]);
      await expect(
        rows("SELECT count(*) FROM docs WHERE file LIKE '%LICENSE%'")
      ).resolves.toStrictEqual([[0]]);
    });

    it("indexes the OS's help alone without a snapshot, and names the files that differ from SNAPSHOT.json", async () => {
      writeFixture(false);

      const alone = await build();

      writeFixture();
      write("docs/autonomi-developers.md", `${DEVELOPERS}\nChanged by hand.\n`);

      const { changed } = await build();

      expect(alone).toMatchObject({ docs: 1 });
      expect(alone.date).toBeUndefined();
      expect(changed).toStrictEqual(["autonomi-developers.md"]);
    });

    it("never indexes the line a changed file begins with: the same database with it as without it, the skill's front matter still read", async () => {
      writeFixture();
      await build();
      writeFixture(true, NOTICE);

      const noticed = await build();

      expect(noticed).toMatchObject({ changed: [], written: false });
      await expect(
        rows(
          "SELECT count(*) FROM passages WHERE text LIKE '%Autonomi OS: this copy%'"
        )
      ).resolves.toStrictEqual([[0]]);
    });
  });

  describe("read in Ant's worker", () => {
    it("finds Autonomi's documentation and the OS's help, each origin asked on its own", async () => {
      const db = await load();
      const help = db.search("dbviewer*", 5, ["help"]);

      expect(help).toStrictEqual([
        {
          file: "/System/Ant/os-help.md",
          heading: "DBViewer",
          occurrence: 1,
          origin: "help",
          rank: expect.any(Number) as number,
          text: "Reads, searches and edits database files.",
          title: "Autonomi OS help",
        },
      ]);
      expect(db.search("dbviewer*", 5, ["autonomi"])).toStrictEqual([]);
      expect(
        db
          .search("delete*", 5, ["autonomi"])
          .map(({ heading, url }) => [heading, url])
      ).toStrictEqual([
        ["Can I delete a file?", "https://docs.autonomi.com/introduction/faqs"],
        ["Can I delete a file?", "https://docs.autonomi.com/token/faqs"],
      ]);

      db.close();
    });

    it("ranks the best first, finds nothing for a query FTS4 cannot read, and says what it holds", async () => {
      const db = await load();
      const ranks = db.search("free* OR file*", 10).map(({ rank }) => rank);

      expect(ranks).toStrictEqual([...ranks].sort((a, b) => b - a));
      expect(db.search('"unclosed', 5)).toStrictEqual([]);
      expect(db.summary()).toMatchObject({ snapshot: "2026-11-04" });

      db.close();
    });

    it("opens only a database of its format", async () => {
      const SQL = await initSqlJs();
      const other = new SQL.Database();

      other.exec(
        "CREATE TABLE meta (key TEXT, value TEXT); INSERT INTO meta VALUES ('format', 'autonomi-os-ant-index');"
      );

      expect(AntDocsDb.load(SQL, new Uint8Array([1, 2, 3]))).toBeUndefined();
      expect(AntDocsDb.load(SQL, other.export())).toBeUndefined();

      other.close();
    });
  });
});
