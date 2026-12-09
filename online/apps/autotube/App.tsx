import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AutoThumbnailsContext } from "apps/autotube/autoThumbnailsContext";
import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  searchVideos,
  sourceKey,
  videoById,
} from "apps/autotube/catalog";
import { type DefaultCatalog } from "apps/autotube/defaults";
import { shortAddress } from "apps/autotube/format";
import { addedCountsText } from "apps/autotube/functions";
import Home, {
  CARDS_AT_ONCE,
  CatalogProblem,
  columnsFor,
} from "apps/autotube/Home";
import ImportSheet, { type AddedCatalog } from "apps/autotube/ImportSheet";
import { LibraryContext } from "apps/autotube/libraryContext";
import LinkedPlaylist, {
  linkedPlaylistOf,
  type LinkedRead,
  LinkedScope,
  onlyPlaylistOf,
  readLinkedCatalog,
} from "apps/autotube/LinkedPlaylist";
import LinkOpening, { type OpeningKind } from "apps/autotube/LinkOpening";
import { errorText, inOs, os, pickOpen } from "apps/autotube/os";
import { finishUploads } from "apps/autotube/pendingUploads";
import PlaylistPage from "apps/autotube/PlaylistPage";
import PlaylistsView from "apps/autotube/PlaylistsView";
import Rail, { type Section } from "apps/autotube/Rail";
import {
  type AutoTubeSort,
  type AutoTubeTheme,
  setSetting,
  useSettings,
} from "apps/autotube/settings";
import SettingsPage from "apps/autotube/SettingsPage";
import ShareSheet from "apps/autotube/ShareSheet";
import StyledAutoTube, { GlobalStyle } from "apps/autotube/StyledAutoTube";
import {
  ThemeContext,
  themeOf,
  type ThemeState,
  useSystemTheme,
} from "apps/autotube/theme";
import TopBar from "apps/autotube/TopBar";
import useAutoThumbnails from "apps/autotube/useAutoThumbnails";
import useCatalog from "apps/autotube/useCatalog";
import useLibrary from "apps/autotube/useLibrary";
import useViewHistory, { type View } from "apps/autotube/useViewHistory";
import useWatchState from "apps/autotube/useWatchState";
import useWidth from "apps/autotube/useWidth";
import VideoPage from "apps/autotube/VideoPage";
import { continueWatching } from "apps/autotube/watchState";


export const NARROW_WIDTH = 640;
export const COMPACT_WIDTH = 720;
export const TINY_WIDTH = 520;
export const STACKED_WIDTH = 900;

export const NOT_IN_CATALOG_TEXT = "This video is not in the catalog any more.";
export const NOT_A_PLAYLIST_TEXT =
  "This playlist is not in the catalog any more.";
export const ADDED_TEXT = "Added to the library";
export const UPDATED_TEXT = "In the library already: its details are updated";
export const addedCatalogText = (
  videos: number,
  playlists: number,
  title: string
): string => `Added ${addedCountsText(videos, playlists)} from ${title}`;
export const ADDED_TOAST_MS = 8000;

type LinkedView = Extract<View, { kind: "linked" }>;

type Opening = { address?: string; kind: OpeningKind };

type LinkedDefault = {
  id: string;
  refused?: true;
  video?: { address: string; start?: number; title?: string };
};

const sectionOf = (view: View): Section | undefined => {
  switch (view.kind) {
    case "home":
    case "import":
    case "playlists":
    case "settings":
      return view.kind;
    case "playlist":
      return "playlists";
    case "share":
      return "settings";
    default:
      return undefined;
  }
};

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));

const App: FC = () => {
  const {
    autoTubeAutoplay,
    autoTubeCardFrames,
    autoTubeHistory,
    autoTubeSort,
    autoTubeTheme,
    autoTubeThumbnailsFromPlayback,
    autoTubeVolume,
  } = useSettings();
  const systemTheme = useSystemTheme();
  const theme = themeOf(autoTubeTheme, systemTheme);
  const themeState = useMemo<ThemeState>(
    () => ({ setting: autoTubeTheme, theme }),
    [autoTubeTheme, theme]
  );
  const catalog = useCatalog();
  const library = useLibrary(catalog);
  const [openProblem, setOpenProblem] = useState<string>();
  const watch = useWatchState(autoTubeHistory);
  const [temporary, setTemporary] = useState<CatalogVideo[]>([]);
  const openedLinkRef = useRef(0);
  const [linkedReads, setLinkedReads] = useState<
    Readonly<Record<string, LinkedRead>>
  >({});
  const linkedReadsRef = useRef(linkedReads);
  const [linkedDefault, setLinkedDefault] = useState<LinkedDefault>();
  const [opening, setOpening] = useState<Opening>();
  const heardLinkRef = useRef(0);
  const {
    back: backInHistory,
    canGoBack,
    canGoForward,
    forward: forwardInHistory,
    go: goInHistory,
    replace: replaceInHistory,
    view,
    visited,
  } = useViewHistory();
  const { back, forward, go, replace } = useMemo(() => {
    const ending =
      <Args extends unknown[]>(move: (...args: Args) => void) =>
      (...args: Args): void => {
        setOpening(undefined);
        move(...args);
      };

    return {
      back: ending(backInHistory),
      forward: ending(forwardInHistory),
      go: ending(goInHistory),
      replace: ending(replaceInHistory),
    };
  }, [backInHistory, forwardInHistory, goInHistory, replaceInHistory]);
  const viewRef = useRef(view);

  linkedReadsRef.current = linkedReads;
  viewRef.current = view;
  const [failedPictures, setFailedPictures] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const setPictureAside = useCallback(
    (address: string): void =>
      setFailedPictures((current) =>
        current.has(address) ? current : new Set([...current, address])
      ),
    []
  );
  const autoThumbnails = useAutoThumbnails({
    catalog,
    failedPictures,
    framesOn: autoTubeCardFrames,
    library,
    onSetAside: setPictureAside,
    watching: view.kind === "video",
  });
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [tag, setTag] = useState<string>();
  const [railShown, setRailShown] = useState(true);
  const [rootRef, width] = useWidth();
  const [contentRef, contentWidth] = useWidth();
  const mainRef = useRef<HTMLElement>(null);
  const setMain = useCallback(
    (main: HTMLElement | null): void => {
      mainRef.current = main;
      contentRef(main);
    },
    [contentRef]
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const [toSearch, setToSearch] = useState(0);
  const leftVideoRef = useRef<string>(undefined);
  const goingBackRef = useRef(false);
  const homeRef = useRef({ count: CARDS_AT_ONCE, scrollTop: 0 });
  const keepHomeCount = useCallback((count: number): void => {
    homeRef.current.count = count;
  }, []);
  const now = useMemo(() => Date.now(), []);
  const narrow = width !== undefined && width < NARROW_WIDTH;

  const goHome = useCallback((): void => go({ kind: "home" }), [go]);
  const goBack = useCallback((): void => {
    if (canGoBack) goingBackRef.current = true;
    back();
  }, [back, canGoBack]);
  const openVideo = useCallback(
    (video: CatalogVideo): void => go({ id: video.id, kind: "video" }),
    [go]
  );
  const openNext = useCallback(
    (video: CatalogVideo, at?: number): void =>
      go(
        view.kind === "video" && (view.playlist || view.shared)
          ? {
              at,
              id: video.id,
              kind: "video",
              ...(view.playlist !== undefined && { playlist: view.playlist }),
              ...(view.queue !== undefined && { queue: view.queue }),
              ...(view.shared !== undefined && { shared: view.shared }),
            }
          : { id: video.id, kind: "video" }
      ),
    [go, view]
  );
  const showTag = useCallback(
    (name: string): void => {
      setTag(name);
      setSearch("");
      go({ kind: "home" });
    },
    [go]
  );
  const openPlaylist = useCallback(
    (playlist: CatalogPlaylist): void =>
      go({ id: playlist.id, kind: "playlist" }),
    [go]
  );
  const [playedFrom, setPlayedFrom] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<{
    key: number;
    text: string;
    video?: CatalogVideo;
  }>();
  const addedRef = useRef(0);
  const ringed = useMemo(
    () => (added?.video ? { id: added.video.id, key: added.key } : undefined),
    [added]
  );
  const showAdded = useCallback(
    (video: CatalogVideo, updated: boolean): void => {
      if (
        searchVideos([video], search).length === 0 ||
        (tag !== undefined && !video.tags.includes(tag))
      ) {
        setSearch("");
        setTag(undefined);
      }

      addedRef.current += 1;
      setAdded({
        key: addedRef.current,
        text: updated ? UPDATED_TEXT : ADDED_TEXT,
        video,
      });
      replace({ kind: "home" });
    },
    [replace, search, tag]
  );
  const showAddedCatalog = useCallback(
    ({ playlists, title, videos }: AddedCatalog): void => {
      setSearch("");
      setTag(undefined);
      addedRef.current += 1;
      setAdded({
        key: addedRef.current,
        text: addedCatalogText(videos, playlists, title),
      });
      replace({ kind: "home" });
    },
    [replace]
  );
  const videos = library.catalog?.videos;
  const toContinue = useMemo(
    () => continueWatching(watch.state, videos ?? []),
    [videos, watch.state]
  );
  const changeSearch = useCallback(
    (text: string): void => {
      setSearch(text);
      if (text) goHome();
    },
    [goHome]
  );
  const chooseTheme = useCallback(
    (setting: AutoTubeTheme): void => setSetting("autoTubeTheme", setting),
    []
  );
  const chooseSort = useCallback(
    (sort: AutoTubeSort): void => setSetting("autoTubeSort", sort),
    []
  );
  const goToSection = useCallback(
    (section: Section): void => go({ kind: section }),
    [go]
  );
  const {
    defaults,
    hide: hideDefault,
    playlistDefaults,
    show: showDefault,
  } = library;
  const hideCatalog = useCallback(
    async (from: DefaultCatalog, then: View): Promise<void> => {
      await hideDefault(from.id);
      replace(then);
    },
    [hideDefault, replace]
  );
  const openCatalog = useCallback(async (): Promise<void> => {
    const { open } = catalog;

    try {
      const chosen = await pickOpen([".json"]);

      if (chosen) {
        open(chosen);
        setOpenProblem(undefined);
      }
    } catch (error) {
      setOpenProblem(
        `The catalog could not be opened: ${errorText(error) || "the OS refused it"}.`
      );
    }
  }, [catalog]);
  const windowKey = useCallback(
    (event: KeyboardEvent | React.KeyboardEvent): boolean => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey) return false;

      if (
        event.key === "/" &&
        view.kind !== "import" &&
        !isTyping(event.target)
      ) {
        setSearching(true);
        setToSearch((asked) => asked + 1);
      } else if (
        event.key === "Escape" &&
        (view.kind === "video" ||
          view.kind === "import" ||
          view.kind === "share")
      ) {
        goBack();
      } else {
        return false;
      }

      event.preventDefault();
      event.stopPropagation();

      return true;
    },
    [goBack, view.kind]
  );
  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      windowKey(event);
    },
    [windowKey]
  );
  const windowKeyRef = useRef(windowKey);

  windowKeyRef.current = windowKey;

  const shownCatalog = library.catalog;
  const libraryLoading = library.loading;
  const openLinkedVideo = useCallback(
    ({
      address,
      start,
      title,
    }: {
      address: string;
      start?: number;
      title?: string;
    }): void => {
      const from = start === undefined ? {} : { start };
      const listed = shownCatalog?.videos.find(
        ({ source }) => sourceKey(source) === sourceKey({ address })
      );

      if (listed) {
        go({ id: listed.id, kind: "video", linked: true, ...from });
        return;
      }

      const opened: CatalogVideo = {
        id: `v-address-${address}`,
        source: { address },
        tags: [],
        title: title ?? shortAddress(address),
      };

      setTemporary((kept) => [
        ...kept.filter(({ id: other }) => other !== opened.id),
        opened,
      ]);
      go({ id: opened.id, kind: "video", linked: true, ...from });
    },
    [go, shownCatalog]
  );
  const openInLinked = useCallback(
    (shared: Catalog, linked: LinkedView): void => {
      const { address: from, start, title, video: address } = linked;

      if (address === undefined) return;

      const key = sourceKey({ address });
      const byId = new Map(shared.videos.map((entry) => [entry.id, entry]));
      const entries = linkedPlaylistOf(shared, from, title).videos.map((id) =>
        byId.get(id)
      );
      const at = entries.findIndex(
        (entry) => entry !== undefined && sourceKey(entry.source) === key
      );
      const entry =
        entries[at] ??
        shared.videos.find(({ source }) => sourceKey(source) === key);

      if (!entry) {
        openLinkedVideo({ address, start, title });
        return;
      }

      go({
        ...(at === -1 ? {} : { at }),
        id: entry.id,
        kind: "video",
        linked: true,
        shared: from,
        ...(start === undefined ? {} : { start }),
      });
    },
    [go, openLinkedVideo]
  );
  const readLinked = useCallback(
    async (address: string): Promise<void> => {
      const keep = (read: LinkedRead): void =>
        setLinkedReads((reads) => ({ ...reads, [address]: read }));
      const read = await readLinkedCatalog(address, (text) =>
        keep({ state: "reading", text })
      );
      const onShow = viewRef.current;

      keep(read);
      setOpening((waiting) =>
        waiting?.address === address ? undefined : waiting
      );
      if (
        read.state === "read" &&
        onShow.kind === "linked" &&
        onShow.address === address
      ) {
        openInLinked(read.catalog, onShow);
      }
    },
    [openInLinked]
  );

  useEffect(() => {
    const link = catalog.openedLink;

    if (!link || openedLinkRef.current === link.serial) return;

    const { address, playlist, start, title } = link;
    const kind: OpeningKind = address === undefined ? "playlist" : "video";

    if (catalog.loading || libraryLoading) {
      if (heardLinkRef.current !== link.serial) {
        heardLinkRef.current = link.serial;
        setOpening({ kind });
      }
      return;
    }

    openedLinkRef.current = link.serial;

    const builtIn =
      playlist === undefined
        ? undefined
        : defaults.find((listed) => listed.address === playlist);

    setLinkedDefault(
      builtIn && {
        id: builtIn.id,
        ...(address !== undefined && { video: { address, start, title } }),
      }
    );

    if (builtIn) {
      const { hidden, id } = builtIn;

      if (hidden) {
        showDefault(id).catch(() =>
          setLinkedDefault((waiting) =>
            waiting?.id === id ? { ...waiting, refused: true } : waiting
          )
        );
      }
      return;
    }

    if (playlist === undefined) {
      if (address !== undefined) openLinkedVideo({ address, start, title });
      return;
    }

    const linked: LinkedView = {
      address: playlist,
      kind: "linked",
      ...(start !== undefined && { start }),
      ...(title !== undefined && { title }),
      ...(address !== undefined && { video: address }),
    };
    const read = linkedReadsRef.current[playlist];

    go(linked);
    if (read?.state === "read") {
      openInLinked(read.catalog, linked);
      return;
    }

    setOpening({ address: playlist, kind });
    if (read?.state !== "reading") {
      readLinked(playlist);
    }
  }, [
    catalog.loading,
    catalog.openedLink,
    defaults,
    go,
    libraryLoading,
    openInLinked,
    openLinkedVideo,
    readLinked,
    showDefault,
  ]);

  useEffect(() => {
    if (!linkedDefault) return;

    const from = defaults.find(({ id }) => id === linkedDefault.id);

    if (from?.hidden && !linkedDefault.refused) return;

    setLinkedDefault(undefined);

    const playlist =
      from && onlyPlaylistOf(from.catalog)
        ? shownCatalog?.playlists.find(
            ({ id }) => playlistDefaults.get(id)?.id === from.id
          )
        : undefined;

    if (playlist) {
      go({ id: playlist.id, kind: "playlist" });
    } else {
      setSearch("");
      setTag(undefined);
      go({ kind: "home" });
    }

    const { video } = linkedDefault;

    if (!video) return;

    const key = sourceKey({ address: video.address });
    const at =
      playlist && shownCatalog
        ? playlist.videos.findIndex((id) => {
            const entry = videoById(shownCatalog, id);

            return entry !== undefined && sourceKey(entry.source) === key;
          })
        : -1;

    if (playlist && at !== -1) {
      go({
        at,
        id: playlist.videos[at],
        kind: "video",
        linked: true,
        playlist: playlist.id,
        ...(video.start !== undefined && { start: video.start }),
      });
      return;
    }

    openLinkedVideo(video);
  }, [
    defaults,
    go,
    linkedDefault,
    openLinkedVideo,
    playlistDefaults,
    shownCatalog,
  ]);

  const finishedRef = useRef<string>(undefined);
  const {
    change: changeCatalog,
    inFolder: catalogInFolder,
    launchUploads,
  } = catalog;
  const catalogFolder = catalog.folder?.folder;
  const catalogShown = catalog.catalog !== undefined;

  useEffect(() => {
    const where = `${catalogFolder ?? ""}/${catalogInFolder ?? ""}`;

    if (
      !inOs() ||
      !catalogShown ||
      catalogInFolder === undefined ||
      finishedRef.current === where
    ) {
      return;
    }

    finishedRef.current = where;
    os()
      .autonomi.outcomes()
      .catch(() => [...launchUploads])
      .then((outcomes) =>
        finishUploads(outcomes, {
          change: changeCatalog,
          folder: catalogFolder,
          inFolder: catalogInFolder,
        })
      )
      .catch(() => {
        // empty
      });
  }, [
    catalogFolder,
    catalogInFolder,
    catalogShown,
    changeCatalog,
    launchUploads,
  ]);

  useEffect(() => {
    const timer = added
      ? window.setTimeout(() => setAdded(undefined), ADDED_TOAST_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [added]);
  useEffect(() => {
    if (view.kind !== "home") setAdded(undefined);
  }, [view.kind]);

  useEffect(() => {
    if (view.kind === "video" && view.playlist) {
      const { id: video, playlist } = view;

      setPlayedFrom((played) =>
        played[playlist] === video ? played : { ...played, [playlist]: video }
      );
    }
  }, [view]);

  useEffect(() => {
    const onPageKeyDown = (event: KeyboardEvent): void => {
      if (event.target === document.body) windowKeyRef.current(event);
    };

    document.addEventListener("keydown", onPageKeyDown);

    return () => document.removeEventListener("keydown", onPageKeyDown);
  }, []);

  useEffect(() => {
    if (toSearch > 0) searchRef.current?.focus();
  }, [toSearch]);

  useLayoutEffect(() => {
    const main = mainRef.current;

    if (main) {
      main.scrollTop = view.kind === "home" ? homeRef.current.scrollTop : 0;
    }
  }, [view]);

  useEffect(() => {
    const wentBack = goingBackRef.current;

    goingBackRef.current = false;

    if (view.kind === "video") {
      leftVideoRef.current = view.id;
      return;
    }

    const left = leftVideoRef.current;
    const focused = document.activeElement;

    leftVideoRef.current = undefined;

    if (left && (wentBack || !focused || focused === document.body)) {
      [
        ...(mainRef.current?.querySelectorAll<HTMLElement>("[data-video]") ??
          []),
      ]
        .find((card) => card.dataset.video === left)
        ?.focus({ preventScroll: true });
    }
  }, [view]);

  const sheet = view.kind === "import" || view.kind === "share";
  const importRead =
    view.kind === "import" && view.shared !== undefined
      ? linkedReads[view.shared]
      : undefined;
  const importShared =
    view.kind === "import" &&
    view.shared !== undefined &&
    importRead?.state === "read"
      ? {
          address: view.shared,
          catalog: importRead.catalog,
          name: importRead.catalog.title ?? shortAddress(view.shared),
        }
      : undefined;
  const shown: View = sheet
    ? ([...visited]
        .reverse()
        .find(
          ({ kind }) =>
            kind !== "import" && kind !== "share" && kind !== "video"
        ) ?? {
        kind: "home",
      })
    : view;
  const problemPage = catalog.problem ? (
    <CatalogProblem
      actions={[
        ["Home", goHome],
        ["Settings", () => go({ kind: "settings" })],
      ]}
      problem={catalog.problem}
    />
  ) : undefined;
  let page: React.JSX.Element;

  switch (shown.kind) {
    case "home":
      page = (
        <Home
          added={ringed}
          catalog={shownCatalog}
          contentWidth={contentWidth}
          continueWatching={toContinue}
          hasFolder={catalog.folder !== undefined}
          initialCount={homeRef.current.count}
          lastName={catalog.lastName}
          lastOutsideFolder={catalog.lastOutsideFolder}
          loading={catalog.loading || libraryLoading}
          now={now}
          onCatalogs={() => go({ kind: "settings", section: "catalogs" })}
          onChooseFolder={
            catalog.needsFolder ? catalog.chooseFolder : undefined
          }
          onClearSearch={() => changeSearch("")}
          onCount={keepHomeCount}
          onImport={() => go({ kind: "import" })}
          onOpen={openVideo}
          onOpenCatalog={openCatalog}
          onReload={catalog.reload}
          onSettings={() => go({ kind: "settings" })}
          onTag={setTag}
          opened={catalog.file !== undefined}
          openProblem={openProblem ?? catalog.folderProblem}
          openSaved={catalog.openSaved}
          problem={catalog.problem}
          saveNew={catalog.saveNew}
          search={search}
          sort={autoTubeSort}
          tag={tag}
          withDefaults={library.withDefaults}
        />
      );
      break;
    case "video": {
      const linkedRead = shown.shared ? linkedReads[shown.shared] : undefined;
      const sharedCatalog =
        linkedRead?.state === "read" ? linkedRead.catalog : undefined;
      const listedIn = shown.shared ? sharedCatalog : shownCatalog;
      const listed = listedIn ? videoById(listedIn, shown.id) : undefined;
      const extra = listed
        ? undefined
        : temporary.find(({ id: kept }) => kept === shown.id);
      const video = listed ?? extra;
      const linkTitle = shown.shared
        ? [...visited]
            .reverse()
            .find(
              (seen): seen is LinkedView =>
                seen.kind === "linked" && seen.address === shown.shared
            )?.title
        : undefined;
      const playlist =
        sharedCatalog && shown.shared
          ? linkedPlaylistOf(sharedCatalog, shown.shared, linkTitle)
          : shown.playlist
            ? shownCatalog?.playlists.find(
                ({ id: playlistId }) => playlistId === shown.playlist
              )
            : undefined;
      const videoPage = video && (
        <VideoPage
          key={`${shown.shared ?? ""}:${shown.at ?? ""}:${video.id}`}
          at={shown.at}
          autoplay={autoTubeAutoplay}
          catalog={catalog}
          library={library}
          linked={shown.linked === true}
          narrow={(contentWidth ?? STACKED_WIDTH) < STACKED_WIDTH}
          now={now}
          onBack={goBack}
          onHideCatalog={(from) => hideCatalog(from, { kind: "home" })}
          onOpen={openNext}
          onTag={showTag}
          order={shown.queue ?? playlist?.videos}
          playlistTitle={playlist?.title}
          sharedCatalog={sharedCatalog}
          start={shown.start}
          temporary={Boolean(extra) || sharedCatalog !== undefined}
          thumbnailsFromPlayback={autoTubeThumbnailsFromPlayback}
          video={video}
          volume={autoTubeVolume}
          watch={watch}
        />
      );

      page = videoPage ? (
        sharedCatalog ? (
          <LinkedScope>{videoPage}</LinkedScope>
        ) : (
          videoPage
        )
      ) : (
        (problemPage ?? (
          <section aria-busy={!shownCatalog || undefined} className="empty">
            {shownCatalog && (
              <>
                <h2 className="section-title">{NOT_IN_CATALOG_TEXT}</h2>
                <button className="pill" onClick={goHome} type="button">
                  Home
                </button>
              </>
            )}
          </section>
        ))
      );
      break;
    }
    case "linked":
      page = (
        <LinkedPlaylist
          key={shown.address}
          address={shown.address}
          now={now}
          onHome={goHome}
          onImport={() => go({ kind: "import", shared: shown.address })}
          onPlay={(video, at, queue) =>
            go({
              at,
              id: video.id,
              kind: "video",
              ...(queue && { queue }),
              shared: shown.address,
            })
          }
          onRetry={() => readLinked(shown.address)}
          onTag={showTag}
          read={linkedReads[shown.address]}
          title={shown.title}
        />
      );
      break;
    case "playlists":
      page = (library.withDefaults ? undefined : problemPage) ?? (
        <PlaylistsView
          catalog={shownCatalog}
          columns={columnsFor(contentWidth)}
          onOpen={openPlaylist}
        />
      );
      break;
    case "playlist": {
      const playlist = shownCatalog?.playlists.find(
        ({ id: listed }) => listed === shown.id
      );
      const from = playlist && library.playlistDefaults.get(playlist.id);

      page =
        shownCatalog && playlist ? (
          <PlaylistPage
            key={playlist.id}
            catalog={shownCatalog}
            current={playedFrom[playlist.id]}
            from={from?.title}
            now={now}
            onHide={
              from ? () => hideCatalog(from, { kind: "playlists" }) : undefined
            }
            onPlay={(video, at, queue) =>
              go({
                at,
                id: video.id,
                kind: "video",
                playlist: playlist.id,
                ...(queue && { queue }),
              })
            }
            onTag={showTag}
            playlist={playlist}
          />
        ) : (
          (problemPage ?? (
            <section aria-busy={!shownCatalog || undefined} className="empty">
              {shownCatalog && (
                <>
                  <h2 className="section-title">{NOT_A_PLAYLIST_TEXT}</h2>
                  <button
                    className="pill"
                    onClick={() => go({ kind: "playlists" })}
                    type="button"
                  >
                    Playlists
                  </button>
                </>
              )}
            </section>
          ))
        );
      break;
    }
    default:
      page = (
        <SettingsPage
          catalog={catalog}
          failedPictures={failedPictures}
          frames={autoThumbnails.frames}
          library={library}
          onFailedPictures={setFailedPictures}
          onShare={() => go({ kind: "share" })}
          section={"section" in shown ? shown.section : undefined}
          watch={watch}
        />
      );
  }

  return (
    <ThemeContext.Provider value={themeState}>
      <AutoThumbnailsContext.Provider value={autoThumbnails}>
        <LibraryContext.Provider value={library}>
          <GlobalStyle />
          <StyledAutoTube
            ref={rootRef}
            data-compact={(width ?? COMPACT_WIDTH) < COMPACT_WIDTH || undefined}
            data-narrow={narrow || undefined}
            data-rail={railShown || narrow ? undefined : "hidden"}
            data-searching={searching || Boolean(search) || undefined}
            data-theme={theme}
            data-tiny={(width ?? TINY_WIDTH) < TINY_WIDTH || undefined}
            onKeyDown={onKeyDown}
          >
            <div className="layer" inert={sheet || undefined}>
              <TopBar
                canGoBack={canGoBack}
                canGoForward={canGoForward}
                onBack={goBack}
                onForward={forward}
                onHome={goHome}
                onSearch={changeSearch}
                onSearching={setSearching}
                onSort={chooseSort}
                onTheme={chooseTheme}
                onToggleRail={() => setRailShown((was) => !was)}
                railShown={railShown}
                search={search}
                searchRef={searchRef}
                sort={autoTubeSort}
              />
              { }
              <Rail
                current={opening ? undefined : sectionOf(view)}
                onGo={goToSection}
              />
              <main
                ref={setMain}
                className="content"
                onScroll={({ currentTarget }) => {
                  if (view.kind === "home" && !opening) {
                    homeRef.current.scrollTop = currentTarget.scrollTop;
                  }
                }}
              >
                {catalog.folderNotice && (
                  <p className="note folder-notice" role="status">
                    {catalog.folderNotice}
                  </p>
                )}
                {opening ? <LinkOpening kind={opening.kind} /> : page}
              </main>
              {added && view.kind === "home" && (
                <div className="added-toast" role="status">
                  <span>{added.text}</span>
                  {added.video && (
                    <button
                      className="toast-action"
                      onClick={() => {
                        const { video } = added;

                        setAdded(undefined);
                        if (video) openVideo(video);
                      }}
                      type="button"
                    >
                      Play
                    </button>
                  )}
                </div>
              )}
            </div>
            {view.kind === "import" && (
              <ImportSheet
                key={view.shared ?? ""}
                catalog={catalog}
                onAdded={showAdded}
                onAddedCatalog={showAddedCatalog}
                onClose={back}
                shared={importShared}
              />
            )}
            {view.kind === "share" && (
              <ShareSheet catalog={catalog} onClose={back} />
            )}
          </StyledAutoTube>
        </LibraryContext.Provider>
      </AutoThumbnailsContext.Provider>
    </ThemeContext.Provider>
  );
};

export default memo(App);
