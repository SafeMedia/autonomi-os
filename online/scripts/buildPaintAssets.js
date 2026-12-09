const { existsSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "..");
const APP = join(ROOT, "apps/jspaint");
const LUCIDE_PATH = join(ROOT, "icons/lucide");
const FLUENT_PATH = join(ROOT, "icons/fluent");

const BROWSER_ARGS = [
  "--proxy-server=http://127.0.0.1:1",
  "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost",
  "--disable-quic",
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-domain-reliability",
  "--no-pings",
  "--no-first-run",
  "--disable-default-apps",
  "--disable-client-side-phishing-detection",
  "--disable-brave-update",
  ...(process.env.ICON_BROWSER_ARGS || "").split(/\s+/).filter(Boolean),
];

const LICENCE_NOTE =
  "Icons from Lucide (https://lucide.dev, ISC licence; the ones that came from Feather are MIT). Composed for Autonomi OS; see THIRD_PARTY_NOTICES.txt of the Paint pack.";

let uid = 0;


const innerOf = (svg) =>
  svg
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .trim();

const lucide = (name, { color = "#1e1e1e", size, stroke = 2, x, y }) => {
  const file = join(LUCIDE_PATH, `${name}.svg`);

  if (!existsSync(file))
    throw new Error(`no Lucide icon ${name} in icons/lucide`);

  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${innerOf(readFileSync(file, "utf8"))}</svg>`;
};

const fluentInner = (name, style) => {
  const prefix = `f${(uid += 1)}_`;

  return innerOf(
    readFileSync(join(FLUENT_PATH, `${name}_${style}.svg`), "utf8")
  )
    .replace(/id="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);
};
const fluent = (name, style, { size, x = 0, y = 0 }) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none">${fluentInner(name, style)}</svg>`;
const fluentMono = (name, { size }) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none">${fluentInner(
    name,
    "flat"
  )
    .replace(/fill="#[0-9A-Fa-f]{3,8}"/g, 'fill="#000000"')
    .replace(/fill="black"/g, 'fill="#ffffff"')}</svg>`;

const doc = (width, height, body, comment) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">${comment ? `<!-- ${comment} -->` : ""}${body}</svg>\n`;


const px = (x, y, w = 1, h = 1, fill = "#000") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

const FONT = {
  1: [".#.", "##.", ".#.", ".#.", "###"],
  2: ["###", "..#", "###", "#..", "###"],
  6: ["###", "#..", "###", "#.#", "###"],
  8: ["###", "#.#", "###", "#.#", "###"],
  x: ["...", "#.#", ".#.", "#.#", "..."],
};
const glyph = (character, x, y) =>
  FONT[character]
    .map((row, dy) =>
      [...row]
        .map((cell, dx) => (cell === "#" ? px(x + dx, y + dy) : ""))
        .join("")
    )
    .join("");

const magnificationLabels = () =>
  [1, 2, 6, 8]
    .map((factor, index) => {
      const left = index * 23;
      const side = index + 1;

      return (
        px(left + 2, Math.floor((9 - side) / 2), side, side) +
        glyph(factor, left + 8, 2) +
        glyph("x", left + 12, 2)
      );
    })
    .join("");

const transparencyPicture = (transparent, top) =>
  `<rect x="0" y="${top}" width="35" height="23" fill="#ffd966"/>` +
  `<rect x="2" y="${top + 2}" width="10" height="8" fill="#3b7de2"/>` +
  `<circle cx="11" cy="${top + 15}" r="5" fill="#e23b3b"/>` +
  `<rect x="13.5" y="${top + 3.5}" width="19" height="16" fill="${transparent ? "none" : "#ffffff"}" stroke="#000" stroke-width="1" stroke-dasharray="2 1"/>` +
  `<rect x="19" y="${top + 8}" width="9" height="8" fill="#39b54a"/>`;

const random = (seed) => {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);

    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const airbrushSprays = () => {
  const next = random(9);
  const dots = new Set();

  [
    [4.5, 28],
    [7.5, 70],
    [11, 130],
  ].forEach(([radius, count], index) => {
    for (let dot = 0; dot < count; dot += 1) {
      const distance = Math.sqrt(next()) * radius;
      const angle = next() * 2 * Math.PI;
      const x = Math.floor(12 + Math.cos(angle) * distance);
      const y = Math.floor(12 + Math.sin(angle) * distance);

      dots.add(
        `${index * 24 + Math.min(23, Math.max(0, x))},${Math.min(23, Math.max(0, y))}`
      );
    }
  });

  return [...dots]
    .map((dot) => dot.split(",").map(Number))
    .map(([x, y]) => px(x, y))
    .join("");
};

const RED = "#d81b1b";
const arrowAcross = (y) =>
  `<line x1="6" y1="${y}" x2="26" y2="${y}" stroke="${RED}" stroke-width="2"/><polygon points="2,${y} 7,${y - 4} 7,${y + 4}" fill="${RED}"/><polygon points="30,${y} 25,${y - 4} 25,${y + 4}" fill="${RED}"/>`;
const arrowDown = (x) =>
  `<line x1="${x}" y1="6" x2="${x}" y2="26" stroke="${RED}" stroke-width="2"/><polygon points="${x},2 ${x - 4},7 ${x + 4},7" fill="${RED}"/><polygon points="${x},30 ${x - 4},25 ${x + 4},25" fill="${RED}"/>`;
const sheet = (points) =>
  `<polygon points="${points}" fill="#ffffff" stroke="#000" stroke-width="1"/>`;
const TRANSFORMS = {
  "skew-x": arrowAcross(6) + sheet("11,13.5 31,13.5 21,28.5 1,28.5"),
  "skew-y": arrowDown(6) + sheet("13.5,1 28.5,11 28.5,31 13.5,21"),
  "stretch-x": arrowAcross(6) + sheet("3.5,13.5 28.5,13.5 28.5,28.5 3.5,28.5"),
  "stretch-y": arrowDown(6) + sheet("13.5,3.5 28.5,3.5 28.5,28.5 13.5,28.5"),
};

const POINTER_POINTS = "1,1 1,15 4.5,12 7,17.5 9,16.5 6.5,11.5 10,11.5";
const pointer = () =>
  `<polygon points="${POINTER_POINTS}" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><polygon points="${POINTER_POINTS}" fill="#000"/>`;

const OWN_SMALL = {
  p_make_opaque:
    '<rect x="3.5" y="1.5" width="8" height="8" fill="#3b7de2" stroke="#000"/>',
  p_monochrome:
    '<rect x="1.5" y="1.5" width="5" height="8" fill="#000" stroke="#000"/><rect x="8.5" y="1.5" width="5" height="8" fill="#fff" stroke="#000"/>',
  p_skew_h:
    '<polygon points="4.5,1.5 13.5,1.5 10.5,9.5 1.5,9.5" fill="#fff" stroke="#000"/>',
  p_skew_v:
    '<polygon points="2.5,0.5 9.5,3.5 9.5,9.5 2.5,6.5" fill="#fff" stroke="#000"/>',
};

const toolStuff = () => {
  const cells = [];

  [1, 2, 3, 4, 5].forEach((width) => {
    cells.push(px(2, Math.floor((16 - width) / 2), 12, width));
  });
  cells.push(
    '<rect x="3.5" y="3.5" width="9" height="9" fill="none" stroke="#000"/>',
    '<rect x="3.5" y="3.5" width="9" height="9" fill="#808080" stroke="#000"/>',
    '<rect x="3" y="3" width="10" height="10" fill="#808080"/>',
    '<circle cx="8" cy="8" r="4" fill="#000"/>',
    px(4, 4, 8, 8),
    '<line x1="4" y1="12" x2="12" y2="4" stroke="#000" stroke-width="1.5"/>',
    '<line x1="4" y1="4" x2="12" y2="12" stroke="#000" stroke-width="1.5"/>'
  );

  return cells
    .map(
      (cell, index) =>
        `<g transform="translate(${(16 + index) * 16} 0)">${cell}</g>`
    )
    .join("");
};


const TOOLS = [
  ["p_free", "lasso"],
  ["p_sel", "square-dashed"],
  ["p_erase", "eraser"],
  ["p_paint", "paint-bucket"],
  ["p_eye", "pipette"],
  ["p_zoom", "zoom-in"],
  ["p_pencil", "pencil"],
  ["p_brush", "brush"],
  ["p_airb", "spray-can"],
  ["p_txt", "type"],
  ["p_line", "slash"],
  ["p_curve", "spline"],
  ["p_rect", "square"],
  ["p_poly", "pentagon"],
  ["p_oval", "circle"],
  ["p_rrect", "squircle"],
];
const TOOL_STROKE = 2.5;
const toolStrip = () =>
  TOOLS.map(([, icon], index) =>
    lucide(icon, { size: 14, stroke: TOOL_STROKE, x: index * 16 + 1, y: 1 })
  ).join("");
const toolSheet = () =>
  TOOLS.map(([, icon], index) =>
    lucide(icon, {
      size: 14,
      stroke: TOOL_STROKE,
      x: (index * 2 + 1) * 16 + 1,
      y: 17,
    })
  ).join("");

const HISTORY = {
  p_blank: "file",
  p_color: "palette",
  p_cut: "scissors",
  p_database: "database",
  p_delete: "trash-2",
  p_fliph: "flip-horizontal",
  p_flipv: "flip-vertical",
  p_invert: "contrast",
  p_open: "folder-open",
  p_paste: "clipboard-paste",
  p_rotate_ccw: "rotate-ccw",
  p_rotate_cw: "rotate-cw",
  p_save: "save",
  p_stretch_both: "scaling",
  p_stretch_h: "move-horizontal",
  p_stretch_v: "move-vertical",
};
const SMALL_SIZES = {
  p_airb: [15, 10],
  p_color: [14, 11],
  p_fliph: [14, 11],
  p_invert: [14, 11],
  p_monochrome: [14, 11],
  p_open: [14, 11],
  p_save: [14, 11],
  p_skew_v: [15, 10],
};
const smallSize = (name) => SMALL_SIZES[name] || [15, 11];
const smallIcon = (icon, [width, height]) =>
  lucide(icon, {
    size: height,
    stroke: 3,
    x: (width - height) / 2,
    y: 0,
  });

const MESSAGE_ICONS = {
  error: "cross_mark",
  info: "information",
  question: "red_question_mark",
  warning: "warning",
};

const HELP_BLUE = "#2a5db0";
const HELP_TOOLBAR = [
  "panel-left-close",
  "arrow-left",
  "arrow-right",
  "settings",
  "globe",
  "panel-left-open",
];
const helpToolbar = (color) =>
  HELP_TOOLBAR.map((icon, index) =>
    lucide(icon, { color, size: 22, x: index * 55 + 16.5, y: 3 })
  ).join("");
const HELP_CONTENTS = [
  ["book", "#7b3fa0"],
  ["book-open", "#7b3fa0"],
  ["file-text", "#3a6ea5"],
  ["file", "#3a6ea5"],
  ["folder", "#c89b00"],
  ["folder-open", "#c89b00"],
];

const pictures = () => {
  const list = [];
  const add = (path, width, height, body, format = "png", comment) => {
    list.push({
      format,
      height,
      path,
      svg: doc(width, height, body, comment),
      width,
    });
  };

  add("images/classic/tools.png", 256, 16, toolStrip());
  add("images/classic/tools.svg", 528, 48, toolSheet(), "svg", LICENCE_NOTE);
  add("images/classic/tools-and-stuff.png", 448, 16, toolStrip() + toolStuff());
  add(
    "images/text-tools.png",
    186,
    15,
    ["bold", "italic", "underline", "a-arrow-down"]
      .map((icon, index) =>
        lucide(icon, {
          color: "#000",
          size: 13,
          stroke: 2.5,
          x: index * 16 + 1.5,
          y: 1,
        })
      )
      .join("")
  );

  add("images/options-magnification.png", 92, 9, magnificationLabels());
  add("images/options-magnification.svg", 92, 9, magnificationLabels(), "svg");
  const transparency =
    transparencyPicture(false, 0) + transparencyPicture(true, 22);

  add("images/classic/options-transparency.png", 35, 45, transparency);
  add("images/classic/options-transparency.svg", 35, 45, transparency, "svg");
  add("images/options-airbrush-size.png", 72, 24, airbrushSprays());

  Object.entries(TRANSFORMS).forEach(([name, body]) => {
    add(`images/transforms/${name}.png`, 32, 32, body);
  });

  Object.entries(MESSAGE_ICONS).forEach(([kind, emoji]) => {
    add(
      `images/${kind}-32x32-8bpp.png`,
      32,
      32,
      fluent(emoji, "color", { size: 32 })
    );
    add(
      `images/${kind}-32x32-8bpp.svg`,
      32,
      32,
      fluent(emoji, "color", { size: 32 }),
      "svg",
      "Fluent Emoji (https://github.com/microsoft/fluentui-emoji), MIT licence; see THIRD_PARTY_NOTICES.txt of the Paint pack."
    );
    add(
      `images/${kind}-32x32-1bpp.png`,
      32,
      32,
      fluentMono(emoji, { size: 32 })
    );
    if (kind !== "question") {
      add(
        `images/${kind}-16x16-8bpp.png`,
        16,
        16,
        fluent(emoji, "flat", { size: 16 })
      );
    }
  });

  add("images/cursors/default.png", 11, 19, pointer());
  add(
    "images/classic/undo.png",
    24,
    24,
    lucide("undo-2", { color: HELP_BLUE, size: 24, x: 0, y: 0 })
  );
  add(
    "images/classic/undo.svg",
    24,
    24,
    lucide("undo-2", { color: HELP_BLUE, size: 24, x: 0, y: 0 }),
    "svg",
    LICENCE_NOTE
  );

  add(
    "images/chm-16x16.png",
    16,
    16,
    lucide("file-question-mark", {
      color: "#2a5db0",
      size: 15,
      stroke: 2.5,
      x: 0.5,
      y: 0.5,
    })
  );
  add(
    "images/help-icons.png",
    96,
    16,
    HELP_CONTENTS.map(([icon, color], index) =>
      lucide(icon, { color, size: 14, stroke: 2.25, x: index * 16 + 1, y: 1 })
    ).join("")
  );
  add("images/help-viewer-toolbar-icons.png", 345, 41, helpToolbar(HELP_BLUE));
  add(
    "images/help-viewer-toolbar-icons-grayscale.png",
    345,
    41,
    helpToolbar("#7a7a7a")
  );

  TOOLS.forEach(([name, icon]) => {
    const size = smallSize(name);

    add(
      `help/${name}.gif`,
      ...size,
      px(0, 0, ...size, "#fff") + smallIcon(icon, size),
      "gif"
    );
  });
  [false, true].forEach((transparent) => {
    add(
      `help/${transparent ? "p_trans" : "p_opaq"}.gif`,
      26,
      16,
      `${px(0, 0, 26, 16, "#fff")}<svg x="0" y="0" width="26" height="16" viewBox="0 0 35 23" preserveAspectRatio="none">${transparencyPicture(transparent, 0)}</svg>`,
      "gif"
    );
  });
  Object.entries(HISTORY).forEach(([name, icon]) => {
    add(
      `help/${name}.png`,
      ...smallSize(name),
      smallIcon(icon, smallSize(name))
    );
  });
  Object.entries(OWN_SMALL).forEach(([name, body]) => {
    add(`help/${name}.png`, ...smallSize(name), body);
  });

  return list;
};


const lzw = (indices, minCodeSize) => {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const out = [];
  let codeSize = minCodeSize + 1;
  let table = new Map();
  let next = end + 1;
  let bits = 0;
  let bitCount = 0;
  const emit = (code) => {
    bits |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bits & 0xff);
      bits >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clear);

  let prefix = indices[0];

  for (let index = 1; index < indices.length; index += 1) {
    const key = prefix * 256 + indices[index];

    if (table.has(key)) {
      prefix = table.get(key);
    } else {
      emit(prefix);
      if (next === 4096) {
        emit(clear);
        table = new Map();
        next = end + 1;
        codeSize = minCodeSize + 1;
      } else {
        if (next >= 1 << codeSize) codeSize += 1;
        table.set(key, next);
        next += 1;
      }
      prefix = indices[index];
    }
  }
  emit(prefix);
  emit(end);
  if (bitCount > 0) out.push(bits & 0xff);

  const blocks = [];

  for (let offset = 0; offset < out.length; offset += 255) {
    const block = out.slice(offset, offset + 255);

    blocks.push(block.length, ...block);
  }
  blocks.push(0);

  return blocks;
};

const encodeGif = (width, height, rgba) => {
  const palette = [];
  const colourIndex = new Map();
  const indices = new Uint8Array(width * height);

  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const key =
      (rgba[pixel * 4] << 16) |
      (rgba[pixel * 4 + 1] << 8) |
      rgba[pixel * 4 + 2];
    let index = colourIndex.get(key);

    if (index === undefined) {
      index = palette.length;
      palette.push(key);
      colourIndex.set(key, index);
    }
    indices[pixel] = index;
  }
  if (palette.length > 256) {
    throw new Error(
      `a GIF picture needs ${palette.length} colours; 256 is the most`
    );
  }

  let depth = 1;

  while (1 << depth < palette.length) depth += 1;

  const table = [];

  for (let entry = 0; entry < 1 << depth; entry += 1) {
    const colour = palette[entry] || 0;

    table.push((colour >> 16) & 0xff, (colour >> 8) & 0xff, colour & 0xff);
  }

  const minCodeSize = Math.max(2, depth);

  return Buffer.from([
    ...Buffer.from("GIF89a", "ascii"),
    width & 0xff,
    width >> 8,
    height & 0xff,
    height >> 8,
    0x80 | ((depth - 1) << 4) | (depth - 1),
    0,
    0,
    ...table,
    0x2c,
    0,
    0,
    0,
    0,
    width & 0xff,
    width >> 8,
    height & 0xff,
    height >> 8,
    0,
    minCodeSize,
    ...lzw(indices, minCodeSize),
    0x3b,
  ]);
};


const render = async (page, { format, height, svg, width }) =>
  page.evaluate(
    async ([source, w, h, wantPixels]) => {
      const image = new Image();

      image.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(source)))}`;
      await image.decode();

      const canvas = document.createElement("canvas");

      canvas.width = w;
      canvas.height = h;

      const context = canvas.getContext("2d");

      context.drawImage(image, 0, 0, w, h);
      if (wantPixels) {
        return { pixels: Array.from(context.getImageData(0, 0, w, h).data) };
      }

      const blob = await new Promise((resolve) => {
        canvas.toBlob(resolve, "image/png", 1);
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";

      bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
      });

      return { png: btoa(binary) };
    },
    [svg, width, height, format === "gif"]
  );

const buildPaintAssets = async () => {
  const { chromium } = require("playwright-core");
  const list = pictures();
  const browser = await chromium.launch({
    args: BROWSER_ARGS,
    executablePath: process.env.ICON_BROWSER || undefined,
    headless: true,
  });

  try {
    const page = await browser.newPage();

    await page.goto("about:blank");

    const built = [];

    for (const picture of list) {
      let bytes;

      if (picture.format === "svg") {
        bytes = Buffer.from(picture.svg, "utf8");
      } else {
        const drawn = await render(page, picture);

        bytes =
          picture.format === "gif"
            ? encodeGif(picture.width, picture.height, drawn.pixels)
            : Buffer.from(drawn.png, "base64");
      }
      built.push({ bytes, path: picture.path });
    }

    return built;
  } finally {
    await browser.close();
  }
};

module.exports = {
  HISTORY,
  MESSAGE_ICONS,
  TOOLS,
  buildPaintAssets,
  encodeGif,
  pictures,
};

if (require.main === module) {
  const check = process.argv.includes("--check");

  buildPaintAssets()
    .then((built) => {
      const stale = built.filter(({ bytes, path }) => {
        const file = join(APP, path);

        return !existsSync(file) || !readFileSync(file).equals(bytes);
      });

      if (check) {
        stale.forEach(({ path }) =>
          console.error(`differs or missing: ${path}`)
        );
        console.log(
          stale.length === 0
            ? `All ${built.length} pictures are as built`
            : `${stale.length} of ${built.length} pictures differ`
        );
        process.exit(stale.length === 0 ? 0 : 1);
      }
      built.forEach(({ bytes, path }) => {
        writeFileSync(join(APP, path), bytes);
      });
      console.log(
        `Wrote ${built.length} pictures to apps/jspaint (${stale.length} changed)`
      );
    })
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
