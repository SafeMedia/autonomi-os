/**
 * @jest-environment node
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { pathToFileURL } from "url";
import {
  forbiddenTexts,
  machineTexts,
  stripBuildPaths,
  stripFileUrls,
} from "scripts/stripBuildPaths";


let folder: string;
let home: string;
let root: string;
let out: string;

const moduleUrl = (path: string): string =>
  `${pathToFileURL(root).href}/node_modules/${path}`;

const MEDIAINFO = "mediainfo.js/dist/esm-bundle/index.js";

describe("scripts/stripBuildPaths.js", () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "strip-build-paths-"));
    home = join(folder, "home", "someone");
    root = join(home, "code", "autonomi-os");
    out = join(folder, "out");
    mkdirSync(join(out, "_next", "static", "chunks"), { recursive: true });
  });

  afterEach(() => rmSync(folder, { force: true, recursive: true }));

  describe("stripFileUrls", () => {
    it("cuts a module's file:// URL down to its path inside the repository", () => {
      const code = `m=new URL(".",${JSON.stringify(moduleUrl(MEDIAINFO))}).href`;

      expect(stripFileUrls(code, root)).toBe(
        `m=new URL(".","file:///node_modules/${MEDIAINFO}").href`
      );
    });

    it("leaves text without such a URL as it is", () => {
      expect(stripFileUrls('u="file:///node_modules/x.js"', root)).toBe(
        'u="file:///node_modules/x.js"'
      );
    });
  });

  describe("machineTexts", () => {
    it("names the repository's folder before the home folder", () => {
      expect(machineTexts({ home, root })).toStrictEqual([root, home]);
    });

    it("adds the percent-encoded forms when a path has a space", () => {
      const spaced = join(folder, "my home");
      const texts = machineTexts({ home: spaced, root: join(spaced, "repo") });

      expect(texts).toContain(spaced);
      expect(texts).toContain(pathToFileURL(spaced).pathname);
      expect(pathToFileURL(spaced).pathname).toContain("%20");
    });
  });

  describe("forbiddenTexts", () => {
    it("reads the texts, one per line, without blank lines, comments, repeats or case", () => {
      const file = join(folder, "forbidden.txt");

      writeFileSync(file, "# names that never ship\nAcme\n\n  acme \nGlobex\n");

      expect(forbiddenTexts(file)).toStrictEqual(["acme", "globex"]);
    });

    it("has none without the file", () => {
      expect(forbiddenTexts(join(folder, "missing.txt"))).toStrictEqual([]);
    });
  });

  describe("stripBuildPaths", () => {
    it("rewrites the chunks whose module URLs name the machine and reports a clean export", () => {
      const chunk = join(out, "_next", "static", "chunks", "6506.js");

      writeFileSync(
        chunk,
        `try{m=new URL(".","${moduleUrl(MEDIAINFO)}").href}catch{}`
      );
      writeFileSync(join(out, "index.html"), "<html></html>");

      const result = stripBuildPaths({
        forbidden: [],
        home,
        outPath: out,
        root,
      });

      expect(result).toStrictEqual({
        files: 2,
        remaining: [],
        stripped: [chunk],
      });
      expect(readFileSync(chunk, "utf8")).toBe(
        `try{m=new URL(".","file:///node_modules/${MEDIAINFO}").href}catch{}`
      );
    });

    it("reports every file that still names the machine, the repository's folder first", () => {
      const inChunks = join(out, "_next", "static", "chunks", "b.js");

      writeFileSync(join(out, "a.js"), `x="${root}/apps/paint"`);
      writeFileSync(inChunks, `y="${join(home, ".cargo")}"`);

      const { remaining, stripped } = stripBuildPaths({
        forbidden: [],
        home,
        outPath: out,
        root,
      });

      expect(stripped).toStrictEqual([]);
      expect(remaining).toStrictEqual([
        `${inChunks} holds "${home}"`,
        `${join(out, "a.js")} holds "${root}"`,
      ]);
    });

    it("reports a file holding a text that never ships, whatever its case", () => {
      writeFileSync(join(out, "a.js"), 'x="Made by ACME Corp"');
      writeFileSync(join(out, "b.js"), 'y="fine"');

      const { remaining } = stripBuildPaths({
        forbidden: ["acme"],
        home,
        outPath: out,
        root,
      });

      expect(remaining).toStrictEqual([`${join(out, "a.js")} holds "acme"`]);
    });

    it("keeps every byte of a binary file", () => {
      const bytes = Buffer.from(
        Array.from({ length: 512 }, (_, i) => (i * 7) % 256)
      );

      writeFileSync(join(out, "x.wasm"), bytes);

      const result = stripBuildPaths({
        forbidden: [],
        home,
        outPath: out,
        root,
      });

      expect(result.stripped).toStrictEqual([]);
      expect(readFileSync(join(out, "x.wasm")).equals(bytes)).toBe(true);
    });

    it("keeps the other bytes of a rewritten file, UTF-8 included", () => {
      const chunk = join(out, "c.js");

      writeFileSync(chunk, `s="héllo — ✓";u="${moduleUrl("x.js")}"`);
      stripBuildPaths({ forbidden: [], home, outPath: out, root });

      expect(readFileSync(chunk, "utf8")).toBe(
        's="héllo — ✓";u="file:///node_modules/x.js"'
      );
    });
  });
});
