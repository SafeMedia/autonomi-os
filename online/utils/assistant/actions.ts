import { basename } from "path";
import { isAppDataPath } from "utils/apps/fileHandles";
import { isAntFolder } from "utils/assistant/folders";
import { normalizeToken, questionQuery } from "utils/assistant/fts";
import { MAX_PASSAGES, type Retrieval } from "utils/assistant/retrieve";
import { HOME } from "utils/constants";


export type AntContext = {
  app?: string;
  file?: string;
  name?: string;
};

export type AntAction =
  | { kind: "openApp"; pid: string; title: string }
  | { kind: "search"; text: string }
  | { kind: "uploadPrice"; path: string };

export type NamedApp = { pid: string; title: string };

export const MAX_ACTIONS = 3;
const MIN_TITLE_LENGTH = 3;

export const nameableApps = (
  directory: Readonly<
    Record<string, { dialogProcess?: boolean; title?: string }>
  >
): NamedApp[] =>
  Object.entries(directory).flatMap(([pid, { dialogProcess, title = "" }]) =>
    !dialogProcess && normalizeToken(title).length >= MIN_TITLE_LENGTH
      ? [{ pid, title }]
      : []
  );

const wordsOf = (text: string): string => ` ${normalizeToken(text)} `;

export const appsNamedIn = (
  question: string,
  apps: readonly NamedApp[]
): NamedApp[] => {
  const words = wordsOf(question);
  const taken: { app: NamedApp; end: number; start: number }[] = [];

  [...apps]
    .sort((a, b) => wordsOf(b.title).length - wordsOf(a.title).length)
    .forEach((app) => {
      const title = wordsOf(app.title);
      const start = words.indexOf(title);
      const end = start + title.length - 1;

      if (
        start !== -1 &&
        !taken.some(
          (other) =>
            other.app.pid === app.pid ||
            (start < other.end && end > other.start)
        )
      ) {
        taken.push({ app, end, start });
      }
    });

  return taken.sort((a, b) => a.start - b.start).map(({ app }) => app);
};

const UPLOADING =
  /\b(?:upload(?:s|ed|ing)?|shar(?:e|es|ed|ing)|publish(?:es|ed|ing)?)\b/i;

export const isAboutUploading = (question: string): boolean =>
  UPLOADING.test(question);

export const isUsersFile = (path: string): boolean => {
  if (!path.startsWith(`${HOME}/`) || isAppDataPath(path)) return false;

  const names = path.slice(HOME.length + 1).split("/");

  return (
    names.length > 1 &&
    isAntFolder(names[0]) &&
    !names.some((name) => !name || name.startsWith("."))
  );
};

export type ActionFacts = {
  apps: readonly NamedApp[];
  context?: AntContext;
  filesOn: boolean;
  matched?: Retrieval["matched"];
  question: string;
  sources: readonly string[];
};

const SHOWN_ORDER: Readonly<Record<AntAction["kind"], number>> = {
  openApp: 0,
  search: 2,
  uploadPrice: 1,
};

export const offerActions = ({
  apps,
  context,
  filesOn,
  matched,
  question,
  sources,
}: ActionFacts): AntAction[] => {
  const priceFile = isAboutUploading(question)
    ? [...sources, ...(context?.file ? [context.file] : [])].find(isUsersFile)
    : undefined;
  const { terms } = questionQuery(question);
  const searchable =
    filesOn && (matched?.files ?? 0) > MAX_PASSAGES && terms.length > 0;
  const offered: AntAction[] = [
    ...(priceFile
      ? [{ kind: "uploadPrice", path: priceFile } satisfies AntAction]
      : []),
    ...appsNamedIn(question, apps).map(
      ({ pid, title }) => ({ kind: "openApp", pid, title }) satisfies AntAction
    ),
    ...(searchable
      ? [{ kind: "search", text: terms.join(" ") } satisfies AntAction]
      : []),
  ];

  return offered
    .slice(0, MAX_ACTIONS)
    .sort((a, b) => SHOWN_ORDER[a.kind] - SHOWN_ORDER[b.kind]);
};

export const actionLabel = (action: AntAction): string => {
  switch (action.kind) {
    case "openApp":
      return `Open ${action.title}`;
    case "search":
      return `Search files for "${action.text}"`;
    default:
      return `Show the upload price of ${basename(action.path)}`;
  }
};
