/**
 * @jest-environment node
 */
import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import * as paintAssets from "scripts/buildPaintAssets";


type Picture = {
  format: "gif" | "png" | "svg";
  height: number;
  path: string;
  width: number;
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const APP = join(ROOT, "apps/jspaint");
const PACK = join(ROOT, "packs/paint");

const text = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");
const appFile = (path: string): string => join(APP, path);
const appText = (path: string): string =>
  readFileSync(appFile(path), "utf8").replaceAll("\r\n", "\n");

const sizeOf = (bytes: Buffer, format: Picture["format"]): number[] => {
  if (format === "png") {
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");

    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (format === "gif") {
    expect(bytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    expect(bytes.at(-1)).toBe(0x3b);

    return [bytes.readUInt16LE(6), bytes.readUInt16LE(8)];
  }

  const root = /<svg [^>]*width="(\d+)" height="(\d+)"/.exec(
    bytes.toString("utf8")
  );

  return root ? [Number(root[1]), Number(root[2])] : [];
};

const PICTURES = paintAssets.pictures() as Picture[];
const pictureAt = (path: string): Picture | undefined =>
  PICTURES.find((picture) => picture.path === path);
const locals = (sitemap: string): string[] =>
  [...sitemap.matchAll(/<param name="Local" value="([^"]+)">/g)].map(
    (match) => match[1]
  );
const LAYOUTS: [string, number, number][] = [
  ["images/classic/tools.png", 256, 16],
  ["images/classic/tools.svg", 528, 48],
  ["images/classic/tools-and-stuff.png", 448, 16],
  ["images/text-tools.png", 186, 15],
  ["images/options-magnification.png", 92, 9],
  ["images/classic/options-transparency.png", 35, 45],
  ["images/options-airbrush-size.png", 72, 24],
  ["images/help-viewer-toolbar-icons.png", 345, 41],
  ["images/help-icons.png", 96, 16],
];

const referencedPictures = (): string[] => {
  const sources = readdirSync(join(APP, "src"))
    .filter((name) => name.endsWith(".js"))
    .map((name) => appText(`src/${name}`))
    .join("\n");
  const styles = [
    "styles/layout.css",
    "styles/layout.rtl.css",
    "styles/themes/classic.css",
  ]
    .map(appText)
    .join("\n");
  const found = new Set<string>();

  for (const match of sources.matchAll(/help_icon: "([^"]+)"/g)) {
    found.add(`help/${match[1]}`);
  }
  for (const match of sources.matchAll(/get_help_folder_icon\("([^"]+)"\)/g)) {
    found.add(`help/${match[1]}`);
  }
  for (const match of sources.matchAll(/"(images\/[\w./-]+\.(?:png|svg))"/g)) {
    found.add(match[1]);
  }
  for (const match of styles.matchAll(
    /url\(["']?(?:\.\.\/)+(images\/[\w./-]+)["']?\)/g
  )) {
    found.add(match[1]);
  }

  return [...found].sort();
};

const FORBIDDEN = [
  "images/mspaint-win98-reference.png",
  "images/mspaint-win98-reference-tool-windows.png",
  "images/new.gif",
  "images/nuke-32x32-8bpp.png",
  "images/winter",
  "images/windows-16x16.png",
  "images/windows-32x32.png",
  "images/98.js.org.svg",
  "images/cursors/precise.png",
  "images/cursors/pencil.png",
  "images/cursors/airbrush.png",
  "lib/pdf.js/web/viewer.html",
  "lib/pdf.js/web/viewer.js",
  "lib/pdf.js/web/viewer.css",
  "lib/pdf.js/web/debugger.js",
  "lib/pdf.js/web/locale",
  "lib/pdf.js/web/images",
  "lib/pdf.js/web/compressed.tracemonkey-pldi-09.pdf",
  "help/memcopy.html",
  "help/clouds.jpg",
  "help/cloud-mask.png",
  "help/flag&clouds.gif",
  "help/onestep.gif",
  "help/nobgcolor.css",
  "help/vaporwave.js",
  "help/prettify-html.ahk",
  "help/p_rotate_cw_thin.png",
  "help/p_rotate_ccw_thin.png",
  "help/paint_toolbox.html",
  "help/paint_wallpaper.html",
];

describe("the Windows 98 material is gone", () => {
  it.each(FORBIDDEN)("%s does not exist", (path) => {
    expect(existsSync(appFile(path))).toBe(false);
  });

  it("left exactly one pointer picture, the arrow other users see", () => {
    expect(readdirSync(join(APP, "images/cursors"))).toStrictEqual([
      "default.png",
    ]);
  });

  it("left only PDF.js's build and its CMaps", () => {
    expect(readdirSync(join(APP, "lib/pdf.js")).sort()).toStrictEqual([
      "LICENSE",
      "build",
      "web",
    ]);
    expect(readdirSync(join(APP, "lib/pdf.js/web"))).toStrictEqual(["cmaps"]);
  });

  it("left no old help page, picture or script in help/", () => {
    const names = readdirSync(join(APP, "help"));
    const expected = new Set([
      "coUA.css",
      "default.html",
      "mspaint.hhc",
      "mspaint.hhk",
      "online_support.htm",
      ...PICTURES.filter(({ path }) => path.startsWith("help/")).map(
        ({ path }) => path.slice("help/".length)
      ),
    ]);
    const topics = names.filter((name) => /^paint_\w+\.html$/.test(name));

    expect(
      names.filter((name) => !expected.has(name) && !topics.includes(name))
    ).toStrictEqual([]);
    expect(topics).toHaveLength(13);
  });

  it("names no Microsoft document anywhere in help/", () => {
    const offenders = readdirSync(join(APP, "help")).filter(
      (name) =>
        /\.(?:css|hhc|hhk|html?)$/.test(name) &&
        /Microsoft Corporation|HTML Help Workshop|IE4\.01|Windows 98/i.test(
          appText(`help/${name}`)
        )
    );

    expect(offenders).toStrictEqual([]);
  });
});

describe("the pictures scripts/buildPaintAssets.js draws", () => {
  it("are 73 files under their old names", () => {
    expect(PICTURES).toHaveLength(73);
    expect(new Set(PICTURES.map(({ path }) => path)).size).toBe(73);
  });

  it.each(PICTURES.map((picture) => [picture.path, picture] as const))(
    "%s exists with its old size",
    (_, { format, height, path, width }) => {
      expect(existsSync(appFile(path))).toBe(true);
      expect(sizeOf(readFileSync(appFile(path)), format)).toStrictEqual([
        width,
        height,
      ]);
    }
  );

  it.each(LAYOUTS)(
    "keep the layout %s is read with (%i by %i)",
    (path, width, height) => {
      expect(pictureAt(path)).toMatchObject({ height, width });
    }
  );

  it("draw the 16 tools in the toolbox's order", () => {
    expect(
      (paintAssets.TOOLS as [string, string][]).map(([name]) => name)
    ).toStrictEqual([
      "p_free",
      "p_sel",
      "p_erase",
      "p_paint",
      "p_eye",
      "p_zoom",
      "p_pencil",
      "p_brush",
      "p_airb",
      "p_txt",
      "p_line",
      "p_curve",
      "p_rect",
      "p_poly",
      "p_oval",
      "p_rrect",
    ]);
  });

  it("cover every picture the app's code and style sheets load", () => {
    const built = new Set(PICTURES.map(({ path }) => path));
    const kept = new Set([
      "images/icons/16x16.png",
      "images/icons/32x32.png",
      "images/icons/jspaint.svg",
      "images/icons/gay-es-paint-16x16-light-outline.png",
      "images/icons/gay-es-paint-32x32-light-outline.png",
      "images/classic/eye-gaze-pause.svg",
      "images/classic/eye-gaze-unpause.svg",
    ]);
    const referenced = referencedPictures().filter(
      (path) => !kept.has(path) && !path.startsWith("images/icons")
    );

    expect(referenced.filter((path) => !built.has(path))).toStrictEqual([]);
    referenced.forEach((path) => {
      expect(existsSync(appFile(path))).toBe(true);
    });
  });

  it("include the message box icons msgbox.js shows", () => {
    expect(appText("src/msgbox.js")).toMatch(
      /images\/\$\{iconID\}-32x32-8bpp\.png/
    );
    Object.keys(paintAssets.MESSAGE_ICONS).forEach((kind) => {
      expect(existsSync(appFile(`images/${kind}-32x32-8bpp.png`))).toBe(true);
    });
  });

  it("writes GIFs that decode to one opaque frame of the right size", () => {
    const rgba = new Uint8Array(3 * 2 * 4);

    [0, 1, 2, 3, 4, 5].forEach((pixel) => {
      rgba.set([pixel * 40, 255 - pixel * 40, 7, 255], pixel * 4);
    });

    const gif = (
      paintAssets.encodeGif as (
        width: number,
        height: number,
        pixels: Uint8Array
      ) => Buffer
    )(3, 2, rgba);

    expect(sizeOf(gif, "gif")).toStrictEqual([3, 2]);
    expect(gif[10] % 8).toBe(2);
    expect(gif[6 + 7 + 8 * 3 + 10]).toBe(3);
  });
});

describe("the source lines the plan names", () => {
  it("asks for the browser's own pointers only", () => {
    expect(appText("src/helpers.js")).toMatch(
      /function make_css_cursor\(_name, _coords, fallback\) \{\s*return fallback;\s*\}/
    );
    expect(appText("src/helpers.js")).not.toContain("images/cursors/");
  });

  it("shows JS Paint's own icon on the paste question", () => {
    const functions = appText("src/functions.js");

    expect(functions).toContain('16: "images/icons/16x16.png"');
    expect(functions).toContain('32: "images/icons/32x32.png"');
    expect(functions).not.toContain("windows-16x16");
  });

  it("spins JS Paint's own logo in the easter egg", () => {
    const vaporwave = appText("src/vaporwave-fun.js");

    expect(vaporwave).toContain('rotologo.src = "images/icons/jspaint.svg"');
    expect(vaporwave).not.toContain("98.js.org.svg");
  });

  it("has no compare-reference rules in the classic theme", () => {
    const classic = appText("styles/themes/classic.css");

    expect(classic).not.toContain("mspaint-win98");
    expect(classic).not.toMatch(/\.compare-reference[\w-]*(?:\[|::|\s*\{)/);
    expect(classic).toContain('url("../../images/classic/tools.png")');
  });
});

describe("the help", () => {
  const contents = appText("help/mspaint.hhc");
  const index = appText("help/mspaint.hhk");

  it("keeps the files the help window expects", () => {
    ["default.html", "mspaint.hhc", "mspaint.hhk", "coUA.css"].forEach(
      (name) => {
        expect(existsSync(appFile(`help/${name}`))).toBe(true);
      }
    );
    expect(appText("src/help.js")).toContain(
      'contentsFile: "help/mspaint.hhc"'
    );
  });

  it("has a contents file whose folders and pages all exist", () => {
    const folders = [
      ...contents.matchAll(
        /<li><object type="text\/sitemap">\s*<param name="Name" value="([^"]+)">\s*<\/object>\s*<ul>/g
      ),
    ];

    expect(folders.map((match) => match[1])).toStrictEqual([
      "Getting started",
      "Drawing",
      "Colors",
      "Editing",
      "Changing the picture",
      "Reference",
    ]);
    expect(locals(contents)).toHaveLength(13);
    locals(contents).forEach((local) => {
      expect(existsSync(appFile(`help/${local}`))).toBe(true);
    });
  });

  it("has an index that points at existing pages only", () => {
    const pages = new Set(locals(contents));

    expect(locals(index).length).toBeGreaterThan(40);
    expect(locals(index).filter((local) => !pages.has(local))).toStrictEqual(
      []
    );
  });

  it("uses only pictures and style sheets that exist, and no links", () => {
    readdirSync(join(APP, "help"))
      .filter((name) => /\.html?$/.test(name))
      .forEach((name) => {
        const html = appText(`help/${name}`);

        expect(html).toContain('<link href="coUA.css" rel="stylesheet"');
        expect(html).not.toMatch(/<a\s/);
        [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].forEach((match) => {
          expect(existsSync(appFile(`help/${match[1]}`))).toBe(true);
        });
      });
  });

  it("starts with our own welcome page", () => {
    const start = appText("help/default.html");

    expect(start).toContain("<title>Welcome to Paint Help</title>");
    expect(start).toContain("MIT License");
    expect(start).not.toMatch(/98\.js\.org|vaporwave|clouds/);
  });
});

describe("the pack's files", () => {
  const notices = text("packs/paint/THIRD_PARTY_NOTICES.txt");
  const changes = text("packs/paint/CHANGES.txt");

  it("may be published: publishing.json no longer blocks paint", () => {
    const publishing = JSON.parse(text("packs/publishing.json")) as Record<
      string,
      { blocked?: string; publishedBy: string }
    >;

    expect(publishing.paint).toStrictEqual({ publishedBy: "self" });
  });

  it("carry the licence of JS Paint", () => {
    const licence = text("packs/paint/LICENSE.txt");

    expect(licence).toMatch(/^MIT License$/m);
    expect(licence).toMatch(/Copyright \(c\) 2022 Isaiah Odhner/);
    expect(licence).toMatch(/Permission is hereby granted, free of charge/);
  });

  it("carry the Lucide, Feather and Fluent Emoji notices word for word", () => {
    expect(notices).toContain(text("icons/lucide/LICENSE").trim());
    expect(notices).toContain(
      text("icons/fluent/LICENSE").replaceAll(/^ {4}/gm, "").trim()
    );
    expect(notices).toMatch(/lucide-static 1\.52\.0/);
    expect(notices).toMatch(/Cross mark \(images\/error-\*\)/);
  });

  it("end the notices with the repository's licence for our own files", () => {
    expect(notices.trim().endsWith(text("LICENSE").trim())).toBe(true);
    expect(notices).toMatch(/help\/\*\.html/);
  });

  it("list every rebuilt picture and every source change in CHANGES.txt", () => {
    PICTURES.forEach(({ path }) => {
      expect(changes).toContain(`\n  ${path}\n`);
    });
    expect(changes).toMatch(/make_css_cursor/);
    expect(changes).toMatch(/images\/icons\/16x16\.png/);
    expect(changes).toMatch(/jspaint\.svg/);
    expect(changes).toMatch(/compare-reference/);
    expect(changes).toMatch(/227/);
  });

  it("keep the icon sources with their licences in the repository", () => {
    expect(existsSync(join(ROOT, "icons/lucide/LICENSE"))).toBe(true);
    expect(existsSync(join(ROOT, "icons/lucide/README.md"))).toBe(true);
    (paintAssets.TOOLS as [string, string][]).forEach(([, icon]) => {
      expect(existsSync(join(ROOT, `icons/lucide/${icon}.svg`))).toBe(true);
    });
    Object.values(paintAssets.MESSAGE_ICONS as Record<string, string>).forEach(
      (emoji) => {
        ["color", "flat"].forEach((style) => {
          expect(
            existsSync(join(ROOT, `icons/fluent/${emoji}_${style}.svg`))
          ).toBe(true);
        });
      }
    );
  });

  it("is listed by the pack builder with no stale blocked reason", () => {
    expect(PACK).toBe(join(ROOT, "packs/paint"));
    expect(existsSync(join(PACK, "adapter.js"))).toBe(true);
    expect(existsSync(join(PACK, "manifest.json"))).toBe(true);
  });
});
