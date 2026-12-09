/**
 * @jest-environment node
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as bundler from "scripts/buildAutoMusicPack";


type Bundled = { bytes: number; script: string };
type Bundler = {
  bundleAutoMusic: (options?: {
    minimize?: boolean;
    noticesFile?: string;
    outDir?: string;
  }) => Promise<Bundled>;
  checkSyntax: (code: string) => void;
};

const { bundleAutoMusic, checkSyntax } = bundler as unknown as Bundler;

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../../..");
const BUNDLE_MS = 180_000;

describe("the bundle of AutoMusic's pack", () => {
  let folder: string;
  let built: Bundled;
  let again: Bundled;

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "automusic-bundle-"));
    built = await bundleAutoMusic({
      noticesFile: join(folder, "THIRD_PARTY_NOTICES.txt"),
      outDir: join(folder, "dist"),
    });
    mkdirSync(join(folder, "again", "dist"), { recursive: true });
    writeFileSync(join(folder, "again", "dist", "starter.json"), "{}");
    again = await bundleAutoMusic({
      noticesFile: join(folder, "again", "NOTICES.txt"),
      outDir: join(folder, "again", "dist"),
    });
  }, BUNDLE_MS);

  afterAll(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  it("builds one minified script of ES2020 into the folder given", () => {
    const code = readFileSync(built.script, "utf8");

    expect(built.script).toBe(join(folder, "dist", "app.js"));
    expect(built.bytes).toBe(Buffer.byteLength(code));
    expect(code).not.toMatch(/@license|sourceMappingURL|\/\*\*/);
    expect(() => checkSyntax(code)).not.toThrow();
  });

  it("makes the same bytes in every build, with no path of this computer in them", () => {
    const code = readFileSync(built.script, "utf8");

    expect(readFileSync(again.script)).toStrictEqual(
      readFileSync(built.script)
    );
    expect(code).not.toContain(ROOT);
    expect(code).not.toContain(folder);
  });

  it("keeps the lines AutoMusic says in the console, through console.info", () => {
    const code = readFileSync(built.script, "utf8");

    expect(code).toContain("waited a week for it to be opened");
    expect(code).toMatch(/\bconsole\.info\(/);
  });

  it("carries no starter catalog, and drops the one an earlier build left", () => {
    expect([
      existsSync(join(folder, "dist", "starter.json")),
      existsSync(join(folder, "again", "dist", "starter.json")),
    ]).toStrictEqual([false, false]);
  });
});
