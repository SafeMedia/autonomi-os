/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { unzipSync } from "fflate";
import * as textures from "scripts/makeClassiCubeTextures";


type Dimensions = [number, number];

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs/classicube");
const SOURCES_DIR = join(ROOT, "textures/classicube");
const FILES = textures.FILES as unknown as Record<string, "text" | Dimensions>;
const TILE = 16;

const OLD_HASHES = new Set([
  "b027f45b154ca9417b1b4e1a82442c6f0f38e2070d5cc3bb0ec8cd285e7115e5",
  "09aa0407b4eee8bbfa01f22cf7f00168ffc48f3c124e9f23d52e86777cebe619",
  "7de1d88b1e86c7285adf75479dd40371a22998a2373cd42fed2f35accf9eb4ac",
  "4457a6c3fa73da9ce49e761ba04437a6b295071376a7ed00eeec62fe69735477",
  "9193059bec066b6a15d9e436344b75e63127612e08ada729bbc7befff5e209ee",
  "e720cb15aa43b6561e0b764cf0d6951c1202c2ead415ae6dd4bb5e59fe2c647d",
  "d5fb72ff1a32309256b026017cca45786447b4827bc7802bf8eccde36cbe0db1",
  "354d73414824f71901a27a81143efa3f65fe74126bab08c038bfe1154824d205",
  "55b73811b3ee71d834d8742e98eeb21f1fb146403ac015cf80f7e56b17e6fec4",
  "d8166fce7660c41ba6a5a91df73e666208006dc014fc419b31aecaa940ec749f",
  "bf8d12f90341bfb70f134bffa6abc2f6e622d5bfa368f48f1a529d8b99136375",
  "3e4b5dd7816b50dcad284c62ebe4f824cbc540ce6dd48cb47e97c126d7991d42",
  "6d5d171d7f1ddf3f28e28d5fba40fea7cfa11dcfa7687df11308d70a25c07489",
  "81c2fbd4352b867f7251a3bac2148e26e412da2ea3e5e47f5aeedda5b17d7c49",
  "ab23a19ec574ab296dceb4435e1e3b1222def9f21c3b7a2212a9ca20f584ce72",
  "0f0ca77b3000dbc1f9719cfa854cf527c932f9c5f4b94efb32be0bc0095f3d7e",
  "d657d123a9ea47d7fc40ec02b6ad49231df6671f441c293d66aeab379e56e577",
  "d607dae23df625a362c495946799becca9e93c8ef581dbe94041705eb7733544",
  "69f404134a33e2555729d5baee5ef31fc10f11d14f05d7815ae8878f9bd73e10",
  "6613b3e7ad7dae10e05f1aefad7bc409449f5d0ac327301934a406a8a72a6f95",
  "d5cc58c831548d8a1a74a9178a618e2262e73bfdd1929c17e6380d2347e20697",
  "c698ade59a53b4fb61a5a24f00629ee5fc9f19f18cfce152e1783461ed41d7c1",
  "67ed3c00e39d4e2865d0db6c91845c0a5469e0241b560b7b5f3ce5cfab09140c",
]);
const FONT_SHA256 =
  "49d8df366296b203ca3211bc0672cf2a762135bf12710735b6292756b19dffd5";

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");
const PNG_SIGNATURE = "89504e470d0a1a0a";
const pngSize = (bytes: Uint8Array): Dimensions => {
  const view = Buffer.from(bytes);

  expect(view.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
  expect(view.subarray(12, 16).toString("ascii")).toBe("IHDR");

  return [view.readUInt32BE(16), view.readUInt32BE(20)];
};
const text = (path: string): string =>
  readFileSync(path, "utf8").replaceAll("\r\n", "\n");

const zipBytes = readFileSync(join(ROOT, textures.ZIP_PATH));
const skinBytes = readFileSync(join(ROOT, textures.SKIN_PATH));
const entries = unzipSync(new Uint8Array(zipBytes));

describe("default.zip", () => {
  it("holds exactly the 21 planned files, in sorted order", () => {
    expect(Object.keys(entries)).toStrictEqual(Object.keys(FILES).sort());
  });

  it.each(Object.entries(FILES).filter(([, size]) => size !== "text"))(
    "%s is a PNG of the planned size",
    (name, size) => {
      expect(pngSize(entries[name])).toStrictEqual(size);
    }
  );

  it("has the planned animations.txt, whose frames fit animations.png", () => {
    const [width, height] = FILES["animations.png"] as Dimensions;
    const lines = Buffer.from(entries["animations.txt"])
      .toString("utf8")
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.split(" ").map(Number));

    expect(Buffer.from(entries["animations.txt"]).toString("utf8")).toBe(
      textures.ANIMATIONS_TXT
    );
    expect(lines.map(([x, y]) => y * 16 + x)).toStrictEqual([14, 30, 38]);
    lines.forEach((line) => {
      const [frameX, frameY, size, count] = line.slice(2);

      expect(size).toBe(TILE);
      expect(frameX + size * count).toBeLessThanOrEqual(width);
      expect(frameY + size).toBeLessThanOrEqual(height);
    });
  });

  it("ships none of the old files (every hash differs from Goodlyay's)", () => {
    const hashes = [
      ...Object.values(entries).map(sha256),
      sha256(zipBytes),
      sha256(skinBytes),
    ];

    expect(hashes.filter((hash) => OLD_HASHES.has(hash))).toStrictEqual([]);
  });

  it("carries no trace of the old pictures: no signature, no editor chunk", () => {
    const pngs = [
      ...Object.entries(entries).filter(([name]) => name.endsWith(".png")),
      ["Singleplayer.png", new Uint8Array(skinBytes)] as const,
    ].map(([name, bytes]) => [name, Buffer.from(bytes)] as const);

    expect(pngs).toHaveLength(21);
    expect(
      pngs
        .filter(
          ([, view]) =>
            view.includes("GOODLYAY") ||
            ["tEXt", "iTXt", "zTXt"].some((chunk) => view.includes(chunk))
        )
        .map(([name]) => name)
    ).toStrictEqual([]);
    expect(zipBytes.indexOf("GOODLYAY")).toBe(-1);
  });

  it("gives every default block a tile of the atlas", () => {
    const tiles = new Set<number>();

    (textures.BLOCKS as [number, string, number, number, number][]).forEach(
      (block) => {
        block.slice(2).forEach((tile) => tiles.add(tile as number));
      }
    );
    const drawn = new Set([
      ...Object.keys(textures.KENNEY_TILES).map(Number),
      ...Object.keys(textures.WOOL).map(Number),
      5,
      6,
      8,
      9,
      10,
      11,
      12,
      13,
      15,
      17,
      23,
      24,
      25,
      26,
      35,
      36,
      37,
      38,
      39,
      40,
      41,
      42,
      48,
      49,
      53,
      54,
      55,
      56,
      57,
      58,
      86,
    ]);

    expect([...tiles].filter((tile) => !drawn.has(tile))).toStrictEqual([]);
    expect(tiles.size).toBe(74);
  });
});

describe("the player's skin", () => {
  it("is a 64 by 64 PNG", () => {
    expect(pngSize(skinBytes)).toStrictEqual(textures.SKIN_SIZE);
  });
});

describe("the generator", () => {
  it("makes exactly the files on disk, byte for byte", async () => {
    await expect(textures.staleFiles()).resolves.toStrictEqual([]);
  }, 30000);

  it("draws the atlas from the sources in textures/classicube", async () => {
    const { files } = (await textures.build()) as {
      files: Map<string, Buffer>;
    };
    const terrain = files.get("terrain.png");

    expect(terrain).toBeDefined();
    expect(pngSize(terrain as Buffer)).toStrictEqual([256, 256]);
    expect(
      Object.values(textures.KENNEY_TILES as Record<string, string>).filter(
        (name) => !existsSync(join(SOURCES_DIR, "kenney", `${name}.png`))
      )
    ).toStrictEqual([]);
    expect(text(join(SOURCES_DIR, "kenney/License.txt"))).toMatch(
      /Creative Commons Zero, CC0/
    );
    expect(
      sha256(Buffer.from(text(join(SOURCES_DIR, "font8x8_basic.h")), "utf8"))
    ).toBe(FONT_SHA256);
  }, 30000);
});

describe("the pack's notices", () => {
  const notices = text(join(PACK_DIR, "THIRD_PARTY_NOTICES.txt"));
  const repositoryLicence = text(join(ROOT, "LICENSE")).trim();

  it.each([
    /Voxel Pack, version 1\.0, by Kenney Vleugels/,
    /Creative Commons Zero, CC0/,
    /font8x8 by Daniel Hepper/,
    /License: Public Domain/,
    /BSD 3-Clause/,
  ])("credit the sources: %s", (pattern) => {
    expect(notices).toMatch(pattern);
  });

  it("end with the licence of our own drawings and files", () => {
    expect(notices.trim().endsWith(repositoryLicence)).toBe(true);
  });

  it("say what changed, and the pack is no longer blocked", () => {
    const changes = text(join(PACK_DIR, "CHANGES.txt"));
    const publishing = JSON.parse(
      readFileSync(join(ROOT, "packs/publishing.json"), "utf8")
    ) as Record<string, { blocked?: string; publishedBy: string }>;

    expect(changes).toMatch(/default\.zip replaced/);
    expect(changes).toMatch(/Singleplayer\.png replaced/);
    expect(publishing.classicube).toStrictEqual({ publishedBy: "self" });
    expect(text(join(SOURCES_DIR, "README.md"))).toMatch(/CC0 1\.0/);
  });
});
