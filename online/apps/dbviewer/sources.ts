import { KIND_EXTENSIONS, SOURCE_KINDS, type SourceKind } from "apps/dbviewer/kinds";


export const SOURCES_VERSION = 1;
export const MAX_SOURCES = 500;
export const MAX_RECENT = 20;
export const MAX_VERSIONS = 100;
export const MAX_NAME_LENGTH = 200;
export const NOT_JSON_TEXT = "The record of sources is not a JSON file.";
export const NOT_A_RECORD_TEXT = "The file is not DBViewer's record of sources.";
export const WRONG_VERSION_TEXT = "The record of sources is of a version DBViewer does not read.";

export type SourceVersion = {
  address: string;
  at: string;
  size?: number;
};

export type SourceRecord = {
  addedAt: string;
  address?: string;
  extra?: Readonly<Record<string, unknown>>;
  file: string;
  id: string;
  inSearch: boolean;
  kind: SourceKind;
  name: string;
  openedAt?: string;
  size?: number;
  versions: SourceVersion[];
};

export type SourcesIndex = {
  extra?: Readonly<Record<string, unknown>>;
  recent: string[];
  sources: SourceRecord[];
  version: typeof SOURCES_VERSION;
};

export type ParsedSources = { index: SourcesIndex } | { problem: string };

type Raw = Record<string, unknown>;

const KNOWN_SOURCE_FIELDS = new Set([
  "addedAt",
  "address",
  "file",
  "id",
  "inSearch",
  "kind",
  "name",
  "openedAt",
  "size",
  "versions",
]);
const KNOWN_INDEX_FIELDS = new Set(["recent", "sources", "version"]);
const ADDRESS_PATTERN = /^[0-9a-f]{64}$/i;
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAddress = (value: unknown): value is string =>
  typeof value === "string" && ADDRESS_PATTERN.test(value);

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;

const isTime = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const isSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const isPlainFile = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= 1024 &&
  value.split("/").every((part) => part !== "" && part !== "." && part !== "..");

const extraOf = (raw: Raw, known: ReadonlySet<string>): Raw | undefined => {
  const extra = Object.fromEntries(
    Object.entries(raw).filter(([key]) => !known.has(key))
  );

  return Object.keys(extra).length > 0 ? extra : undefined;
};

const versionOf = (value: unknown): SourceVersion | undefined =>
  isRecord(value) && isAddress(value.address) && isTime(value.at)
    ? {
        address: value.address.toLowerCase(),
        at: value.at,
        ...(isSize(value.size) && { size: value.size }),
      }
    : undefined;

const sourceOf = (value: unknown): SourceRecord | undefined => {
  if (!isRecord(value)) return undefined;

  const {
    addedAt,
    address,
    file,
    id,
    inSearch,
    kind,
    name,
    openedAt,
    size,
    versions,
  } = value;

  if (
    !isText(id, 64) ||
    !isText(name, MAX_NAME_LENGTH) ||
    !isPlainFile(file) ||
    !SOURCE_KINDS.includes(kind as SourceKind)
  ) {
    return undefined;
  }

  const extra = extraOf(value, KNOWN_SOURCE_FIELDS);

  return {
    addedAt: isTime(addedAt) ? addedAt : new Date(0).toISOString(),
    ...(isAddress(address) && { address: address.toLowerCase() }),
    ...(extra && { extra }),
    file,
    id,
    inSearch: inSearch !== false,
    kind: kind as SourceKind,
    name,
    ...(isTime(openedAt) && { openedAt }),
    ...(isSize(size) && { size }),
    versions: Array.isArray(versions)
      ? versions.flatMap((entry) => {
          const version = versionOf(entry);

          return version ? [version] : [];
        }).slice(-MAX_VERSIONS)
      : [],
  };
};

export const parseSources = (text: string): ParsedSources => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text.codePointAt(0) === 0xfe_ff ? text.slice(1) : text);
  } catch {
    return { problem: NOT_JSON_TEXT };
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.sources)) {
    return { problem: NOT_A_RECORD_TEXT };
  }
  if (parsed.version !== SOURCES_VERSION) return { problem: WRONG_VERSION_TEXT };

  const seen = new Set<string>();
  const sources = parsed.sources
    .flatMap((entry) => {
      const source = sourceOf(entry);

      if (!source || seen.has(source.id)) return [];
      seen.add(source.id);

      return [source];
    })
    .slice(0, MAX_SOURCES);
  const recent = Array.isArray(parsed.recent)
    ? parsed.recent.filter((query): query is string => isText(query, 500)).slice(0, MAX_RECENT)
    : [];
  const extra = extraOf(parsed, KNOWN_INDEX_FIELDS);

  return { index: { ...(extra && { extra }), recent, sources, version: SOURCES_VERSION } };
};

export const serializeSources = (index: SourcesIndex): string =>
  `${JSON.stringify(
    {
      ...index.extra,
      recent: index.recent,
      sources: index.sources.map(({ extra, ...source }) => ({ ...extra, ...source })),
      version: SOURCES_VERSION,
    },
    undefined,
    2
  )}\n`;

export const emptySources = (): SourcesIndex => ({
  recent: [],
  sources: [],
  version: SOURCES_VERSION,
});

export const newSourceId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(12));

  return `s-${[...bytes].map((byte) => BASE32[byte % 32]).join("")}`;
};

export const fileNameFor = (address: string, kind: SourceKind): string =>
  `${address.slice(0, 8)}${KIND_EXTENSIONS[kind][0]}`;

export const sourceById = (index: SourcesIndex, id: string): SourceRecord | undefined =>
  index.sources.find((source) => source.id === id);

export const sourceByAddress = (index: SourcesIndex, address: string): SourceRecord | undefined => {
  const wanted = address.toLowerCase();

  return index.sources.find(
    (source) => source.address === wanted || source.versions.some((version) => version.address === wanted)
  );
};

export const sourceByFile = (index: SourcesIndex, file: string): SourceRecord | undefined =>
  index.sources.find((source) => source.file === file);

export const upsertSource = (index: SourcesIndex, source: SourceRecord): SourcesIndex => ({
  ...index,
  sources: index.sources.some(({ id }) => id === source.id)
    ? index.sources.map((listed) => (listed.id === source.id ? source : listed))
    : [...index.sources, source].slice(-MAX_SOURCES),
});

export const updateSource = (
  index: SourcesIndex,
  id: string,
  change: (source: SourceRecord) => SourceRecord
): SourcesIndex => ({
  ...index,
  sources: index.sources.map((source) => (source.id === id ? change(source) : source)),
});

export const removeSource = (index: SourcesIndex, id: string): SourcesIndex => ({
  ...index,
  sources: index.sources.filter((source) => source.id !== id),
});

export const withVersion = (
  index: SourcesIndex,
  id: string,
  version: SourceVersion
): SourcesIndex =>
  updateSource(index, id, (source) => ({
    ...source,
    address: version.address,
    versions: [...source.versions, version].slice(-MAX_VERSIONS),
  }));

export const noteOpened = (index: SourcesIndex, id: string, at = new Date().toISOString()): SourcesIndex =>
  updateSource(index, id, (source) => ({ ...source, openedAt: at }));

export const lastOpenedAt = (source: SourceRecord): string => source.openedAt ?? source.addedAt;

export const noteRecentQuery = (index: SourcesIndex, query: string): SourcesIndex => {
  const clean = query.trim();

  if (!clean) return index;

  return {
    ...index,
    recent: [clean, ...index.recent.filter((kept) => kept !== clean)].slice(0, MAX_RECENT),
  };
};
