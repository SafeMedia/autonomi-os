import { corePathOf, partOf } from "scripts/releaseParts";


const pathOf = (path: string): string => {
  const part = partOf(path);

  if (!part) throw new Error(`${path} is in no part`);

  return corePathOf(path, part);
};

describe("the parts of an OS release", () => {
  it("puts the apps' bootstrap in core, the part every release uploads, and the rest of System/ in its own parts", () => {
    expect(
      [
        "System/sandbox/bootstrap.js",
        "System/Ant/os-help.md",
        "System/Icons/48x48/folder.webp",
        "_next/static/chunks/a.js",
        "index.html",
        "packs/index.json",
      ].map((path) => partOf(path)?.name)
    ).toStrictEqual(["core", "ant", "system", "core", "core", "packs"]);
    expect(partOf("System/sandbox/bootstrap.js")).toStrictEqual({
      essential: true,
      name: "core",
      order: 1,
      prefix: "System/sandbox/",
    });
  });

  it("leaves the apps' zips out of every part: the helper fetches them from their own addresses", () => {
    expect(partOf("packs/autotube.zip")).toBeUndefined();
  });

  it("names the bootstrap's own folder in core's paths, longer than system's System/, so the helper finds core for it", () => {
    expect(
      [
        "System/sandbox/bootstrap.js",
        "_next/static/chunks/a.js",
        "index.html",
      ].map(pathOf)
    ).toStrictEqual(["System/sandbox/", "_next/", "index.html"]);
  });
});
