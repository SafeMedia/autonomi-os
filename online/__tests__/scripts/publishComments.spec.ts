/**
 * @jest-environment node
 */
/* eslint-disable no-template-curly-in-string -- the strings are the source code under test */
import * as comments from "scripts/comments";

type Strippers = {
  stripCssComments: (css: string, shown: string) => string;
  stripTsComments: (code: string, name: string) => string;
};

const { stripCssComments, stripTsComments } = comments as unknown as Strippers;

const lines = (...rows: string[]): string => `${rows.join("\n")}\n`;

const crlf = (text: string): string => text.replaceAll("\n", "\r\n");


describe("our comments in the CSS of styled-components templates", () => {
  it("takes them out, on lines of their own or ending one, nested css included", () => {
    expect(
      stripTsComments(
        lines(
          'import styled, { css } from "styled-components";',
          "",
          "// The box",
          "const Box = styled.div<{ $on: boolean }>`",
          "  /* The box's own color */",
          "  color: red; /* a reason */",
          "  ${({ $on }) =>",
          "    $on &&",
          "    css`",
          "      /* when it is on */",
          "      color: blue;",
          "    `}",
          "`;",
          "",
          "export default Box;"
        ),
        "x.ts"
      )
    ).toBe(
      lines(
        'import styled, { css } from "styled-components";',
        "",
        "const Box = styled.div<{ $on: boolean }>`",
        "  color: red;",
        "  ${({ $on }) =>",
        "    $on &&",
        "    css`",
        "      color: blue;",
        "    `}",
        "`;",
        "",
        "export default Box;"
      )
    );
  });

  it("keeps a stylelint directive and a notice, and leaves other templates and strings alone", () => {
    const code = lines(
      "const Note = styled.p`",
      "  /*! Copyright 2026 Someone */",
      "  /* stylelint-disable-next-line no-descending-specificity */",
      "  a {",
      "    color: red;",
      "  }",
      "`;",
      "const page = html`<style>/* kept */</style>`;",
      "const text = `/* not CSS */`;",
      'const quoted = "/* a string */";'
    );

    expect(stripTsComments(code, "x.ts")).toBe(code);
  });

  it("reads styled(Box).attrs(…) and createGlobalStyle, and leaves a comment around an interpolation", () => {
    expect(
      stripTsComments(
        lines(
          'const Field = styled(Box).attrs({ role: "group" })`',
          "  /* the field */",
          "  margin: 0;",
          "`;",
          "const Global = createGlobalStyle`",
          "  /* the page */",
          "  body { margin: 0; }",
          "`;",
          "const Odd = styled.span`",
          '  /* ${"spans"} an interpolation */',
          '  content: "${"x"}"; /* after */',
          "`;"
        ),
        "x.tsx"
      )
    ).toBe(
      lines(
        'const Field = styled(Box).attrs({ role: "group" })`',
        "  margin: 0;",
        "`;",
        "const Global = createGlobalStyle`",
        "  body { margin: 0; }",
        "`;",
        "const Odd = styled.span`",
        '  /* ${"spans"} an interpolation */',
        '  content: "${"x"}";',
        "`;"
      )
    );
  });

  it("takes the blank line a comment leaves between two declarations, and only that one", () => {
    const source = lines(
      'import styled from "styled-components";',
      "",
      "const Rail = styled.nav`",
      "  gap: 4px;",
      "",
      "  /* Its grid row's */",
      "  height: auto;",
      "  top: ${({ theme }) => theme.top}px;",
      "",
      "  /* A label's width */",
      "  width: ${({ theme }) =>",
      "    theme.width}px;",
      "",
      "  /* The buttons */",
      "  button:hover {",
      "    color: red;",
      "  }",
      "",
      "  /* After a block */",
      "  margin: 0;",
      "`;",
      "",
      "export default Rail;"
    );
    const stripped = lines(
      'import styled from "styled-components";',
      "",
      "const Rail = styled.nav`",
      "  gap: 4px;",
      "  height: auto;",
      "  top: ${({ theme }) => theme.top}px;",
      "  width: ${({ theme }) =>",
      "    theme.width}px;",
      "",
      "  button:hover {",
      "    color: red;",
      "  }",
      "",
      "  margin: 0;",
      "`;",
      "",
      "export default Rail;"
    );
    expect(stripTsComments(source, "x.ts")).toBe(stripped);
    expect(stripTsComments(crlf(source), "x.ts")).toBe(crlf(stripped));
  });

  it("keeps a stylelint directive in a CSS file too", () => {
    expect(
      stripCssComments(
        lines("/* stylelint-disable */", "a { color: red; } /* why */"),
        "x.css"
      )
    ).toBe(lines("/* stylelint-disable */", "a { color: red; }"));
  });
});
