/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as iconBuilder from "scripts/buildIcons";


type IconBuilder = {
  FAVICON_SIZES: number[];
  faviconSvgFor: (size: number) => string;
  ico: (pictures: { rgba: Buffer; size: number }[]) => Buffer;
  ICONS: Record<string, (style: "color" | "flat") => string>;
  ONLY_SMALL: Set<string>;
  SIZES: number[];
  svgFor: (name: string, size: number) => string;
};

const { FAVICON_SIZES, faviconSvgFor, ico, ICONS, ONLY_SMALL, SIZES, svgFor } =
  iconBuilder as unknown as IconBuilder;

const ROOT = process.cwd();
const ICONS_PATH = join(ROOT, "public/System/Icons");
const FLUENT_PATH = join(ROOT, "icons/fluent");
const FAVICON_FILE = join(ROOT, "public/favicon.ico");
const EXPECTED_SIZES = [16, 32, 48, 96, 144];
const FORMATS = ["png", "webp"] as const;

const REPLACED: Record<string, string[]> = {
  audio: ["page_facing_up", "musical_note"],
  boxedwine: ["wine_glass"],
  chess: ["chess_pawn"],
  chromium: ["globe_with_meridians"],
  emulator: ["video_game"],
  stablediffusion: ["framed_picture", "sparkles"],
  tinymce: ["spiral_notepad"],
  vlc: ["clapper_board"],
  wapm: ["package"],
  webamp: ["headphone"],
};

const OLD_HASHES: Record<string, string[]> = {
  audio: [
    "ad81eadf1f29",
    "c2ce214d32f6",
    "83c8c617fcbd",
    "0c053500f473",
    "c38fed996c35",
    "b147e8549056",
    "a5c3a3a9254d",
    "2900645ec8cb",
    "619518949444",
    "a660e6a8a84a",
  ],
  boxedwine: [
    "9555de19eeb1",
    "55a85b325cdf",
    "ddaea5f9b3b7",
    "53b0ad7d668f",
    "a8378bb83f74",
    "a563ef0d381c",
    "076155d60fa0",
    "706bf5f593f3",
    "c4e6451a435d",
    "9ed08fc36986",
  ],
  chess: [
    "b9cdc37df719",
    "68dedcfb5b6b",
    "784a0b62c056",
    "cdf324992bdd",
    "21b486e1c043",
    "594ca1d55520",
    "cdc681492502",
    "005d640c72f3",
    "b389acdb5c1b",
    "a5332d2b5fde",
  ],
  chromium: [
    "76059379c435",
    "1a0b380793ab",
    "385731ee4f83",
    "c5b08aa75a66",
    "cbe5970456ca",
    "04e7b3543371",
    "67fd4485f3fb",
    "579f2920f82a",
    "959ea39e9bd8",
    "b6cb666535bf",
  ],
  emulator: [
    "9cd7852ba8f4",
    "630838eb6c81",
    "e54a701f77e3",
    "1bf08ed79374",
    "bd876a02708c",
    "7449d26eca46",
    "54d6a1d597fe",
    "6856df40a8c6",
    "ffb37ca63126",
    "5cf6adb2549f",
  ],
  stablediffusion: [
    "4a3892b1c25a",
    "014444e67396",
    "bce6e14476df",
    "de9d8b58b08f",
    "fc91bf41ca63",
    "0585476e2036",
    "9bc221f1c513",
    "3f967a2f78a7",
    "cafd08aeb3de",
    "90e5a925822a",
  ],
  tinymce: [
    "0bbe6857f3fb",
    "13ffd857c8b5",
    "071b0193b57d",
    "adf5dd4c684b",
    "c20fded15b3e",
    "cc77c0c01f69",
    "73faa09b945c",
    "74104198d476",
    "b18f7e1e0e89",
    "2b90a0c49974",
  ],
  vlc: [
    "f5af5ebe09d7",
    "a81b7d1600cf",
    "644695515d71",
    "05786dadbc16",
    "27074c66fe6d",
    "4f9c496f6ad7",
    "d5c45ef37051",
    "4018a5388dd3",
    "a9c7ca968ec5",
    "0ce3bf7776fc",
  ],
  wapm: [
    "4dcfa6bfc856",
    "cba0e9ee6f34",
    "d0ee96f9cdd9",
    "0ab1b141edac",
    "987a38ae027b",
    "cb6dac58ee08",
    "07c28d5d2153",
    "84cd99d1dcf4",
    "cfc4089f0647",
    "1774bca0e1e8",
  ],
  webamp: [
    "295aea859755",
    "c933e7fe4c00",
    "ebd104326c8e",
    "4c53f376086b",
    "f0adde84b3fe",
    "0aae1ed0c72d",
    "450035788934",
    "fb75a637160e",
    "5e5bacc11494",
    "39795222e38b",
  ],
};
const OLD_FAVICON_HASH = "6ebec12bbc95";

const sha256 = (bytes: Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");
const iconFile = (name: string, size: number, format: string): string =>
  join(ICONS_PATH, `${size}x${size}`, `${name}.${format}`);
const pngSize = (bytes: Buffer): [number, number] | undefined =>
  bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
  bytes.toString("latin1", 12, 16) === "IHDR"
    ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
    : undefined;
const webpChunks = (bytes: Buffer): string[] => {
  const ids: string[] = [];

  for (let offset = 12; offset + 8 <= bytes.length;) {
    const length = bytes.readUInt32LE(offset + 4);

    ids.push(bytes.toString("latin1", offset, offset + 4));
    offset += 8 + length + (length % 2);
  }

  return ids;
};
const webpSize = (bytes: Buffer): [number, number] | undefined =>
  bytes.toString("latin1", 0, 4) === "RIFF" &&
  bytes.toString("latin1", 8, 16) === "WEBPVP8X"
    ? [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1]
    : undefined;
const fluentPath = (name: string, style: "color" | "flat"): string => {
  const svg = readFileSync(join(FLUENT_PATH, `${name}_${style}.svg`), "utf8");
  const [, d] = /<path[^>]*? d="([^"]{40,})"/.exec(svg) ?? [];

  if (!d) throw new Error(`No path in ${name}_${style}.svg`);

  return d;
};

const ICO_HEADER = 6;
const ICO_ENTRY = 16;
const DIB_HEADER = 40;
const readIco = (
  bytes: Buffer
): {
  count: number;
  pictures: {
    bits: number;
    compression: number;
    dibHeight: number;
    dibSize: number;
    dibWidth: number;
    height: number;
    length: number;
    offset: number;
    planes: number;
    width: number;
  }[];
  reserved: number;
  type: number;
} => {
  const count = bytes.readUInt16LE(4);

  return {
    count,
    pictures: Array.from({ length: count }, (_, index) => {
      const entry = ICO_HEADER + ICO_ENTRY * index;
      const offset = bytes.readUInt32LE(entry + 12);

      return {
        bits: bytes.readUInt16LE(entry + 6),
        compression: bytes.readUInt32LE(offset + 16),
        dibHeight: bytes.readInt32LE(offset + 8),
        dibSize: bytes.readUInt32LE(offset),
        dibWidth: bytes.readInt32LE(offset + 4),
        height: bytes[entry + 1],
        length: bytes.readUInt32LE(entry + 8),
        offset,
        planes: bytes.readUInt16LE(entry + 4),
        width: bytes[entry],
      };
    }),
    reserved: bytes.readUInt16LE(0),
    type: bytes.readUInt16LE(2),
  };
};
const stripIds = (svg: string): string => svg.replace(/i\d+_/g, "");

describe("replaced app icons", () => {
  const names = Object.keys(REPLACED);

  it("are in the build table and the sizes have not changed", () => {
    for (const name of names) {
      expect(typeof ICONS[name]).toBe("function");
      expect(ONLY_SMALL.has(name)).toBe(false);
    }

    expect(SIZES).toStrictEqual(EXPECTED_SIZES);
  });

  it.each(names)("%s exists as a valid PNG and WebP in every size", (name) => {
    for (const size of EXPECTED_SIZES) {
      const png = readFileSync(iconFile(name, size, "png"));
      const webp = readFileSync(iconFile(name, size, "webp"));

      expect(pngSize(png)).toStrictEqual([size, size]);
      expect(webpSize(webp)).toStrictEqual([size, size]);
      expect(webpChunks(webp)).toContain("VP8L");
    }
  });

  it.each(names)("%s is no longer the old picture in any size", (name) => {
    const oldHashes = OLD_HASHES[name];

    expect(oldHashes).toHaveLength(EXPECTED_SIZES.length * FORMATS.length);

    EXPECTED_SIZES.forEach((size, sizeIndex) => {
      FORMATS.forEach((format, formatIndex) => {
        const hash = sha256(readFileSync(iconFile(name, size, format)));
        const oldHash = oldHashes[sizeIndex * FORMATS.length + formatIndex];

        expect(hash.startsWith(oldHash)).toBe(false);
      });
    });
  });

  it.each(names)("%s is drawn from its Fluent pictures", (name) => {
    const flat = svgFor(name, 16);
    const color = svgFor(name, 48);

    for (const source of REPLACED[name]) {
      expect(flat).toContain(fluentPath(source, "flat"));
      expect(color).toContain(fluentPath(source, "color"));
    }

    expect(flat).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="16" height="16"/
    );
    expect(color).toMatch(/width="48" height="48"/);
  });

  it("draws the same markup every time", () => {
    for (const name of names) {
      expect(stripIds(svgFor(name, 32))).toBe(stripIds(svgFor(name, 32)));
    }
  });
});

const DRAWN: Record<string, string> = {
  autonomi_add_file: 'd="M14 2L24.39 8V20L14 26L3.61 20V8L14 2Z"',
  autonomi_browser: 'd="M5.5 3.6C5.5 2.72 6.22 2 7.1 2H18.6L25.5 8.9V27.4',
  autotube: 'd="M12.4 10.9V21.1L21.23 16Z"',
  restore_files: 'd="M24 19.9V27.5M20.8 24.4L24 27.6L27.2 24.4"',
  settings: 'd="M13.29 5.13L13.59 1.6A14.6 14.6 0 0 1 18.41 1.6L18.71 5.13',
  uploads: 'd="M16 1.6L24.4 6.45V16.15L16 21L7.6 16.15V6.45L16 1.6Z"',
};

describe("icons drawn for this project", () => {
  it.each(Object.keys(DRAWN))(
    "%s exists as a valid PNG and WebP in every size",
    (name) => {
      for (const size of EXPECTED_SIZES) {
        const png = readFileSync(iconFile(name, size, "png"));
        const webp = readFileSync(iconFile(name, size, "webp"));

        expect(pngSize(png)).toStrictEqual([size, size]);
        expect(webpSize(webp)).toStrictEqual([size, size]);
        expect(webpChunks(webp)).toContain("VP8L");
      }
    }
  );

  it.each(Object.entries(DRAWN))(
    "%s is drawn from its own SVG, in every size",
    (name, shape) => {
      const source = readFileSync(
        join(ROOT, "icons/custom", `${name}.svg`),
        "utf8"
      );

      expect(ONLY_SMALL.has(name)).toBe(false);
      expect(stripIds(svgFor(name, 16))).toContain(shape);
      expect(svgFor(name, 144)).toMatch(/width="144" height="144"/);
      expect(source).not.toMatch(
        /<script|<foreignObject|<image|href=|url\((?!#)/i
      );
    }
  );
});

describe("the Autonomi file badge", () => {
  const BADGE = "autonomi_badge";
  const MARK = 'd="M16 3.24L27.1 9.62V22.38L16 28.77L4.9 22.38V9.62L16 3.24Z"';

  it("exists as a valid PNG and WebP in every size", () => {
    for (const size of EXPECTED_SIZES) {
      const png = readFileSync(iconFile(BADGE, size, "png"));
      const webp = readFileSync(iconFile(BADGE, size, "webp"));

      expect(pngSize(png)).toStrictEqual([size, size]);
      expect(webpSize(webp)).toStrictEqual([size, size]);
      expect(webpChunks(webp)).toContain("VP8L");
    }
  });

  it("is the Autonomi mark in the bottom-right corner, the shortcut's arrow mirrored", () => {
    expect(stripIds(svgFor(BADGE, 48))).toContain(
      '<svg x="22.5" y="22.5" width="9.5" height="9.5" viewBox="0 0 32 32">'
    );
    expect(stripIds(svgFor("shortcut", 48))).toContain(
      '<svg x="0" y="22.5" width="9.5" height="9.5" viewBox="0 0 32 32">'
    );
    expect(svgFor(BADGE, 144)).toContain(MARK);
  });

  it("is empty at 16 pixels, as the shortcut's arrow is", () => {
    expect(svgFor(BADGE, 16)).toBe(svgFor("shortcut", 16));
    expect(svgFor(BADGE, 16)).not.toContain("<path");
    expect(ONLY_SMALL.has(BADGE)).toBe(false);
  });

  it("is drawn whole as well, the context menus' Autonomi icon, in every size", () => {
    for (const size of EXPECTED_SIZES) {
      expect(
        pngSize(readFileSync(iconFile("autonomi", size, "png")))
      ).toStrictEqual([size, size]);
      expect(
        webpChunks(readFileSync(iconFile("autonomi", size, "webp")))
      ).toContain("VP8L");
    }

    expect(stripIds(svgFor("autonomi", 16))).toContain(MARK);
    expect(stripIds(svgFor("autonomi", 48))).toContain(
      '<svg x="0" y="0" width="32" height="32" viewBox="0 0 32 32">'
    );
  });

  it("is drawn from an SVG that loads nothing and runs nothing", () => {
    const source = readFileSync(
      join(ROOT, "icons/custom/autonomi_mark.svg"),
      "utf8"
    );

    expect(source).toContain(MARK);
    expect(source).not.toMatch(
      /<script|<foreignObject|<image|href=|url\((?!#)/i
    );
  });
});

describe("the sync badges", () => {
  const BADGES = ["autonomi_sync_pending", "autonomi_sync_changed"];
  const CORNER =
    '<svg x="21" y="0" width="11" height="11" viewBox="0 0 32 32">';
  const ARROW = 'd="M16 23.2V9.6M10.2 15.2L16 9.4L21.8 15.2"';

  it.each(BADGES)("%s exists as a valid PNG and WebP in every size", (name) => {
    for (const size of EXPECTED_SIZES) {
      const png = readFileSync(iconFile(name, size, "png"));
      const webp = readFileSync(iconFile(name, size, "webp"));

      expect(pngSize(png)).toStrictEqual([size, size]);
      expect(webpSize(webp)).toStrictEqual([size, size]);
      expect(webpChunks(webp)).toContain("VP8L");
    }
  });

  it.each(BADGES)(
    "%s is in the top-right corner, drawn at 16 pixels as at the others",
    (name) => {
      const [, width = "0"] =
        /<svg x="[\d.]+" y="0" width="([\d.]+)"/.exec(svgFor(name, 16)) ?? [];

      expect(stripIds(svgFor(name, 48))).toContain(CORNER);
      expect(stripIds(svgFor(name, 16))).toContain(CORNER);
      expect(svgFor(name, 16)).toContain("<circle");
      expect((Number(width) / 32) * 16).toBeGreaterThanOrEqual(5);
      expect(ONLY_SMALL.has(name)).toBe(false);
    }
  );

  it("are an arrow pointing up in a circle, blue while not uploaded, amber once changed", () => {
    const [pending, changed] = BADGES.map((name) =>
      readFileSync(join(ROOT, "icons/custom", `${name}.svg`), "utf8")
    );

    expect(pending).toContain('fill="#2F6FD0"');
    expect(changed).toContain('fill="#E8830C"');
    expect(pending).toContain(ARROW);
    expect(changed).toContain(ARROW);
  });

  it.each(BADGES)(
    "%s is drawn from an SVG that loads nothing and runs nothing",
    (name) => {
      const source = readFileSync(
        join(ROOT, "icons/custom", `${name}.svg`),
        "utf8"
      );

      expect(stripIds(svgFor(name, 144))).toContain("<circle");
      expect(source).not.toMatch(
        /<script|<foreignObject|<image|href=|url\((?!#)/i
      );
    }
  );
});

describe("the Files to update icon", () => {
  const NAME = "files_to_update";

  it("exists as a valid PNG and WebP in every size", () => {
    for (const size of EXPECTED_SIZES) {
      const png = readFileSync(iconFile(NAME, size, "png"));
      const webp = readFileSync(iconFile(NAME, size, "webp"));

      expect(pngSize(png)).toStrictEqual([size, size]);
      expect(webpSize(webp)).toStrictEqual([size, size]);
      expect(webpChunks(webp)).toContain("VP8L");
    }
  });

  it("is the changed file's badge at full size, in every size", () => {
    const badge = readFileSync(
      join(ROOT, "icons/custom/autonomi_sync_changed.svg"),
      "utf8"
    );

    expect(stripIds(svgFor(NAME, 48))).toContain(
      '<svg x="0" y="0" width="32" height="32" viewBox="0 0 32 32">'
    );
    expect(stripIds(svgFor(NAME, 16))).toContain('fill="#E8830C"');
    expect(svgFor(NAME, 144)).toContain(
      'd="M16 23.2V9.6M10.2 15.2L16 9.4L21.8 15.2"'
    );
    expect(badge).toContain('fill="#E8830C"');
    expect(ONLY_SMALL.has(NAME)).toBe(false);
  });
});

const SHARP_HASHES: Record<string, string[]> = {
  autonomi_sync_changed: [
    "0d595596c1e6",
    "84b38c936769",
    "86ac6790c8cf",
    "13032bfebb04",
    "abf814d40240",
    "413f8d2f88ae",
    "24ad530bda76",
    "6c903b7b14aa",
    "8ce3637c6c00",
    "b057898ab5e0",
  ],
  autonomi_sync_pending: [
    "54ad9a24b99b",
    "861fac901103",
    "44778243ff29",
    "350b82f114c8",
    "ed1a5d65830f",
    "de16c2eed9b9",
    "ec73c40a57f1",
    "503d97ca64ef",
    "123a27d69adb",
    "36c9067e71aa",
  ],
  files_to_update: [
    "19397025ad08",
    "47760aa4fc9b",
    "78bf525b97d8",
    "d901dfe4bdb0",
    "4e2aa0117be4",
    "1f1c1bb6fd93",
    "03175af234d9",
    "57dd747e5114",
    "78a60cc54012",
    "b19c2f830144",
  ],
  restore_files: [
    "228339456ecb",
    "27861c77bc98",
    "fee70d9100d7",
    "1b1a4753c5d8",
    "6353cbf2ea8b",
    "ba0c74386f42",
    "b17595a6adf8",
    "f8a650521682",
    "c23390f190a0",
    "f88c7d0288a0",
  ],
  settings: [
    "a153a62518c8",
    "c5fc6780c8b9",
    "12ab5f300c39",
    "124cf411721f",
    "db680a79ff0a",
    "1fe485f56b23",
    "c1f395d14e29",
    "d1c2839a7039",
    "8ebab5ff5d5e",
    "d8acd6563f99",
  ],
};

describe("icons first drawn with sharp", () => {
  it.each(Object.keys(SHARP_HASHES))(
    "%s is the browser's render now, in every size, as the README says",
    (name) => {
      const sharpHashes = SHARP_HASHES[name];
      const hashes = EXPECTED_SIZES.flatMap((size) =>
        FORMATS.map((format) =>
          sha256(readFileSync(iconFile(name, size, format))).slice(0, 12)
        )
      );

      expect(sharpHashes).toHaveLength(hashes.length);
      expect(hashes.filter((hash) => sharpHashes.includes(hash))).toStrictEqual(
        []
      );
    }
  );
});

describe("favicon", () => {
  const bytes = readFileSync(FAVICON_FILE);

  it("is our own picture, not daedalOS's", () => {
    expect(existsSync(join(ROOT, "icons/custom/favicon.svg"))).toBe(true);
    expect(sha256(bytes).startsWith(OLD_FAVICON_HASH)).toBe(false);
    expect(faviconSvgFor(32)).toContain("<circle");
    expect(stripIds(faviconSvgFor(32))).toBe(stripIds(faviconSvgFor(32)));
  });

  it("is an ICO file with a 32-bit picture at 16, 32 and 48 pixels", () => {
    expect(FAVICON_SIZES).toStrictEqual([16, 32, 48]);

    let offset = ICO_HEADER + ICO_ENTRY * FAVICON_SIZES.length;
    const expected = {
      count: FAVICON_SIZES.length,
      pictures: FAVICON_SIZES.map((size) => {
        const length =
          DIB_HEADER + size * size * 4 + Math.ceil(size / 32) * 4 * size;
        const picture = {
          bits: 32,
          compression: 0,
          dibHeight: size * 2,
          dibSize: DIB_HEADER,
          dibWidth: size,
          height: size,
          length,
          offset,
          planes: 1,
          width: size,
        };

        offset += length;

        return picture;
      }),
      reserved: 0,
      type: 1,
    };

    expect(readIco(bytes)).toStrictEqual(expected);
    expect(bytes).toHaveLength(offset);
  });

  it("has transparent corners and an opaque middle in every size", () => {
    const corners = readIco(bytes).pictures.map(({ offset, width: size }) => {
      const alphaAt = (x: number, y: number): number =>
        bytes[offset + DIB_HEADER + ((size - 1 - y) * size + x) * 4 + 3];

      return [
        alphaAt(0, 0),
        alphaAt(size - 1, size - 1),
        alphaAt(size / 2, size / 2),
      ];
    });

    expect(corners).toStrictEqual(FAVICON_SIZES.map(() => [0, 0, 255]));
  });

  it("writer stores rows bottom-up as BGRA with a mask of the transparent pixels", () => {
    const rgba = Buffer.from([
      255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 128, 0, 255, 0, 255,
    ]);
    const file = ico([{ rgba, size: 2 }]);
    const pixels = ICO_HEADER + ICO_ENTRY + DIB_HEADER;

    expect(readIco(file)).toMatchObject({
      count: 1,
      pictures: [
        {
          dibHeight: 4,
          dibWidth: 2,
          height: 2,
          offset: ICO_HEADER + ICO_ENTRY,
          width: 2,
        },
      ],
    });
    expect([...file.subarray(pixels)]).toStrictEqual([
      255, 0, 0, 128, 0, 255, 0, 255,
      0, 0, 255, 255, 0, 0, 0, 0,
      0, 0, 0, 0, 0b0100_0000, 0, 0, 0,
    ]);
  });
});
