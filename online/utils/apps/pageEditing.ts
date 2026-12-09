import {
  type Block,
  type CodeBlock,
  emptyParagraph,
  type HeadingLevel,
  type ImageRun,
  type Inline,
  type Link,
  type ListBlock,
  type ListItem,
  type Mark,
  normalizeInlines,
  type Page,
  type ParagraphBlock,
  plainText,
  type QuoteBlock,
  sameLink,
  serializeBlock,
  type TableBlock,
  textRun,
  withMark,
} from "utils/apps/pageModel";


export type Path = readonly number[];

export type Point = { offset: number; path: Path };

export type Range = { end: Point; start: Point };

export type Container =
  | { inlines: readonly Inline[]; kind: "inlines"; path: Path }
  | { kind: "text"; path: Path; text: string };

export type BlockKind =
  | { kind: "cell" }
  | { kind: "code" }
  | { kind: "heading"; level: HeadingLevel }
  | { kind: "html" }
  | { kind: "paragraph" };

export type Edit = { page: Page; range: Range };

type Located =
  | { block: Block; kind: "block" }
  | { col: number; kind: "cell"; row: number; table: TableBlock };

const WORD = /[\p{L}\p{M}\p{N}]/u;

const atLeastOne = (blocks: Block[]): Block[] =>
  blocks.length === 0 ? [emptyParagraph()] : blocks;

export const samePath = (one: Path, other: Path): boolean =>
  one.length === other.length && one.every((index, at) => index === other[at]);

export const comparePaths = (one: Path, other: Path): number => {
  for (let at = 0; at < Math.min(one.length, other.length); at += 1) {
    if (one[at] !== other[at]) return one[at] - other[at];
  }

  return one.length - other.length;
};

const comparePoints = (one: Point, other: Point): number =>
  comparePaths(one.path, other.path) || one.offset - other.offset;

export const rangeOf = (anchor: Point, focus: Point): Range =>
  comparePoints(anchor, focus) <= 0
    ? { end: focus, start: anchor }
    : { end: anchor, start: focus };

export const caretAt = (path: Path, offset = 0): Range => ({
  end: { offset, path },
  start: { offset, path },
});

export const isCaret = ({ end, start }: Range): boolean =>
  comparePoints(start, end) === 0;

export const unitsOf = (inline: Inline): number =>
  inline.kind === "text" ? inline.text.length : 1;

export const lengthOf = (inlines: readonly Inline[]): number =>
  inlines.reduce((total, inline) => total + unitsOf(inline), 0);

export const splitAt = (
  inlines: readonly Inline[],
  offset: number
): [Inline[], Inline[]] => {
  const before: Inline[] = [];
  const after: Inline[] = [];
  let at = 0;

  inlines.forEach((inline) => {
    const units = unitsOf(inline);

    if (at + units <= offset) {
      before.push(inline);
    } else if (at >= offset) {
      after.push(inline);
    } else if (inline.kind === "text") {
      before.push({ ...inline, text: inline.text.slice(0, offset - at) });
      after.push({ ...inline, text: inline.text.slice(offset - at) });
    }

    at += units;
  });

  return [before, after];
};

const mapBetween = (
  inlines: readonly Inline[],
  from: number,
  to: number,
  change: (part: Inline[]) => Inline[]
): Inline[] => {
  const [before, rest] = splitAt(inlines, from);
  const [part, after] = splitAt(rest, to - from);

  return normalizeInlines([...before, ...change(part), ...after]);
};

export const locate = (page: Page, path: Path): Located | undefined => {
  let blocks: readonly Block[] = page.blocks;
  let at = 0;

  while (at < path.length) {
    const block = blocks[path[at]];

    if (!block) return undefined;
    if (at === path.length - 1) return { block, kind: "block" };

    if (block.kind === "list") {
      const item = block.items[path[at + 1]];

      if (!item || at + 2 >= path.length) return undefined;
      blocks = item.blocks;
      at += 2;
    } else if (block.kind === "quote") {
      blocks = block.blocks;
      at += 1;
    } else if (block.kind === "table") {
      if (at + 3 !== path.length) return undefined;

      const [row, col] = [path[at + 1], path[at + 2]];
      const cell = row === 0 ? block.header[col] : block.rows[row - 1]?.[col];

      return cell ? { col, kind: "cell", row, table: block } : undefined;
    } else {
      return undefined;
    }
  }

  return undefined;
};

export const blockAt = (page: Page, path: Path): Block | undefined => {
  const found = locate(page, path);

  return found?.kind === "block" ? found.block : undefined;
};

export const containerAt = (page: Page, path: Path): Container | undefined => {
  const found = locate(page, path);

  if (!found) return undefined;
  if (found.kind === "cell") {
    const cell =
      found.row === 0
        ? found.table.header[found.col]
        : found.table.rows[found.row - 1][found.col];

    return { inlines: cell, kind: "inlines", path };
  }

  const { block } = found;

  switch (block.kind) {
    case "heading":
    case "paragraph":
      return { inlines: block.inlines, kind: "inlines", path };
    case "code":
      return { kind: "text", path, text: block.text };
    case "html":
      return { kind: "text", path, text: block.html };
    default:
      return undefined;
  }
};

const containersIn = (blocks: readonly Block[], at: Path): Container[] =>
  blocks.flatMap((block, index): Container[] => {
    const path = [...at, index];

    switch (block.kind) {
      case "heading":
      case "paragraph":
        return [{ inlines: block.inlines, kind: "inlines", path }];
      case "code":
        return [{ kind: "text", path, text: block.text }];
      case "html":
        return [{ kind: "text", path, text: block.html }];
      case "list":
        return block.items.flatMap((item, itemIndex) =>
          containersIn(item.blocks, [...path, itemIndex])
        );
      case "quote":
        return containersIn(block.blocks, path);
      case "table":
        return [block.header, ...block.rows].flatMap((row, rowIndex) =>
          row.map((cell, col): Container => ({
            inlines: cell,
            kind: "inlines",
            path: [...path, rowIndex, col],
          }))
        );
      default:
        return [];
    }
  });

export const containersOf = (page: Page): Container[] =>
  containersIn(page.blocks, []);

const coveredBy = (page: Page, range: Range): Container[] =>
  containersOf(page).filter(
    ({ path }) =>
      comparePaths(path, range.start.path) >= 0 &&
      comparePaths(path, range.end.path) <= 0
  );

export const containerFrom = (page: Page, path: Path): Container | undefined =>
  containersOf(page).find(
    (container) => comparePaths(container.path, path) >= 0
  );

export const containerUpTo = (page: Page, path: Path): Container | undefined =>
  containersOf(page)
    .reverse()
    .find((container) => comparePaths(container.path, path) <= 0);

export const endOf = (container: Container): Point => ({
  offset:
    container.kind === "inlines"
      ? lengthOf(container.inlines)
      : container.text.length,
  path: container.path,
});

const replaceBlocks = (
  blocks: readonly Block[],
  index: number,
  count: number,
  replacement: readonly Block[]
): Block[] => [
  ...blocks.slice(0, index),
  ...replacement,
  ...blocks.slice(index + count),
];

const updateBlockAt = (
  blocks: readonly Block[],
  path: Path,
  change: (block: Block) => Block[]
): Block[] => {
  const [index, ...rest] = path;
  const block = blocks[index];

  if (!block) return [...blocks];
  if (rest.length === 0) return replaceBlocks(blocks, index, 1, change(block));

  let replaced: Block;

  if (block.kind === "list") {
    const [itemIndex, ...inner] = rest;

    replaced = {
      ...block,
      items: block.items.map((item, at) =>
        at === itemIndex
          ? {
              ...item,
              blocks: atLeastOne(updateBlockAt(item.blocks, inner, change)),
            }
          : item
      ),
    };
  } else if (block.kind === "quote") {
    replaced = {
      ...block,
      blocks: atLeastOne(updateBlockAt(block.blocks, rest, change)),
    };
  } else {
    return [...blocks];
  }

  return replaceBlocks(blocks, index, 1, [replaced]);
};

const withBlocks = (page: Page, blocks: Block[]): Page => ({
  blocks: atLeastOne(blocks),
});

const updateBlock = (
  page: Page,
  path: Path,
  change: (block: Block) => Block[]
): Page => withBlocks(page, updateBlockAt(page.blocks, path, change));

const updateInlines = (
  page: Page,
  path: Path,
  change: (inlines: readonly Inline[]) => Inline[]
): Page => {
  const found = locate(page, path);

  if (!found) return page;
  if (found.kind === "cell") {
    const { col, row, table } = found;
    const changed: TableBlock =
      row === 0
        ? {
            ...table,
            header: table.header.map((cell, at) =>
              at === col ? normalizeInlines(change(cell)) : cell
            ),
          }
        : {
            ...table,
            rows: table.rows.map((cells, rowIndex) =>
              rowIndex === row - 1
                ? cells.map((cell, at) =>
                    at === col ? normalizeInlines(change(cell)) : cell
                  )
                : cells
            ),
          };

    return updateBlock(page, path.slice(0, -2), () => [changed]);
  }

  return updateBlock(page, path, (block) =>
    block.kind === "heading" || block.kind === "paragraph"
      ? [{ ...block, inlines: normalizeInlines(change(block.inlines)) }]
      : [block]
  );
};

const updateText = (
  page: Page,
  path: Path,
  change: (text: string) => string
): Page =>
  updateBlock(page, path, (block) =>
    block.kind === "code"
      ? [{ ...block, text: change(block.text) }]
      : block.kind === "html"
        ? [{ ...block, html: change(block.html) }]
        : [block]
  );

const coveredPart = (container: Container, range: Range): [number, number] => {
  const length =
    container.kind === "inlines"
      ? lengthOf(container.inlines)
      : container.text.length;

  return [
    samePath(container.path, range.start.path) ? range.start.offset : 0,
    samePath(container.path, range.end.path) ? range.end.offset : length,
  ];
};

const textRunsIn = (
  container: Container,
  from: number,
  to: number
): Extract<Inline, { kind: "text" }>[] => {
  if (container.kind !== "inlines") return [];

  const [, rest] = splitAt(container.inlines, from);
  const [part] = splitAt(rest, to - from);

  return part.filter((inline) => inline.kind === "text");
};

const wordAround = (page: Page, point: Point): Range | undefined => {
  const container = containerAt(page, point.path);

  if (container?.kind !== "inlines") return undefined;

  const units = container.inlines
    .map((inline) =>
      inline.kind === "text" ? inline.text : " ".repeat(unitsOf(inline))
    )
    .join("");
  let from = point.offset;
  let to = point.offset;

  while (from > 0 && WORD.test(units.charAt(from - 1))) from -= 1;
  while (to < units.length && WORD.test(units.charAt(to))) to += 1;

  return from === to
    ? undefined
    : {
        end: { offset: to, path: point.path },
        start: { offset: from, path: point.path },
      };
};

export const marksAt = (page: Page, point: Point): readonly Mark[] => {
  const container = containerAt(page, point.path);

  if (container?.kind !== "inlines") return [];

  let at = 0;

  for (const inline of container.inlines) {
    const units = unitsOf(inline);

    if (
      inline.kind === "text" &&
      ((point.offset > at && point.offset <= at + units) ||
        (point.offset === 0 && at === 0))
    ) {
      return inline.marks;
    }

    at += units;
  }

  return [];
};

export const linkAt = (
  page: Page,
  point: Point
): { link: Link; range: Range } | undefined => {
  const container = containerAt(page, point.path);

  if (container?.kind !== "inlines") return undefined;

  let at = 0;
  let found: { from: number; link: Link; to: number } | undefined;

  for (const inline of container.inlines) {
    const units = unitsOf(inline);
    const link =
      inline.kind === "text" || inline.kind === "image"
        ? inline.link
        : undefined;

    if (
      link &&
      point.offset >= at &&
      point.offset <= at + units &&
      (point.offset > at || point.offset === 0 || !found)
    ) {
      found = { from: at, link, to: at + units };
      break;
    }

    at += units;
  }

  if (!found) return undefined;

  at = 0;
  let { from, to } = found;

  for (const inline of container.inlines) {
    const units = unitsOf(inline);
    const link =
      inline.kind === "text" || inline.kind === "image"
        ? inline.link
        : undefined;

    if (link && sameLink(link, found.link)) {
      if (at + units >= from && at <= from) from = Math.min(from, at);
      if (at <= to && at + units >= to) to = Math.max(to, at + units);
    }

    at += units;
  }

  return {
    link: found.link,
    range: {
      end: { offset: to, path: point.path },
      start: { offset: from, path: point.path },
    },
  };
};

export const blockKindAt = (
  page: Page,
  point: Point
): BlockKind | undefined => {
  const found = locate(page, point.path);

  if (!found) return undefined;
  if (found.kind === "cell") return { kind: "cell" };

  switch (found.block.kind) {
    case "heading":
      return { kind: "heading", level: found.block.level };
    case "paragraph":
      return { kind: "paragraph" };
    case "code":
      return { kind: "code" };
    case "html":
      return { kind: "html" };
    default:
      return undefined;
  }
};

export const toggleMark = (page: Page, range: Range, mark: Mark): Edit => {
  const target = isCaret(range) ? wordAround(page, range.start) : range;

  if (!target) return { page, range };

  const covered = coveredBy(page, target).filter(
    (container) => container.kind === "inlines"
  );
  const runs = covered.flatMap((container) =>
    textRunsIn(container, ...coveredPart(container, target))
  );

  if (runs.length === 0) return { page, range };

  const active = runs.every((run) => run.marks.includes(mark));
  const changed = covered.reduce(
    (current, container) =>
      updateInlines(current, container.path, (inlines) =>
        mapBetween(inlines, ...coveredPart(container, target), (part) =>
          part.map((inline) =>
            inline.kind === "text"
              ? {
                  ...inline,
                  marks: active
                    ? inline.marks.filter((each) => each !== mark)
                    : withMark(inline.marks, mark),
                }
              : inline
          )
        )
      ),
    page
  );

  return { page: changed, range: isCaret(range) ? range : target };
};

export const setBlockKind = (
  page: Page,
  range: Range,
  kind: { kind: "heading"; level: HeadingLevel } | { kind: "paragraph" }
): Edit => ({
  page: coveredBy(page, range).reduce(
    (current, container) =>
      updateBlock(current, container.path, (block) =>
        block.kind === "heading" || block.kind === "paragraph"
          ? [
              kind.kind === "heading"
                ? { inlines: block.inlines, kind: "heading", level: kind.level }
                : { inlines: block.inlines, kind: "paragraph" },
            ]
          : [block]
      ),
    page
  ),
  range,
});

const spanOf = (range: Range): [number, number] => [
  range.start.path[0],
  range.end.path[0] + 1,
];

const movePoint = (
  point: Point,
  from: number,
  to: number,
  move: (path: Path) => Path,
  shift: number
): Point =>
  point.path[0] >= from && point.path[0] < to
    ? { offset: point.offset, path: move(point.path) }
    : point.path[0] >= to
      ? {
          offset: point.offset,
          path: [point.path[0] + shift, ...point.path.slice(1)],
        }
      : point;

const moveRange = (
  range: Range,
  from: number,
  to: number,
  move: (path: Path) => Path,
  shift: number
): Range => ({
  end: movePoint(range.end, from, to, move, shift),
  start: movePoint(range.start, from, to, move, shift),
});

const itemsOfBlock = (block: Block): ListItem[] =>
  block.kind === "list" ? block.items : [{ blocks: [block] }];

export const toggleList = (
  page: Page,
  range: Range,
  ordered: boolean
): Edit => {
  const [from, to] = spanOf(range);
  const span = page.blocks.slice(from, to);

  if (span.length === 0) return { page, range };

  if (
    span.every((block) => block.kind === "list" && block.ordered === ordered)
  ) {
    const lists = span as ListBlock[];
    const flattened = lists.flatMap((list) =>
      list.items.flatMap((item) => item.blocks)
    );
    const move = (path: Path): Path => {
      const list = page.blocks[path[0]] as ListBlock;
      const before = lists
        .slice(0, path[0] - from)
        .reduce(
          (total, each) =>
            total +
            each.items.reduce((sum, item) => sum + item.blocks.length, 0),
          0
        );
      const within = list.items
        .slice(0, path[1])
        .reduce((sum, item) => sum + item.blocks.length, 0);

      return [from + before + within + (path[2] ?? 0), ...path.slice(3)];
    };

    return {
      page: withBlocks(
        page,
        replaceBlocks(page.blocks, from, span.length, flattened)
      ),
      range: moveRange(range, from, to, move, flattened.length - span.length),
    };
  }

  if (span.every((block) => block.kind === "list")) {
    return {
      page: withBlocks(
        page,
        replaceBlocks(
          page.blocks,
          from,
          span.length,
          span.map((block) => ({ ...block, ordered }))
        )
      ),
      range,
    };
  }

  const items = span.flatMap(itemsOfBlock);
  const list: ListBlock = {
    items,
    kind: "list",
    loose: false,
    ordered,
    start: 1,
  };
  const move = (path: Path): Path => {
    const block = page.blocks[path[0]];
    const before = span
      .slice(0, path[0] - from)
      .reduce((total, each) => total + itemsOfBlock(each).length, 0);

    return block.kind === "list"
      ? [from, before + path[1], ...path.slice(2)]
      : [from, before, 0, ...path.slice(1)];
  };

  return {
    page: withBlocks(
      page,
      replaceBlocks(page.blocks, from, span.length, [list])
    ),
    range: moveRange(range, from, to, move, 1 - span.length),
  };
};

export const toggleQuote = (page: Page, range: Range): Edit => {
  const [from, to] = spanOf(range);
  const span = page.blocks.slice(from, to);

  if (span.length === 0) return { page, range };

  if (span.every((block) => block.kind === "quote")) {
    const quotes = span;
    const flattened = quotes.flatMap((quote) => quote.blocks);
    const move = (path: Path): Path => {
      const before = quotes
        .slice(0, path[0] - from)
        .reduce((total, each) => total + each.blocks.length, 0);

      return [from + before + (path[1] ?? 0), ...path.slice(2)];
    };

    return {
      page: withBlocks(
        page,
        replaceBlocks(page.blocks, from, span.length, flattened)
      ),
      range: moveRange(range, from, to, move, flattened.length - span.length),
    };
  }

  const quote: QuoteBlock = { blocks: span, kind: "quote" };

  return {
    page: withBlocks(
      page,
      replaceBlocks(page.blocks, from, span.length, [quote])
    ),
    range: moveRange(
      range,
      from,
      to,
      (path) => [from, path[0] - from, ...path.slice(1)],
      1 - span.length
    ),
  };
};

const linesOf = (block: Block): string => {
  switch (block.kind) {
    case "heading":
    case "paragraph":
      return plainText(block.inlines);
    case "code":
      return block.text;
    case "list":
      return block.items
        .map((item) => item.blocks.map(linesOf).join("\n"))
        .join("\n");
    case "quote":
      return block.blocks.map(linesOf).join("\n");
    default:
      return serializeBlock(block);
  }
};

export const toggleCodeBlock = (page: Page, range: Range): Edit => {
  const [from, to] = spanOf(range);
  const first = page.blocks[from];

  if (!first) return { page, range };

  if (first.kind === "code" && isCaret(range)) {
    const paragraphs: ParagraphBlock[] = first.text.split("\n").map((line) => ({
      inlines: line === "" ? [] : [textRun(line)],
      kind: "paragraph",
    }));

    return {
      page: withBlocks(page, replaceBlocks(page.blocks, from, 1, paragraphs)),
      range: caretAt([from]),
    };
  }

  const code: CodeBlock = {
    kind: "code",
    language: "",
    text: page.blocks.slice(from, to).map(linesOf).join("\n"),
  };

  return {
    page: withBlocks(page, replaceBlocks(page.blocks, from, to - from, [code])),
    range: caretAt([from]),
  };
};

const insertAfterTop = (page: Page, point: Point, block: Block): Edit => {
  const at = point.path[0] + 1;
  const ending = at >= page.blocks.length;
  const inserted = ending ? [block, emptyParagraph()] : [block];
  const changed = withBlocks(page, replaceBlocks(page.blocks, at, 0, inserted));
  const next = containerFrom(changed, [at + 1]);

  return {
    page: changed,
    range: next ? caretAt(next.path) : caretAt([at + 1]),
  };
};

export const insertRule = (page: Page, point: Point): Edit =>
  insertAfterTop(page, point, { kind: "rule" });

export const insertTable = (
  page: Page,
  point: Point,
  columns: number,
  rows: number
): Edit => {
  const width = Math.max(1, Math.min(20, Math.round(columns)));
  const height = Math.max(0, Math.min(100, Math.round(rows)));
  const cells = (): Inline[][] => Array.from({ length: width }, () => []);
  const table: TableBlock = {
    align: Array.from({ length: width }, () => "none"),
    header: cells(),
    kind: "table",
    rows: Array.from({ length: height }, cells),
  };
  const at = point.path[0] + 1;
  const ending = at >= page.blocks.length;

  return {
    page: withBlocks(
      page,
      replaceBlocks(
        page.blocks,
        at,
        0,
        ending ? [table, emptyParagraph()] : [table]
      )
    ),
    range: caretAt([at, 0, 0]),
  };
};

export const insertImage = (
  page: Page,
  point: Point,
  image: ImageRun
): Edit => {
  const container = containerAt(page, point.path);

  if (!container) return { page, range: caretAt(point.path, point.offset) };

  if (container.kind === "text") {
    const path = [
      ...point.path.slice(0, -1),
      point.path[point.path.length - 1] + 1,
    ];

    return {
      page: updateBlock(page, point.path, (block) => [
        block,
        { inlines: [image], kind: "paragraph" },
      ]),
      range: caretAt(path, 1),
    };
  }

  return {
    page: updateInlines(page, point.path, (inlines) => {
      const [before, after] = splitAt(inlines, point.offset);

      return [...before, image, ...after];
    }),
    range: caretAt(point.path, point.offset + 1),
  };
};

export const setLink = (
  page: Page,
  range: Range,
  link: Link | undefined,
  text?: string
): Edit => {
  if (isCaret(range)) {
    if (!link || !text) return { page, range };

    const marks = marksAt(page, range.start);

    return {
      page: updateInlines(page, range.start.path, (inlines) => {
        const [before, after] = splitAt(inlines, range.start.offset);

        return [...before, textRun(text, marks, link), ...after];
      }),
      range: caretAt(range.start.path, range.start.offset + text.length),
    };
  }

  return {
    page: coveredBy(page, range)
      .filter((container) => container.kind === "inlines")
      .reduce(
        (current, container) =>
          updateInlines(current, container.path, (inlines) =>
            mapBetween(inlines, ...coveredPart(container, range), (part) =>
              part.map((inline) =>
                inline.kind === "text" || inline.kind === "image"
                  ? link
                    ? { ...inline, link }
                    : (({ link: dropped, ...rest }) => rest)(inline)
                  : inline
              )
            )
          ),
        page
      ),
    range,
  };
};

const typed = (text: string, marks: readonly Mark[]): Inline[] =>
  text === "" ? [] : [textRun(text, marks)];

export const insertText = (page: Page, point: Point, text: string): Edit => {
  const container = containerAt(page, point.path);

  if (!container) return { page, range: caretAt(point.path, point.offset) };

  if (container.kind === "text") {
    return {
      page: updateText(
        page,
        point.path,
        (current) =>
          `${current.slice(0, point.offset)}${text}${current.slice(point.offset)}`
      ),
      range: caretAt(point.path, point.offset + text.length),
    };
  }

  const found = locate(page, point.path);
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const marks = marksAt(page, point);

  if (lines.length === 1 || found?.kind === "cell") {
    const joined = lines.join(" ");

    return {
      page: updateInlines(page, point.path, (inlines) => {
        const [before, after] = splitAt(inlines, point.offset);

        return [...before, ...typed(joined, marks), ...after];
      }),
      range: caretAt(point.path, point.offset + joined.length),
    };
  }

  const last = lines[lines.length - 1];
  const changed = updateBlock(page, point.path, (block) => {
    if (block.kind !== "heading" && block.kind !== "paragraph") return [block];

    const [before, after] = splitAt(block.inlines, point.offset);

    return [
      {
        ...block,
        inlines: normalizeInlines([...before, ...typed(lines[0], marks)]),
      },
      ...lines.slice(1, -1).map((line): ParagraphBlock => ({
        inlines: typed(line, marks),
        kind: "paragraph",
      })),
      {
        inlines: normalizeInlines([...typed(last, marks), ...after]),
        kind: "paragraph",
      },
    ];
  });
  const path = [
    ...point.path.slice(0, -1),
    point.path[point.path.length - 1] + lines.length - 1,
  ];

  return { page: changed, range: caretAt(path, last.length) };
};

export const insertBreak = (page: Page, point: Point): Edit => {
  const container = containerAt(page, point.path);

  if (container?.kind === "text") return insertText(page, point, "\n");
  if (!container) return { page, range: caretAt(point.path, point.offset) };

  return {
    page: updateInlines(page, point.path, (inlines) => {
      const [before, after] = splitAt(inlines, point.offset);

      return [...before, { kind: "break" }, ...after];
    }),
    range: caretAt(point.path, point.offset + 1),
  };
};

const itemOf = (
  page: Page,
  path: Path
): { itemIndex: number; list: ListBlock; listPath: Path } | undefined => {
  if (path.length < 3) return undefined;

  const listPath = path.slice(0, -2);
  const list = blockAt(page, listPath);

  return list?.kind === "list"
    ? { itemIndex: path[path.length - 2], list, listPath }
    : undefined;
};

const quoteOf = (
  page: Page,
  path: Path
): { quote: QuoteBlock; quotePath: Path } | undefined => {
  if (path.length < 2) return undefined;

  const quotePath = path.slice(0, -1);
  const quote = blockAt(page, quotePath);

  return quote?.kind === "quote" ? { quote, quotePath } : undefined;
};

const listOf = (
  list: ListBlock,
  items: ListItem[],
  from: number
): ListBlock => ({
  ...list,
  items,
  start: list.start + from,
});

const liftItem = (
  page: Page,
  listPath: Path,
  list: ListBlock,
  itemIndex: number,
  blocks: Block[]
): Edit => {
  const before = list.items.slice(0, itemIndex);
  const after = list.items.slice(itemIndex + 1);
  const replacement: Block[] = [
    ...(before.length > 0 ? [listOf(list, before, 0)] : []),
    ...blocks,
    ...(after.length > 0 ? [listOf(list, after, itemIndex + 1)] : []),
  ];
  const path = [
    ...listPath.slice(0, -1),
    listPath[listPath.length - 1] + (before.length > 0 ? 1 : 0),
  ];

  return {
    page: updateBlock(page, listPath, () => replacement),
    range: caretAt(path),
  };
};

export const inListItem = (page: Page, path: Path): boolean =>
  itemOf(page, path) !== undefined;

export const indentItem = (page: Page, point: Point): Edit => {
  const same = { page, range: caretAt(point.path, point.offset) };
  const found = itemOf(page, point.path);

  if (!found || found.itemIndex === 0) return same;

  const { itemIndex, list, listPath } = found;
  const previous = list.items[itemIndex - 1];
  const moved = list.items[itemIndex];
  const last = previous.blocks.at(-1);
  const nested =
    last?.kind === "list" && last.ordered === list.ordered ? last : undefined;
  const blocks: Block[] = nested
    ? [
        ...previous.blocks.slice(0, -1),
        { ...nested, items: [...nested.items, moved] },
      ]
    : [
        ...previous.blocks,
        {
          items: [moved],
          kind: "list",
          loose: false,
          ordered: list.ordered,
          start: 1,
        },
      ];
  const items = [
    ...list.items.slice(0, itemIndex - 1),
    { ...previous, blocks },
    ...list.items.slice(itemIndex + 1),
  ];
  const path = [
    ...listPath,
    itemIndex - 1,
    blocks.length - 1,
    nested ? nested.items.length : 0,
    ...point.path.slice(listPath.length + 1),
  ];

  return {
    page: updateBlock(page, listPath, () => [{ ...list, items }]),
    range: caretAt(path, point.offset),
  };
};

export const outdentItem = (page: Page, point: Point): Edit => {
  const same = { page, range: caretAt(point.path, point.offset) };
  const found = itemOf(page, point.path);
  const parent = found && itemOf(page, found.listPath);

  if (!found || !parent) return same;

  const { itemIndex, list, listPath } = found;
  const nestedIndex = listPath[listPath.length - 1];
  const parentItem = parent.list.items[parent.itemIndex];
  const moved = list.items[itemIndex];
  const remaining = list.items.slice(0, itemIndex);
  const following = list.items.slice(itemIndex + 1);
  const parentBlocks: Block[] = [
    ...parentItem.blocks.slice(0, nestedIndex),
    ...(remaining.length > 0 ? [{ ...list, items: remaining }] : []),
    ...parentItem.blocks.slice(nestedIndex + 1),
  ];
  const lifted: ListItem =
    following.length > 0
      ? {
          ...moved,
          blocks: [...moved.blocks, { ...list, items: following, start: 1 }],
        }
      : moved;
  const items = [
    ...parent.list.items.slice(0, parent.itemIndex),
    { ...parentItem, blocks: atLeastOne(parentBlocks) },
    lifted,
    ...parent.list.items.slice(parent.itemIndex + 1),
  ];
  const path = [
    ...parent.listPath,
    parent.itemIndex + 1,
    ...point.path.slice(listPath.length + 1),
  ];

  return {
    page: updateBlock(page, parent.listPath, () => [{ ...parent.list, items }]),
    range: caretAt(path, point.offset),
  };
};

export const splitBlock = (page: Page, point: Point): Edit => {
  const container = containerAt(page, point.path);
  const found = locate(page, point.path);

  if (!container || !found) {
    return { page, range: caretAt(point.path, point.offset) };
  }
  if (container.kind === "text") return insertText(page, point, "\n");
  if (found.kind === "cell") {
    return { page, range: caretAt(point.path, point.offset) };
  }

  const { block } = found;

  if (block.kind !== "heading" && block.kind !== "paragraph") {
    return { page, range: caretAt(point.path, point.offset) };
  }

  const empty = lengthOf(block.inlines) === 0;
  const item = itemOf(page, point.path);
  const blockIndex = point.path[point.path.length - 1];

  if (item && empty && item.list.items[item.itemIndex].blocks.length === 1) {
    return liftItem(page, item.listPath, item.list, item.itemIndex, [
      emptyParagraph(),
    ]);
  }

  if (item) {
    const current = item.list.items[item.itemIndex];
    const [before, after] = splitAt(block.inlines, point.offset);
    const kept: ListItem = {
      ...current,
      blocks: [
        ...current.blocks.slice(0, blockIndex),
        { ...block, inlines: before },
      ],
    };
    const next: ListItem = {
      blocks: [
        { inlines: after, kind: "paragraph" },
        ...current.blocks.slice(blockIndex + 1),
      ],
      ...(current.checked !== undefined && { checked: false }),
    };
    const items = [
      ...item.list.items.slice(0, item.itemIndex),
      kept,
      next,
      ...item.list.items.slice(item.itemIndex + 1),
    ];

    return {
      page: updateBlock(page, item.listPath, () => [{ ...item.list, items }]),
      range: caretAt([...item.listPath, item.itemIndex + 1, 0]),
    };
  }

  const quote = quoteOf(page, point.path);

  if (
    quote &&
    empty &&
    blockIndex === quote.quote.blocks.length - 1 &&
    quote.quote.blocks.length > 1
  ) {
    const trimmed: QuoteBlock = {
      ...quote.quote,
      blocks: quote.quote.blocks.slice(0, -1),
    };
    const path = [
      ...quote.quotePath.slice(0, -1),
      quote.quotePath[quote.quotePath.length - 1] + 1,
    ];

    return {
      page: updateBlock(page, quote.quotePath, () => [
        trimmed,
        emptyParagraph(),
      ]),
      range: caretAt(path),
    };
  }

  const [before, after] = splitAt(block.inlines, point.offset);
  const nextPath = [...point.path.slice(0, -1), blockIndex + 1];
  const next = blockAt(page, nextPath);

  if (
    after.length === 0 &&
    next?.kind === "paragraph" &&
    lengthOf(next.inlines) === 0
  ) {
    return { page, range: caretAt(nextPath) };
  }

  return {
    page: updateBlock(page, point.path, () => [
      { ...block, inlines: before },
      { inlines: after, kind: "paragraph" },
    ]),
    range: caretAt(nextPath),
  };
};

const lastContainerOf = (page: Page, path: Path): Container | undefined =>
  containersOf(page)
    .reverse()
    .find(
      (container) =>
        container.path.length >= path.length &&
        samePath(container.path.slice(0, path.length), path)
    );

const joinInto = (
  page: Page,
  target: Container,
  removed: Path,
  inlines: readonly Inline[]
): Edit => {
  if (target.kind !== "inlines") {
    return { page, range: caretAt(target.path, target.text.length) };
  }

  const at = lengthOf(target.inlines);
  const joined = updateInlines(page, target.path, (current) => [
    ...current,
    ...inlines,
  ]);

  return {
    page: updateBlock(joined, removed, () => []),
    range: caretAt(target.path, at),
  };
};

export const mergeBackward = (page: Page, point: Point): Edit => {
  const same = { page, range: caretAt(point.path, point.offset) };
  const found = locate(page, point.path);
  const container = containerAt(page, point.path);

  if (!found || !container || point.offset !== 0 || found.kind === "cell") {
    return same;
  }

  const { block } = found;

  if (container.kind === "text") {
    return container.text === ""
      ? {
          page: updateBlock(page, point.path, () => [emptyParagraph()]),
          range: caretAt(point.path),
        }
      : same;
  }
  if (block.kind !== "heading" && block.kind !== "paragraph") return same;

  const blockIndex = point.path[point.path.length - 1];
  const item = itemOf(page, point.path);

  if (item && blockIndex === 0) {
    return liftItem(
      page,
      item.listPath,
      item.list,
      item.itemIndex,
      item.list.items[item.itemIndex].blocks
    );
  }

  const quote = quoteOf(page, point.path);

  if (quote && blockIndex === 0) {
    const rest = quote.quote.blocks.slice(1);

    return {
      page: updateBlock(page, quote.quotePath, () => [
        block,
        ...(rest.length > 0 ? [{ ...quote.quote, blocks: rest }] : []),
      ]),
      range: caretAt(quote.quotePath),
    };
  }

  if (blockIndex === 0) {
    return block.kind === "heading"
      ? {
          page: updateBlock(page, point.path, () => [
            { inlines: block.inlines, kind: "paragraph" },
          ]),
          range: caretAt(point.path),
        }
      : same;
  }

  const previousPath = [...point.path.slice(0, -1), blockIndex - 1];
  const previous = blockAt(page, previousPath);

  if (!previous) return same;
  if (previous.kind === "rule") {
    return {
      page: updateBlock(page, previousPath, () => []),
      range: caretAt(previousPath),
    };
  }

  const target = lastContainerOf(page, previousPath);

  if (!target) return same;
  if (target.kind === "text" || previous.kind === "table") {
    const end = endOf(target);

    return { page, range: caretAt(end.path, end.offset) };
  }

  return joinInto(page, target, point.path, block.inlines);
};

export const mergeForward = (page: Page, point: Point): Edit => {
  const same = { page, range: caretAt(point.path, point.offset) };
  const found = locate(page, point.path);
  const container = containerAt(page, point.path);

  if (
    !found ||
    container?.kind !== "inlines" ||
    found.kind === "cell" ||
    (found.block.kind !== "heading" && found.block.kind !== "paragraph") ||
    point.offset !== lengthOf(container.inlines)
  ) {
    return same;
  }

  const blockIndex = point.path[point.path.length - 1];
  const nextPath = [...point.path.slice(0, -1), blockIndex + 1];
  const next = blockAt(page, nextPath);

  if (next?.kind === "rule") {
    return { page: updateBlock(page, nextPath, () => []), range: same.range };
  }
  if (next?.kind === "heading" || next?.kind === "paragraph") {
    const joined = updateInlines(page, point.path, (current) => [
      ...current,
      ...next.inlines,
    ]);

    return { page: updateBlock(joined, nextPath, () => []), range: same.range };
  }

  const item = itemOf(page, point.path);

  if (
    item &&
    blockIndex === item.list.items[item.itemIndex].blocks.length - 1
  ) {
    const following = item.list.items[item.itemIndex + 1];
    const [first, ...rest] = following?.blocks ?? [];

    if (first?.kind === "paragraph" || first?.kind === "heading") {
      const current = item.list.items[item.itemIndex];
      const merged: ListItem = {
        ...current,
        blocks: [
          ...current.blocks.slice(0, -1),
          {
            ...found.block,
            inlines: normalizeInlines([
              ...found.block.inlines,
              ...first.inlines,
            ]),
          },
          ...rest,
        ],
      };
      const items = [
        ...item.list.items.slice(0, item.itemIndex),
        merged,
        ...item.list.items.slice(item.itemIndex + 2),
      ];

      return {
        page: updateBlock(page, item.listPath, () => [{ ...item.list, items }]),
        range: same.range,
      };
    }
  }

  return same;
};

export const deleteRange = (page: Page, range: Range): Edit => {
  if (isCaret(range)) return { page, range };

  const covered = coveredBy(page, range);
  const caret = caretAt(range.start.path, range.start.offset);
  const clearParts = (): Edit => ({
    page: covered.reduce((current, container) => {
      const [from, to] = coveredPart(container, range);

      return container.kind === "inlines"
        ? updateInlines(current, container.path, (inlines) =>
            mapBetween(inlines, from, to, () => [])
          )
        : updateText(
            current,
            container.path,
            (text) => `${text.slice(0, from)}${text.slice(to)}`
          );
    }, page),
    range: caret,
  });

  if (covered.length <= 1) return clearParts();

  const first = covered[0];
  const last = covered[covered.length - 1];
  const sameParent =
    first.path.length === last.path.length &&
    samePath(first.path.slice(0, -1), last.path.slice(0, -1)) &&
    locate(page, first.path)?.kind === "block" &&
    locate(page, last.path)?.kind === "block";

  if (!sameParent) return clearParts();

  const [, tail] =
    last.kind === "inlines"
      ? splitAt(last.inlines, range.end.offset)
      : [
          [],
          last.text.slice(range.end.offset) === ""
            ? []
            : [textRun(last.text.slice(range.end.offset))],
        ];
  const [head] =
    first.kind === "inlines"
      ? splitAt(first.inlines, range.start.offset)
      : [[textRun(first.text.slice(0, range.start.offset))]];
  const joined =
    first.kind === "inlines"
      ? updateInlines(page, first.path, () => [...head, ...tail])
      : updateText(
          page,
          first.path,
          (text) => `${text.slice(0, range.start.offset)}${plainText(tail)}`
        );
  const firstIndex = first.path[first.path.length - 1];
  const lastIndex = last.path[last.path.length - 1];
  const parentPath = first.path.slice(0, -1);
  const removed =
    parentPath.length === 0
      ? withBlocks(
          joined,
          replaceBlocks(
            joined.blocks,
            firstIndex + 1,
            lastIndex - firstIndex,
            []
          )
        )
      : updateBlock(joined, parentPath, (parent) => {
          if (parent.kind === "quote") {
            return [
              {
                ...parent,
                blocks: replaceBlocks(
                  parent.blocks,
                  firstIndex + 1,
                  lastIndex - firstIndex,
                  []
                ),
              },
            ];
          }
          if (parent.kind === "list") {
            const itemIndex = first.path[first.path.length - 2];

            return [
              {
                ...parent,
                items: parent.items.map((item, at) =>
                  at === itemIndex
                    ? {
                        ...item,
                        blocks: replaceBlocks(
                          item.blocks,
                          firstIndex + 1,
                          lastIndex - firstIndex,
                          []
                        ),
                      }
                    : item
                ),
              },
            ];
          }

          return [parent];
        });

  return { page: removed, range: caret };
};

export const setChecked = (page: Page, path: Path, checked: boolean): Page => {
  const item = itemOf(page, path);

  if (!item) return page;

  return updateBlock(page, item.listPath, () => [
    {
      ...item.list,
      items: item.list.items.map((each, at) =>
        at === item.itemIndex ? { ...each, checked } : each
      ),
    },
  ]);
};
