import { useEffect, useState } from "react";
import { getProcesses, useProcess } from "contexts/process";
import { hasUnsavedWork } from "contexts/process/functions";
import { useForegroundId } from "contexts/session";
import { withBasePath } from "utils/basePath";
import { FAVICON_BASE_PATH, PACKAGE_DATA } from "utils/constants";
import {
  getDpi,
  getExtension,
  getMimeType,
  imageSrc,
  isDynamicIcon,
} from "utils/functions";

const { displayName } = PACKAGE_DATA;

const createFavicon = (favIcon: string): null | React.JSX.Element => {
  // eslint-disable-next-line unicorn/no-null
  if (!favIcon) return null;

  const current = isDynamicIcon(favIcon)
    ? imageSrc(favIcon, 16, getDpi(), getExtension(favIcon)).split(" ")[0]
    : favIcon;

  return (
    <link href={withBasePath(current)} rel="icon" type={getMimeType(current)} />
  );
};

export const useFaviconAndTitle = (): {
  Favicon: null | React.JSX.Element;
  title: string;
} => {
  const [title, setTitle] = useState(displayName);
  const [favIcon, setFavIcon] = useState("");
  const foregroundId = useForegroundId();
  const {
    hideTaskbarEntry,
    icon: processIcon,
    title: processTitle,
  } = useProcess(foregroundId);
  const resetFaviconAndTitle = (): void => {
    setTitle(displayName);
    setFavIcon((currentFavicon) =>
      currentFavicon ? FAVICON_BASE_PATH : currentFavicon
    );
  };
  const Favicon = createFavicon(favIcon);

  useEffect(() => {
    if (!hideTaskbarEntry && (processIcon || processTitle)) {
      const documentTitle = processTitle
        ? `${processTitle} - ${displayName}`
        : displayName;

      // eslint-disable-next-line react/set-state-in-effect -- Mirrors the foreground window into the document head
      if (title !== documentTitle) setTitle(documentTitle);
      if (favIcon !== processIcon || !favIcon) {
        setFavIcon(encodeURI(processIcon) || FAVICON_BASE_PATH);
      }
    } else {
      resetFaviconAndTitle();
    }
  }, [
    favIcon,
    hideTaskbarEntry,
    processIcon,
    processTitle,
    resetFaviconAndTitle,
    title,
  ]);

  useEffect(() => {
    const onVisibilityChange = (): void => {
      if (document.visibilityState === "visible") resetFaviconAndTitle();
    };
    const onBeforeUnload = (): void => {
      if (hasUnsavedWork(getProcesses())) return;

      const faviconLinkElement = document.querySelector("link[rel=icon]");

      if (faviconLinkElement instanceof HTMLLinkElement) {
        try {
          faviconLinkElement.href = withBasePath(FAVICON_BASE_PATH);
        } catch {
          // empty
        }
      }
    };

    window.addEventListener("beforeunload", onBeforeUnload, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange, {
      passive: true,
    });

    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [resetFaviconAndTitle]);

  return { Favicon, title };
};
