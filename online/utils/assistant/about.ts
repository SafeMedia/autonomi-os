import { basename } from "path";
import { firstAntPassages, searchAntIndex } from "utils/assistant";
import { questionQuery } from "utils/assistant/fts";
import {
  filePassages,
  type Retrieval,
  retrieve,
  type RetrievedPassage,
  type RetrieveOptions,
  withinBudget,
} from "utils/assistant/retrieve";


export const MAX_PREFERRED = 3;
export const MAX_FIRST = 2;
export const MAX_NAME_CHARS = 80;

const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu;

const plainName = (name: string): string =>
  name
    .replaceAll(UNPRINTABLE, " ")
    .replaceAll("===", "= = =")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_CHARS)
    .trim();

export type AboutFacts = { app?: string; file?: string };

export const contextLine = ({ app, file }: AboutFacts): string => {
  const fileName = file ? plainName(basename(file)) : "";
  const appName = app ? plainName(app) : "";

  if (fileName && appName) {
    return `The user is looking at ${fileName} in ${appName}.`;
  }

  return fileName || appName
    ? `The user is looking at ${fileName || appName}.`
    : "";
};

export type PreferredSearch = (
  path: string,
  match: string | undefined,
  limit: number
) => Promise<RetrievedPassage[]>;

const INDEX_SEARCH: PreferredSearch = async (path, match, limit) =>
  filePassages(
    match
      ? await searchAntIndex(match, limit, path)
      : await firstAntPassages(path, limit)
  );

export const preferredPassages = async (
  question: string,
  path: string,
  search: PreferredSearch = INDEX_SEARCH
): Promise<RetrievedPassage[]> => {
  const { loose, strict } = questionQuery(question);
  const strictHits = strict ? await search(path, strict, MAX_PREFERRED) : [];

  if (strictHits.length > 0) return strictHits;

  const looseHits = loose ? await search(path, loose, MAX_PREFERRED) : [];

  return looseHits.length > 0 ? looseHits : search(path, undefined, MAX_FIRST);
};

export const retrieveAbout = async (
  question: string,
  options: RetrieveOptions,
  file?: string,
  retrieveAll: typeof retrieve = retrieve,
  search: PreferredSearch = INDEX_SEARCH
): Promise<Retrieval> => {
  const retrieval = await retrieveAll(question, options);

  if (!file || !retrieval.searched.files) return retrieval;

  const preferred = await preferredPassages(question, file, search);

  return preferred.length > 0
    ? {
        ...retrieval,
        passages: withinBudget([...preferred, ...retrieval.passages]),
      }
    : retrieval;
};
