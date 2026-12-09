import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import { basename, join } from "path";
import { forbiddenTexts } from "scripts/stripBuildPaths";
import {
  EXAMPLES,
  MAX_FILE_BYTES,
  MAX_PAGE_IMAGES,
} from "components/apps/AutonomiBrowser/config";
import {
  AUTONOMI_IMAGE_ATTRIBUTE,
  classifyLink,
  fragmentTarget,
  renderPage,
} from "components/apps/AutonomiBrowser/functions";
import {
  AUTONOMI_LINK_ATTRIBUTE,
  renderMarkdown,
} from "components/apps/Marked/functions";


const SITE = "/Users/Public/Documents/Websites/Lighthouse";
const PUBLIC_DIR = join(process.cwd(), "public");
const SITE_DIR = join(PUBLIC_DIR, SITE);
const PUBLISH_ORDER = [
  "publish.md",
  "about.md",
  "media.md",
  "links.md",
  "pictures.md",
  "writing.md",
  "index.md",
];
const ADDRESS = /\b[\da-f]{64}\b/g;
const ADDRESS_SOURCES = [
  "packs/sources.json",
  "public/System/Ant/os-help.md",
  "scripts/addressCatalogSeeds.json",
  "apps/dbviewer/StartPage.tsx",
];
const INLINE_PICTURE = /^data:image\/(?:svg\+xml|webp);base64,/;
const WEBSITE = /^https:\/\/(?:docs\.)?autonomi\.com\/?$/;
const BRITISH =
  /\b(?:catalogue|colour|centre|favourite|licence|organis|recognis|behaviour|programme|travelling|grey)\w*/i;
const MACHINE_TEXTS = [homedir(), process.cwd(), ...forbiddenTexts()];

type CheckedLink = { href: string; kind: string; ok: boolean };

const pageText = (name: string): string =>
  readFileSync(join(SITE_DIR, name), "utf8");

const parse = (html: string): DocumentFragment => {
  const template = document.createElement("template");

  template.innerHTML = html;

  return template.content;
};

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);

    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });

const knownAddresses = (): Set<string> => {
  const texts = [
    ...listFiles(join(PUBLIC_DIR, "catalogs")).filter((path) =>
      path.endsWith(".json")
    ),
    ...ADDRESS_SOURCES.map((path) => join(process.cwd(), path)),
  ]
    .filter((path) => existsSync(path))
    .map((path) => readFileSync(path, "utf8"));

  return new Set([
    ...EXAMPLES.map(({ address }) => address),
    ...texts.flatMap((text) => text.match(ADDRESS) ?? []),
  ]);
};

const isShippedFile = (href: string): boolean =>
  href.startsWith("/") &&
  !href.includes("..") &&
  existsSync(join(PUBLIC_DIR, href)) &&
  statSync(join(PUBLIC_DIR, href)).isFile();

const sitePageOf = (href: string): string | undefined =>
  href.startsWith(`${SITE}/`) && href.endsWith(".md")
    ? href.slice(SITE.length + 1)
    : undefined;

const sitePagesLinked = (name: string): Set<string> =>
  new Set(
    [...parse(renderMarkdown(pageText(name)).html).querySelectorAll("a")]
      .map((link) => sitePageOf(link.getAttribute("href") ?? ""))
      .filter((page): page is string => page !== undefined)
  );

const checkLinks = (name: string, known: Set<string>): CheckedLink[] => {
  const markdown = pageText(name);
  const article = parse(renderMarkdown(markdown).html);
  const browser = parse(renderPage(markdown).html);

  return [...article.querySelectorAll("a")].map((link) => {
    const href =
      link.getAttribute(AUTONOMI_LINK_ATTRIBUTE) ??
      link.getAttribute("href") ??
      "";
    const target = classifyLink(href);
    const checks: Record<typeof target.kind, () => boolean> = {
      autonomi: () => target.kind === "autonomi" && known.has(target.address),
      fragment: () =>
        target.kind === "fragment" &&
        (target.fragment === "top" ||
          fragmentTarget(browser, target.fragment) !== undefined),
      invalid: () => false,
      outside: () => isShippedFile(href),
      web: () => target.kind === "web" && WEBSITE.test(target.url),
    };

    return {
      href,
      kind: target.kind,
      ok: Boolean(link.textContent) && checks[target.kind](),
    };
  });
};

describe("the Lighthouse example website", () => {
  let known: Set<string>;

  beforeAll(() => {
    window.marked = jest.requireActual<Window["marked"]>(
      "public/Program Files/Marked/marked.min.js"
    );
    window.DOMPurify = jest.requireActual<Window["DOMPurify"]>(
      "public/Program Files/Marked/purify.min.js"
    );
    known = knownAddresses();
  });

  it("is the seven pages the Publish page lists, and their drawings", () => {
    expect(
      readdirSync(SITE_DIR)
        .filter((name) => name.endsWith(".md"))
        .sort()
    ).toStrictEqual([...PUBLISH_ORDER].sort());
    expect(readdirSync(join(SITE_DIR, "art")).length).toBeGreaterThan(0);
  });

  describe.each(PUBLISH_ORDER)("%s", (name) => {
    it("is a small page in plain text, with nothing of the machine that made it", () => {
      const text = pageText(name);

      expect(Buffer.byteLength(text, "utf8")).toBeLessThan(MAX_FILE_BYTES);
      expect(text).not.toContain("\r");
      expect(text.startsWith("---")).toBe(false);
      expect(
        MACHINE_TEXTS.filter((machine) =>
          text.toLowerCase().includes(machine.toLowerCase())
        )
      ).toStrictEqual([]);
      expect(text.replaceAll(/data:[^\s)"]+/g, "")).not.toMatch(BRITISH);
    });

    it("renders in the Autonomi Browser with a title and every picture shown", () => {
      const { autonomiImages, blocked, html, title } = renderPage(
        pageText(name)
      );
      const images = [...parse(html).querySelectorAll("img")];
      const sources = images.map(
        (image) =>
          image.getAttribute("src") ??
          image.getAttribute(AUTONOMI_IMAGE_ATTRIBUTE) ??
          ""
      );

      expect({
        blocked,
        hasPictures: images.length > 0,
        hasTitle: title !== "",
        overTheCap: autonomiImages.length > MAX_PAGE_IMAGES,
        strangeSources: sources.filter(
          (source) =>
            !INLINE_PICTURE.test(source) && !autonomiImages.includes(source)
        ),
        unknownAddresses: autonomiImages.filter(
          (address) => !known.has(address)
        ),
        withoutAlt: images.filter((image) => !image.getAttribute("alt")).length,
      }).toStrictEqual({
        blocked: 0,
        hasPictures: true,
        hasTitle: true,
        overTheCap: false,
        strangeSources: [],
        unknownAddresses: [],
        withoutAlt: 0,
      });
    });

    it("links only where the browsers can follow", () => {
      const links = checkLinks(name, known);
      const refused = links.filter(({ kind }) => kind === "outside");
      const disabled = [
        ...parse(renderPage(pageText(name)).html).querySelectorAll(
          "a[aria-disabled]"
        ),
      ];

      expect(links.length).toBeGreaterThan(0);
      expect(links.filter(({ ok }) => !ok)).toStrictEqual([]);
      expect(
        disabled.map((link) => [
          link.hasAttribute("href"),
          link.getAttribute("title")?.split(": ")[0],
        ])
      ).toStrictEqual(
        refused.map(() => [false, "This link leads outside Autonomi"])
      );
    });

    it("links to the site's own pages only forward, in the order they are uploaded", () => {
      const index = PUBLISH_ORDER.indexOf(name);
      const before = new Set(PUBLISH_ORDER.slice(0, index));
      const linked = sitePagesLinked(name);

      expect([...linked].filter((page) => !before.has(page))).toStrictEqual([]);
      expect(index === 0 || linked.has(PUBLISH_ORDER[index - 1])).toBe(true);
    });
  });

  it("names every page from the home page, each by a heading of its own", () => {
    const linked = sitePagesLinked("index.md");
    const titles = PUBLISH_ORDER.map(
      (name) => renderPage(pageText(name)).title
    );

    expect(
      PUBLISH_ORDER.filter((name) => name !== "index.md" && !linked.has(name))
    ).toStrictEqual([]);
    expect(new Set(titles).size).toBe(PUBLISH_ORDER.length);
  });

  it("carries each drawing of its art folder in a page, as plain SVG", () => {
    const pages = PUBLISH_ORDER.map(pageText).join("\n");
    const drawings = readdirSync(join(SITE_DIR, "art")).map((file) => ({
      file,
      svg: readFileSync(join(SITE_DIR, "art", file), "utf8"),
    }));

    expect(
      drawings.map(({ file, svg }) => [
        file.endsWith(".svg"),
        /^<svg[\s>]/.test(svg.trimStart()),
        /<script|on\w+=|href="http/i.test(svg),
        pages.includes(Buffer.from(svg).toString("base64")),
      ])
    ).toStrictEqual(drawings.map(() => [true, true, false, true]));
  });

  it("gives its folder an icon the OS ships", () => {
    const ini = readFileSync(
      join(PUBLIC_DIR, "Users/Public/Documents/Websites/desktop.ini"),
      "utf8"
    );
    const [, icon = ""] = /IconFile=(\S+)/.exec(ini) ?? [];

    expect(ini).toContain("\r\n");
    expect(icon).toMatch(/^\/System\/Icons\/\w+\.webp$/);
    expect(
      existsSync(join(PUBLIC_DIR, "System/Icons/48x48", basename(icon)))
    ).toBe(true);
  });
});
