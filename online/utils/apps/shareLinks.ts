import { autonomiAddressOf } from "utils/apps/autonomiLinks";
import { type LaunchLink } from "utils/apps/protocol";
import { legacyAppPid, processIdFor } from "utils/apps/registryState";
import { BASE_PATH } from "utils/basePath";
import { PACKAGE_DATA } from "utils/constants";


export const LINK_APP_PARAM = "app";
export const LINK_ADDRESS_PARAM = "address";
export const LINK_OLD_ADDRESS_PARAM = "autonomiAddress";
export const LINK_PLAYLIST_PARAM = "playlist";
export const LINK_CATALOG_PARAM = "catalog";
const PLAYLIST_APPS = new Set(["automusic", "autotube"]);
export const LINK_RENAME_PARAM = "rename";
export const LINK_START_PARAM = "t";
export const LINK_SYSTEM_PARAM = "system";
export const LINK_TITLE_PARAM = "title";
export const LINK_URL_PARAM = "url";

export const LINK_TITLE_MAX_LENGTH = 200;
export const LINK_RENAME_MAX_LENGTH = 255;
export const LINK_START_MAX = 99 * 3600 + 59 * 60 + 59;
const LINK_APP_MAX_LENGTH = 100;

export const PUBLIC_OS_URL = `${PACKAGE_DATA.author.url}/`;

export const LINK_APP_ALIASES: Readonly<Record<string, string>> = {
  flash: "ruffle",
};

export const OS_APP_ALIASES: Readonly<Record<string, string>> = {
  download: "AutonomiDownload",
  upload: "AutonomiAddFile",
};

const OS_APP_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(OS_APP_ALIASES).map(([name, pid]) => [pid.toLowerCase(), name])
);

const LINK_APP_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(LINK_APP_ALIASES).map(([name, identity]) => [identity, name])
);

const HIDDEN_CHARACTERS = /[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
const HIDDEN_CHARACTER = /[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
const PLAIN_SECONDS = /^\d{1,6}$/;
const CLOCK_TIME = /^(?:(\d{1,2})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s)?$/i;
const LOOPBACK_HOST =
  /^(?:localhost|.+\.localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1|0\.0\.0\.0)$/i;

export const linkTitleOf = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;

  const title = [
    ...value.replace(HIDDEN_CHARACTERS, " ").replace(/\s+/gu, " ").trim(),
  ]
    .slice(0, LINK_TITLE_MAX_LENGTH)
    .join("")
    .trim();

  return title || undefined;
};

export const linkStartOf = (value: unknown): number | undefined => {
  let seconds: number | undefined;

  if (typeof value === "number") {
    seconds = Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  } else if (typeof value === "string") {
    const text = value.trim();

    if (PLAIN_SECONDS.test(text)) seconds = Number(text);
    else {
      const [whole, hours, minutes, rest] = CLOCK_TIME.exec(text) ?? [];

      if (whole) {
        seconds =
          Number(hours ?? 0) * 3600 +
          Number(minutes ?? 0) * 60 +
          Number(rest ?? 0);
      }
    }
  }

  return seconds && seconds <= LINK_START_MAX ? seconds : undefined;
};

export const linkFileNameOf = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;

  const name = value.trim();

  return name &&
    [...name].length <= LINK_RENAME_MAX_LENGTH &&
    !/[/\\]/.test(name) &&
    !/^\.+$/.test(name) &&
    !HIDDEN_CHARACTER.test(name)
    ? name
    : undefined;
};

export const linkSystemOf = (value: unknown): string | undefined => {
  const system = typeof value === "string" ? value.trim().toLowerCase() : "";

  return /^[\da-z][\da-z-]{0,31}$/.test(system) ? system : undefined;
};

export const checkedLink = ({
  address,
  playlist,
  rename,
  start,
  system,
  title,
}: {
  address?: unknown;
  playlist?: unknown;
  rename?: unknown;
  start?: unknown;
  system?: unknown;
  title?: unknown;
}): LaunchLink | undefined => {
  const file = autonomiAddressOf(address);
  const catalog = autonomiAddressOf(playlist);

  if (!file && !catalog) return undefined;

  const seconds = linkStartOf(start);
  const name = linkTitleOf(title);
  const runsOn = file ? linkSystemOf(system) : undefined;
  const savedAs = file ? linkFileNameOf(rename) : undefined;

  return {
    ...(file && { address: file }),
    ...(catalog && { playlist: catalog }),
    ...(savedAs && { rename: savedAs }),
    ...(seconds !== undefined && { start: seconds }),
    ...(runsOn && { system: runsOn }),
    ...(name && { title: name }),
  };
};

export type ParsedLink = {
  app?: string;
  link?: LaunchLink;
  url?: string;
};

export const linkFromSearch = (search: string): ParsedLink => {
  const params = new URLSearchParams(search);
  const app = params.get(LINK_APP_PARAM)?.trim().slice(0, LINK_APP_MAX_LENGTH);
  const url = params.get(LINK_URL_PARAM) ?? "";
  const link = checkedLink({
    address:
      params.get(LINK_ADDRESS_PARAM) ||
      params.get(LINK_OLD_ADDRESS_PARAM) ||
      undefined,
    playlist:
      params.get(LINK_PLAYLIST_PARAM) ||
      params.get(LINK_CATALOG_PARAM) ||
      undefined,
    rename: params.get(LINK_RENAME_PARAM) ?? undefined,
    start: params.get(LINK_START_PARAM) ?? undefined,
    system: params.get(LINK_SYSTEM_PARAM) ?? undefined,
    title: params.get(LINK_TITLE_PARAM) ?? undefined,
  });

  return {
    ...(app && { app }),
    ...(link && { link }),
    ...(url && { url }),
  };
};

const VISIT_PARAMS = [
  LINK_APP_PARAM,
  LINK_ADDRESS_PARAM,
  LINK_CATALOG_PARAM,
  LINK_OLD_ADDRESS_PARAM,
  LINK_PLAYLIST_PARAM,
  LINK_URL_PARAM,
];

export const isLinkVisit = (search: string): boolean => {
  const params = new URLSearchParams(search);

  return VISIT_PARAMS.some((name) => Boolean(params.get(name)?.trim()));
};

export const shareBaseFor = (
  { hostname, origin }: Pick<Location, "hostname" | "origin">,
  basePath: string = BASE_PATH
): string =>
  LOOPBACK_HOST.test(hostname) ? PUBLIC_OS_URL : `${origin}${basePath}/`;

export const linkAppName = (identity: string): string =>
  LINK_APP_NAMES[identity] ?? OS_APP_NAMES[identity] ?? identity;

export const shareUrlFor = (
  link: LaunchLink,
  identity: string | undefined,
  base: string
): string => {
  const params = new URLSearchParams();

  if (identity) params.set(LINK_APP_PARAM, linkAppName(identity));
  if (link.address) params.set(LINK_ADDRESS_PARAM, link.address);
  if (link.playlist) {
    params.set(
      identity && PLAYLIST_APPS.has(identity)
        ? LINK_PLAYLIST_PARAM
        : LINK_CATALOG_PARAM,
      link.playlist
    );
  }
  if (link.start) params.set(LINK_START_PARAM, String(link.start));
  if (link.system && link.address) params.set(LINK_SYSTEM_PARAM, link.system);

  const savedAs = link.address ? linkFileNameOf(link.rename) : undefined;

  if (savedAs) params.set(LINK_RENAME_PARAM, savedAs);
  if (link.title) params.set(LINK_TITLE_PARAM, link.title);

  return `${base}?${params.toString()}`;
};

export const linkedAppPid = (
  name: string,
  directory: Readonly<Record<string, { dialogProcess?: boolean }>>
): string | undefined => {
  const lowerName = name.toLowerCase();
  const named = Object.keys(directory).find(
    (pid) => !directory[pid].dialogProcess && pid.toLowerCase() === lowerName
  );

  if (named) return named;

  const aliased = OS_APP_ALIASES[lowerName];

  if (aliased && directory[aliased] && !directory[aliased].dialogProcess) {
    return aliased;
  }

  const legacy = legacyAppPid(name);

  if (legacy) return legacy;

  const pack = processIdFor(LINK_APP_ALIASES[lowerName] ?? lowerName);

  return directory[pack] && !directory[pack].dialogProcess ? pack : undefined;
};

export const linkToThisOs = (
  href: string,
  { href: pageHref, origin }: Pick<Location, "href" | "origin">,
  basePath: string = BASE_PATH
): ParsedLink | undefined => {
  let url: URL;

  try {
    url = new URL(href, pageHref);
  } catch {
    return undefined;
  }

  const at = `${url.origin}${url.pathname.replace(/\/$/, "")}/`;
  const ours = [`${origin}${basePath}/`, PUBLIC_OS_URL];

  if (!ours.includes(at) || !isLinkVisit(url.search)) return undefined;

  const { app, link } = linkFromSearch(url.search);

  return link ? { ...(app && { app }), link } : undefined;
};
