const { mkdirSync, readFileSync, writeFileSync } = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "..");
const FLUENT_PATH = join(ROOT, "icons/fluent");
const CUSTOM_PATH = join(ROOT, "icons/custom");
const OUT_PATH = process.argv[2] || join(ROOT, "public/System/Icons");
const FAVICON_PATH = process.argv[2]
  ? join(process.argv[2], "favicon.ico")
  : join(ROOT, "public/favicon.ico");

const SIZES = [16, 32, 48, 96, 144];
const SMALL_SIZES = [16, 32, 48];
const FAVICON_SIZES = [16, 32, 48];
const VIEW = 32;

let uid = 0;

const inner = (svg) => {
  const prefix = `i${(uid += 1)}_`;

  return svg
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/id="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);
};
const fluent = (name) => (style) =>
  readFileSync(join(FLUENT_PATH, `${name}_${style}.svg`), "utf8");
const custom = (name) => () =>
  readFileSync(join(CUSTOM_PATH, `${name}.svg`), "utf8");
const blankPage = (style) =>
  fluent("page_facing_up")(style)
    .replace(/<rect [^>]*\/>\s*/g, "")
    .replace(/<path [^>]*fill="#998EA4"\/>\s*/, "");
const place =
  (source, [x, y, size]) =>
  (style) =>
    `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}">${inner(source(style))}</svg>`;
const shadow = (markup) =>
  `<g filter="url(#badgeShadow)">${markup}</g><defs><filter id="badgeShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="0.4" stdDeviation="0.5" flood-color="#3b2a00" flood-opacity="0.35"/></filter></defs>`;
const compose =
  (...layers) =>
  (style) =>
    layers.map((layer) => layer(style)).join("");

const FULL = [0, 0, 32];
const SYNC_BADGE = [21, 0, 11];
const FOLDER_BADGE = [13, 13.5, 18];
const PAGE_BADGE = [8.5, 13, 15];
const folderWith = (badge) =>
  compose(place(fluent("file_folder"), FULL), (style) =>
    shadow(place(fluent(badge), FOLDER_BADGE)(style))
  );
const pageWith = (badge) =>
  compose(place(blankPage, FULL), place(fluent(badge), PAGE_BADGE));

const ICONS = {
  audio: pageWith("musical_note"),
  autonomi: place(custom("autonomi_mark"), FULL),
  autonomi_add_file: place(custom("autonomi_add_file"), FULL),
  autonomi_download: place(custom("autonomi_download"), FULL),
  autonomi_badge: place(custom("autonomi_mark"), [22.5, 22.5, 9.5]),
  autonomi_browser: place(custom("autonomi_browser"), FULL),
  autonomi_sync_changed: place(custom("autonomi_sync_changed"), SYNC_BADGE),
  autonomi_sync_pending: place(custom("autonomi_sync_pending"), SYNC_BADGE),
  automusic: place(custom("automusic"), FULL),
  autoscan: place(custom("autoscan"), FULL),
  dbviewer: place(custom("dbviewer"), FULL),
  autotube: place(custom("autotube"), FULL),
  boxedwine: place(fluent("wine_glass"), FULL),
  chess: place(fluent("chess_pawn"), FULL),
  chromium: place(fluent("globe_with_meridians"), FULL),
  compressed: folderWith("clamp"),
  copying: compose(place(fluent("bookmark_tabs"), [0, 0, 27]), (style) =>
    shadow(place(fluent("right_arrow"), [16, 16, 16])(style))
  ),
  desktop: folderWith("desktop_computer"),
  details_view: place(custom("details_view"), FULL),
  documents: folderWith("page_facing_up"),
  emulator: place(fluent("video_game"), FULL),
  executable: place(custom("executable"), FULL),
  catalog_crafter: place(custom("catalog_crafter"), FULL),
  files_to_update: place(custom("autonomi_sync_changed"), FULL),
  folder: place(fluent("file_folder"), FULL),
  folder_back: place(custom("folder_back"), FULL),
  folder_front: place(custom("folder_front"), FULL),
  font: pageWith("input_latin_uppercase"),
  icon_view: place(custom("icon_view"), FULL),
  image: pageWith("optical_disk"),
  monaco: place(fluent("memo"), FULL),
  mounted: folderWith("globe_with_meridians"),
  music: folderWith("musical_note"),
  new_folder: place(fluent("file_folder"), FULL),
  opentype: compose(
    place(fluent("input_latin_uppercase"), [0, 0, 26]),
    (style) =>
      shadow(place(fluent("magnifying_glass_tilted_left"), [13, 13, 19])(style))
  ),
  paint: place(fluent("artist_palette"), FULL),
  pc: place(fluent("desktop_computer"), FULL),
  photo: pageWith("national_park"),
  photos: place(fluent("national_park"), FULL),
  pictures: folderWith("framed_picture"),
  pinball: place(custom("pinball"), FULL),
  restore_files: place(custom("restore_files"), FULL),
  run: place(fluent("play_button"), FULL),
  screensaver: compose(
    place(fluent("desktop_computer"), FULL),
    place(fluent("sparkles"), [9.5, 3.5, 13])
  ),
  settings: place(custom("settings"), FULL),
  shortcut: place(fluent("right_arrow_curving_up"), [0, 22.5, 9.5]),
  site_maker: place(custom("site_maker"), FULL),
  stablediffusion: compose(
    place(fluent("framed_picture"), [0, 2.5, 29]),
    (style) => shadow(place(fluent("sparkles"), [17.5, 0, 14.5])(style))
  ),
  tinymce: place(fluent("spiral_notepad"), FULL),
  unknown: place(blankPage, FULL),
  user: folderWith("bust_in_silhouette"),
  videos: folderWith("film_frames"),
  vlc: place(fluent("clapper_board"), FULL),
  wallet: place(custom("wallet"), FULL),
  wapm: place(fluent("package"), FULL),
  uploads: place(custom("uploads"), FULL),
  webamp: place(fluent("headphone"), FULL),
};
const ONLY_SMALL = new Set(["details_view", "icon_view"]);
const EMPTY = { autonomi_badge: [16], shortcut: [16] };
const favicon = place(custom("favicon"), FULL);

const wrap = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}" fill="none">${body}</svg>`;
const svgFor = (name, size) => {
  const style = size === 16 ? "flat" : "color";

  return wrap(size, EMPTY[name]?.includes(size) ? "" : ICONS[name](style));
};
const faviconSvgFor = (size) => wrap(size, favicon("color"));

const ico = (pictures) => {
  const HEADER = 6;
  const ENTRY = 16;
  const DIB = 40;
  const bitmaps = pictures.map(({ rgba, size }) => {
    const maskRow = Math.ceil(size / 32) * 4;
    const pixelBytes = size * size * 4;
    const bitmap = Buffer.alloc(DIB + pixelBytes + maskRow * size);

    bitmap.writeUInt32LE(DIB, 0);
    bitmap.writeInt32LE(size, 4);
    bitmap.writeInt32LE(size * 2, 8);
    bitmap.writeUInt16LE(1, 12);
    bitmap.writeUInt16LE(32, 14);
    bitmap.writeUInt32LE(pixelBytes + maskRow * size, 20);

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const from = ((size - 1 - y) * size + x) * 4;
        const to = DIB + (y * size + x) * 4;

        bitmap[to] = rgba[from + 2];
        bitmap[to + 1] = rgba[from + 1];
        bitmap[to + 2] = rgba[from];
        bitmap[to + 3] = rgba[from + 3];

        if (rgba[from + 3] === 0) {
          bitmap[DIB + pixelBytes + y * maskRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    return bitmap;
  });
  const directory = Buffer.alloc(HEADER + ENTRY * pictures.length);
  let offset = directory.length;

  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(pictures.length, 4);
  pictures.forEach(({ size }, index) => {
    const entry = HEADER + ENTRY * index;

    directory[entry] = size;
    directory[entry + 1] = size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(bitmaps[index].length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += bitmaps[index].length;
  });

  return Buffer.concat([directory, ...bitmaps]);
};

const render = async (page, svg, size, pixels = false) =>
  page.evaluate(
    async ([source, pixelSize, wantPixels]) => {
      const image = new Image();

      image.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(source)))}`;
      await image.decode();

      const canvas = document.createElement("canvas");

      canvas.width = pixelSize;
      canvas.height = pixelSize;

      const context = canvas.getContext("2d");

      context.drawImage(image, 0, 0, pixelSize, pixelSize);

      const toBase64 = (bytes) => {
        let binary = "";

        bytes.forEach((byte) => {
          binary += String.fromCharCode(byte);
        });

        return btoa(binary);
      };
      const encode = async (type) => {
        const blob = await new Promise((resolve) => {
          canvas.toBlob(resolve, type, 1);
        });

        return toBase64(new Uint8Array(await blob.arrayBuffer()));
      };

      return {
        png: await encode("image/png"),
        rgba: wantPixels
          ? toBase64(context.getImageData(0, 0, pixelSize, pixelSize).data)
          : "",
        webp: await encode("image/webp"),
      };
    },
    [svg, size, pixels]
  );

const extraBrowserArgs = () => {
  const { ICON_BROWSER_ARGS: json } = process.env;

  if (!json) return [];

  let args;

  try {
    args = JSON.parse(json);
  } catch {
    args = undefined;
  }

  if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) {
    throw new Error(
      'ICON_BROWSER_ARGS must be a JSON array of strings, like ["--disable-quic"]'
    );
  }

  return args;
};

const build = async () => {
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({
    args: [
      "--proxy-server=http://127.0.0.1:1",
      ...extraBrowserArgs(),
    ],
    executablePath: process.env.ICON_BROWSER || undefined,
    headless: true,
  });
  const page = await browser.newPage();
  let files = 0;

  await page.goto("about:blank");

  for (const name of Object.keys(ICONS)) {
    for (const size of ONLY_SMALL.has(name) ? SMALL_SIZES : SIZES) {
      const folder = join(OUT_PATH, `${size}x${size}`);
      const { png, webp } = await render(page, svgFor(name, size), size);

      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${name}.png`), Buffer.from(png, "base64"));
      writeFileSync(join(folder, `${name}.webp`), Buffer.from(webp, "base64"));
      files += 2;
    }
  }

  const pictures = [];

  for (const size of FAVICON_SIZES) {
    const { rgba } = await render(page, faviconSvgFor(size), size, true);

    pictures.push({ rgba: Buffer.from(rgba, "base64"), size });
  }

  writeFileSync(FAVICON_PATH, ico(pictures));
  files += 1;

  await browser.close();
  console.log(
    `Wrote ${files} files for ${Object.keys(ICONS).length} icons and the favicon to ${OUT_PATH}`
  );
};

module.exports = {
  FAVICON_SIZES,
  ICONS,
  ONLY_SMALL,
  SIZES,
  SMALL_SIZES,
  faviconSvgFor,
  ico,
  svgFor,
};

if (require.main === module) {
  build().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
