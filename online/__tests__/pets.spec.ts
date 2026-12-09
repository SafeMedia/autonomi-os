/**
 * @jest-environment node
 */
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import * as sheep from "scripts/buildSheep";
import sharp from "sharp";


const PETS_PATH = join(process.cwd(), "public/Program Files/eSheep");
const REMOVED = [
  "blue_sheep",
  "eSheep",
  "fox",
  "green_sheep",
  "mimiko",
  "orange_sheep",
  "red_sheep",
  "yellow_sheep",
];
const PETS = ["neko.xml", "pingus.xml", "sheep.xml"];
const SHEEP_ANIMATIONS = [
  "climb",
  "drag",
  "emerge",
  "fall",
  "graze",
  "land",
  "run",
  "sit",
  "sleep",
  "turn",
  "walk",
];

const read = (name: string): string =>
  readFileSync(join(PETS_PATH, name), "utf8");
const texts = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, "g"))].map(
    ([, text]) => text
  );
const count = (xml: string, pattern: RegExp): number =>
  xml.match(pattern)?.length ?? 0;

describe("desktop pets", () => {
  it("ships the script, the licence file and the three pets only", () => {
    expect(readdirSync(PETS_PATH).sort()).toStrictEqual([
      "LICENSE.txt",
      "eSheep.js",
      ...PETS,
    ]);
  });

  it.each(PETS)("%s is a complete animation file without sounds", (name) => {
    const xml = read(name);

    expect(xml).toMatch(/<animations[\s>]/);
    expect(xml).toMatch(/<\/animations>\s*$/);
    expect(xml).toMatch(/<image>/);
    expect(xml).toMatch(/<spawns>/);
    expect(xml).not.toMatch(/<sounds?[\s>]|<base64>/);
  });

  it("carries the GPL-3.0 text", () => {
    const licence = read("LICENSE.txt");

    expect(licence).toMatch(/GNU GENERAL PUBLIC LICENSE/);
    expect(licence).toMatch(/Version 3, 29 June 2007/);
  });

  it("names the three pets' sources in the licence file", () => {
    const licence = read("LICENSE.txt");

    expect(licence).toMatch(/Kenji Gotoh/);
    expect(licence).toMatch(/github\.com\/Pingus\/pingus/);
    expect(licence).toMatch(/github\.com\/Adrianotiger\/web-esheep/);
    expect(licence).toMatch(
      /sheep\.xml[\s\S]*scripts\/buildSheep\.js[\s\S]*MIT/
    );
  });

  it("lists the three pets in the picker and starts with the sheep", () => {
    const picker = readFileSync(
      join(process.cwd(), "utils/spawnSheep.ts"),
      "utf8"
    );

    for (const pet of REMOVED) {
      expect(picker).not.toContain(`/Program Files/eSheep/${pet}.xml`);
    }
    for (const pet of PETS) {
      expect(picker).toContain(`/Program Files/eSheep/${pet}`);
    }
    expect(picker).toMatch(/FIRST_PET = PETS\.sheep\[0\]/);
  });

  describe("sheep.xml, our own sheep", () => {
    const xml = read("sheep.xml");
    const ids = [...xml.matchAll(/<animation id="(\d+)">/g)].map(([, id]) =>
      Number(id)
    );
    const tilesX = Number(texts(xml, "tilesx")[0]);
    const tilesY = Number(texts(xml, "tilesy")[0]);

    it("is one XML document with CRLF line endings", () => {
      expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\r\n')).toBe(
        true
      );
      expect(xml).toMatch(/\r\n<\/animations>\r\n$/);
      expect(xml.replaceAll("\r\n", "")).not.toContain("\n");
      expect(xml).not.toMatch(/<sounds?[\s>]|<base64>|<icon>/);
    });

    it("has the elements eSheep.js reads", () => {
      expect(xml).toMatch(
        /<image>\r\n\s*<tilesx>\d+<\/tilesx>\r\n\s*<tilesy>\d+<\/tilesy>\r\n\s*<png><!\[CDATA\[[\d+/=A-Za-z]+\]\]><\/png>/
      );
      expect(xml).toMatch(/<spawns>[\s\S]*<spawn id="1" probability="\d+">/);
      expect(xml).toMatch(/<animations>\r\n\s*<animation id="1">/);
      expect(xml).toMatch(/<childs><\/childs>/);
      expect(xml).toMatch(/<action>flip<\/action>/);
    });

    it("has the animations a pet needs, each with a distinct id", () => {
      const names = texts(xml, "name");

      expect(ids.length).toBeGreaterThanOrEqual(15);
      expect(new Set(ids).size).toBe(ids.length);
      expect(names).toHaveLength(ids.length);
      expect(
        SHEEP_ANIMATIONS.filter((name) => !names.includes(name))
      ).toStrictEqual([]);
    });

    it("gives every animation a start, an end, a sequence and an action", () => {
      expect(count(xml, /<start>/g)).toBe(ids.length);
      expect(count(xml, /<end>/g)).toBe(ids.length);
      expect(count(xml, /<sequence repeatfrom="0" repeat="[^"]+">/g)).toBe(
        ids.length
      );
      expect(count(xml, /<action>(none|flip)<\/action>/g)).toBe(ids.length);
      expect(
        count(xml, /<gravity>/g) + count(xml, /<border>/g)
      ).toBeGreaterThan(0);
    });

    it("points every next and spawn at an animation and every frame at a tile", () => {
      const nexts = texts(xml, "next").map(Number);
      const frames = texts(xml, "frame").map(Number);
      const probabilities = [...xml.matchAll(/probability="(\d+)"/g)].map(
        ([, probability]) => Number(probability)
      );

      expect(nexts.filter((id) => !ids.includes(id))).toStrictEqual([]);
      expect(frames.filter((frame) => frame >= tilesX * tilesY)).toStrictEqual(
        []
      );
      expect(frames.length).toBeGreaterThan(0);
      expect(probabilities.filter((weight) => weight <= 0)).toStrictEqual([]);
    });

    it("embeds a PNG sprite sheet of tilesx by tilesy frames", async () => {
      const [png] = /(?<=<png><!\[CDATA\[)[^\]]+/.exec(xml) as string[];
      const { format, hasAlpha, height, width } = await sharp(
        Buffer.from(png, "base64")
      ).metadata();

      expect(format).toBe("png");
      expect(hasAlpha).toBe(true);
      expect([width, height]).toStrictEqual([
        tilesX * sheep.FRAME,
        tilesY * sheep.FRAME,
      ]);
      expect([tilesX, tilesY]).toStrictEqual([sheep.COLUMNS, sheep.ROWS]);
      expect(sheep.POSES.length).toBeGreaterThanOrEqual(20);
    });

    it("draws the standing sheep in wool white, a dark outline and little else", async () => {
      const [png] = /(?<=<png><!\[CDATA\[)[^\]]+/.exec(xml) as string[];
      const { data } = await sharp(Buffer.from(png, "base64"))
        .extract({ height: sheep.FRAME, left: 0, top: 0, width: sheep.FRAME })
        .raw()
        .toBuffer({ resolveWithObject: true });
      const colours = new Set<string>();
      let opaque = 0;

      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 0) {
          colours.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
          opaque += 1;
        }
      }
      expect(sheep.POSES.length).toBeLessThanOrEqual(tilesX * tilesY);
      expect(opaque).toBeGreaterThan(300);
      expect(colours.size).toBeLessThanOrEqual(5);
      expect(colours).toContain("246,246,246");
      expect(colours).toContain("30,30,30");
    });

    it("is what scripts/buildSheep.js makes, byte for byte", async () => {
      await expect(sheep.staleFiles()).resolves.toStrictEqual([]);
    });
  });
});
