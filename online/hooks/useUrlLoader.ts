import { useEffect, useRef } from "react";
import { DOWNLOAD_WINDOW } from "components/apps/AutonomiDownload/constants";
import { getProcessByFileExtension } from "components/system/Files/FileEntry/functions";
import { useFileSystemActions, useFs } from "contexts/fileSystem";
import { useProcessesActions } from "contexts/process";
import processDirectory from "contexts/process/directory";
import { type ProcessArguments } from "contexts/process/types";
import { useSessionLoaded } from "contexts/session";
import { autonomiAddressOf, shortAddress } from "utils/apps/autonomiLinks";
import { type LaunchLink } from "utils/apps/protocol";
import {
  isBuiltInPid,
  isInstalledAppPid,
  whenAppsRegistered,
} from "utils/apps/registryState";
import {
  linkedAppPid,
  linkFromSearch,
  type ParsedLink,
} from "utils/apps/shareLinks";
import { getExtension, isYouTubeUrl } from "utils/functions";

const isBrowserUrl = (url: string): boolean =>
  url.startsWith("http://") ||
  url.startsWith("https://") ||
  url.startsWith("chrome://");

export const linkUrlFor = async (pid: string, url: string): Promise<string> => {
  if (!url || !isInstalledAppPid(pid)) return url;

  await whenAppsRegistered();

  return isBuiltInPid(pid) ? url : "";
};

const LIBRARY_APPS = new Set(["BoxedWine", "Emulator", "PDF", "V86"]);
const LIBRARY_ITEM_APPS = new Set(["PDF"]);

export const linkArgumentsFor = (
  pid: string,
  link?: LaunchLink
): ProcessArguments | undefined => {
  if (!link) return undefined;

  let linked: ProcessArguments = {};

  if (LIBRARY_APPS.has(pid)) {
    const item = link.address
      ? {
          address: link.address,
          title: link.title ?? shortAddress(link.address),
        }
      : undefined;

    linked = {
      ...(link.playlist && {
        libraryCatalog: {
          address: link.playlist,
          ...(link.title && { title: link.title }),
        },
      }),
      ...(item &&
        (LIBRARY_ITEM_APPS.has(pid)
          ? { libraryItem: item }
          : {
              libraryLinkedItem: {
                ...item,
                ...(link.system && { system: link.system }),
              },
            })),
    };
  } else if (pid === "AppStore") {
    linked = link.playlist
      ? { appStore: { catalogAddress: link.playlist } }
      : {};
  } else if (processDirectory[pid]?.opensAutonomiAddress) {
    linked = {
      ...(link.address && { autonomiAddress: link.address }),
      ...((isInstalledAppPid(pid) || pid === DOWNLOAD_WINDOW) && { link }),
    };
  }

  return Object.keys(linked).length > 0 ? linked : undefined;
};

export const openLinked = async (
  { app, link }: Pick<ParsedLink, "app" | "link">,
  open: (pid: string, args?: ProcessArguments) => void
): Promise<void> => {
  if (!link) return;
  if (app) await whenAppsRegistered();

  const pid = app ? linkedAppPid(app, processDirectory) : undefined;

  if (!pid || pid === "AutonomiBrowser") {
    open("AutonomiBrowser", {
      url: link.address ?? link.playlist,
      ...(link.rename && { link }),
    });
  } else {
    open(pid, linkArgumentsFor(pid, link));
  }
};

const useUrlLoader = (): void => {
  const { exists, stat } = useFileSystemActions();
  const fs = useFs();
  const { open } = useProcessesActions();
  const sessionLoaded = useSessionLoaded();
  const loadedInitialAppRef = useRef(false);

  useEffect(() => {
    if (
      loadedInitialAppRef.current ||
      !fs ||
      !exists ||
      !open ||
      !sessionLoaded
    ) {
      return;
    }

    loadedInitialAppRef.current = true;

    const { app, link, url = "" } = linkFromSearch(window.location.search);

    const loadInitialApp = async (initialApp: string): Promise<void> => {
      if (!initialApp) return;

      const appUrl = await linkUrlFor(initialApp, url);

      if (initialApp === "AutonomiBrowser") {
        const address =
          autonomiAddressOf(appUrl) ?? link?.address ?? link?.playlist;

        open(
          initialApp,
          address
            ? {
                url: address,
                ...(link?.rename && link.address === address && { link }),
              }
            : undefined
        );

        return;
      }

      const urlExists =
        (initialApp === "Browser" && isBrowserUrl(appUrl)) ||
        (initialApp === "VideoPlayer" && isYouTubeUrl(appUrl)) ||
        (await exists(appUrl).catch(() => false));

      if (initialApp === "FileExplorer" && appUrl && !urlExists) return;

      const linked = linkArgumentsFor(initialApp, link);

      open(
        initialApp,
        urlExists || linked
          ? { ...(urlExists && { url: appUrl }), ...linked }
          : undefined
      );
    };

    if (app) {
      whenAppsRegistered().then(() =>
        loadInitialApp(
          linkedAppPid(app, processDirectory) ?? (link ? "AutonomiBrowser" : "")
        )
      );
    } else if (link) {
      loadInitialApp("AutonomiBrowser");
    } else if (url) {
      if (isYouTubeUrl(url)) {
        loadInitialApp("VideoPlayer");
      } else if (autonomiAddressOf(url)) {
        loadInitialApp("AutonomiBrowser");
      } else if (isBrowserUrl(url)) {
        loadInitialApp("Browser");
      } else {
        try {
          stat(url).then((stats) =>
            loadInitialApp(
              stats.isDirectory()
                ? "FileExplorer"
                : getProcessByFileExtension(getExtension(url))
            )
          );
        } catch {
          // empty
        }
      }
    }
  }, [exists, fs, open, sessionLoaded, stat]);
};

export default useUrlLoader;
