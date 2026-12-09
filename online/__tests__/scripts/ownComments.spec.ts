/**
 * @jest-environment node
 */
import * as builder from "scripts/buildPacks";

type Strippers = {
  stripCssComments: (css: string, shown: string) => string;
  stripHtmlComments: (html: string, shown: string) => string;
  stripJsComments: (code: string, shown: string) => string;
  withoutOurComments: (data: Buffer, path: string, id: string) => Buffer;
};

const {
  stripCssComments,
  stripHtmlComments,
  stripJsComments,
  withoutOurComments,
} = builder as unknown as Strippers;


describe("our comments in a pack's own files", () => {
  describe("stripJsComments", () => {
    it("takes a comment on lines of its own out with its lines", () => {
      expect(
        stripJsComments(
          "/*\n * About the game\n */\nconst a = 1;\n  // the world\nconst b = 2;\n",
          "x.js"
        )
      ).toBe("const a = 1;\nconst b = 2;\n");
    });

    it("takes a comment that ends a line out with the blanks before it", () => {
      expect(
        stripJsComments(
          "const a = 1; // one\nconst b = 2;   /* two */\n",
          "x.js"
        )
      ).toBe("const a = 1;\nconst b = 2;\n");
    });

    it("keeps tokens apart, and a line break where the comment held one", () => {
      expect(stripJsComments("const y = a/**/+b;\n", "x.js")).toBe(
        "const y = a +b;\n"
      );
      expect(stripJsComments("const y = a /* a\nb */ + b;\n", "x.js")).toBe(
        "const y = a \n + b;\n"
      );
    });

    it("leaves a string, a template and a regular expression that look like comments", () => {
      const code =
        'const u = "http://x/y"; const t = `/* not */ // no`; const r = /\\/\\*.*\\*\\//g;\n';

      expect(stripJsComments(code, "x.js")).toBe(code);
    });

    it("keeps a licence or copyright comment", () => {
      const code =
        "/*! kept */\n/* @license MIT */\n// Copyright 2026 Someone\nconst a = 1;\n";

      expect(stripJsComments(code, "x.js")).toBe(code);
    });

    it("reads a module and a script alike", () => {
      expect(
        stripJsComments(
          'import a from "a"; // module\nexport default a;\n',
          "m.js"
        )
      ).toBe('import a from "a";\nexport default a;\n');
      expect(stripJsComments("with (o) { x; } // script only\n", "s.js")).toBe(
        "with (o) { x; }\n"
      );
    });

    it("refuses code that does not parse", () => {
      expect(() => stripJsComments("const = ;", "x.js")).toThrow(
        "x.js: not valid JavaScript"
      );
    });
  });

  describe("stripCssComments", () => {
    it("takes the comments out, on their own lines or ending one", () => {
      expect(
        stripCssComments(
          "a {\n  /* note */\n  color: red; /* trailing */\n}\n",
          "x.css"
        )
      ).toBe("a {\n  color: red;\n}\n");
    });

    it("leaves a string alone and keeps a licence comment", () => {
      const css = '/*! kept */\na::before { content: "/* not */"; }\n';

      expect(stripCssComments(css, "x.css")).toBe(css);
    });

    it("refuses a comment that never ends", () => {
      expect(() => stripCssComments("a { /* oops", "x.css")).toThrow(
        "x.css: a CSS comment never ends"
      );
    });
  });

  describe("stripHtmlComments", () => {
    it("takes out the page's comments and those of its styles and scripts", () => {
      expect(
        stripHtmlComments(
          "<!-- about -->\n<style>\n  /* note */\n  b { }\n</style>\n<script>\n  // note\n  f();\n</script>\n",
          "index.html"
        )
      ).toBe("<style>\n  b { }\n</style>\n<script>\n  f();\n</script>\n");
    });

    it("leaves a conditional comment and a script that is not JavaScript", () => {
      const html =
        '<!--[if IE]>x<![endif]-->\n<script type="application/json">{"a":1 /* data */}</script>\n';

      expect(stripHtmlComments(html, "index.html")).toBe(html);
    });
  });

  describe("withoutOurComments", () => {
    it("gives the same bytes back when there is nothing to take out", () => {
      const data = Buffer.from("const a = 1;\n", "utf8");

      expect(withoutOurComments(data, "adapter.js", "demo")).toBe(data);
    });

    it("takes our comments out of our code, UTF-8 kept", () => {
      const data = Buffer.from("// héllo\nconst a = 'héllo';\n", "utf8");

      expect(
        withoutOurComments(data, "adapter.js", "demo").toString("utf8")
      ).toBe("const a = 'héllo';\n");
    });

    it("leaves a bundle in dist/ as its build script made it", () => {
      const data = Buffer.from("// kept\nconst a = 1;\n", "utf8");

      expect(withoutOurComments(data, "dist/app.js", "demo")).toBe(data);
    });

    it("refuses a file that is not UTF-8 text", () => {
      expect(() =>
        withoutOurComments(
          Buffer.from([0x2f, 0x2f, 0xff, 0xfe]),
          "adapter.js",
          "demo"
        )
      ).toThrow("demo: adapter.js is not UTF-8 text");
    });
  });
});
