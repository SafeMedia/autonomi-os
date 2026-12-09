import { createHash } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { Script } from "vm";
import * as skin from "scripts/buildWebampSkin";
import pinnedSelectors from "__tests__/webamp/skin-selectors.json";


type Build = {
  bundle: string;
  css: string;
  cursors: Record<string, Buffer>;
  spriteUris: Record<string, string>;
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const BUNDLE = join(ROOT, skin.BUNDLE_PATH);
const DATA_URI = /data:image\/([a-z-]+);base64,[\d+/=A-Za-z]+/g;
const RULE = /([^{}]+)\{([^{}]*)\}/g;
const OLD_HASHES = new Set([
  "00a621911766f666fe0c64526daf02a048a7fdb4eefe3b1fca06e27cd536a889",
  "355658eb362a28b723dc3bbc31e3c007302dc1375ae522c1abd6ae0b357594f0",
  "f97e4c041f807abb655055a3df89bbea1a9372dce73f20786f5d120ca69d8444",
  "23772076f59d9fd455d142bfdd58af55c61125185bf8d32b68f64a98a1d31229",
  "ac11e463d4352cdc6918592de0775bfb7920cf70e65be90a67a10be9bd900763",
  "d42d321091257ec4a382ef3eee1c1b31d0b75d9aa8613619258e437a77a58919",
]);
const WINAMP_MENTIONS = 19;
const PNG_SIGNATURE = "89504e470d0a1a0a";

const sha256 = (text: string): string =>
  createHash("sha256").update(text, "latin1").digest("hex");
const source = readFileSync(BUNDLE, "latin1");
const skinCss = (bundle: string): string => {
  const [start, end] = skin.findSkinCss(bundle) as [number, number];

  return bundle.slice(start, end);
};
const rulesOf = (css: string): { body: string; selector: string }[] =>
  [...css.matchAll(RULE)].map((match) => ({
    body: match[2],
    selector: match[1],
  }));
const selectorsOf = (css: string): string[] =>
  [
    ...new Set(rulesOf(css).flatMap(({ selector }) => selector.split(","))),
  ].sort();
const uris = [...source.matchAll(DATA_URI)].map((match) => ({
  type: match[1],
  uri: match[0],
}));

describe("the built-in skin of Webamp", () => {
  let built: Build;

  beforeAll(async () => {
    built = await skin.build(source);
  }, 60000);

  describe("the generator", () => {
    it("makes exactly the bundle on disk, byte for byte", () => {
      expect(built.bundle).toBe(source);
    });

    it("finds the skin by its shape, so it runs on its own output", async () => {
      await expect(skin.isCurrent()).resolves.toBe(true);
      const again = (await skin.build(built.bundle)) as Build;

      expect(again.bundle).toBe(built.bundle);
    }, 60000);
  });

  describe("the pictures in the bundle", () => {
    it("are all ones the generator drew", () => {
      const ours = new Set([
        ...Object.values(built.spriteUris),
        ...Object.values(built.cursors).map(
          (file) => `data:image/x-win-bitmap;base64,${file.toString("base64")}`
        ),
      ]);

      expect(
        uris
          .filter(({ uri }) => !ours.has(uri))
          .map(({ uri }) => uri.slice(0, 60))
      ).toStrictEqual([]);
    });

    it("count 336 PNGs and 10 cursors", () => {
      expect(uris.filter(({ type }) => type === "png")).toHaveLength(336);
      expect(uris.filter(({ type }) => type === "x-win-bitmap")).toHaveLength(
        10
      );
      expect(source.match(/data:image\/x-win-bitmap;base64,"/g)).toHaveLength(
        2
      );
    });

    it("carry no trace of the old skin", () => {
      const fallback = /JSON\.parse\('\{"images":.*?'\)/.exec(source)?.[0];

      expect(
        uris
          .map(({ uri }) => sha256(uri))
          .filter((hash) => OLD_HASHES.has(hash))
      ).toStrictEqual([]);
      expect(fallback).toBeDefined();
      expect(OLD_HASHES.has(sha256(fallback ?? ""))).toBe(false);
    });

    it("are valid PNGs of the sizes Webamp's layout gives the sprites", () => {
      const sizes = Object.entries(built.spriteUris).map(([name, uri]) => {
        const bytes = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");

        return [
          name,
          bytes.subarray(0, 8).toString("hex"),
          bytes.readUInt32BE(16),
          bytes.readUInt32BE(20),
        ];
      });

      expect(sizes).toHaveLength(333);
      expect(
        sizes.filter(([, signature]) => signature !== PNG_SIGNATURE)
      ).toStrictEqual([]);
      expect(
        sizes.map(([name, , width, height]) => [name, width, height])
      ).toStrictEqual(
        expect.arrayContaining([
          ["MAIN_WINDOW_BACKGROUND", 275, 116],
          ["EQ_WINDOW_BACKGROUND", 275, 116],
          ["MAIN_TITLE_BAR", 275, 14],
          ["DIGIT_0", 9, 13],
          ["CHARACTER_97", 5, 6],
          ["EQ_SLIDER_BACKGROUND", 209, 129],
          ["MAIN_VOLUME_BACKGROUND", 68, 420],
          ["EQ_GRAPH_LINE_COLORS", 1, 19],
          ["GEN_TEXT_A", 5, 7],
        ])
      );
    });
  });

  describe("the skin CSS", () => {
    it("has exactly the selectors of the skin it replaced", () => {
      expect(selectorsOf(skinCss(source))).toStrictEqual(pinnedSelectors);
      expect(pinnedSelectors).toHaveLength(390);
    });

    it("has one picture rule per selector of the layout, in Webamp's order", () => {
      const rules = rulesOf(skinCss(source));
      const pictures = rules.filter(({ body }) => body.includes("image/png"));
      const cursors = rules.filter(({ body }) => body.includes("x-win-bitmap"));

      expect(pictures).toHaveLength(334);
      expect(cursors).toHaveLength(10);
      expect(pictures[0].selector).toBe("#webamp #balance");
      expect(cursors.every(({ body }) => body.endsWith("),auto"))).toBe(true);
    });

    it("gives the cursors as 32 by 32, 32-bit .cur files with a hotspot", () => {
      const headers = Object.values(built.cursors).map((file) => ({
        bits: file.readUInt16LE(36),
        hotspot: [file.readUInt16LE(10), file.readUInt16LE(12)],
        length: file.length,
        size: [file.readUInt8(6), file.readUInt8(7)],
        type: file.readUInt16LE(2),
      }));

      expect(headers).toHaveLength(11);
      headers.forEach((header) => {
        expect(header).toStrictEqual({
          bits: 32,
          hotspot: [expect.any(Number), expect.any(Number)],
          length: 22 + 40 + 32 * 32 * 4 + 32 * 4,
          size: [32, 32],
          type: 2,
        });
      });
    });
  });

  describe("the colours and names", () => {
    const { PLAYLIST_STYLE, VIS_COLORS } = skin as unknown as {
      PLAYLIST_STYLE: Record<string, string>;
      VIS_COLORS: number[][];
    };

    it("are ours: the visualizer colours and the playlist style", () => {
      expect(VIS_COLORS).toHaveLength(24);
      expect(
        VIS_COLORS.filter(
          ([r, g, b]) => !source.includes(`"rgb(${r},${g},${b})"`)
        )
      ).toStrictEqual([]);
      expect(source).toContain(
        JSON.stringify({ playlistStyle: PLAYLIST_STYLE }).slice(1, -1)
      );
      expect(source).toContain(
        `={normal:"${PLAYLIST_STYLE.normal}",current:"${PLAYLIST_STYLE.current}"`
      );
    });

    it("no longer hold the old colours", () => {
      expect(source).not.toContain('"rgb(239,49,16)"');
      expect(source).not.toContain('{normal:"#00FF00"');
    });

    it("add no mention of Nullsoft, Winamp or its author", () => {
      expect(built.css).not.toMatch(/nullsoft|winamp|frankel/i);
      expect(source.match(/winamp/gi)).toHaveLength(WINAMP_MENTIONS);
      expect(source).not.toMatch(/nullsoft|frankel/i);
    });
  });

  describe("the bundle", () => {
    it("still parses as JavaScript", () => {
      expect(() => new Script(source)).not.toThrow();
    });

    it("still defines window.Webamp when run in a browser-like window", () => {
      window.eval(source);
      expect(typeof (window as unknown as { Webamp: unknown }).Webamp).toBe(
        "function"
      );
    }, 30000);
  });
});
