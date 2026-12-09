import { basename } from "path";
import { useEffect, useRef, useState } from "react";
import Navigation from "components/apps/FileExplorer/Navigation";
import StyledFileExplorer from "components/apps/FileExplorer/StyledFileExplorer";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import { getIconFromIni } from "components/system/Files/FileEntry/functions";
import FileManager from "components/system/Files/FileManager";
import { useFs, useRootFs } from "contexts/fileSystem";
import { getMountUrl, isMountedFolder } from "contexts/fileSystem/core";
import { useProcess, useProcessesActions } from "contexts/process";
import {
  COMPRESSED_FOLDER_ICON,
  FOLDER_ICON,
  MOUNTED_FOLDER_ICON,
  PREVENT_SCROLL,
  ROOT_NAME,
} from "utils/constants";
import { haltEvent } from "utils/functions";
import { isEditableElement } from "utils/keyboard";

const NAVIGATION_BUTTONS: Record<string, string> = {
  ARROWLEFT: "back",
  ARROWRIGHT: "forward",
  ARROWUP: "up",
};

const FileExplorer: FC<ComponentProcessProps> = ({ id }) => {
  const {
    icon: setProcessIcon,
    title,
    url: setProcessUrl,
  } = useProcessesActions();
  const { closing, componentWindow, icon = "", url = "" } = useProcess(id);
  const fs = useFs();
  const rootFs = useRootFs();
  const currentUrl = useRef(url);
  const addressBarRef = useRef<HTMLInputElement | null>(null);
  const searchBarRef = useRef<HTMLInputElement | null>(null);
  const [currentUser, setCurrentUser] = useState<null | string>(() =>
    localStorage.getItem("autonomi-current-user")
  );
  const directoryName = basename(url);
  const displayDirectoryName =
    directoryName === "Public" && currentUser ? currentUser : directoryName;
  const mountUrl = getMountUrl(url, rootFs?.mntMap || {});
  const onKeyDown = (event: KeyboardEvent): void => {
    const eventKey = event.key.toUpperCase();
    const navigationButton =
      event.altKey &&
      !isEditableElement(event.target) &&
      NAVIGATION_BUTTONS[eventKey];

    if (navigationButton) {
      haltEvent(event);
      componentWindow
        ?.querySelector<HTMLButtonElement>(`nav > button.${navigationButton}`)
        ?.click();
    } else if (event.altKey && eventKey === "D") {
      haltEvent(event);
      addressBarRef.current?.focus(PREVENT_SCROLL);
    } else if (
      eventKey === "F3" ||
      (event.ctrlKey && (eventKey === "E" || eventKey === "F"))
    ) {
      haltEvent(event);
      searchBarRef.current?.focus(PREVENT_SCROLL);
    } else if (
      event.target === componentWindow &&
      eventKey !== "CONTEXTMENU" &&
      componentWindow.querySelector("ol[tabindex]")?.dispatchEvent(
        new KeyboardEvent("keydown", {
          altKey: event.altKey,
          bubbles: true,
          cancelable: true,
          code: event.code,
          ctrlKey: event.ctrlKey,
          key: event.key,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
        })
      ) === false
    ) {
      event.preventDefault();
    }
  };

  useEffect(() => {
    if (url) {
      title(id, displayDirectoryName || ROOT_NAME);

      if (
        !icon ||
        url !== currentUrl.current ||
        (mountUrl && icon !== MOUNTED_FOLDER_ICON) ||
        icon === FOLDER_ICON
      ) {
        if (mountUrl && url === mountUrl) {
          setProcessIcon(
            id,
            isMountedFolder(rootFs?.mntMap[url])
              ? MOUNTED_FOLDER_ICON
              : COMPRESSED_FOLDER_ICON
          );
        } else if (fs) {
          setProcessIcon(
            id,
            `/System/Icons/${directoryName ? "folder" : "pc"}.webp`
          );
          getIconFromIni(fs, url).then((iconFile) => {
            if (iconFile) setProcessIcon(id, iconFile);
          });
        }

        currentUrl.current = url;
      }
    }
  }, [
    directoryName,
    displayDirectoryName,
    fs,
    icon,
    id,
    mountUrl,
    rootFs?.mntMap,
    setProcessIcon,
    title,
    url,
  ]);

  useEffect(() => {
    if (componentWindow && !closing && !url) {
      setProcessUrl(id, "/");
      setProcessIcon(id, "/System/Icons/pc.webp");
    }
  }, [closing, id, componentWindow, setProcessIcon, setProcessUrl, url]);

  useEffect(() => {
    componentWindow?.addEventListener("keydown", onKeyDown, {
      capture: true,
    });

    return () =>
      componentWindow?.removeEventListener("keydown", onKeyDown, {
        capture: true,
      });
  }, [componentWindow, onKeyDown]);

  useEffect(() => {
    const handleAuthChange = (): void => {
      setCurrentUser(localStorage.getItem("autonomi-current-user"));
    };

    window.addEventListener("autonomi-auth-change", handleAuthChange);
    return () => {
      window.removeEventListener("autonomi-auth-change", handleAuthChange);
    };
  }, []);

  return url ? (
    <StyledFileExplorer>
      <Navigation
        addressBarRef={addressBarRef}
        hideSearch={Boolean(mountUrl)}
        id={id}
        searchBarRef={searchBarRef}
      />
      <FileManager id={id} url={url} showStatusBar />
    </StyledFileExplorer>
  ) : // eslint-disable-next-line unicorn/no-null
  null;
};

export default FileExplorer;
