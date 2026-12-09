import { basename } from "path";
import processDirectory from "contexts/process/directory";
import { type Processes } from "contexts/process/types";
import { AI_WINDOW_ID, PROCESS_DELIMITER } from "utils/constants";


export type AntSubject = {
  app: string;
  file?: string;
  id: string;
  pid: string;
};

const fileOf = (url?: string): string | undefined => {
  const path = url?.startsWith("/") ? url.replace(/\/+$/, "") : "";

  return path || undefined;
};

export const subjectOf = (
  stackOrder: readonly string[],
  processes: Processes,
  directory: Readonly<Record<string, { title?: string }>> = processDirectory
): AntSubject | undefined => {
  for (const id of stackOrder) {
    const process = id === AI_WINDOW_ID ? undefined : processes[id];

    if (
      process &&
      !process.minimized &&
      !process.closing &&
      !process.dialogProcess
    ) {
      const [pid] = id.split(PROCESS_DELIMITER);
      const app = directory[pid]?.title || process.title;
      const file = fileOf(process.url);

      if (app) return { app, ...(file && { file }), id, pid };
    }
  }

  return undefined;
};

export const subjectText = ({ app, file }: AntSubject): string =>
  file ? `${basename(file)} in ${app}` : app;

export const subjectKey = ({ file = "", id }: AntSubject): string =>
  `${id}\n${file}`;
