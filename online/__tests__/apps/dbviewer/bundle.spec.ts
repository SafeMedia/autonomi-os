/**
 * @jest-environment node
 */
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as bundler from "scripts/buildDBViewerPack";


type Bundled = {
  bytes: number;
  packages: { licence: string; name: string; version: string }[];
  script: string;
};
type Bundler = {
  bundleDBViewer: (options?: {
    minimize?: boolean;
    noticesFile?: string;
    outDir?: string;
  }) => Promise<Bundled>;
  checkSyntax: (code: string) => void;
  WASM_NAME: string;
};

const { bundleDBViewer, checkSyntax, WASM_NAME } =
  bundler as unknown as Bundler;

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../../..");
const BUNDLE_MS = 240_000;

describe("the bundle of DBViewer's pack", () => {
  let folder: string;
  let built: Bundled;
  let again: Bundled;

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "dbviewer-bundle-"));
    built = await bundleDBViewer({
      noticesFile: join(folder, "THIRD_PARTY_NOTICES.txt"),
      outDir: join(folder, "dist"),
    });
    again = await bundleDBViewer({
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

  it("copies SQLite's WebAssembly beside the script, as sql.js ships it", () => {
    expect(WASM_NAME).toBe("sql-wasm.wasm");
    expect(readFileSync(join(folder, "dist", WASM_NAME))).toStrictEqual(
      readFileSync(join(ROOT, "node_modules", "sql.js", "dist", WASM_NAME))
    );
  });

  it("names sql.js among the packages bundled, MIT, in the notices", () => {
    const notices = readFileSync(
      join(folder, "THIRD_PARTY_NOTICES.txt"),
      "utf8"
    );
    const sqlJs = built.packages.find(({ name }) => name === "sql.js");

    expect(sqlJs?.licence).toBe("MIT");
    expect(notices).toContain(`sql.js ${sqlJs?.version ?? ""} (MIT)`);
    expect(built.packages.map(({ name }) => name)).toStrictEqual(
      expect.arrayContaining(["react", "react-dom", "styled-components"])
    );
  });
});
