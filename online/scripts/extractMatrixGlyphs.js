const { createHash } = require("crypto");
const { mkdirSync, readFileSync, writeFileSync } = require("fs");
const { basename, dirname, join } = require("path");
const opentype = require("opentype.js");

const ROOT = join(__dirname, "..");
const GLYPHS_PATH = "textures/matrix/glyphs.json";
const FONT_URL =
  "https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004/Sans/SubsetOTF/JP/NotoSansJP-Bold.otf";

const range = (first, last) =>
  Array.from({ length: last - first + 1 }, (_, i) => first + i);

const CODE_POINTS = [
  ...range(0xff71, 0xff9d).filter(
    (codePoint) => ![0xff7f, 0xff82, 0xff89].includes(codePoint)
  ),
  ...range(0x30, 0x39),
  0xff65,
  0x3a,
  0x3d,
  0x2b,
  0x2a,
];

const commandToString = ({ type, x, x1, x2, y, y1, y2 }) => {
  const numbers = {
    C: [x1, y1, x2, y2, x, y],
    L: [x, y],
    M: [x, y],
    Q: [x1, y1, x, y],
    Z: [],
  }[type];

  if (!numbers) throw new Error(`Unknown path command ${type}`);

  return [type, ...numbers.map((n) => String(n === 0 ? 0 : n))].join(" ");
};

const sortKeys = (value) => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])])
    );
  }

  return value;
};

const extract = (fontPath, codePoints = CODE_POINTS) => {
  const bytes = readFileSync(fontPath);
  const font = opentype.parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  );
  const name = (key) => font.names.windows?.[key]?.en ?? font.names[key]?.en;
  const missing = codePoints.filter(
    (codePoint) => !font.hasChar(String.fromCodePoint(codePoint))
  );
  const glyphs = codePoints
    .filter((codePoint) => !missing.includes(codePoint))
    .map((codePoint) => {
      const char = String.fromCodePoint(codePoint);
      const glyph = font.charToGlyph(char);

      return {
        advance: glyph.advanceWidth,
        char,
        codePoint,
        commands: glyph.path.commands.map(commandToString),
      };
    });

  return {
    data: sortKeys({
      about:
        "Outlines of the 57 glyphs of the Matrix wallpaper's letter atlas, in atlas order, in font units with y up; made by scripts/extractMatrixGlyphs.js and read by scripts/buildMatrixAtlas.js. A subset of the font named below, under the SIL Open Font License 1.1 (OFL.txt); see README.md.",
      font: {
        bytes: bytes.length,
        copyright: name("copyright"),
        family: name("fontFamily"),
        file: basename(fontPath),
        licence: name("license"),
        licenceURL: name("licenseURL"),
        sha256: createHash("sha256").update(bytes).digest("hex"),
        style: name("fontSubfamily"),
        url: FONT_URL,
        version: name("version"),
      },
      glyphs,
      unitsPerEm: font.unitsPerEm,
    }),
    missing,
  };
};

module.exports = { CODE_POINTS, FONT_URL, GLYPHS_PATH, extract };

if (require.main === module) {
  const args = process.argv.slice(2);
  const option = (flag) => {
    const index = args.indexOf(flag);

    return index === -1 ? undefined : args[index + 1];
  };
  const fontPath = option("--font");

  if (!fontPath) {
    console.error(
      "Usage: node scripts/extractMatrixGlyphs.js --font <file> [--out <file>]"
    );
    process.exitCode = 2;
  } else {
    const outPath = option("--out") || join(ROOT, GLYPHS_PATH);
    const { data, missing } = extract(fontPath);

    missing.forEach((codePoint) =>
      console.error(
        `[matrix] the font has no glyph for U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`
      )
    );
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(data, null, 2)}\n`);
    console.info(
      `[matrix] wrote ${data.glyphs.length} glyphs of ${data.font.family} ${data.font.style} to ${outPath}`
    );
    process.exitCode = missing.length === 0 ? 0 : 1;
  }
}
