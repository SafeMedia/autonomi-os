import { relative } from "path";
import { openInBrowserTab } from "components/apps/Settings/connectionsNotice";
import { getProcessByFileExtension } from "components/system/Files/FileEntry/functions";
import { useProcessesActions } from "contexts/process";
import { useSessionActions } from "contexts/session";
import { openLinked } from "hooks/useUrlLoader";
import { autonomiAddressOf, isAutonomiScheme } from "utils/apps/autonomiLinks";
import { linkToThisOs } from "utils/apps/shareLinks";
import { stripBasePath } from "utils/basePath";
import { getExtension, haltEvent, isYouTubeUrl } from "utils/functions";

const allowedCorsDomains = new Set(["wikipedia.org", "archive.org"]);

export const isCorsUrl = (url?: string): boolean => {
  if (!url) return false;

  try {
    const { hostname } = new URL(url);
    const [, domain, tld] = hostname.split(".");

    return (
      allowedCorsDomains.has(`${domain}.${tld}`) ||
      allowedCorsDomains.has(hostname)
    );
  } catch {
    return false;
  }
};

const linkedAutonomiAddress = (
  url: string,
  pathName: string
): string | undefined => {
  const address = autonomiAddressOf(url);

  if (address) return address;

  try {
    const { hash, origin, search } = new URL(url, window.location.href);

    return origin === window.location.origin && !search && !hash
      ? autonomiAddressOf(stripBasePath(decodeURI(pathName)).slice(1))
      : undefined;
  } catch {
    return undefined;
  }
};

export type LinkHandler = (
  event: Event,
  rawUrl: string,
  pathName: string,
  title?: string
) => void;

export const LINK_NOTICE_TITLE = "Link";

export const useLinkHandler = (): LinkHandler => {
  const { open } = useProcessesActions();
  const { updateRecentFiles } = useSessionActions();

  return (event, rawUrl, pathName, title) => {
    haltEvent(event);

    const url = rawUrl.replace(/^http:/i, "https:");
    const autonomiAddress = linkedAutonomiAddress(rawUrl, pathName);
    const toThisOs = autonomiAddress
      ? undefined
      : linkToThisOs(rawUrl, window.location);

    if (autonomiAddress) open("AutonomiBrowser", { url: autonomiAddress });
    else if (toThisOs) {
      openLinked(toThisOs, open).catch(() => {
        // empty
      });
    }
    else if (isAutonomiScheme(rawUrl)) {
      open("AutonomiBrowser", { url: rawUrl.trim() });
    } else if (isYouTubeUrl(url)) open("VideoPlayer", { url });
    else if (isCorsUrl(url)) open("Browser", { initialTitle: title, url });
    else if (
      !pathName ||
      relative(
        decodeURI(
          (url.startsWith("/") ? url : `/${url}`).replace(
            window.location.origin,
            ""
          )
        ),
        decodeURI(pathName)
      ) === ""
    ) {
      const defaultProcess = getProcessByFileExtension(getExtension(pathName));

      if (defaultProcess) {
        const pathUrl = stripBasePath(decodeURI(pathName));

        open(defaultProcess, { url: pathUrl });

        if (pathUrl) updateRecentFiles(pathUrl, defaultProcess);
      }
    } else {
      openInBrowserTab(rawUrl, LINK_NOTICE_TITLE, "noopener, noreferrer");
    }
  };
};
