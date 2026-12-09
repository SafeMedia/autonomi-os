/**
 * @jest-environment node
 */
import {
  bm25,
  capText,
  cutPassages,
  matchinfoOf,
  MAX_FILE_TEXT_CHARS,
  MAX_PASSAGE_CHARS,
  normalizeToken,
  parseQuery,
  questionQuery,
  singularOf,
  STOP_WORDS,
  tidyText,
} from "utils/assistant/fts";


const words = (count: number, word = "word"): string =>
  Array.from({ length: count }, () => word).join(" ");

const matchinfo = (
  hits: number,
  rowsWithHits: number,
  length = 10
): Uint32Array =>
  Uint32Array.from([
    1,
    1,
    100,
    10,
    length,
    hits,
    hits * rowsWithHits,
    rowsWithHits,
  ]);

describe("passages", () => {
  it("keeps a short text whole, tidied", () => {
    expect(
      cutPassages("  Lisbon\r\n\r\n\r\n\r\ntrip \t budget  ")
    ).toStrictEqual(["Lisbon\n\ntrip budget"]);
  });

  it("packs small paragraphs together up to the limit", () => {
    const paragraph = words(30);
    const passages = cutPassages(
      Array.from({ length: 6 }, () => paragraph).join("\n\n")
    );

    expect(passages).toHaveLength(2);
    expect(passages[0]).toBe(
      Array.from({ length: 5 }, () => paragraph).join("\n\n")
    );
    expect(
      passages.every((passage) => passage.length <= MAX_PASSAGE_CHARS)
    ).toBe(true);
  });

  it("cuts on a paragraph boundary before a line, a line before a sentence, a sentence before a word", () => {
    const sentence = `${words(19)}.`;
    const longLine = Array.from({ length: 12 }, () => sentence).join(" ");
    const [first, second] = cutPassages(`${longLine}\n${words(10, "next")}`);

    expect(first.endsWith(".")).toBe(true);
    expect(first.length).toBeLessThanOrEqual(MAX_PASSAGE_CHARS);
    expect(second.startsWith("word")).toBe(true);
    expect(second.endsWith(words(10, "next"))).toBe(true);
  });

  it("cuts a sentence longer than a passage between words, and a word longer than one anywhere", () => {
    const longSentence = words(400);
    const longWord = "x".repeat(MAX_PASSAGE_CHARS * 2 + 10);
    const sentencePassages = cutPassages(longSentence);
    const wordPassages = cutPassages(longWord);

    expect(
      sentencePassages.every(
        (passage) =>
          passage.length <= MAX_PASSAGE_CHARS &&
          /^word(?: word)*$/.test(passage)
      )
    ).toBe(true);
    expect(sentencePassages.join(" ")).toBe(longSentence);
    expect(wordPassages.map(({ length }) => length)).toStrictEqual([
      MAX_PASSAGE_CHARS,
      MAX_PASSAGE_CHARS,
      10,
    ]);
  });

  it("caps a file's text at 2 MB of characters, never cutting a character in two", () => {
    const long = "a".repeat(MAX_FILE_TEXT_CHARS + 5);
    const emoji = `${"a".repeat(MAX_FILE_TEXT_CHARS - 1)}😀b`;

    expect(capText(long)).toHaveLength(MAX_FILE_TEXT_CHARS);
    expect(capText(emoji)).toBe("a".repeat(MAX_FILE_TEXT_CHARS - 1));
    expect(capText("short")).toBe("short");
  });

  it("tidies text: line ends, control characters, runs of spaces, empty lines", () => {
    expect(tidyText("a\u0000b  c\r\nd \n\n\n\n e\u0007")).toBe("a b c\nd\n\ne");
  });
});

describe("the query language", () => {
  it.each([
    ["lisbon trip", "lisbon AND trip"],
    ['"tram 28" lisbon', '"tram 28" AND lisbon'],
    ["lisb*", "lisb*"],
    ["lisbon -porto", "(lisbon) NOT porto"],
    ['lisbon -"porto wine"', '(lisbon) NOT "porto wine"'],
    ["Café Lisboa", "cafe AND lisboa"],
    ["e-mail", '"e mail"'],
  ])("reads %s as %s", (query, match) => {
    expect(parseQuery(query)).toBe(match);
  });

  it("asks nothing for no word, or only words left out", () => {
    expect(parseQuery("  ")).toBeUndefined();
    expect(parseQuery("-porto")).toBeUndefined();
    expect(parseQuery("*** ---")).toBeUndefined();
  });

  it("folds diacritics and case as the tokenizer does", () => {
    expect(normalizeToken("Évora, Ñandú!")).toBe("evora nandu");
  });
});

describe("a question's queries", () => {
  it("drops the words a question asks with, and looks for the rest AND-ed, then OR-ed", () => {
    expect(
      questionQuery("What did I write about my trip to Lisbon?")
    ).toStrictEqual({
      loose: "write* OR trip* OR lisbon*",
      strict: "write* AND trip* AND lisbon*",
      terms: ["write", "trip", "lisbon"],
    });
  });

  it("looks for a word and its singular, by prefix when long enough", () => {
    expect(singularOf("trips")).toBe("trip");
    expect(singularOf("cities")).toBe("city");
    expect(singularOf("addresses")).toBe("address");
    expect(singularOf("boxes")).toBe("box");
    expect(questionQuery("cities cars bus 2026").strict).toBe(
      "(cities OR city*) AND (cars OR car) AND bus AND 2026"
    );
  });

  it("keeps a quoted phrase as a phrase", () => {
    expect(questionQuery('Where is "tram 28" mentioned?').strict).toBe(
      '"tram 28" AND mentioned*'
    );
  });

  it("asks nothing for a question of stop words only, and no looser query for one word", () => {
    expect(questionQuery("What is this?")).toStrictEqual({ terms: [] });
    expect(questionQuery("Lisbon?")).toStrictEqual({
      strict: "lisbon*",
      terms: ["lisbon"],
    });
  });

  it("keeps May, a month, among the words", () => {
    expect(STOP_WORDS.has("may")).toBe(false);
    expect(questionQuery("in May").terms).toStrictEqual(["may"]);
  });
});

describe("ranking by BM25", () => {
  it("ranks more hits higher, a rarer word higher, a shorter row higher", () => {
    expect(bm25(matchinfo(3, 5))).toBeGreaterThan(bm25(matchinfo(1, 5)));
    expect(bm25(matchinfo(1, 2))).toBeGreaterThan(bm25(matchinfo(1, 50)));
    expect(bm25(matchinfo(1, 5, 5))).toBeGreaterThan(bm25(matchinfo(1, 5, 40)));
    expect(bm25(matchinfo(0, 5))).toBe(0);
  });

  it("reads matchinfo's blob as 32-bit numbers, and nothing else as none", () => {
    expect([
      ...matchinfoOf(new Uint8Array(Uint32Array.from([1, 2]).buffer)),
    ]).toStrictEqual([1, 2]);
    expect(matchinfoOf("x")).toHaveLength(0);
  });
});
