import DOMPurify from "dompurify";
import { highlightMatch } from "components/system/Taskbar/Search/functions";
import { sanitizePreviewHtml } from "utils/previewHtml";

const clean = (html: string): string => sanitizePreviewHtml(DOMPurify, html);

describe("sanitizePreviewHtml", () => {
  it.each([
    ["an error handler", '<img src=x onerror="alert(1)">', /onerror|alert/],
    ["a script element", "<p>a</p><script>alert(1)</script>", /script|alert/],
    ["an svg onload", '<svg onload="alert(1)"></svg>', /svg|onload/],
    ["a javascript: link", '<a href="javascript:alert(1)">x</a>', /javascript/],
    [
      "a style element",
      "<style>body{display:none}</style><p>a</p>",
      /style|display/,
    ],
    ["a remote image", '<img src="https://example.com/t.png">', /example\.com/],
    ["a srcset", '<img srcset="https://example.com/t.png 1x">', /example\.com/],
    [
      "a css url",
      '<p style="background:url(https://example.com/t)">a</p>',
      /example\.com/,
    ],
    [
      "an escaped css url",
      String.raw`<p style="background:\75 rl(https://example.com/t)">a</p>`,
      /example\.com/,
    ],
    [
      "a nested frame",
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      /iframe|alert/,
    ],
    [
      "a form",
      '<form action="https://example.com"><input name="a"></form>',
      /form|input|example\.com/,
    ],
    [
      "a base element",
      '<base href="https://example.com/">',
      /base|example\.com/,
    ],
    [
      "a meta refresh",
      '<meta http-equiv="refresh" content="0;url=https://example.com">',
      /meta|example\.com/,
    ],
  ])("removes %s", (_label, html, forbidden) => {
    expect(clean(html)).not.toMatch(forbidden);
  });

  it("keeps the text, inline formatting and safe styles", () => {
    expect(
      clean('<h1>Title</h1><p style="color: red;"><b>bold</b> text</p>')
    ).toBe('<h1>Title</h1><p style="color: red;"><b>bold</b> text</p>');
  });

  it("keeps inline images", () => {
    const image = '<img src="data:image/png;base64,iVBORw0KGgo=">';

    expect(clean(image)).toBe(image);
  });
});

describe("highlightMatch", () => {
  it("splits around the first case-insensitive match", () => {
    expect(highlightMatch("Holiday Photos.png", "photo")).toStrictEqual([
      "Holiday ",
      "Photo",
      "s.png",
    ]);
  });

  it("leaves markup in a file name as text", () => {
    expect(
      highlightMatch('<img src=x onerror="alert(1)">.png', "img")
    ).toStrictEqual(["<", "img", ' src=x onerror="alert(1)">.png']);
  });

  it.each([
    ["no match", "notes.txt", "photo"],
    ["an empty term", "notes.txt", ""],
    ["regex characters", "notes.txt", "(.*"],
  ])("returns the whole name for %s", (_label, name, term) => {
    expect(highlightMatch(name, term)).toStrictEqual([name, "", ""]);
  });
});
