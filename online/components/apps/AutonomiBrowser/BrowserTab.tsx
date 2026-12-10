import { basename } from "path";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import {
  BookmarksIcon,
  MoreBookmarksIcon,
  ShareIcon,
  StarIcon,
} from "components/apps/AutonomiBrowser/BookmarkIcons";
import {
  BUILT_IN_TEXT,
  builtInTitle,
  type BuiltInUrl,
  isBuiltInUrl,
  SEARCH_TITLE,
  searchUrl,
  SITE_MAKER_TITLE,
  siteMakerTitle,
  typedBuiltInUrl,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  keepCatalogCopy,
  keepDatabaseCopy,
} from "components/apps/AutonomiBrowser/catalogCopy";
import { offeredApp } from "components/apps/AutonomiBrowser/catalogOffers";
import {
  AUTONOMI_BROWSER_NOTICE_TITLE,
  barText,
  BOOKMARKS_TITLE,
  BOOKMARKS_URL,
  type FollowedLink,
  historyKey,
  isCatalogPath,
  LASTING_NOTE_TEXT,
  LINKED_FILE_NAME,
  onlineImagesText,
  privateFileText,
  progressText,
  scrollToFragment,
  shortAddress,
} from "components/apps/AutonomiBrowser/functions";
import HomeIcon from "components/apps/AutonomiBrowser/HomeIcon";
import PageView from "components/apps/AutonomiBrowser/PageView";
import StyledAutonomiBrowser from "components/apps/AutonomiBrowser/StyledAutonomiBrowser";
import { type FileRename } from "components/apps/AutonomiBrowser/tabs";
import useAutonomiPage, {
  type Page,
} from "components/apps/AutonomiBrowser/useAutonomiPage";
import useBookmarkMenu from "components/apps/AutonomiBrowser/useBookmarkMenu";
import useHistoryMenu from "components/apps/AutonomiBrowser/useHistoryMenu";
import { Arrow, Refresh, Stop } from "components/apps/Browser/NavigationIcons";
import { ADDRESS_INPUT_PROPS } from "components/apps/FileExplorer/AddressBar";
import OnlineImagesBar from "components/apps/Marked/OnlineImagesBar";
import { openInBrowserTab } from "components/apps/Settings/connectionsNotice";
import { type SiteMakerProps } from "components/apps/SiteMaker/SiteMaker";
import { type SiteMakerChange } from "components/apps/SiteMaker/useSiteMaker";
import useShareLinkDialog from "components/system/Dialogs/ShareLink/useShareLinkDialog";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { useMenuActions } from "contexts/menu";
import { useProcess, useProcessesActions } from "contexts/process";
import useHistory from "hooks/useHistory";
import { linkArgumentsFor } from "hooks/useUrlLoader";
import Button from "styles/common/Button";
import Icon from "styles/common/Icon";
import { antDisplayName, isAntFile } from "utils/apps/antManifest";
import { autoMusicProcess } from "utils/apps/autoMusicApp";
import {
  autonomiAddressOf,
  autonomiLink,
  isManifestLink,
} from "utils/apps/autonomiLinks";
import { invalidAutonomiAddressError } from "utils/apps/autonomiSource";
import { autoTubeProcess } from "utils/apps/autoTubeApp";
import {
  addBookmark,
  type Bookmark,
  bookmarkKey,
  isPageBookmark,
  removeBookmark,
  useBrowserBookmarks,
} from "utils/apps/browserBookmarks";
import { dbViewerProcess } from "utils/apps/dbViewerApp";
import {
  isInstalledAppPid,
  whenAppsRegistered,
} from "utils/apps/registryState";
import { linkFileNameOf, linkTitleOf } from "utils/apps/shareLinks";
import { DOWNLOADS_FOLDER } from "utils/constants";
import { haltEvent, label } from "utils/functions";


const INVALID_ADDRESS_TEXT = `${invalidAutonomiAddressError().message}.`;
const AUTONOMI_BROWSER_ICON = "/System/Icons/autonomi_browser.webp";
export const SHARE_NAME = "the Autonomi Browser";
export const CATALOG_NOT_KEPT_TEXT =
  "The catalog could not be kept in Videos, so AutoTube cannot open it.";
export const AUTOMUSIC_CATALOG_NOT_KEPT_TEXT =
  "The catalog could not be kept in Music, so AutoMusic cannot open it.";
export const DATABASE_NOT_KEPT_TEXT =
  "The file could not be kept in Documents/Databases, so DBViewer cannot open it.";

export { AUTONOMI_BROWSER_NOTICE_TITLE } from "components/apps/AutonomiBrowser/functions";

export const NO_BOOKMARKS_HINT =
  "No bookmarks: the star beside the address bar adds the page on show.";
export const MORE_BOOKMARKS_LABEL = "More bookmarks";
export const MORE_BOOKMARKS_TITLE = "Show the bookmarks that do not fit";
const MORE_BOOKMARKS_ROOM = 32;

const firstBehind = (list: HTMLElement): number | undefined => {
  const buttons = [...list.querySelectorAll<HTMLElement>(":scope > button")];
  const more = list.parentElement?.querySelector(":scope > .more");
  const { right: listEnd } = list.getBoundingClientRect();
  const end = more ? more.getBoundingClientRect().right : listEnd;
  const rights = buttons.map((button) => button.getBoundingClientRect().right);
  const last = rights.at(-1);

  if (last === undefined || last <= end + 0.5) return undefined;

  const room = more ? listEnd : end - MORE_BOOKMARKS_ROOM;
  const first = rights.findIndex((right) => right > room + 0.5);

  return first === -1 ? undefined : first;
};

export type UnsavedPage = {
  askFirst: SiteMakerChange["askFirst"];
  name: string;
};

type BrowserTabProps = {
  active: boolean;
  focusBar?: boolean;
  id: string;
  name?: string;
  onNavigate: (tabId: string, url: string) => void;
  onOpenTab: (
    tabId: string,
    url: string,
    name?: string,
    shown?: boolean
  ) => void;
  onTitle: (tabId: string, title?: string) => void;
  onUnsaved: (tabId: string, unsaved?: UnsavedPage) => void;
  rename?: FileRename;
  tabId: string;
  url: string;
};

const BrowserTab: FC<BrowserTabProps> = ({
  active,
  focusBar = false,
  id,
  name: openedAs,
  onNavigate,
  onOpenTab,
  onTitle,
  onUnsaved,
  rename,
  tabId,
  url,
}) => {
  const { libs } = useProcess(id);
  const { open } = useProcessesActions();
  const { prependFileToTitle } = useTitle(id);
  const { exists, mkdirRecursive, readFile, stat, updateFolder, writeFile } =
    useFileSystemActions();
  const navigate = useCallback(
    (next: string): void => onNavigate(tabId, next),
    [onNavigate, tabId]
  );
  const { canGoBack, canGoForward, history, moveHistory, position } =
    useHistory(url, id, historyKey, navigate);
  const titlesRef = useRef(new Map<string, string>());
  const openedAt = autonomiAddressOf(url);
  const namesRef = useRef(
    new Map<string, string>(openedAt && openedAs ? [[openedAt, openedAs]] : [])
  );
  const nameOf = useCallback(
    (address: string): string | undefined =>
      namesRef.current.get(address) ?? titlesRef.current.get(address),
    []
  );
  const renamedAs = useCallback(
    (address: string): string | undefined =>
      rename?.address === address ? rename.name : undefined,
    [rename]
  );
  const {
    address: shownAddress,
    allowOnlineImages,
    fileName,
    images,
    isLoading,
    lasting,
    mediaFailed,
    mediaReady,
    openAppFile,
    page,
    privateFileName,
    progress,
    reload,
    save,
    saving,
    stop,
    title,
  } = useAutonomiPage(id, url, nameOf, renamedAs);
  const [editor, setEditor] = useState<SiteMakerChange>();
  const editorOn =
    page?.kind === "siteMaker" && page.url === url ? editor : undefined;
  const shownTitle =
    page?.kind === "siteMaker" ? siteMakerTitle(editorOn?.name) : title;
  const [addressText, setAddressText] = useState(() => barText(url));
  const [invalidAddress, setInvalidAddress] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const labelOf = useCallback((entry: string): string => {
    const address = autonomiAddressOf(entry);

    if (!address) {
      if (isAntFile(entry)) return antDisplayName(entry);
      if (isManifestLink(entry)) return LINKED_FILE_NAME;
      if (isBuiltInUrl(entry)) return builtInTitle(entry);
      if (isCatalogPath(entry)) return basename(entry);

      return entry ? entry.slice(0, 80) : SEARCH_TITLE;
    }

    return titlesRef.current.get(address) || shortAddress(address);
  }, []);
  const leave = useCallback(
    (action: () => void): void => {
      if (editorOn?.dirty) {
        editorOn.askFirst(action).catch(() => {
          // empty
        });
      } else {
        action();
      }
    },
    [editorOn]
  );
  const goInHistory = useCallback(
    (step: number): void => leave(() => moveHistory(step)),
    [leave, moveHistory]
  );
  const { backMenu, forwardMenu } = useHistoryMenu(
    history,
    position,
    goInHistory,
    labelOf
  );
  const goTo = useCallback(
    (address: string, name?: string): void =>
      leave(() => {
        setAddressText(address);
        setInvalidAddress(false);
        if (name) namesRef.current.set(address, name);

        if (isLoading(address)) return;

        if (address === autonomiAddressOf(url) || address === shownAddress) {
          reload();
        } else {
          navigate(address);
        }
      }),
    [isLoading, leave, navigate, reload, shownAddress, url]
  );
  const goToPage = useCallback(
    (target: BuiltInUrl): void => {
      if (target !== url) leave(() => navigate(target));
    },
    [leave, navigate, url]
  );
  const search = useCallback(
    (text: string): void => {
      const address =
        autonomiAddressOf(text) ??
        (isManifestLink(text) ? text.trim() : undefined);

      if (address) {
        goTo(address);
        return;
      }

      const target = searchUrl(text);

      if (target !== url) leave(() => navigate(target));
    },
    [goTo, leave, navigate, url]
  );
  const openInCrafter = useCallback(
    (path?: string): void =>
      open("CatalogCrafter", path === undefined ? undefined : { url: path }),
    [open]
  );
  const openInNewTab = useCallback(
    (target: string, name?: string): void => onOpenTab(tabId, target, name),
    [onOpenTab, tabId]
  );
  const openBeside = useCallback(
    (address: string, name?: string): void =>
      onOpenTab(tabId, address, name, true),
    [onOpenTab, tabId]
  );
  const onEditorChange = useCallback(
    (change?: SiteMakerChange): void => setEditor(change),
    []
  );
  const siteMaker = useMemo(
    (): SiteMakerProps => ({
      libs,
      onChange: onEditorChange,
      onOpen: openBeside,
    }),
    [libs, onEditorChange, openBeside]
  );
  const openVersion = useCallback(
    (event: React.MouseEvent, target: string): void => {
      if (event.type === "auxclick" && event.button !== 1) return;

      event.preventDefault();

      if (event.ctrlKey || event.metaKey || event.button === 1) {
        openInNewTab(target);
      } else {
        goTo(target);
      }
    },
    [goTo, openInNewTab]
  );
  const bookmarkMenu = useBookmarkMenu(openInNewTab);
  const bookmarks = useBrowserBookmarks();
  const { contextMenu } = useMenuActions();
  const listRef = useRef<HTMLSpanElement>(null);
  const [behindFrom, setBehindFrom] = useState<number>();
  const bookmarked =
    shownAddress !== undefined &&
    bookmarks.some(({ address }) => address === shownAddress);
  const starDisabled =
    shownAddress === undefined || (page?.kind === "message" && !bookmarked);
  const toggleBookmark = useCallback((): void => {
    if (shownAddress === undefined) return;

    if (bookmarked) {
      removeBookmark(shownAddress);
    } else {
      addBookmark({
        address: shownAddress,
        name: title || nameOf(shownAddress) || shortAddress(shownAddress),
      });
    }
  }, [bookmarked, nameOf, shownAddress, title]);
  const showShare = useShareLinkDialog();
  const shareDisabled = shownAddress === undefined || page?.kind === "message";
  const sharePage = useCallback((): void => {
    if (shownAddress === undefined) return;

    const name = title || nameOf(shownAddress);
    const pageTitle =
      name === shortAddress(shownAddress) ? undefined : linkTitleOf(name);
    const savedAs = linkFileNameOf(fileName);

    showShare({
      icon: AUTONOMI_BROWSER_ICON,
      link: {
        address: shownAddress,
        ...(savedAs && { rename: savedAs }),
        ...(pageTitle && { title: pageTitle }),
      },
      name: SHARE_NAME,
    });
  }, [fileName, nameOf, showShare, shownAddress, title]);
  const openBookmark = useCallback(
    (bookmark: Bookmark, inNewTab = false): void => {
      if (inNewTab) {
        openInNewTab(bookmarkKey(bookmark), bookmark.name);
      } else if (isPageBookmark(bookmark)) {
        goToPage(bookmark.url);
      } else {
        goTo(bookmark.address, bookmark.name);
      }
    },
    [goTo, goToPage, openInNewTab]
  );
  const showBookmarksBehind = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>): void => {
      const behind =
        behindFrom === undefined ? [] : bookmarks.slice(behindFrom);

      contextMenu(() =>
        behind.map((bookmark) => ({
          action: () => openBookmark(bookmark),
          icon: bookmark.icon,
          label: bookmark.name,
        }))
      ).onContextMenuCapture(
        undefined,
        event.currentTarget.getBoundingClientRect()
      );
    },
    [behindFrom, bookmarks, contextMenu, openBookmark]
  );
  const submitAddress = useCallback((): void => {
    const address =
      autonomiAddressOf(addressText) ??
      (isManifestLink(addressText) ? addressText.trim() : undefined);
    const ownPage = address ? undefined : typedBuiltInUrl(addressText);

    if (ownPage) {
      setAddressText(barText(ownPage));
      setInvalidAddress(false);
      goToPage(ownPage);
    } else if (address) {
      goTo(address);
    } else {
      setInvalidAddress(true);

      return;
    }

    window.getSelection()?.removeAllRanges();
    inputRef.current?.blur();
  }, [addressText, goTo, goToPage]);
  const followLink = useCallback(
    (link: FollowedLink, event: MouseEvent, article: HTMLElement): void => {
      if (link.kind === "autonomi") {
        if (event.ctrlKey || event.metaKey || event.button === 1) {
          openInNewTab(link.address, link.name);
        } else {
          goTo(link.address, link.name);
        }
      } else if (link.kind === "builtIn") {
        if (event.ctrlKey || event.metaKey || event.button === 1) {
          openInNewTab(link.url, link.name);
        } else {
          goToPage(link.url);
        }
      } else if (link.kind === "fragment") {
        scrollToFragment(article, link.fragment);
      } else if (link.kind === "web") {
        openInBrowserTab(link.url, AUTONOMI_BROWSER_NOTICE_TITLE);
      }
    },
    [goTo, goToPage, openInNewTab]
  );
  const openInVideoPlayer = useCallback(
    (address: string): void =>
      open("VideoPlayer", { autonomiAddress: address }),
    [open]
  );
  const [opening, setOpening] = useState<{ page: Page; text: string }>();
  const openInCatalogApp = useCallback(async (): Promise<void> => {
    if (
      page?.kind !== "file" ||
      !page.catalog ||
      !page.bytes ||
      page.address === undefined
    ) {
      return;
    }

    try {
      const path = await keepCatalogCopy(
        { exists, readFile, stat, updateFolder, writeFile },
        page.address,
        Buffer.from(page.bytes),
        page.catalog
      );

      setOpening(undefined);
      open(
        page.catalog === "automusic" ? autoMusicProcess() : autoTubeProcess(),
        { url: path }
      );
    } catch {
      setOpening({
        page,
        text:
          page.catalog === "automusic"
            ? AUTOMUSIC_CATALOG_NOT_KEPT_TEXT
            : CATALOG_NOT_KEPT_TEXT,
      });
    }
  }, [exists, open, page, readFile, stat, updateFolder, writeFile]);
  const openAppStore = useOpenAppStore();
  const openInCraftedApp = useCallback(async (): Promise<void> => {
    if (
      page?.kind !== "file" ||
      !page.crafted ||
      page.crafted.kind === "addresses" ||
      page.address === undefined
    ) {
      return;
    }

    const { pid } = offeredApp(page.crafted.kind);
    const catalogTitle = linkTitleOf(page.crafted.title);

    if (!pid) return;
    if (isInstalledAppPid(pid)) await whenAppsRegistered();

    const linked = linkArgumentsFor(pid, {
      playlist: page.lasting ?? page.address,
      ...(catalogTitle && { title: catalogTitle }),
    });

    if (linked?.appStore) openAppStore(linked.appStore);
    else open(pid, linked);
  }, [open, openAppStore, page]);
  const openInDatabaseApp = useCallback(async (): Promise<void> => {
    if (
      page?.kind !== "file" ||
      !page.database ||
      !page.bytes ||
      page.address === undefined
    ) {
      return;
    }

    try {
      const path = await keepDatabaseCopy(
        { exists, mkdirRecursive, readFile, stat, updateFolder, writeFile },
        page.address,
        Buffer.from(page.bytes),
        page.database
      );

      setOpening(undefined);
      open(dbViewerProcess(), { autonomiAddress: page.address, url: path });
    } catch {
      setOpening({ page, text: DATABASE_NOT_KEPT_TEXT });
    }
  }, [
    exists,
    mkdirRecursive,
    open,
    page,
    readFile,
    stat,
    updateFolder,
    writeFile,
  ]);
  const openDownloads = useCallback(
    (): void => open("FileExplorer", { url: DOWNLOADS_FOLDER }),
    [open]
  );
  const downloading = progress?.phase === "downloading" ? progress : undefined;
  const blocked = page?.kind === "markdown" ? page.rendered.blocked : 0;

  useEffect(() => {
    setAddressText(barText(url));
    setInvalidAddress(false);
  }, [url]);

  useEffect(() => {
    if (!isAntFile(url) && !isManifestLink(url)) return;

    if (shownAddress) {
      setAddressText(shownAddress);
    } else if (privateFileName !== undefined) {
      setAddressText(privateFileText(privateFileName));
    }
  }, [privateFileName, shownAddress, url]);

  useEffect(() => {
    if (
      page?.kind === "markdown" &&
      page.rendered.title &&
      page.address !== undefined
    ) {
      titlesRef.current.set(page.address, page.rendered.title);

      if (page.lasting) {
        titlesRef.current.set(page.lasting, page.rendered.title);
      }
    }
  }, [page]);

  useEffect(() => onTitle(tabId, shownTitle), [onTitle, shownTitle, tabId]);

  useEffect(() => {
    if (active && shownTitle !== undefined) prependFileToTitle(shownTitle);
  }, [active, prependFileToTitle, shownTitle]);

  const askFirst = editorOn?.dirty ? editorOn.askFirst : undefined;
  const unsavedName = editorOn?.name ?? SITE_MAKER_TITLE;

  useEffect(() => {
    onUnsaved(tabId, askFirst && { askFirst, name: unsavedName });
  }, [askFirst, onUnsaved, tabId, unsavedName]);

  useEffect(() => () => onUnsaved(tabId, undefined), [onUnsaved, tabId]);

  useLayoutEffect(() => {
    const list = listRef.current;
    const measure = (): void => {
      if (list) setBehindFrom(firstBehind(list));
    };
    const observer =
      list && typeof ResizeObserver === "function"
        ? new ResizeObserver(measure)
        : undefined;

    measure();
    if (list) observer?.observe(list.parentElement ?? list);

    return () => observer?.disconnect();
  }, [bookmarks]);

  useEffect(() => {
    if (focusBar) inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <StyledAutonomiBrowser hidden={!active} role="tabpanel">
      <nav aria-label="Toolbar">
        <div>
          <Button
            disabled={!canGoBack}
            onClick={() => goInHistory(-1)}
            {...label("Click to go back", "Back")}
            {...backMenu}
          >
            <Arrow direction="left" />
          </Button>
          <Button
            disabled={!canGoForward}
            onClick={() => goInHistory(1)}
            {...label("Click to go forward", "Forward")}
            {...forwardMenu}
          >
            <Arrow direction="right" />
          </Button>
          <Button
            onClick={progress ? stop : () => leave(reload)}
            onContextMenu={haltEvent}
            {...(progress
              ? label("Stop loading this page", "Stop")
              : label("Reload this page", "Reload"))}
          >
            {progress ? <Stop /> : <Refresh />}
          </Button>
          <Button
            onClick={() => leave(() => (url ? navigate("") : reload()))}
            onContextMenu={haltEvent}
            {...label("Go to the home page", "Home")}
          >
            <HomeIcon />
          </Button>
        </div>
        <input
          ref={inputRef}
          aria-invalid={invalidAddress || undefined}
          aria-label="Autonomi address"
          onChange={({ target }) => {
            setAddressText(target.value);
            setInvalidAddress(false);
          }}
          onFocusCapture={() => inputRef.current?.select()}
          onKeyDown={({ key }) => {
            if (key === "Enter") {
              submitAddress();
            } else if (key === "Escape") {
              setAddressText(barText(url));
              setInvalidAddress(false);
            }
          }}
          placeholder="Autonomi Address"
          value={addressText}
          {...ADDRESS_INPUT_PROPS}
        />
        <div className="bookmarking">
          <Button
            disabled={shareDisabled}
            onClick={sharePage}
            onContextMenu={haltEvent}
            {...label("Share a link to this page", "Share")}
          >
            <ShareIcon />
          </Button>
          <Button
            aria-pressed={bookmarked}
            className="star"
            disabled={starDisabled}
            onClick={toggleBookmark}
            onContextMenu={haltEvent}
            {...(bookmarked
              ? label("Remove this page from the bookmarks", "Remove bookmark")
              : label("Bookmark this page"))}
          >
            <StarIcon filled={bookmarked} />
          </Button>
          <Button
            onClick={() => goToPage(BOOKMARKS_URL)}
            onContextMenu={haltEvent}
            {...label("Show all bookmarks", BOOKMARKS_TITLE)}
          >
            <BookmarksIcon />
          </Button>
        </div>
      </nav>
      <nav aria-label="Bookmarks" className="bookmarks">
        <span ref={listRef} className="list">
          {bookmarks.length === 0 && (
            <span className="hint">{NO_BOOKMARKS_HINT}</span>
          )}
          {bookmarks.map((bookmark, index) => {
            const { icon, name } = bookmark;
            const target = bookmarkKey(bookmark);
            const behind = behindFrom !== undefined && index >= behindFrom;

            return (
              <Button
                key={target}
                aria-hidden={behind || undefined}
                className={behind ? "behind" : undefined}
                onClick={({ ctrlKey, metaKey }) =>
                  openBookmark(bookmark, ctrlKey || metaKey)
                }
                tabIndex={behind ? -1 : undefined}
                title={`${name}\n${
                  isPageBookmark(bookmark)
                    ? BUILT_IN_TEXT
                    : autonomiLink(bookmark.address)
                }`}
                {...bookmarkMenu(target, name)}
              >
                {icon && <Icon alt="" imgSize={16} src={icon} />}
                {name}
              </Button>
            );
          })}
        </span>
        {behindFrom !== undefined && (
          <Button
            aria-haspopup="menu"
            className="more"
            onClick={showBookmarksBehind}
            onContextMenu={haltEvent}
            {...label(MORE_BOOKMARKS_TITLE, MORE_BOOKMARKS_LABEL)}
          >
            <MoreBookmarksIcon />
          </Button>
        )}
      </nav>
      {progress && (
        <div className="status">
          <p role="status">{progressText(progress)}</p>
          <progress
            aria-label="Download progress"
            max={downloading ? Math.max(1, downloading.total) : undefined}
            value={downloading?.loaded}
          />
        </div>
      )}
      {!progress && invalidAddress && (
        <div className="status">
          <p role="alert">{INVALID_ADDRESS_TEXT}</p>
        </div>
      )}
      {lasting && (
        <div className="lasting" role="note">
          <p>
            {LASTING_NOTE_TEXT}
            <a
              href={autonomiLink(lasting.target)}
              onAuxClick={(event) => openVersion(event, lasting.target)}
              onClick={(event) => openVersion(event, lasting.target)}
              title={autonomiLink(lasting.target)}
            >
              {shortAddress(lasting.target)}
            </a>
          </p>
        </div>
      )}
      {blocked > 0 && (
        <OnlineImagesBar
          notice={onlineImagesText(blocked)}
          onLoadOnlineImages={allowOnlineImages}
        />
      )}
      <PageView
        images={images}
        onLink={followLink}
        onMediaFailed={mediaFailed}
        onMediaReady={mediaReady}
        onOpenAppFile={openAppFile}
        onOpenDownloads={openDownloads}
        onOpenInCatalogApp={openInCatalogApp}
        onOpenInCraftedApp={openInCraftedApp}
        onOpenInCrafter={openInCrafter}
        onOpenInDatabaseApp={openInDatabaseApp}
        onOpenInVideoPlayer={openInVideoPlayer}
        onSave={save}
        onSearch={search}
        openingProblem={
          opening && opening.page === page ? opening.text : undefined
        }
        page={page}
        saving={saving}
        siteMaker={siteMaker}
      />
    </StyledAutonomiBrowser>
  );
};

export default memo(BrowserTab);
