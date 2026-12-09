import {
  memo,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AutoCoverAsks,
  AutoCoversContext,
} from "apps/automusic/autoCoversContext";
import {
  addToPlaylist,
  type Album,
  albumOf,
  albumsOf,
  artistIdOf,
  artistOf,
  artistsOf,
  type Catalog,
  type CatalogPlaylist,
  type CatalogTrack,
  isLiked,
  likedTracks,
  moveInPlaylist,
  newPlaylistId,
  playlistTracks,
  removeFromPlaylist,
  removePlaylist,
  removeTrack,
  setLiked,
  sourceKey,
  updateTrack,
  upsertPlaylist,
} from "apps/automusic/catalog";
import CollectionPage, {
  type Collection,
  titleOf,
} from "apps/automusic/CollectionPage";
import ContextMenu, { type MenuItem } from "apps/automusic/ContextMenu";
import { useCoverUrl } from "apps/automusic/Cover";
import { pictureCover } from "apps/automusic/covers";
import {
  adoptTrack,
  adoptTracks,
  type DefaultMark,
  defaultOf,
  mergeLibrary,
  ownIdOf,
} from "apps/automusic/defaults";
import { type DownloadState, downloadTrack } from "apps/automusic/download";
import EditDetailsSheet from "apps/automusic/EditDetailsSheet";
import { plural, shortAddress, songCount } from "apps/automusic/format";
import { useHeld } from "apps/automusic/held";
import Home, { LOAD_ADDRESS_LABEL } from "apps/automusic/Home";
import { HomeIcon, LibraryIcon, SearchIcon } from "apps/automusic/icons";
import ImportSheet, { type ImportedFrom } from "apps/automusic/ImportSheet";
import LibraryPage, {
  libraryEntries,
  type LibraryLayout,
  type LibrarySort,
  sortEntries,
} from "apps/automusic/LibraryPage";
import LinkedStart, {
  ADD_LINKED_HELP,
  ADD_LINKED_LABEL,
  LINKED_LINE_TEXT,
  type LinkedPage,
  linkedPageOf,
  type LinkedRead,
  readLinkedCatalog,
} from "apps/automusic/LinkedCatalog";
import LinkLoading, {
  OPENING_PLAYLIST_TEXT,
  openingText,
} from "apps/automusic/LinkLoading";
import {
  linkedTrack,
  notSharedText,
  shareStart,
  songShareTitle,
} from "apps/automusic/links";
import { CONNECTING_TEXT, downloadingText } from "apps/automusic/media";
import NowPlayingBar from "apps/automusic/NowPlayingBar";
import NowPlayingView from "apps/automusic/NowPlayingView";
import OpenCatalog, { OPEN_CATALOG_LABEL } from "apps/automusic/OpenCatalog";
import {
  canShare,
  confirmDialog,
  copyText,
  errorText,
  inOs,
  NOT_IN_OS_TEXT,
  openLink,
  openShare,
  os,
  pickOpen,
  setWindowFullscreen,
} from "apps/automusic/os";
import { finishUploads } from "apps/automusic/pendingUploads";
import {
  contextName,
  contextOf,
  keyOf,
  nameOf,
  type Pick,
  pickOfView,
  sameContext,
  tracksOf,
  tracksOfContext,
  viewOfContext,
} from "apps/automusic/picks";
import { prunePlayState, usePlayState } from "apps/automusic/playState";
import QueueView from "apps/automusic/QueueView";
import SearchPage from "apps/automusic/SearchPage";
import { setSetting, useSettings } from "apps/automusic/settings";
import SettingsPage from "apps/automusic/SettingsPage";
import ShareSheet from "apps/automusic/ShareSheet";
import { columnsFor } from "apps/automusic/Shelf";
import Sidebar, { type LibraryFilter } from "apps/automusic/Sidebar";
import StyledAutoMusic, {
  COMPACT_WIDTH,
  GlobalStyle,
  NARROW_WIDTH,
} from "apps/automusic/StyledAutoMusic";
import {
  ThemeContext,
  themeOf,
  type ThemeState,
  useSystemTheme,
} from "apps/automusic/theme";
import TopBar from "apps/automusic/TopBar";
import {
  type ListActions,
  type MenuPoint,
  pointOf,
  type TrackPlace,
} from "apps/automusic/TrackList";
import { PICTURE_TYPES } from "apps/automusic/upload";
import UploadSongSheet from "apps/automusic/UploadSongSheet";
import useAutoCovers from "apps/automusic/useAutoCovers";
import useCatalog from "apps/automusic/useCatalog";
import useDefaultCatalogs from "apps/automusic/useDefaultCatalogs";
import usePlayer, {
  announce,
  type PlayerStatus,
} from "apps/automusic/usePlayer";
import useViewHistory, {
  type LinkedLink,
  type View,
} from "apps/automusic/useViewHistory";
import useWidth from "apps/automusic/useWidth";


export { OPEN_CATALOG_LABEL } from "apps/automusic/OpenCatalog";
export { NOT_IN_OS_TEXT } from "apps/automusic/os";
export const APP_TITLE = "AutoMusic";
export const FOLDER_TITLE =
  "AutoMusic keeps its catalog and your music in a folder of the OS.";
export const FOLDER_HELP =
  "Choose one, Music for instance: AutoMusic opens its catalog there each time, with no click, and plays the songs you keep there. You can change it in the App Store.";
export const CHOOSE_FOLDER_LABEL = "Choose folder";
export const NO_CATALOG_TITLE = "Open a catalog";
export const NO_CATALOG_HELP =
  "AutoMusic shows the songs a catalog lists, a JSON file of the OS. With no folder of its own, it opens only the files you choose: open yours.";
export const NO_FOLDER_CATALOG_HELP =
  "AutoMusic shows the songs a catalog lists, a JSON file of the OS: the one in its folder could not be opened (why is said below). Open another, or choose another folder.";
export const FOLDER_NOTICE_TEXT =
  "Your likes, your playlists and the songs you add go in a catalog of your own, in a folder you choose: Music, for instance.";
export const OPEN_NOTICE_TEXT =
  "Your likes, your playlists and the songs you add go in a catalog of your own: open yours.";
export const NO_FOLDER_CATALOG_NOTICE_TEXT =
  "Your likes, your playlists and the songs you add go in your catalog, in AutoMusic's folder, which could not be opened (why is said below): open another, or choose another folder.";
export const CHOOSE_FOLDER_FIRST_TEXT =
  "Choose a folder first: your likes and playlists go in a catalog of your own there.";
export const OPEN_CATALOG_FIRST_TEXT =
  "Open your catalog first: your likes and playlists go in it.";
export const hiddenText = (title: string): string =>
  `${title} is hidden: Settings › Catalogs shows it again.`;
export const notHiddenText = (title: string, error: unknown): string =>
  `${title} could not be hidden: ${errorText(error) || "the OS refused it"}.`;
export const notShownText = (title: string, error: unknown): string =>
  `${title} could not be shown again: ${errorText(error) || "the OS refused it"}.`;
export const PROBLEM_TITLE = "This catalog cannot be shown";
export const PROBLEM_TEXT =
  "AutoMusic reads the file as it is and never writes over one it cannot read. Fix it, or open another.";
export const NOT_FOUND_TITLE = "Not in the library";
export const NOT_FOUND_TEXT = "This is not in the library any more.";
export const IMPORT_SOON_TEXT =
  "Adding music comes with the next part of AutoMusic: songs from the Music folder, files of this computer, and songs by their Autonomi address.";
export const SHARE_SOON_TEXT =
  "Sharing a catalog on Autonomi comes with the next part of AutoMusic.";
export const COPIED_TEXT = "Copied the Autonomi address.";
export const copiedAddressesText = (count: number): string =>
  `Copied ${count} ${count === 1 ? "address" : "addresses"}, one per line.`;
export const NOT_COPIED_TEXT = "The address could not be copied.";
export const NOT_OPENED_TEXT = "The Autonomi Browser could not be opened.";
export const NOT_SAVED_TEXT = "The catalog could not be saved.";
export const CLICK_FIRST_TEXT =
  "Press Play to listen: your browser asks for a click first.";
export const lastCatalogText = (name: string): string =>
  `Opened last: ${name}`;
export const newPlaylistTitle = (count: number): string =>
  `My Playlist #${count}`;
export const addedToText = (title: string): string => `Added to ${title}.`;
export const deleteQuestion = (title: string): string =>
  `Delete the playlist “${title}”? Its songs stay in the library.`;
export const UNDO_LABEL = "Undo";
export const addedText = (count: number): string => `Added ${count} ${count === 1 ? "song" : "songs"}.`;
export const addedFromText = (
  songs: number,
  playlists: number,
  title: string
): string =>
  `Added ${[
    ...(songs > 0 ? [songCount(songs)] : []),
    ...(playlists > 0 ? [plural(playlists, "playlist")] : []),
  ].join(" and ")} from ${title}.`;
export const NOT_A_PICTURE_TEXT =
  "That file could not be drawn as a cover: choose a JPEG, PNG, WebP or GIF picture.";
export const OPEN_IN_BROWSER_LABEL = "Open in Autonomi Browser";
export const removeQuestion = (title: string): string =>
  `Remove “${title}” from the library? Its file, on Autonomi or in the OS, stays where it is.`;
export const TOAST_MS = 8000;
export const MENU_PLAYLISTS = 12;
export const SEEK_STEP_SECONDS = 5;
export const VOLUME_STEP = 5;
const ASSUMED_PAGE_WIDTH = 800;

type Menu = { at: MenuPoint; items: MenuItem[]; label: string };
type Toast = { action?: { label: string; run: () => void }; text: string };
type StartAction = { label: string; onClick: () => void; primary?: boolean };

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));

const onButton = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && ["A", "BUTTON"].includes(target.tagName);

const when = (on: boolean, ...items: MenuItem[]): MenuItem[] =>
  on ? items : [];

const tidied = (items: readonly MenuItem[]): MenuItem[] => {
  const kept: MenuItem[] = [];

  items.forEach((item) => {
    const after = kept[kept.length - 1];

    if (item.kind !== "separator" || (after && after.kind !== "separator")) {
      kept.push(item);
    }
  });
  if (kept[kept.length - 1]?.kind === "separator") kept.pop();

  return kept;
};

const likedIn = (now: Catalog, track: CatalogTrack, on: boolean): Catalog => {
  if (!on) return setLiked(now, ownIdOf(now, track) ?? track.id, false);

  const { catalog: adopted, id } = adoptTrack(now, track);

  return setLiked(adopted, id, true);
};

const NO_PLAYLISTS: readonly CatalogPlaylist[] = [];
const NO_ALBUMS: readonly Album[] = [];

const collectionOf = (pick: Pick, catalog: Catalog): Collection => {
  switch (pick.kind) {
    case "album":
    case "artist":
      return pick;
    case "playlist":
      return {
        kind: "playlist",
        playlist: pick.playlist,
        tracks: playlistTracks(catalog, pick.playlist),
      };
    default:
      return { kind: "liked", tracks: likedTracks(catalog) };
  }
};

const Pill: FC<StartAction> = ({ label, onClick, primary = false }) => (
  <button
    className={primary ? "pill primary" : "pill"}
    onClick={onClick}
    type="button"
  >
    {label}
  </button>
);

const StartScreen: FC<{
  actions?: ReactNode;
  children?: ReactNode;
  label: string;
  problem?: string;
  text: string;
  title: string;
}> = ({ actions, children, label, problem, text, title }) => (
  <section aria-label={label} className="empty start">
    <h2>{title}</h2>
    <p>{text}</p>
    {children}
    {actions && <div className="buttons">{actions}</div>}
    {problem && <p role="alert">{problem}</p>}
  </section>
);

const OwnNotice: FC<{
  actions: ReactNode;
  children?: ReactNode;
  problem?: string;
  text: string;
}> = ({ actions, children, problem, text }) => (
  <section aria-label="Your catalog" className="own-notice">
    <div className="words">
      <p>{text}</p>
      {children}
      {problem && <p role="alert">{problem}</p>}
    </div>
    <div className="buttons">{actions}</div>
  </section>
);

const Skeleton: FC<{ columns: number }> = ({ columns }) => (
  <div
    aria-busy="true"
    aria-label="Loading"
    className="skeleton-page"
    style={{ "--am-columns": columns } as React.CSSProperties}
  >
    {Array.from({ length: columns * 2 }, (_tile, index) => `tile-${index}`).map(
      (tile) => (
        <div key={tile} className="skeleton" />
      )
    )}
  </div>
);

const App: FC = () => {
  const {
    autoplay,
    rememberLast,
    theme: themeSetting,
    volume,
  } = useSettings();
  const systemTheme = useSystemTheme();
  const theme = themeOf(themeSetting, systemTheme);
  const themeState = useMemo<ThemeState>(
    () => ({ setting: themeSetting, theme }),
    [themeSetting, theme]
  );
  const catalog = useCatalog();
  const defaults = useDefaultCatalogs();
  const held = useHeld();
  const { change, chooseFolder, learn, open } = catalog;
  const { hide: hideCatalog, show: showCatalog } = defaults;
  const own = catalog.catalog;
  const ownPlaylists = own?.playlists ?? NO_PLAYLISTS;
  const shownDefaults = useMemo(
    () => defaults.catalogs.filter(({ hidden }) => !hidden),
    [defaults.catalogs]
  );
  const defaultMarks = useMemo(
    (): DefaultMark[] => shownDefaults.map(({ id, title }) => ({ id, title })),
    [shownDefaults]
  );
  const data = useMemo(
    () => mergeLibrary(own, shownDefaults, held),
    [held, own, shownDefaults]
  );
  const ready = defaults.loaded && !catalog.loading;
  const albums = useMemo(() => (data ? albumsOf(data) : []), [data]);
  const artists = useMemo(
    () => (data ? artistsOf(data, albums) : []),
    [albums, data]
  );
  const playState = usePlayState();
  const learnDuration = useCallback(
    (track: CatalogTrack, seconds: number): void => {
      if (track.duration === undefined || Math.abs(track.duration - seconds) > 1) {
        learn(sourceKey(track.source), {
          duration: Math.round(seconds * 10) / 10,
        });
      }
    },
    [learn]
  );
  const player = usePlayer({
    autoplay,
    onDuration: learnDuration,
    rememberLast,
    volume,
  });
  const { addToQueue, current, file, play, prepare, removeFromQueue } = player;
  const playerRef = useRef(player);

  playerRef.current = player;

  const { back, canGoBack, canGoForward, forward, go, view, visited } =
    useViewHistory();
  const [failedPictures, setFailedPictures] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const setPictureAside = useCallback(
    (address: string): void =>
      setFailedPictures((kept) =>
        kept.has(address) ? kept : new Set([...kept, address])
      ),
    []
  );
  const autoCovers = useAutoCovers({
    failedPictures,
    onSetAside: setPictureAside,
  });
  const coverAsks = useMemo<AutoCoverAsks>(
    () => ({ want: (address) => autoCovers.pictures.want(address) }),
    [autoCovers]
  );
  const [search, setSearch] = useState("");
  const [toSearch, setToSearch] = useState(0);
  const [filter, setFilter] = useState<LibraryFilter>();
  const [sort, setSort] = useState<LibrarySort>("recents");
  const [layout, setLayout] = useState<LibraryLayout>("list");
  const [menu, setMenu] = useState<Menu>();
  const [toast, setToast] = useState<Toast>();
  const [fullscreen, setFullscreen] = useState(false);
  const [editing, setEditing] = useState<CatalogTrack>();
  const downloadRef = useRef<AbortController>(undefined);
  const downloadByOsRef = useRef(false);
  const [uploadingSong, setUploadingSong] = useState<CatalogTrack>();
  const sheetOpen =
    view.kind === "import" ||
    view.kind === "share" ||
    editing !== undefined ||
    uploadingSong !== undefined;
  const finishedRef = useRef<string>(undefined);
  const [openProblem, setOpenProblem] = useState<string>();
  const [waysShown, setWaysShown] = useState(false);
  const [solid, setSolid] = useState(false);
  const [rootRef, width] = useWidth();
  const [pageRef, pageWidth] = useWidth();
  const pageElementRef = useRef<HTMLElement | null>(null);
  const setPage = useCallback(
    (element: HTMLElement | null): void => {
      pageElementRef.current = element;
      pageRef(element);
    },
    [pageRef]
  );
  const preparedRef = useRef(false);
  const openedLinkRef = useRef<number>(undefined);
  const [linkCame, setLinkCame] = useState<{
    serial: number;
    text: string;
    view: View;
    waits: boolean;
  }>();
  const [wasReady, setWasReady] = useState(ready);
  const [revealing, setRevealing] = useState<string>();

  if (catalog.openedLink && linkCame?.serial !== catalog.openedLink.serial) {
    setLinkCame({
      serial: catalog.openedLink.serial,
      text: openingText(catalog.openedLink),
      view,
      waits: !wasReady,
    });
  }
  if (wasReady !== ready) setWasReady(ready);

  const refusedRef = useRef<PlayerStatus>(undefined);
  const [linkedReads, setLinkedReads] = useState<
    ReadonlyMap<string, LinkedRead>
  >(() => new Map());
  const narrow = width !== undefined && width < NARROW_WIDTH;
  const compact = !narrow && width !== undefined && width < COMPACT_WIDTH;
  const columns = columnsFor(pageWidth ?? ASSUMED_PAGE_WIDTH);
  const nowPlaying = useMemo(
    () => viewOfContext(player.context),
    [player.context]
  );
  const hour = new Date().getHours();

  const showToast = useCallback(
    (text: string, action?: Toast["action"]): void =>
      setToast({ ...(action && { action }), text }),
    []
  );
  const closeMenu = useCallback((): void => setMenu(undefined), []);
  const openCatalog = useCallback((): void => {
    pickOpen([".json"])
      .then((chosen) => {
        if (chosen) {
          open(chosen);
          setOpenProblem(undefined);
        }
      })
      .catch((error: unknown) => {
        setOpenProblem(
          `The catalog could not be opened: ${errorText(error) || "the OS refused it"}.`
        );
      });
  }, [open]);
  const pickFolder = useCallback((): void => {
    chooseFolder().catch(() => {
  // empty
});
  }, [chooseFolder]);
  const needOwnCatalog = useCallback((): void => {
    if (catalog.needsFolder) {
      showToast(CHOOSE_FOLDER_FIRST_TEXT, {
        label: CHOOSE_FOLDER_LABEL,
        run: pickFolder,
      });
    } else {
      showToast(OPEN_CATALOG_FIRST_TEXT, {
        label: OPEN_CATALOG_LABEL,
        run: () => {
          setWaysShown(true);
          go({ kind: "home" });
        },
      });
    }
  }, [catalog.needsFolder, go, pickFolder, showToast]);
  const saveChange = useCallback(
    (
      changeOf: (now: Catalog) => Catalog,
      done?: (saved: Catalog) => void
    ): void => {
      if (!catalog.file) {
        needOwnCatalog();
        return;
      }

      change(changeOf)
        .then((saved) => {
          if ("problem" in saved) {
            showToast(saved.problem);
          } else {
            // eslint-disable-next-line promise/no-callback-in-promise
            done?.(saved.catalog);
          }
        })
        .catch((error: unknown) =>
          showToast(errorText(error) || NOT_SAVED_TEXT)
        );
    },
    [catalog.file, change, needOwnCatalog, showToast]
  );
  const likedSources = useMemo(
    () =>
      new Set(
        data ? likedTracks(data).map(({ source }) => sourceKey(source)) : []
      ),
    [data]
  );
  const liked = useCallback(
    (track: CatalogTrack): boolean =>
      data
        ? isLiked(data, track.id) ||
          (defaultOf(track) !== undefined &&
            likedSources.has(sourceKey(track.source)))
        : false,
    [data, likedSources]
  );
  const like = useCallback(
    (track: CatalogTrack, on: boolean): void =>
      saveChange((now) => likedIn(now, track, on)),
    [saveChange]
  );
  const playPick = useCallback(
    (pick: Pick): void => {
      if (!data) return;

      const tracks = tracksOf(pick, data);

      if (tracks.length > 0) play(tracks, 0, contextOf(pick));
    },
    [data, play]
  );
  const newPlaylist = useCallback(
    (tracks: readonly CatalogTrack[] = []): void => {
      const playlist: CatalogPlaylist = {
        addedAt: new Date().toISOString(),
        id: newPlaylistId(),
        title: newPlaylistTitle(ownPlaylists.length + 1),
        tracks: [],
      };

      saveChange(
        (now) => {
          const { catalog: adopted, ids } = adoptTracks(now, tracks);

          return upsertPlaylist(adopted, { ...playlist, tracks: ids });
        },
        () => go({ id: playlist.id, kind: "playlist" })
      );
    },
    [go, ownPlaylists.length, saveChange]
  );
  const editPlaylist = useCallback(
    (id: string, patch: Partial<CatalogPlaylist>): void =>
      saveChange((now) => {
        const found = now.playlists.find((playlist) => playlist.id === id);

        return found ? upsertPlaylist(now, { ...found, ...patch }) : now;
      }),
    [saveChange]
  );
  const addTracksTo = useCallback(
    (playlist: CatalogPlaylist, tracks: readonly CatalogTrack[]): void =>
      saveChange(
        (now) => {
          const { catalog: adopted, ids } = adoptTracks(now, tracks);

          return ids.reduce(
            (kept, id) => addToPlaylist(kept, playlist.id, id),
            adopted
          );
        },
        () => showToast(addedToText(playlist.title))
      ),
    [saveChange, showToast]
  );
  const deletePlaylist = useCallback(
    (playlist: CatalogPlaylist): void => {
      confirmDialog(deleteQuestion(playlist.title))
        .then((yes) => {
          if (!yes) return;

          saveChange(
            (now) => removePlaylist(now, playlist.id),
            () => {
              if (view.kind === "playlist" && view.id === playlist.id) {
                go({ kind: "library" });
              }
            }
          );
        })
        .catch(() => {
  // empty
});
    },
    [go, saveChange, view]
  );
  const addToPlaylistItems = useCallback(
    (tracks: readonly CatalogTrack[]): MenuItem[] => [
      { kind: "heading", label: "Add to playlist" },
      { label: "New playlist", onSelect: () => newPlaylist(tracks) },
      ...ownPlaylists.slice(0, MENU_PLAYLISTS).map(
        (playlist): MenuItem => ({
          label: playlist.title,
          onSelect: () => addTracksTo(playlist, tracks),
        })
      ),
    ],
    [addTracksTo, newPlaylist, ownPlaylists]
  );
  const showAdded = useCallback(
    (ids: string[], close: boolean, imported?: ImportedFrom): void => {
      const playlists = imported?.playlists ?? [];

      showToast(
        imported
          ? addedFromText(ids.length, playlists.length, imported.title)
          : addedText(ids.length),
        {
          label: UNDO_LABEL,
          run: () =>
            saveChange((now) =>
              playlists.reduce(
                (kept, id) => removePlaylist(kept, id),
                ids.reduce((kept, id) => removeTrack(kept, id), now)
              )
            ),
        }
      );
      if (close && view.kind === "import") back();
    },
    [back, saveChange, showToast, view.kind]
  );
  const editTrack = useCallback(
    (id: string, patch: Partial<CatalogTrack>): void =>
      saveChange((now) =>
        updateTrack(now, id, (track) => ({ ...track, ...patch }))
      ),
    [saveChange]
  );
  const removeFromLibrary = useCallback(
    (track: CatalogTrack): void => {
      confirmDialog(removeQuestion(track.title))
        .then((yes) => {
          if (!yes) return;

          saveChange(
            (now) => removeTrack(now, track.id),
            (saved) => {
              const listed = new Set(
                (mergeLibrary(saved, shownDefaults, held) ?? saved).tracks.map(
                  ({ id }) => id
                )
              );

              prunePlayState(
                (item) =>
                  item.kind !== "track" ||
                  item.id !== track.id ||
                  listed.has(item.id),
                listed
              );
            }
          );
        })
        .catch(() => {
  // empty
});
    },
    [held, saveChange, shownDefaults]
  );
  const download = useCallback(
    (track: CatalogTrack): void => {
      if (!("address" in track.source)) return;

      if (!downloadByOsRef.current) downloadRef.current?.abort();

      const controller = new AbortController();
      const { address } = track.source;
      const openInBrowser = {
        label: OPEN_IN_BROWSER_LABEL,
        run: () => {
          openLink(`autonomi://${address}`).catch(() =>
            showToast(NOT_OPENED_TEXT)
          );
        },
      };

      downloadRef.current = controller;
      downloadByOsRef.current = false;
      downloadTrack({
        address,
        ...(track.contentType && { contentType: track.contentType }),
        played: current?.id === track.id ? file() : undefined,
        report: (state: DownloadState) => {
          if (downloadRef.current === controller) {
            downloadByOsRef.current =
              state.phase !== "ended" && state.byOs === true;
          }
          if (state.phase === "ended") {
            showToast(state.text, state.tooLarge ? openInBrowser : undefined);
          } else {
            showToast(
              state.phase === "downloading"
                ? downloadingText(state.loaded, state.total)
                : CONNECTING_TEXT,
              { label: "Cancel", run: () => controller.abort() }
            );
          }
        },
        signal: controller.signal,
        size: track.size,
        title: track.title,
      }).catch(() => {
  // empty
});
    },
    [current?.id, file, showToast]
  );
  const pickCover = useCallback(async (): Promise<string | undefined> => {
    const picked = await pickOpen(PICTURE_TYPES);

    if (!picked) return undefined;

    const cover = await pictureCover(new Blob([picked.bytes]));

    if (!cover) showToast(NOT_A_PICTURE_TEXT);

    return cover;
  }, [showToast]);
  const changePlaylistCover = useCallback(
    (playlist: CatalogPlaylist): void => {
      pickCover()
        .then((cover) => {
          if (cover) editPlaylist(playlist.id, { cover });
        })
        .catch((error: unknown) =>
          showToast(
            `The picture could not be chosen: ${errorText(error) || "the OS refused it"}.`
          )
        );
    },
    [editPlaylist, pickCover, showToast]
  );
  const shareSong = useCallback(
    (track: CatalogTrack): void => {
      if (!("address" in track.source)) return;

      const { current: now, duration, position, status } = playerRef.current;
      const playing =
        now !== undefined &&
        sourceKey(now.source) === sourceKey(track.source) &&
        (status.phase === "playing" || status.phase === "paused");
      const start = playing ? shareStart(position, duration) : undefined;
      const title = songShareTitle(track);

      openShare({
        address: track.source.address,
        ...(start !== undefined && { start }),
        ...(title !== undefined && { title }),
      }).catch((error: unknown) => showToast(notSharedText(error)));
    },
    [showToast]
  );
  const trackMenu = useCallback(
    (track: CatalogTrack, at: MenuPoint, place?: TrackPlace): void => {
      if (!data) return;

      const address =
        "address" in track.source ? track.source.address : undefined;
      const album = albumOf(albums, track);
      const artistId = artistIdOf(artistOf(track));
      const isOn = liked(track);
      const fromDefault = defaultOf(track) !== undefined;
      const inOwnPlaylist =
        place?.kind === "playlist" &&
        ownPlaylists.some(({ id }) => id === place.id);
      const inPlaylist =
        place?.kind === "playlist"
          ? (data.playlists.find(({ id }) => id === place.id)?.tracks.length ?? 0)
          : 0;
      const items: MenuItem[] = [
        { label: "Add to queue", onSelect: () => addToQueue(track) },
        ...addToPlaylistItems([track]),
        ...when(
          inOwnPlaylist,
          {
            disabled: (place?.index ?? 0) === 0,
            label: "Move up",
            onSelect: () => {
              if (place?.kind === "playlist") {
                saveChange((now) =>
                  moveInPlaylist(now, place.id, place.index, place.index - 1)
                );
              }
            },
          },
          {
            disabled: (place?.index ?? 0) >= inPlaylist - 1,
            label: "Move down",
            onSelect: () => {
              if (place?.kind === "playlist") {
                saveChange((now) =>
                  moveInPlaylist(now, place.id, place.index, place.index + 1)
                );
              }
            },
          },
          {
            label: "Remove from this playlist",
            onSelect: () => {
              if (place?.kind === "playlist") {
                saveChange((now) =>
                  removeFromPlaylist(now, place.id, track.id, place.index)
                );
              }
            },
          }
        ),
        ...when(place?.kind === "queue", {
          label: "Remove from queue",
          onSelect: () => {
            if (place?.kind === "queue") removeFromQueue(place.index);
          },
        }),
        { kind: "separator" },
        {
          disabled: !album,
          label: "Go to album",
          onSelect: () => {
            if (album) go({ id: album.id, kind: "album" });
          },
        },
        {
          disabled: !artists.some(({ id }) => id === artistId),
          label: "Go to artist",
          onSelect: () => go({ id: artistId, kind: "artist" }),
        },
        { kind: "separator" },
        {
          label: isOn ? "Remove from Liked Songs" : "Save to Liked Songs",
          onSelect: () => like(track, !isOn),
        },
        { kind: "separator" },
        ...when(!fromDefault, {
          label: "Edit details…",
          onSelect: () => setEditing(track),
        }),
        ...when(address !== undefined, {
          label: "Download",
          onSelect: () => download(track),
        }),
        ...when("path" in track.source && !fromDefault, {
          label: "Upload to Autonomi",
          onSelect: () => setUploadingSong(track),
        }),
        ...when(
          address !== undefined,
          { kind: "separator" },
          ...when(canShare(), {
            label: "Share",
            onSelect: () => shareSong(track),
          }),
          {
            label: "Copy Autonomi address",
            onSelect: () => {
              copyText(`autonomi://${address}`)
                .then(() => showToast(COPIED_TEXT))
                .catch(() => showToast(NOT_COPIED_TEXT));
            },
          },
          {
            label: OPEN_IN_BROWSER_LABEL,
            onSelect: () => {
              openLink(`autonomi://${address}`).catch(() =>
                showToast(NOT_OPENED_TEXT)
              );
            },
          }
        ),
        ...when(
          !fromDefault,
          { kind: "separator" },
          {
            danger: true,
            label: "Remove from library",
            onSelect: () => removeFromLibrary(track),
          }
        ),
      ];

      setMenu({ at, items: tidied(items), label: `Options for ${track.title}` });
    },
    [
      addToPlaylistItems,
      addToQueue,
      albums,
      artists,
      data,
      download,
      go,
      like,
      liked,
      ownPlaylists,
      removeFromLibrary,
      removeFromQueue,
      saveChange,
      shareSong,
      showToast,
    ]
  );
  const pickMenuAt = useCallback(
    (pick: Pick, at: MenuPoint): void => {
      if (!data) return;

      const tracks = tracksOf(pick, data);
      const addresses = tracks.flatMap(({ source }) =>
        "address" in source ? [source.address] : []
      );
      const ownPlaylist =
        pick.kind === "playlist" && defaultOf(pick.playlist) === undefined;
      const items: MenuItem[] = [
        {
          disabled: tracks.length === 0,
          label: "Play",
          onSelect: () => playPick(pick),
        },
        {
          disabled: tracks.length === 0,
          label: "Add to queue",
          onSelect: () => tracks.forEach((track) => addToQueue(track)),
        },
        ...when(
          pick.kind !== "playlist" && tracks.length > 0,
          ...addToPlaylistItems(tracks)
        ),
        ...when(
          pick.kind === "album",
          { kind: "separator" },
          {
            label: "Go to artist",
            onSelect: () => {
              if (pick.kind === "album") {
                go({ id: artistIdOf(pick.album.artist), kind: "artist" });
              }
            },
          },
          {
            label: "Share this album…",
            onSelect: () => {
              if (pick.kind === "album") {
                go({ album: pick.album.id, kind: "share" });
              }
            },
          }
        ),
        ...when(addresses.length > 0, {
          label: "Copy addresses",
          onSelect: () => {
            copyText(addresses.map((one) => `autonomi://${one}`).join("\n"))
              .then(() => showToast(copiedAddressesText(addresses.length)))
              .catch(() => showToast(NOT_COPIED_TEXT));
          },
        }),
        ...when(
          pick.kind === "playlist",
          { kind: "separator" },
          ...when(ownPlaylist, {
            label: "Change cover…",
            onSelect: () => {
              if (pick.kind === "playlist") changePlaylistCover(pick.playlist);
            },
          }),
          ...when(ownPlaylist && pick.kind === "playlist" && pick.playlist.cover !== undefined, {
            label: "Remove cover",
            onSelect: () => {
              if (pick.kind === "playlist") {
                editPlaylist(pick.playlist.id, { cover: undefined });
              }
            },
          }),
          {
            label: "Share this playlist…",
            onSelect: () => {
              if (pick.kind === "playlist") {
                go({ kind: "share", playlist: pick.playlist.id });
              }
            },
          },
          ...when(ownPlaylist, {
            danger: true,
            label: "Delete playlist",
            onSelect: () => {
              if (pick.kind === "playlist") deletePlaylist(pick.playlist);
            },
          })
        ),
      ];

      setMenu({ at, items: tidied(items), label: `Options for ${nameOf(pick)}` });
    },
    [
      addToPlaylistItems,
      addToQueue,
      changePlaylistCover,
      data,
      deletePlaylist,
      editPlaylist,
      go,
      playPick,
      showToast,
    ]
  );
  const pickMenu = useCallback(
    (pick: Pick, event: MouseEvent): void => {
      event.preventDefault();
      pickMenuAt(pick, pointOf(event));
    },
    [pickMenuAt]
  );
  const actions = useMemo<ListActions>(
    () => ({
      currentId: current?.id,
      isLiked: liked,
      onLike: like,
      onMenu: trackMenu,
      paused: player.status.phase !== "playing",
    }),
    [current?.id, like, liked, player.status.phase, trackMenu]
  );
  const linkedActions = useMemo<ListActions>(
    () => ({ ...actions, onMenu: (track, at) => trackMenu(track, at) }),
    [actions, trackMenu]
  );
  const openLinked = useCallback(
    (link: LinkedLink): void => {
      const { address, playlist, start, title } = link;
      const say = (read: LinkedRead): void =>
        setLinkedReads((kept) => new Map(kept).set(playlist, read));

      say({ state: "reading" });
      readLinkedCatalog(playlist)
        .then((read) => {
          say(read);
          if (address === undefined) return;

          const linkedPage =
            read.state === "read"
              ? linkedPageOf(read.catalog, playlist, title, held)
              : undefined;
          const index =
            linkedPage?.tracks.findIndex(
              ({ source }) => "address" in source && source.address === address
            ) ?? -1;

          if (linkedPage && index !== -1) {
            play(linkedPage.tracks, index, linkedPage.context, start);
          } else {
            play([linkedTrack(address, undefined, held)], 0, undefined, start);
          }
        })
        .catch(() => {
          // empty
        });
    },
    [held, play]
  );
  const linkedMenuAt = useCallback(
    (linkedPage: LinkedPage, playlist: string, at: MenuPoint): void => {
      const { context, tracks } = linkedPage;
      const addresses = tracks.flatMap(({ source }) =>
        "address" in source ? [source.address] : []
      );
      const items: MenuItem[] = [
        {
          disabled: tracks.length === 0,
          label: "Play",
          onSelect: () => play(tracks, 0, context),
        },
        {
          disabled: tracks.length === 0,
          label: "Add to queue",
          onSelect: () => tracks.forEach((track) => addToQueue(track)),
        },
        ...when(tracks.length > 0, ...addToPlaylistItems(tracks)),
        { kind: "separator" },
        {
          label: ADD_LINKED_LABEL,
          onSelect: () => go({ kind: "import", linked: playlist }),
        },
        ...when(addresses.length > 0, {
          label: "Copy addresses",
          onSelect: () => {
            copyText(addresses.map((one) => `autonomi://${one}`).join("\n"))
              .then(() => showToast(copiedAddressesText(addresses.length)))
              .catch(() => showToast(NOT_COPIED_TEXT));
          },
        }),
      ];

      setMenu({
        at,
        items: tidied(items),
        label: `Options for ${titleOf(linkedPage.collection)}`,
      });
    },
    [addToPlaylistItems, addToQueue, go, play, showToast]
  );
  const changeSearch = useCallback(
    (text: string): void => {
      setSearch(text);
      if (text && view.kind !== "search") go({ kind: "search" });
    },
    [go, view.kind]
  );
  const hideDefault = useCallback(
    (mark: DefaultMark): void => {
      hideCatalog(mark.id)
        .then(() =>
          showToast(hiddenText(mark.title), {
            label: UNDO_LABEL,
            run: () => {
              showCatalog(mark.id).catch((error: unknown) =>
                showToast(notShownText(mark.title, error))
              );
            },
          })
        )
        .catch((error: unknown) => showToast(notHiddenText(mark.title, error)));
    },
    [hideCatalog, showCatalog, showToast]
  );
  const toggleFullscreen = useCallback((): void => {
    setWindowFullscreen(!fullscreen)
      .then(setFullscreen)
      .catch(() => {
  // empty
});
  }, [fullscreen]);
  const toggleQueue = useCallback((): void => {
    if (view.kind === "queue") {
      back();
    } else {
      go({ kind: "queue" });
    }
  }, [back, go, view.kind]);
  const currentAlbum = current ? albumOf(albums, current) : undefined;
  const currentCover = current?.cover ?? currentAlbum?.cover;
  const currentCoverUrl = useCoverUrl(currentCover);
  const goToCurrentAlbum = useCallback((): void => {
    if (currentAlbum) go({ id: currentAlbum.id, kind: "album" });
  }, [currentAlbum, go]);
  const goToCurrentArtist = useCallback((): void => {
    const artistId = current ? artistIdOf(artistOf(current)) : undefined;

    if (artistId && artists.some(({ id }) => id === artistId)) {
      go({ id: artistId, kind: "artist" });
    }
  }, [artists, current, go]);
  const likeCurrent = useCallback(
    (on: boolean): void => {
      if (current) like(current, on);
    },
    [current, like]
  );

  const windowKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || menu) {
      return;
    }

    const typing = isTyping(event.target);
    const { key } = event;

    if (key === "/" && !typing) {
      setToSearch((asked) => asked + 1);
      if (view.kind !== "search") go({ kind: "search" });
    } else if (key === "Escape") {
      if (["import", "nowplaying", "queue", "share"].includes(view.kind)) {
        back();
      } else if (search && view.kind === "search") {
        setSearch("");
      } else {
        return;
      }
    } else if (typing) {
      return;
    } else if (key === " ") {
      if (!current || onButton(event.target)) return;

      player.toggle();
    } else if (key === "ArrowLeft" || key === "ArrowRight") {
      const forwards = key === "ArrowRight";

      if (event.shiftKey) {
        if (forwards) {
          player.next();
        } else {
          player.previous();
        }
      } else {
        if (!current) return;

        player.seek(
          player.position + (forwards ? SEEK_STEP_SECONDS : -SEEK_STEP_SECONDS)
        );
      }
    } else if (key === "ArrowUp" || key === "ArrowDown") {
      player.setVolume(
        player.volume + (key === "ArrowUp" ? VOLUME_STEP : -VOLUME_STEP)
      );
    } else if (key === "m" || key === "M") {
      player.toggleMute();
    } else if ((key === "f" || key === "F") && view.kind === "nowplaying") {
      toggleFullscreen();
    } else {
      return;
    }

    event.preventDefault();
  };
  const windowKeyRef = useRef(windowKey);

  windowKeyRef.current = windowKey;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => windowKeyRef.current(event);

    document.addEventListener("keydown", onKeyDown);

    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const { inFolder: catalogInFolder, launchUploads } = catalog;
  const catalogFolder = catalog.folder?.folder;
  const catalogShown = own !== undefined;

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
          change,
          folder: catalogFolder,
          inFolder: catalogInFolder,
        })
      )
      .catch(() => {
        // empty
      });
  }, [catalogFolder, catalogInFolder, catalogShown, change, launchUploads]);

  useEffect(() => announce(current, currentCoverUrl), [current, currentCoverUrl]);

  useEffect(
    () =>
      inOs() ? os().on("fullscreen", ({ on }) => setFullscreen(on)) : undefined,
    []
  );

  useEffect(() => {
    const timer = toast
      ? window.setTimeout(() => setToast(undefined), TOAST_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (own) setWaysShown(false);
  }, [own]);

  useLayoutEffect(() => {
    const page = pageElementRef.current;

    if (page && (view.kind !== "home" || view.shelf === undefined)) {
      page.scrollTop = 0;
    }
    setSolid(false);
    setMenu(undefined);
  }, [view]);

  useEffect(() => {
    if (!ready || !data || preparedRef.current) return;

    preparedRef.current = true;

    const { last } = playState;

    if (!rememberLast || !last) return;

    const listed = tracksOfContext(last.context, data, albums, artists);
    const inList = listed?.some(({ id }) => id === last.trackId) ?? false;
    const tracks = inList && listed ? listed : data.tracks;
    const index = tracks.findIndex(({ id }) => id === last.trackId);

    if (index !== -1) {
      prepare(tracks, index, inList ? last.context : { kind: "all" }, last.position);
    }
  }, [albums, artists, data, playState, prepare, ready, rememberLast]);

  useEffect(() => {
    const opened = catalog.openedLink;

    if (!opened || !ready || openedLinkRef.current === opened.serial) return;

    openedLinkRef.current = opened.serial;
    setLinkCame((came) =>
      came?.serial === opened.serial ? { ...came, waits: false } : came
    );

    const { address, playlist, start, title } = opened;
    const given =
      playlist === undefined
        ? undefined
        : defaults.catalogs.find((one) => one.address === playlist);

    if (given) {
      go({ kind: "home", shelf: given.id });
      if (given.hidden) {
        setRevealing(given.id);
        showCatalog(given.id)
          .catch((error: unknown) =>
            showToast(notShownText(given.title, error))
          )
          .finally(() =>
            setRevealing((asked) => (asked === given.id ? undefined : asked))
          );
      }
      if (address === undefined) return;

      const library = given.hidden
        ? mergeLibrary(
            own,
            defaults.catalogs.filter(
              ({ hidden, id }) => !hidden || id === given.id
            ),
            held
          )
        : data;
      const listed = library?.tracks.find(
        ({ source }) => "address" in source && source.address === address
      );
      const album =
        library && listed
          ? albumOf(library === data ? albums : albumsOf(library), listed)
          : undefined;

      if (listed && album) {
        play(
          album.tracks,
          album.tracks.indexOf(listed),
          { id: album.id, kind: "album" },
          start
        );
      } else {
        play([linkedTrack(address, undefined, held)], 0, undefined, start);
      }
      return;
    }
    if (playlist !== undefined) {
      const link: LinkedLink = {
        ...(address !== undefined && { address }),
        playlist,
        ...(start !== undefined && { start }),
        ...(title !== undefined && { title }),
      };

      go({ kind: "linked", link });
      openLinked(link);
      return;
    }
    if (address === undefined) return;

    const listed = data?.tracks.find(
      ({ source }) => "address" in source && source.address === address
    );
    const album = listed ? albumOf(albums, listed) : undefined;

    if (listed && album) {
      go({ id: album.id, kind: "album" });
      play(
        album.tracks,
        album.tracks.indexOf(listed),
        { id: album.id, kind: "album" },
        start
      );
      return;
    }

    play([linkedTrack(address, title, held)], 0, undefined, start);
    go({ kind: "nowplaying" });
  }, [
    albums,
    catalog.openedLink,
    data,
    defaults.catalogs,
    go,
    held,
    openLinked,
    own,
    play,
    ready,
    showCatalog,
    showToast,
  ]);

  useEffect(() => {
    const said = player.status;

    if (
      said.phase === "paused" &&
      said.refused &&
      refusedRef.current !== said
    ) {
      refusedRef.current = said;
      showToast(CLICK_FIRST_TEXT);
    }
  }, [player.status, showToast]);

  const likedCount = data?.liked.length ?? 0;
  const entries = useMemo(
    () =>
      data
        ? sortEntries(
            libraryEntries(albums, artists, data, filter),
            sort,
            playState.recent
          )
        : [],
    [albums, artists, data, filter, playState.recent, sort]
  );
  const counts = useMemo(() => {
    if (!own) return { albums: 0, artists: 0, playlists: 0, songs: 0 };

    const ownAlbums = own === data ? albums : albumsOf(own);
    const ownArtists = own === data ? artists : artistsOf(own, ownAlbums);

    return {
      albums: ownAlbums.length,
      artists: ownArtists.length,
      playlists: own.playlists.length,
      songs: own.tracks.length,
    };
  }, [albums, artists, data, own]);
  const currentLiked = current ? liked(current) : false;
  const shown: View =
    view.kind === "import" || view.kind === "share"
      ? ([...visited]
          .reverse()
          .find(({ kind }) => kind !== "import" && kind !== "share") ?? {
          kind: "home",
        })
      : view;
  const pick = data ? pickOfView(shown, albums, artists, data) : undefined;
  const opening =
    linkCame?.waits && linkCame.view === view
      ? linkCame.text
      : shown.kind === "home" &&
          shown.shelf !== undefined &&
          shown.shelf === revealing
        ? OPENING_PLAYLIST_TEXT
        : undefined;
  const shownLink = shown.kind === "linked" ? shown.link : undefined;
  const linkedRead = shownLink
    ? linkedReads.get(shownLink.playlist)
    : undefined;
  const linkedPage = useMemo(
    (): LinkedPage | undefined =>
      shownLink && linkedRead?.state === "read"
        ? linkedPageOf(
            linkedRead.catalog,
            shownLink.playlist,
            shownLink.title,
            held
          )
        : undefined,
    [held, linkedRead, shownLink]
  );
  const importedRead =
    view.kind === "import" && view.linked !== undefined
      ? linkedReads.get(view.linked)
      : undefined;
  const importGiven =
    view.kind === "import" &&
    view.linked !== undefined &&
    importedRead?.state === "read"
      ? {
          address: view.linked,
          catalog: importedRead.catalog,
          title:
            importedRead.catalog.title ??
            shownLink?.title ??
            shortAddress(view.linked),
        }
      : undefined;
  const sharedAlbum = useMemo((): CatalogPlaylist | undefined => {
    if (view.kind !== "share" || !view.album) return undefined;

    const album = albums.find(({ id }) => id === view.album);

    return album && {
      id: album.id,
      title: album.title,
      tracks: album.tracks.map(({ id }) => id),
    };
  }, [albums, view]);
  const goHome = (): void => go({ kind: "home" });
  const goSettings = (): void => go({ kind: "settings" });
  const goCatalogs = (): void => go({ kind: "settings", section: "catalogs" });
  const goImport = (): void => go({ kind: "import" });
  const showAll = (filterOf: LibraryFilter): void => {
    setFilter(filterOf);
    go({ kind: "library" });
  };
  const lastShown = catalog.needsFolder
    ? catalog.lastOutsideFolder
    : catalog.lastName;
  const openWays = (primary: boolean): React.JSX.Element => (
    <OpenCatalog
      catalog={catalog}
      expanded={waysShown}
      onCatalogs={goCatalogs}
      onOpenFile={openCatalog}
      primary={primary}
    />
  );
  const ownNotice = own ? undefined : (
    <OwnNotice
      actions={
        catalog.needsFolder ? (
          <>
            <Pill label={CHOOSE_FOLDER_LABEL} onClick={pickFolder} primary />
            {openWays(false)}
          </>
        ) : (
          <>
            {openWays(true)}
            {catalog.folder && (
              <Pill label="Choose another folder" onClick={pickFolder} />
            )}
          </>
        )
      }
      problem={openProblem ?? catalog.folderProblem}
      text={
        catalog.needsFolder
          ? FOLDER_NOTICE_TEXT
          : catalog.folder
            ? NO_FOLDER_CATALOG_NOTICE_TEXT
            : OPEN_NOTICE_TEXT
      }
    >
      {lastShown && <p>{lastCatalogText(lastShown)}</p>}
    </OwnNotice>
  );
  let page: React.JSX.Element;

  if (!inOs()) {
    page = (
      <StartScreen label="Not in the OS" text={NOT_IN_OS_TEXT} title={APP_TITLE} />
    );
  } else if (opening) {
    page = <LinkLoading text={opening} />;
  } else if (shown.kind === "settings") {
    page = (
      <SettingsPage
        catalog={catalog}
        counts={counts}
        defaults={defaults}
        failedPictures={failedPictures}
        library={data}
        onAddMusic={goImport}
        onChooseFolder={pickFolder}
        onFailedPictures={setFailedPictures}
        onOpenCatalog={openCatalog}
        onShare={() => go({ kind: "share" })}
        openProblem={openProblem ?? catalog.folderProblem}
        section={shown.section}
      />
    );
  } else if (shownLink) {
    const isContext =
      linkedPage !== undefined &&
      sameContext(player.context, linkedPage.context);

    page = linkedPage ? (
      <CollectionPage
        key={`linked:${shownLink.playlist}`}
        actions={linkedActions}
        albums={NO_ALBUMS}
        catalog={linkedPage.library}
        collection={linkedPage.collection}
        columns={columns}
        counts={playState.counts}
        go={go}
        isContext={isContext}
        liked={
          linkedPage.tracks.length > 0 && linkedPage.tracks.every(liked)
        }
        line={
          <>
            <span className="dim">{LINKED_LINE_TEXT}</span>
            <button
              className="link-button strong"
              onClick={() =>
                go({ kind: "import", linked: shownLink.playlist })
              }
              title={ADD_LINKED_HELP}
              type="button"
            >
              {ADD_LINKED_LABEL}
            </button>
          </>
        }
        nowPlaying={nowPlaying}
        onLikeAll={(on) =>
          saveChange((now) =>
            linkedPage.tracks.reduce(
              (kept, track) => likedIn(kept, track, on),
              now
            )
          )
        }
        onMenu={(at) => linkedMenuAt(linkedPage, shownLink.playlist, at)}
        onPickMenu={pickMenu}
        onPlay={(list, index) => play(list, index, linkedPage.context)}
        onPlayPick={playPick}
        onToggle={() => {
          if (isContext && current) {
            player.toggle();
          } else if (linkedPage.tracks.length > 0) {
            play(linkedPage.tracks, 0, linkedPage.context);
          }
        }}
        onToggleShuffle={player.toggleShuffle}
        paused={isContext && player.status.phase === "paused"}
        playing={isContext && player.status.phase === "playing"}
        shuffle={player.shuffle}
      />
    ) : (
      <LinkedStart
        onHome={goHome}
        onTryAgain={() => openLinked(shownLink)}
        read={linkedRead}
      />
    );
  } else if (catalog.problem) {
    page = (
      <StartScreen
        actions={
          <>
            <Pill
              label="Reload"
              onClick={() => {
                catalog.reload().catch(() => {
                  // empty
                });
              }}
              primary
            />
            {openWays(false)}
            <Pill label="Settings" onClick={goSettings} />
          </>
        }
        label="Catalog"
        problem={catalog.problem}
        text={PROBLEM_TEXT}
        title={PROBLEM_TITLE}
      />
    );
  } else if (!ready) {
    page = <Skeleton columns={columns} />;
  } else if (!data && catalog.needsFolder) {
    page = (
      <StartScreen
        actions={
          <>
            <Pill label={CHOOSE_FOLDER_LABEL} onClick={pickFolder} primary />
            {openWays(false)}
          </>
        }
        label="Folder"
        problem={openProblem ?? catalog.folderProblem}
        text={FOLDER_HELP}
        title={FOLDER_TITLE}
      >
        {catalog.lastOutsideFolder && (
          <p>{lastCatalogText(catalog.lastOutsideFolder)}</p>
        )}
      </StartScreen>
    );
  } else if (data) {
    switch (shown.kind) {
      case "search":
        page = (
          <SearchPage
            actions={actions}
            albums={albums}
            artists={artists}
            browse={shown.browse}
            catalog={data}
            columns={columns}
            go={go}
            nowPlaying={nowPlaying}
            onBrowse={setSearch}
            onPickMenu={pickMenu}
            onPlay={play}
            onPlayPick={playPick}
            text={search}
          />
        );
        break;
      case "library":
        page = (
          <LibraryPage
            catalog={data}
            columns={columns}
            entries={entries}
            filter={filter}
            go={go}
            layout={layout}
            likedCount={likedCount}
            nowPlaying={nowPlaying}
            onAddMusic={goImport}
            onFilter={setFilter}
            onLayout={setLayout}
            onNewPlaylist={() => newPlaylist()}
            onPickMenu={pickMenu}
            onPlayPick={playPick}
            onSort={setSort}
            sort={sort}
          />
        );
        break;
      case "queue":
        page = (
          <QueueView
            actions={actions}
            contextName={contextName(player.context, data, albums, artists)}
            player={player}
          />
        );
        break;
      case "nowplaying":
        page = (
          <NowPlayingView
            cover={currentCover}
            fullscreen={fullscreen}
            liked={currentLiked}
            onAlbum={goToCurrentAlbum}
            onArtist={goToCurrentArtist}
            onBack={back}
            onFullscreen={toggleFullscreen}
            onLike={likeCurrent}
            player={player}
          />
        );
        break;
      case "import":
        page = (
          <StartScreen
            actions={<Pill label="Back" onClick={back} primary />}
            label="Add music"
            text={IMPORT_SOON_TEXT}
            title="Add music"
          />
        );
        break;
      case "share":
        page = (
          <StartScreen
            actions={<Pill label="Back" onClick={back} primary />}
            label="Share"
            text={SHARE_SOON_TEXT}
            title="Share on Autonomi"
          />
        );
        break;
      case "album":
      case "artist":
      case "playlist":
      case "liked": {
        if (!pick) {
          page = (
            <StartScreen
              actions={<Pill label="Home" onClick={goHome} primary />}
              label={NOT_FOUND_TITLE}
              text={NOT_FOUND_TEXT}
              title={NOT_FOUND_TITLE}
            />
          );
          break;
        }

        const context = contextOf(pick);
        const isContext = sameContext(player.context, context);
        const tracks = tracksOf(pick, data);
        const playlistId =
          pick.kind === "playlist" && defaultOf(pick.playlist) === undefined
            ? pick.playlist.id
            : undefined;

        page = (
          <CollectionPage
            key={keyOf(pick)}
            actions={actions}
            albums={albums}
            catalog={data}
            collection={collectionOf(pick, data)}
            columns={columns}
            counts={playState.counts}
            go={go}
            isContext={isContext}
            liked={tracks.length > 0 && tracks.every(liked)}
            nowPlaying={nowPlaying}
            onDescribe={
              playlistId
                ? (description) =>
                    editPlaylist(playlistId, {
                      description: description || undefined,
                    })
                : undefined
            }
            onLikeAll={(on) =>
              saveChange((now) =>
                tracks.reduce((kept, track) => likedIn(kept, track, on), now)
              )
            }
            onMenu={(at) => pickMenuAt(pick, at)}
            onPickMenu={pickMenu}
            onPlay={(list, index) => play(list, index, context)}
            onPlayPick={playPick}
            onRename={
              playlistId
                ? (title) => editPlaylist(playlistId, { title })
                : undefined
            }
            onToggle={() => {
              if (isContext && current) {
                player.toggle();
              } else if (tracks.length > 0) {
                play(tracks, 0, context);
              }
            }}
            onToggleShuffle={player.toggleShuffle}
            paused={isContext && player.status.phase === "paused"}
            playing={isContext && player.status.phase === "playing"}
            shuffle={player.shuffle}
          />
        );
        break;
      }
      default:
        page = (
          <Home
            albums={albums}
            artists={artists}
            catalog={data}
            columns={columns}
            defaults={defaultMarks}
            go={go}
            hour={hour}
            notice={ownNotice}
            nowPlaying={nowPlaying}
            onAddMusic={goImport}
            onHide={hideDefault}
            onMenu={pickMenu}
            onPlay={playPick}
            onShowAll={showAll}
            openCatalog={
              <OpenCatalog
                catalog={catalog}
                label={LOAD_ADDRESS_LABEL}
                onCatalogs={goCatalogs}
                onOpenFile={openCatalog}
                way="address"
              />
            }
            recent={playState.recent}
            shelf={shown.kind === "home" ? shown.shelf : undefined}
          />
        );
    }
  } else {
    page = (
      <StartScreen
        actions={
          <>
            {openWays(true)}
            {catalog.folder && (
              <Pill label="Choose another folder" onClick={pickFolder} />
            )}
          </>
        }
        label="Catalog"
        problem={openProblem ?? catalog.folderProblem}
        text={catalog.folder ? NO_FOLDER_CATALOG_HELP : NO_CATALOG_HELP}
        title={NO_CATALOG_TITLE}
      >
        {catalog.lastName && <p>{lastCatalogText(catalog.lastName)}</p>}
      </StartScreen>
    );
  }

  return (
    <ThemeContext.Provider value={themeState}>
      <AutoCoversContext.Provider value={coverAsks}>
        <GlobalStyle />
        <StyledAutoMusic
          ref={rootRef}
          className={narrow ? "narrow" : undefined}
          data-theme={theme}
        >
          <div className="body" inert={sheetOpen || undefined}>
            {!narrow && (
              <Sidebar
                compact={compact}
                entries={entries}
                filter={filter}
                go={go}
                likedCount={likedCount}
                onAddMusic={goImport}
                onFilter={setFilter}
                onNewPlaylist={() => newPlaylist()}
                view={view}
              />
            )}
            <main className="panel main">
              <TopBar
                back={back}
                canGoBack={canGoBack}
                canGoForward={canGoForward}
                focusSearch={toSearch}
                forward={forward}
                onSearch={changeSearch}
                onSettings={view.kind === "settings" ? back : goSettings}
                onTheme={() =>
                  setSetting("theme", theme === "dark" ? "light" : "dark")
                }
                searchText={search}
                settingsOpen={view.kind === "settings"}
                solid={solid}
                theme={theme}
              />
              <div
                ref={setPage}
                className="page"
                onScroll={({ currentTarget }) =>
                  setSolid(currentTarget.scrollTop > 24)
                }
              >
                {catalog.folderNotice && (
                  <p className="folder-notice" role="status">
                    {catalog.folderNotice}
                  </p>
                )}
                {page}
              </div>
              {narrow && (
                <nav aria-label="Sections" className="tabs">
                  <button
                    aria-current={view.kind === "home" ? "page" : undefined}
                    className="tab"
                    onClick={goHome}
                    type="button"
                  >
                    <HomeIcon />
                    Home
                  </button>
                  <button
                    aria-current={view.kind === "search" ? "page" : undefined}
                    className="tab"
                    onClick={() => go({ kind: "search" })}
                    type="button"
                  >
                    <SearchIcon />
                    Search
                  </button>
                  <button
                    aria-current={view.kind === "library" ? "page" : undefined}
                    className="tab"
                    onClick={() => go({ kind: "library" })}
                    type="button"
                  >
                    <LibraryIcon />
                    Your Library
                  </button>
                </nav>
              )}
            </main>
          </div>
          <NowPlayingBar
            cover={currentCover}
            liked={currentLiked}
            onAlbum={goToCurrentAlbum}
            onArtist={goToCurrentArtist}
            onLike={likeCurrent}
            onNowPlaying={() => go({ kind: "nowplaying" })}
            onQueue={toggleQueue}
            player={player}
            queueOpen={view.kind === "queue"}
          />
          {view.kind === "import" && (
            <ImportSheet
              catalog={catalog}
              given={importGiven}
              onAdded={showAdded}
              onClose={back}
            />
          )}
          {view.kind === "share" && (
            <ShareSheet
              catalog={catalog}
              library={data}
              onClose={back}
              only={
                view.playlist
                  ? data?.playlists.find(({ id }) => id === view.playlist)
                  : sharedAlbum
              }
              onlyKind={view.album ? "album" : "playlist"}
            />
          )}
          {uploadingSong && (
            <UploadSongSheet
              catalog={catalog}
              onClose={() => setUploadingSong(undefined)}
              track={uploadingSong}
            />
          )}
          {editing && (
            <EditDetailsSheet
              key={editing.id}
              onClose={() => setEditing(undefined)}
              onPickCover={pickCover}
              onSave={(patch) => {
                editTrack(editing.id, patch);
                setEditing(undefined);
              }}
              track={editing}
            />
          )}
          {menu && (
            <ContextMenu
              at={menu.at}
              items={menu.items}
              label={menu.label}
              onClose={closeMenu}
            />
          )}
          {toast && (
            <div className="toast" role="status">
              <span>{toast.text}</span>
              {toast.action && (
                <button
                  onClick={() => {
                    setToast(undefined);
                    toast.action?.run();
                  }}
                  type="button"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
          )}
        </StyledAutoMusic>
      </AutoCoversContext.Provider>
    </ThemeContext.Provider>
  );
};

export default memo(App);
