import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as scale from "scripts/patchWebampScale";


// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const BUNDLE = join(ROOT, scale.BUNDLE_PATH);
const source = readFileSync(BUNDLE, "latin1");

const unpatched = scale.PATCHES.reduce(
  (text, { replacement, search }) => text.replace(replacement, () => search),
  source
);

const dragMainWindow = (
  bundlePath: string,
  playerScale?: number
): { x: number; y: number } => {
  const output: unknown = JSON.parse(
    execFileSync(
      process.execPath,
      [
        join(ROOT, "scripts/checkWebampDrag.js"),
        bundlePath,
        ...(playerScale ? [String(playerScale)] : []),
      ],
      { cwd: ROOT, encoding: "utf8", timeout: 60000 }
    )
  );

  return output as { x: number; y: number };
};

describe("the scale patches of the Webamp bundle", () => {
  it("are all in the bundle, and its old texts are gone", () => {
    expect(scale.isCurrent(source)).toBe(true);
    expect(
      scale.PATCHES.filter(({ search }) => source.includes(search))
    ).toStrictEqual([]);
  });

  it("make the bundle from the original, once: patching again changes nothing", () => {
    expect(unpatched).not.toBe(source);
    expect(scale.isCurrent(unpatched)).toBe(false);
    expect(scale.applyScalePatches(unpatched)).toBe(source);
    expect(scale.applyScalePatches(source)).toBe(source);
  });

  it("stop at a bundle where a text is missing (another Webamp version)", () => {
    const changed = unpatched.replace(scale.PATCHES[0].search, "");

    expect(() => {
      scale.applyScalePatches(changed);
    }).toThrow(
      `cannot patch "${scale.PATCHES[0].name}": its text occurs 0 times and its replacement 0 times`
    );
  });

  it("end a drag of the song title on mouseup, which Webamp 1.5.0 misspelt", () => {
    expect(source).not.toContain('"touseup"');
    expect(unpatched).toContain('"touseup"');
  });

  it("move a window with the pointer at any scale, in whole units of Webamp's", () => {
    const folder = mkdtempSync(join(tmpdir(), "webamp-scale-"));
    const original = join(folder, "webamp.bundle.min.js");

    writeFileSync(original, unpatched, "latin1");

    try {
      expect(dragMainWindow(BUNDLE, 2)).toStrictEqual({ x: 120, y: 60 });
      expect(dragMainWindow(BUNDLE, 3)).toStrictEqual({ x: 113, y: 57 });
      expect(dragMainWindow(BUNDLE)).toStrictEqual({ x: 140, y: 70 });
      expect(dragMainWindow(original, 2)).toStrictEqual({ x: 140, y: 70 });
    } finally {
      rmSync(folder, { force: true, recursive: true });
    }
  }, 120000);
});
