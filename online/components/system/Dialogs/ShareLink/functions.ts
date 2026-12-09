import { type LaunchLink } from "utils/apps/protocol";
import {
  PUBLIC_OS_URL,
  shareBaseFor,
  shareUrlFor,
} from "utils/apps/shareLinks";


export const SHARE_LINK_PID = "ShareLink";

export const SHARE_TITLE = "Share";
export const COPY_LABEL = "Copy link";
export const COPIED_LABEL = "Copied";
export const SHARE_SHEET_LABEL = "Share…";
export const CLOSE_LABEL = "Close";
export const LINK_LABEL = "Link";
export const COPY_REFUSED_TEXT =
  "Copying was refused: the link is selected, copy it with the keyboard.";

export const clockTime = (seconds: number): string => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
};

export const startLabel = (seconds: number): string =>
  `Start at ${clockTime(seconds)}`;

export const shareText = (name: string, title?: string): string =>
  title
    ? `Anyone with this link can open \u201C${title}\u201D in ${name}.`
    : `Anyone with this link can open it in ${name}.`;

export const PUBLIC_OS_HOST = new URL(PUBLIC_OS_URL).host;

export const PUBLIC_OS_TEXT = `This OS runs on this computer, so the link opens Autonomi OS at ${PUBLIC_OS_HOST}.`;

export const leadsElsewhere = (
  location: Pick<Location, "hostname" | "origin">,
  basePath?: string
): boolean => !shareBaseFor(location, basePath).startsWith(location.origin);

export const shownLink = (
  link: LaunchLink,
  withStart: boolean,
  identity: string | undefined,
  location: Pick<Location, "hostname" | "origin">
): string =>
  shareUrlFor(
    withStart ? link : { ...link, start: undefined },
    identity,
    shareBaseFor(location)
  );

export const SHARE_WINDOW_WIDTH = 460;

export const shareWindowHeight = (
  hasStart: boolean,
  elsewhere: boolean
): number => 148 + (hasStart ? 26 : 0) + (elsewhere ? 34 : 0);

export const canShareSheet = (url: string): boolean => {
  if (typeof navigator.share !== "function") return false;

  try {
    return typeof navigator.canShare === "function"
      ? navigator.canShare({ url })
      : true;
  } catch {
    return false;
  }
};
