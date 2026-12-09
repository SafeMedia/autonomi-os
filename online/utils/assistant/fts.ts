import { type SqlValue } from "sql.js";


export const MAX_PASSAGE_CHARS = 800;
export const MAX_FILE_TEXT_CHARS = 2 * 1024 * 1024;
const MIN_PREFIX_LENGTH = 4;
const K1 = 1.2;
const B = 0.75;

export const STOP_WORDS: ReadonlySet<string> = new Set(
  `a about above after again against all also am an and ant any anything are
  aren as at be because been before being below between both but by can cant
  could couldn did didn do does doesn doing don done down during each either
  else etc ever every few file files find for from further get gets give go
  got had has hasn have haven having he hello her here hers herself hey hi him
  himself his how i if im in into is isn it its itself ive just know let like
  list look many me mine more most much must my myself need no nor not now of
  off oh ok okay on once one only or other our ours ourselves out over own
  please say see shall she should show so some something such tell than thank
  thanks that the their theirs them themselves then there these they thing
  things this those through to too under until up us very want was wasn we
  were weren what whats when where which while who whom whose why will with
  won would wouldn you your yours yourself yourselves`.split(/\s+/)
);

export const normalizeToken = (text: string): string =>
  text
    .normalize("NFD")
    .replaceAll(/\p{M}+/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const termOf = (token: string, prefix: boolean): string => {
  const quoted = token.includes(" ") ? `"${token}${prefix ? "*" : ""}"` : "";

  return quoted || `${token}${prefix ? "*" : ""}`;
};

export const parseQuery = (text: string): string | undefined => {
  const wanted: string[] = [];
  const unwanted: string[] = [];

  for (const [, quotedNot, quoted, raw] of text.matchAll(
    /-"([^"]*)"|"([^"]*)"|(\S+)/g
  )) {
    if (quotedNot !== undefined || quoted !== undefined) {
      const phrase = normalizeToken(quotedNot ?? quoted);

      if (phrase) {
        (quotedNot === undefined ? wanted : unwanted).push(`"${phrase}"`);
      }
    } else {
      const negative = raw.length > 1 && raw.startsWith("-");
      const word = negative ? raw.slice(1) : raw;
      const prefix = word.length > 1 && word.endsWith("*");
      const token = normalizeToken(prefix ? word.slice(0, -1) : word);

      if (token) (negative ? unwanted : wanted).push(termOf(token, prefix));
    }
  }

  if (wanted.length === 0) return undefined;

  const all = wanted.join(" AND ");

  return unwanted.length === 0
    ? all
    : `(${all})${unwanted.map((term) => ` NOT ${term}`).join("")}`;
};

export const singularOf = (word: string): string => {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.endsWith("sses")) return word.slice(0, -2);
  if (word.length > 4 && /(?:ches|shes|xes|zes)$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.length > 3 && word.endsWith("s") && !/(?:is|ss|us)$/.test(word)) {
    return word.slice(0, -1);
  }

  return word;
};

const questionTerm = (word: string): string => {
  if (/^\d+$/.test(word)) return word;

  const singular = singularOf(word);

  if (singular.length >= MIN_PREFIX_LENGTH) {
    return word.startsWith(singular)
      ? `${singular}*`
      : `(${word} OR ${singular}*)`;
  }

  return singular === word ? word : `(${word} OR ${singular})`;
};

export type QuestionQuery = {
  loose?: string;
  strict?: string;
  terms: string[];
};

export const questionQuery = (question: string): QuestionQuery => {
  const terms: string[] = [];
  const parts: string[] = [];
  const add = (term: string, part: string): void => {
    if (!terms.includes(term)) {
      terms.push(term);
      parts.push(part);
    }
  };

  for (const [, quoted, raw] of question.matchAll(/"([^"]+)"|([^"]+)/g)) {
    if (quoted === undefined) {
      normalizeToken(raw)
        .split(" ")
        .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
        .forEach((word) => add(word, questionTerm(word)));
    } else {
      const phrase = normalizeToken(quoted);

      if (phrase) add(phrase, termOf(phrase, false));
    }
  }

  if (parts.length === 0) return { terms };

  return {
    ...(parts.length > 1 && { loose: parts.join(" OR ") }),
    strict: parts.join(" AND "),
    terms,
  };
};

export const bm25 = (info: Uint32Array): number => {
  const phrases = info[0];
  const columns = info[1];
  const rows = info[2];
  let score = 0;

  for (let column = 0; column < columns; column += 1) {
    const averageLength = info[3 + column];
    const length = info[3 + columns + column];

    for (let phrase = 0; phrase < phrases; phrase += 1) {
      const at = 3 + 2 * columns + 3 * (phrase * columns + column);
      const hits = info[at];
      const rowsWithHits = info[at + 2];

      if (hits > 0) {
        const idf = Math.log(
          1 + (rows - rowsWithHits + 0.5) / (rowsWithHits + 0.5)
        );
        const normalized = averageLength > 0 ? length / averageLength : 1;

        score +=
          (idf * (hits * (K1 + 1))) / (hits + K1 * (1 - B + B * normalized));
      }
    }
  }

  return score;
};

export const matchinfoOf = (blob: SqlValue): Uint32Array =>
  blob instanceof Uint8Array
    ? new Uint32Array(
        blob.buffer.slice(
          blob.byteOffset,
          blob.byteOffset + blob.byteLength - (blob.byteLength % 4)
        )
      )
    : new Uint32Array(0);

// eslint-disable-next-line no-control-regex -- control characters are what it removes
const CONTROL_CHARACTERS = /[\u0000-\u0008\v\f\u000E-\u001F\u007F]/g;

export const tidyText = (text: string): string =>
  text
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(CONTROL_CHARACTERS, " ")
    .replaceAll(/[^\S\n]+/g, " ")
    .replaceAll(/ ?\n ?/g, "\n")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();

export const capText = (text: string, max = MAX_FILE_TEXT_CHARS): string => {
  if (text.length <= max) return text;

  const last = text.codePointAt(max - 1) ?? 0;

  return text.slice(0, last > 0xff_ff ? max - 1 : max);
};

type Piece = { joiner: string; text: string };

const SPLITS: readonly { joiner: string; split: (text: string) => string[] }[] =
  [
    { joiner: "\n\n", split: (text) => text.split(/\n\s*\n/) },
    { joiner: "\n", split: (text) => text.split("\n") },
    {
      joiner: " ",
      split: (text) => text.split(/(?<=[!.?…])\s+/),
    },
    { joiner: " ", split: (text) => text.split(/\s+/) },
  ];

const piecesOf = (
  text: string,
  joiner: string,
  max: number,
  level = 0
): Piece[] => {
  if (text.length <= max) return text ? [{ joiner, text }] : [];

  const splitting = SPLITS[level];

  if (!splitting) {
    const cuts: Piece[] = [];

    for (let at = 0; at < text.length; at += max) {
      cuts.push({
        joiner: at === 0 ? joiner : "",
        text: text.slice(at, at + max),
      });
    }

    return cuts;
  }

  return splitting
    .split(text)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part, index) =>
      piecesOf(part, index === 0 ? joiner : splitting.joiner, max, level + 1)
    );
};

export const cutPassages = (
  text: string,
  max = MAX_PASSAGE_CHARS
): string[] => {
  const passages: string[] = [];
  let current = "";

  for (const { joiner, text: piece } of piecesOf(tidyText(text), "", max)) {
    if (!current) {
      current = piece;
    } else if (current.length + joiner.length + piece.length <= max) {
      current += joiner + piece;
    } else {
      passages.push(current);
      current = piece;
    }
  }

  if (current) passages.push(current);

  return passages;
};
