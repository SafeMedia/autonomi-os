import { type AntIndexEngine, workerEngine } from "utils/assistant";
import { type DocPassageHit, type DocsOrigin } from "utils/assistant/docsDb";
import { withBasePath } from "utils/basePath";
import { getSettings } from "utils/settings";


export const ANT_DOCS_PATH = "/System/Ant/docs.sqlite";
export const ANT_DOCS_SNAPSHOT_PATH = "/System/Ant/docs/SNAPSHOT.json";

export type AntDocsServices = {
  createEngine: () => AntIndexEngine;
  fetchBytes: (url: string) => Promise<Uint8Array>;
};

const fetchOwnFile = async (url: string): Promise<Uint8Array> => {
  const response = await fetch(url);

  if (!response.ok) throw new Error(`${url}: ${response.status}`);

  return new Uint8Array(await response.arrayBuffer());
};

const DEFAULT_SERVICES: AntDocsServices = {
  createEngine: () => workerEngine("Ant's knowledge"),
  fetchBytes: fetchOwnFile,
};

let services = DEFAULT_SERVICES;
let engine: AntIndexEngine | undefined;
let opening: Promise<boolean> | undefined;

const ownUrl = (path: string): string =>
  typeof window === "undefined"
    ? withBasePath(path)
    : new URL(withBasePath(path), window.location.href).href;

export const antDocsOrigins = (): DocsOrigin[] => {
  const { antDocs, antHelp } = getSettings();

  return [
    ...(antDocs ? (["autonomi"] as const) : []),
    ...(antHelp ? (["help"] as const) : []),
  ];
};

export const isAntDocsOn = (): boolean => antDocsOrigins().length > 0;

const openDocs = (): Promise<boolean> => {
  opening ??= (async (): Promise<boolean> => {
    let current: AntIndexEngine | undefined;

    try {
      const bytes = await services.fetchBytes(ownUrl(ANT_DOCS_PATH));

      current = services.createEngine();
      await current.request(
        {
          bytes,
          type: "docsOpen",
          wasmUrl: ownUrl("/System/sql.js/sql-wasm.wasm"),
        },
        [bytes.buffer]
      );
      engine = current;

      return true;
    } catch {
      current?.terminate();
      opening = undefined;

      return false;
    }
  })();

  return opening;
};

export const searchAntDocs = async (
  match: string,
  limit: number
): Promise<DocPassageHit[]> => {
  const origins = antDocsOrigins();

  if (origins.length === 0 || !(await openDocs()) || !engine) return [];

  try {
    return await engine.request({
      limit,
      match,
      origins,
      type: "docsSearch",
    });
  } catch {
    return [];
  }
};

export type AntDocsSnapshot = {
  date: string;
  includedBy?: Readonly<Record<string, string>>;
  licences: Readonly<Record<string, string>>;
  sources: string[];
};

const NOT_STATED = "Not stated by the site";

type ListedSource = { includedBy?: unknown; licence?: unknown; name: string };

const isStated = (licence: unknown): licence is string =>
  typeof licence === "string" && licence !== "" && licence !== NOT_STATED;

export const readAntDocsSnapshot = async (
  fetchBytes = services.fetchBytes
): Promise<AntDocsSnapshot | undefined> => {
  try {
    const { date, sources } = JSON.parse(
      new TextDecoder().decode(await fetchBytes(ownUrl(ANT_DOCS_SNAPSHOT_PATH)))
    ) as {
      date?: unknown;
      sources?: { includedBy?: unknown; licence?: unknown; name?: unknown }[];
    };
    const named = (Array.isArray(sources) ? sources : []).filter(
      (source): source is ListedSource => typeof source?.name === "string"
    );
    const decisions = named.flatMap(
      ({ includedBy, licence, name }): [string, string][] =>
        !isStated(licence) &&
        typeof includedBy === "string" &&
        includedBy !== ""
          ? [[name, includedBy]]
          : []
    );

    return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? {
          date,
          ...(decisions.length > 0 && {
            includedBy: Object.fromEntries(decisions),
          }),
          licences: Object.fromEntries(
            named.flatMap(({ licence, name }): [string, string][] =>
              isStated(licence) ? [[name, licence]] : []
            )
          ),
          sources: named.map(({ name }) => name),
        }
      : undefined;
  } catch {
    return undefined;
  }
};

let snapshotRead: Promise<AntDocsSnapshot | undefined> | undefined;

export const antDocsSnapshot = (): Promise<AntDocsSnapshot | undefined> => {
  if (!snapshotRead) {
    const reading = readAntDocsSnapshot();

    snapshotRead = reading;
    reading.then((snapshot) => {
      if (!snapshot && snapshotRead === reading) snapshotRead = undefined;
    });
  }

  return snapshotRead;
};

export const configureAntDocs = (next: Partial<AntDocsServices>): void => {
  services = { ...DEFAULT_SERVICES, ...next };
};

export const resetAntDocs = (): void => {
  engine?.terminate();
  engine = undefined;
  opening = undefined;
  snapshotRead = undefined;
  services = DEFAULT_SERVICES;
};
