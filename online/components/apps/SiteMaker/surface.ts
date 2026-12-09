import {
  type Path,
  type Point,
  type Range,
  rangeOf,
} from "utils/apps/pageEditing";
import {
  type Alignment,
  type Block,
  type HtmlRun,
  type Inline,
  type Link,
  type ListItem,
  type Mark,
  normalizeInlines,
  type Page,
  textRun,
} from "utils/apps/pageModel";


const DRAWN_TAGS = new Set([
  "abbr",
  "cite",
  "dfn",
  "ins",
  "kbd",
  "mark",
  "q",
  "samp",
  "small",
  "sub",
  "sup",
  "u",
  "var",
]);
const OPENING_TAG = /^<([a-z][\da-z]*)(\s[^>]*)?>$/i;
const CLOSING_TAG = /^<\/([a-z][\da-z]*)\s*>$/i;
const TITLE_ATTRIBUTE = /\stitle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const INLINE_IMAGE = /^data:image\//i;

const MARK_TAGS: Readonly<Record<Mark, string>> = {
  bold: "strong",
  code: "code",
  italic: "em",
  strike: "s",
};
const MARK_OF_TAG: Readonly<Record<string, Mark>> = {
  b: "bold",
  code: "code",
  del: "strike",
  em: "italic",
  i: "italic",
  s: "strike",
  strike: "strike",
  strong: "bold",
};

export const pathKey = (path: Path): string => path.join("/");

export const pathOfKey = (key: string): Path =>
  key === "" ? [] : key.split("/").map(Number);

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const attribute = (name: string, value?: string): string =>
  value === undefined ? "" : ` ${name}="${escapeHtml(value)}"`;

const unescapeAttribute = (value: string): string =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const textHtml = (run: Extract<Inline, { kind: "text" }>): string => {
  let html = escapeHtml(run.text);

  [...run.marks]
    .sort((one, other) => (one === "code" ? 1 : other === "code" ? -1 : 0))
    .reverse()
    .forEach((mark) => {
      html = `<${MARK_TAGS[mark]}>${html}</${MARK_TAGS[mark]}>`;
    });

  return html;
};

const linked = (html: string, link?: Link): string =>
  link
    ? `<a${attribute("href", link.href)}${attribute("title", link.title)}>${html}</a>`
    : html;

const imageHtml = (image: Extract<Inline, { kind: "image" }>): string =>
  linked(
    INLINE_IMAGE.test(image.src)
      ? `<img${attribute("src", image.src)}${attribute("alt", image.alt)}${attribute("title", image.title)}>`
      : `<img class="network"${attribute("data-src", image.src)}${attribute("alt", image.alt)}${attribute("title", image.title)}>`,
    image.link
  );

const chipHtml = (run: HtmlRun): string =>
  `<span class="tag" contenteditable="false"${attribute("data-html", run.html)}>${escapeHtml(run.html)}</span>`;

const closingOf = (
  inlines: readonly Inline[],
  from: number,
  tag: string
): number =>
  inlines.findIndex(
    (inline, index) =>
      index > from &&
      inline.kind === "html" &&
      CLOSING_TAG.exec(inline.html)?.[1].toLowerCase() === tag
  );

const inlinesHtml = (inlines: readonly Inline[]): string => {
  let html = "";
  let at = 0;

  while (at < inlines.length) {
    const inline = inlines[at];

    if (inline.kind === "text") {
      html += linked(textHtml(inline), inline.link);
    } else if (inline.kind === "image") {
      html += imageHtml(inline);
    } else if (inline.kind === "break") {
      html += "<br>";
    } else {
      const opening = OPENING_TAG.exec(inline.html);
      const tag = opening?.[1].toLowerCase();
      const closing =
        tag && DRAWN_TAGS.has(tag) ? closingOf(inlines, at, tag) : -1;

      if (opening && tag && closing !== -1) {
        const titleMatch = TITLE_ATTRIBUTE.exec(opening[2] ?? "");
        const title = titleMatch
          ? unescapeAttribute(titleMatch[1] ?? titleMatch[2] ?? titleMatch[3])
          : undefined;
        const closingRun = inlines[closing] as HtmlRun;

        html += `<${tag}${attribute("data-open", inline.html)}${attribute("data-close", closingRun.html)}${attribute("title", title)}>${inlinesHtml(inlines.slice(at + 1, closing))}</${tag}>`;
        at = closing;
      } else if (tag === "br") {
        html += `<br${attribute("data-html", inline.html)}>`;
      } else {
        html += chipHtml(inline);
      }
    }

    at += 1;
  }

  return html;
};

const containerHtml = (inlines: readonly Inline[]): string =>
  inlines.length === 0 ? "<br>" : inlinesHtml(inlines);

const emptyMark = (inlines: readonly Inline[]): string =>
  inlines.length === 0 ? ' data-empty=""' : "";

const isEmptyContainer = (element: Element): boolean =>
  element.textContent === "" &&
  !element.querySelector("img, [data-html], [data-open]");

export const refreshEmptyMarks = (surface: HTMLElement): void => {
  for (const container of surface.querySelectorAll<HTMLElement>(
    "h1[data-path], h2[data-path], h3[data-path], h4[data-path], h5[data-path], h6[data-path], p[data-path], th[data-path], td[data-path]"
  )) {
    if (isEmptyContainer(container)) container.dataset.empty = "";
    else delete container.dataset.empty;
  }
};

const textAreaHtml = (
  kind: "code" | "html",
  path: Path,
  text: string,
  language = ""
): string =>
  `<div class="${kind}" contenteditable="false"><textarea${attribute("data-path", pathKey(path))}${attribute("data-kind", kind)}${attribute("data-language", kind === "code" ? language : undefined)} rows="${Math.max(1, text.split("\n").length)}" spellcheck="false">${escapeHtml(text)}</textarea></div>`;

type BlockRenderer = (block: Block, path: Path) => string;

const blocksHtml = (
  blocks: readonly Block[],
  path: Path,
  render: BlockRenderer
): string =>
  blocks.map((block, index) => render(block, [...path, index])).join("");

const itemHtml = (item: ListItem, path: Path, render: BlockRenderer): string =>
  `<li${attribute("data-item", pathKey(path))}${attribute(
    "data-checked",
    item.checked === undefined ? undefined : String(item.checked)
  )}>${
    item.checked === undefined
      ? ""
      : `<input type="checkbox" contenteditable="false"${item.checked ? " checked" : ""}>`
  }${blocksHtml(item.blocks, path, render)}</li>`;

const cellHtml = (
  tag: "td" | "th",
  cell: readonly Inline[],
  path: Path,
  align?: Alignment
): string =>
  `<${tag}${attribute("data-path", pathKey(path))}${attribute(
    "data-align",
    align === undefined || align === "none" ? undefined : align
  )}${emptyMark(cell)}>${containerHtml(cell)}</${tag}>`;

const blockHtml = (block: Block, path: Path): string => {
  const key = attribute("data-path", pathKey(path));

  switch (block.kind) {
    case "heading":
      return `<h${block.level}${key}${emptyMark(block.inlines)}>${containerHtml(block.inlines)}</h${block.level}>`;
    case "paragraph":
      return `<p${key}${emptyMark(block.inlines)}>${containerHtml(block.inlines)}</p>`;
    case "list": {
      const items = block.items
        .map((item, index) => itemHtml(item, [...path, index], blockHtml))
        .join("");

      return block.ordered
        ? `<ol start="${block.start}"${attribute("data-loose", String(block.loose))}>${items}</ol>`
        : `<ul${attribute("data-loose", String(block.loose))}>${items}</ul>`;
    }
    case "quote":
      return `<blockquote>${blocksHtml(block.blocks, path, blockHtml)}</blockquote>`;
    case "code":
      return textAreaHtml("code", path, block.text, block.language);
    case "html":
      return textAreaHtml("html", path, block.html);
    case "table": {
      const header = block.header
        .map((cell, col) =>
          cellHtml("th", cell, [...path, 0, col], block.align[col])
        )
        .join("");
      const rows = block.rows
        .map(
          (row, index) =>
            `<tr>${row.map((cell, col) => cellHtml("td", cell, [...path, index + 1, col])).join("")}</tr>`
        )
        .join("");

      return `<table><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table>`;
    }
    default:
      return "<hr>";
  }
};

export const renderSurface = (page: Page): string =>
  blocksHtml(page.blocks, [], blockHtml);

const isElement = (node: Node): node is HTMLElement =>
  node.nodeType === Node.ELEMENT_NODE;

const tagOf = (node: Node): string =>
  isElement(node) ? node.tagName.toLowerCase() : "";

const openingRun = (element: HTMLElement): HtmlRun => ({
  html:
    element.dataset.open ??
    `<${tagOf(element)}${attribute("title", element.getAttribute("title") ?? undefined)}>`,
  kind: "html",
});

const closingRun = (element: HTMLElement): HtmlRun => ({
  html: element.dataset.close ?? `</${tagOf(element)}>`,
  kind: "html",
});

const readInlineNodes = (
  nodes: NodeListOf<ChildNode>,
  marks: readonly Mark[],
  link?: Link
): Inline[] =>
  [...nodes].flatMap((node): Inline[] => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "")
        .replace(/\u00A0/g, " ")
        .replace(/[\n\r]+/g, " ");

      return text === "" ? [] : [textRun(text, marks, link)];
    }
    if (!isElement(node)) return [];

    const tag = tagOf(node);

    switch (tag) {
      case "br": {
        const { html } = node.dataset;

        return html ? [{ html, kind: "html" }] : [{ kind: "break" }];
      }
      case "img": {
        const src = node.dataset.src ?? node.getAttribute("src") ?? "";
        const title = node.getAttribute("title");

        return src
          ? [
              {
                alt: node.getAttribute("alt") ?? "",
                kind: "image",
                ...(link && { link }),
                src,
                ...(title && { title }),
              },
            ]
          : [];
      }
      case "a": {
        const href = node.getAttribute("href");
        const title = node.getAttribute("title");

        return readInlineNodes(
          node.childNodes,
          marks,
          href === null ? link : { href, ...(title && { title }) }
        );
      }
      case "input":
        return [];
      default:
        break;
    }

    const { html } = node.dataset;

    if (html !== undefined) return [{ html, kind: "html" }];
    if (node.dataset.open !== undefined || DRAWN_TAGS.has(tag)) {
      return [
        openingRun(node),
        ...readInlineNodes(node.childNodes, marks, link),
        closingRun(node),
      ];
    }

    const mark = MARK_OF_TAG[tag];

    return readInlineNodes(
      node.childNodes,
      mark ? (marks.includes(mark) ? marks : [...marks, mark]) : marks,
      link
    );
  });

const readInlines = (element: Element): Inline[] => {
  const inlines = normalizeInlines(readInlineNodes(element.childNodes, []));

  while (inlines.at(-1)?.kind === "break") inlines.pop();

  return inlines;
};

const BLOCK_TAGS = new Set([
  "blockquote",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "ol",
  "p",
  "pre",
  "table",
  "ul",
]);

const levelOf = (tag: string): 1 | 2 | 3 | 4 | 5 | 6 =>
  Number(tag.charAt(1)) as 1 | 2 | 3 | 4 | 5 | 6;

const alignmentOf = (value: string | undefined): Alignment =>
  value === "left" || value === "center" || value === "right" ? value : "none";

const readCells = (row: Element | undefined): Inline[][] =>
  row
    ? [...row.children]
        .filter((cell) => cell.tagName === "TD" || cell.tagName === "TH")
        .map(readInlines)
    : [];

const readBlocks = (parent: Element): Block[] => {
  const blocks: Block[] = [];
  let loose: ChildNode[] = [];
  const flush = (): void => {
    if (loose.length === 0) return;

    const holder = document.createElement("p");

    loose.forEach((node) => holder.append(node.cloneNode(true)));

    const inlines = readInlines(holder);

    if (inlines.length > 0) blocks.push({ inlines, kind: "paragraph" });
    loose = [];
  };

  [...parent.childNodes].forEach((node) => {
    if (!isElement(node) || !BLOCK_TAGS.has(tagOf(node))) {
      if (!isElement(node) || tagOf(node) !== "input") loose.push(node);

      return;
    }

    flush();

    const tag = tagOf(node);

    switch (tag) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        blocks.push({
          inlines: readInlines(node),
          kind: "heading",
          level: levelOf(tag),
        });
        break;
      case "p":
        blocks.push({ inlines: readInlines(node), kind: "paragraph" });
        break;
      case "ul":
      case "ol": {
        const start = Number(node.getAttribute("start") ?? "1");

        blocks.push({
          items: [...node.children]
            .filter((child) => child instanceof HTMLLIElement)
            .map((item): ListItem => {
              const { checked } = item.dataset;
              const inner = readBlocks(item);

              return {
                blocks:
                  inner.length === 0
                    ? [{ inlines: [], kind: "paragraph" }]
                    : inner,
                ...(checked !== undefined && { checked: checked === "true" }),
              };
            }),
          kind: "list",
          loose: node.dataset.loose === "true",
          ordered: tag === "ol",
          start: Number.isFinite(start) && start >= 0 ? start : 1,
        });
        break;
      }
      case "blockquote": {
        const inner = readBlocks(node);

        blocks.push({
          blocks:
            inner.length === 0 ? [{ inlines: [], kind: "paragraph" }] : inner,
          kind: "quote",
        });
        break;
      }
      case "hr":
        blocks.push({ kind: "rule" });
        break;
      case "table": {
        const [headerRow, ...bodyRows] = [
          ...node.querySelectorAll(
            ":scope > thead > tr, :scope > tbody > tr, :scope > tr"
          ),
        ];
        const header = readCells(headerRow);
        const align = headerRow
          ? [...headerRow.children].map((cell) =>
              alignmentOf(
                cell instanceof HTMLElement ? cell.dataset.align : undefined
              )
            )
          : [];

        blocks.push({
          align,
          header,
          kind: "table",
          rows: bodyRows.map((row) => readCells(row)),
        });
        break;
      }
      default: {
        const area = node.querySelector<HTMLTextAreaElement>(
          ":scope > textarea[data-kind]"
        );

        if (area?.dataset.kind === "code") {
          blocks.push({
            kind: "code",
            language: area.dataset.language ?? "",
            text: area.value,
          });
        } else if (area) {
          blocks.push({ html: area.value, kind: "html" });
        } else {
          const inner = readBlocks(node);

          blocks.push(...inner);
        }
      }
    }
  });

  flush();

  return blocks;
};

export const readSurface = (surface: HTMLElement): Page => {
  const blocks = readBlocks(surface);

  return {
    blocks: blocks.length === 0 ? [{ inlines: [], kind: "paragraph" }] : blocks,
  };
};

const isAtomic = (node: Node): boolean => {
  const tag = tagOf(node);

  return (
    tag === "img" ||
    tag === "br" ||
    (isElement(node) && node.dataset.html !== undefined)
  );
};

const isDrawnTag = (node: Node): boolean =>
  isElement(node) &&
  (node.dataset.open !== undefined || DRAWN_TAGS.has(tagOf(node)));

const unitsOfNode = (node: Node): number => {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").length;
  if (!isElement(node) || tagOf(node) === "input") return 0;
  if (isAtomic(node)) return 1;

  const inner = [...node.childNodes].reduce(
    (total, child) => total + unitsOfNode(child),
    0
  );

  return isDrawnTag(node) ? inner + 2 : inner;
};

const unitsBefore = (
  container: Element,
  node: Node,
  offset: number
): number => {
  let total = 0;
  let found = false;

  const walk = (parent: Node): void => {
    for (const child of parent.childNodes) {
      if (found) return;

      if (child === node) {
        total +=
          child.nodeType === Node.TEXT_NODE
            ? Math.min(offset, (child.textContent ?? "").length)
            : [...child.childNodes]
                .slice(0, offset)
                .reduce((sum, inner) => sum + unitsOfNode(inner), 0) +
              (isDrawnTag(child) ? 1 : 0);
        found = true;

        return;
      }

      if (child.contains(node)) {
        if (isDrawnTag(child)) total += 1;
        walk(child);

        return;
      }

      total += unitsOfNode(child);
    }
  };

  if (node === container) {
    return [...container.childNodes]
      .slice(0, offset)
      .reduce((sum, child) => sum + unitsOfNode(child), 0);
  }

  walk(container);

  return total;
};

const containerOf = (node: Node): HTMLElement | undefined =>
  (isElement(node) ? node : node.parentElement)?.closest<HTMLElement>(
    "[data-path]"
  ) ?? undefined;

const containerBefore = (
  surface: HTMLElement,
  node: Node
): HTMLElement | undefined => {
  const reference = isElement(node) ? node : node.parentElement;
  const containers = [...surface.querySelectorAll<HTMLElement>("[data-path]")];

  if (!reference) return containers[0];

  return (
    [...containers]
      .reverse()
      .find(
        (candidate) =>
          candidate.compareDocumentPosition(reference) ===
          Node.DOCUMENT_POSITION_FOLLOWING
      ) ?? containers[0]
  );
};

const pointOf = (
  surface: HTMLElement,
  node: Node | null,
  offset: number
): Point | undefined => {
  if (!node || !surface.contains(node)) return undefined;

  const container = containerOf(node);

  if (
    container &&
    container !== surface &&
    !(container instanceof HTMLTextAreaElement)
  ) {
    return {
      offset: unitsBefore(container, node, offset),
      path: pathOfKey(container.dataset.path ?? ""),
    };
  }

  let after: HTMLElement | undefined;

  if (isElement(node)) {
    for (const child of [...node.childNodes].slice(offset)) {
      if (isElement(child)) {
        after = child.matches("[data-path]")
          ? child
          : (child.querySelector<HTMLElement>("[data-path]") ?? undefined);
      }
      if (after) break;
    }
  }

  const target = after ?? containerBefore(surface, node);

  if (!target) return undefined;

  const path = pathOfKey(target.dataset.path ?? "");

  return after
    ? { offset: 0, path }
    : {
        offset:
          target instanceof HTMLTextAreaElement
            ? target.value.length
            : unitsOfNode(target),
        path,
      };
};

export const readSelection = (surface: HTMLElement): Range | undefined => {
  const active = document.activeElement;

  if (
    active instanceof HTMLTextAreaElement &&
    surface.contains(active) &&
    active.dataset.path !== undefined
  ) {
    const path = pathOfKey(active.dataset.path);

    return rangeOf(
      { offset: active.selectionStart, path },
      { offset: active.selectionEnd, path }
    );
  }

  const selection = document.getSelection();

  if (!selection || selection.rangeCount === 0) return undefined;

  const anchor = pointOf(surface, selection.anchorNode, selection.anchorOffset);
  const focus = pointOf(surface, selection.focusNode, selection.focusOffset);

  return anchor && focus ? rangeOf(anchor, focus) : undefined;
};

const positionAt = (container: Element, offset: number): [Node, number] => {
  let remaining = offset;
  let last: [Node, number] = [container, 0];

  const walk = (parent: Node): [Node, number] | undefined => {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const { length } = child.textContent ?? "";

        if (remaining <= length) return [child, remaining];
        remaining -= length;
        last = [child, length];
      } else if (isElement(child) && tagOf(child) !== "input") {
        const index = [...parent.childNodes].indexOf(child);

        if (isAtomic(child)) {
          if (remaining === 0) return [parent, index];
          remaining -= 1;
          last = [parent, index + 1];
        } else {
          if (isDrawnTag(child)) {
            if (remaining === 0) return [parent, index];
            remaining -= 1;
          }

          const inner = walk(child);

          if (inner) return inner;
          if (isDrawnTag(child)) {
            if (remaining === 0) return [parent, index + 1];
            remaining -= 1;
          }
        }
      }
    }

    return undefined;
  };

  return walk(container) ?? last;
};

export const placeSelection = (surface: HTMLElement, range: Range): void => {
  const startElement = surface.querySelector(
    `[data-path="${pathKey(range.start.path)}"]`
  );
  const endElement = surface.querySelector(
    `[data-path="${pathKey(range.end.path)}"]`
  );

  if (!startElement || !endElement) return;

  if (startElement instanceof HTMLTextAreaElement) {
    startElement.focus();
    startElement.setSelectionRange(
      range.start.offset,
      endElement === startElement ? range.end.offset : range.start.offset
    );

    return;
  }

  const selection = document.getSelection();

  if (!selection) return;

  const [startNode, startOffset] = positionAt(startElement, range.start.offset);
  const [endNode, endOffset] =
    endElement instanceof HTMLTextAreaElement
      ? [startNode, startOffset]
      : positionAt(endElement, range.end.offset);
  const domRange = document.createRange();

  domRange.setStart(startNode, startOffset);
  domRange.setEnd(endNode, endOffset);

  if (
    document.activeElement !== surface &&
    !surface.contains(document.activeElement)
  ) {
    surface.focus({ preventScroll: true });
  }

  selection.removeAllRanges();
  selection.addRange(domRange);
};

export const itemPathOf = (box: Element): Path | undefined => {
  const key = box.closest<HTMLElement>("li[data-item]")?.dataset.item;

  return key === undefined ? undefined : pathOfKey(key);
};
