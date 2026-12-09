import {
  blockKindAt,
  caretAt,
  containersOf,
  deleteRange,
  type Edit,
  indentItem,
  inListItem,
  insertBreak,
  insertImage,
  insertRule,
  insertTable,
  insertText,
  linkAt,
  marksAt,
  mergeBackward,
  mergeForward,
  outdentItem,
  type Range,
  rangeOf,
  setBlockKind,
  setChecked,
  setLink,
  splitBlock,
  toggleCodeBlock,
  toggleList,
  toggleMark,
  toggleQuote,
} from "utils/apps/pageEditing";
import { type Page, parsePage, serializePage } from "utils/apps/pageModel";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const IMAGE = {
  alt: "A dot",
  kind: "image",
  src: "data:image/png;base64,AA",
} as const;

const lines = (...parts: string[]): string => `${parts.join("\n")}\n`;

const pageOf = (...parts: string[]): Page => parsePage(lines(...parts));

const select = (
  path: readonly number[],
  from: number,
  to: number,
  endPath: readonly number[] = path
): Range => rangeOf({ offset: from, path }, { offset: to, path: endPath });

const markdownOf = ({ page }: Edit): string => serializePage(page);

describe("editing a page", () => {
  beforeAll(() => {
    window.marked = jest.requireActual<Window["marked"]>(
      "public/Program Files/Marked/marked.min.js"
    );
  });

  describe("marks", () => {
    it("puts bold on the selected text, and takes it off when all of it is bold", () => {
      const page = pageOf("Hello world");
      const bold = toggleMark(page, select([0], 6, 11), "bold");

      expect(markdownOf(bold)).toBe("Hello **world**\n");
      expect(bold.range).toStrictEqual(select([0], 6, 11));
      expect(
        markdownOf(toggleMark(bold.page, select([0], 6, 11), "bold"))
      ).toBe("Hello world\n");
      expect(
        markdownOf(toggleMark(bold.page, select([0], 0, 11), "bold"))
      ).toBe("**Hello world**\n");
    });

    it("takes the word around a caret, and nothing elsewhere", () => {
      const page = pageOf("Hello world");

      expect(markdownOf(toggleMark(page, caretAt([0], 2), "italic"))).toBe(
        "*Hello* world\n"
      );
      expect(
        markdownOf(
          toggleMark(pageOf("Hello  world"), caretAt([0], 6), "italic")
        )
      ).toBe("Hello  world\n");
    });

    it("marks across paragraphs, and in a table cell", () => {
      const page = pageOf(
        "one two",
        "",
        "three four",
        "",
        "| a | b |",
        "|---|---|",
        "| c | d |"
      );

      expect(
        markdownOf(toggleMark(page, select([0], 4, 5, [1]), "strike"))
      ).toBe(
        lines(
          "one ~~two~~",
          "",
          "~~three~~ four",
          "",
          "| a | b |",
          "|---|---|",
          "| c | d |"
        )
      );
      expect(
        markdownOf(toggleMark(page, select([2, 1, 1], 0, 1), "code"))
      ).toBe(
        lines(
          "one two",
          "",
          "three four",
          "",
          "| a | b |",
          "|---|---|",
          "| c | `d` |"
        )
      );
    });

    it("tells the marks and the link at a caret", () => {
      const page = pageOf(`a **b** [c](autonomi://${ADDRESS}) d`);

      expect(marksAt(page, { offset: 3, path: [0] })).toStrictEqual(["bold"]);
      expect(marksAt(page, { offset: 0, path: [0] })).toStrictEqual([]);
      expect(linkAt(page, { offset: 5, path: [0] })).toStrictEqual({
        link: { href: `autonomi://${ADDRESS}` },
        range: select([0], 4, 5),
      });
      expect(linkAt(page, { offset: 1, path: [0] })).toBeUndefined();
    });
  });

  describe("blocks", () => {
    it("makes paragraphs headings and back, and tells the kind at the caret", () => {
      const page = pageOf("Title", "", "Text");
      const headed = setBlockKind(page, caretAt([0]), {
        kind: "heading",
        level: 2,
      });

      expect(markdownOf(headed)).toBe(lines("## Title", "", "Text"));
      expect(blockKindAt(headed.page, { offset: 0, path: [0] })).toStrictEqual({
        kind: "heading",
        level: 2,
      });
      expect(
        markdownOf(
          setBlockKind(headed.page, caretAt([0]), { kind: "paragraph" })
        )
      ).toBe(lines("Title", "", "Text"));
    });

    it("makes a list of the selected blocks", () => {
      const page = pageOf("one", "", "two", "", "three");
      const listed = toggleList(page, select([0], 0, 3, [1]), false);

      expect(markdownOf(listed)).toBe(lines("- one", "- two", "", "three"));
      expect(listed.range).toStrictEqual(select([0, 0, 0], 0, 3, [0, 1, 0]));
    });

    it("switches a list's numbering and takes it apart", () => {
      const listed = toggleList(
        pageOf("one", "", "two", "", "three"),
        select([0], 0, 3, [1]),
        false
      );
      const numbered = toggleList(listed.page, caretAt([0, 1, 0], 1), true);

      expect(markdownOf(numbered)).toBe(lines("1. one", "2. two", "", "three"));
      expect(numbered.range).toStrictEqual(caretAt([0, 1, 0], 1));

      const apart = toggleList(numbered.page, caretAt([0, 1, 0], 1), true);

      expect(markdownOf(apart)).toBe(lines("one", "", "two", "", "three"));
      expect(apart.range).toStrictEqual(caretAt([1], 1));
    });

    it("quotes the selected blocks and unquotes them", () => {
      const page = pageOf("one", "", "two");
      const quoted = toggleQuote(page, select([0], 0, 3, [1]));

      expect(markdownOf(quoted)).toBe(lines("> one", ">", "> two"));
      expect(quoted.range).toStrictEqual(select([0, 0], 0, 3, [0, 1]));
      expect(markdownOf(toggleQuote(quoted.page, caretAt([0, 1], 2)))).toBe(
        lines("one", "", "two")
      );
    });

    it("makes a code block of the selected text and paragraphs of a code block", () => {
      const page = pageOf("one *two*", "", "three");
      const code = toggleCodeBlock(page, select([0], 0, 1, [1]));

      expect(markdownOf(code)).toBe(lines("```", "one two", "three", "```"));
      expect(code.range).toStrictEqual(caretAt([0]));
      expect(markdownOf(toggleCodeBlock(code.page, caretAt([0], 3)))).toBe(
        lines("one two", "", "three")
      );
    });

    it("puts a rule after the caret's block, with a paragraph to go on in", () => {
      const page = pageOf("one", "", "two");
      const ruled = insertRule(page, { offset: 1, path: [0] });

      expect(markdownOf(ruled)).toBe(lines("one", "", "---", "", "two"));
      expect(ruled.range).toStrictEqual(caretAt([2]));

      const atEnd = insertRule(page, { offset: 1, path: [1] });

      expect(atEnd.page.blocks.map(({ kind }) => kind)).toStrictEqual([
        "paragraph",
        "paragraph",
        "rule",
        "paragraph",
      ]);
      expect(atEnd.range).toStrictEqual(caretAt([3]));
    });

    it("puts a table after the caret's block, the caret in its first cell", () => {
      const table = insertTable(pageOf("one"), { offset: 0, path: [0] }, 2, 1);

      expect(markdownOf(table)).toBe(
        lines("one", "", "|  |  |", "|---|---|", "|  |  |")
      );
      expect(table.range).toStrictEqual(caretAt([1, 0, 0]));
    });

    it("ticks a task box", () => {
      const page = pageOf("- [ ] do", "- plain");

      expect(serializePage(setChecked(page, [0, 0, 0], true))).toBe(
        lines("- [x] do", "- plain")
      );
      expect(serializePage(setChecked(page, [0, 1, 0], false))).toBe(
        lines("- [ ] do", "- [ ] plain")
      );
    });
  });

  describe("pictures, links and text", () => {
    it("puts a picture at the caret, or after a code block in a paragraph of its own", () => {
      const inText = insertImage(
        pageOf("Hello"),
        { offset: 2, path: [0] },
        IMAGE
      );

      expect(markdownOf(inText)).toBe(
        "He![A dot](data:image/png;base64,AA)llo\n"
      );
      expect(inText.range).toStrictEqual(caretAt([0], 3));

      const afterCode = insertImage(
        pageOf("```", "x", "```"),
        { offset: 1, path: [0] },
        IMAGE
      );

      expect(markdownOf(afterCode)).toBe(
        lines("```", "x", "```", "", "![A dot](data:image/png;base64,AA)")
      );
      expect(afterCode.range).toStrictEqual(caretAt([1], 1));
    });

    it("links the selected text, puts linked text in at a caret, and takes a link off", () => {
      const page = pageOf("Hello world");
      const link = { href: `autonomi://${ADDRESS}` };
      const linked = setLink(page, select([0], 6, 11), link);

      expect(markdownOf(linked)).toBe(`Hello [world](autonomi://${ADDRESS})\n`);
      expect(
        markdownOf(setLink(linked.page, select([0], 6, 11), undefined))
      ).toBe("Hello world\n");

      const typed = setLink(
        page,
        caretAt([0], 6),
        { href: "https://example.com/" },
        "site"
      );

      expect(markdownOf(typed)).toBe(
        "Hello [site](https://example.com/)world\n"
      );
      expect(typed.range).toStrictEqual(caretAt([0], 10));
    });

    it("puts pasted text in, in the marks of the text before it, each further line a paragraph", () => {
      const page = pageOf("**ab**");
      const one = insertText(page, { offset: 1, path: [0] }, "X");

      expect(markdownOf(one)).toBe("**aXb**\n");
      expect(one.range).toStrictEqual(caretAt([0], 2));

      const many = insertText(
        pageOf("ab"),
        { offset: 1, path: [0] },
        "1\n2\n3"
      );

      expect(markdownOf(many)).toBe(lines("a1", "", "2", "", "3b"));
      expect(many.range).toStrictEqual(caretAt([2], 1));
      expect(
        markdownOf(
          insertText(pageOf("```", "x", "```"), { offset: 1, path: [0] }, "\ny")
        )
      ).toBe(lines("```", "x", "y", "```"));
    });

    it("breaks a line", () => {
      const broken = insertBreak(pageOf("ab"), { offset: 1, path: [0] });

      expect(markdownOf(broken)).toBe(lines("a\\", "b"));
      expect(broken.range).toStrictEqual(caretAt([0], 2));
    });
  });

  describe("the Enter key", () => {
    it("splits a paragraph, and puts a paragraph after a heading", () => {
      const split = splitBlock(pageOf("Hello world"), { offset: 5, path: [0] });

      expect(markdownOf(split)).toBe(lines("Hello", "", "world"));
      expect(split.range).toStrictEqual(caretAt([1]));

      const afterHeading = splitBlock(pageOf("# Title"), {
        offset: 5,
        path: [0],
      });

      expect(afterHeading.page.blocks.map(({ kind }) => kind)).toStrictEqual([
        "heading",
        "paragraph",
      ]);
      expect(afterHeading.range).toStrictEqual(caretAt([1]));
    });

    it("goes into the empty paragraph after a block at its end, as after New's title, rather than leave it behind", () => {
      const fresh: Page = {
        blocks: [
          {
            inlines: [{ kind: "text", marks: [], text: "Title" }],
            kind: "heading",
            level: 1,
          },
          { inlines: [], kind: "paragraph" },
        ],
      };
      const entered = splitBlock(fresh, { offset: 5, path: [0] });
      const within = splitBlock(fresh, { offset: 2, path: [0] });
      const before = splitBlock(pageOf("One", "", "Two"), {
        offset: 3,
        path: [0],
      });

      expect([entered.page, entered.range]).toStrictEqual([
        fresh,
        caretAt([1]),
      ]);
      expect(within.page.blocks).toHaveLength(3);
      expect([before.page.blocks.length, before.range]).toStrictEqual([
        3,
        caretAt([1]),
      ]);
    });

    it("makes a new item, and leaves the list from an empty item", () => {
      const split = splitBlock(pageOf("- one", "- two"), {
        offset: 2,
        path: [0, 0, 0],
      });

      expect(markdownOf(split)).toBe(lines("- on", "- e", "- two"));
      expect(split.range).toStrictEqual(caretAt([0, 1, 0]));

      const emptied = splitBlock(split.page, { offset: 1, path: [0, 1, 0] });
      const left = splitBlock(emptied.page, { offset: 0, path: [0, 2, 0] });

      expect(left.range).toStrictEqual(caretAt([1]));
      expect(left.page.blocks.map(({ kind }) => kind)).toStrictEqual([
        "list",
        "paragraph",
        "list",
      ]);
      expect(markdownOf(insertText(left.page, left.range.start, "x"))).toBe(
        lines("- on", "- e", "", "x", "", "- two")
      );
    });

    it("leaves a quote from an empty paragraph at its end, and makes a line in a code block", () => {
      const quoted = splitBlock(pageOf("> one"), { offset: 3, path: [0, 0] });

      expect(quoted.range).toStrictEqual(caretAt([0, 1]));

      const left = splitBlock(quoted.page, { offset: 0, path: [0, 1] });

      expect(markdownOf(left)).toBe("> one\n");
      expect(left.page.blocks.map(({ kind }) => kind)).toStrictEqual([
        "quote",
        "paragraph",
      ]);
      expect(left.range).toStrictEqual(caretAt([1]));
    });

    it("makes a line in a code block", () => {
      const code = splitBlock(pageOf("```", "ab", "```"), {
        offset: 1,
        path: [0],
      });

      expect(markdownOf(code)).toBe(lines("```", "a", "b", "```"));
      expect(code.range).toStrictEqual(caretAt([0], 2));
    });

    it("does nothing in a table cell", () => {
      const page = pageOf("| a |", "|---|", "| b |");

      expect(splitBlock(page, { offset: 1, path: [0, 1, 0] })).toStrictEqual({
        page,
        range: caretAt([0, 1, 0], 1),
      });
    });
  });

  describe("the Backspace and Delete keys", () => {
    it("joins a paragraph onto the one before it", () => {
      const joined = mergeBackward(pageOf("one", "", "two"), {
        offset: 0,
        path: [1],
      });

      expect(markdownOf(joined)).toBe("onetwo\n");
      expect(joined.range).toStrictEqual(caretAt([0], 3));
    });

    it("takes a rule out, makes a first heading a paragraph, and an empty code block a paragraph", () => {
      expect(
        markdownOf(
          mergeBackward(pageOf("one", "", "---", "", "two"), {
            offset: 0,
            path: [2],
          })
        )
      ).toBe(lines("one", "", "two"));
      expect(
        markdownOf(mergeBackward(pageOf("# one"), { offset: 0, path: [0] }))
      ).toBe("one\n");
      expect(
        mergeBackward(pageOf("```", "", "```"), { offset: 0, path: [0] }).page
          .blocks
      ).toStrictEqual([{ inlines: [], kind: "paragraph" }]);
    });

    it("lifts the first block of an item out of its list, and of a quote out of the quote", () => {
      const lifted = mergeBackward(pageOf("- one", "- two", "- three"), {
        offset: 0,
        path: [0, 1, 0],
      });

      expect(markdownOf(lifted)).toBe(lines("- one", "", "two", "", "- three"));
      expect(lifted.range).toStrictEqual(caretAt([1]));

      const unquoted = mergeBackward(pageOf("> one", ">", "> two"), {
        offset: 0,
        path: [0, 0],
      });

      expect(markdownOf(unquoted)).toBe(lines("one", "", "> two"));
      expect(unquoted.range).toStrictEqual(caretAt([0]));
    });

    it("goes to the end of a code block or a table before the paragraph, without joining", () => {
      const page = pageOf("```", "ab", "```", "", "two");
      const moved = mergeBackward(page, { offset: 0, path: [1] });

      expect(moved.page).toBe(page);
      expect(moved.range).toStrictEqual(caretAt([0], 2));
    });

    it("joins the next paragraph, takes the next rule out, and joins the next item", () => {
      expect(
        markdownOf(
          mergeForward(pageOf("one", "", "two"), { offset: 3, path: [0] })
        )
      ).toBe("onetwo\n");
      expect(
        markdownOf(
          mergeForward(pageOf("one", "", "---"), { offset: 3, path: [0] })
        )
      ).toBe("one\n");
      expect(
        markdownOf(
          mergeForward(pageOf("- one", "- two"), { offset: 3, path: [0, 0, 0] })
        )
      ).toBe("- onetwo\n");
      const page = pageOf("one", "", "two");

      expect(mergeForward(page, { offset: 1, path: [0] }).page).toBe(page);
    });
  });

  describe("the Tab and Shift+Tab keys", () => {
    it("puts an item under the one before it, in a nested list, with what it holds", () => {
      const page = pageOf("- a", "- b", "  - under b", "- c");
      const indented = indentItem(page, { offset: 1, path: [0, 1, 0] });

      expect(markdownOf(indented)).toBe(
        lines("- a", "  - b", "    - under b", "- c")
      );
      expect(indented.range).toStrictEqual(caretAt([0, 0, 1, 0, 0], 1));
    });

    it("adds the item to a list already nested in the one before, and leaves a first item where it is", () => {
      const page = pageOf("1. a", "   1. x", "2. b");
      const indented = indentItem(page, { offset: 0, path: [0, 1, 0] });

      expect(markdownOf(indented)).toBe(lines("1. a", "   1. x", "   2. b"));
      expect(indented.range).toStrictEqual(caretAt([0, 0, 1, 1, 0]));

      const first = indentItem(page, { offset: 0, path: [0, 0, 0] });

      expect(first.page).toBe(page);
    });

    it("takes an item up a level, the items after it going with it, under it", () => {
      const page = pageOf("- a", "  - b", "  - c", "  - d", "- e");
      const outdented = outdentItem(page, { offset: 1, path: [0, 0, 1, 1, 0] });

      expect(markdownOf(outdented)).toBe(
        lines("- a", "  - b", "- c", "  - d", "- e")
      );
      expect(outdented.range).toStrictEqual(caretAt([0, 1, 0], 1));
    });

    it("takes the only nested item up, the list under its parent gone, and leaves a top item where it is", () => {
      const page = pageOf("- a", "  - b");
      const outdented = outdentItem(page, { offset: 0, path: [0, 0, 1, 0, 0] });

      expect(markdownOf(outdented)).toBe(lines("- a", "- b"));
      expect(outdented.range).toStrictEqual(caretAt([0, 1, 0]));
      expect(outdentItem(page, { offset: 0, path: [0, 0, 0] }).page).toBe(page);
      expect([
        inListItem(page, [0, 0, 0]),
        inListItem(pageOf("text"), [0]),
      ]).toStrictEqual([true, false]);
    });
  });

  describe("deleting a selection", () => {
    it("takes a part of one container out", () => {
      const cut = deleteRange(pageOf("Hello world"), select([0], 2, 8));

      expect(markdownOf(cut)).toBe("Herld\n");
      expect(cut.range).toStrictEqual(caretAt([0], 2));
    });

    it("joins what is around a selection across blocks of one parent, the blocks between gone", () => {
      const cut = deleteRange(
        pageOf("one", "", "two", "", "three"),
        select([0], 1, 2, [2])
      );

      expect(markdownOf(cut)).toBe("oree\n");
      expect(cut.range).toStrictEqual(caretAt([0], 1));
    });

    it("clears each part when the selection crosses a table or a list", () => {
      const page = pageOf("one", "", "| a | b |", "|---|---|", "| c | d |");
      const cut = deleteRange(page, select([0], 1, 1, [1, 0, 1]));

      expect(markdownOf(cut)).toBe(
        lines("o", "", "|  |  |", "|---|---|", "| c | d |")
      );
    });
  });

  it("lists the containers of a page in its order, with their paths", () => {
    const page = pageOf(
      "# T",
      "",
      "- a",
      "  - b",
      "",
      "> c",
      "",
      "| h |",
      "|---|",
      "| r |",
      "",
      "```",
      "code",
      "```"
    );

    expect(containersOf(page).map(({ path }) => path)).toStrictEqual([
      [0],
      [1, 0, 0],
      [1, 0, 1, 0, 0],
      [2, 0],
      [3, 0, 0],
      [3, 1, 0],
      [4],
    ]);
  });
});
