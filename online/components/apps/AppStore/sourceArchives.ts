import { displayText } from "components/apps/AppStore/functions";
import { normalizeAutonomiAddress } from "utils/apps/autonomiSource";
import { withBasePath } from "utils/basePath";
import { getFormattedSize } from "utils/functions";
import { sayInConsole } from "utils/sayInConsole";


export const SOURCES_INDEX_URL = "/packs/sources.json";
export const SOURCES_HEADING = "Source code";
export const SOURCES_NOTE =
  "The source of the parts of Autonomi OS under the GPL and similar licenses, as those licenses require. Download saves an archive from the Autonomi network to this computer, as a download of the browser; nothing is paid.";
export const NO_SOURCES_TEXT = "No source archives are listed.";
export const SOURCES_FAILED_TEXT =
  "The list of source archives could not be loaded.";
export const ANOTHER_DOWNLOAD_TEXT =
  "Another archive is downloading: one download runs at a time.";
export const SHOW_DETAILS_LABEL = "Show checksum and address";
export const HIDE_DETAILS_LABEL = "Hide checksum and address";
export const leftOutText = (count: number): string =>
  `${count} ${count === 1 ? "entry was" : "entries were"} left out: see the console.`;

const MAX_SOURCES = 50;
const ID_PATTERN = /^[\da-z][\d.a-z-]{0,62}$/;
const FILE_NAME_PATTERN =
  /^[\da-z][\w.-]{0,127}\.(?:tar|tar\.gz|tar\.xz|tgz|zip)$/i;
const SHA256_PATTERN = /^[a-f\d]{64}$/;
const MAX_SIZE = 8 * 1024 ** 3;
const MAX_TEXT = 300;
const MAX_DESCRIPTION = 500;

export type SourceArchive = {
  autonomi: string;
  description: string;
  fileName: string;
  id: string;
  licenses: string;
  name: string;
  sha256: string;
  size: number;
};

export type SourceCatalog = {
  archives: SourceArchive[];
  failed: boolean;
  leftOut: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const entryFault = (entry: Record<string, unknown>): string | undefined => {
  const { autonomi, description, fileName, id, licenses, name, sha256, size } =
    entry;

  if (typeof id !== "string" || !ID_PATTERN.test(id)) return "has no id";
  if (typeof name !== "string" || !displayText(name, MAX_TEXT)) {
    return "has no name";
  }
  if (
    typeof description !== "string" ||
    !displayText(description, MAX_DESCRIPTION)
  ) {
    return "has no description";
  }
  if (typeof fileName !== "string" || !FILE_NAME_PATTERN.test(fileName)) {
    return "has no archive file name (a .tar, .tar.gz, .tar.xz, .tgz or .zip)";
  }
  if (
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > MAX_SIZE
  ) {
    return "has no size in bytes";
  }
  if (typeof sha256 !== "string" || !SHA256_PATTERN.test(sha256)) {
    return "has no SHA-256 (64 lower-case hex digits)";
  }
  if (!normalizeAutonomiAddress(autonomi)) return "has no Autonomi address";
  if (typeof licenses !== "string" || !displayText(licenses, MAX_TEXT)) {
    return "names no licenses";
  }

  return undefined;
};

export const parseSourceArchives = (value: unknown): SourceArchive[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();

  return value.slice(0, MAX_SOURCES).flatMap((entry: unknown, index) => {
    const fault = isRecord(entry) ? entryFault(entry) : "is not an object";

    if (fault !== undefined) {
      sayInConsole(
        `App Store: entry ${index + 1} of the list of source archives (${SOURCES_INDEX_URL}) is left out: it ${fault}`
      );

      return [];
    }

    const listed = entry as Record<string, unknown> & SourceArchive;

    if (seen.has(listed.id)) {
      sayInConsole(
        `App Store: entry ${index + 1} of the list of source archives (${SOURCES_INDEX_URL}) is left out: its id "${listed.id}" is listed before`
      );

      return [];
    }

    seen.add(listed.id);

    return [
      {
        autonomi: normalizeAutonomiAddress(listed.autonomi) ?? "",
        description: displayText(listed.description, MAX_DESCRIPTION),
        fileName: listed.fileName,
        id: listed.id,
        licenses: displayText(listed.licenses, MAX_TEXT),
        name: displayText(listed.name, MAX_TEXT),
        sha256: listed.sha256,
        size: listed.size,
      },
    ];
  });
};

type FetchJson = (url: string) => Promise<Response>;

const revalidated: FetchJson = (url) => fetch(url, { cache: "no-cache" });

export const loadSourceArchives = async (
  fetchJson: FetchJson = revalidated
): Promise<SourceCatalog> => {
  try {
    const response = await fetchJson(withBasePath(SOURCES_INDEX_URL));

    if (response.status === 404) {
      return { archives: [], failed: false, leftOut: 0 };
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const listed: unknown = await response.json();
    const archives = parseSourceArchives(listed);

    return {
      archives,
      failed: false,
      leftOut: Array.isArray(listed)
        ? Math.min(listed.length, MAX_SOURCES) - archives.length
        : 0,
    };
  } catch (error) {
    sayInConsole(
      `App Store: the list of source archives (${SOURCES_INDEX_URL}) could not be read: ${(error as Error).message}`
    );

    return { archives: [], failed: true, leftOut: 0 };
  }
};

export const contentTypeOf = (fileName: string): string => {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".tar")) return "application/x-tar";
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    return "application/gzip";
  }
  if (lower.endsWith(".tar.xz")) return "application/x-xz";

  return "application/octet-stream";
};

export const factsText = ({
  fileName,
  licenses,
  size,
}: Pick<SourceArchive, "fileName" | "licenses" | "size">): string =>
  `${fileName} · ${getFormattedSize(size)} · Licenses: ${licenses}`;

export type SourceDownloadState =
  | {
      id: string;
      kind: "active";
      phase: "connecting" | "downloading" | "starting";
      served: number;
      size: number;
    }
  | { id: string; kind: "cancelled" }
  | { id: string; kind: "done"; size: number }
  | { id: string; kind: "failed"; message: string };

export const downloadText = (
  state: SourceDownloadState,
  fileName: string
): string => {
  if (state.kind === "cancelled") return "The download was cancelled.";
  if (state.kind === "failed") return `Stopped: ${state.message}.`;
  if (state.kind === "done") {
    return `Downloaded: the browser saved ${fileName} (${getFormattedSize(state.size)}) with your downloads.`;
  }
  if (state.phase === "connecting") {
    return "Connecting to the Autonomi network and finding the archive…";
  }
  if (state.phase === "starting") {
    return "Found: the browser is starting the download…";
  }

  return `Downloading ${fileName} to this computer: ${getFormattedSize(state.served)} of ${getFormattedSize(state.size)}`;
};
