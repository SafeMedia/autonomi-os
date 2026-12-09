import { basename, join, resolve } from "path";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  bookmarks,
  DINO_GAME,
  HOME_PAGE,
  NOT_FOUND,
  PROXIES,
  SURF_TO_MISC,
} from "components/apps/Browser/config";
import ConnectionsOffBar from "components/apps/Browser/ConnectionsOffBar";
import {
  createDirectoryIndex,
  type DirectoryEntries,
  type IndexLink,
} from "components/apps/Browser/directoryIndex";
import {
  isNewTabBarClosed,
  keepNewTabBarClosed,
  localDocumentTitle,
  offlineSrcDoc,
  openInNewTab,
  parseIndexLinkMessage,
  SRCDOC_SANDBOX,
  webPageAddress,
} from "components/apps/Browser/functions";
import {
  Arrow,
  Network,
  NewTab,
  Refresh,
  Stop,
} from "components/apps/Browser/NavigationIcons";
import NewTabBar from "components/apps/Browser/NewTabBar";
import StyledBrowser from "components/apps/Browser/StyledBrowser";
import useBookmarkMenu from "components/apps/Browser/useBookmarkMenu";
import useHistoryMenu from "components/apps/Browser/useHistoryMenu";
import useProxyMenu, {
  PROXY_SETTINGS,
  type ProxyState,
} from "components/apps/Browser/useProxyMenu";
import { ADDRESS_INPUT_PROPS } from "components/apps/FileExplorer/AddressBar";
import OnlineImagesBar from "components/apps/Marked/OnlineImagesBar";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import {
  getInfoWithExtension,
  getModifiedTime,
  getShortcutInfo,
} from "components/system/Files/FileEntry/functions";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions, useFs } from "contexts/fileSystem";
import { useMenu } from "contexts/menu";
import { hasProcess, useProcess, useProcessesActions } from "contexts/process";
import processDirectory from "contexts/process/directory";
import { useForegroundId, useSessionActions } from "contexts/session";
import useHistory from "hooks/useHistory";
import Button from "styles/common/Button";
import Icon from "styles/common/Icon";
import { onlineImagesBlockFor } from "utils/apps/fileOrigins";
import { withBasePath } from "utils/basePath";
import { internetAllowed } from "utils/connections";
import {
  FAVICON_BASE_PATH,
  IFRAME_CONFIG,
  ONE_TIME_PASSIVE_EVENT,
  PREVENT_SCROLL,
  SHORTCUT_EXTENSION,
} from "utils/constants";
import {
  getExtension,
  getUrlOrSearch,
  GOOGLE_SEARCH_QUERY,
  haltEvent,
  label,
  LOCAL_HOST,
} from "utils/functions";
import { isComposingKey } from "utils/keyboard";

declare module "react" {
  interface IframeHTMLAttributes<T> extends HTMLAttributes<T> {
    credentialless?: "credentialless";
  }
}

const { sandbox: WEB_SANDBOX, ...FRAME_PROPS } = IFRAME_CONFIG;

export const NOT_LOADED_PAGE = "<!doctype html><title>Not loaded</title>";

type IndexLinks = {
  directory: string;
  links: Map<string, IndexLink>;
  origin: string;
};

type OnlineImagesNotice = {
  appName: string;
  html: string;
};

type WebPage = {
  address: string;
  barClosed: boolean;
  host: string;
};

const webPageAt = (
  pageAddress: string | undefined,
  closedHere: ReadonlySet<string>
): undefined | WebPage => {
  const address = pageAddress ? webPageAddress(pageAddress) : undefined;

  if (!address || address === HOME_PAGE) return undefined;

  const { hostname: host } = new URL(address);

  return {
    address,
    barClosed: closedHere.has(host) || isNewTabBarClosed(host),
    host,
  };
};

const Browser: FC<ComponentProcessProps> = ({ id }) => {
  const {
    icon: setIcon,
    linkElement,
    open,
    url: changeUrl,
  } = useProcessesActions();
  const process = useProcess(id);
  const { setForegroundId, updateRecentFiles } = useSessionActions();
  const { prependFileToTitle } = useTitle(id);
  const { initialTitle = "", url = "" } = process;
  const initialUrl = url || HOME_PAGE;
  const { canGoBack, canGoForward, history, moveHistory, position } =
    useHistory(initialUrl, id);
  const { exists, readdir, readFile, stat } = useFileSystemActions();
  const fs = useFs();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [srcDoc, setSrcDoc] = useState("");
  const srcDocRef = useRef("");
  const indexLinks = useRef<IndexLinks | undefined>(undefined);
  const [onlineImagesNotice, setOnlineImagesNotice] =
    useState<OnlineImagesNotice>();
  const [internetOff, setInternetOff] = useState(false);
  const [webPage, setWebPage] = useState<WebPage>();
  const closedBarHosts = useRef(new Set<string>());
  const navigations = useRef(0);
  const changeHistory = (step: number): void => {
    moveHistory(step);

    if (inputRef.current) inputRef.current.value = history[position + step];
  };
  const currentUrl = useRef("");
  const showSrcDoc = useCallback((html: string, links?: IndexLinks): void => {
    const frame = iframeRef.current;

    if (!frame) return;

    indexLinks.current = links;
    setWebPage(undefined);
    frame.setAttribute("sandbox", SRCDOC_SANDBOX);
    if (srcDocRef.current === html) {
      frame.srcdoc = html;
    } else {
      srcDocRef.current = html;
      setSrcDoc(html);
    }
  }, []);
  const navigateFrame = useCallback(
    (
      newUrl: string,
      sandbox: string | undefined,
      pageAddress?: string
    ): void => {
      const frame = iframeRef.current;

      if (!frame) return;

      indexLinks.current = undefined;
      setWebPage(webPageAt(pageAddress, closedBarHosts.current));
      if (sandbox === undefined) frame.removeAttribute("sandbox");
      else frame.setAttribute("sandbox", sandbox);

      if (srcDocRef.current || frame.hasAttribute("srcdoc")) {
        srcDocRef.current = "";
        frame.setAttribute("src", newUrl);
        setSrcDoc("");
      } else {
        try {
          frame.contentWindow?.location.replace(newUrl);
        } catch {
          frame.setAttribute("src", newUrl);
        }
      }
    },
    []
  );
  const goToLink = useCallback(
    (newUrl: string): void => {
      if (inputRef.current) {
        inputRef.current.value = newUrl;
      }

      changeUrl(id, newUrl);
    },
    [changeUrl, id]
  );
  const { label: openMenu } = useMenu();
  const foregroundId = useForegroundId();
  const { backMenu, forwardMenu } = useHistoryMenu(
    history,
    position,
    moveHistory
  );
  const [proxyState, setProxyState] = useState<ProxyState>("CORS");
  const proxyMenu = useProxyMenu(proxyState, setProxyState);
  const bookmarkMenu = useBookmarkMenu();
  const setUrl = useCallback(
    async (addressInput: string): Promise<void> => {
      if (!iframeRef.current) return;

      navigations.current += 1;

      const navigation = navigations.current;

      setOnlineImagesNotice(undefined);
      setInternetOff(false);
      setWebPage(undefined);

      const isHtml =
        [".htm", ".html"].includes(getExtension(addressInput)) &&
        (await exists(addressInput));

      setLoading(true);
      setIcon(id, processDirectory.Browser.icon);

      if (isHtml) {
        const [contents, block] = await Promise.all([
          readFile(addressInput),
          onlineImagesBlockFor(addressInput),
        ]);
        const html = contents.toString();
        const offline = Boolean(block) || !internetAllowed();

        if (navigation !== navigations.current) return;

        showSrcDoc(offline ? offlineSrcDoc(html) : html);
        setOnlineImagesNotice(
          offline ? { appName: block?.appName ?? "", html } : undefined
        );
        prependFileToTitle(localDocumentTitle(html, addressInput));

        return;
      }

      const loadLocalSite = (localPath: string, localTitle: string): void => {
        navigateFrame(
          `${window.location.origin}${withBasePath(localPath)}`,
          undefined
        );
        prependFileToTitle(localTitle);
      };
      const lowerAddressInput = addressInput.toLowerCase();

      if (lowerAddressInput.startsWith(SURF_TO_MISC.url)) {
        loadLocalSite(SURF_TO_MISC.path, SURF_TO_MISC.name);
      } else if (lowerAddressInput.startsWith(DINO_GAME.url)) {
        loadLocalSite(DINO_GAME.path, `${DINO_GAME.url}/`);
      } else {
        const processedUrl = await getUrlOrSearch(addressInput);

        if (LOCAL_HOST.has(processedUrl.host) || LOCAL_HOST.has(addressInput)) {
          const directory =
            decodeURI(processedUrl.pathname).replace(/\/$/, "") || "/";
          const searchParams = Object.fromEntries(
            new URLSearchParams(processedUrl.search.replace(";", "&")).entries()
          );
          const { C: column, O: order } = searchParams;
          const isAscending = !order || order === "A";

          let newSrcDoc = NOT_FOUND;
          let newLinks: IndexLinks | undefined;
          let newTitle = "404 Not Found";

          if (
            (await exists(directory)) &&
            (await stat(directory)).isDirectory()
          ) {
            const dirStats = (
              await Promise.all<DirectoryEntries>(
                (await readdir(directory)).map(async (entry) => {
                  const href = join(directory, entry);
                  let description;
                  let shortcutUrl;

                  if (getExtension(entry) === SHORTCUT_EXTENSION) {
                    try {
                      ({ comment: description, url: shortcutUrl } =
                        getShortcutInfo(await readFile(href)));
                    } catch {
                      // empty
                    }
                  }

                  const filePath =
                    shortcutUrl && (await exists(shortcutUrl))
                      ? shortcutUrl
                      : href;
                  const stats = await stat(filePath);
                  const isDir = stats.isDirectory();

                  return {
                    description,
                    href: isDir && shortcutUrl ? shortcutUrl : href,
                    icon: isDir ? "folder" : undefined,
                    modified: getModifiedTime(filePath, stats),
                    size: isDir || shortcutUrl ? undefined : stats.size,
                  };
                })
              )
            )
              .sort(
                (a, b) =>
                  Number(b.icon === "folder") - Number(a.icon === "folder")
              )
              .sort((a, b) => {
                const aIsFolder = a.icon === "folder";
                const bIsFolder = b.icon === "folder";

                if (aIsFolder === bIsFolder) {
                  const aName = basename(a.href);
                  const bName = basename(b.href);

                  if (isAscending) return aName < bName ? -1 : 1;

                  return aName > bName ? -1 : 1;
                }

                return 0;
              })
              .sort((a, b) => {
                if (!column || column === "N") return 0;

                const sortValue = (
                  getValue: (entry: DirectoryEntries) => number | string
                ): number => {
                  const aValue = getValue(a);
                  const bValue = getValue(b);

                  if (aValue === bValue) return 0;
                  if (isAscending) return aValue < bValue ? -1 : 1;

                  return aValue > bValue ? -1 : 1;
                };

                if (column === "S") {
                  return sortValue(({ size }) => size ?? 0);
                }

                if (column === "M") {
                  return sortValue(({ modified }) => modified ?? 0);
                }

                if (column === "D") {
                  return sortValue(({ description }) => description ?? "");
                }

                return 0;
              })
              .sort(
                (a, b) =>
                  Number(b.icon === "folder") - Number(a.icon === "folder")
              );
            const { html, links } = createDirectoryIndex(
              directory,
              processedUrl.origin,
              searchParams,
              directory === "/"
                ? dirStats
                : [
                    {
                      href: resolve(directory, ".."),
                      icon: "back",
                    },
                    ...dirStats,
                  ],
              window.location.origin
            );

            newSrcDoc = html;
            newLinks = { directory, links, origin: processedUrl.origin };
            newTitle = `Index of ${directory}`;
          }

          showSrcDoc(newSrcDoc, newLinks);
          prependFileToTitle(newTitle);
        } else if (internetAllowed()) {
          const addressUrl = PROXIES[proxyState]
            ? await PROXIES[proxyState](processedUrl.href)
            : processedUrl.href;

          navigateFrame(addressUrl, WEB_SANDBOX, processedUrl.href);

          if (addressUrl.startsWith(GOOGLE_SEARCH_QUERY)) {
            prependFileToTitle(`${addressInput} - Google Search`);
          } else {
            const { name = initialTitle } =
              bookmarks?.find(
                ({ url: bookmarkUrl }) => bookmarkUrl === addressInput
              ) || {};

            prependFileToTitle(name);
          }

          if (addressInput.startsWith("ipfs://")) {
            setIcon(id, "/System/Icons/Favicons/ipfs.webp");
          } else {
            const favicon = new Image();
            const faviconUrl = `${
              new URL(addressUrl).origin
            }${FAVICON_BASE_PATH}`;

            favicon.addEventListener(
              "error",
              () => {
                const { icon } =
                  bookmarks?.find(
                    ({ url: bookmarkUrl }) => bookmarkUrl === addressUrl
                  ) || {};

                if (icon) setIcon(id, icon);
              },
              ONE_TIME_PASSIVE_EVENT
            );
            favicon.addEventListener(
              "load",
              () => setIcon(id, faviconUrl),
              ONE_TIME_PASSIVE_EVENT
            );
            favicon.decoding = "async";
            favicon.src = faviconUrl;
          }
        } else {
          showSrcDoc(NOT_LOADED_PAGE);
          setInternetOff(true);
          prependFileToTitle(processedUrl.host || addressInput);
        }
      }
    },
    [
      exists,
      id,
      initialTitle,
      navigateFrame,
      prependFileToTitle,
      proxyState,
      readFile,
      readdir,
      setIcon,
      showSrcDoc,
      stat,
    ]
  );
  const openWebPage = useCallback((): void => {
    if (webPage) openInNewTab(webPage.address);
  }, [webPage]);
  const closeNewTabBar = useCallback((): void => {
    if (!webPage) return;

    const { host } = webPage;

    closedBarHosts.current.add(host);
    keepNewTabBarClosed(host);
    setWebPage((page) =>
      page?.host === host ? { ...page, barClosed: true } : page
    );
  }, [webPage]);
  const newTabBarPage =
    webPage && !webPage.barClosed && !onlineImagesNotice ? webPage : undefined;
  const loadOnlineImages = useCallback((): void => {
    if (!onlineImagesNotice) return;

    setOnlineImagesNotice(undefined);
    showSrcDoc(onlineImagesNotice.html);
  }, [onlineImagesNotice, showSrcDoc]);
  const supportsCredentialless = useMemo(
    () => "credentialless" in HTMLIFrameElement.prototype,
    []
  );

  useEffect(() => {
    if (hasProcess(process) && history[position] !== currentUrl.current) {
      currentUrl.current = history[position];
      setUrl(history[position]);
    }
  }, [history, position, process, setUrl]);

  useEffect(() => {
    if (iframeRef.current) {
      linkElement(id, "peekElement", iframeRef.current);
    }
  }, [id, linkElement]);

  useEffect(() => {
    const onMessage = ({ data, origin, source }: MessageEvent): void => {
      const frame = iframeRef.current;
      const index = indexLinks.current;

      if (
        !frame ||
        !index ||
        origin !== "null" ||
        source !== frame.contentWindow
      ) {
        return;
      }

      const href = parseIndexLinkMessage(data);
      const link = href === undefined ? undefined : index.links.get(href);

      if (!link) return;

      if (link.kind === "sort") {
        goToLink(`${index.origin}${encodeURI(index.directory)}${link.search}`);
      } else if (link.kind === "folder") {
        goToLink(new URL(`${index.origin}${link.path}`).href);
      } else if (fs) {
        getInfoWithExtension(
          fs,
          link.path,
          getExtension(link.path),
          ({ pid, url: infoUrl }) => {
            open(pid || "OpenWith", { url: infoUrl });

            if (pid && infoUrl) {
              updateRecentFiles(infoUrl, pid);
            }
          }
        );
      }
    };

    window.addEventListener("message", onMessage);

    return () => window.removeEventListener("message", onMessage);
  }, [fs, goToLink, open, updateRecentFiles]);

  return (
    <StyledBrowser
      $bar={
        internetOff
          ? "connections"
          : onlineImagesNotice
            ? "onlineImages"
            : newTabBarPage
              ? "newTab"
              : undefined
      }
      $hasSrcDoc={Boolean(srcDoc)}
    >
      <nav aria-label="Toolbar">
        <div>
          <Button
            disabled={!canGoBack}
            onClick={() => changeHistory(-1)}
            {...label("Click to go back", "Back")}
            {...backMenu}
          >
            <Arrow direction="left" />
          </Button>
          <Button
            disabled={!canGoForward}
            onClick={() => changeHistory(1)}
            {...label("Click to go forward", "Forward")}
            {...forwardMenu}
          >
            <Arrow direction="right" />
          </Button>
          <Button
            disabled={loading}
            onClick={() => setUrl(history[position])}
            onContextMenu={haltEvent}
            {...label("Reload this page", "Reload")}
          >
            {loading ? <Stop /> : <Refresh />}
          </Button>
        </div>
        <input
          ref={inputRef}
          aria-label="Address and search bar"
          defaultValue={initialUrl}
          onFocusCapture={() => inputRef.current?.select()}
          onKeyDown={({ key, nativeEvent }) => {
            if (
              inputRef.current &&
              key === "Enter" &&
              !isComposingKey(nativeEvent)
            ) {
              changeUrl(id, inputRef.current.value);
              if (currentUrl.current === inputRef.current.value) {
                setUrl(inputRef.current.value);
              }
              window.getSelection()?.removeAllRanges();
              iframeRef.current?.focus(PREVENT_SCROLL);
            }
          }}
          {...ADDRESS_INPUT_PROPS}
        />
        <Button
          className="new-tab"
          disabled={!webPage}
          onClick={openWebPage}
          onContextMenu={haltEvent}
          {...label("Open in a new tab of your browser", "Open in a new tab")}
        >
          <NewTab />
        </Button>
        <Button
          aria-expanded={openMenu === PROXY_SETTINGS && foregroundId === id}
          aria-haspopup="menu"
          className="proxy"
          onClick={proxyMenu.onContextMenuCapture}
          onContextMenu={haltEvent}
          {...label(PROXY_SETTINGS)}
        >
          <Network />
        </Button>
      </nav>
      <nav aria-label="Bookmarks">
        {bookmarks.map(({ icon, name, url: bookmarkUrl }) => (
          <Button
            key={name}
            onClick={({ ctrlKey }) => {
              if (ctrlKey) {
                open("Browser", { url: bookmarkUrl });
              } else {
                goToLink(bookmarkUrl);
              }
            }}
            {...label(
              `${name}\n${bookmarkUrl
                .replace(/^http:\/\//, "")
                .replace(/\/$/, "")}`,
              name
            )}
            {...bookmarkMenu}
          >
            <Icon alt="" imgSize={16} src={icon} singleSrc />
          </Button>
        ))}
      </nav>
      {internetOff && <ConnectionsOffBar />}
      {onlineImagesNotice && (
        <OnlineImagesBar
          appName={onlineImagesNotice.appName}
          onLoadOnlineImages={loadOnlineImages}
        />
      )}
      {newTabBarPage && (
        <NewTabBar
          host={newTabBarPage.host}
          onClose={closeNewTabBar}
          onOpen={openWebPage}
        />
      )}
      <iframe
        ref={iframeRef}
        aria-busy={loading || undefined}
        onLoad={() => {
          try {
            iframeRef.current?.contentWindow?.addEventListener("focus", () =>
              setForegroundId(id)
            );
          } catch {
            // empty
          }

          if (loading) setLoading(false);
        }}
        sandbox={SRCDOC_SANDBOX}
        srcDoc={srcDoc || undefined}
        title={process.title}
        {...FRAME_PROPS}
        credentialless={supportsCredentialless ? "credentialless" : undefined}
      />
    </StyledBrowser>
  );
};

export default Browser;
