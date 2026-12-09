import { displayText } from "components/apps/AppStore/functions";
import { MAX_TITLE_LENGTH } from "components/apps/AutonomiBrowser/config";


export type Mark = "bold" | "code" | "italic" | "strike";

export const MARKS: readonly Mark[] = ["bold", "italic", "strike", "code"];

export type Link = { href: string; title?: string };

export type TextRun = {
  kind: "text";
  link?: Link;
  marks: readonly Mark[];
  text: string;
};

export type ImageRun = {
  alt: string;
  kind: "image";
  link?: Link;
  src: string;
  title?: string;
};

export type BreakRun = { kind: "break" };

export type HtmlRun = { html: string; kind: "html" };

export type Inline = BreakRun | HtmlRun | ImageRun | TextRun;

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type HeadingBlock = {
  inlines: Inline[];
  kind: "heading";
  level: HeadingLevel;
};

export type ParagraphBlock = { inlines: Inline[]; kind: "paragraph" };

export type ListItem = {
  blocks: Block[];
  checked?: boolean;
};

export type ListBlock = {
  items: ListItem[];
  kind: "list";
  loose: boolean;
  ordered: boolean;
  start: number;
};

export type QuoteBlock = { blocks: Block[]; kind: "quote" };

export type CodeBlock = { kind: "code"; language: string; text: string };

export type Alignment = "center" | "left" | "none" | "right";

export type TableBlock = {
  align: Alignment[];
  header: Inline[][];
  kind: "table";
  rows: Inline[][][];
};

export type RuleBlock = { kind: "rule" };

export type HtmlBlock = { html: string; kind: "html" };

export type Block =
  | CodeBlock
  | HeadingBlock
  | HtmlBlock
  | ListBlock
  | ParagraphBlock
  | QuoteBlock
  | RuleBlock
  | TableBlock;

export type Page = { blocks: Block[] };

type MarkedToken = {
  align?: (null | string)[];
  checked?: boolean;
  depth?: number;
  header?: { tokens?: MarkedToken[] }[];
  href?: string;
  items?: MarkedToken[];
  lang?: string;
  loose?: boolean;
  ordered?: boolean;
  rows?: { tokens?: MarkedToken[] }[][];
  start?: number | string;
  task?: boolean;
  text?: string;
  title?: null | string;
  tokens?: MarkedToken[];
  type: string;
};

type Lexer = (markdown: string) => MarkedToken[];

const ENTITIES: Readonly<Record<string, string>> = {
  "&#39;": "'",
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
  "&quot;": '"',
};

const LINE_START = /^(?:[#+>|=-]|\d{1,9}[).]|`{3}|~{3}|<[!/?a-z])/i;
const ENTITY = /&(?:[a-z][\da-z]*|#\d+|#x[\da-f]+);/gi;
const MAX_VERSIONS = 1000;
const HEX_64 = /^[\da-f]{64}$/;
const POINTER_ID = /^[\da-f]{32}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export const emptyParagraph = (): ParagraphBlock => ({
  inlines: [],
  kind: "paragraph",
});

export const emptyPage = (): Page => ({ blocks: [emptyParagraph()] });

export const textRun = (
  text: string,
  marks: readonly Mark[] = [],
  link?: Link
): TextRun => ({ kind: "text", ...(link && { link }), marks, text });

export const withMark = (marks: readonly Mark[], mark: Mark): Mark[] =>
  MARKS.filter((each) => each === mark || marks.includes(each));

export const sameLink = (one?: Link, other?: Link): boolean =>
  one?.href === other?.href && one?.title === other?.title;

const sameMarks = (one: readonly Mark[], other: readonly Mark[]): boolean =>
  one.length === other.length && one.every((mark) => other.includes(mark));

const unescapeHtml = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]);

const lexer = (): Lexer => {
  const { marked } = globalThis as unknown as {
    marked?: { lexer?: (markdown: string) => MarkedToken[] };
  };

  const { lexer: lex } = marked ?? { lexer: undefined };

  if (!lex) {
    throw new Error("Marked is not loaded: a page cannot be read without it.");
  }

  return (markdown) => lex(markdown);
};

export const normalizeInlines = (inlines: readonly Inline[]): Inline[] => {
  const kept: Inline[] = [];

  inlines.forEach((inline) => {
    const last = kept.at(-1);

    if (inline.kind === "text" && inline.text === "") return;
    if (
      inline.kind === "text" &&
      last?.kind === "text" &&
      sameMarks(last.marks, inline.marks) &&
      sameLink(last.link, inline.link)
    ) {
      kept.splice(-1, 1, { ...last, text: `${last.text}${inline.text}` });
    } else {
      kept.push(inline);
    }
  });

  return kept;
};

const linkOf = (token: MarkedToken): Link => ({
  href: token.href ?? "",
  ...(token.title && { title: unescapeHtml(token.title) }),
});

const inlinesOf = (
  tokens: MarkedToken[] = [],
  marks: readonly Mark[] = [],
  link?: Link
): Inline[] =>
  normalizeInlines(
    tokens.flatMap((token): Inline[] => {
      switch (token.type) {
        case "text":
          return token.tokens
            ? inlinesOf(token.tokens, marks, link)
            : [
                textRun(
                  unescapeHtml(token.text ?? "").replace(/\n/g, " "),
                  marks,
                  link
                ),
              ];
        case "escape":
          return [textRun(unescapeHtml(token.text ?? ""), marks, link)];
        case "codespan":
          return [
            textRun(
              unescapeHtml(token.text ?? ""),
              withMark(marks, "code"),
              link
            ),
          ];
        case "strong":
          return inlinesOf(token.tokens, withMark(marks, "bold"), link);
        case "em":
          return inlinesOf(token.tokens, withMark(marks, "italic"), link);
        case "del":
          return inlinesOf(token.tokens, withMark(marks, "strike"), link);
        case "link":
          return inlinesOf(token.tokens, marks, linkOf(token));
        case "image":
          return [
            {
              alt: unescapeHtml(token.text ?? ""),
              kind: "image",
              ...(link && { link }),
              src: token.href ?? "",
              ...(token.title && { title: unescapeHtml(token.title) }),
            },
          ];
        case "br":
          return [{ kind: "break" }];
        case "html":
          return [{ html: token.text ?? "", kind: "html" }];
        default:
          return token.text
            ? [textRun(unescapeHtml(token.text), marks, link)]
            : [];
      }
    })
  );

const alignmentOf = (align: null | string): Alignment =>
  align === "left" || align === "center" || align === "right" ? align : "none";

const levelOf = (depth?: number): HeadingLevel =>
  Math.min(6, Math.max(1, depth ?? 1)) as HeadingLevel;

const atLeastOne = (blocks: Block[]): Block[] =>
  blocks.length === 0 ? [emptyParagraph()] : blocks;

const blocksOf = (tokens: MarkedToken[] = []): Block[] =>
  tokens.flatMap((token): Block[] => {
    switch (token.type) {
      case "heading":
        return [
          {
            inlines: inlinesOf(token.tokens),
            kind: "heading",
            level: levelOf(token.depth),
          },
        ];
      case "paragraph":
      case "text":
        return [
          {
            inlines: token.tokens
              ? inlinesOf(token.tokens)
              : inlinesOf([{ text: token.text, type: "text" }]),
            kind: "paragraph",
          },
        ];
      case "list":
        return [
          {
            items: (token.items ?? []).map((item) => ({
              blocks: atLeastOne(blocksOf(item.tokens)),
              ...(item.task && { checked: Boolean(item.checked) }),
            })),
            kind: "list",
            loose: Boolean(token.loose),
            ordered: Boolean(token.ordered),
            start:
              typeof token.start === "number" && token.start >= 0
                ? token.start
                : 1,
          },
        ];
      case "blockquote":
        return [{ blocks: atLeastOne(blocksOf(token.tokens)), kind: "quote" }];
      case "code":
        return [
          {
            kind: "code",
            language: (token.lang ?? "").trim().split(/\s+/)[0] ?? "",
            text: token.text ?? "",
          },
        ];
      case "table":
        return [
          {
            align: (token.align ?? []).map(alignmentOf),
            header: (token.header ?? []).map((cell) => inlinesOf(cell.tokens)),
            kind: "table",
            rows: (token.rows ?? []).map((row) =>
              row.map((cell) => inlinesOf(cell.tokens))
            ),
          },
        ];
      case "hr":
        return [{ kind: "rule" }];
      case "html":
        return [{ html: (token.text ?? "").replace(/\s+$/, ""), kind: "html" }];
      case "space":
      case "def":
        return [];
      default:
        return token.text
          ? [
              {
                inlines: [textRun(unescapeHtml(token.text))],
                kind: "paragraph",
              },
            ]
          : [];
    }
  });

export const parsePage = (markdown: string): Page => ({
  blocks: atLeastOne(blocksOf(lexer()(markdown.replace(/\r\n?/g, "\n")))),
});

const ESCAPED = String.raw`\$&`;

const escapeText = (text: string, inCell: boolean): string =>
  text
    .replace(/[\\`*[\]~]/g, ESCAPED)
    .replace(/(^|[^\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, (match) =>
      match.replace("_", String.raw`\_`)
    )
    .replace(/<(?=[!/?a-z])/gi, String.raw`\<`)
    .replace(ENTITY, ESCAPED)
    .replace(/\|/g, inCell ? String.raw`\|` : "|");

const escapeHref = (href: string): string => {
  const escaped = href.replace(/[()\\<>]/g, ESCAPED);

  return /\s/.test(href) || href === "" ? `<${escaped}>` : escaped;
};

const titleText = (title?: string): string =>
  title === undefined ? "" : ` "${title.replace(/["\\]/g, ESCAPED)}"`;

const markedText = (run: TextRun, inCell: boolean): string => {
  const fromStart = run.text.trimStart();
  const leading = run.text.slice(0, run.text.length - fromStart.length);
  const inner = fromStart.trimEnd();
  const trailing = fromStart.slice(inner.length);

  if (inner === "") return escapeText(run.text, inCell);

  let text: string;

  if (run.marks.includes("code")) {
    const longest = Math.max(
      0,
      ...[...inner.matchAll(/`+/g)].map(([ticks]) => ticks.length)
    );
    const fence = "`".repeat(longest + 1);
    const padded = /^`|`$/.test(inner) ? ` ${inner} ` : inner;

    text = `${fence}${padded.replace(/\|/g, inCell ? String.raw`\|` : "|")}${fence}`;
  } else {
    text = escapeText(inner, inCell);
  }

  if (run.marks.includes("strike")) text = `~~${text}~~`;
  if (run.marks.includes("italic")) text = `*${text}*`;
  if (run.marks.includes("bold")) text = `**${text}**`;

  return `${leading}${text}${trailing}`;
};

const imageText = (image: ImageRun, inCell: boolean): string =>
  `![${escapeText(image.alt, inCell)}](${escapeHref(image.src)}${titleText(image.title)})`;

const inlineText = (inline: Inline, inCell: boolean): string => {
  switch (inline.kind) {
    case "text":
      return markedText(inline, inCell);
    case "image":
      return imageText(inline, inCell);
    case "break":
      return inCell ? "<br>" : "\\\n";
    default:
      return inline.html;
  }
};

export const serializeInlines = (
  inlines: readonly Inline[],
  inCell = false
): string => {
  let text = "";
  let at = 0;

  while (at < inlines.length) {
    const inline = inlines[at];
    const link =
      inline.kind === "text" || inline.kind === "image"
        ? inline.link
        : undefined;

    if (link) {
      let inner = "";

      while (at < inlines.length) {
        const next = inlines[at];

        if (
          (next.kind !== "text" && next.kind !== "image") ||
          !sameLink(next.link, link)
        ) {
          break;
        }

        inner += inlineText(next, inCell);
        at += 1;
      }

      text += `[${inner}](${escapeHref(link.href)}${titleText(link.title)})`;
    } else {
      text += inlineText(inline, inCell);
      at += 1;
    }
  }

  return text;
};

const paragraphText = (inlines: readonly Inline[]): string =>
  serializeInlines(inlines)
    .split("\n")
    .map((line) => {
      const trimmed = line.replace(/^[\t ]+/, "");
      const numbered = /^(\d{1,9})[).]/.exec(trimmed);

      if (numbered) {
        return `${numbered[1]}\\${trimmed.slice(numbered[1].length)}`;
      }

      return LINE_START.test(trimmed) ? `\\${trimmed}` : trimmed;
    })
    .join("\n");

const headingText = (heading: HeadingBlock): string => {
  const text = serializeInlines(
    heading.inlines.map((inline) =>
      inline.kind === "break" ? textRun(" ") : inline
    )
  )
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|\s)#+$/, (match) => match.replace("#", String.raw`\#`));

  return `${"#".repeat(heading.level)} ${text}`.trimEnd();
};

const indent = (text: string, width: number): string =>
  text
    .split("\n")
    .map((line, index) =>
      index === 0 ? line : line === "" ? "" : `${" ".repeat(width)}${line}`
    )
    .join("\n");

const tightItem = ({ blocks }: ListItem): boolean =>
  blocks.length <= 1 || (blocks.length === 2 && blocks[1].kind === "list");

type Serializer = (block: Block) => string;

const blocksText = (blocks: readonly Block[], serialize: Serializer): string =>
  blocks
    .map(serialize)
    .filter((text) => text !== "")
    .join("\n\n");

const listText = (list: ListBlock, serialize: Serializer): string => {
  const loose = list.loose || !list.items.every(tightItem);

  return list.items
    .map((item, index) => {
      const marker = list.ordered ? `${list.start + index}. ` : "- ";
      const box =
        item.checked === undefined ? "" : item.checked ? "[x] " : "[ ] ";
      const body = item.blocks
        .map((block, at) => {
          const text = serialize(block);

          return at > 0 && block.kind === "list" && !loose
            ? `\n${text}`
            : at > 0
              ? `\n\n${text}`
              : text;
        })
        .join("");

      return `${marker}${box}${indent(body, marker.length)}`.trimEnd();
    })
    .join(loose ? "\n\n" : "\n");
};

const quoteText = (quote: QuoteBlock, serialize: Serializer): string =>
  blocksText(quote.blocks, serialize)
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");

const codeText = ({ language, text }: CodeBlock): string => {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length)
  );
  const fence = "`".repeat(longest + 1);

  return `${fence}${language}\n${text}\n${fence}`;
};

const DELIMITERS: Readonly<Record<Alignment, string>> = {
  center: ":-:",
  left: ":--",
  none: "---",
  right: "--:",
};

const rowText = (cells: readonly Inline[][], width: number): string =>
  `| ${Array.from({ length: width }, (_, index) =>
    serializeInlines(cells[index] ?? [], true).replace(/\n/g, " ")
  ).join(" | ")} |`;

const tableText = (table: TableBlock): string => {
  const width = Math.max(
    1,
    table.header.length,
    ...table.rows.map((row) => row.length)
  );
  const delimiters = Array.from(
    { length: width },
    (_, index) => DELIMITERS[table.align[index] ?? "none"]
  );

  return [
    rowText(table.header, width),
    `|${delimiters.join("|")}|`,
    ...table.rows.map((row) => rowText(row, width)),
  ].join("\n");
};

export const serializeBlock = (block: Block): string => {
  switch (block.kind) {
    case "heading":
      return headingText(block);
    case "paragraph":
      return paragraphText(block.inlines);
    case "list":
      return listText(block, serializeBlock);
    case "quote":
      return quoteText(block, serializeBlock);
    case "code":
      return codeText(block);
    case "table":
      return tableText(block);
    case "rule":
      return "---";
    default:
      return block.html;
  }
};

export const serializePage = (page: Page): string => {
  const text = blocksText(page.blocks, serializeBlock);

  return text === "" ? "" : `${text}\n`;
};

export const plainText = (inlines: readonly Inline[]): string =>
  inlines
    .map((inline) =>
      inline.kind === "text" ? inline.text : inline.kind === "break" ? " " : ""
    )
    .join("");

export const firstHeading = (
  blocks: readonly Block[]
): HeadingBlock | undefined => {
  for (const block of blocks) {
    if (block.kind === "heading") return block;

    const inner =
      block.kind === "quote"
        ? firstHeading(block.blocks)
        : block.kind === "list"
          ? firstHeading(block.items.flatMap((item) => item.blocks))
          : undefined;

    if (inner) return inner;
  }

  return undefined;
};

export const pageTitle = (page: Page): string => {
  const heading = firstHeading(page.blocks);

  return heading
    ? displayText(
        plainText(heading.inlines).replace(/\s+/g, " "),
        MAX_TITLE_LENGTH
      )
    : "";
};


export type PageVersion = {
  address: string;
  published: string;
};

export type PageRecord = {
  id?: string;
  lasting?: string;
  published?: string;
  versions: PageVersion[];
};

export const RECORD_MARK = "site-maker";
const RECORD_AT_END =
  /\n*[\t ]*<!--[\t ]*(?:page|site)-maker[\t ]+(\{.*\})[\t ]*-->\s*$/s;

const isRecordObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isIsoTime = (value: unknown): value is string =>
  typeof value === "string" &&
  ISO_TIME.test(value) &&
  Number.isFinite(Date.parse(value));

export const pageRecordOf = (value: unknown): PageRecord | undefined => {
  if (!isRecordObject(value)) return undefined;

  const versions = Array.isArray(value.versions)
    ? value.versions.flatMap((version: unknown): PageVersion[] =>
        isRecordObject(version) &&
        typeof version.address === "string" &&
        HEX_64.test(version.address) &&
        isIsoTime(version.published)
          ? [{ address: version.address, published: version.published }]
          : []
      )
    : [];

  return {
    ...(typeof value.id === "string" &&
      POINTER_ID.test(value.id) && { id: value.id }),
    ...(typeof value.lasting === "string" &&
      HEX_64.test(value.lasting) && { lasting: value.lasting }),
    ...(isIsoTime(value.published) && { published: value.published }),
    versions: versions.slice(-MAX_VERSIONS),
  };
};

export const hasRecord = (record?: PageRecord): record is PageRecord =>
  Boolean(
    record &&
    (record.id ||
      record.lasting ||
      record.published ||
      record.versions.length > 0)
  );

export const splitRecord = (
  markdown: string
): { body: string; record?: PageRecord } => {
  const text = markdown.replace(/\r\n?/g, "\n");
  const match = RECORD_AT_END.exec(text);

  if (!match) return { body: text };

  let record: PageRecord | undefined;

  try {
    record = pageRecordOf(JSON.parse(match[1]));
  } catch {
    record = undefined;
  }

  return { body: text.slice(0, match.index), record };
};

export const recordComment = (record: PageRecord): string =>
  `<!-- ${RECORD_MARK} ${JSON.stringify({
    ...(record.id && { id: record.id }),
    ...(record.lasting && { lasting: record.lasting }),
    ...(record.published && { published: record.published }),
    versions: record.versions,
  })} -->`;

export const nextRecord = (
  record: PageRecord | undefined,
  previous: string | undefined,
  now: string,
  lasting?: { address: string; id: string }
): PageRecord => {
  const versions = [...(record?.versions ?? [])];

  if (previous && record?.published && versions.at(-1)?.address !== previous) {
    versions.push({ address: previous, published: record.published });
  }

  return {
    ...(lasting
      ? { id: lasting.id, lasting: lasting.address }
      : {
          ...(record?.id && { id: record.id }),
          ...(record?.lasting && { lasting: record.lasting }),
        }),
    published: now,
    versions,
  };
};

export const joinRecord = (body: string, record?: PageRecord): string => {
  const text = body.replace(/\s+$/, "");

  if (!hasRecord(record)) return text === "" ? "" : `${text}\n`;

  return `${text === "" ? "" : `${text}\n\n`}${recordComment(record)}\n`;
};
