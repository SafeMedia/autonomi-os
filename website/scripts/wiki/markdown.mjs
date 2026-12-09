
const CALLOUTS = new Set(["note", "tip", "important", "warning", "caution", "unclear"]);
const FENCE = /^( {0,3})(`{3,}|~{3,})[ \t]*([^\s`]*)[ \t]*(.*)$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const RULE = /^ {0,3}(?:-[ \t]*){3,}$|^ {0,3}(?:\*[ \t]*){3,}$/;
const QUOTE = /^ {0,3}>/;
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/;
const TABLE_DELIMITER = /^ {0,3}\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/;
const PUNCTUATION = /[!-/:-@[-`{-~]/;

const isBlank = (line) => line.trim() === "";

const fail = (message, context) => {
  throw new Error(`${message}${context ? `: ${JSON.stringify(context.slice(0, 120))}` : ""}`);
};

const listItem = (line) => {
  const match = LIST_ITEM.exec(line);

  if (!match) return undefined;

  const [, indent, marker, gap = "", text = ""] = match;

  if (gap === "" && text === "" && !/^\s*$/.test(line.slice(indent.length + marker.length))) {
    return undefined;
  }

  const ordered = /\d/.test(marker);

  return {
    contentIndent: indent.length + marker.length + Math.max(1, Math.min(gap.length, 4)),
    indent: indent.length,
    ordered,
    start: ordered ? Number.parseInt(marker, 10) : 1,
    text,
  };
};

const isTableStart = (lines, index) =>
  index + 1 < lines.length &&
  lines[index].includes("|") &&
  TABLE_DELIMITER.test(lines[index + 1]) &&
  lines[index + 1].includes("|");

const startsBlock = (lines, index) => {
  const line = lines[index];

  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    QUOTE.test(line) ||
    RULE.test(line) ||
    Boolean(listItem(line)) ||
    isTableStart(lines, index)
  );
};

const dedent = (line, count) => {
  let index = 0;

  while (index < count && line[index] === " ") index += 1;

  return line.slice(index);
};

const leadingSpaces = (line) => line.length - line.trimStart().length;

const splitRow = (line) => {
  let text = line.trim();

  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);

  const cells = [];
  let cell = "";

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === "\\" && text[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (character === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
  }
  cells.push(cell.trim());

  return cells;
};


const closingTicks = (text, from, run) => {
  let index = from;

  while (index < text.length) {
    const at = text.indexOf("`", index);

    if (at === -1) return -1;

    let end = at;

    while (text[end] === "`") end += 1;
    if (end - at === run) return at;
    index = end;
  }

  return -1;
};

const closingDelimiter = (text, from, delimiter) => {
  for (let index = from; index < text.length; index += 1) {
    const character = text[index];

    if (character === "\\") {
      index += 1;
    } else if (character === "`") {
      let end = index;

      while (text[end] === "`") end += 1;

      const close = closingTicks(text, end, end - index);

      if (close === -1) return -1;
      index = close + (end - index) - 1;
    } else if (text.startsWith(delimiter, index)) {
      if (delimiter === "*" && (text[index + 1] === "*" || text[index - 1] === "*")) {
        index += 1;
        continue;
      }
      if (index > from && text[index - 1] !== " ") return index;
    }
  }

  return -1;
};

const matchLink = (text, start) => {
  let depth = 0;
  let index = start;

  for (; index < text.length; index += 1) {
    const character = text[index];

    if (character === "\\") {
      index += 1;
    } else if (character === "`") {
      let end = index;

      while (text[end] === "`") end += 1;

      const close = closingTicks(text, end, end - index);

      if (close === -1) return undefined;
      index = close + (end - index) - 1;
    } else if (character === "[") {
      depth += 1;
    } else if (character === "]") {
      depth -= 1;
      if (depth === 0) break;
    }
  }

  if (depth !== 0 || text[index + 1] !== "(") return undefined;

  const close = text.indexOf(")", index + 2);

  if (close === -1) return undefined;

  const href = text.slice(index + 2, close).trim();

  if (href === "" || /\s/.test(href)) return undefined;

  return { end: close + 1, href, label: text.slice(start + 1, index) };
};

export const parseInline = (source) => {
  const nodes = [];
  let buffer = "";
  const flush = () => {
    if (buffer) nodes.push({ type: "text", value: buffer });
    buffer = "";
  };
  const text = source.replace(/\n[ \t]*/g, " ");

  for (let index = 0; index < text.length; ) {
    const character = text[index];

    if (character === "\\" && PUNCTUATION.test(text[index + 1] ?? "")) {
      buffer += text[index + 1];
      index += 2;
      continue;
    }

    if (character === "`") {
      let end = index;

      while (text[end] === "`") end += 1;

      const run = end - index;
      const close = closingTicks(text, end, run);

      if (close === -1) {
        buffer += text.slice(index, end);
        index = end;
        continue;
      }

      let value = text.slice(end, close);

      if (value.length > 2 && value.startsWith(" ") && value.endsWith(" ")) value = value.slice(1, -1);
      flush();
      nodes.push({ type: "code", value });
      index = close + run;
      continue;
    }

    if (character === "[") {
      const link = matchLink(text, index);

      if (link) {
        flush();
        nodes.push({ children: parseInline(link.label), href: link.href, type: "link" });
        index = link.end;
        continue;
      }
    }

    if (character === "<") {
      const match = /^<(https?:\/\/[^\s<>]+)>/.exec(text.slice(index));

      if (match) {
        flush();
        nodes.push({ children: [{ type: "text", value: match[1] }], href: match[1], type: "link" });
        index += match[0].length;
        continue;
      }
    }

    if (character === "*") {
      const strong = text.startsWith("**", index);
      const delimiter = strong ? "**" : "*";
      const open = index + delimiter.length;

      if (text[open] && text[open] !== " ") {
        const close = closingDelimiter(text, open, delimiter);

        if (close !== -1) {
          flush();
          nodes.push({ children: parseInline(text.slice(open, close)), type: strong ? "strong" : "em" });
          index = close + delimiter.length;
          continue;
        }
      }
    }

    buffer += character;
    index += 1;
  }

  flush();

  return nodes;
};

export const plainText = (nodes) =>
  nodes.map((node) => ("value" in node ? node.value : plainText(node.children))).join("");

export const slugify = (text, taken) => {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");
  let slug = base;

  for (let count = 1; taken.has(slug); count += 1) slug = `${base}-${count}`;
  taken.add(slug);

  return slug;
};


const parseFence = (lines, start, match) => {
  const [, indent, marker, lang, label] = match;
  const value = [];
  let index = start + 1;

  for (; index < lines.length; index += 1) {
    const close = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}[ \\t]*$`);

    if (close.test(lines[index])) break;
    value.push(dedent(lines[index], indent.length));
  }

  if (index === lines.length) fail("a code fence is not closed", lines[start]);

  return { block: { label: label.trim(), lang: lang.toLowerCase(), type: "code", value: value.join("\n") }, next: index + 1 };
};

const parseTable = (lines, start) => {
  const head = splitRow(lines[start]);
  const align = splitRow(lines[start + 1]).map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");

    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";

    return null;
  });

  if (align.length !== head.length) fail("a table's delimiter row has another number of cells than its head", lines[start]);

  const rows = [];
  let index = start + 2;

  for (; index < lines.length && !isBlank(lines[index]) && lines[index].includes("|"); index += 1) {
    const cells = splitRow(lines[index]);

    if (cells.length !== head.length) fail("a table row has another number of cells than its head", lines[index]);
    rows.push(cells.map(parseInline));
  }

  return { block: { align, head: head.map(parseInline), rows, type: "table" }, next: index };
};

const parseQuote = (lines, start, options) => {
  const inner = [];
  let index = start;

  for (; index < lines.length && QUOTE.test(lines[index]); index += 1) {
    inner.push(lines[index].replace(/^ {0,3}> ?/, ""));
  }

  const marker = /^\[!([A-Za-z]+)\][ \t]*(.*)$/.exec(inner[0] ?? "");

  if (marker) {
    const kind = marker[1].toLowerCase();

    if (!CALLOUTS.has(kind)) fail(`an unknown callout [!${marker[1]}]`);

    const rest = marker[2] ? [marker[2], ...inner.slice(1)] : inner.slice(1);

    return { block: { children: parseLines(rest, options), kind, type: "callout" }, next: index };
  }

  return { block: { children: parseLines(inner, options), type: "quote" }, next: index };
};

const parseList = (lines, start, options) => {
  const first = listItem(lines[start]);
  const items = [];
  let tight = true;
  let index = start;

  while (index < lines.length) {
    const marker = listItem(lines[index]);

    if (!marker || marker.ordered !== first.ordered || marker.indent >= first.contentIndent) break;

    const content = [marker.text];
    let blankBefore = false;

    index += 1;
    while (index < lines.length) {
      const line = lines[index];

      if (isBlank(line)) {
        content.push("");
        blankBefore = true;
        index += 1;
        continue;
      }
      if (leadingSpaces(line) >= marker.contentIndent) {
        if (blankBefore) tight = tight && false;
        content.push(dedent(line, marker.contentIndent));
        blankBefore = false;
        index += 1;
        continue;
      }
      if (!blankBefore && !startsBlock(lines, index)) {
        content.push(line.trim());
        index += 1;
        continue;
      }
      break;
    }

    while (content.length > 0 && content.at(-1) === "") {
      content.pop();
      if (index < lines.length && listItem(lines[index])) tight = false;
    }
    items.push(parseLines(content, options));
  }

  return { block: { items, ordered: first.ordered, start: first.start, tight, type: "list" }, next: index };
};

const parseLines = (lines, options) => {
  const blocks = [];

  for (let index = 0; index < lines.length; ) {
    const line = lines[index];

    if (isBlank(line)) {
      index += 1;
      continue;
    }

    const fence = FENCE.exec(line);

    if (fence) {
      const { block, next } = parseFence(lines, index, fence);

      blocks.push(block);
      index = next;
      continue;
    }

    const heading = HEADING.exec(line);

    if (heading) {
      const depth = heading[1].length;

      if (depth < 2 || depth > 4) fail("a heading must be ## to ####", line);

      const children = parseInline(heading[2]);

      blocks.push({ children, depth, id: slugify(plainText(children), options.ids), type: "heading" });
      index += 1;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      index += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const { block, next } = parseQuote(lines, index, options);

      blocks.push(block);
      index = next;
      continue;
    }

    if (isTableStart(lines, index)) {
      const { block, next } = parseTable(lines, index);

      blocks.push(block);
      index = next;
      continue;
    }

    if (listItem(line)) {
      const { block, next } = parseList(lines, index, options);

      blocks.push(block);
      index = next;
      continue;
    }

    const paragraph = [line.trim()];

    index += 1;
    while (index < lines.length && !isBlank(lines[index]) && !startsBlock(lines, index)) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    if (paragraph.some((text) => /^<\/?[a-z]/i.test(text))) {
      fail("raw HTML is not part of the wiki's Markdown", paragraph.join(" "));
    }
    blocks.push({ children: parseInline(paragraph.join("\n")), type: "paragraph" });
  }

  return blocks;
};

export const parseMarkdown = (source) =>
  parseLines(source.replace(/\r\n?/g, "\n").split("\n"), { ids: new Set() });

export const rewriteLinks = (markdown, rewrite) => {
  const lines = markdown.split("\n");
  let fence;

  return lines
    .map((line) => {
      const match = FENCE.exec(line);

      if (fence) {
        if (new RegExp(`^ {0,3}${fence[0] === "`" ? "`" : "~"}{${fence.length},}[ \\t]*$`).test(line)) fence = undefined;
        return line;
      }
      if (match) {
        fence = match[2];
        return line;
      }

      let out = "";

      for (let index = 0; index < line.length; ) {
        if (line[index] === "\\") {
          out += line.slice(index, index + 2);
          index += 2;
        } else if (line[index] === "`") {
          let end = index;

          while (line[end] === "`") end += 1;

          const close = closingTicks(line, end, end - index);
          const stop = close === -1 ? end : close + (end - index);

          out += line.slice(index, stop);
          index = stop;
        } else if (line.startsWith("](", index)) {
          const close = line.indexOf(")", index + 2);

          if (close === -1) {
            out += "](";
            index += 2;
          } else {
            out += `](${rewrite(line.slice(index + 2, close))})`;
            index = close + 1;
          }
        } else if (line[index] === "<" && /^<https?:\/\//.test(line.slice(index))) {
          const close = line.indexOf(">", index);

          out += line.slice(index, close + 1);
          index = close + 1;
        } else {
          out += line[index];
          index += 1;
        }
      }

      return out;
    })
    .join("\n");
};
