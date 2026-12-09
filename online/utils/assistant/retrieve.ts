import { basename } from "path";
import { searchAntIndex } from "utils/assistant";
import { searchAntDocs } from "utils/assistant/docs";
import { type DocPassageHit, type DocsOrigin } from "utils/assistant/docsDb";
import { isAntFolder } from "utils/assistant/folders";
import { questionQuery } from "utils/assistant/fts";
import { type PassageHit } from "utils/assistant/indexDb";
import { HOME } from "utils/constants";


export type PassageSource = "docs" | "files";

export type DocRef = {
  file: string;
  heading: string;
  occurrence: number;
  origin: DocsOrigin;
  title: string;
  url?: string;
};

export type RetrievedPassage = {
  doc?: DocRef;
  label: string;
  path?: string;
  rank: number;
  source: PassageSource;
  text: string;
};

export type Retrieval = {
  loose: boolean;
  matched: Readonly<Record<PassageSource, number>>;
  passages: RetrievedPassage[];
  searched: Readonly<Record<PassageSource, boolean>>;
};

export type RetrieveOptions = { docs?: boolean; files?: boolean };

export type PassageSearch = (
  match: string,
  limit: number
) => Promise<RetrievedPassage[]>;

export const MAX_PASSAGES = 6;
export const MAX_PASSAGES_CHARS = 7000;
export const PASSAGE_SEPARATOR = "\n\n";
export const CANDIDATES = 24;
export const RELATIVE_CUT = 0.3;

export const passageBlock = (
  number: number,
  { label, text }: Pick<RetrievedPassage, "label" | "text">
): string => `[${number}] ${label}\n${text}`;

export const withinBudget = (
  ranked: readonly RetrievedPassage[],
  maxPassages = MAX_PASSAGES,
  maxChars = MAX_PASSAGES_CHARS
): RetrievedPassage[] => {
  const chosen: RetrievedPassage[] = [];
  let used = 0;

  for (const passage of ranked) {
    if (chosen.length >= maxPassages) break;

    const length =
      passageBlock(chosen.length + 1, passage).length +
      (chosen.length > 0 ? PASSAGE_SEPARATOR.length : 0);
    const repeated = chosen.some(
      ({ label, text }) => label === passage.label && text === passage.text
    );

    if (!repeated && used + length <= maxChars) {
      chosen.push(passage);
      used += length;
    }
  }

  return chosen;
};

export const docLabel = ({
  heading,
  title,
}: Pick<DocRef, "heading" | "title">): string =>
  heading && heading !== title ? `${title} › ${heading}` : title;

export const filePassages = (hits: readonly PassageHit[]): RetrievedPassage[] =>
  hits.map(({ path, rank, text }) => ({
    label: path,
    path,
    rank,
    source: "files",
    text,
  }));

export const docPassages = (
  hits: readonly DocPassageHit[]
): RetrievedPassage[] =>
  hits.map(({ file, heading, occurrence, origin, rank, text, title, url }) => ({
    doc: {
      file,
      heading,
      occurrence,
      origin,
      title,
      ...(url !== undefined && { url }),
    },
    label: docLabel({ heading, title }),
    rank,
    source: "docs",
    text,
  }));

const SOURCES: Readonly<Record<PassageSource, PassageSearch>> = {
  docs: async (match, limit) => docPassages(await searchAntDocs(match, limit)),
  files: async (match, limit) =>
    filePassages(await searchAntIndex(match, limit)),
};

const originOf = ({ doc, source }: RetrievedPassage): string =>
  doc ? `docs:${doc.origin}` : source;

const DOCUMENTATION = "docs:autonomi";

export const withinReach = (
  ranked: readonly RetrievedPassage[]
): RetrievedPassage[] => {
  const best = new Map<string, number>();

  ranked.forEach((passage) => {
    const origin = originOf(passage);

    if (!best.has(origin)) best.set(origin, passage.rank);
  });

  return ranked.filter(
    (passage) =>
      passage.rank >= RELATIVE_CUT * (best.get(originOf(passage)) ?? 0)
  );
};

const sectionOf = ({ file, heading, occurrence, title }: DocRef): string =>
  `${file}#${title}#${heading}#${occurrence}`;

export const oncePerSection = (
  ranked: readonly RetrievedPassage[]
): RetrievedPassage[] => {
  const seen = new Set<string>();

  return ranked.filter(({ doc }) => {
    if (!doc) return true;

    const section = sectionOf(doc);

    if (seen.has(section)) return false;

    seen.add(section);

    return true;
  });
};

export const bestOfEachFirst = (
  ranked: readonly RetrievedPassage[]
): RetrievedPassage[] => {
  const seen = new Set<string>();
  const seats: RetrievedPassage[] = [];
  const rest: RetrievedPassage[] = [];
  const documentation: RetrievedPassage[] = [];

  ranked.forEach((passage) => {
    const origin = originOf(passage);

    if (!seen.has(origin)) {
      seen.add(origin);
      seats.push(passage);
    } else if (origin === DOCUMENTATION) {
      documentation.push(passage);
    } else {
      rest.push(passage);
    }
  });

  return [...seats, ...rest, ...documentation];
};

const NONE_MATCHED: Readonly<Record<PassageSource, number>> = {
  docs: 0,
  files: 0,
};

export const retrieve = async (
  question: string,
  { docs = false, files = true }: RetrieveOptions = {},
  sources: Readonly<Record<PassageSource, PassageSearch>> = SOURCES
): Promise<Retrieval> => {
  const searched = { docs, files };
  const wanted = (["files", "docs"] as const).filter(
    (source) => searched[source]
  );
  const { loose, strict } = questionQuery(question);
  const ask = async (
    match: string
  ): Promise<Pick<Retrieval, "matched" | "passages">> => {
    const found = await Promise.all(
      wanted.map(
        async (source) =>
          [source, await sources[source](match, CANDIDATES)] as const
      )
    );

    return {
      matched: {
        ...NONE_MATCHED,
        ...Object.fromEntries(
          found.map(([source, passages]) => [source, passages.length])
        ),
      },
      passages: found
        .flatMap(([, passages]) => passages)
        .sort((a, b) => b.rank - a.rank),
    };
  };

  if (wanted.length === 0 || !strict) {
    return { loose: false, matched: NONE_MATCHED, passages: [], searched };
  }

  const strictHits = await ask(strict);
  const hits =
    strictHits.passages.length > 0 || !loose ? strictHits : await ask(loose);

  return {
    loose: hits !== strictHits,
    matched: hits.matched,
    passages: withinBudget(
      bestOfEachFirst(oncePerSection(withinReach(hits.passages)))
    ),
    searched,
  };
};

export const sourcesOf = ({
  passages,
}: Pick<Retrieval, "passages">): string[] => [
  ...new Set(
    passages.flatMap(({ path }) => (path === undefined ? [] : [path]))
  ),
];

const docKey = ({
  file,
  heading,
  occurrence,
  origin,
  title,
  url,
}: DocRef): string =>
  origin === "help"
    ? `${file}#${heading}#${occurrence}`
    : `${file}#${title}#${url ?? ""}`;

export const docSourcesOf = ({
  passages,
}: Pick<Retrieval, "passages">): DocRef[] => {
  const seen = new Set<string>();

  return passages.flatMap(({ doc }) => {
    if (!doc || seen.has(docKey(doc))) return [];

    seen.add(docKey(doc));

    return [doc];
  });
};

export const sourceLabel = (path: string): string => {
  if (path.startsWith(`${HOME}/`)) {
    const [top, ...rest] = path.slice(HOME.length + 1).split("/");

    if (isAntFolder(top) && rest.length > 0) return rest.join("/");
  }

  return basename(path);
};
