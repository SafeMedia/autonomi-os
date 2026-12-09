const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");
const sharp = require("sharp");

const ROOT = join(__dirname, "..");
const ATLAS_PATH = "public/System/Matrix/assets/matrixcode_msdf.png";
const GLYPHS_PATH = "textures/matrix/glyphs.json";
const GRID = 8;
const CELL = 64;
const SIZE = GRID * CELL;
const GLYPH_COUNT = 57;
const PX_RANGE = 4;
const TALLEST_GLYPH = 48;
const STRETCH_X = 1.6;
const EMBOLDEN = 1;
const CURVE_STEPS = 16;
const CHANNELS = 3;

const readGlyphs = (root = ROOT) =>
  JSON.parse(readFileSync(join(root, GLYPHS_PATH), "utf8"));

const outlinePolygons = (commands) => {
  const polygons = [];
  let polygon = [];
  let start = [0, 0];
  let current = [0, 0];
  const close = () => {
    if (polygon.length > 1) polygons.push(polygon);
    polygon = [];
  };
  const curve = (point) => {
    for (let step = 1; step <= CURVE_STEPS; step += 1) {
      polygon.push(point(step / CURVE_STEPS));
    }
  };

  for (const command of commands) {
    const [type, ...numbers] = command.split(" ");
    const n = numbers.map(Number);
    const [x0, y0] = current;

    switch (type) {
      case "M":
        close();
        start = [n[0], n[1]];
        current = start;
        polygon.push(current);
        break;
      case "L":
        current = [n[0], n[1]];
        polygon.push(current);
        break;
      case "Q":
        curve((t) => {
          const s = 1 - t;

          return [
            s * s * x0 + 2 * s * t * n[0] + t * t * n[2],
            s * s * y0 + 2 * s * t * n[1] + t * t * n[3],
          ];
        });
        current = [n[2], n[3]];
        break;
      case "C":
        curve((t) => {
          const s = 1 - t;

          return [
            s * s * s * x0 +
              3 * s * s * t * n[0] +
              3 * s * t * t * n[2] +
              t * t * t * n[4],
            s * s * s * y0 +
              3 * s * s * t * n[1] +
              3 * s * t * t * n[3] +
              t * t * t * n[5],
          ];
        });
        current = [n[4], n[5]];
        break;
      case "Z":
        current = start;
        close();
        break;
      default:
        throw new Error(`Unknown path command ${type}`);
    }
  }
  close();

  return polygons;
};

const boundingBox = (polygons) => {
  const points = polygons.flat();

  if (points.length === 0) return undefined;

  return {
    maxX: Math.max(...points.map(([x]) => x)),
    maxY: Math.max(...points.map(([, y]) => y)),
    minX: Math.min(...points.map(([x]) => x)),
    minY: Math.min(...points.map(([, y]) => y)),
  };
};

const SEGMENT = 7;

const cellSegments = (polygons, pxPerUnit) => {
  const box = boundingBox(polygons);
  const centerX = (box.minX + box.maxX) / 2;
  const centerY = (box.minY + box.maxY) / 2;
  const toCell = ([x, y]) => [
    CELL / 2 - (x - centerX) * pxPerUnit * STRETCH_X,
    CELL / 2 - (y - centerY) * pxPerUnit,
  ];
  const segments = new Float64Array(
    polygons.reduce((count, polygon) => count + polygon.length, 0) * SEGMENT
  );
  let offset = 0;

  for (const polygon of polygons) {
    const points = polygon.map(toCell);

    points.forEach(([ax, ay], index) => {
      const [bx, by] = points[(index + 1) % points.length];
      const dx = bx - ax;
      const dy = by - ay;

      segments.set([ax, ay, bx, by, dx, dy, dx * dx + dy * dy], offset);
      offset += SEGMENT;
    });
  }

  return segments;
};

const signedDistance = (px, py, segments) => {
  let nearest = Number.POSITIVE_INFINITY;
  let winding = 0;

  for (let offset = 0; offset < segments.length; offset += SEGMENT) {
    const ax = segments[offset];
    const ay = segments[offset + 1];
    const by = segments[offset + 3];
    const dx = segments[offset + 4];
    const dy = segments[offset + 5];
    const lengthSquared = segments[offset + 6];
    const t =
      lengthSquared === 0
        ? 0
        : Math.min(
            1,
            Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)
          );
    const ex = px - (ax + t * dx);
    const ey = py - (ay + t * dy);

    nearest = Math.min(nearest, ex * ex + ey * ey);
    if (ay <= py !== by <= py && ax + ((py - ay) * dx) / dy > px) {
      winding += dy > 0 ? 1 : -1;
    }
  }

  return winding === 0 ? -Math.sqrt(nearest) : Math.sqrt(nearest);
};

const glyphField = (segments) => {
  const field = new Uint8Array(CELL * CELL);
  const reach = PX_RANGE / 2 + EMBOLDEN + 1;
  const xs = segments.filter((_, index) => index % SEGMENT === 0);
  const ys = segments.filter((_, index) => index % SEGMENT === 1);
  const box = {
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
    minX: Math.min(...xs),
    minY: Math.min(...ys),
  };

  for (let y = 0; y < CELL; y += 1) {
    const py = y + 0.5;

    if (py < box.minY - reach || py > box.maxY + reach) continue;
    for (let x = 0; x < CELL; x += 1) {
      const px = x + 0.5;

      if (px < box.minX - reach || px > box.maxX + reach) continue;

      const distance = signedDistance(px, py, segments) + EMBOLDEN;
      const value = Math.min(1, Math.max(0, 0.5 + distance / PX_RANGE));

      field[y * CELL + x] = Math.round(value * 255);
    }
  }

  return field;
};

const draw = (data = readGlyphs()) => {
  const { glyphs } = data;

  if (glyphs.length !== GLYPH_COUNT) {
    throw new Error(
      `glyphs.json has ${glyphs.length} glyphs, not ${GLYPH_COUNT}`
    );
  }

  const outlines = glyphs.map(({ commands }) => outlinePolygons(commands));
  const boxes = outlines.map(boundingBox);
  const tallest = Math.max(...boxes.map(({ maxY, minY }) => maxY - minY));
  const pxPerUnit = TALLEST_GLYPH / tallest;
  const pixels = Buffer.alloc(SIZE * SIZE * CHANNELS);

  outlines.forEach((polygons, index) => {
    const field = glyphField(cellSegments(polygons, pxPerUnit));
    const cellX = (index % GRID) * CELL;
    const cellY = Math.floor(index / GRID) * CELL;

    for (let y = 0; y < CELL; y += 1) {
      for (let x = 0; x < CELL; x += 1) {
        const value = field[y * CELL + x];
        const offset = ((cellY + y) * SIZE + cellX + x) * CHANNELS;

        pixels[offset] = value;
        pixels[offset + 1] = value;
        pixels[offset + 2] = value;
      }
    }
  });

  return { glyphs, pixels, pxPerUnit };
};

const png = (pixels, width, height) =>
  sharp(pixels, { raw: { channels: CHANNELS, height, width } })
    .png({
      adaptiveFiltering: false,
      compressionLevel: 9,
      effort: 10,
      palette: false,
    })
    .toBuffer();

const build = async (data) => {
  const { glyphs, pixels, pxPerUnit } = draw(data);

  return { atlas: await png(pixels, SIZE, SIZE), glyphs, pixels, pxPerUnit };
};

const contactSheet = (pixels) => {
  const scale = 2;
  const size = SIZE * scale;
  const sheet = Buffer.alloc(size * size * CHANNELS);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sourceX = Math.floor(x / scale);
      const sourceY = Math.floor(y / scale);
      const onGrid = x % (CELL * scale) === 0 || y % (CELL * scale) === 0;
      const inside = pixels[(sourceY * SIZE + sourceX) * CHANNELS] > 127;
      const value = inside ? 255 : onGrid ? 64 : 0;
      const offset = (y * size + x) * CHANNELS;

      sheet[offset] = value;
      sheet[offset + 1] = value;
      sheet[offset + 2] = value;
    }
  }

  return png(sheet, size, size);
};

const staleFiles = async (root = ROOT) => {
  const { atlas } = await build(readGlyphs(root));
  const path = join(root, ATLAS_PATH);

  return existsSync(path) && readFileSync(path).equals(atlas)
    ? []
    : [ATLAS_PATH];
};

module.exports = {
  ATLAS_PATH,
  CELL,
  GLYPHS_PATH,
  GLYPH_COUNT,
  GRID,
  PX_RANGE,
  SIZE,
  build,
  contactSheet,
  draw,
  outlinePolygons,
  readGlyphs,
  staleFiles,
};

if (require.main === module) {
  const args = process.argv.slice(2);

  (async () => {
    if (args[0] === "--check") {
      const stale = await staleFiles();

      stale.forEach((path) =>
        console.error(`[matrix] ${path} differs from what this script makes`)
      );
      if (stale.length === 0) console.info("[matrix] the atlas is current");
      process.exitCode = stale.length === 0 ? 0 : 1;
    } else if (args[0] === "--out" && args[1]) {
      const { atlas, glyphs, pixels } = await build();

      mkdirSync(args[1], { recursive: true });
      writeFileSync(join(args[1], "matrixcode_msdf.png"), atlas);
      writeFileSync(join(args[1], "shapes.png"), await contactSheet(pixels));
      writeFileSync(
        join(args[1], "index.json"),
        `${JSON.stringify(
          glyphs.map(({ char, codePoint }, index) => ({
            cell: [index % GRID, Math.floor(index / GRID)],
            char,
            codePoint,
            index,
          })),
          null,
          2
        )}\n`
      );
      console.info(`[matrix] wrote 3 files to ${args[1]}`);
    } else if (args.length === 0) {
      const { atlas } = await build();

      writeFileSync(join(ROOT, ATLAS_PATH), atlas);
      console.info(`[matrix] wrote ${ATLAS_PATH} (${atlas.length} bytes)`);
    } else {
      console.error(
        "Usage: node scripts/buildMatrixAtlas.js [--check | --out <dir>]"
      );
      process.exitCode = 2;
    }
  })().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
