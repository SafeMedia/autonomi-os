import { basename } from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DOCUMENTATION_IMAGES_TEXT,
  isAntKnowledgeFile,
} from "components/apps/Marked/config";
import {
  followLinks,
  renderMarkdown,
  scrollToHeading,
} from "components/apps/Marked/functions";
import { type LocalMarkdown } from "components/apps/Marked/useOpenMarkdown";
import { type ContainerHookProps } from "components/system/Apps/AppContainer";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess } from "contexts/process";
import { useLinkHandler } from "hooks/useLinkHandler";
import {
  type OnlineImagesBlock,
  onlineImagesBlockFor,
} from "utils/apps/fileOrigins";
import { internetAllowed } from "utils/connections";
import { loadFiles } from "utils/functions";

export type OnlineImagesNoticeState = OnlineImagesBlock & {
  loadOnlineImages?: () => void;
  notice?: string;
};

type MarkedWindow = {
  localFile?: LocalMarkdown;
  setNotice: (notice?: OnlineImagesNoticeState) => void;
};

const useMarked = (
  { containerRef, id, loading, setLoading, url }: ContainerHookProps,
  { localFile, setNotice }: MarkedWindow
): void => {
  const { readFile } = useFileSystemActions();
  const { prependFileToTitle } = useTitle(id);
  const { libs = [], markedHeading } = useProcess(id);
  const openLink = useLinkHandler();
  const [allowedUrl, setAllowedUrl] = useState("");
  const loads = useRef(0);
  const shownRef = useRef(false);
  const getContainer = useCallback(
    (): HTMLElement | null =>
      containerRef.current?.querySelector("article") as HTMLElement,
    [containerRef]
  );
  const show = useCallback(
    (
      markdown: string,
      name: string,
      notice?: OnlineImagesNoticeState
    ): void => {
      const container = getContainer();

      if (container instanceof HTMLElement) {
        const { blocked, html } = renderMarkdown(markdown, Boolean(notice));

        container.innerHTML = html;
        followLinks(container, openLink);
        container.scrollTop = 0;
        setNotice(notice && blocked > 0 ? notice : undefined);
      }

      shownRef.current = true;
      prependFileToTitle(name);
    },
    [getContainer, openLink, prependFileToTitle, setNotice]
  );
  const clear = useCallback((): void => {
    const container = getContainer();

    shownRef.current = false;
    if (container) container.innerHTML = "";
    setNotice(undefined);
    prependFileToTitle("");
  }, [getContainer, prependFileToTitle, setNotice]);
  const loadFile = useCallback(async () => {
    loads.current += 1;

    const load = loads.current;
    const knowledge = isAntKnowledgeFile(url);
    const [markdownFile, block] = await Promise.all([
      readFile(url),
      allowedUrl === url || knowledge ? undefined : onlineImagesBlockFor(url),
    ]);

    if (load !== loads.current) return;

    show(
      markdownFile.toString(),
      basename(url),
      knowledge
        ? { appName: "", notice: DOCUMENTATION_IMAGES_TEXT }
        : block || !internetAllowed()
          ? {
              appName: block?.appName ?? "",
              loadOnlineImages: () => setAllowedUrl(url),
            }
          : undefined
    );

    const container = getContainer();

    if (markedHeading && container) scrollToHeading(container, markedHeading);
  }, [allowedUrl, getContainer, markedHeading, readFile, show, url]);

  useEffect(() => {
    if (loading) {
      loadFiles(libs).then(() => {
        if (window.marked) {
          setLoading(false);
        }
      });
    }
  }, [libs, loading, setLoading]);

  useEffect(() => {
    if (loading) return;

    if (url) {
      loadFile();
    } else {
      loads.current += 1;

      if (localFile) {
        show(
          localFile.text,
          localFile.name,
          internetAllowed()
            ? undefined
            : {
                appName: "",
                loadOnlineImages: () => show(localFile.text, localFile.name),
              }
        );
      } else if (shownRef.current) clear();
    }
  }, [clear, loadFile, loading, localFile, show, url]);
};

export {
  markdownToHtml,
  type MarkedOptions,
} from "components/apps/Marked/functions";

export default useMarked;
