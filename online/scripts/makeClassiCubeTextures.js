const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");
const { zipSync } = require("fflate");
const sharp = require("sharp");

const ROOT = join(__dirname, "..");
const SOURCES = join(ROOT, "textures/classicube");
const KENNEY_DIR = join(SOURCES, "kenney");
const FONT_FILE = join(SOURCES, "font8x8_basic.h");
const ZIP_PATH = "apps/ClassiCube/default.zip";
const SKIN_PATH = "apps/ClassiCube/skin/Singleplayer.png";
const FIXED_MTIME = new Date(2000, 0, 1, 0, 0, 0);
const COMPRESSION_LEVEL = 9;
const TILE = 16;
const ATLAS = 256;

const FILES = {
  "animations.png": [512, 48],
  "animations.txt": "text",
  "char.png": [64, 32],
  "chicken.png": [64, 32],
  "clouds.png": [256, 256],
  "creeper.png": [64, 32],
  "default.png": [128, 128],
  "gui.png": [256, 256],
  "gui_classic.png": [256, 256],
  "icons.png": [256, 256],
  "particles.png": [128, 128],
  "pig.png": [64, 32],
  "rain.png": [128, 512],
  "sheep.png": [64, 32],
  "sheep_fur.png": [64, 32],
  "skeleton.png": [64, 32],
  "snow.png": [64, 256],
  "spider.png": [64, 32],
  "terrain.png": [256, 256],
  "touch.png": [512, 512],
  "zombie.png": [64, 32],
};
const SKIN_SIZE = [64, 64];

const BLOCKS = [
  [0, "Air", 0, 0, 0],
  [1, "Stone", 1, 1, 1],
  [2, "Grass", 0, 3, 2],
  [3, "Dirt", 2, 2, 2],
  [4, "Cobblestone", 16, 16, 16],
  [5, "Wood", 4, 4, 4],
  [6, "Sapling", 15, 15, 15],
  [7, "Bedrock", 17, 17, 17],
  [8, "Water", 14, 14, 14],
  [9, "Still water", 14, 14, 14],
  [10, "Lava", 30, 30, 30],
  [11, "Still lava", 30, 30, 30],
  [12, "Sand", 18, 18, 18],
  [13, "Gravel", 19, 19, 19],
  [14, "Gold ore", 32, 32, 32],
  [15, "Iron ore", 33, 33, 33],
  [16, "Coal ore", 34, 34, 34],
  [17, "Log", 21, 20, 21],
  [18, "Leaves", 22, 22, 22],
  [19, "Sponge", 48, 48, 48],
  [20, "Glass", 49, 49, 49],
  [21, "Red", 64, 64, 64],
  [22, "Orange", 65, 65, 65],
  [23, "Yellow", 66, 66, 66],
  [24, "Lime", 67, 67, 67],
  [25, "Green", 68, 68, 68],
  [26, "Teal", 69, 69, 69],
  [27, "Aqua", 70, 70, 70],
  [28, "Cyan", 71, 71, 71],
  [29, "Blue", 72, 72, 72],
  [30, "Indigo", 73, 73, 73],
  [31, "Violet", 74, 74, 74],
  [32, "Magenta", 75, 75, 75],
  [33, "Pink", 76, 76, 76],
  [34, "Black", 77, 77, 77],
  [35, "Gray", 78, 78, 78],
  [36, "White", 79, 79, 79],
  [37, "Dandelion", 13, 13, 13],
  [38, "Rose", 12, 12, 12],
  [39, "Brown mushroom", 29, 29, 29],
  [40, "Red mushroom", 28, 28, 28],
  [41, "Gold", 24, 40, 56],
  [42, "Iron", 23, 39, 55],
  [43, "Double slab", 6, 5, 6],
  [44, "Slab", 6, 5, 6],
  [45, "Brick", 7, 7, 7],
  [46, "TNT", 9, 8, 10],
  [47, "Bookshelf", 4, 35, 4],
  [48, "Mossy rocks", 36, 36, 36],
  [49, "Obsidian", 37, 37, 37],
  [50, "Cobblestone slab", 16, 16, 16],
  [51, "Rope", 11, 11, 11],
  [52, "Sandstone", 25, 41, 57],
  [53, "Snow", 50, 50, 50],
  [54, "Fire", 38, 38, 38],
  [55, "Light pink", 80, 80, 80],
  [56, "Forest green", 81, 81, 81],
  [57, "Brown", 82, 82, 82],
  [58, "Deep blue", 83, 83, 83],
  [59, "Turquoise", 84, 84, 84],
  [60, "Ice", 51, 51, 51],
  [61, "Ceramic tile", 54, 54, 54],
  [62, "Magma", 86, 86, 86],
  [63, "Pillar", 26, 42, 58],
  [64, "Crate", 53, 53, 53],
  [65, "Stone brick", 52, 52, 52],
];

const KENNEY_TILES = {
  0: "grass_top",
  1: "stone",
  2: "dirt",
  3: "dirt_grass",
  4: "wood",
  7: "brick_red",
  14: "water",
  16: "greystone",
  18: "sand",
  19: "gravel_stone",
  20: "trunk_side",
  21: "trunk_top",
  22: "leaves",
  28: "mushroom_red",
  29: "mushroom_brown",
  30: "lava",
  32: "stone_gold",
  33: "stone_browniron",
  34: "stone_coal",
  47: "dirt_snow",
  50: "snow",
  51: "ice",
  52: "brick_grey",
};
const TRANSLUCENT = { 14: 176, 51: 214 };
const SPRITE_TILES = new Set([28, 29]);


const hex = (value, alpha = 255) => [
  Number.parseInt(value.slice(1, 3), 16),
  Number.parseInt(value.slice(3, 5), 16),
  Number.parseInt(value.slice(5, 7), 16),
  alpha,
];
const CLEAR = [0, 0, 0, 0];
const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
const shade = ([r, g, b, a], k) => [
  clamp(r * k),
  clamp(g * k),
  clamp(b * k),
  a,
];
const mix = (from, to, t) =>
  from.map((value, index) => clamp(value + (to[index] - value) * t));
const withAlpha = ([r, g, b], a) => [r, g, b, a];

class Picture {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x, y) {
    const i = (y * this.width + x) * 4;

    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  set(x, y, color) {
    if (!this.inside(x, y)) return;
    const i = (y * this.width + x) * 4;

    this.data[i] = color[0];
    this.data[i + 1] = color[1];
    this.data[i + 2] = color[2];
    this.data[i + 3] = color[3];
  }

  blend(x, y, color) {
    if (!this.inside(x, y) || color[3] === 0) return;
    const a = color[3] / 255;
    const below = this.get(x, y);
    const b = (below[3] / 255) * (1 - a);
    const outA = a + b;

    this.set(x, y, [
      clamp((color[0] * a + below[0] * b) / outA),
      clamp((color[1] * a + below[1] * b) / outA),
      clamp((color[2] * a + below[2] * b) / outA),
      clamp(outA * 255),
    ]);
  }

  fill(x, y, width, height, color) {
    for (let yy = y; yy < y + height; yy += 1) {
      for (let xx = x; xx < x + width; xx += 1) this.set(xx, yy, color);
    }
  }

  frame(x, y, width, height, color) {
    this.fill(x, y, width, 1, color);
    this.fill(x, y + height - 1, width, 1, color);
    this.fill(x, y, 1, height, color);
    this.fill(x + width - 1, y, 1, height, color);
  }

  paint(x, y, width, height, paint) {
    for (let yy = 0; yy < height; yy += 1) {
      for (let xx = 0; xx < width; xx += 1) {
        const color = paint(xx, yy);

        if (color) this.set(x + xx, y + yy, color);
      }
    }
  }

  put(picture, x, y) {
    for (let yy = 0; yy < picture.height; yy += 1) {
      for (let xx = 0; xx < picture.width; xx += 1) {
        this.set(x + xx, y + yy, picture.get(xx, yy));
      }
    }
  }

  over(picture, x, y) {
    for (let yy = 0; yy < picture.height; yy += 1) {
      for (let xx = 0; xx < picture.width; xx += 1) {
        this.blend(x + xx, y + yy, picture.get(xx, yy));
      }
    }
  }

  crop(x, y, width, height) {
    const out = new Picture(width, height);

    out.paint(0, 0, width, height, (xx, yy) => this.get(x + xx, y + yy));

    return out;
  }

  mirrored() {
    const out = new Picture(this.width, this.height);

    out.paint(0, 0, this.width, this.height, (x, y) =>
      this.get(this.width - 1 - x, y)
    );

    return out;
  }

  mapped(map) {
    const out = new Picture(this.width, this.height);

    out.paint(0, 0, this.width, this.height, (x, y) =>
      map(this.get(x, y), x, y)
    );

    return out;
  }

  draw(rows, key, x = 0, y = 0) {
    rows.forEach((row, yy) => {
      [...row].forEach((character, xx) => {
        if (character !== "." && character !== " ") {
          const color = key[character];

          if (!color)
            throw new Error(`no colour for "${character}" in a pixel map`);
          this.set(x + xx, y + yy, color);
        }
      });
    });
  }
}


const hash = (x, y, seed) => {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 668265263) ^
    Math.imul(seed | 0, 2246822519);

  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
};
const smooth = (t) => t * t * (3 - 2 * t);
const noise = (x, y, { cell = 4, period = 4, seed = 1 } = {}) => {
  const fx = x / cell;
  const fy = y / cell;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smooth(fx - x0);
  const ty = smooth(fy - y0);
  const at = (ix, iy) =>
    hash(
      ((ix % period) + period) % period,
      ((iy % period) + period) % period,
      seed
    );
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;

  return top + (bottom - top) * ty;
};
const grain = (x, y, seed, cell = 4) =>
  (noise(x, y, { cell, period: TILE / cell, seed }) * 2 +
    noise(x, y, {
      cell: cell / 2,
      period: (TILE / cell) * 2,
      seed: seed + 1,
    })) /
  3;
const speckle = (x, y, seed) => hash(x, y, seed);


const tile = () => new Picture(TILE, TILE);
const grainy = (base, variation, seed, cell = 4) => {
  const out = tile();

  out.paint(0, 0, TILE, TILE, (x, y) =>
    shade(base, 1 - variation + variation * 2 * grain(x, y, seed, cell))
  );

  return out;
};
const bevel = (picture, light = 1.18, dark = 0.78) => {
  const last = TILE - 1;

  for (let i = 0; i < TILE; i += 1) {
    picture.set(i, 0, shade(picture.get(i, 0), light));
    picture.set(0, i, shade(picture.get(0, i), light));
    picture.set(i, last, shade(picture.get(i, last), dark));
    picture.set(last, i, shade(picture.get(last, i), dark));
  }

  return picture;
};

const STONE = hex("#8aa3a6");
const SMOOTH_STONE = hex("#b4bec0");
const SAND = hex("#e2d2a8");
const WOOD = hex("#bf8345");

const WOOL = {
  64: "#c0392b",
  65: "#e67e22",
  66: "#f1c40f",
  67: "#8fd14f",
  68: "#2e9e44",
  69: "#159c8c",
  70: "#2bb5c8",
  71: "#5dade2",
  72: "#2f63c7",
  73: "#5b3fbf",
  74: "#8e44ad",
  75: "#c23ca8",
  76: "#e784b5",
  77: "#2c2f33",
  78: "#8a8f94",
  79: "#ecf0f1",
  80: "#f4b6c2",
  81: "#1f6b3a",
  82: "#6e4a2b",
  83: "#1c2f73",
  84: "#38c7b0",
};

const wool = (color) => {
  const base = hex(color);
  const out = tile();

  out.paint(0, 0, TILE, TILE, (x, y) => {
    const cell = ((x >> 1) + (y >> 1)) % 2;
    const highlight = x % 2 === 0 && y % 2 === 0;
    let k = cell ? 1.06 : 0.94;

    if (highlight) k += 0.08;

    return shade(base, k);
  });

  return out;
};

const smoothStone = (seed) => grainy(SMOOTH_STONE, 0.05, seed, 8);
const slabSide = () => {
  const out = smoothStone(11);

  out.fill(0, 7, TILE, 1, shade(SMOOTH_STONE, 1.1));
  out.fill(0, 8, TILE, 1, shade(SMOOTH_STONE, 0.7));
  out.fill(0, 0, TILE, 1, shade(SMOOTH_STONE, 1.1));
  out.fill(0, 15, TILE, 1, shade(SMOOTH_STONE, 0.7));

  return out;
};

const TNT_RED = hex("#c43b3b");
const TNT_DARK = hex("#8e2626");
const TNT_BAND = hex("#efe6d6");
const TNT_LABEL = [
  "###.#.#.###",
  ".#..##.#.#.",
  ".#..#.##.#.",
  ".#..#..#.#.",
  ".#..#..#.#.",
];
const tntSide = () => {
  const out = grainy(TNT_RED, 0.06, 21, 8);

  out.fill(0, 5, TILE, 6, TNT_BAND);
  out.fill(0, 5, TILE, 1, shade(TNT_BAND, 0.8));
  out.fill(0, 10, TILE, 1, shade(TNT_BAND, 0.8));
  out.draw(TNT_LABEL, { "#": hex("#2b2b2b") }, 2, 5 + 1);
  bevel(out, 1.12, 0.82);

  return out;
};
const tntEnd = (fuse) => {
  const out = grainy(TNT_RED, 0.06, 22, 8);

  [
    [2, 2],
    [9, 2],
    [2, 9],
    [9, 9],
  ].forEach(([x, y]) => {
    out.fill(x, y, 5, 5, shade(TNT_RED, 1.15));
    out.fill(x + 1, y + 1, 3, 3, fuse ? TNT_BAND : TNT_DARK);
    out.fill(x + 2, y + 2, 1, 1, fuse ? hex("#2b2b2b") : shade(TNT_DARK, 0.7));
  });
  bevel(out, 1.12, 0.82);

  return out;
};

const metal = (base, seed, kind) => {
  const out = grainy(base, 0.03, seed, 8);

  if (kind === "side") {
    out.fill(0, 12, TILE, 1, shade(base, 0.8));
    out.fill(0, 13, TILE, 3, shade(base, 0.9));
    [3, 12].forEach((x) => out.fill(x, 14, 1, 1, shade(base, 0.6)));
  } else if (kind === "top") {
    out.frame(3, 3, 10, 10, shade(base, 1.1));
    out.frame(4, 4, 8, 8, shade(base, 0.9));
  }
  bevel(out, 1.2, 0.72);

  return out;
};

const sandstone = (kind) => {
  const out = grainy(SAND, 0.05, 31 + (kind === "side" ? 1 : 0), 8);

  if (kind === "side") {
    [3, 7, 11].forEach((y) => {
      out.fill(0, y, TILE, 1, shade(SAND, 0.86));
      out.fill(0, y + 1, TILE, 1, shade(SAND, 1.06));
    });
  } else if (kind === "bottom") {
    out.paint(0, 0, TILE, TILE, (x, y) => shade(out.get(x, y), 0.92));
  } else {
    out.frame(2, 2, 12, 12, shade(SAND, 0.9));
  }
  bevel(out, 1.08, 0.86);

  return out;
};

const PILLAR = hex("#d9d4c3");
const pillar = (kind) => {
  const out = grainy(PILLAR, 0.04, 41, 8);

  if (kind === "side") {
    [1, 5, 9, 13].forEach((x) => {
      out.fill(x, 0, 1, TILE, shade(PILLAR, 0.78));
      out.fill(x + 1, 0, 1, TILE, shade(PILLAR, 1.08));
    });
  } else {
    out.frame(1, 1, 14, 14, shade(PILLAR, 0.8));
    out.frame(4, 4, 8, 8, shade(PILLAR, 0.88));
    out.fill(6, 6, 4, 4, shade(PILLAR, 1.06));
  }

  return out;
};

const bookshelf = (planks) => {
  const out = planks.mapped((color) => color);
  const spines = [
    "#9b3b2f",
    "#2f5f8a",
    "#c79a3c",
    "#4e7d3a",
    "#6d4a8e",
    "#b9b1a4",
    "#2d8c7f",
  ];
  const rows = [2, 9];

  rows.forEach((top, row) => {
    out.fill(0, top - 1, TILE, 1, shade(WOOD, 0.6));
    out.fill(0, top, TILE, 5, hex("#2a1f17"));
    let x = 1;
    let book = row * 3;

    while (x < TILE - 1) {
      const width = 1 + ((book + row) % 2);
      const color = hex(spines[book % spines.length]);
      const height = 5 - (book % 2);

      out.fill(x, top + (5 - height), width, height, color);
      out.fill(x, top + (5 - height), width, 1, shade(color, 1.25));
      x += width + 1;
      book += 1;
    }
    out.fill(0, top + 5, TILE, 1, shade(WOOD, 0.6));
  });

  return out;
};

const crate = (planks) => {
  const out = planks.mapped((color) => color);
  const edge = shade(WOOD, 0.62);
  const brace = shade(WOOD, 0.8);
  const lit = shade(WOOD, 1.12);

  out.fill(0, 0, TILE, 2, brace);
  out.fill(0, 14, TILE, 2, brace);
  out.fill(0, 0, 2, TILE, brace);
  out.fill(14, 0, 2, TILE, brace);
  for (let i = 2; i < 14; i += 1) {
    out.set(i, i, brace);
    out.set(i, 15 - i, brace);
    out.set(i, i - 1, lit);
    out.set(i, 16 - i, lit);
  }
  out.frame(0, 0, TILE, TILE, edge);
  out.frame(2, 2, 12, 12, edge);

  return out;
};

const ceramic = () => {
  const base = hex("#d8b9a2");
  const grout = hex("#8c6b5c");
  const out = tile();

  out.paint(0, 0, TILE, TILE, (x, y) => {
    if (x % 8 === 0 || y % 8 === 0) return grout;
    const inner = x % 8 === 1 || y % 8 === 1;

    return shade(base, (inner ? 1.1 : 1) * (0.97 + 0.06 * grain(x, y, 51, 8)));
  });

  return out;
};

const sponge = () => {
  const out = grainy(hex("#d9c74a"), 0.08, 61, 4);

  out.paint(0, 0, TILE, TILE, (x, y) => {
    const v = speckle(x, y, 62);

    if (v > 0.84) return shade(out.get(x, y), 0.6);
    if (v > 0.74) return shade(out.get(x, y), 0.78);

    return null;
  });

  return out;
};

const obsidian = () => {
  const out = grainy(hex("#1d1328"), 0.25, 71, 4);

  out.paint(0, 0, TILE, TILE, (x, y) =>
    speckle(x, y, 72) > 0.93 ? hex("#5a4878") : null
  );

  return out;
};

const magma = () => {
  const out = tile();
  const rock = hex("#2b2420");
  const glow = hex("#ff8a2a");
  const bright = hex("#ffd36b");

  out.paint(0, 0, TILE, TILE, (x, y) => {
    const n = grain(x, y, 81, 4);
    const ridge = 1 - Math.abs(n - 0.5) * 2;

    if (ridge > 0.9) return bright;
    if (ridge > 0.74) return mix(glow, bright, (ridge - 0.74) / 0.16);
    if (ridge > 0.62) return mix(rock, glow, (ridge - 0.62) / 0.12);

    return shade(rock, 0.8 + 0.4 * n);
  });

  return out;
};

const bedrock = () => grainy(hex("#4b5056"), 0.3, 91, 2);

const mossy = (cobble) => {
  const out = cobble.mapped((color) => color);
  const moss = [hex("#5d8f3a"), hex("#4b7a2e"), hex("#79a84a")];

  out.paint(0, 0, TILE, TILE, (x, y) => {
    const n = grain(x, y, 101, 4);

    return n > 0.6 ? moss[Math.floor(speckle(x, y, 102) * moss.length)] : null;
  });

  return out;
};

const glass = () => {
  const out = tile();
  const edge = hex("#dff3f7");
  const streak = hex("#f6fdff");

  out.frame(0, 0, TILE, TILE, edge);
  for (let i = 0; i < 6; i += 1) {
    out.set(11 - i, 2 + i, streak);
    out.set(12 - i, 2 + i, streak);
    out.set(5 - i, 9 + i, streak);
  }

  return out;
};

const PLANT = {
  D: hex("#7a2318"),
  G: hex("#3f8f2e"),
  L: hex("#63b23f"),
  R: hex("#d8322a"),
  T: hex("#6b4a2a"),
  Y: hex("#f2c230"),
  W: hex("#f8f1cf"),
  O: hex("#e08a1e"),
  B: hex("#8a6a42"),
  K: hex("#b48a5a"),
};
const ROSE = [
  "................",
  "................",
  ".......RR.......",
  "......RRRR......",
  ".....RRRRRR.....",
  ".....RDRRDR.....",
  "......RRRR......",
  ".......DD.......",
  ".......GG.......",
  "....LL.GG.......",
  ".....LLGG.......",
  ".......GGLL.....",
  ".......GGL......",
  ".......GG.......",
  ".......GG.......",
  "................",
];
const DANDELION = [
  "................",
  "................",
  "......YYY.......",
  ".....YYWYY......",
  ".....YWWWY......",
  ".....YYWYY......",
  "......YYY.......",
  ".......G........",
  ".......G........",
  "...LL..G........",
  "....LL.G..LL....",
  ".....LLG.LL.....",
  ".......GLL......",
  ".......G........",
  ".......G........",
  "................",
];
const SAPLING = [
  "................",
  "................",
  "......LLL.......",
  ".....LGGLL......",
  "....LGGGGGL.....",
  "....GGLGGGL.....",
  ".....GGGGL......",
  "......LGL.......",
  ".......T........",
  "....L..T........",
  ".....L.T..L.....",
  "......LT.L......",
  ".......TL.......",
  ".......T........",
  ".......T........",
  "................",
];
const ROPE = [
  "......BKB.......",
  "......KBB.......",
  "......BBK.......",
  "......BKB.......",
  "......KBB.......",
  "......BBK.......",
  "......BKB.......",
  "......KBB.......",
  "......BBK.......",
  "......BKB.......",
  "......KBB.......",
  "......BBK.......",
  "......BKB.......",
  "......KBB.......",
  "......BBK.......",
  "......BKB.......",
];
const sprite = (rows) => {
  const out = tile();

  out.draw(rows, PLANT);

  return out;
};

const filler = () => {
  const out = tile();

  out.paint(0, 0, TILE, TILE, (x, y) =>
    ((x >> 2) + (y >> 2)) % 2 ? hex("#454b54") : hex("#3a3f47")
  );

  return out;
};


const FIRE_FRAMES = 31;
const LAVA_FRAMES = 16;
const WATER_FRAMES = 8;
const ANIMATIONS_TXT = [
  "# Animated tiles of terrain.png (Autonomi OS, MIT). Each line gives:",
  "# <tile x> <tile y> <frame x> <frame y> <frame size> <frame count> <tick delay>",
  "# The tile at (tile x, tile y) of terrain.png shows, in turn, the frames",
  "# that start at pixel (frame x, frame y) of animations.png and follow one",
  "# another to the right, each frame size pixels wide and high. Tick delay",
  "# is how many ticks a frame stays before the next one.",
  "",
  "# water (tile 14): 8 frames",
  "14 0 0 0 16 8 2",
  "# lava (tile 30): 16 frames",
  "14 1 0 16 16 16 2",
  "# fire (tile 38): 31 frames",
  "6 2 0 32 16 31 0",
  "",
].join("\n");

const waterFrame = (still, f, n) =>
  still.mapped((color, x, y) => {
    const phase = (f / n) * Math.PI * 2;
    const wave =
      Math.sin(((x + y * 0.5) / TILE) * Math.PI * 2 + phase) * 0.5 +
      Math.sin(((y - x * 0.3) / TILE) * Math.PI * 4 - phase) * 0.5;

    return withAlpha(shade(color, 1 + wave * 0.1), color[3]);
  });

const lavaFrame = (still, f, n) =>
  still.mapped((color, x, y) => {
    const angle = (f / n) * Math.PI * 2;
    const a = noise(x + Math.cos(angle) * 6, y + Math.sin(angle) * 6, {
      cell: 4,
      period: 4,
      seed: 111,
    });
    const b = noise(x - Math.sin(angle) * 6, y + Math.cos(angle) * 6, {
      cell: 4,
      period: 4,
      seed: 112,
    });
    const heat = (a + b) / 2;
    const lit =
      heat > 0.6 ? mix(color, hex("#ffe08a"), (heat - 0.6) * 1.5) : color;

    return shade(lit, 0.85 + heat * 0.3);
  });

const fireFrame = (f, n) => {
  const out = tile();
  const angle = (f / n) * Math.PI * 2;

  out.paint(0, 0, TILE, TILE, (x, y) => {
    const rise = f / n;
    const a = noise(x + Math.cos(angle) * 5, y + rise * 16, {
      cell: 4,
      period: 4,
      seed: 121,
    });
    const b = noise(x + Math.sin(angle) * 5, y + rise * 16 + 8, {
      cell: 3,
      period: 16 / 3,
      seed: 122,
    });
    const flicker = (a * 0.6 + b * 0.4) * 1.1;
    const depth = (y + 1) / TILE;
    const centre = 1 - Math.abs(x - 7.5) / 9;
    const heat = flicker * 0.6 + depth * 0.55 + centre * 0.3 - 0.45;

    if (heat < 0.3) return CLEAR;
    if (heat < 0.44) return hex("#c8301d");
    if (heat < 0.6) return hex("#f0641f");
    if (heat < 0.76) return hex("#fba727");

    return hex("#fff1a0");
  });

  return out;
};


const gui = (palette) => {
  const out = new Picture(256, 256);
  const { bar, barEdge, slot, slotEdge, select, selectDark, buttons } = palette;

  out.fill(0, 0, 182, 22, bar);
  out.frame(0, 0, 182, 22, barEdge);
  for (let i = 0; i < 9; i += 1) {
    const x = 1 + i * 20;

    out.fill(x + 1, 2, 18, 18, slot);
    out.frame(x + 1, 2, 18, 18, slotEdge);
  }

  out.fill(0, 22, 24, 22, select);
  out.frame(0, 22, 24, 22, selectDark);
  out.fill(3, 25, 18, 16, CLEAR);
  out.frame(2, 24, 20, 18, selectDark);

  buttons.forEach(([face, top, edge], index) => {
    const y = 46 + index * 20;

    out.paint(0, y, 200, 20, (x, yy) => mix(top, face, Math.min(1, yy / 6)));
    out.fill(1, y + 18, 198, 1, shade(face, 0.85));
    out.frame(0, y, 200, 20, edge);
  });

  return out;
};
const GUI_MODERN = {
  bar: hex("#141a22", 150),
  barEdge: hex("#7fa7b8"),
  slot: hex("#1a222c", 110),
  slotEdge: hex("#4b6472", 230),
  select: hex("#f2f6ff"),
  selectDark: hex("#2a3744"),
  buttons: [
    [hex("#2a323c"), hex("#333c47"), hex("#171c23")],
    [hex("#4d6b7c"), hex("#6d8ea0"), hex("#1e2a33")],
    [hex("#5f93a8"), hex("#8fc1d4"), hex("#1e2a33")],
  ],
};
const GUI_CLASSIC = {
  bar: hex("#101010", 160),
  barEdge: hex("#a8a8a8"),
  slot: hex("#202020", 110),
  slotEdge: hex("#5a5a5a", 230),
  select: hex("#ffffff"),
  selectDark: hex("#303030"),
  buttons: [
    [hex("#3a3a3a"), hex("#444444"), hex("#1a1a1a")],
    [hex("#6f6f6f"), hex("#8c8c8c"), hex("#222222")],
    [hex("#8a9aa6"), hex("#aebfca"), hex("#222222")],
  ],
};

const icons = () => {
  const out = new Picture(256, 256);
  const dark = hex("#1a1a1a", 160);
  const light = hex("#ffffff", 235);

  out.fill(6, 1, 3, 13, dark);
  out.fill(1, 6, 13, 3, dark);
  out.fill(7, 2, 1, 11, light);
  out.fill(2, 7, 11, 1, light);
  out.set(7, 7, hex("#9be7ff"));

  return out;
};

const particles = () => {
  const out = new Picture(128, 128);
  const white = hex("#ffffff");

  out.fill(2, 14, 3, 2, hex("#cfe9ff"));
  out.set(3, 14, white);
  out.paint(8, 0, 8, 8, (x, y) => {
    const d = Math.hypot(x - 3.5, y - 3.5);

    return d < 2 ? white : d < 3.5 ? hex("#ffffff", 150) : CLEAR;
  });
  out.draw(
    [
      "...#....",
      "...#....",
      ".#.#.#..",
      "..###...",
      "#######.",
      "..###...",
      ".#.#.#..",
      "...#....",
    ],
    { "#": white },
    16,
    0
  );
  out.paint(24, 0, 8, 8, (x, y) => {
    const d = Math.hypot(x - 3.5, y - 3.5);

    return d >= 2 && d < 3.6 ? white : CLEAR;
  });
  out.fill(33, 1, 6, 6, white);

  return out;
};

const clouds = () => {
  const out = new Picture(256, 256);

  out.paint(0, 0, 256, 256, (x, y) => {
    const n =
      noise(x, y, { cell: 32, period: 8, seed: 201 }) * 0.6 +
      noise(x, y, { cell: 16, period: 16, seed: 202 }) * 0.3 +
      noise(x, y, { cell: 8, period: 32, seed: 203 }) * 0.1;

    return n > 0.56 ? hex("#ffffff") : CLEAR;
  });

  return out;
};

const rain = () => {
  const out = new Picture(128, 512);
  const color = hex("#d6e8ff");

  for (let i = 0; i < 520; i += 1) {
    const x = Math.floor(hash(i, 1, 301) * 128);
    const y = Math.floor(hash(i, 2, 301) * 512);
    const length = 8 + Math.floor(hash(i, 3, 301) * 28);
    const alpha = 90 + Math.floor(hash(i, 4, 301) * 120);

    for (let k = 0; k < length; k += 1) {
      out.set(x, (y + k) % 512, withAlpha(color, alpha));
    }
  }

  return out;
};

const snow = () => {
  const out = new Picture(64, 256);
  const color = hex("#ffffff");

  for (let i = 0; i < 170; i += 1) {
    const x = Math.floor(hash(i, 1, 401) * 64);
    const y = Math.floor(hash(i, 2, 401) * 256);
    const big = hash(i, 3, 401) > 0.6;
    const alpha = 170 + Math.floor(hash(i, 4, 401) * 85);

    out.set(x, y, withAlpha(color, alpha));
    if (big) {
      out.set((x + 1) % 64, y, withAlpha(color, alpha - 60));
      out.set(x, (y + 1) % 256, withAlpha(color, alpha - 60));
    }
  }

  return out;
};

const touch = () => {
  const out = new Picture(512, 512);
  const wedge = (top, fill, edge, mark) => {
    out.paint(0, top, 512, 256, (x, y) => {
      const dx = x - 256;
      const dy = 256 - y;
      const d = Math.hypot(dx, dy);
      const inWedge = dy > 0 && Math.abs(dx) <= dy && d <= 246;

      if (!inWedge) return CLEAR;
      if (d > 238 || dy - Math.abs(dx) < 6) return edge;

      return fill;
    });
    for (let i = 0; i < 26; i += 1) {
      for (let t = 0; t < 10; t += 1) {
        out.set(256 - i, top + 186 - i - t, mark);
        out.set(256 + i, top + 186 - i - t, mark);
      }
    }
  };

  wedge(0, hex("#141a22", 150), hex("#7fa7b8", 220), hex("#f2f6ff", 230));
  wedge(256, hex("#5f93a8", 200), hex("#dff3f7", 240), hex("#141a22", 230));

  return out;
};


const readFont8x8 = () => {
  const source = readFileSync(FONT_FILE, "utf8");
  const body = source.slice(source.indexOf("font8x8_basic[128][8]"));
  const rows = [
    ...body.matchAll(/\{\s*((?:0x[\dA-Fa-f]{2}\s*,?\s*){8})\}/g),
  ].map((match) =>
    match[1]
      .match(/0x[\dA-Fa-f]{2}/g)
      .map((value) => Number.parseInt(value, 16))
  );

  if (rows.length !== 128)
    throw new Error(
      `font8x8_basic.h: expected 128 glyphs, found ${rows.length}`
    );

  return rows.map((glyph) =>
    glyph.map((row) =>
      [...Array(8).keys()].map((bit) => ((row >> bit) & 1 ? "#" : ".")).join("")
    )
  );
};

const EMPTY_GLYPH = Array(8).fill("........");
const shiftDown = (glyph, n) =>
  [...Array(n).fill("........"), ...glyph].slice(0, 8);
const accented = (glyph, accent, upper = false) => {
  const base = upper ? shiftDown(glyph, 1) : glyph;
  const marks = {
    acute: ["...##...", "..##...."],
    grave: ["..##....", "...##..."],
    circumflex: ["...##...", "..#..#.."],
    diaeresis: ["..#..#..", "........"],
    ring: ["...##...", "...##..."],
    tilde: ["..##..#.", ".#..##.."],
  }[accent];
  const rows = base.map((row) => [...row]);
  const top = upper ? [marks[0]] : marks;

  top.forEach((mark, y) => {
    [...mark].forEach((character, x) => {
      if (character === "#") rows[y][x] = "#";
    });
  });

  return rows.map((row) => row.join(""));
};
const cedilla = (glyph) => {
  const rows = glyph.map((row) => [...row]);

  rows[7][2] = "#";
  rows[7][3] = "#";
  rows[6][3] = "#";

  return rows.map((row) => row.join(""));
};
const own = (...rows) => rows;
const pattern = (test) =>
  [...Array(8).keys()].map((y) =>
    [...Array(8).keys()].map((x) => (test(x, y) ? "#" : ".")).join("")
  );
const box = (up, right, down, left) =>
  pattern((x, y) => {
    const vertical = (arm, from, to) =>
      y >= from &&
      y <= to &&
      (arm === 1 ? x === 3 : arm === 2 && (x === 2 || x === 5));
    const horizontal = (arm, from, to) =>
      x >= from &&
      x <= to &&
      (arm === 1 ? y === 3 : arm === 2 && (y === 2 || y === 5));
    const centreX = up === 2 || down === 2 ? 5 : 3;
    const centreY = left === 2 || right === 2 ? 5 : 3;

    return (
      vertical(up, 0, centreY) ||
      vertical(down, left || right ? Math.min(2, centreY) : 0, 7) ||
      horizontal(left, 0, centreX) ||
      horizontal(right, up || down ? Math.min(2, centreX) : 0, 7)
    );
  });

const upperHalf = (ascii) => {
  const a = (character) => ascii[character.charCodeAt(0)];
  // prettier-ignore
  const shapes = {
    0x80: cedilla(a("C")), 0x81: accented(a("u"), "diaeresis"), 0x82: accented(a("e"), "acute"),
    0x83: accented(a("a"), "circumflex"), 0x84: accented(a("a"), "diaeresis"), 0x85: accented(a("a"), "grave"),
    0x86: accented(a("a"), "ring"), 0x87: cedilla(a("c")), 0x88: accented(a("e"), "circumflex"),
    0x89: accented(a("e"), "diaeresis"), 0x8a: accented(a("e"), "grave"), 0x8b: accented(a("i"), "diaeresis"),
    0x8c: accented(a("i"), "circumflex"), 0x8d: accented(a("i"), "grave"), 0x8e: accented(a("A"), "diaeresis", true),
    0x8f: accented(a("A"), "ring", true), 0x90: accented(a("E"), "acute", true),
    0x91: own("........", "........", ".######.", "....#.#.", ".#####..", "#.#.#...", ".######.", "........"),
    0x92: own(".#####..", "#..#....", "#..#....", "#..####.", "####....", "#..#....", "#..####.", "........"),
    0x93: accented(a("o"), "circumflex"), 0x94: accented(a("o"), "diaeresis"), 0x95: accented(a("o"), "grave"),
    0x96: accented(a("u"), "circumflex"), 0x97: accented(a("u"), "grave"), 0x98: accented(a("y"), "diaeresis"),
    0x99: accented(a("O"), "diaeresis", true), 0x9a: accented(a("U"), "diaeresis", true),
    0x9b: own("...#....", "..####..", ".#.#....", ".#.#....", ".#.#....", "..####..", "...#....", "........"),
    0x9c: own("..###...", ".#...#..", ".#......", "####....", ".#......", ".#...#..", "######..", "........"),
    0x9d: own("#....#..", ".#..#...", "..##....", ".####...", "..##....", ".####...", "..##....", "........"),
    0x9e: own("###.....", "#..#....", "###.###.", "#....#..", "#...###.", "#....#..", ".....##.", "........"),
    0x9f: own("...##...", "..#.....", ".###....", "..#.....", "..#.....", "..#.....", ".#......", "........"),
    0xa0: accented(a("a"), "acute"), 0xa1: accented(a("i"), "acute"), 0xa2: accented(a("o"), "acute"),
    0xa3: accented(a("u"), "acute"), 0xa4: accented(a("n"), "tilde"), 0xa5: accented(a("N"), "tilde", true),
    0xa6: own("..###...", ".....#..", "..####..", ".#...#..", "..####..", "........", ".#####..", "........"),
    0xa7: own("..###...", ".#...#..", ".#...#..", ".#...#..", "..###...", "........", ".#####..", "........"),
    0xa8: own("...#....", "........", "...#....", "..#.....", ".#......", ".#...#..", "..###...", "........"),
    0xa9: own("........", "........", "######..", ".....#..", ".....#..", "........", "........", "........"),
    0xaa: own("........", "........", "######..", "#.......", "#.......", "........", "........", "........"),
    0xab: own("#.......", "#....#..", "#...#...", "...#.##.", "..#...#.", ".#...#..", "#...###.", "........"),
    0xac: own("#.......", "#....#..", "#...#...", "...#.#..", "..#.##..", ".#.####.", "#....#..", "........"),
    0xad: own("...#....", "........", "...#....", "...#....", "...#....", "...#....", "...#....", "........"),
    0xae: own("........", "..#..#..", ".#..#...", "#..#....", ".#..#...", "..#..#..", "........", "........"),
    0xaf: own("........", "#..#....", ".#..#...", "..#..#..", ".#..#...", "#..#....", "........", "........"),
    0xb0: pattern((x, y) => (x + y) % 2 === 0 && y % 2 === 0),
    0xb1: pattern((x, y) => (x + y) % 2 === 0),
    0xb2: pattern((x, y) => !((x + y) % 2 === 0 && y % 2 === 0)),
    0xb3: box(1, 0, 1, 0), 0xb4: box(1, 0, 1, 1), 0xb5: box(1, 0, 1, 2), 0xb6: box(2, 0, 2, 1),
    0xb7: box(0, 0, 2, 1), 0xb8: box(0, 0, 1, 2), 0xb9: box(2, 0, 2, 2), 0xba: box(2, 0, 2, 0),
    0xbb: box(0, 0, 2, 2), 0xbc: box(2, 0, 0, 2), 0xbd: box(2, 0, 0, 1), 0xbe: box(1, 0, 0, 2),
    0xbf: box(0, 0, 1, 1), 0xc0: box(1, 1, 0, 0), 0xc1: box(1, 1, 0, 1), 0xc2: box(0, 1, 1, 1),
    0xc3: box(1, 1, 1, 0), 0xc4: box(0, 1, 0, 1), 0xc5: box(1, 1, 1, 1), 0xc6: box(1, 2, 1, 0),
    0xc7: box(2, 1, 2, 0), 0xc8: box(2, 2, 0, 0), 0xc9: box(0, 2, 2, 0), 0xca: box(2, 2, 0, 2),
    0xcb: box(0, 2, 2, 2), 0xcc: box(2, 2, 2, 0), 0xcd: box(0, 2, 0, 2), 0xce: box(2, 2, 2, 2),
    0xcf: box(1, 2, 0, 2), 0xd0: box(2, 1, 0, 1), 0xd1: box(0, 2, 1, 2), 0xd2: box(0, 1, 2, 1),
    0xd3: box(2, 1, 0, 0), 0xd4: box(1, 2, 0, 0), 0xd5: box(0, 2, 1, 0), 0xd6: box(0, 1, 2, 0),
    0xd7: box(2, 1, 2, 1), 0xd8: box(1, 2, 1, 2), 0xd9: box(1, 0, 0, 1), 0xda: box(0, 1, 1, 0),
    0xdb: pattern(() => true), 0xdc: pattern((x, y) => y >= 4), 0xdd: pattern((x) => x < 4),
    0xde: pattern((x) => x >= 4), 0xdf: pattern((x, y) => y < 4),
    0xe0: own("........", "........", "..##.##.", ".#..#.#.", "#...#.#.", "#...#.#.", ".###.##.", "........"),
    0xe1: own("..###...", ".#...#..", ".#..#...", ".#.##...", ".#...#..", ".#...#..", ".#.###..", ".#......"),
    0xe2: own("######..", "#....#..", "#.......", "#.......", "#.......", "#.......", "#.......", "........"),
    0xe3: own("........", "........", ".######.", "..#..#..", "..#..#..", "..#..#..", ".##..##.", "........"),
    0xe4: own("######..", ".#......", "..#.....", "...#....", "..#.....", ".#......", "######..", "........"),
    0xe5: own("........", "........", "..#####.", ".#..#...", "#...#...", "#...#...", ".###....", "........"),
    0xe6: own("........", "........", ".#...#..", ".#...#..", ".#...#..", ".#..##..", ".###.#..", ".#......"),
    0xe7: own("........", "........", "######..", "..#.....", "..#.....", "..#..#..", "...##...", "........"),
    0xe8: own("...#....", ".#####..", "#..#..#.", "#..#..#.", "#..#..#.", ".#####..", "...#....", "........"),
    0xe9: own(".####...", "#....#..", "#....#..", "######..", "#....#..", "#....#..", ".####...", "........"),
    0xea: own(".####...", "#....#..", "#....#..", "#....#..", ".#..#...", ".#..#...", "##..##..", "........"),
    0xeb: own("..###...", ".#......", "..#.....", ".####...", "#....#..", "#....#..", ".####...", "........"),
    0xec: own("........", "........", ".##.##..", "#..#..#.", "#..#..#.", ".##.##..", "........", "........"),
    0xed: own("........", "...#....", ".#####..", "#..#..#.", "#..#..#.", ".#####..", "...#....", "...#...."),
    0xee: own("........", "........", "..####..", ".#......", ".###....", ".#......", "..####..", "........"),
    0xef: own("........", "........", ".####...", "#....#..", "#....#..", "#....#..", "#....#..", "........"),
    0xf0: own("........", "######..", "........", "######..", "........", "######..", "........", "........"),
    0xf1: own("...#....", "...#....", ".#####..", "...#....", "...#....", "........", ".#####..", "........"),
    0xf2: own("#.......", ".##.....", "...##...", ".##.....", "#.......", "........", "#####...", "........"),
    0xf3: own("....#...", "..##....", "##......", "..##....", "....#...", "........", "#####...", "........"),
    0xf4: own("....##..", "...#..#.", "...#....", "...#....", "...#....", "...#....", "...#....", "...#...."),
    0xf5: own("...#....", "...#....", "...#....", "...#....", "...#....", "...#....", "#..#....", ".##....."),
    0xf6: own("........", "...#....", "........", ".#####..", "........", "...#....", "........", "........"),
    0xf7: own("........", ".##..#..", "#..##...", "........", ".##..#..", "#..##...", "........", "........"),
    0xf8: own("..##....", ".#..#...", ".#..#...", "..##....", "........", "........", "........", "........"),
    0xf9: own("........", "........", "..##....", ".####...", ".####...", "..##....", "........", "........"),
    0xfa: own("........", "........", "........", "...#....", "........", "........", "........", "........"),
    0xfb: own(".....##.", "....#...", "....#...", "#...#...", ".#..#...", "..#.#...", "...##...", "........"),
    0xfc: own("........", "#.##....", "##..#...", "#...#...", "#...#...", "........", "........", "........"),
    0xfd: own(".##.....", "#..#....", "...#....", "..#.....", ".#......", "####....", "........", "........"),
    0xfe: own("........", ".#####..", ".#####..", ".#####..", ".#####..", ".#####..", "........", "........"),
    0xff: EMPTY_GLYPH,
  };

  return shapes;
};
const CONTROL_GLYPHS = {
  // prettier-ignore
  0x01: own(".######.", "#......#", "#.#..#.#", "#......#", "#.#..#.#", "#..##..#", ".######.", "........"),
  // prettier-ignore
  0x02: own(".######.", "########", "##.##.##", "########", "##.##.##", "###..###", ".######.", "........"),
  // prettier-ignore
  0x03: own(".##..##.", "########", "########", "########", ".######.", "..####..", "...##...", "........"),
  // prettier-ignore
  0x04: own("...##...", "..####..", ".######.", "########", ".######.", "..####..", "...##...", "........"),
  // prettier-ignore
  0x05: own("...##...", "..####..", "...##...", ".######.", "########", "...##...", "..####..", "........"),
  // prettier-ignore
  0x06: own("...##...", "..####..", ".######.", "########", "########", "...##...", "..####..", "........"),
  // prettier-ignore
  0x07: own("........", "........", "...##...", "..####..", "..####..", "...##...", "........", "........"),
  // prettier-ignore
  0x09: own("........", "..####..", ".#....#.", ".#....#.", ".#....#.", "..####..", "........", "........"),
  // prettier-ignore
  0x0b: own("....####", "......##", "....#.##", ".####.#.", "#....#..", "#....#..", ".####...", "........"),
  // prettier-ignore
  0x0c: own("..####..", ".#....#.", ".#....#.", "..####..", "...##...", ".######.", "...##...", "........"),
  // prettier-ignore
  0x0d: own("....##..", "....###.", "....#.##", "....#...", "....#...", "..###...", "..###...", "........"),
  // prettier-ignore
  0x0e: own("..######", "..#....#", "..#....#", "..#....#", "###..###", "###..###", "........", "........"),
  // prettier-ignore
  0x10: own("#.......", "###.....", "#####...", "#######.", "#####...", "###.....", "#.......", "........"),
  // prettier-ignore
  0x11: own(".......#", ".....###", "...#####", ".#######", "...#####", ".....###", ".......#", "........"),
  // prettier-ignore
  0x12: own("...##...", "..####..", ".######.", "...##...", ".######.", "..####..", "...##...", "........"),
  // prettier-ignore
  0x13: own(".##.##..", ".##.##..", ".##.##..", ".##.##..", ".##.##..", "........", ".##.##..", "........"),
  // prettier-ignore
  0x16: own("........", "........", "........", "######..", "######..", "######..", "........", "........"),
  // prettier-ignore
  0x18: own("...##...", "..####..", ".######.", "...##...", "...##...", "...##...", "...##...", "........"),
  // prettier-ignore
  0x19: own("...##...", "...##...", "...##...", "...##...", ".######.", "..####..", "...##...", "........"),
  // prettier-ignore
  0x1a: own("........", "...#....", "...##...", ".######.", "...##...", "...#....", "........", "........"),
  // prettier-ignore
  0x1b: own("........", "....#...", "...##...", ".######.", "...##...", "....#...", "........", "........"),
  // prettier-ignore
  0x1c: own("........", "........", "#.......", "#.......", "#.......", "#.......", "######..", "........"),
  // prettier-ignore
  0x1d: own("........", "..#..#..", ".##..##.", "########", ".##..##.", "..#..#..", "........", "........"),
  // prettier-ignore
  0x1e: own("........", "...##...", "..####..", ".######.", "########", "........", "........", "........"),
  // prettier-ignore
  0x1f: own("........", "........", "########", ".######.", "..####..", "...##...", "........", "........"),
};

const font = () => {
  const ascii = readFont8x8();
  const upper = upperHalf(ascii);
  const out = new Picture(128, 128);
  const white = hex("#ffffff");

  for (let code = 0; code < 256; code += 1) {
    const glyph =
      code < 128 ? CONTROL_GLYPHS[code] || ascii[code] : upper[code];

    if (!glyph) throw new Error(`no glyph for code ${code}`);
    out.draw(glyph, { "#": white }, (code % 16) * 8, Math.floor(code / 16) * 8);
  }

  return out;
};


const paintBox = (picture, x, y, [sx, sy, sz], faces) => {
  const rects = {
    top: [x + sz, y, sx, sz],
    bottom: [x + sz + sx, y, sx, sz],
    right: [x, y + sz, sz, sy],
    front: [x + sz, y + sz, sx, sy],
    left: [x + sz + sx, y + sz, sz, sy],
    back: [x + 2 * sz + sx, y + sz, sx, sy],
  };

  Object.entries(rects).forEach(([face, [fx, fy, fw, fh]]) => {
    const paint = faces[face] || faces.all;

    if (!paint) return;
    if (typeof paint === "function") paint(picture, fx, fy, fw, fh);
    else picture.fill(fx, fy, fw, fh, paint);
  });
};
const textured =
  (color, seed, strength = 0.06) =>
  (picture, x, y, w, h) =>
    picture.paint(x, y, w, h, (xx, yy) =>
      shade(color, 1 - strength + strength * 2 * speckle(xx, yy, seed))
    );
const face =
  (fill, rows, key, dx = 0, dy = 0) =>
  (picture, x, y, w, h) => {
    if (typeof fill === "function") fill(picture, x, y, w, h);
    else picture.fill(x, y, w, h, fill);
    picture.draw(rows, key, x + dx, y + dy);
  };

const ROBOT = {
  shell: hex("#b9c2cc"),
  dark: hex("#5a6673"),
  visor: hex("#1c2b3a"),
  eye: hex("#5fe3ff"),
  chest: hex("#e5862b"),
  boot: hex("#3a424b"),
  joint: hex("#7c8893"),
};
const robotParts = (picture) => {
  const { shell, dark, visor, eye, chest, boot, joint } = ROBOT;
  const steel = textured(shell, 501);
  const headFront = face(
    steel,
    [
      "........",
      "........",
      "VVVVVVVV",
      "VEEVVEEV",
      "VEEVVEEV",
      "VVVVVVVV",
      "........",
      "..DDDD..",
    ],
    { V: visor, E: eye, D: dark }
  );
  const headLeft = face(
    steel,
    [
      "........",
      "........",
      "VV......",
      "VV......",
      "VV......",
      "VV......",
      "........",
      "........",
    ],
    { V: visor }
  );
  const headRight = face(
    steel,
    [
      "........",
      "........",
      "......VV",
      "......VV",
      "......VV",
      "......VV",
      "........",
      "........",
    ],
    { V: visor }
  );
  const headTop = face(
    steel,
    [
      "........",
      "........",
      "........",
      "...DD...",
      "...DD...",
      "........",
      "........",
      "........",
    ],
    { D: dark }
  );
  const bodyBack = face(
    steel,
    [
      "........",
      "........",
      ".DDDDDD.",
      ".DJJJJD.",
      ".DJJJJD.",
      ".DDDDDD.",
      "........",
      "........",
      "........",
      "........",
      "........",
      "........",
    ],
    { D: dark, J: joint }
  );
  const bodyFront = face(
    steel,
    [
      "........",
      ".CCCCCC.",
      ".CCCCCC.",
      ".CCCCCC.",
      ".CCCCCC.",
      "........",
      "..D..D..",
      "..D..D..",
      "........",
      "DDDDDDDD",
      "........",
      "........",
    ],
    { C: chest, D: dark }
  );
  const limb = face(
    steel,
    [
      "....",
      "....",
      "....",
      "....",
      "....",
      "JJJJ",
      "....",
      "....",
      "....",
      "....",
      "BBBB",
      "BBBB",
    ],
    { B: boot, J: joint }
  );
  const armSide = face(
    steel,
    [
      "....",
      "....",
      "....",
      "....",
      "....",
      "JJJJ",
      "....",
      "....",
      "....",
      "....",
      "BBBB",
      "BBBB",
    ],
    { B: boot, J: joint }
  );

  paintBox(picture, 0, 0, [8, 8, 8], {
    all: steel,
    front: headFront,
    left: headLeft,
    right: headRight,
    top: headTop,
  });
  paintBox(picture, 16, 16, [8, 12, 4], {
    all: steel,
    front: bodyFront,
    back: bodyBack,
  });
  paintBox(picture, 40, 16, [4, 12, 4], {
    all: steel,
    front: limb,
    back: limb,
    left: armSide,
    right: armSide,
    bottom: dark,
  });
  paintBox(picture, 0, 16, [4, 12, 4], {
    all: steel,
    front: limb,
    back: limb,
    left: limb,
    right: limb,
    bottom: boot,
  });
};
const charSkin = () => {
  const out = new Picture(64, 32);

  robotParts(out);

  return out;
};
const playerSkin = () => {
  const out = new Picture(64, 64);

  robotParts(out);
  out.put(out.crop(0, 16, 16, 16), 16, 48);
  out.put(out.crop(40, 16, 16, 16), 32, 48);

  return out;
};

const creature = (paint) => {
  const out = new Picture(64, 32);

  paint(out);

  return out;
};
const EYES = { K: hex("#111111"), W: hex("#f8f8f8") };

const zombieSkin = () =>
  creature((out) => {
    const moss = textured(hex("#5c7d4a"), 511, 0.1);
    const crack = hex("#3a4f2e");

    out.paint(0, 0, 64, 32, (x, y) =>
      shade(hex("#5c7d4a"), 0.9 + 0.2 * speckle(x, y, 512))
    );
    paintBox(out, 0, 0, [8, 8, 8], {
      all: moss,
      front: face(
        moss,
        [
          "........",
          "........",
          ".AA..AA.",
          ".AA..AA.",
          "........",
          "........",
          "..CCCC..",
          "........",
        ],
        { A: hex("#e0b240"), C: crack }
      ),
    });
    paintBox(out, 16, 16, [8, 12, 4], {
      all: moss,
      front: face(
        moss,
        [
          "........",
          "..C.....",
          "...C....",
          "...C.C..",
          "....C...",
          "........",
          ".C......",
          "..C.....",
          "........",
          "........",
          "........",
          "........",
        ],
        { C: crack }
      ),
    });
    paintBox(out, 40, 16, [4, 12, 4], { all: moss, bottom: crack });
    paintBox(out, 0, 16, [4, 12, 4], { all: moss, bottom: crack });
  });

const skeletonSkin = () =>
  creature((out) => {
    const enamel = textured(hex("#e8e4d8"), 521, 0.04);
    const joint = hex("#6f7f8c");

    out.paint(0, 0, 64, 32, (x, y) =>
      shade(hex("#e8e4d8"), 0.96 + 0.08 * speckle(x, y, 522))
    );
    paintBox(out, 0, 0, [8, 8, 8], {
      all: enamel,
      front: face(
        enamel,
        [
          "........",
          "........",
          ".KK..KK.",
          ".KK..KK.",
          "........",
          "...JJ...",
          "........",
          "........",
        ],
        { ...EYES, J: joint }
      ),
    });
    paintBox(out, 16, 16, [8, 12, 4], {
      all: enamel,
      front: face(
        enamel,
        [
          "........",
          ".JJJJJJ.",
          "........",
          ".JJJJJJ.",
          "........",
          ".JJJJJJ.",
          "........",
          "........",
          "...JJ...",
          "........",
          "........",
          "........",
        ],
        { J: joint }
      ),
    });
    paintBox(out, 40, 16, [2, 12, 2], {
      all: enamel,
      front: face(
        enamel,
        [
          "..",
          "..",
          "..",
          "..",
          "JJ",
          "..",
          "..",
          "..",
          "..",
          "..",
          "JJ",
          "..",
        ],
        { J: joint }
      ),
    });
    paintBox(out, 0, 16, [2, 12, 2], {
      all: enamel,
      front: face(
        enamel,
        [
          "..",
          "..",
          "..",
          "..",
          "..",
          "JJ",
          "..",
          "..",
          "..",
          "..",
          "..",
          "JJ",
        ],
        { J: joint }
      ),
    });
  });

const creeperSkin = () =>
  creature((out) => {
    const green = hex("#3f9d6b");
    const skin = (picture, x, y, w, h) =>
      picture.paint(x, y, w, h, (xx, yy) =>
        (xx + yy) % 5 === 0 && speckle(xx, yy, 531) > 0.5
          ? hex("#bfe8c9")
          : shade(green, 0.92 + 0.16 * speckle(xx, yy, 532))
      );

    skin(out, 0, 0, 64, 32);
    paintBox(out, 0, 0, [8, 8, 8], {
      all: skin,
      front: face(
        skin,
        [
          "........",
          ".WW..WW.",
          ".WK..KW.",
          ".WW..WW.",
          "........",
          "........",
          "..KKKK..",
          "........",
        ],
        EYES
      ),
    });
    paintBox(out, 16, 16, [8, 12, 4], { all: skin });
    paintBox(out, 0, 16, [4, 6, 4], { all: skin, bottom: hex("#2a6b48") });
  });

const pigSkin = () =>
  creature((out) => {
    const pink = hex("#e9a0b4");
    const skin = (picture, x, y, w, h) =>
      picture.paint(x, y, w, h, (xx, yy) =>
        speckle(xx >> 2, yy >> 2, 541) > 0.8
          ? hex("#f6dce3")
          : shade(pink, 0.94 + 0.12 * speckle(xx, yy, 542))
      );

    skin(out, 0, 0, 64, 32);
    paintBox(out, 0, 0, [8, 8, 8], {
      all: skin,
      front: face(
        skin,
        [
          "........",
          ".KK..KK.",
          ".KK..KK.",
          "........",
          "..SSSS..",
          "..SNSN..",
          "..SSSS..",
          "........",
        ],
        { ...EYES, S: hex("#c76f8c"), N: hex("#5a2a3a") }
      ),
    });
    paintBox(out, 28, 8, [10, 16, 8], { all: skin });
    paintBox(out, 0, 16, [4, 6, 4], { all: skin, bottom: hex("#8a4a5c") });
  });

const sheepSkin = () =>
  creature((out) => {
    const grey = hex("#c9c9cf");
    const skin = textured(grey, 551, 0.05);
    const dark = textured(hex("#5a5a66"), 552, 0.05);

    skin(out, 0, 0, 64, 32);
    paintBox(out, 0, 0, [6, 6, 8], {
      all: dark,
      front: face(
        dark,
        ["......", ".WW.WW", ".KW.KW", "......", "..NN..", "......"],
        { ...EYES, N: hex("#3a3a44") }
      ),
    });
    paintBox(out, 28, 8, [8, 16, 6], { all: skin });
    paintBox(out, 0, 16, [4, 12, 4], { all: dark, bottom: hex("#3a3a44") });
  });
const sheepFurSkin = () =>
  creature((out) => {
    const fleece = (picture, x, y, w, h) =>
      picture.paint(x, y, w, h, (xx, yy) => {
        const n = speckle(xx, yy, 561);

        return n > 0.86
          ? hex("#dcdce2")
          : n > 0.7
            ? hex("#eeeef2")
            : hex("#fafafc");
      });

    fleece(out, 0, 0, 64, 32);
    paintBox(out, 0, 0, [6, 6, 8], { all: fleece, front: hex("#000000", 0) });
    paintBox(out, 28, 8, [8, 16, 6], { all: fleece });
    paintBox(out, 0, 16, [4, 6, 4], { all: fleece });
  });

const chickenSkin = () =>
  creature((out) => {
    const yellow = hex("#f2e68c");
    const feathers = textured(yellow, 571, 0.06);

    feathers(out, 0, 0, 64, 32);
    paintBox(out, 0, 0, [4, 6, 3], {
      all: feathers,
      front: face(
        feathers,
        ["....", "K..K", "....", "....", "....", "...."],
        EYES
      ),
    });
    paintBox(out, 14, 0, [4, 2, 2], { all: hex("#e8901f") });
    paintBox(out, 14, 4, [2, 2, 2], { all: hex("#d8403a") });
    paintBox(out, 0, 9, [6, 6, 7], { all: feathers, bottom: hex("#d9ca6a") });
    paintBox(out, 24, 13, [1, 4, 6], {
      all: textured(hex("#e6d87a"), 572, 0.06),
    });
    out.fill(32, 0, 8, 8, hex("#e8901f"));
  });

const spiderSkin = () =>
  creature((out) => {
    const charcoal = hex("#2e2e36");
    const skin = (picture, x, y, w, h) =>
      picture.paint(x, y, w, h, (xx, yy) =>
        speckle(xx, yy, 581) > 0.9
          ? hex("#6a4a8a")
          : shade(charcoal, 0.9 + 0.2 * speckle(xx, yy, 582))
      );

    skin(out, 0, 0, 64, 32);
    paintBox(out, 32, 4, [8, 8, 8], {
      all: skin,
      front: face(
        skin,
        [
          "........",
          "........",
          ".R.RR.R.",
          "........",
          "..R..R..",
          "........",
          "........",
          "........",
        ],
        { R: hex("#ff3b3b") }
      ),
    });
    paintBox(out, 0, 0, [6, 6, 6], { all: skin });
    paintBox(out, 0, 12, [10, 8, 12], {
      all: skin,
      top: (picture, x, y, w, h) => {
        skin(picture, x, y, w, h);
        picture.fill(x + 3, y + 2, 4, 2, hex("#6a4a8a"));
        picture.fill(x + 4, y + 5, 2, 4, hex("#6a4a8a"));
      },
    });
    paintBox(out, 18, 0, [16, 2, 2], { all: skin });
  });


const kenneyTile = async (index) => {
  const name = KENNEY_TILES[index];
  const raw = await sharp(join(KENNEY_DIR, `${name}.png`))
    .ensureAlpha()
    .resize(TILE, TILE, { kernel: "lanczos3" })
    .raw()
    .toBuffer();
  const out = tile();

  out.data.set(raw);
  if (SPRITE_TILES.has(index)) {
    return out.mapped((color) =>
      color[3] >= 128 ? withAlpha(color, 255) : CLEAR
    );
  }
  if (TRANSLUCENT[index]) {
    const deepen =
      index === 14
        ? (color) => mix(color, hex("#3d86c8"), 0.4)
        : (color) => color;

    return out.mapped((color) => withAlpha(deepen(color), TRANSLUCENT[index]));
  }

  return out.mapped((color) => withAlpha(color, 255));
};

const terrainTiles = async () => {
  const tiles = new Map();

  for (const index of Object.keys(KENNEY_TILES).map(Number)) {
    tiles.set(index, await kenneyTile(index));
  }
  const planks = tiles.get(4);
  const drawn = {
    5: slabSide(),
    6: smoothStone(12),
    8: tntSide(),
    9: tntEnd(true),
    10: tntEnd(false),
    11: sprite(ROPE),
    12: sprite(ROSE),
    13: sprite(DANDELION),
    15: sprite(SAPLING),
    17: bedrock(),
    23: metal(hex("#c9cfd6"), 131, "top"),
    24: metal(hex("#e2b532"), 132, "top"),
    25: sandstone("top"),
    26: pillar("top"),
    35: bookshelf(planks),
    36: mossy(tiles.get(16)),
    37: obsidian(),
    38: fireFrame(0, FIRE_FRAMES),
    39: metal(hex("#c9cfd6"), 133, "side"),
    40: metal(hex("#e2b532"), 134, "side"),
    41: sandstone("side"),
    42: pillar("side"),
    48: sponge(),
    49: glass(),
    53: crate(planks),
    54: ceramic(),
    55: metal(hex("#c9cfd6"), 135, "bottom"),
    56: metal(hex("#e2b532"), 136, "bottom"),
    57: sandstone("bottom"),
    58: pillar("bottom"),
    86: magma(),
  };

  Object.entries(drawn).forEach(([index, picture]) =>
    tiles.set(Number(index), picture)
  );
  Object.entries(WOOL).forEach(([index, color]) =>
    tiles.set(Number(index), wool(color))
  );

  return tiles;
};

const terrain = (tiles) => {
  const out = new Picture(ATLAS, ATLAS);
  const blank = filler();

  for (let index = 0; index < 256; index += 1) {
    out.put(
      tiles.get(index) || blank,
      (index % 16) * TILE,
      Math.floor(index / 16) * TILE
    );
  }

  return out;
};

const animations = (tiles) => {
  const out = new Picture(512, 48);

  for (let f = 0; f < WATER_FRAMES; f += 1)
    out.put(waterFrame(tiles.get(14), f, WATER_FRAMES), f * TILE, 0);
  for (let f = 0; f < LAVA_FRAMES; f += 1)
    out.put(lavaFrame(tiles.get(30), f, LAVA_FRAMES), f * TILE, 16);
  for (let f = 0; f < FIRE_FRAMES; f += 1)
    out.put(fireFrame(f, FIRE_FRAMES), f * TILE, 32);

  return out;
};

const png = (picture) =>
  sharp(
    Buffer.from(
      picture.data.buffer,
      picture.data.byteOffset,
      picture.data.byteLength
    ),
    {
      raw: { channels: 4, height: picture.height, width: picture.width },
    }
  )
    .png({
      adaptiveFiltering: false,
      compressionLevel: 9,
      effort: 10,
      palette: false,
    })
    .toBuffer();

const draw = async () => {
  const tiles = await terrainTiles();
  const pictures = {
    "animations.png": animations(tiles),
    "char.png": charSkin(),
    "chicken.png": chickenSkin(),
    "clouds.png": clouds(),
    "creeper.png": creeperSkin(),
    "default.png": font(),
    "gui.png": gui(GUI_MODERN),
    "gui_classic.png": gui(GUI_CLASSIC),
    "icons.png": icons(),
    "particles.png": particles(),
    "pig.png": pigSkin(),
    "rain.png": rain(),
    "sheep.png": sheepSkin(),
    "sheep_fur.png": sheepFurSkin(),
    "skeleton.png": skeletonSkin(),
    "snow.png": snow(),
    "spider.png": spiderSkin(),
    "terrain.png": terrain(tiles),
    "touch.png": touch(),
    "zombie.png": zombieSkin(),
  };

  Object.entries(pictures).forEach(([name, picture]) => {
    const [width, height] = FILES[name];

    if (picture.width !== width || picture.height !== height) {
      throw new Error(
        `${name} is ${picture.width}x${picture.height}, not ${width}x${height}`
      );
    }
  });

  return { pictures, skin: playerSkin() };
};

const build = async () => {
  const { pictures, skin } = await draw();
  const files = new Map();

  for (const name of Object.keys(FILES).sort()) {
    files.set(
      name,
      name === "animations.txt"
        ? Buffer.from(ANIMATIONS_TXT, "utf8")
        : await png(pictures[name])
    );
  }
  const zipInput = {};

  for (const [name, bytes] of files) {
    zipInput[name] = [
      new Uint8Array(bytes),
      { level: COMPRESSION_LEVEL, mtime: FIXED_MTIME },
    ];
  }

  return {
    files,
    skin: await png(skin),
    zip: Buffer.from(
      zipSync(zipInput, { level: COMPRESSION_LEVEL, mtime: FIXED_MTIME })
    ),
  };
};

const staleFiles = async (root = ROOT) => {
  const { skin, zip } = await build();

  return [
    [ZIP_PATH, zip],
    [SKIN_PATH, skin],
  ]
    .filter(
      ([path, bytes]) =>
        !existsSync(join(root, path)) ||
        !readFileSync(join(root, path)).equals(bytes)
    )
    .map(([path]) => path);
};

module.exports = {
  ANIMATIONS_TXT,
  BLOCKS,
  FILES,
  KENNEY_TILES,
  SKIN_PATH,
  SKIN_SIZE,
  WOOL,
  ZIP_PATH,
  build,
  staleFiles,
};

if (require.main === module) {
  const args = process.argv.slice(2);

  (async () => {
    if (args[0] === "--check") {
      const stale = await staleFiles();

      stale.forEach((path) =>
        console.error(
          `[classicube] ${path} differs from what this script makes`
        )
      );
      if (stale.length === 0)
        console.info("[classicube] both files are current");
      process.exitCode = stale.length === 0 ? 0 : 1;
    } else if (args[0] === "--out" && args[1]) {
      const { files, skin, zip } = await build();

      mkdirSync(args[1], { recursive: true });
      for (const [name, bytes] of files)
        writeFileSync(join(args[1], name), bytes);
      writeFileSync(join(args[1], "default.zip"), zip);
      writeFileSync(join(args[1], "Singleplayer.png"), skin);
      console.info(`[classicube] wrote ${files.size + 2} files to ${args[1]}`);
    } else if (args.length === 0) {
      const { skin, zip } = await build();

      writeFileSync(join(ROOT, ZIP_PATH), zip);
      writeFileSync(join(ROOT, SKIN_PATH), skin);
      console.info(
        `[classicube] wrote ${ZIP_PATH} (${zip.length} bytes) and ${SKIN_PATH} (${skin.length} bytes)`
      );
    } else {
      console.error(
        "Usage: node scripts/makeClassiCubeTextures.js [--check | --out <dir>]"
      );
      process.exitCode = 2;
    }
  })().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
