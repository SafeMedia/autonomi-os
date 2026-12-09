import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { validateManifest } from "utils/apps/manifest";


// eslint-disable-next-line unicorn/prefer-module
const PACKS = join(__dirname, "../../packs");
const manifests = readdirSync(PACKS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name)
  .filter((name) => {
    try {
      readFileSync(join(PACKS, name, "manifest.json"));

      return true;
    } catch {
      return false;
    }
  });

describe("the packs' manifests", () => {
  it.each(manifests)("%s's passes the OS's own checks", (name) => {
    const result = validateManifest(
      JSON.parse(readFileSync(join(PACKS, name, "manifest.json"), "utf8"))
    );

    expect(result.ok ? [] : result.errors).toStrictEqual([]);
  });
});
