/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as atlas from "scripts/buildMatrixAtlas";
import { CODE_POINTS } from "scripts/extractMatrixGlyphs";
import sharp from "sharp";


type Glyph = {
  advance: number;
  char: string;
  codePoint: number;
  commands: string[];
};
type GlyphsFile = {
  font: { sha256: string; url: string };
  glyphs: Glyph[];
  unitsPerEm: number;
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const SOURCES_DIR = join(ROOT, "textures/matrix");
const OLD_HASH =
  "1fd4ed52f8e9cc4af6eaad69d28cd289bf6486f15f00c952548ff0533d6a83ab";
const PNG_SIGNATURE = "89504e470d0a1a0a";
const INK_MIN = 4;
const INK_MAX = 60;

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");
const text = (path: string): string =>
  readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const median = (r: number, g: number, b: number): number =>
  Math.max(Math.min(r, g), Math.min(Math.max(r, g), b));

const atlasBytes = readFileSync(join(ROOT, atlas.ATLAS_PATH));
const glyphsFile = JSON.parse(
  readFileSync(join(ROOT, atlas.GLYPHS_PATH), "utf8")
) as GlyphsFile;

describe("the atlas file", () => {
  it("is a 512 by 512 RGB PNG without text chunks", () => {
    expect(atlasBytes.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
    expect(atlasBytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
    expect([
      atlasBytes.readUInt32BE(16),
      atlasBytes.readUInt32BE(20),
    ]).toStrictEqual([atlas.SIZE, atlas.SIZE]);
    expect([atlasBytes[24], atlasBytes[25]]).toStrictEqual([8, 2]);
    expect(
      ["tEXt", "iTXt", "zTXt"].filter((chunk) => atlasBytes.includes(chunk))
    ).toStrictEqual([]);
  });

  it("is not the old atlas", () => {
    expect(sha256(atlasBytes)).not.toBe(OLD_HASH);
  });

  it("is exactly what the script makes, byte for byte", async () => {
    await expect(atlas.staleFiles()).resolves.toStrictEqual([]);
  }, 30000);
});

describe("the atlas pixels", () => {
  let pixels: Buffer;
  let channels: number;
  let cells: (
    { maxX: number; maxY: number; minX: number; minY: number } | undefined
  )[];

  beforeAll(async () => {
    const { data, info } = await sharp(atlasBytes)
      .raw()
      .toBuffer({ resolveWithObject: true });

    pixels = data;
    ({ channels } = info);
    cells = Array.from({ length: atlas.GRID * atlas.GRID }, (_, index) => {
      const cellX = (index % atlas.GRID) * atlas.CELL;
      const cellY = Math.floor(index / atlas.GRID) * atlas.CELL;
      let box:
        { maxX: number; maxY: number; minX: number; minY: number } | undefined;

      for (let y = 0; y < atlas.CELL; y += 1) {
        for (let x = 0; x < atlas.CELL; x += 1) {
          const offset = ((cellY + y) * atlas.SIZE + cellX + x) * channels;
          const inked =
            median(pixels[offset], pixels[offset + 1], pixels[offset + 2]) >
            127;

          if (inked) {
            box = {
              maxX: Math.max(box?.maxX ?? x, x),
              maxY: Math.max(box?.maxY ?? y, y),
              minX: Math.min(box?.minX ?? x, x),
              minY: Math.min(box?.minY ?? y, y),
            };
          }
        }
      }

      return box;
    });
  });

  it("decode to three channels of 512 by 512", () => {
    expect(channels).toBe(3);
    expect(pixels).toHaveLength(atlas.SIZE * atlas.SIZE * 3);
  });

  it("have equal red, green and blue everywhere (a plain distance field)", () => {
    let unequal = 0;

    for (let offset = 0; offset < pixels.length; offset += channels) {
      if (
        pixels[offset] !== pixels[offset + 1] ||
        pixels[offset] !== pixels[offset + 2]
      ) {
        unequal += 1;
      }
    }

    expect(unequal).toBe(0);
  });

  it("fill cells 0 to 56 with ink and leave the last seven empty", () => {
    const inked = cells
      .map((box, index) => (box ? index : -1))
      .filter((index) => index !== -1);

    expect(inked).toStrictEqual(
      Array.from({ length: atlas.GLYPH_COUNT }, (_, index) => index)
    );
  });

  it("keep every glyph's ink within px 4 to 60 of its cell", () => {
    const outside = cells
      .map((box, index) => ({ box, index }))
      .filter(
        ({ box }) =>
          box &&
          (box.minX < INK_MIN ||
            box.minY < INK_MIN ||
            box.maxX > INK_MAX ||
            box.maxY > INK_MAX)
      )
      .map(({ index }) => index);

    expect(outside).toStrictEqual([]);
  });
});

describe("glyphs.json", () => {
  it("holds the 57 planned glyphs, in atlas order, all distinct", () => {
    expect(glyphsFile.glyphs).toHaveLength(atlas.GLYPH_COUNT);
    expect(glyphsFile.glyphs.map(({ codePoint }) => codePoint)).toStrictEqual(
      CODE_POINTS
    );
    expect(new Set(CODE_POINTS).size).toBe(atlas.GLYPH_COUNT);
    expect(glyphsFile.unitsPerEm).toBe(1000);
    glyphsFile.glyphs.forEach(({ advance, char, codePoint, commands }) => {
      expect(char).toBe(String.fromCodePoint(codePoint));
      expect(advance).toBeGreaterThan(0);
      expect(commands.length).toBeGreaterThan(2);
      expect(commands[0]).toMatch(/^M -?\d+ -?\d+$/);
      expect(commands.at(-1)).toBe("Z");
    });
  });

  it("is 42 half-width katakana, the ten digits and five symbols", () => {
    const chars = glyphsFile.glyphs.map(({ char }) => char);

    expect(
      chars.filter((char) => {
        const codePoint = char.codePointAt(0) ?? 0;

        return codePoint >= 0xff71 && codePoint <= 0xff9d;
      })
    ).toHaveLength(42);
    expect(chars.filter((char) => /^\d$/.test(char))).toStrictEqual([
      ..."0123456789",
    ]);
    expect(chars.slice(52)).toStrictEqual([..."･:=+*"]);
  });
});

describe("the sources folder", () => {
  it("carries the OFL text", () => {
    const ofl = text(join(SOURCES_DIR, "OFL.txt"));

    expect(existsSync(join(SOURCES_DIR, "OFL.txt"))).toBe(true);
    expect(ofl).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(ofl).toContain("PERMISSION & CONDITIONS");
  });

  it("has a README that names the font, its address and its hash", () => {
    const readme = text(join(SOURCES_DIR, "README.md"));

    expect(readme).toContain(glyphsFile.font.url);
    expect(readme).toContain(glyphsFile.font.sha256);
    expect(readme).toContain("SIL Open Font License");
    expect(readme).toContain("matrix-glyphs");
    expect(glyphsFile.font.sha256).toBe(
      "1b0edfb500b73a4fa8a4fcaae1bbbd403994e08e73e3e0da37e70d3853f42c5f"
    );
  });
});
