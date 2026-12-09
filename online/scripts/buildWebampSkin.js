const { mkdirSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");
const { runInNewContext } = require("vm");
const sharp = require("sharp");

const ROOT = join(__dirname, "..");
const BUNDLE_PATH = "public/Program Files/Webamp/webamp.bundle.min.js";
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];


const hex = (value, alpha = 255) => [
  Number.parseInt(value.slice(1, 3), 16),
  Number.parseInt(value.slice(3, 5), 16),
  Number.parseInt(value.slice(5, 7), 16),
  alpha,
];
const CLEAR = [0, 0, 0, 0];
const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
const mix = (from, to, t) =>
  from.map((value, index) => clamp(value + (to[index] - value) * t));
const rgb = ([r, g, b]) => `rgb(${r},${g},${b})`;

const PANEL = hex("#22262e");
const PANEL_DARK = hex("#1a1d24");
const EDGE_LIGHT = hex("#363c47");
const EDGE_DARK = hex("#111317");
const INSET = hex("#0e1116");
const INSET_EDGE = hex("#07090c");
const INSET_LIGHT = hex("#2b313b");
const GRID = hex("#1b2027");
const BUTTON = hex("#2d323b");
const BUTTON_HOVER = hex("#363c47");
const BUTTON_LIGHT = hex("#444b58");
const BUTTON_DARK = hex("#13161b");
const PRESSED = hex("#1b1f26");
const TITLE = hex("#2a2f38");
const GRIP = hex("#3a404b");
const TEXT = hex("#c9ced6");
const TEXT_DIM = hex("#6b7280");
const ACCENT = hex("#3fbf9f");
const ACCENT_DIM = hex("#2a8a72");
const ACCENT_DARK = hex("#1d5c4d");
const ACCENT_LIGHT = hex("#8ff0d4");
const WHITE = hex("#f4f6f8");
const OUTLINE = hex("#14171c");

const VIS_COLORS = [
  INSET,
  GRID,
  ...[...Array(16).keys()].map((i) => mix(ACCENT_LIGHT, ACCENT_DARK, i / 15)),
  ACCENT,
  ACCENT,
  ACCENT_DIM,
  ACCENT_DIM,
  ACCENT_DARK,
  hex("#e6f4ef"),
];
const PLAYLIST_STYLE = {
  normal: "#C9CED6",
  current: "#3FBF9F",
  normalbg: "#0E1116",
  selectedbg: "#24343C",
  font: "Tahoma",
};


class Picture {
  constructor(width, height, color = CLEAR) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
    if (color !== CLEAR) this.fill(0, 0, width, height, color);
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

  fill(x, y, width, height, color) {
    for (let yy = y; yy < y + height; yy += 1) {
      for (let xx = x; xx < x + width; xx += 1) this.set(xx, yy, color);
    }
  }

  hline(x, y, length, color) {
    this.fill(x, y, length, 1, color);
  }

  vline(x, y, length, color) {
    this.fill(x, y, 1, length, color);
  }

  frame(x, y, width, height, color) {
    this.hline(x, y, width, color);
    this.hline(x, y + height - 1, width, color);
    this.vline(x, y, height, color);
    this.vline(x + width - 1, y, height, color);
  }

  bevel(x, y, width, height, light, dark) {
    this.hline(x, y, width - 1, light);
    this.vline(x, y, height - 1, light);
    this.hline(x, y + height - 1, width, dark);
    this.vline(x + width - 1, y, height, dark);
  }

  inset(x, y, width, height, fill = INSET) {
    this.fill(x, y, width, height, fill);
    this.bevel(x, y, width, height, INSET_EDGE, INSET_LIGHT);
  }

  put(picture, x, y) {
    for (let yy = 0; yy < picture.height; yy += 1) {
      for (let xx = 0; xx < picture.width; xx += 1) {
        this.set(x + xx, y + yy, picture.get(xx, yy));
      }
    }
  }

  crop(x, y, width, height) {
    const out = new Picture(width, height);

    for (let yy = 0; yy < height; yy += 1) {
      for (let xx = 0; xx < width; xx += 1) {
        out.set(xx, yy, this.get(x + xx, y + yy));
      }
    }

    return out;
  }

  draw(rows, key, x = 0, y = 0) {
    rows.forEach((row, yy) => {
      [...row].forEach((character, xx) => {
        if (character === ".") return;
        const color = Array.isArray(key) ? key : key[character];

        if (!color) throw new Error(`no colour for "${character}"`);
        this.set(x + xx, y + yy, color);
      });
    });
  }
}

const solid = (width, height, color) => new Picture(width, height, color);

const button = (width, height, { pressed = false, face } = {}) => {
  const out = solid(width, height, face || (pressed ? PRESSED : BUTTON));

  if (pressed) out.bevel(0, 0, width, height, BUTTON_DARK, BUTTON_LIGHT);
  else out.bevel(0, 0, width, height, BUTTON_LIGHT, BUTTON_DARK);

  return out;
};


// prettier-ignore
const FONT5 = {
  A: [".##.", "#..#", "####", "#..#", "#..#"],
  B: ["###.", "#..#", "###.", "#..#", "###."],
  C: [".###", "#...", "#...", "#...", ".###"],
  D: ["###.", "#..#", "#..#", "#..#", "###."],
  E: ["####", "#...", "###.", "#...", "####"],
  F: ["####", "#...", "###.", "#...", "#..."],
  G: [".###", "#...", "#.##", "#..#", ".###"],
  H: ["#..#", "#..#", "####", "#..#", "#..#"],
  I: ["###.", ".#..", ".#..", ".#..", "###."],
  J: ["..##", "...#", "...#", "#..#", ".##."],
  K: ["#..#", "#.#.", "##..", "#.#.", "#..#"],
  L: ["#...", "#...", "#...", "#...", "####"],
  M: ["#..#", "####", "####", "#..#", "#..#"],
  N: ["#..#", "##.#", "#.##", "#..#", "#..#"],
  O: [".##.", "#..#", "#..#", "#..#", ".##."],
  P: ["###.", "#..#", "###.", "#...", "#..."],
  Q: [".##.", "#..#", "#..#", "#.##", ".###"],
  R: ["###.", "#..#", "###.", "#.#.", "#..#"],
  S: [".###", "#...", ".##.", "...#", "###."],
  T: ["###.", ".#..", ".#..", ".#..", ".#.."],
  U: ["#..#", "#..#", "#..#", "#..#", ".##."],
  V: ["#..#", "#..#", "#..#", ".##.", ".#.."],
  W: ["#..#", "#..#", "####", "####", "#..#"],
  X: ["#..#", "#..#", ".##.", "#..#", "#..#"],
  Y: ["#..#", "#..#", ".##.", ".#..", ".#.."],
  Z: ["####", "...#", ".##.", "#...", "####"],
  0: [".##.", "#..#", "#..#", "#..#", ".##."],
  1: [".#..", "##..", ".#..", ".#..", "###."],
  2: ["###.", "...#", ".##.", "#...", "####"],
  3: ["###.", "...#", ".##.", "...#", "###."],
  4: ["#..#", "#..#", "####", "...#", "...#"],
  5: ["####", "#...", "###.", "...#", "###."],
  6: [".###", "#...", "###.", "#..#", ".##."],
  7: ["####", "...#", "..#.", ".#..", ".#.."],
  8: [".##.", "#..#", ".##.", "#..#", ".##."],
  9: [".##.", "#..#", ".###", "...#", "###."],
  " ": ["....", "....", "....", "....", "...."],
  '"': ["#.#.", "#.#.", "....", "....", "...."],
  "@": [".##.", "#..#", "#.##", "#...", ".###"],
  "…": ["....", "....", "....", "....", "#.#.#"],
  ".": ["....", "....", "....", "....", ".#.."],
  ":": ["....", ".#..", "....", ".#..", "...."],
  "(": ["..#.", ".#..", ".#..", ".#..", "..#."],
  ")": [".#..", "..#.", "..#.", "..#.", ".#.."],
  "-": ["....", "....", ".##.", "....", "...."],
  "'": [".#..", ".#..", "....", "....", "...."],
  "!": [".#..", ".#..", ".#..", "....", ".#.."],
  _: ["....", "....", "....", "....", "####"],
  "+": ["....", ".#..", "###.", ".#..", "...."],
  "\\": ["#...", "#...", ".#..", "..#.", "..#."],
  "/": ["..#.", "..#.", ".#..", "#...", "#..."],
  "[": [".##.", ".#..", ".#..", ".#..", ".##."],
  "]": [".##.", "..#.", "..#.", "..#.", ".##."],
  "^": [".#..", "#.#.", "....", "....", "...."],
  "&": [".#..", "#.#.", ".#..", "#.#.", ".##."],
  "%": ["#..#", "...#", ".##.", "#...", "#..#"],
  ",": ["....", "....", "....", ".#..", "#..."],
  "=": ["....", "####", "....", "####", "...."],
  $: [".###", "##..", ".##.", "..##", "###."],
  "#": ["#.#.", "####", "#.#.", "####", "#.#."],
  "Å": [".#..", ".##.", "#..#", "####", "#..#"],
  "Ö": ["#..#", ".##.", "#..#", "#..#", ".##."],
  "Ä": ["#..#", ".##.", "#..#", "####", "#..#"],
  "?": ["###.", "...#", ".##.", "....", ".#.."],
  "*": ["....", "#.#.", ".#..", "#.#.", "...."],
  "<": ["..#.", ".#..", "#...", ".#..", "..#."],
  ">": ["#...", ".#..", "..#.", ".#..", "#..."],
  "{": ["..##", "..#.", ".##.", "..#.", "..##"],
  "}": ["##..", ".#..", ".##.", ".#..", "##.."],
};

// prettier-ignore
const FONT3 = {
  A: [".#.", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: [".##", "#..", "#..", "#..", ".##"],
  D: ["##.", "#.#", "#.#", "#.#", "##."],
  E: ["###", "#..", "##.", "#..", "###"],
  F: ["###", "#..", "##.", "#..", "#.."],
  G: [".##", "#..", "#.#", "#.#", ".##"],
  H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  J: ["..#", "..#", "..#", "#.#", ".#."],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  L: ["#..", "#..", "#..", "#..", "###"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  N: ["##.", "#.#", "#.#", "#.#", "#.#"],
  O: [".#.", "#.#", "#.#", "#.#", ".#."],
  P: ["##.", "#.#", "##.", "#..", "#.."],
  Q: [".#.", "#.#", "#.#", ".#.", "..#"],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  S: [".##", "#..", ".#.", "..#", "##."],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#.#", "#.#", "#.#", "#.#", ".#."],
  V: ["#.#", "#.#", "#.#", ".#.", ".#."],
  W: ["#.#", "#.#", "###", "###", "#.#"],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Y: ["#.#", "#.#", ".#.", ".#.", ".#."],
  Z: ["###", "..#", ".#.", "#..", "###"],
  0: [".#.", "#.#", "#.#", "#.#", ".#."],
  1: [".#.", "##.", ".#.", ".#.", "###"],
  2: ["##.", "..#", ".#.", "#..", "###"],
  3: ["##.", "..#", ".#.", "..#", "##."],
  4: ["#.#", "#.#", "###", "..#", "..#"],
  5: ["###", "#..", "##.", "..#", "##."],
  6: [".##", "#..", "##.", "#.#", ".#."],
  7: ["###", "..#", ".#.", ".#.", ".#."],
  8: [".#.", "#.#", ".#.", "#.#", ".#."],
  9: [".#.", "#.#", ".##", "..#", "##."],
  " ": ["...", "...", "...", "...", "..."],
  "+": ["...", ".#.", "###", ".#.", "..."],
  "-": ["...", "...", "###", "...", "..."],
};

// prettier-ignore
const DIGITS = [
  [".........", "..#####..", ".##...##.", ".##...##.", ".##...##.", ".##...##.", ".##...##.", ".##...##.", ".##...##.", ".##...##.", ".##...##.", "..#####..", "........."],
  [".........", "......##.", ".....###.", "....####.", "......##.", "......##.", "......##.", "......##.", "......##.", "......##.", "......##.", "......##.", "........."],
  [".........", "..#####..", ".##...##.", "......##.", "......##.", ".....##..", "..#####..", ".##......", ".##......", ".##......", ".##...##.", ".#######.", "........."],
  [".........", "..#####..", ".##...##.", "......##.", "......##.", ".....##..", "...####..", ".....##..", "......##.", "......##.", ".##...##.", "..#####..", "........."],
  [".........", ".....##..", "....###..", "...####..", "..##.##..", ".##..##..", ".#######.", ".....##..", ".....##..", ".....##..", ".....##..", ".....##..", "........."],
  [".........", ".#######.", ".##......", ".##......", ".##......", ".##......", ".######..", "......##.", "......##.", "......##.", ".##...##.", "..#####..", "........."],
  [".........", "..#####..", ".##...##.", ".##......", ".##......", ".##......", ".######..", ".##...##.", ".##...##.", ".##...##.", ".##...##.", "..#####..", "........."],
  [".........", ".#######.", "......##.", "......##.", ".....##..", ".....##..", "....##...", "....##...", "...##....", "...##....", "...##....", "...##....", "........."],
  [".........", "..#####..", ".##...##.", ".##...##.", ".##...##.", ".##...##.", "..#####..", ".##...##.", ".##...##.", ".##...##.", ".##...##.", "..#####..", "........."],
  [".........", "..#####..", ".##...##.", ".##...##.", ".##...##.", ".##...##.", "..######.", "......##.", "......##.", "......##.", ".##...##.", "..#####..", "........."],
];

const glyphOf = (font, character) => {
  const glyph = font[character.toUpperCase()] || font[character];

  if (!glyph) throw new Error(`no glyph for "${character}"`);

  return glyph;
};
const write = (picture, font, pitch, string, x, y, color) => {
  [...string].forEach((character, index) => {
    picture.draw(glyphOf(font, character), color, x + index * pitch, y);
  });

  return string.length * pitch - 1;
};
const text5 = (picture, string, x, y, color = TEXT) =>
  write(picture, FONT5, 5, string, x, y, color);
const text3 = (picture, string, x, y, color = TEXT) =>
  write(picture, FONT3, 4, string, x, y, color);
const width5 = (string) => string.length * 5 - 1;
const width3 = (string) => string.length * 4 - 1;
const centre5 = (picture, string, x, y, width, height, color = TEXT) =>
  text5(
    picture,
    string,
    x + Math.floor((width - width5(string)) / 2),
    y + Math.floor((height - 5) / 2),
    color
  );
const centre3 = (picture, string, x, y, width, height, color = TEXT) =>
  text3(
    picture,
    string,
    x + Math.floor((width - width3(string)) / 2),
    y + Math.floor((height - 5) / 2),
    color
  );


// prettier-ignore
const ICONS = {
  previous: ["#....#", "#...##", "#..###", "#.####", "#..###", "#...##", "#....#"],
  play: ["#....", "##...", "###..", "####.", "###..", "##...", "#...."],
  pause: ["##.##", "##.##", "##.##", "##.##", "##.##", "##.##", "##.##"],
  stop: [".......", "######.", "######.", "######.", "######.", "######.", "......."],
  next: ["#....#", "##...#", "###..#", "####.#", "###..#", "##...#", "#....#"],
  eject: ["...#...", "..###..", ".#####.", "#######", ".......", "#######", "#######"],
};
// prettier-ignore
const MARKS = {
  options: ["#####", ".....", "#####", ".....", "#####"],
  minimize: [".....", ".....", ".....", "#####", "#####"],
  shade: ["..#..", ".###.", "#####", ".....", "#####"],
  unshade: ["#####", ".....", "#####", ".###.", "..#.."],
  close: ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  expand: ["#####", "#...#", "#...#", "#...#", "#####"],
};

const windowButton = (mark, pressed = false) => {
  const out = button(9, 9, { pressed });

  out.draw(MARKS[mark], pressed ? ACCENT : TEXT, 2, 2);

  return out;
};
const icon = (picture, name, x, y, width, height, color = TEXT) => {
  const rows = ICONS[name];

  picture.draw(
    rows,
    color,
    x + Math.floor((width - rows[0].length) / 2),
    y + Math.floor((height - rows.length) / 2)
  );
};

const titleBar = (
  width,
  selected,
  title,
  { buttons = {}, titleColor, option = true } = {}
) => {
  const out = solid(width, 14, selected ? TITLE : PANEL);

  out.hline(0, 0, width, EDGE_LIGHT);
  out.vline(0, 0, 14, EDGE_LIGHT);
  out.vline(width - 1, 0, 14, EDGE_DARK);
  out.hline(0, 13, width, selected ? ACCENT : GRIP);
  const textWidth = width5(title);
  const textX = Math.floor((width - textWidth) / 2);
  const gripColor = selected ? hex("#464d5b") : GRIP;
  const left = option ? 20 : 6;
  const right = width - 6 - Object.keys(buttons).length * 10 - 2;

  [5, 8].forEach((y) => {
    out.hline(left, y, textX - 5 - left, gripColor);
    out.hline(
      textX + textWidth + 5,
      y,
      right - (textX + textWidth + 5),
      gripColor
    );
  });
  text5(out, title, textX, 4, titleColor || (selected ? TEXT : TEXT_DIM));
  if (option) out.put(windowButton("options"), 6, 3);
  Object.entries(buttons).forEach(([mark, x]) => {
    out.put(windowButton(mark), x, 3);
  });

  return out;
};


const closingBrace = (source, start) => {
  let depth = 0;
  let quote = null;

  for (let i = start; i < source.length; i += 1) {
    const c = source[i];

    if (quote) {
      if (c === "\\") i += 1;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }

  throw new Error("unbalanced braces in the bundle");
};
const literalAfter = (source, marker, scope = {}) => {
  const at = source.indexOf(marker);

  if (at === -1) throw new Error(`"${marker}" is not in the bundle`);
  const start = at + marker.indexOf("{");
  const text = source.slice(start, closingBrace(source, start));

  return runInNewContext(`(${text})`, { ...scope });
};

const extractMaps = (source) => {
  const utf8 = Buffer.from(source, "latin1").toString("utf8");
  const charMap = literalAfter(utf8, "const xi={a:[0,0]");
  const characters = Object.entries(charMap).map(([character, [row, col]]) => ({
    name: `CHARACTER_${character.charCodeAt(0)}`,
    y: 6 * row,
    x: 5 * col,
    width: 5,
    height: 6,
  }));
  const layout = literalAfter(utf8, "var Mi={BALANCE:[{name:", {
    Ui: characters,
  });
  const selectors = literalAfter(utf8, "const Ws={MAIN_BALANCE_BACKGROUND:");

  characters.forEach(({ name }) => {
    selectors[name] = [`.character-${name.slice("CHARACTER_".length)}`];
  });
  LETTERS.forEach((letter) => {
    const lower = letter.toLowerCase();

    selectors[`GEN_TEXT_${letter}`] = [`.gen-text-${lower}`];
    selectors[`GEN_TEXT_SELECTED_${letter}`] = [
      `.gen-window.selected .gen-text-${lower}`,
    ];
  });
  const cursors = literalAfter(utf8, "const Zs={CLOSE:[");

  return { charMap, cursors, layout, selectors };
};

const genLetterSprites = () =>
  LETTERS.flatMap((letter, index) => [
    {
      name: `GEN_TEXT_SELECTED_${letter}`,
      x: 1 + index * 6,
      y: 88,
      width: 5,
      height: 7,
    },
    {
      name: `GEN_TEXT_${letter}`,
      x: 1 + index * 6,
      y: 96,
      width: 5,
      height: 7,
    },
  ]);


const sheet = (sprites) => {
  const width = Math.max(...sprites.map((s) => s.x + s.width));
  const height = Math.max(...sprites.map((s) => s.y + s.height));
  const picture = solid(width, height, PANEL_DARK);
  const byName = new Map(sprites.map((s) => [s.name, s]));
  const rect = (name) => {
    const sprite = byName.get(name);

    if (!sprite) throw new Error(`no sprite ${name} in this sheet`);

    return sprite;
  };
  const place = (name, drawn) => {
    const { x, y, width: w, height: h } = rect(name);

    if (drawn.width !== w || drawn.height !== h) {
      throw new Error(
        `${name} was drawn ${drawn.width}x${drawn.height}, the layout wants ${w}x${h}`
      );
    }
    picture.put(drawn, x, y);
  };

  return { picture, place, rect };
};

const MAIN_TITLE = "WEBAMP";
const transportButton = (name, width, height, pressed) => {
  const out = button(width, height, { pressed });

  icon(out, name, 0, 0, width, height, pressed ? ACCENT : TEXT);

  return out;
};

const drawMain = (sprites) => {
  const { picture, place } = sheet(sprites);
  const out = solid(275, 116, PANEL);

  out.vline(0, 0, 116, EDGE_LIGHT);
  out.vline(274, 0, 116, EDGE_DARK);
  out.hline(0, 115, 275, EDGE_DARK);
  out.put(titleBar(275, false, MAIN_TITLE), 0, 0);
  out.inset(22, 21, 82, 41);
  [30, 31, 34, 35].forEach((y) => out.hline(72, y, 2, ACCENT));
  out.inset(108, 21, 162, 34);
  text5(out, "KBPS", 128, 43, TEXT_DIM);
  text5(out, "KHZ", 168, 43, TEXT_DIM);
  [
    [254, 97, 4],
    [258, 93, 8],
    [262, 95, 6],
  ].forEach(([x, y, h]) => out.fill(x, y, 2, h, ACCENT_DIM));
  place("MAIN_WINDOW_BACKGROUND", out);

  return picture;
};

const drawTitleBar = (sprites) => {
  const { picture, place } = sheet(sprites);
  const buttons = { minimize: 244, shade: 254, close: 264 };

  place("MAIN_TITLE_BAR", titleBar(275, false, MAIN_TITLE, { buttons }));
  place(
    "MAIN_TITLE_BAR_SELECTED",
    titleBar(275, true, MAIN_TITLE, { buttons })
  );
  place(
    "MAIN_EASTER_EGG_TITLE_BAR",
    titleBar(275, false, MAIN_TITLE, { buttons, titleColor: ACCENT_DIM })
  );
  place(
    "MAIN_EASTER_EGG_TITLE_BAR_SELECTED",
    titleBar(275, true, MAIN_TITLE, { buttons, titleColor: ACCENT })
  );
  place("MAIN_OPTIONS_BUTTON", windowButton("options"));
  place("MAIN_OPTIONS_BUTTON_DEPRESSED", windowButton("options", true));
  place("MAIN_MINIMIZE_BUTTON", windowButton("minimize"));
  place("MAIN_MINIMIZE_BUTTON_DEPRESSED", windowButton("minimize", true));
  place("MAIN_SHADE_BUTTON", windowButton("shade"));
  place("MAIN_SHADE_BUTTON_DEPRESSED", windowButton("shade", true));
  place("MAIN_CLOSE_BUTTON", windowButton("close"));
  place("MAIN_CLOSE_BUTTON_DEPRESSED", windowButton("close", true));
  place("MAIN_SHADE_BUTTON_SELECTED", windowButton("unshade"));
  place("MAIN_SHADE_BUTTON_SELECTED_DEPRESSED", windowButton("unshade", true));

  const shade = (selected) => {
    const out = solid(275, 14, selected ? TITLE : PANEL);

    out.hline(0, 0, 275, EDGE_LIGHT);
    out.vline(0, 0, 14, EDGE_LIGHT);
    out.vline(274, 0, 14, EDGE_DARK);
    out.hline(0, 13, 275, selected ? ACCENT : GRIP);
    out.put(windowButton("options"), 6, 3);
    text5(out, "WEBAMP", 20, 4, selected ? TEXT : TEXT_DIM);
    out.inset(77, 3, 82, 9);
    out.set(145, 5, TEXT);
    out.set(145, 7, TEXT);
    const color = selected ? TEXT : TEXT_DIM;

    icon(out, "previous", 169, 2, 7, 10, color);
    icon(out, "play", 176, 2, 10, 10, color);
    icon(out, "pause", 186, 2, 9, 10, color);
    icon(out, "stop", 195, 2, 9, 10, color);
    icon(out, "next", 204, 2, 10, 10, color);
    icon(out, "eject", 215, 2, 10, 10, color);
    Object.entries(buttons).forEach(([mark, x]) => {
      out.put(windowButton(mark === "shade" ? "unshade" : mark), x, 3);
    });

    return out;
  };

  place("MAIN_SHADE_BACKGROUND", shade(false));
  place("MAIN_SHADE_BACKGROUND_SELECTED", shade(true));
  const shadePosition = solid(17, 7, PANEL);

  shadePosition.inset(0, 2, 17, 3);
  place("MAIN_SHADE_POSITION_BACKGROUND", shadePosition);
  ["", "_LEFT", "_RIGHT"].forEach((suffix) => {
    const thumb = solid(3, 7, PANEL);

    thumb.fill(0, 1, 3, 5, ACCENT);
    place(`MAIN_SHADE_POSITION_THUMB${suffix}`, thumb);
  });

  const clutter = (disabled) => {
    const out = solid(8, 43, PANEL_DARK);

    out.vline(0, 0, 43, EDGE_DARK);
    out.vline(7, 0, 43, EDGE_LIGHT);
    [
      ["O", 4],
      ["A", 12],
      ["I", 19],
      ["D", 26],
      ["V", 34],
    ].forEach(([letter, y]) => {
      text3(out, letter, 3, y, disabled ? hex("#3a404b") : TEXT_DIM);
    });

    return out;
  };

  place("MAIN_CLUTTER_BAR_BACKGROUND", clutter(false));
  place("MAIN_CLUTTER_BAR_BACKGROUND_DISABLED", clutter(true));
  [
    ["O", 8],
    ["A", 7],
    ["I", 7],
    ["D", 8],
    ["V", 7],
  ].forEach(([letter, height]) => {
    const out = solid(8, height, BUTTON_HOVER);

    out.vline(0, 0, height, EDGE_DARK);
    out.vline(7, 0, height, EDGE_LIGHT);
    text3(out, letter, 3, 1, ACCENT);
    place(`MAIN_CLUTTER_BAR_BUTTON_${letter}_SELECTED`, out);
  });

  return picture;
};

const drawControlButtons = (sprites) => {
  const { picture, place, rect } = sheet(sprites);

  ["PREVIOUS", "PLAY", "PAUSE", "STOP", "NEXT", "EJECT"].forEach((name) => {
    const iconName = name.toLowerCase();

    [false, true].forEach((pressed) => {
      const sprite = `MAIN_${name}_BUTTON${pressed ? "_ACTIVE" : ""}`;
      const { width, height } = rect(sprite);

      place(sprite, transportButton(iconName, width, height, pressed));
    });
  });

  return picture;
};

const labelled = (width, height, label, { selected, pressed, small }) => {
  const out = button(width, height, { pressed });
  const color = selected ? ACCENT : TEXT;

  if (small) centre3(out, label, 0, 0, width, height, color);
  else centre5(out, label, 0, 0, width, height, color);
  if (selected) out.hline(2, height - 2, width - 4, ACCENT_DIM);

  return out;
};

const drawShuffleRepeat = (sprites) => {
  const { picture, place, rect } = sheet(sprites);
  const states = [
    ["", {}],
    ["_DEPRESSED", { pressed: true }],
    ["_SELECTED", { selected: true }],
    ["_SELECTED_DEPRESSED", { pressed: true, selected: true }],
  ];

  states.forEach(([suffix, state]) => {
    const shuffle = rect("MAIN_SHUFFLE_BUTTON");
    const repeat = rect("MAIN_REPEAT_BUTTON");

    place(
      `MAIN_SHUFFLE_BUTTON${suffix}`,
      labelled(shuffle.width, shuffle.height, "SHUFFLE", state)
    );
    place(
      `MAIN_REPEAT_BUTTON${suffix}`,
      labelled(repeat.width, repeat.height, "REPEAT", { ...state, small: true })
    );
  });
  [
    ["", {}],
    ["_SELECTED", { selected: true }],
    ["_DEPRESSED", { pressed: true }],
    ["_DEPRESSED_SELECTED", { pressed: true, selected: true }],
  ].forEach(([suffix, state]) => {
    place(`MAIN_EQ_BUTTON${suffix}`, labelled(23, 12, "EQ", state));
    place(`MAIN_PLAYLIST_BUTTON${suffix}`, labelled(23, 12, "PL", state));
  });

  return picture;
};

const thumb = (width, height, pressed, vertical = false) => {
  const out = button(width, height, { pressed });

  if (vertical) out.hline(2, Math.floor(height / 2), width - 4, ACCENT);
  else out.vline(Math.floor(width / 2) - 1, 2, height - 4, ACCENT);
  if (!vertical) out.vline(Math.floor(width / 2), 2, height - 4, ACCENT);

  return out;
};

const drawPositionBar = (sprites) => {
  const { picture, place } = sheet(sprites);
  const track = solid(248, 10, PANEL);

  track.inset(0, 2, 248, 6);
  place("MAIN_POSITION_SLIDER_BACKGROUND", track);
  place("MAIN_POSITION_SLIDER_THUMB", thumb(29, 10, false));
  place("MAIN_POSITION_SLIDER_THUMB_SELECTED", thumb(29, 10, true));

  return picture;
};

const drawVolume = (sprites) => {
  const { picture, place } = sheet(sprites);
  const out = solid(68, 420, PANEL);

  for (let step = 0; step < 28; step += 1) {
    const y = step * 15;
    const end = Math.round(7 + 51 * ((step + 0.5) / 28));

    out.inset(0, y + 4, 68, 5);
    out.fill(1, y + 5, end, 3, ACCENT);
  }
  place("MAIN_VOLUME_BACKGROUND", out);
  place("MAIN_VOLUME_THUMB", thumb(14, 11, false));
  place("MAIN_VOLUME_THUMB_SELECTED", thumb(14, 11, true));

  return picture;
};

const drawBalance = (sprites) => {
  const { picture, place } = sheet(sprites);
  const out = solid(38, 420, PANEL);

  for (let step = 0; step < 28; step += 1) {
    const y = step * 15;

    out.inset(0, y + 4, 38, 5, mix(INSET, ACCENT_DARK, step / 27));
    out.vline(18, y + 3, 7, step === 0 ? ACCENT : ACCENT_DIM);
    out.vline(19, y + 3, 7, step === 0 ? ACCENT : ACCENT_DIM);
  }
  place("MAIN_BALANCE_BACKGROUND", out);
  place("MAIN_BALANCE_THUMB", thumb(14, 11, false));
  place("MAIN_BALANCE_THUMB_ACTIVE", thumb(14, 11, true));

  return picture;
};

const drawMonoStereo = (sprites) => {
  const { picture, place, rect } = sheet(sprites);

  ["STEREO", "MONO"].forEach((label) => {
    [false, true].forEach((selected) => {
      const name = `MAIN_${label}${selected ? "_SELECTED" : ""}`;
      const { width, height } = rect(name);
      const out = solid(width, height, INSET);

      centre3(out, label, 0, 0, width, height, selected ? ACCENT : TEXT_DIM);
      if (selected) out.hline(2, height - 2, width - 4, ACCENT_DARK);
      place(name, out);
    });
  });

  return picture;
};

const drawPlayPause = (sprites) => {
  const { picture, place } = sheet(sprites);
  const mark = (name) => {
    const out = solid(9, 9, INSET);

    icon(out, name, 0, 0, 9, 9, ACCENT);

    return out;
  };

  place("MAIN_PLAYING_INDICATOR", mark("play"));
  place("MAIN_PAUSED_INDICATOR", mark("pause"));
  place("MAIN_STOPPED_INDICATOR", mark("stop"));
  place("MAIN_NOT_WORKING_INDICATOR", solid(9, 9, INSET));
  const working = solid(9, 9, INSET);

  working.fill(0, 3, 2, 3, ACCENT);
  place("MAIN_WORKING_INDICATOR", working);

  return picture;
};

const drawNumbers = (sprites, ex = false) => {
  const { picture, place } = sheet(sprites);
  const suffix = ex ? "_EX" : "";

  DIGITS.forEach((rows, digit) => {
    const out = solid(9, 13, INSET);

    out.draw(rows, ACCENT);
    place(`DIGIT_${digit}${suffix}`, out);
  });
  if (ex) {
    const minus = solid(9, 13, INSET);

    minus.hline(2, 6, 5, ACCENT);
    place("NO_MINUS_SIGN_EX", solid(9, 13, INSET));
    place("MINUS_SIGN_EX", minus);
  }

  return picture;
};

const drawText = (sprites, charMap) => {
  const { picture, place } = sheet(sprites);
  const drawn = new Set();

  Object.keys(charMap).forEach((character) => {
    const name = `CHARACTER_${character.charCodeAt(0)}`;
    const out = solid(5, 6, INSET);

    out.draw(glyphOf(FONT5, character), TEXT);
    const key = `${charMap[character][0]},${charMap[character][1]}`;

    if (!drawn.has(key)) place(name, out);
    drawn.add(key);
  });
  picture.fill(140, 0, 10, 6, INSET);
  picture.fill(25, 12, 130, 6, INSET);

  return picture;
};

const drawEqualizer = (sprites) => {
  const { picture, place, rect } = sheet(sprites);
  const buttons = { shade: 254, close: 264 };
  const out = solid(275, 116, PANEL);

  out.vline(0, 0, 116, EDGE_LIGHT);
  out.vline(274, 0, 116, EDGE_DARK);
  out.hline(0, 115, 275, EDGE_DARK);
  const eqTitle = (selected) =>
    titleBar(275, selected, "EQUALIZER", { buttons, option: false });

  out.put(eqTitle(false), 0, 0);
  text3(out, "+12DB", 46, 37, TEXT_DIM);
  text3(out, "0DB", 46, 65, TEXT_DIM);
  text3(out, "-12DB", 46, 96, TEXT_DIM);
  text3(out, "PREAMP", 17, 103, TEXT_DIM);
  ["60", "170", "310", "600", "1K", "3K", "6K", "12K", "14K", "16K"].forEach(
    (label, band) => {
      centre3(out, label, 78 + band * 18, 103, 14, 5, TEXT_DIM);
    }
  );
  out.hline(78, 69, 176, GRIP);
  place("EQ_WINDOW_BACKGROUND", out);
  place("EQ_TITLE_BAR", eqTitle(false));
  place("EQ_TITLE_BAR_SELECTED", eqTitle(true));
  place("EQ_CLOSE_BUTTON", windowButton("close"));
  place("EQ_CLOSE_BUTTON_ACTIVE", windowButton("close", true));
  place("EQ_MAXIMIZE_BUTTON_ACTIVE_FALLBACK", windowButton("shade", true));
  [
    ["", {}],
    ["_DEPRESSED", { pressed: true }],
    ["_SELECTED", { selected: true }],
    ["_SELECTED_DEPRESSED", { pressed: true, selected: true }],
  ].forEach(([suffix, state]) => {
    place(`EQ_ON_BUTTON${suffix}`, labelled(26, 12, "ON", state));
    place(`EQ_AUTO_BUTTON${suffix}`, labelled(32, 12, "AUTO", state));
  });
  place("EQ_PRESETS_BUTTON", labelled(44, 12, "PRESETS", {}));
  place(
    "EQ_PRESETS_BUTTON_SELECTED",
    labelled(44, 12, "PRESETS", { pressed: true })
  );

  const bands = rect("EQ_SLIDER_BACKGROUND");
  const slider = solid(bands.width, bands.height, PANEL);

  for (let state = 0; state < 28; state += 1) {
    const x = (state % 14) * 15;
    const y = Math.floor(state / 14) * 65;
    const level = Math.round(5.5 + 52 * (1 - state / 27));

    slider.inset(x + 5, y + 2, 4, 59);
    slider.hline(x + 3, y + 31, 8, ACCENT_DIM);
    slider.fill(
      x + 6,
      y + Math.min(31, level),
      2,
      Math.abs(level - 31) + 1,
      ACCENT
    );
  }
  place("EQ_SLIDER_BACKGROUND", slider);
  place("EQ_SLIDER_THUMB", thumb(11, 11, false, true));
  place("EQ_SLIDER_THUMB_SELECTED", thumb(11, 11, true, true));

  const graph = solid(113, 19, INSET);

  graph.bevel(0, 0, 113, 19, INSET_EDGE, INSET_LIGHT);
  for (let x = 2; x < 111; x += 2) graph.set(x, 9, GRID);
  for (let band = 0; band < 10; band += 1)
    graph.vline(2 + band * 12, 8, 3, GRID);
  place("EQ_GRAPH_BACKGROUND", graph);
  const lineColors = new Picture(1, 19);

  for (let y = 0; y < 19; y += 1) {
    lineColors.set(0, y, mix(ACCENT_LIGHT, ACCENT_DARK, y / 18));
  }
  place("EQ_GRAPH_LINE_COLORS", lineColors);
  place("EQ_PREAMP_LINE", solid(113, 1, [...TEXT_DIM.slice(0, 3), 170]));

  return picture;
};

const drawEqualizerShade = (sprites) => {
  const { picture, place } = sheet(sprites);
  const shade = (selected) => {
    const out = solid(275, 14, selected ? TITLE : PANEL);

    out.hline(0, 0, 275, EDGE_LIGHT);
    out.vline(0, 0, 14, EDGE_LIGHT);
    out.vline(274, 0, 14, EDGE_DARK);
    out.hline(0, 13, 275, selected ? ACCENT : GRIP);
    text5(out, "EQUALIZER", 6, 4, selected ? TEXT : TEXT_DIM);
    out.inset(61, 4, 97, 6);
    out.inset(164, 4, 43, 6);
    out.vline(185, 5, 4, ACCENT_DIM);
    out.put(windowButton("unshade"), 254, 3);
    out.put(windowButton("close"), 264, 3);

    return out;
  };

  place("EQ_SHADE_BACKGROUND", shade(false));
  place("EQ_SHADE_BACKGROUND_SELECTED", shade(true));
  ["VOLUME", "BALANCE"].forEach((slider) => {
    ["LEFT", "CENTER", "RIGHT"].forEach((position) => {
      const out = new Picture(3, 7);

      out.fill(0, 0, 3, 7, ACCENT);
      out.vline(1, 1, 5, ACCENT_LIGHT);
      place(`EQ_SHADE_${slider}_SLIDER_${position}`, out);
    });
  });
  place("EQ_MAXIMIZE_BUTTON_ACTIVE", windowButton("shade", true));
  place("EQ_MINIMIZE_BUTTON_ACTIVE", windowButton("unshade", true));
  place("EQ_SHADE_CLOSE_BUTTON", windowButton("close"));
  place("EQ_SHADE_CLOSE_BUTTON_ACTIVE", windowButton("close", true));

  return picture;
};

const framePiece = (width, height, { left, right, bottom, top } = {}) => {
  const out = solid(width, height, PANEL);

  if (top) out.hline(0, 0, width, EDGE_LIGHT);
  if (left) out.vline(0, 0, height, EDGE_LIGHT);
  if (right) out.vline(width - 1, 0, height, EDGE_DARK);
  if (bottom) out.hline(0, height - 1, width, EDGE_DARK);

  return out;
};

const topPiece = (
  width,
  selected,
  { left, right, grips = true, title } = {}
) => {
  const out = framePiece(width, 20, { left, right });
  const bar = solid(width, 14, selected ? TITLE : PANEL);

  bar.hline(0, 0, width, EDGE_LIGHT);
  bar.hline(0, 13, width, selected ? ACCENT : GRIP);
  if (grips) {
    [5, 8].forEach((y) =>
      bar.hline(0, y, width, selected ? hex("#464d5b") : GRIP)
    );
  }
  if (title) centre5(bar, title, 0, 1, width, 12, selected ? TEXT : TEXT_DIM);
  out.put(bar, 0, 0);
  if (left) out.vline(0, 0, 20, EDGE_LIGHT);
  if (right) out.vline(width - 1, 0, 20, EDGE_DARK);

  return out;
};

const smallTransport = (out, x, y, color) => {
  ["previous", "play", "pause", "stop", "next", "eject"].forEach((name, i) => {
    icon(out, name, x + i * 10, y, 10, 10, color);
  });
};

const drawPlaylist = (sprites) => {
  const { picture, place, rect } = sheet(sprites);
  const topButtons = (out) => {
    out.put(windowButton("shade"), out.width - 12 - 9, 3);
    out.put(windowButton("close"), out.width - 2 - 9, 3);
  };

  [false, true].forEach((selected) => {
    const suffix = selected ? "_SELECTED" : "";

    place(`PLAYLIST_TOP_TILE${suffix}`, topPiece(25, selected));
    place(
      `PLAYLIST_TOP_LEFT${selected ? "_SELECTED" : "_CORNER"}`,
      topPiece(25, selected, { left: true })
    );
    place(
      `PLAYLIST_TITLE_BAR${suffix}`,
      topPiece(100, selected, { grips: false, title: "PLAYLIST" })
    );
    const right = topPiece(25, selected, { right: true });

    topButtons(right);
    place(`PLAYLIST_TOP_RIGHT_CORNER${suffix}`, right);
  });

  const left = framePiece(12, 29, { left: true });

  left.vline(11, 0, 29, INSET_EDGE);
  place("PLAYLIST_LEFT_TILE", left);
  const rightTile = framePiece(20, 29, { right: true });

  rightTile.vline(0, 0, 29, INSET_EDGE);
  rightTile.fill(5, 0, 8, 29, INSET);
  rightTile.vline(4, 0, 29, INSET_EDGE);
  rightTile.vline(13, 0, 29, INSET_LIGHT);
  place("PLAYLIST_RIGHT_TILE", rightTile);
  const handle = (selected) => {
    const out = solid(8, 18, selected ? ACCENT : ACCENT_DIM);

    out.bevel(0, 0, 8, 18, selected ? ACCENT_LIGHT : ACCENT, ACCENT_DARK);
    [7, 9, 11].forEach((y) => out.hline(2, y, 4, ACCENT_DARK));

    return out;
  };

  place("PLAYLIST_SCROLL_HANDLE", handle(false));
  place("PLAYLIST_SCROLL_HANDLE_SELECTED", handle(true));

  const bottom = framePiece(25, 38, { bottom: true });

  bottom.hline(0, 0, 25, INSET_EDGE);
  place("PLAYLIST_BOTTOM_TILE", bottom);
  const bottomLeft = framePiece(125, 38, { bottom: true, left: true });

  bottomLeft.hline(1, 0, 124, INSET_EDGE);
  [
    ["ADD", 14],
    ["REM", 43],
    ["SEL", 72],
    ["MISC", 101],
  ].forEach(([label, x]) => {
    bottomLeft.put(labelled(22, 18, label, {}), x, 8);
  });
  place("PLAYLIST_BOTTOM_LEFT_CORNER", bottomLeft);
  const bottomRight = framePiece(150, 38, { bottom: true, right: true });

  bottomRight.hline(0, 0, 149, INSET_EDGE);
  bottomRight.put(labelled(22, 18, "LIST", {}), 106, 8);
  bottomRight.inset(5, 8, 59, 10);
  bottomRight.inset(64, 21, 35, 10);
  bottomRight.set(84, 24, TEXT);
  bottomRight.set(84, 26, TEXT);
  smallTransport(bottomRight, 3, 22, TEXT_DIM);
  [0, 4, 8].forEach((d) => {
    for (let i = 0; i <= d; i += 2) {
      bottomRight.set(146 - d + i, 34 - i, GRIP);
    }
  });
  place("PLAYLIST_BOTTOM_RIGHT_CORNER", bottomRight);
  const visualizer = framePiece(75, 38, { bottom: true });

  visualizer.hline(0, 0, 75, INSET_EDGE);
  visualizer.inset(1, 11, 73, 18);
  place("PLAYLIST_VISUALIZER_BACKGROUND", visualizer);

  const shadePiece = (width, selected, { left: l, right: r } = {}) => {
    const out = solid(width, 14, selected ? TITLE : PANEL);

    out.hline(0, 0, width, EDGE_LIGHT);
    out.hline(0, 13, width, selected ? ACCENT : GRIP);
    out.fill(0, 3, width, 8, INSET);
    out.hline(0, 3, width, INSET_EDGE);
    out.hline(0, 10, width, INSET_LIGHT);
    if (l) {
      out.vline(0, 0, 14, EDGE_LIGHT);
      out.vline(1, 3, 8, INSET_EDGE);
    }
    if (r) {
      out.fill(width - 32, 0, 32, 13, selected ? TITLE : PANEL);
      out.hline(width - 32, 0, 32, EDGE_LIGHT);
      out.vline(width - 32, 3, 8, INSET_LIGHT);
      out.vline(width - 1, 0, 14, EDGE_DARK);
      out.put(windowButton("expand"), width - 20 - 9, 3);
      out.put(windowButton("unshade"), width - 12 - 9, 3);
      out.put(windowButton("close"), width - 2 - 9, 3);
    }

    return out;
  };

  place("PLAYLIST_SHADE_BACKGROUND", shadePiece(25, false));
  place(
    "PLAYLIST_SHADE_BACKGROUND_LEFT",
    shadePiece(25, false, { left: true })
  );
  place(
    "PLAYLIST_SHADE_BACKGROUND_RIGHT",
    shadePiece(50, false, { right: true })
  );
  place(
    "PLAYLIST_SHADE_BACKGROUND_RIGHT_SELECTED",
    shadePiece(50, true, { right: true })
  );
  place("PLAYLIST_CLOSE_SELECTED", windowButton("close", true));
  place("PLAYLIST_COLLAPSE_SELECTED", windowButton("shade", true));
  place("PLAYLIST_EXPAND_SELECTED", windowButton("expand", true));

  const items = {
    ADD_URL: ["ADD", "URL"],
    ADD_DIR: ["ADD", "DIR"],
    ADD_FILE: ["ADD", "FILE"],
    REMOVE_ALL: ["REM", "ALL"],
    CROP: ["CROP", ""],
    REMOVE_SELECTED: ["REM", "SEL"],
    REMOVE_MISC: ["REM", "MISC"],
    INVERT_SELECTION: ["INV", "SEL"],
    SELECT_ZERO: ["SEL", "ZERO"],
    SELECT_ALL: ["SEL", "ALL"],
    SORT_LIST: ["SORT", "LIST"],
    FILE_INFO: ["FILE", "INFO"],
    MISC_OPTIONS: ["MISC", "OPTS"],
    NEW_LIST: ["NEW", "LIST"],
    SAVE_LIST: ["SAVE", "LIST"],
    LOAD_LIST: ["LOAD", "LIST"],
  };

  Object.entries(items).forEach(([name, [first, second]]) => {
    [false, true].forEach((hover) => {
      const out = button(22, 18, { face: hover ? BUTTON_HOVER : BUTTON });
      const color = hover ? ACCENT : TEXT;

      if (second) {
        centre5(out, first, 0, 2, 22, 6, color);
        centre5(out, second, 0, 10, 22, 6, color);
      } else centre5(out, first, 0, 0, 22, 18, color);
      place(`PLAYLIST_${name}${hover ? "_SELECTED" : ""}`, out);
    });
  });
  ["ADD_MENU", "REMOVE_MENU", "SELECT_MENU", "MISC_MENU", "LIST"].forEach(
    (name) => {
      const { width, height } = rect(`PLAYLIST_${name}_BAR`);
      const out = solid(width, height, ACCENT_DIM);

      out.vline(0, 0, height, ACCENT);
      place(`PLAYLIST_${name}_BAR`, out);
    }
  );

  return picture;
};

const drawGen = (sprites) => {
  const { picture, place } = sheet(sprites);

  [false, true].forEach((selected) => {
    const suffix = selected ? "_SELECTED" : "";

    place(`GEN_TOP_LEFT${suffix}`, topPiece(25, selected, { left: true }));
    place(
      `GEN_TOP_LEFT_END${suffix}`,
      topPiece(25, selected, { grips: false })
    );
    place(
      `GEN_TOP_CENTER_FILL${suffix}`,
      topPiece(25, selected, { grips: false })
    );
    place(
      `GEN_TOP_RIGHT_END${suffix}`,
      topPiece(25, selected, { grips: false })
    );
    place(`GEN_TOP_LEFT_RIGHT_FILL${suffix}`, topPiece(25, selected));
    const right = topPiece(25, selected, { right: true });

    right.put(windowButton("close"), 25 - 2 - 9, 3);
    place(`GEN_TOP_RIGHT${suffix}`, right);
  });
  const bottomLeft = framePiece(125, 14, { bottom: true, left: true });

  bottomLeft.hline(1, 0, 124, INSET_EDGE);
  place("GEN_BOTTOM_LEFT", bottomLeft);
  const bottomRight = framePiece(125, 14, { bottom: true, right: true });

  bottomRight.hline(0, 0, 124, INSET_EDGE);
  [0, 4, 8].forEach((d) => {
    for (let i = 0; i <= d; i += 2) bottomRight.set(121 - d + i, 10 - i, GRIP);
  });
  place("GEN_BOTTOM_RIGHT", bottomRight);
  const bottomFill = framePiece(25, 14, { bottom: true });

  bottomFill.hline(0, 0, 25, INSET_EDGE);
  place("GEN_BOTTOM_FILL", bottomFill);
  const middleLeft = framePiece(11, 29, { left: true });

  middleLeft.vline(10, 0, 29, INSET_EDGE);
  place("GEN_MIDDLE_LEFT", middleLeft);
  place("GEN_MIDDLE_LEFT_BOTTOM", middleLeft.crop(0, 0, 11, 24));
  const middleRight = framePiece(8, 29, { right: true });

  middleRight.vline(0, 0, 29, INSET_EDGE);
  place("GEN_MIDDLE_RIGHT", middleRight);
  place("GEN_MIDDLE_RIGHT_BOTTOM", middleRight.crop(0, 0, 8, 24));
  place("GEN_CLOSE_SELECTED", windowButton("close", true));
  LETTERS.forEach((letter) => {
    [false, true].forEach((selected) => {
      const out = new Picture(5, 7);

      out.draw(FONT5[letter], selected ? TEXT : TEXT_DIM, 0, 1);
      place(`GEN_TEXT_${selected ? "SELECTED_" : ""}${letter}`, out);
    });
  });

  return picture;
};

const drawSheets = (maps) => {
  const layout = {
    ...maps.layout,
    GEN: [...maps.layout.GEN, ...genLetterSprites()],
  };
  const sheets = {
    BALANCE: drawBalance(layout.BALANCE),
    CBUTTONS: drawControlButtons(layout.CBUTTONS),
    MAIN: drawMain(layout.MAIN),
    MONOSTER: drawMonoStereo(layout.MONOSTER),
    NUMBERS: drawNumbers(layout.NUMBERS),
    NUMS_EX: drawNumbers(layout.NUMS_EX, true),
    PLAYPAUS: drawPlayPause(layout.PLAYPAUS),
    PLEDIT: drawPlaylist(layout.PLEDIT),
    EQ_EX: drawEqualizerShade(layout.EQ_EX),
    EQMAIN: drawEqualizer(layout.EQMAIN),
    POSBAR: drawPositionBar(layout.POSBAR),
    SHUFREP: drawShuffleRepeat(layout.SHUFREP),
    TEXT: drawText(layout.TEXT, maps.charMap),
    TITLEBAR: drawTitleBar(layout.TITLEBAR),
    VOLUME: drawVolume(layout.VOLUME),
    GEN: drawGen(layout.GEN),
  };
  const missing = Object.keys(layout).filter((name) => !sheets[name]);

  if (missing.length > 0) throw new Error(`sheets not drawn: ${missing}`);

  return { layout, sheets };
};

const cutSprites = ({ layout, sheets }) => {
  const sprites = {};

  Object.entries(layout).forEach(([name, list]) => {
    list.forEach(({ name: sprite, x, y, width, height }) => {
      sprites[sprite] = sheets[name].crop(x, y, width, height);
    });
  });

  return sprites;
};


// prettier-ignore
const ARROW = [
  "#..........",
  "##.........",
  "#o#........",
  "#oo#.......",
  "#ooo#......",
  "#oooo#.....",
  "#ooooo#....",
  "#oooooo#...",
  "#ooooooo#..",
  "#oooooooo#.",
  "#ooooo#####",
  "#oo#oo#....",
  "#o#.#oo#...",
  "##..#oo#...",
  "#....#oo#..",
  ".....#oo#..",
  "......##...",
];
// prettier-ignore
const MOVE = [
  ".......#.......",
  "......#o#......",
  ".....#ooo#.....",
  "....#ooooo#....",
  ".....##o##.....",
  "..#...#o#...#..",
  ".#o####o####o#.",
  "#ooooooooooooo#",
  ".#o####o####o#.",
  "..#...#o#...#..",
  ".....##o##.....",
  "....#ooooo#....",
  ".....#ooo#.....",
  "......#o#......",
  ".......#.......",
];
// prettier-ignore
const HORIZONTAL = [
  "...#.......#...",
  "..#o#.....#o#..",
  ".#oo#######oo#.",
  "#ooooooooooooo#",
  ".#oo#######oo#.",
  "..#o#.....#o#..",
  "...#.......#...",
];
// prettier-ignore
const DIAGONAL = [
  "######.......",
  "#oooo#.......",
  "#ooo#........",
  "#oo#o#.......",
  "#o#.#o#......",
  "##...#o#.....",
  "......#o#....",
  ".......#o#.##",
  "........#o#o#",
  ".........#oo#",
  "........#ooo#",
  ".......#oooo#",
  ".......######",
];
// prettier-ignore
const CROSS = ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"];
const transposed = (rows) =>
  [...rows[0]].map((_, x) => rows.map((row) => row[x]).join(""));
const CURSOR_KEY = { "#": OUTLINE, o: WHITE };

const cursorPicture = (rows, x, y, hotspot, badge) => {
  const out = new Picture(32, 32);

  out.draw(rows, CURSOR_KEY, x, y);
  if (badge) out.draw(CROSS, ACCENT, 14, 12);

  return { hotspot, picture: out };
};
const drawCursors = () => ({
  CLOSE: cursorPicture(ARROW, 1, 1, [1, 1], true),
  EQSLID: cursorPicture(transposed(HORIZONTAL), 12, 8, [15, 15]),
  EQTITLE: cursorPicture(MOVE, 8, 8, [15, 15]),
  NORMAL: cursorPicture(ARROW, 1, 1, [1, 1]),
  PNORMAL: cursorPicture(ARROW, 1, 1, [1, 1]),
  PTBAR: cursorPicture(MOVE, 8, 8, [15, 15]),
  POSBAR: cursorPicture(HORIZONTAL, 8, 12, [15, 15]),
  PSIZE: cursorPicture(DIAGONAL, 9, 9, [15, 15]),
  PVSCROLL: cursorPicture(transposed(HORIZONTAL), 12, 8, [15, 15]),
  TITLEBAR: cursorPicture(MOVE, 8, 8, [15, 15]),
  VOLBAL: cursorPicture(HORIZONTAL, 8, 12, [15, 15]),
});

const cursorFile = ({ hotspot: [hotX, hotY], picture }) => {
  const { width, height } = picture;
  const xorSize = width * height * 4;
  const maskRow = Math.ceil(width / 32) * 4;
  const maskSize = maskRow * height;
  const file = Buffer.alloc(22 + 40 + xorSize + maskSize);

  file.writeUInt16LE(0, 0);
  file.writeUInt16LE(2, 2);
  file.writeUInt16LE(1, 4);
  file.writeUInt8(width, 6);
  file.writeUInt8(height, 7);
  file.writeUInt16LE(hotX, 10);
  file.writeUInt16LE(hotY, 12);
  file.writeUInt32LE(40 + xorSize + maskSize, 14);
  file.writeUInt32LE(22, 18);
  file.writeUInt32LE(40, 22);
  file.writeInt32LE(width, 26);
  file.writeInt32LE(height * 2, 30);
  file.writeUInt16LE(1, 34);
  file.writeUInt16LE(32, 36);
  file.writeUInt32LE(xorSize + maskSize, 42);
  let offset = 62;

  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = picture.get(x, y);

      file[offset] = b;
      file[offset + 1] = g;
      file[offset + 2] = r;
      file[offset + 3] = a;
      offset += 4;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      if (picture.get(x, y)[3] === 0) {
        file[offset + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    offset += maskRow;
  }

  return file;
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
const dataUri = (type, bytes) =>
  `data:${type};base64,${bytes.toString("base64")}`;
const VENDOR_PSEUDO = /::-(?:webkit|moz)-/;

const buildCss = (maps, spriteUris, cursorUris) => {
  const rules = [];
  const selector = (s) => `#webamp ${s}`;

  Object.entries(maps.selectors).forEach(([name, selectors]) => {
    const uri = spriteUris[name];

    if (!uri || name.endsWith("_EX")) return;
    const declaration = `{background-image:url(${uri})}`;
    const plain = selectors.filter((s) => !VENDOR_PSEUDO.test(s));

    if (plain.length > 0) {
      rules.push(`${plain.map(selector).sort().join(",")}${declaration}`);
    }
    selectors
      .filter((s) => VENDOR_PSEUDO.test(s))
      .forEach((s) => rules.push(`${selector(s)}${declaration}`));
  });
  const letterSelectors = LETTERS.flatMap((letter) => [
    selector(`.gen-text-${letter.toLowerCase()}`),
    selector(`.selected .gen-text-${letter.toLowerCase()}`),
  ]).sort();

  rules.push(`${letterSelectors.join(",")}{width:5px}`);
  let previous = null;

  Object.entries(maps.cursors).forEach(([name, selectors]) => {
    const uri = cursorUris[name];

    if (!uri) return;
    const list = selectors.map(selector);

    if (previous && previous.uri === uri) {
      previous.selectors.push(...list);
    } else {
      previous = { selectors: list, uri };
      rules.push(previous);
    }
  });

  return rules
    .map((rule) =>
      typeof rule === "string"
        ? rule
        : `${rule.selectors.sort().join(",")}{cursor:url(${rule.uri}),auto}`
    )
    .join("");
};

const CSS_OPEN = 'push([e.i,"';
const findSkinCss = (source) => {
  let from = 0;

  for (;;) {
    const at = source.indexOf(CSS_OPEN, from);

    if (at === -1) throw new Error("the skin CSS literal is not in the bundle");
    const start = at + CSS_OPEN.length;
    let end = start;

    while (end < source.length && source[end] !== '"') {
      if (source[end] === "\\") end += 1;
      end += 1;
    }
    const head = source.slice(start, Math.min(end, start + 200));

    if (
      head.startsWith("#webamp ") &&
      /^#webamp [^{]+\{background-image:url\(data:image\/png;base64,/.test(head)
    ) {
      return [start, end];
    }
    from = end;
  }
};

const JSON_OPEN =
  'JSON.parse(\'{"images":{"EQ_PREAMP_LINE":"data:image/png;base64,';
const STYLE_LITERAL =
  /=\{normal:"#[\dA-Fa-f]{6}",current:"#[\dA-Fa-f]{6}",normalbg:"#[\dA-Fa-f]{6}",selectedbg:"#[\dA-Fa-f]{6}",font:"[^"]*"\}/g;

const splice = (source, start, end, replacement) =>
  source.slice(0, start) + replacement + source.slice(end);

const build = async (source) => {
  const maps = extractMaps(source);
  const drawn = drawSheets(maps);
  const sprites = cutSprites(drawn);
  const spriteUris = {};

  for (const [name, picture] of Object.entries(sprites)) {
    spriteUris[name] = dataUri("image/png", await png(picture));
  }
  const cursors = drawCursors();
  const cursorFiles = Object.fromEntries(
    Object.entries(cursors).map(([name, cursor]) => [name, cursorFile(cursor)])
  );
  const cursorUris = Object.fromEntries(
    Object.entries(cursorFiles).map(([name, file]) => [
      name,
      dataUri("image/x-win-bitmap", file),
    ])
  );
  const css = buildCss(maps, spriteUris, cursorUris);
  const fallback = JSON.stringify({
    images: {
      EQ_PREAMP_LINE: spriteUris.EQ_PREAMP_LINE,
      EQ_GRAPH_LINE_COLORS: spriteUris.EQ_GRAPH_LINE_COLORS,
    },
    colors: VIS_COLORS.map(rgb),
    playlistStyle: PLAYLIST_STYLE,
  });
  const style = `={normal:"${PLAYLIST_STYLE.normal}",current:"${PLAYLIST_STYLE.current}",normalbg:"${PLAYLIST_STYLE.normalbg}",selectedbg:"${PLAYLIST_STYLE.selectedbg}",font:"${PLAYLIST_STYLE.font}"}`;

  if (/["\\\r\n]/.test(css) || /['\\\r\n]/.test(fallback)) {
    throw new Error("the CSS or the fallback JSON would break its literal");
  }
  const [cssStart, cssEnd] = findSkinCss(source);
  let bundle = splice(source, cssStart, cssEnd, css);
  const jsonStart = bundle.indexOf(JSON_OPEN);

  if (jsonStart === -1)
    throw new Error("the fallback module is not in the bundle");
  const jsonEnd = bundle.indexOf("')", jsonStart);

  bundle = splice(bundle, jsonStart + "JSON.parse('".length, jsonEnd, fallback);
  const styles = [...bundle.matchAll(STYLE_LITERAL)];

  if (styles.length !== 1) {
    throw new Error(
      `expected one default playlist style, found ${styles.length}`
    );
  }
  bundle = splice(
    bundle,
    styles[0].index,
    styles[0].index + styles[0][0].length,
    style
  );

  return {
    bundle,
    css,
    cursors: cursorFiles,
    layout: drawn.layout,
    maps,
    sheets: drawn.sheets,
    spriteUris,
    sprites,
  };
};

const readBundle = (root = ROOT) =>
  readFileSync(join(root, BUNDLE_PATH), "latin1");
const isCurrent = async (root = ROOT) => {
  const source = readBundle(root);
  const { bundle } = await build(source);

  return bundle === source;
};

module.exports = {
  BUNDLE_PATH,
  DIGITS,
  FONT3,
  FONT5,
  LETTERS,
  PLAYLIST_STYLE,
  VIS_COLORS,
  build,
  buildCss,
  cursorFile,
  drawCursors,
  drawSheets,
  extractMaps,
  findSkinCss,
  isCurrent,
  png,
  readBundle,
};

if (require.main === module) {
  const args = process.argv.slice(2);

  (async () => {
    if (args[0] === "--check") {
      const current = await isCurrent();

      console.info(
        current
          ? "[webamp-skin] the bundle is current"
          : "[webamp-skin] the bundle differs from what this script makes"
      );
      process.exitCode = current ? 0 : 1;
    } else if (args.length === 0 || (args[0] === "--out" && args[1])) {
      const source = readBundle();
      const result = await build(source);

      writeFileSync(join(ROOT, BUNDLE_PATH), result.bundle, "latin1");
      console.info(
        `[webamp-skin] wrote ${BUNDLE_PATH} (${result.bundle.length} bytes, ${Object.keys(result.sprites).length} sprites, ${Object.keys(result.cursors).length} cursors)`
      );
      if (args[1]) {
        const out = args[1];

        mkdirSync(join(out, "sheets"), { recursive: true });
        mkdirSync(join(out, "sprites"), { recursive: true });
        mkdirSync(join(out, "cursors"), { recursive: true });
        for (const [name, picture] of Object.entries(result.sheets)) {
          writeFileSync(join(out, "sheets", `${name}.png`), await png(picture));
        }
        for (const [name, picture] of Object.entries(result.sprites)) {
          writeFileSync(
            join(out, "sprites", `${name}.png`),
            await png(picture)
          );
        }
        for (const [name, file] of Object.entries(result.cursors)) {
          writeFileSync(join(out, "cursors", `${name}.cur`), file);
        }
        writeFileSync(join(out, "skin.css"), result.css);
        console.info(
          `[webamp-skin] wrote the sheets, sprites and cursors to ${out}`
        );
      }
    } else {
      console.error(
        "Usage: node scripts/buildWebampSkin.js [--check | --out <dir>]"
      );
      process.exitCode = 2;
    }
  })().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}
