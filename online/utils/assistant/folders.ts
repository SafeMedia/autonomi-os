import { HOME } from "utils/constants";


export const ANT_FOLDERS = [
  "Desktop",
  "Documents",
  "Downloads",
  "Music",
  "Pictures",
  "Videos",
] as const;

export type AntFolder = (typeof ANT_FOLDERS)[number];

export const ANT_NAME_ONLY_FOLDERS: ReadonlySet<AntFolder> = new Set([
  "Music",
  "Pictures",
  "Videos",
]);

export const antFolderPath = (folder: AntFolder): string => `${HOME}/${folder}`;

export const isAntFolder = (value: unknown): value is AntFolder =>
  typeof value === "string" &&
  (ANT_FOLDERS as readonly string[]).includes(value);

export const OS_APP_DATA_FOLDER = `${HOME}/AppData`;

export const ANT_DATA_FOLDER = `${OS_APP_DATA_FOLDER}/Ant`;

export const ANT_INDEX_FILE = `${ANT_DATA_FOLDER}/index.sqlite`;
