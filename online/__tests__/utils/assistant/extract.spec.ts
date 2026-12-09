/**
 * @jest-environment node
 */
import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { transformSync } from "esbuild";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { encodeManifest, singleFileManifest } from "utils/apps/antManifest";
import {
  antToText,
  databaseToText,
  decodeEntities,
  decodeText,
  delimitedToText,
  extractPassages,
  type FileContent,
  type FileFacts,
  htmlToText,
  jsonLinesToText,
  jsonToText,
  kindOf,
  MAX_INDEXED_FILE_BYTES,
  MAX_PDF_PAGES,
  namePassage,
  pdfPagesToText,
  xmlToText,
} from "utils/assistant/extract";
import { type PdfReader, readPdfPages } from "utils/assistant/pdfPages";


const ROOT = process.cwd();
const PDFJS_FOLDER = join(ROOT, "public", "Program Files", "PDF.js");
const DOCS = "/Users/Public/Documents";
const DAY = Date.UTC(2026, 9, 1, 12);

let SQL: SqlJsStatic;

const factsOf = (
  path: string,
  size = 2048,
  extra: Partial<FileFacts> = {}
): FileFacts => ({
  mtime: DAY,
  path,
  size,
  ...extra,
});

const bytesOf = (text: string): FileContent => ({
  bytes: new TextEncoder().encode(text),
  type: "bytes",
});

const passagesOf = (path: string): string[] =>
  extractPassages(factsOf(path), bytesOf("ignored"), SQL).passages;

const utf16le = (text: string): Uint8Array =>
  new Uint8Array([
    0xff,
    0xfe,
    ...[...text].flatMap((character) => {
      const code = character.codePointAt(0) ?? 0;

      return [code % 256, Math.floor(code / 256)];
    }),
  ]);

const textOf = (
  path: string,
  content: FileContent,
  extra?: Partial<FileFacts>
): string[] =>
  extractPassages(factsOf(path, 2048, extra), content, SQL).passages.slice(1);

const makePdf = (pages: readonly string[]): Uint8Array => {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${3 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  ];
  const font = 3 + pages.length * 2;

  pages.forEach((text, index) => {
    const stream = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + index * 2} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];

  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xref = pdf.length;

  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join(
      ""
    )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
};

const readWithOsPdfJs = (pdf: Uint8Array, maxPages: number): string[] => {
  const folder = mkdtempSync(join(tmpdir(), "ant-pdf-"));

  try {
    const source = readFileSync(
      join(ROOT, "utils", "assistant", "pdfPages.ts"),
      "utf8"
    );

    writeFileSync(
      join(folder, "pdfPages.mjs"),
      transformSync(source, { format: "esm", loader: "ts" }).code
    );
    writeFileSync(join(folder, "document.pdf"), pdf);
    writeFileSync(
      join(folder, "read.mjs"),
      `import { readFileSync } from "fs";
import { pathToFileURL } from "url";
import { readPdfPages } from "./pdfPages.mjs";
const folder = ${JSON.stringify(PDFJS_FOLDER)};
const pdfjs = await import(pathToFileURL(folder + "/pdf.min.mjs").href);
pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(folder + "/pdf.worker.min.mjs").href;
const data = new Uint8Array(readFileSync(process.argv[2]));
const pages = await readPdfPages((parameters) => pdfjs.getDocument({ ...parameters, enableScripting: false, isEvalSupported: false, verbosity: 0 }), data, Number(process.argv[3]));
process.stdout.write("\\n" + JSON.stringify(pages));
`
    );

    const output = execFileSync(
      process.execPath,
      [
        join(folder, "read.mjs"),
        join(folder, "document.pdf"),
        String(maxPages),
      ],
      { encoding: "utf8" }
    );

    return JSON.parse(output.slice(output.lastIndexOf("\n") + 1)) as string[];
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
};

describe("what Ant's index keeps of a file", () => {
  beforeAll(async () => {
    SQL = await initSqlJs();
  });

  describe("a file's name passage", () => {
    it("names the file, its folder, kind, size and day", () => {
      expect(
        namePassage(factsOf(`${DOCS}/notes/lisbon.md`, 2048), "text")
      ).toBe("lisbon.md · Documents/notes · text · 2 KB · 2026-10-01");
    });

    it("comes first for every file, and alone for pictures, sound, video and archives", () => {
      expect(
        passagesOf("/Users/Public/Pictures/Lisbon tram.jpg")
      ).toStrictEqual([
        "Lisbon tram.jpg · Pictures · picture (photo, image) · 2 KB · 2026-10-01",
      ]);
      expect(passagesOf("/Users/Public/Music/fado.mp3")).toStrictEqual([
        "fado.mp3 · Music · sound (audio, music, song) · 2 KB · 2026-10-01",
      ]);
      expect(passagesOf("/Users/Public/Videos/tram.mp4")).toStrictEqual([
        "tram.mp4 · Videos · video (film, movie, clip) · 2 KB · 2026-10-01",
      ]);
      expect(passagesOf(`${DOCS}/photos.zip`)).toStrictEqual([
        "photos.zip · Documents · archive (zip) · 2 KB · 2026-10-01",
      ]);
    });

    it("tells each kind by its extension, in any case", () => {
      expect(
        [
          "a.TXT",
          "b.tsv",
          "c.JSONL",
          "d.htm",
          "e.rs",
          "f.db",
          "g.ant",
          "h.bin",
        ].map(kindOf)
      ).toStrictEqual([
        "text",
        "tsv",
        "jsonl",
        "html",
        "code",
        "database",
        "ant",
        "other",
      ]);
    });
  });

  describe("text and code", () => {
    it("keeps text and code as written, cut into passages", () => {
      expect(
        textOf(`${DOCS}/notes.md`, bytesOf("# Lisbon\n\nTram 28 at 9."))
      ).toStrictEqual(["# Lisbon\n\nTram 28 at 9."]);
      expect(
        textOf(`${DOCS}/trip.py`, bytesOf("def budget():\n    return 1200\n"))
      ).toStrictEqual(["def budget():\nreturn 1200"]);
    });

    it("reads a UTF-8 or UTF-16 byte order mark for what it says", () => {
      const utf16 = utf16le("Évora");

      expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x4c, 0x69]))).toBe(
        "Li"
      );
      expect(decodeText(utf16)).toBe("Évora");
      expect(
        textOf(`${DOCS}/bom.txt`, { bytes: utf16, type: "bytes" })
      ).toStrictEqual(["Évora"]);
    });

    it("reads text that is not UTF-8 as Windows-1252", () => {
      expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe("café");
    });

    it("gives a binary file with a text name its name only", () => {
      const binary = new Uint8Array([
        0x7f, 0x45, 0x4c, 0x46, 0, 0, 1, 2, 3, 0, 0,
      ]);

      expect(decodeText(binary)).toBeUndefined();
      expect(
        textOf(`${DOCS}/program.txt`, { bytes: binary, type: "bytes" })
      ).toStrictEqual([]);
    });

    it("gives a file over 50 MB, or one known by name only, its name only", () => {
      expect(
        extractPassages(
          factsOf(`${DOCS}/huge.txt`, MAX_INDEXED_FILE_BYTES + 1),
          bytesOf("text"),
          SQL
        ).passages
      ).toHaveLength(1);
      expect(
        textOf(`${DOCS}/slideshow.json`, bytesOf('{"a": 1}'), {
          nameOnly: true,
        })
      ).toStrictEqual([]);
    });
  });

  describe("tables and JSON", () => {
    it("gives a CSV's rows as column: value, its header first", () => {
      expect(
        delimitedToText(
          'city,days,note\nLisbon,4,"tram 28, ""yellow"""\nPorto,,wine\n',
          ","
        )
      ).toBe(
        'Columns: city, days, note\ncity: Lisbon · days: 4 · note: tram 28, "yellow"\ncity: Porto · note: wine'
      );
      expect(
        textOf(`${DOCS}/trips.tsv`, bytesOf("city\tdays\nÉvora\t2\n"))
      ).toStrictEqual(["Columns: city, days\ncity: Évora · days: 2"]);
    });

    it("walks JSON into key: value lines, a record of a list a paragraph", () => {
      expect(
        jsonToText(
          '{"tags": ["sea", "food"], "trip": {"city": "Lisbon", "days": 4, "empty": null}, "visits": [{"place": "Belém"}, {"place": "Alfama"}]}'
        )
      ).toBe(
        "tags: sea, food\ntrip.city: Lisbon\ntrip.days: 4\nvisits.place: Belém\n\nvisits.place: Alfama"
      );
      expect(jsonToText("{not json")).toBeUndefined();
      expect(textOf(`${DOCS}/broken.json`, bytesOf("{not json"))).toStrictEqual(
        ["{not json"]
      );
    });

    it("walks JSON lines a record at a time, keeping a line that is not JSON", () => {
      expect(
        jsonLinesToText('{"city":"Lisbon"}\nplain line\n{"city":"Porto"}\n')
      ).toBe("city: Lisbon\n\nplain line\n\ncity: Porto\n");
    });
  });

  describe("markup", () => {
    it("gives a web page's title and body, without scripts, styles or tags, its entities decoded", () => {
      const html =
        "<html><head><title>Trip</title><style>p{}</style><script>alert(1)</script></head><body><h1>Lisbon &amp; Porto</h1><p>Tram&nbsp;28 &#8211; caf&eacute; <b>bold</b></p><!-- hidden --></body></html>";

      expect(textOf(`${DOCS}/trip.html`, bytesOf(html))).toStrictEqual([
        "Trip\n\nLisbon & Porto\n\nTram 28 – café bold",
      ]);
      expect(htmlToText("<p>a</p><p>b</p>").trim()).toBe("a\n\nb");
    });

    it("gives an XML element of text as element: text", () => {
      expect(
        xmlToText(
          '<?xml version="1.0"?><trip><city>Lisbon</city><days>4</days><note><![CDATA[a < b]]></note></trip>'
        ).trim()
      ).toBe("city: Lisbon\ndays: 4\nnote: a < b");
    });

    it("decodes character references, keeping names it does not know", () => {
      expect(
        decodeEntities("&lt;&#233;&#xE9;&unknown;&amp;&Eacute;&eacute;")
      ).toBe("<éé&unknown;&Éé");
    });
  });

  describe("databases", () => {
    it("gives a database's tables, columns and first rows, made with sql.js", () => {
      const db = new SQL.Database();

      db.run(
        "CREATE TABLE trips (city TEXT, days INTEGER, photo BLOB, note TEXT)"
      );
      db.run(
        "INSERT INTO trips VALUES ('Lisbon', 4, x'00ff', NULL), ('Porto', 2, NULL, 'wine')"
      );
      db.run("CREATE TABLE empty (a)");
      db.run("CREATE VIRTUAL TABLE search USING fts4(body)");
      db.run("INSERT INTO search VALUES ('shadowed text')");

      const bytes = db.export();

      db.close();

      expect(databaseToText(SQL, bytes)).toBe(
        "Table empty: a\n\nTable search: body\nbody: shadowed text\n\nTable trips: city, days, photo, note\ncity: Lisbon · days: 4\ncity: Porto · days: 2 · note: wine"
      );
      expect(
        textOf(`${DOCS}/trips.sqlite`, { bytes, type: "bytes" })[0]
      ).toContain("city: Porto · days: 2 · note: wine");
    });

    it("reads at most 200 rows of a table", () => {
      const db = new SQL.Database();

      db.run("CREATE TABLE n (i INTEGER)");
      db.run(
        "WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 250) INSERT INTO n SELECT i FROM c"
      );

      const text = databaseToText(SQL, db.export()) ?? "";

      db.close();

      expect(
        text.split("\n").filter((line) => line.startsWith("i: "))
      ).toHaveLength(200);
    });

    it("gives a file that is not a database, or a copy of Ant's own index, nothing", () => {
      const db = new SQL.Database();

      db.run("CREATE TABLE meta (key TEXT, value TEXT)");
      db.run("INSERT INTO meta VALUES ('format', 'autonomi-os-ant-index')");

      expect(
        databaseToText(SQL, new TextEncoder().encode("not sqlite"))
      ).toBeUndefined();
      expect(databaseToText(SQL, db.export())).toBe("");

      db.close();
    });
  });

  describe("an Autonomi file (.ant)", () => {
    it("gives each file an Autonomi file lists, its size and address, from the OS's own codec", () => {
      const address = "ab".repeat(32);
      const bytes = encodeManifest(
        singleFileManifest("Lisbon trip.pdf", 2048, address)
      );

      expect(antToText(bytes)).toBe(
        `Lisbon trip.pdf · 2 KB · address ${address}`
      );
      expect(
        textOf(`${DOCS}/Lisbon trip.pdf.ant`, { bytes, type: "bytes" })
      ).toStrictEqual([`Lisbon trip.pdf · 2 KB · address ${address}`]);
      expect(
        antToText(new TextEncoder().encode("not a manifest"))
      ).toBeUndefined();
    });
  });

  describe("a PDF", () => {
    it("reads each page's text with the OS's own pdf.js", () => {
      const pdf = makePdf([
        "Lisbon trip budget 1200 euros",
        "Porto wine cellars",
      ]);

      expect(readWithOsPdfJs(pdf, MAX_PDF_PAGES)).toStrictEqual([
        "Lisbon trip budget 1200 euros",
        "Porto wine cellars",
      ]);
      expect(readWithOsPdfJs(pdf, 1)).toStrictEqual([
        "Lisbon trip budget 1200 euros",
      ]);
    });

    it("gives the pages' text, each after Page n, at most 200 pages", () => {
      const pages = Array.from(
        { length: 205 },
        (_, index) => `text ${index + 1}`
      );
      const text = pdfPagesToText(pages);

      expect(pdfPagesToText(["Lisbon", " ", "Porto"])).toBe(
        "Page 1\nLisbon\n\nPage 3\nPorto"
      );
      expect(text.endsWith("Page 200\ntext 200")).toBe(true);
      expect(
        textOf(`${DOCS}/trip.pdf`, { pages: ["Lisbon"], type: "pages" })
      ).toStrictEqual(["Page 1\nLisbon"]);
      expect(textOf(`${DOCS}/trip.pdf`, bytesOf("%PDF-1.4"))).toStrictEqual([]);
    });

    it("reads at most the pages asked for, and ends the document either way", async () => {
      const destroyed: boolean[] = [];
      const reader: PdfReader = () => ({
        destroy: () => {
          destroyed.push(true);

          return Promise.resolve();
        },
        promise: Promise.resolve({
          getPage: (number: number) =>
            Promise.resolve({
              getTextContent: () =>
                Promise.resolve({
                  items: [
                    { hasEOL: true, str: `page ${number}` },
                    { str: "end" },
                  ],
                }),
            }),
          numPages: 300,
        }),
      });
      const failing: PdfReader = () => ({
        destroy: () => {
          destroyed.push(true);

          return Promise.resolve();
        },
        promise: Promise.reject(new Error("encrypted")),
      });

      const pages = await readPdfPages(
        reader,
        new Uint8Array(1),
        MAX_PDF_PAGES
      );

      expect(pages).toHaveLength(MAX_PDF_PAGES);
      expect(pages[0]).toBe("page 1\nend");
      await expect(
        readPdfPages(failing, new Uint8Array(1), 10)
      ).rejects.toThrow("encrypted");
      expect(destroyed).toStrictEqual([true, true]);
    });
  });
});
