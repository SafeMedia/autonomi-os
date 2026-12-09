const { dirname } = require("path");

const fail = (message) => {
  throw new Error(message);
};

/**
 * A comment that stays: a licence or copyright notice. Prose that merely
 * mentions copyright is not one: a notice names a year. A comment with the ©
 * sign stays (notices use it, and so do names such as MP4's ©nam atoms).
 */
const LEGAL_COMMENT =
  /^\/\*!|@license\b|@preserve\b|@licstart|spdx-license-identifier|(?:^|\n)[\s*/]*(?:copyright|\(c\))[\s(c)©]*\d{4}|©/i;

const DIRECTIVE_COMMENT =
  /^\s*\/?\s*<reference\b|^\s*@ts-(?:expect-error|ignore|nocheck|check)\b|^\s*(?:eslint|oxlint|biome)-(?:disable|enable)|^\s*prettier-ignore|^\s*webpackIgnore|^\s*@vite-ignore|^\s*(?:istanbul|c8|v8) ignore|^\s*[#@]__PURE__|^\s*[#@] source(?:Mapping)?URL=|@jest-environment/;

const RUST_LEGAL_COMMENT =
  /@license\b|spdx-license-identifier|(?:^|\n)[\s*/!]*(?:copyright|\(c\))[\s(c)©]*\d{4}|©/i;

const CSS_DIRECTIVE = /^\s*stylelint-(?:disable|enable)\b/;

const HASH_DIRECTIVE = /^#!|^#\s*(?:syntax|escape|check)=|^#\s*shellcheck\b/;

const BLOCK_OPENER =
  /(?:\)(?:\s*:\s*[^{};=(]{1,120})?|=>|\b(?:catch|finally|else|try|do))\s*\{\s*$/;

const fillsEmptyBlock = (before, after) =>
  BLOCK_OPENER.test(before) && /^\s*\}/.test(after);

const emptyBlockComment = (text, { after, before, first }) =>
  fillsEmptyBlock(before, after)
    ? first && (text.startsWith("//") ? "// empty" : "/* empty */")
    : undefined;

const keepsLegal = (text) => LEGAL_COMMENT.test(text);

const DISABLE_NEXT_LINE = /^\s*(?:eslint|oxlint|biome)-disable-next-line\b/;

const pointsAtRemovedComment = (value, { nextInRun }) =>
  DISABLE_NEXT_LINE.test(value) &&
  nextInRun !== undefined &&
  !keepsLegalOrDirective(nextInRun.text, nextInRun.value);
const keepsLegalOrDirective = (text, value) =>
  LEGAL_COMMENT.test(text) || DIRECTIVE_COMMENT.test(value);

const IMPORT_LINE = /^\s*(?:import\s|\}\s*from\s|.*\bfrom\s+["'])/;

const CSS_DECLARATION = /^[ \t]*(?:--)?[a-z][\w-]*[ \t]*:(?!.*[{,][ \t]*\r?$)/i;

const withoutGapBeforeDeclaration = (head, next) => {
  if (!CSS_DECLARATION.test(next)) return head;

  const gap = /\r?\n(?:[ \t]*\r?\n)+$/.exec(head);

  if (!gap) return head;

  const previous = head.slice(
    head.lastIndexOf("\n", gap.index - 1) + 1,
    gap.index
  );

  if (!/[;{][ \t]*$/.test(previous) || /^[ \t]*\$\{/.test(previous)) {
    return head;
  }

  return head.slice(0, gap.index) + (head[gap.index] === "\r" ? "\r\n" : "\n");
};

const withoutComments = (code, comments, keep = keepsLegal) => {
  const sorted = [...comments].sort((a, b) => a.start - b.start);
  const runOf = new Map();

  for (let i = 0; i < sorted.length;) {
    let j = i;

    while (
      j + 1 < sorted.length &&
      /^\s*$/.test(code.slice(sorted[j].end, sorted[j + 1].start))
    ) {
      j += 1;
    }
    for (let k = i; k <= j; k += 1) runOf.set(sorted[k], { first: i, last: j });
    i = j + 1;
  }

  let text = code;

  for (const comment of [...sorted].reverse()) {
    const { end, start, type, value } = comment;
    const run = runOf.get(comment);
    const runStart = sorted[run.first].start;
    const runEnd = sorted[run.last].end;
    const index = sorted.indexOf(comment);
    const next = index < run.last ? sorted[index + 1] : undefined;
    const verdict = keep(code.slice(start, end), value, {
      after: code.slice(runEnd, runEnd + 200),
      before: code.slice(Math.max(0, runStart - 200), runStart),
      comment,
      first: comment === sorted[run.first],
      nextInRun: next && {
        text: code.slice(next.start, next.end),
        value: next.value,
      },
      indent: /[ \t]*$/.exec(
        code.slice(code.lastIndexOf("\n", start - 1) + 1, start)
      )[0],
    });

    if (verdict === true) continue;
    if (typeof verdict === "string") {
      text = text.slice(0, start) + verdict + text.slice(end);
      continue;
    }

    const lineStart = text.lastIndexOf("\n", start - 1) + 1;
    const lineEnd = text.indexOf("\n", end);
    const restOfLine = text.slice(end, lineEnd === -1 ? text.length : lineEnd);
    const before = text.slice(0, start);

    if (
      /^\s*$/.test(text.slice(lineStart, start)) &&
      /^\s*$/.test(restOfLine)
    ) {
      const previousLine = text.slice(
        text.lastIndexOf("\n", lineStart - 2) + 1,
        Math.max(lineStart - 1, 0)
      );
      const rest = text.slice(lineEnd === -1 ? text.length : lineEnd + 1);
      const gap =
        comment === sorted[run.first] &&
        IMPORT_LINE.test(previousLine) &&
        /^\S/.test(rest) &&
        !IMPORT_LINE.test(rest.split("\n", 1)[0])
          ? "\n"
          : "";
      const head =
        comment.styled && comment === sorted[run.first]
          ? withoutGapBeforeDeclaration(
              text.slice(0, lineStart),
              rest.split("\n", 1)[0]
            )
          : text.slice(0, lineStart);

      text = head + gap + rest;
    } else if (/^\s*$/.test(restOfLine)) {
      text = before.replace(/[ \t]+$/, "") + text.slice(end);
    } else {
      text = `${before}${type === "Block" && value.includes("\n") ? "\n" : " "}${text.slice(end)}`;
    }
  }

  return text;
};

const acorn = (() => {
  try {
    return require("acorn");
  } catch {
    return require(
      require.resolve("acorn", { paths: [dirname(require.resolve("terser"))] })
    );
  }
})();

const jsComments = (code, shown) => {
  for (const sourceType of ["module", "script"]) {
    const comments = [];

    try {
      acorn.parse(code, {
        allowHashBang: true,
        ecmaVersion: "latest",
        onComment: comments,
        sourceType,
      });

      return comments;
    } catch {
      // empty
    }
  }

  return fail(`${shown}: not valid JavaScript`);
};

const stripJsComments = (code, shown, { directives = false } = {}) => {
  const keep = directives
    ? (text, value, context) =>
        emptyBlockComment(text, context) ??
        (!pointsAtRemovedComment(value, context) &&
          keepsLegalOrDirective(text, value))
    : keepsLegal;
  const stripped = withoutComments(code, jsComments(code, shown), keep);

  if (stripped !== code) jsComments(stripped, `${shown} without its comments`);

  return stripped;
};

const babel = (() => {
  try {
    return require("@babel/parser");
  } catch {
    return undefined;
  }
})();

const babelPlugins = (name) => {
  const typescript = /\.[cm]?tsx?$/i.test(name);
  const jsx = /\.[jt]sx$/i.test(name);
  const plugins = ["importAttributes", "decorators-legacy"];

  if (typescript) plugins.push("typescript");
  if (jsx) plugins.push("jsx");

  return { jsx, plugins, typescript };
};

const tsAst = (code, name, shown = name) => {
  if (!babel) return fail(`${shown}: @babel/parser is not installed`);

  const { jsx, plugins, typescript } = babelPlugins(name);
  const attempts = [plugins];

  if (!typescript && !jsx) attempts.push([...plugins, "jsx"]);

  let lastError;

  for (const attempt of attempts) {
    for (const sourceType of ["module", "script"]) {
      try {
        return babel.parse(code, {
          allowAwaitOutsideFunction: true,
          allowReturnOutsideFunction: true,
          attachComment: false,
          plugins: attempt,
          sourceType,
        });
      } catch (error) {
        lastError = error;
      }
    }
  }

  return fail(
    `${shown}: not valid JavaScript or TypeScript: ${lastError?.message}`
  );
};

const commentsOf = (ast) =>
  ast.comments.map(({ end, start, type, value }) => ({
    end,
    start,
    type: type === "CommentBlock" ? "Block" : "Line",
    value,
  }));

const tsComments = (code, name, shown = name) =>
  commentsOf(tsAst(code, name, shown));

const eachNode = (node, visit) => {
  if (Array.isArray(node)) {
    for (const child of node) eachNode(child, visit);
    return;
  }
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const [key, child] of Object.entries(node)) {
    if (key !== "loc" && child && typeof child === "object") {
      eachNode(child, visit);
    }
  }
};

const STYLED_HELPERS = new Set(["createGlobalStyle", "css", "keyframes"]);

const madeFromStyled = (node) => {
  if (!node) return false;
  if (node.type === "Identifier") return node.name === "styled";
  if (node.type === "MemberExpression") return madeFromStyled(node.object);
  if (node.type === "CallExpression") return madeFromStyled(node.callee);
  if (node.type === "TSInstantiationExpression") {
    return madeFromStyled(node.expression);
  }

  return false;
};

const isStyledTag = (tag) =>
  tag.type === "Identifier"
    ? STYLED_HELPERS.has(tag.name)
    : madeFromStyled(tag);

const TYPE_TAG =
  /^@(?:type|param|returns?|typedef|template|satisfies|import|callback|property|prop|this|extends|augments|implements|enum|overload|abstract|override|readonly|private|protected|public)$/;
const NAMED_TAGS = new Set([
  "callback",
  "param",
  "prop",
  "property",
  "template",
  "typedef",
]);

const typedDocblock = (value, indent = "") => {
  if (!value.startsWith("*")) return undefined;

  const text = value
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/, "").trimEnd())
    .join("\n");
  const tags = [];
  const pattern = /(?:^|\n)@([A-Za-z]+)/g;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    const tag = match[1];

    if (!TYPE_TAG.test(`@${tag}`)) continue;

    const rest = text.slice(match.index + match[0].length);
    const lineEnd = rest.indexOf("\n");
    let kept = `@${tag}`;
    let at = /^[ \t]*/.exec(rest)[0].length;

    if (tag === "import") {
      tags.push(
        `@import${rest.slice(0, lineEnd === -1 ? rest.length : lineEnd).trimEnd()}`
      );
      continue;
    }
    if (rest[at] === "{") {
      let depth = 0;
      let close = at;

      for (; close < rest.length; close += 1) {
        if (rest[close] === "{") depth += 1;
        else if (rest[close] === "}") {
          depth -= 1;
          if (depth === 0) {
            close += 1;
            break;
          }
        }
      }
      kept += ` ${rest.slice(at, close).replace(/\s*\n\s*/g, " ")}`;
      at = close;
    }
    if (NAMED_TAGS.has(tag)) {
      const name =
        /^[ \t]*(\[[^\]]*\]|[A-Za-z_$][\w$.]*(?:\s*,\s*[A-Za-z_$][\w$.]*)*)/.exec(
          rest.slice(at)
        );

      if (name) kept += ` ${name[1].replace(/\s+/g, "")}`;
    }
    tags.push(kept);
  }

  if (tags.length === 0) return undefined;
  if (tags.length === 1) return `/** ${tags[0]} */`;

  return `/**\n${tags.map((tag) => `${indent} * ${tag}`).join("\n")}\n${indent} */`;
};

const stripTsComments = (code, name, shown = name) => {
  const javascript = /\.[cm]?jsx?$/i.test(name);
  const keep = (text, value, context) => {
    if (context.comment.css) return keepsCssComment(text, value);

    const empty = emptyBlockComment(text, context);

    if (empty !== undefined) return empty;
    if (pointsAtRemovedComment(value, context)) return false;
    if (keepsLegalOrDirective(text, value)) return true;

    return javascript ? (typedDocblock(value, context.indent) ?? false) : false;
  };
  const ast = tsAst(code, name, shown);
  const stripped = withoutComments(
    code,
    [...commentsOf(ast), ...styledCssComments(code, ast, shown)],
    keep
  );

  if (stripped !== code) {
    tsComments(stripped, name, `${shown} without its comments`);
  }

  return stripped;
};

const stripJsonComments = (text, shown) => {
  try {
    JSON.parse(text);

    return text;
  } catch {
    // empty
  }
  if (!babel) return fail(`${shown}: @babel/parser is not installed`);

  const comments = [];

  try {
    babel.parseExpression(text, { attachComment: false, onComment: comments });
  } catch (error) {
    return fail(`${shown}: not JSON with comments: ${error.message}`);
  }

  const stripped = withoutComments(
    text,
    comments.map(({ end, start, type, value }) => ({
      end,
      start,
      type: type === "CommentBlock" ? "Block" : "Line",
      value,
    })),
    keepsLegal
  );

  JSON.parse(stripped);

  return stripped;
};

const cssComments = (
  css,
  shown,
  { offset = 0, piece = false, state = { quote: "" } } = {}
) => {
  const comments = [];

  for (let i = 0; i < css.length; i += 1) {
    const char = css[i];

    if (state.quote) {
      if (char === "\\") i += 1;
      else if (char === state.quote) state.quote = "";
    } else if (char === '"' || char === "'") {
      state.quote = char;
    } else if (char === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);

      if (end === -1) {
        if (piece) break;

        return fail(`${shown}: a CSS comment never ends`);
      }
      comments.push({
        css: true,
        end: offset + end + 2,
        start: offset + i,
        type: "Block",
        value: css.slice(i + 2, end),
      });
      i = end + 1;
    }
  }

  return comments;
};

const keepsCssComment = (text, value) =>
  LEGAL_COMMENT.test(text) || CSS_DIRECTIVE.test(value);

const stripCssComments = (css, shown) =>
  withoutComments(css, cssComments(css, shown), keepsCssComment);

const styledCssComments = (code, ast, shown) => {
  const comments = [];

  eachNode(ast.program, (node) => {
    if (node.type !== "TaggedTemplateExpression" || !isStyledTag(node.tag)) {
      return;
    }

    const state = { quote: "" };

    for (const { end, start } of node.quasi.quasis) {
      comments.push(
        ...cssComments(code.slice(start, end), shown, {
          offset: start,
          piece: true,
          state,
        }).map((comment) => ({ ...comment, styled: true }))
      );
    }
  });

  return comments;
};

const isJavaScriptTag = (attributes) => {
  const [, type] = /\btype\s*=\s*["']?([^"'\s>]*)/i.exec(attributes) || [];

  return (
    !type || /^(?:module|text\/javascript|application\/javascript)$/i.test(type)
  );
};

const stripHtmlComments = (html, shown, options = {}) => {
  const comments = [...html.matchAll(/<!--(?!\[if)([\s\S]*?)-->/g)].map(
    (match) => ({
      end: match.index + match[0].length,
      start: match.index,
      type: "Block",
      value: match[1],
    })
  );

  return withoutComments(html, comments)
    .replace(
      /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_, open, css, close) => `${open}${stripCssComments(css, shown)}${close}`
    )
    .replace(
      /(<script\b([^>]*)>)([\s\S]*?)(<\/script>)/gi,
      (whole, open, attributes, code, close) =>
        isJavaScriptTag(attributes) && code.trim()
          ? `${open}${stripJsComments(code, shown, options)}${close}`
          : whole
    );
};

const identifierBefore = (code, index) =>
  index > 0 && /[A-Za-z0-9_]/.test(code[index - 1]);

const rustComments = (code, shown) => {
  const comments = [];
  let i = 0;

  while (i < code.length) {
    const char = code[i];
    const next = code[i + 1];

    if (char === "/" && next === "/") {
      let end = code.indexOf("\n", i);

      if (end === -1) end = code.length;
      comments.push({
        end,
        start: i,
        type: "Line",
        value: code.slice(i + 2, end),
      });
      i = end;
    } else if (char === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;

      while (j < code.length && depth > 0) {
        if (code[j] === "/" && code[j + 1] === "*") {
          depth += 1;
          j += 2;
        } else if (code[j] === "*" && code[j + 1] === "/") {
          depth -= 1;
          j += 2;
        } else {
          j += 1;
        }
      }
      if (depth > 0) return fail(`${shown}: a block comment never ends`);
      comments.push({
        end: j,
        start: i,
        type: "Block",
        value: code.slice(i + 2, j - 2),
      });
      i = j;
    } else if (
      (char === "r" || (char === "b" && next === "r")) &&
      !identifierBefore(code, i) &&
      /^b?r#*"/.test(code.slice(i, i + 260))
    ) {
      const [opening] = /^b?r(#*)"/.exec(code.slice(i, i + 260));
      const hashes = opening.slice(opening.indexOf("r") + 1, -1);
      const closing = `"${hashes}`;
      const end = code.indexOf(closing, i + opening.length);

      if (end === -1) return fail(`${shown}: a raw string never ends`);
      i = end + closing.length;
    } else if (
      char === '"' ||
      (char === "b" && next === '"' && !identifierBefore(code, i))
    ) {
      let j = char === "b" ? i + 2 : i + 1;

      while (j < code.length && code[j] !== '"') {
        if (code[j] === "\\") j += 1;
        j += 1;
      }
      if (j >= code.length) return fail(`${shown}: a string never ends`);
      i = j + 1;
    } else if (
      char === "'" ||
      (char === "b" && next === "'" && !identifierBefore(code, i))
    ) {
      const from = char === "b" ? i + 1 : i;
      const literal =
        /^'(?:\\u\{[0-9A-Fa-f]{1,6}\}|\\x[0-9A-Fa-f]{2}|\\.|[^\\'\n])'/.exec(
          code.slice(from, from + 12)
        );

      i = literal ? from + literal[0].length : i + 1;
    } else {
      i += 1;
    }
  }

  return comments;
};

const stripRustComments = (code, shown) => {
  const stripped = withoutComments(code, rustComments(code, shown), (text) =>
    RUST_LEGAL_COMMENT.test(text)
  );

  if (stripped !== code)
    rustComments(stripped, `${shown} without its comments`);

  return stripped;
};

const stripHashComments = (text) => {
  const comments = [];
  const pattern = /^[ \t]*#.*$/gm;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    const line = match[0].trimStart();

    if (HASH_DIRECTIVE.test(line)) continue;
    comments.push({
      end: match.index + match[0].length,
      start: match.index + (match[0].length - line.length),
      type: "Line",
      value: line.slice(1),
    });
  }

  return withoutComments(text, comments, () => false);
};

module.exports = {
  DIRECTIVE_COMMENT,
  LEGAL_COMMENT,
  jsComments,
  rustComments,
  stripCssComments,
  stripHashComments,
  stripHtmlComments,
  stripJsComments,
  stripJsonComments,
  stripRustComments,
  stripTsComments,
  tsComments,
  typedDocblock,
  withoutComments,
};
