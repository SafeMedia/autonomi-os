import { TextDecoder as NodeTextDecoder } from "util";
import {
  BOOKMARKS_URL,
  builtInTitle,
  CATALOGS_TITLE,
  CATALOGS_URL,
  isBuiltInUrl,
  isSearchUrl,
  isSiteMakerUrl,
  MAX_SITE_MAKER_NAME,
  OLD_SITE_MAKER_URL,
  SEARCH_TITLE,
  SEARCH_URL,
  searchQueryOf,
  searchTitle,
  searchUrl,
  SITE_MAKER_TITLE,
  SITE_MAKER_URL,
  siteMakerTitle,
  typedBuiltInUrl,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  MAX_PAGE_IMAGES,
  MAX_TITLE_LENGTH,
} from "components/apps/AutonomiBrowser/config";
import {
  AUTONOMI_IMAGE_ATTRIBUTE,
  barText,
  classifyLink,
  classifyOwnLink,
  decoderText,
  failureText,
  fileKindOf,
  fragmentTarget,
  headFormat,
  headingSlug,
  historyKey,
  isCatalogPath,
  isObjectUrlType,
  isPlayable,
  isSvgText,
  LASTING_UNREAD_TEXT,
  lastingFailureText,
  lastingReadFailureText,
  LINKED_FILE_NAME,
  linkName,
  onlineImagesText,
  playbackFailureText,
  PRIVATE_FILE_TEXT,
  privateFileText,
  progressText,
  renderPage,
  saveName,
  scrollToFragment,
  shortAddress,
  svgDataUrl,
  tooLargeText,
  unloadMedia,
} from "components/apps/AutonomiBrowser/functions";
import { tabLabel } from "components/apps/AutonomiBrowser/tabs";
import { AUTONOMI_LINK_ATTRIBUTE } from "components/apps/Marked/functions";
import { getFormattedSize } from "utils/functions";
import { sniffMedia } from "utils/mediaSignature";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const OTHER =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";

const bytesOf = (text: string): Uint8Array => Buffer.from(text, "utf8");

const fileOf = (head: string, size = 8000): Uint8Array => {
  const bytes = new Uint8Array(size);

  bytes.set(Buffer.from(head, "hex"));

  return bytes;
};

const JPEG = fileOf("ffd8ffe000104a46494600010101004800480000ffdb0043");
const PNG = fileOf("89504e470d0a1a0a0000000d49484452000000100000001008");
const PDF = fileOf("255044462d312e370a25e2e3cfd30a");
const MP4 = fileOf(
  "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174"
);
const MP3 = fileOf(
  "49443304000000000023545353450000000f0000034c61766636322e31322e3130300000000000000000000000fffb40"
);
const TIFF = fileOf("49492a000800000001000001030001000000");
const AVI = fileOf(
  "5249464614000100415649204c495354ca2200006864726c61766968380000006a040100a86100000000000010090000"
);

const parse = (html: string): DocumentFragment => {
  const template = document.createElement("template");

  template.innerHTML = html;

  return template.content;
};

const attributes = (
  fragment: DocumentFragment,
  name: string
): (null | string)[] =>
  [...fragment.querySelectorAll(`[${name.replace(":", String.raw`\:`)}]`)].map(
    (element) => element.getAttribute(name)
  );

describe("the Autonomi Browser's pieces", () => {
  beforeAll(() => {
    window.marked = jest.requireActual<Window["marked"]>(
      "public/Program Files/Marked/marked.min.js"
    );
    window.DOMPurify = jest.requireActual<Window["DOMPurify"]>(
      "public/Program Files/Marked/purify.min.js"
    );
    Object.assign(globalThis, {
      MediaError: { MEDIA_ERR_DECODE: 3, MEDIA_ERR_NETWORK: 2 },
      TextDecoder: NodeTextDecoder,
    });
    Object.assign(HTMLMediaElement.prototype, { load: jest.fn() });
  });

  describe("links in a page", () => {
    it.each([
      [`autonomi://${ADDRESS}`, { address: ADDRESS, kind: "autonomi" }],
      [
        `ant://${ADDRESS.toUpperCase()}`,
        { address: ADDRESS, kind: "autonomi" },
      ],
      [ADDRESS, { address: ADDRESS, kind: "autonomi" }],
      ["#getting-started", { fragment: "getting-started", kind: "fragment" }],
      ["#caf%C3%A9", { fragment: "café", kind: "fragment" }],
      ["#100%", { fragment: "100%", kind: "fragment" }],
      [
        "https://example.com/a?b=1#c",
        { kind: "web", url: "https://example.com/a?b=1#c" },
      ],
      ["autonomi://not-an-address", { kind: "invalid" }],
      [`ant://${ADDRESS}/index.md`, { kind: "invalid" }],
      ["http://example.com/", { kind: "outside" }],
      ["notes/next.md", { kind: "outside" }],
      ["/Users/Public/Desktop/secret.txt", { kind: "outside" }],
      ["mailto:someone@example.com", { kind: "outside" }],
      ["ipfs://bafy", { kind: "outside" }],
    ])("leads %s to %j", (href, expected) => {
      expect(classifyLink(href)).toStrictEqual(expected);
    });

    it("finds headings by their anchors, and named elements by their names", () => {
      const page = parse(
        renderPage(
          '# Getting Started!\n\n## Café & Co\n\n<p id="notes">notes</p>'
        ).html
      );

      expect(fragmentTarget(page, "getting-started")?.textContent).toBe(
        "Getting Started!"
      );
      expect(fragmentTarget(page, "café--co")?.nodeName).toBe("H2");
      expect(fragmentTarget(page, "notes")?.textContent).toBe("notes");
      expect(fragmentTarget(page, "nowhere")).toBeUndefined();
      expect(fragmentTarget(page, "")).toBeUndefined();
    });

    it("scrolls a page to where a #fragment link leads, to its top for #top, and nowhere for a name it lacks", () => {
      const page = document.createElement("article");

      page.innerHTML = renderPage("# Start\n\n## Second part\n").html;
      page.scrollTop = 40;
      Object.assign(Element.prototype, { scrollIntoView: jest.fn() });
      scrollToFragment(page, "second-part");
      scrollToFragment(page, "nowhere");

      const scrolled = page.scrollTop;

      scrollToFragment(page, "TOP");

      expect(
        jest.mocked(Element.prototype.scrollIntoView).mock.contexts
      ).toStrictEqual([page.querySelector("h2")]);
      expect([scrolled, page.scrollTop]).toStrictEqual([40, 0]);
    });

    it("makes anchors as GitHub does", () => {
      expect(headingSlug(" Hello, World: 2nd_try ")).toBe(
        "hello-world-2nd_try"
      );
      expect(headingSlug("Ünïcode Wörds")).toBe("ünïcode-wörds");
    });

    it.each([
      ["  Next\n\tpage  ", "Next page"],
      ["Right\u202Eto left", "Rightto left"],
      ["x".repeat(MAX_TITLE_LENGTH + 20), "x".repeat(MAX_TITLE_LENGTH)],
      [" \n ", undefined],
      ["", undefined],
    ])("names a link's file by its text %j: %j", (text, name) => {
      expect(linkName(text)).toBe(name);
    });

    it.each([
      [`autonomi://${ADDRESS}`, ADDRESS],
      [`ANT://${ADDRESS.toUpperCase()}`, ADDRESS],
      [` 0x${ADDRESS} `, ADDRESS],
      ["", ""],
      [
        "/Users/Public/Desktop/Welcome.md.ant",
        "/Users/Public/Desktop/Welcome.md.ant",
      ],
      ["autonomi://not-an-address", "autonomi://not-an-address"],
    ])(
      "makes %j one entry of the history with any url keyed %j",
      (url, key) => {
        expect(historyKey(url)).toBe(key);
      }
    );

    it("leads a link of the browser's own page to another of its pages, and any other as a page's link leads", () => {
      expect(
        [SITE_MAKER_URL, ` ${BOOKMARKS_URL} `, "about:blank"].map(
          classifyOwnLink
        )
      ).toStrictEqual([
        { kind: "builtIn", url: SITE_MAKER_URL },
        { kind: "builtIn", url: BOOKMARKS_URL },
        { kind: "outside" },
      ]);
      expect(classifyOwnLink(`autonomi://${ADDRESS}`)).toStrictEqual({
        address: ADDRESS,
        kind: "autonomi",
      });
      expect(classifyLink(SITE_MAKER_URL)).toStrictEqual({ kind: "outside" });
    });

    it("keeps a link to one of the browser's own pages on a page of the browser's own alone: from the network it leads outside Autonomi", () => {
      const markdown = `[Make](${SITE_MAKER_URL}) [Blank](about:blank)`;
      const [own, blank] = parse(
        renderPage(markdown, false, true).html
      ).querySelectorAll("a");
      const [network] = parse(renderPage(markdown).html).querySelectorAll("a");

      expect([
        own.getAttribute("href"),
        own.hasAttribute("aria-disabled"),
      ]).toStrictEqual([SITE_MAKER_URL, false]);
      expect([blank.hasAttribute("href"), blank.title]).toStrictEqual([
        false,
        "This link leads outside Autonomi: about:blank",
      ]);
      expect([
        network.hasAttribute("href"),
        network.getAttribute("aria-disabled"),
        network.title,
      ]).toStrictEqual([
        false,
        "true",
        `This link leads outside Autonomi: ${SITE_MAKER_URL}`,
      ]);
    });
  });

  describe("the browser's own pages", () => {
    it("are told apart by their urls exactly, and named by them", () => {
      expect(
        [
          SITE_MAKER_URL,
          OLD_SITE_MAKER_URL,
          BOOKMARKS_URL,
          "about:blank",
          "About:site-maker",
        ].map(isBuiltInUrl)
      ).toStrictEqual([true, true, true, false, false]);
      expect([
        builtInTitle(SITE_MAKER_URL),
        builtInTitle(OLD_SITE_MAKER_URL),
        builtInTitle(BOOKMARKS_URL),
      ]).toStrictEqual([SITE_MAKER_TITLE, SITE_MAKER_TITLE, "Bookmarks"]);
      expect([
        barText(SITE_MAKER_URL),
        barText(OLD_SITE_MAKER_URL),
        barText(BOOKMARKS_URL),
        barText(""),
      ]).toStrictEqual(["", "", "", ""]);
    });

    it("never show a manifest link in the bar or on its tab, as it may hold a private file's key", () => {
      const link = "ant://manifest/AQIDBA";

      expect([barText(link), tabLabel({ id: "tab", url: link })]).toStrictEqual(
        ["", LINKED_FILE_NAME]
      );
    });

    it("include AutoSearch, at the empty url and at about:search, and its results at about:search?q= with the words", () => {
      expect([
        searchUrl("  lighthouse  keeper "),
        searchUrl("   "),
        searchQueryOf("about:search?q=lighthouse%20keeper"),
        searchQueryOf(SEARCH_URL),
        searchQueryOf("about:search?q=%E0%A4%A"),
      ]).toStrictEqual([
        "about:search?q=lighthouse%20keeper",
        "",
        "lighthouse keeper",
        "",
        "%E0%A4%A",
      ]);
      expect(
        [
          SEARCH_URL,
          "about:search?q=sea",
          "about:search?q=",
          CATALOGS_URL,
          "about:searchx",
          "",
        ].map(isBuiltInUrl)
      ).toStrictEqual([true, true, true, true, false, false]);
      expect(
        ["", SEARCH_URL, "about:search?q=sea", BOOKMARKS_URL].map(isSearchUrl)
      ).toStrictEqual([true, true, true, false]);
    });

    it("name AutoSearch's pages by the words searched for, take a search typed in the bar as typed, in its case, and show nothing in the bar for them", () => {
      expect([
        builtInTitle(SEARCH_URL),
        builtInTitle("about:search?q=sea%20birds"),
        builtInTitle(CATALOGS_URL),
        searchTitle(""),
        searchTitle("sea birds"),
      ]).toStrictEqual([
        SEARCH_TITLE,
        "sea birds · AutoSearch",
        CATALOGS_TITLE,
        "AutoSearch",
        "sea birds · AutoSearch",
      ]);
      expect([
        typedBuiltInUrl("About:Search?q=Sea Birds"),
        typedBuiltInUrl("about:search?q="),
        typedBuiltInUrl(" about:catalogs "),
        typedBuiltInUrl("about:search"),
      ]).toStrictEqual([
        "about:search?q=Sea%20Birds",
        SEARCH_URL,
        CATALOGS_URL,
        SEARCH_URL,
      ]);
      expect([
        barText(SEARCH_URL),
        barText("about:search?q=sea"),
        barText(CATALOGS_URL),
      ]).toStrictEqual(["", "", ""]);
    });

    it("tell a catalog file handed to the browser by its path, a .json file of the OS", () => {
      expect(
        [
          "/Users/Public/Documents/Catalogs/Sites.json",
          "/Users/Public/Sites.JSON",
          "/Users/Public/notes.md",
          "Sites.json",
          "",
        ].map(isCatalogPath)
      ).toStrictEqual([true, true, false, false, false]);
    });

    it("are found in what is typed in the bar, in any case, Site Maker's old url giving its own, and nothing else is", () => {
      expect(
        [
          " About:Bookmarks ",
          "ABOUT:SITE-MAKER",
          OLD_SITE_MAKER_URL,
          "about:blank",
          "https://example.com/",
          "",
        ].map(typedBuiltInUrl)
      ).toStrictEqual([
        BOOKMARKS_URL,
        SITE_MAKER_URL,
        SITE_MAKER_URL,
        undefined,
        undefined,
        undefined,
      ]);
    });

    it("open Site Maker at its url, and at the one it had while it was called Page Maker", () => {
      expect([
        SITE_MAKER_URL,
        OLD_SITE_MAKER_URL,
        SITE_MAKER_TITLE,
      ]).toStrictEqual(["about:site-maker", "about:page-maker", "Site Maker"]);
      expect(
        [SITE_MAKER_URL, OLD_SITE_MAKER_URL, BOOKMARKS_URL, ""].map(
          isSiteMakerUrl
        )
      ).toStrictEqual([true, true, false, false]);
    });

    it("name a tab of Site Maker by the page open in it, cut short", () => {
      const long = "y".repeat(MAX_SITE_MAKER_NAME + 1);

      expect([siteMakerTitle(), siteMakerTitle(" \u0007 ")]).toStrictEqual([
        SITE_MAKER_TITLE,
        SITE_MAKER_TITLE,
      ]);
      expect(siteMakerTitle("Home page")).toBe("Home page · Site Maker");
      expect(siteMakerTitle(long)).toBe(
        `${long.slice(0, MAX_SITE_MAKER_NAME - 1)}… · Site Maker`
      );
      expect(MAX_SITE_MAKER_NAME).toBe(40);
    });
  });

  describe("what a file is", () => {
    it.each([
      ["a Markdown page", bytesOf("# Welcome\n\nTo *Autonomi*."), "text"],
      ["text with a byte order mark", bytesOf("﻿plain text"), "text"],
      ["a JPEG", JPEG, "image"],
      ["a PNG", PNG, "image"],
      ["an SVG", bytesOf('<?xml version="1.0"?>\n<svg xmlns="x"/>'), "image"],
      ["a PDF", PDF, "other"],
      ["a TIFF, which browsers do not show", TIFF, "other"],
      ["an MP4 video", MP4, "media"],
      ["an MP3", MP3, "media"],
      [
        "an AVI video, which only the Video Player's decoder plays",
        AVI,
        "other",
      ],
      [
        "bytes that are not UTF-8",
        Uint8Array.from([0x41, 0xff, 0x42]),
        "other",
      ],
      ["text with a NUL", bytesOf("text\0more"), "other"],
    ])("takes %s for %s", (_label, bytes, kind) => {
      expect(fileKindOf(bytes).kind).toBe(kind);
    });

    it("keeps the text of a page, without its byte order mark", () => {
      expect(fileKindOf(bytesOf("﻿# Hi"))).toStrictEqual({
        kind: "text",
        text: "# Hi",
      });
    });

    it.each([
      "ID3 tags are how an MP3 file carries its title.",
      "GIF89a is the GIF with animation.",
      "BZh is how a bzip2 file starts.",
      "%PDF- starts every PDF file, then its version.",
      "fLaC: the four letters a FLAC file starts with.",
      "OggS pages carry an Ogg stream.",
      "RIFF is WAVE's container, and AVI's.",
    ])(
      "takes text that starts with a format's letters for text: %s",
      (text) => {
        expect(fileKindOf(bytesOf(text))).toStrictEqual({ kind: "text", text });
      }
    );

    it("takes a PDF written as plain text for a PDF", () => {
      const pdf = bytesOf(
        "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"
      );

      expect(fileKindOf(pdf)).toStrictEqual({
        format: sniffMedia(pdf),
        kind: "other",
      });
    });

    it("reads first bytes that end inside a character as text", () => {
      const text = `ID3 tags ${"é".repeat(3000)}`;

      expect(fileKindOf(bytesOf(text))).toStrictEqual({ kind: "text", text });
    });

    it("takes text that starts like an MP3 and is not UTF-8 further on for a file of an unknown kind", () => {
      const bytes = Uint8Array.from([
        ...bytesOf("ID3 tags "),
        ...new Uint8Array(5000).fill(0x41),
        0xff,
      ]);

      expect(fileKindOf(bytes)).toStrictEqual({ kind: "other" });
    });

    it.each([
      ["an MP4 video", MP4, "an MP4 video"],
      ["an MP3", MP3, "an MP3 sound file"],
    ])(
      "names a file too large to download by its first bytes: %s",
      (_label, bytes, description) => {
        expect(headFormat(bytes.subarray(0, 4100), 54_900_000)).toMatchObject({
          description,
        });
      }
    );

    it.each([
      "ID3 tags are how an MP3 file carries its title.",
      "OggS pages carry an Ogg stream.",
      "fLaC: the four letters a FLAC file starts with.",
    ])(
      "names no format by the first bytes of a large text that starts with a format's letters: %s",
      (text) => {
        expect(
          headFormat(bytesOf(text.repeat(100)), 54_900_000)
        ).toBeUndefined();
      }
    );

    it.each([
      ["an MP4 video", true, MP4],
      ["an MP3", true, MP3],
      ["an AVI video", false, AVI],
      ["a JPEG", false, JPEG],
      ["a PDF", false, PDF],
    ])(
      "takes %s for sound or video every browser plays: %s",
      (_label, playable, bytes) => {
        expect(isPlayable(headFormat(bytes))).toBe(playable);
      }
    );

    it("names a video only the Video Player's decoder plays, and keeps its format", () => {
      expect(fileKindOf(AVI)).toStrictEqual({
        format: sniffMedia(AVI),
        kind: "other",
      });
      expect(isPlayable(undefined)).toBe(false);
    });

    it("names what it knows of the rest", () => {
      expect(fileKindOf(PDF)).toStrictEqual({
        format: sniffMedia(PDF),
        kind: "other",
      });
      expect(fileKindOf(Uint8Array.from([0, 1, 2]))).toStrictEqual({
        kind: "other",
      });
    });

    it.each([
      ["image/avif", true],
      ["image/bmp", true],
      ["image/gif", true],
      ["image/jpeg", true],
      ["image/png", true],
      ["image/webp", true],
      ["image/svg+xml", false],
      ["text/html", false],
      ["application/xhtml+xml", false],
      ["application/xml", false],
      ["text/plain", false],
      ["", false],
    ])("shows a file of type %j by an object URL: %s", (type, allowed) => {
      expect(isObjectUrlType(type)).toBe(allowed);
    });

    it("gives an SVG as a data: URL of its bytes alone", () => {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg"><text>café ✓</text></svg>';
      const around = bytesOf(`before${svg}after`);
      const bytes = around.subarray(6, -5);
      const url = svgDataUrl(bytes);

      expect(url).toMatch(/^data:image\/svg\+xml;base64,[\d+/A-Za-z]+=*$/);
      expect(
        Buffer.from(url.replace(/^data:image\/svg\+xml;base64,/, ""), "base64")
      ).toStrictEqual(Buffer.from(svg, "utf8"));
    });

    it.each([
      ["<svg>", true],
      ['  <svg viewBox="0 0 1 1"/>', true],
      ["<!-- made by hand --><!DOCTYPE svg><svg\n>", true],
      ['<?xml version="1.0"?><!-- a -->\n<svg/>', true],
      ["<svgx>", false],
      ["# Title <svg>", false],
      ["<!-- never closed <svg>", false],
      ["<html><svg></svg></html>", false],
    ])("tells SVG from other text: %s", (text, svg) => {
      expect(isSvgText(text)).toBe(svg);
    });
  });

  describe("a page from the network", () => {
    const HOSTILE = [
      "# Notes",
      "",
      '<script>alert(1)</script><iframe src="https://example.com/f"></iframe><object data="https://example.com/o"></object><embed src="https://example.com/e">',
      '<svg><a href="https://example.com/s"><text>svg</text></a></svg><math><mi>x</mi></math>',
      '<form action="https://example.com/steal"><input name="seed" placeholder="Recovery phrase"><textarea>t</textarea><button>Go</button><select><option>o</option></select></form>',
      '<video src="https://example.com/v.mp4" poster="https://example.com/p.png"></video><audio src="https://example.com/a.mp3"></audio><picture><source srcset="https://example.com/p1.png"></picture>',
      '<div style="position:fixed;inset:0">Session expired</div><p class="taskbar sc-x" data-x="1" id="startMenu" name="n">styled</p>',
      '<table background="https://example.com/t.png"><tr><td>cell</td></tr></table><img src="x" onerror="alert(2)">',
      "",
      "[script](javascript:alert(3)) [data](data:text/html,x)",
    ].join("\n");

    it.each([
      ["a script", /<script|alert/i],
      ["a frame, object or embed", /<iframe|<object|<embed/i],
      ["inline SVG and MathML", /<svg|<math|<text/i],
      [
        "a form, its fields' buttons and lists",
        /<form|<textarea|<button|<select|<option/i,
      ],
      ["media and picture sources", /<video|<audio|<picture|<source/i],
      ["styles", /style=|position:\s*fixed/i],
      ["the page's own data- attributes", /data-x/],
      ["remote loads", /example\.com/],
      ["script and data links", /javascript:|href="data:/i],
    ])("removes %s", (_label, removed) => {
      expect(renderPage(HOSTILE, true).html).not.toMatch(removed);
    });

    it("keeps the text, and the one field as a disabled control", () => {
      const page = parse(renderPage(HOSTILE).html);

      expect(page.textContent).toContain("Session expired");
      expect(page.querySelector("input")?.hasAttribute("disabled")).toBe(true);
      expect(page.querySelector("p.taskbar")).toBeNull();
    });

    it("gives ids and names a prefix of their own", () => {
      const page = parse(renderPage(HOSTILE).html);

      expect(page.querySelector("#startMenu")).toBeNull();
      expect(page.querySelector("#user-content-startMenu")).not.toBeNull();
      expect(page.querySelector('[name="n"]')).toBeNull();
    });

    it("keeps the language of a code block, and a task list's checkbox", () => {
      const page = parse(
        renderPage("```js\nconst a = 1;\n```\n\n- [x] done").html
      );

      expect(page.querySelector("code")?.getAttribute("class")).toBe(
        "language-js"
      );
      expect(page.querySelector("input")?.getAttribute("type")).toBe(
        "checkbox"
      );
    });

    it("blocks online pictures as Marked does, and counts them", () => {
      const { blocked, html } = renderPage(
        '![a](https://example.com/a.png) ![b](https://example.com/b.png)\n\n<img src="http://example.com/c.png"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="inline">'
      );
      const page = parse(html);

      expect(blocked).toBe(2);
      expect(html).not.toContain("example.com");
      expect(attributes(page, "src")).toStrictEqual([
        "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
      ]);
    });

    it.each([false, true])(
      "counts no online picture for a src or href that loads nothing (online pictures allowed: %s)",
      (allowOnline) => {
        const { blocked, html } = renderPage(
          '<a href="https://example.com/" src="https://example.com/a.png">x</a><img href="https://example.com/b" alt="b">',
          allowOnline
        );
        const page = parse(html);

        expect(blocked).toBe(0);
        expect(page.querySelector("a")?.hasAttribute("src")).toBe(false);
        expect(page.querySelector("img")?.hasAttribute("href")).toBe(false);
        expect(html).not.toMatch(/a\.png|example\.com\/b/);
      }
    );

    it("loads online pictures over https: only once allowed, without a referrer", () => {
      const { blocked, html } = renderPage(
        '![a](https://example.com/a.png) <img src="http://example.com/c.png" srcset="https://example.com/d.png 2x">',
        true
      );
      const page = parse(html);

      expect(blocked).toBe(0);
      expect(attributes(page, "src")).toStrictEqual([
        "https://example.com/a.png",
      ]);
      expect(attributes(page, "referrerpolicy")).toStrictEqual(["no-referrer"]);
      expect(html).not.toContain("d.png");
    });

    it("lists pictures from the Autonomi network for the window, apart from online ones", () => {
      const { autonomiImages, blocked, html } = renderPage(
        `![a](autonomi://${ADDRESS}) ![b](ant://${OTHER}) ![c](${ADDRESS}) ![d](https://example.com/d.png)`
      );
      const page = parse(html);

      expect(autonomiImages).toStrictEqual([ADDRESS, OTHER]);
      expect(blocked).toBe(1);
      expect(attributes(page, AUTONOMI_IMAGE_ATTRIBUTE)).toStrictEqual([
        ADDRESS,
        OTHER,
        ADDRESS,
      ]);
      expect(attributes(page, "src")).toStrictEqual([]);
    });

    it(`shows at most ${MAX_PAGE_IMAGES} pictures from the network`, () => {
      const addresses = Array.from(
        { length: MAX_PAGE_IMAGES + 2 },
        (_, index) => index.toString(16).padStart(64, "a")
      );
      const { autonomiImages, html } = renderPage(
        addresses.map((address) => `![x](autonomi://${address})`).join(" ")
      );
      const page = parse(html);

      expect(autonomiImages).toHaveLength(MAX_PAGE_IMAGES);
      expect(attributes(page, AUTONOMI_IMAGE_ATTRIBUTE)).toHaveLength(
        MAX_PAGE_IMAGES
      );
      expect(page.querySelectorAll("img[title^='Not shown']")).toHaveLength(2);
    });

    it("keeps the links it can follow, and says why it cannot follow the rest", () => {
      const page = parse(
        renderPage(
          `[next](autonomi://${ADDRESS}) [top](#notes) [web](https://example.com/) [file](notes/b.md) [mail](mailto:a@example.com) [bad](autonomi://xyz)`
        ).html
      );
      const [next, top, web, file, mail, bad] = page.querySelectorAll("a");

      expect(
        [next, top].map((link) => [
          link.getAttribute("href"),
          link.getAttribute(AUTONOMI_LINK_ATTRIBUTE) ?? "",
        ])
      ).toStrictEqual([
        ["#", ADDRESS],
        ["#notes", ""],
      ]);
      expect([web.rel, web.target]).toStrictEqual([
        "noopener noreferrer",
        "_blank",
      ]);
      expect(
        [file, mail, bad].map((link) => [
          link.hasAttribute("href"),
          link.getAttribute("aria-disabled"),
        ])
      ).toStrictEqual([
        [false, "true"],
        [false, "true"],
        [false, "true"],
      ]);
      expect(file.title).toBe("This link leads outside Autonomi: notes/b.md");
      expect(bad.title).toBe(
        "This link has no valid Autonomi address: autonomi://xyz"
      );
    });

    it("takes the window title from the first heading, as plain text", () => {
      expect(renderPage("Intro\n\n## Second *level*\n\n# First").title).toBe(
        "Second level"
      );
      expect(
        renderPage("# A‮b\u0007c <img src=x onerror=alert(1)>").title
      ).toBe("Abc");
      expect(renderPage("no heading").title).toBe("");
      expect(renderPage(`# ${"long ".repeat(50)}`).title).toHaveLength(100);
    });
  });

  describe("words", () => {
    it.each([
      [{ phase: "connecting" }, "Connecting to the Autonomi network…"],
      [{ phase: "locating" }, "Finding the file on the Autonomi network…"],
      [{ phase: "checking" }, "Checking the file at that address…"],
      [
        { loaded: 2048, phase: "downloading", total: 4096 },
        `Downloading the file from the Autonomi network: ${getFormattedSize(2048)} of ${getFormattedSize(4096)}`,
      ],
      [
        { kind: "audio", loaded: 2048, phase: "downloading", total: 4096 },
        `Downloading the sound from the Autonomi network: ${getFormattedSize(2048)} of ${getFormattedSize(4096)}`,
      ],
      [
        { kind: "video", loaded: 2048, phase: "downloading", total: 4096 },
        `Downloading the video from the Autonomi network: ${getFormattedSize(2048)} of ${getFormattedSize(4096)}`,
      ],
      [{ kind: "video", phase: "starting" }, "Starting the video…"],
      [{ kind: "audio", phase: "starting" }, "Starting the sound…"],
    ] as const)("says %j", (progress, text) => {
      expect(progressText(progress)).toBe(text);
    });

    it.each([
      [
        "a stream the network stopped sending",
        true,
        2,
        "The video stopped: the Autonomi network did not send the next part in time.",
      ],
      [
        "a stream it cannot decode",
        true,
        3,
        "This browser cannot play the video at that address.",
      ],
      [
        "a file from memory, which no network stops",
        false,
        2,
        "This browser cannot play the video at that address.",
      ],
      [
        "an error without a code",
        true,
        undefined,
        "This browser cannot play the video at that address.",
      ],
    ])(
      "words sound or video that would not play as the Video Player does: %s",
      (_label, streamed, code, text) => {
        expect(playbackFailureText(streamed, code)).toBe(text);
      }
    );

    it("empties a sound or video element, so it asks its source for nothing more", () => {
      const element = document.createElement("video");

      element.setAttribute("src", "blob:http://localhost/1");
      unloadMedia(element);

      expect(element.hasAttribute("src")).toBe(false);
      expect(
        jest.mocked(HTMLMediaElement.prototype.load).mock.contexts
      ).toStrictEqual([element]);
    });

    it("words failures as sentences", () => {
      expect(
        failureText(
          Object.assign(new Error("Not found on the Autonomi network"), {
            name: "AutonomiDownloadError",
            reason: "not-found",
          })
        )
      ).toBe("Not found on the Autonomi network.");
      expect(failureText(new Error("boom"))).toBe(
        "The file at that address could not be opened: boom."
      );
    });

    it("words a lasting address's failures as sentences, naming the version it leads to", () => {
      expect(
        lastingFailureText(OTHER, "Not found on the Autonomi network.")
      ).toBe(
        `The lasting address leads to ${shortAddress(OTHER)}. Not found on the Autonomi network.`
      );
      expect(
        lastingReadFailureText(
          new Error("Could not reach the Autonomi network.")
        )
      ).toBe("Could not reach the Autonomi network.");
      expect(lastingReadFailureText(new Error("no reason given"))).toBe(
        "no reason given."
      );
      expect(lastingReadFailureText(new Error("  "))).toBe(LASTING_UNREAD_TEXT);
    });

    it("words the cap and blocked pictures as sentences", () => {
      expect(tooLargeText(54_900_000)).toBe(
        `It is ${getFormattedSize(54_900_000)}, more than the 8 MB this browser downloads.`
      );
      expect(tooLargeText()).toBe(
        "It is larger than the 8 MB this browser downloads."
      );
      expect(onlineImagesText(1)).toBe(
        "1 online picture is blocked: loading it tells its website that you opened this page."
      );
      expect(onlineImagesText(2)).toMatch(
        /^2 online pictures are blocked: loading them/
      );
    });

    it("says the Video Player plays what only its decoder plays", () => {
      const avi = sniffMedia(AVI);

      expect(avi && decoderText(avi)).toBe(
        "This browser cannot play an AVI video here; the Video Player can."
      );
    });

    it("names a file by its address", () => {
      expect(shortAddress(ADDRESS)).toBe("52af8a18…c7cb453b");
      expect(saveName(ADDRESS, sniffMedia(PDF))).toBe(`${ADDRESS}.pdf`);
      expect(saveName(ADDRESS)).toBe(`${ADDRESS}.bin`);
    });

    it("says a private file is one where its address would show, and names it so in the bar", () => {
      expect(PRIVATE_FILE_TEXT).toBe("Private file");
      expect(privateFileText("holiday.jpg")).toBe("Private file: holiday.jpg");
    });
  });
});
