/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";


const FOLDER = join(process.cwd(), "public/Program Files/BoxedWine");
const read = (name: string): string =>
  readFileSync(join(FOLDER, name), "utf8").replaceAll("\r\n", "\n");

describe("the OS's copy of BoxedWine", () => {
  it("makes BrowserFS's bridge from the page's globals, the error codes among them", () => {
    expect(read("boxedwine-shell.js")).toContain(
      "new BrowserFS.EmscriptenFS();"
    );
    expect(read("browserfs.boxedwine.js")).toContain(
      "void 0===n&&(n=self.ERRNO_CODES)"
    );
  });

  it("publishes the emulator's error codes beside FS and PATH", () => {
    const emulator = read("boxedwine.js");

    expect(emulator).toContain("window.PATH = PATH");
    expect(emulator).toMatch(
      /window\.FS = FS;\n(?:\/\/[^\n]*\n)*window\.ERRNO_CODES = ERRNO_CODES;/
    );
    expect(emulator).toMatch(/var ERRNO_CODES = \{\s*EPERM: 63,\s*ENOENT: 44,/);
  });
});
