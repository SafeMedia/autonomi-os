/**
 * @jest-environment node
 */
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";


// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../../..");
const FOLDERS = [
  "apps/dbviewer",
  "apps/automusic",
  "apps/autotube",
  "utils/apps",
];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".json"]);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\v\f\u000E-\u001F]/;

const filesOf = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);

    if (statSync(path).isDirectory()) {
      return name === "dist" || name === "node_modules" ? [] : filesOf(path);
    }

    return EXTENSIONS.has(path.slice(path.lastIndexOf("."))) ? [path] : [];
  });

describe("the packs' source files", () => {
  it("hold no control characters", () => {
    const offenders = FOLDERS.flatMap((folder) => filesOf(join(ROOT, folder)))
      .filter((path) => CONTROL.test(readFileSync(path, "utf8")))
      .map((path) => path.slice(ROOT.length + 1));

    expect(offenders).toStrictEqual([]);
  });
});
