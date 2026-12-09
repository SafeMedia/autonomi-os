import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AddToPlaylist from "apps/autotube/AddToPlaylist";
import {
  type Catalog,
  type CatalogVideo,
  cleanDuration,
  sourceKey,
  updateVideos,
} from "apps/autotube/catalog";
import CatalogLine from "apps/autotube/CatalogLine";
import { type DefaultCatalog } from "apps/autotube/defaults";
import { type DownloadState, downloadVideo } from "apps/autotube/download";
import { shortAddress } from "apps/autotube/format";
import {
  FRAME_RETRIES,
  FRAME_RETRY_SECONDS,
  FRAME_SHARE,
  FRAME_UNKNOWN_AT,
  type TakenFrame,
} from "apps/autotube/frames";
import { formatDuration, pageMetaLine, upNext } from "apps/autotube/functions";
import { type Learned } from "apps/autotube/held";
import { withOwnEntry } from "apps/autotube/library";
import {
  CONNECTING_TEXT,
  downloadingText,
  LOCATING_TEXT,
  startingText,
} from "apps/autotube/media";
import {
  copyText,
  errorText,
  inOs,
  mayShare,
  openLink,
  os,
  shareLinkOf,
} from "apps/autotube/os";
import { RemoteMedia } from "apps/autotube/remoteMedia";
import UploadVideo from "apps/autotube/UploadVideo";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import { type LibraryHandle } from "apps/autotube/useLibrary";
import usePlayer, {
  chooseText,
  frameOfTarget,
  type PlayerEvents,
  type PlayerProgress,
  type PlayerState,
  type PlayerTarget,
  READING_TEXT,
  STOPPED_TEXT,
} from "apps/autotube/usePlayer";
import { type WatchHandle } from "apps/autotube/useWatchState";
import VideoRow from "apps/autotube/VideoRow";
import {
  DONE_SHARE,
  resumePoint,
  withPosition,
  withWatched,
} from "apps/autotube/watchState";


export const SAVE_EVERY_MS = 5000;
export const DURATION_WRITE_MS = 2000;
const TOAST_MS = 8000;
export const THUMBNAIL_TOAST_MS = 4000;
const SEEK_SECONDS = 10;
const STEP_SECONDS = 5;
const VOLUME_STEP = 0.1;
const LONG_DESCRIPTION = 280;

export const NOTHING_MORE_TEXT = "Nothing more to play.";
export const COPIED_TEXT = "Copied";
export const COPY_REFUSED_TEXT =
  "Copying was refused: select the address in the Autonomi Browser and copy it.";
export const OPEN_IN_BROWSER_LABEL = "Open in Autonomi Browser";
export const CLICK_FIRST_TEXT =
  "The browser asks for a click first: press Play to watch this video.";
export const clickFirstFromText = (seconds: number): string =>
  `The browser asks for a click first: press Play to watch this video from ${formatDuration(seconds)}.`;
export const TAP_FOR_SOUND_LABEL = "Tap for sound";
export const SHARE_LABEL = "Share";
export const LINK_COPIED_TEXT = "Link copied.";
export const SHARE_LINK_COPIED_TEXT = "Share link copied.";
export const linkNotCopiedText = (error: unknown): string =>
  `The link could not be copied: ${errorText(error) || "the OS refused it"}.`;
export const PLAY_LABEL = "Play";
export const resumedText = (seconds: number): string =>
  `Resumed from ${formatDuration(seconds)}`;
export const SET_THUMBNAIL_LABEL = "Set as thumbnail";
export const THUMBNAIL_UPDATED_TEXT = "Thumbnail updated";
export const BLACK_FRAME_TEXT =
  "This frame is black: no thumbnail was made of it.";
export const NO_FRAME_TEXT =
  "No thumbnail can be made of this video: its frames cannot be read here.";
export const NOT_LISTED_TITLE =
  "Only a video in the catalog has a thumbnail: add it to a playlist first.";
export const thumbnailNotSavedText = (problem: string): string =>
  `The thumbnail was not saved: ${problem}`;

type VideoPageProps = {
  at?: number;
  autoplay: boolean;
  catalog: CatalogHandle;
  library: LibraryHandle;
  linked?: boolean;
  narrow: boolean;
  now: number;
  onBack: () => void;
  onHideCatalog?: (from: DefaultCatalog) => Promise<void>;
  onOpen: (video: CatalogVideo, at?: number) => void;
  onTag: (tag: string) => void;
  order?: readonly string[];
  playlistTitle?: string;
  sharedCatalog?: Catalog;
  start?: number;
  temporary?: boolean;
  thumbnailsFromPlayback: boolean;
  video: CatalogVideo;
  volume: number;
  watch: WatchHandle;
};

const progressText = (progress: PlayerProgress): string => {
  switch (progress.phase) {
    case "connecting":
      return CONNECTING_TEXT;
    case "locating":
      return LOCATING_TEXT;
    case "downloading":
      return downloadingText(progress.loaded, progress.total);
    case "reading":
      return READING_TEXT;
    default:
      return startingText();
  }
};

const downloadText = (download: DownloadState): string => {
  switch (download.phase) {
    case "connecting":
      return CONNECTING_TEXT;
    case "downloading":
      return downloadingText(download.loaded, download.total);
    default:
      return download.text;
  }
};

const isOwnKey = (
  target: EventTarget | null,
  key: string,
  pageElement: HTMLElement
): boolean => {
  if (!(target instanceof HTMLElement)) return false;

  const panel = target.closest("[role=dialog]");

  return (
    target.isContentEditable ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) ||
    (panel !== null && pageElement.contains(panel)) ||
    ((key === " " || key === "Enter") && target.tagName === "BUTTON") ||
    (key === " " && target.tagName === "VIDEO")
  );
};

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const refused = (): void => undefined;

const playerKey = (
  key: string,
  element: PlayerTarget | undefined,
  {
    back,
    filled,
    fullscreen,
  }: { back: () => void; filled: boolean; fullscreen: () => void }
): boolean => {
  const seek = (seconds: number): void => {
    if (element) {
      Object.assign(element, {
        currentTime: Math.max(0, element.currentTime + seconds),
      });
    }
  };

  switch (key.length === 1 ? key.toLowerCase() : key) {
    case " ":
    case "k":
      if (element?.paused) {
        Promise.resolve(element.play()).catch(() => {
          // empty
        });
      } else {
        element?.pause();
      }
      return true;
    case "j":
      seek(-SEEK_SECONDS);
      return true;
    case "l":
      seek(SEEK_SECONDS);
      return true;
    case "ArrowLeft":
      seek(-STEP_SECONDS);
      return true;
    case "ArrowRight":
      seek(STEP_SECONDS);
      return true;
    case "ArrowUp":
    case "ArrowDown":
      if (element) {
        Object.assign(element, {
          volume: clamp(
            element.volume + (key === "ArrowUp" ? VOLUME_STEP : -VOLUME_STEP),
            0,
            1
          ),
        });
      }
      return true;
    case "m":
      if (element) Object.assign(element, { muted: !element.muted });
      return true;
    case "f":
      fullscreen();
      return true;
    case "Escape":
      if (filled) {
        fullscreen();
      } else {
        back();
      }
      return true;
    default:
      return false;
  }
};

type FocusWatch = Pick<
  React.HTMLAttributes<HTMLDivElement>,
  "onBlur" | "onFocus"
>;

const Overlay: FC<{
  focusWatch: FocusWatch;
  onBrowse?: () => void;
  onChoose: () => void;
  onPlay: () => void;
  onRetry: () => void;
  onStop: () => void;
  start?: number;
  state: PlayerState;
}> = ({
  focusWatch,
  onBrowse,
  onChoose,
  onPlay,
  onRetry,
  onStop,
  start,
  state,
}) => {
  if (state.phase === "playing") {
    // eslint-disable-next-line unicorn/no-null
    return null;
  }

  if (state.phase === "starting") {
    return (
      <div className="overlay" {...focusWatch}>
        <p role="status">{progressText(state.progress)}</p>
        <button className="pill" onClick={onStop} type="button">
          Stop
        </button>
      </div>
    );
  }

  if (state.phase === "blocked") {
    return (
      <div className="overlay" {...focusWatch}>
        <p role="status">
          {start ? clickFirstFromText(start) : CLICK_FIRST_TEXT}
        </p>
        <button className="pill primary" onClick={onPlay} type="button">
          {PLAY_LABEL}
        </button>
      </div>
    );
  }

  if (state.phase === "choose") {
    return (
      <div className="overlay" {...focusWatch}>
        <p role="status">{chooseText(state.name)}</p>
        <button className="pill primary" onClick={onChoose} type="button">
          {`Choose ${state.name}…`}
        </button>
      </div>
    );
  }

  return (
    <div className="overlay" {...focusWatch}>
      <p role="status">
        {state.phase === "failed" ? state.text : STOPPED_TEXT}
      </p>
      {state.phase === "failed" && state.tooLarge && onBrowse ? (
        <button className="pill primary" onClick={onBrowse} type="button">
          {OPEN_IN_BROWSER_LABEL}
        </button>
      ) : (
        <button className="pill primary" onClick={onRetry} type="button">
          Try again
        </button>
      )}
    </div>
  );
};

const VideoPage: FC<VideoPageProps> = ({
  at,
  autoplay,
  catalog,
  library,
  linked = false,
  narrow,
  now,
  onBack,
  onHideCatalog,
  onOpen,
  onTag,
  order,
  playlistTitle,
  sharedCatalog,
  start,
  temporary = false,
  thumbnailsFromPlayback,
  video,
  volume,
  watch,
}) => {
  const { change: changeCatalog } = catalog;
  const { learn } = library;
  const fromCatalog = sharedCatalog
    ? undefined
    : library.videoDefaults.get(video.id);
  const key = sourceKey(video.source);
  const address = "address" in video.source ? video.source.address : undefined;
  const pageRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const savedAtRef = useRef(0);
  const overlayFocusRef = useRef(false);
  const [download, setDownload] = useState<DownloadState>();
  const downloadRef = useRef<AbortController>(undefined);
  const downloadByOsRef = useRef(false);
  const focusWatch = useMemo<FocusWatch>(
    () => ({
      onBlur: ({ relatedTarget }) => {
        if (relatedTarget) overlayFocusRef.current = false;
      },
      onFocus: () => {
        overlayFocusRef.current = true;
      },
    }),
    []
  );
  const resumingRef = useRef(true);
  const learnedRef = useRef<Learned & { timer?: number }>({});
  const frameRef = useRef<{
    done: boolean;
    nextAt?: number;
    taking?: boolean;
    tries: number;
  }>({
    done: false,
    tries: 0,
  });
  const [resumed, setResumed] = useState<number>();
  const [thumbnailSet, setThumbnailSet] = useState<{
    text: string;
    updated: boolean;
  }>();
  const [copied, setCopied] = useState<string>();
  const [shared, setShared] = useState<{ failed: boolean; text: string }>();
  const [expanded, setExpanded] = useState(false);
  const shownCatalog = sharedCatalog ?? library.catalog;
  const next = useMemo(
    () => (shownCatalog ? upNext(shownCatalog, video, order, at) : []),
    [at, order, shownCatalog, video]
  );
  const { change: changeWatch, state: watchState } = watch;
  const latestRef = useRef({
    autoplay,
    changeWatch,
    next,
    onBack,
    onOpen,
    order,
    start,
    temporary,
    thumbnail: video.thumbnail,
    thumbnailsFromPlayback,
    watchState,
  });

  latestRef.current = {
    autoplay,
    changeWatch,
    next,
    onBack,
    onOpen,
    order,
    start,
    temporary,
    thumbnail: video.thumbnail,
    thumbnailsFromPlayback,
    watchState,
  };

  const keepPlace = useCallback(
    (element: PlayerTarget): void => {
      if (resumingRef.current) return;

      const { currentTime: position, duration } = element;
      const length = Number.isFinite(duration) ? duration : undefined;

      savedAtRef.current = Date.now();
      latestRef.current.changeWatch((current) =>
        withPosition(current, key, position, length)
      );
    },
    [key]
  );
  const writeLearned = useCallback((): void => {
    const { duration, thumbnail, timer } = learnedRef.current;

    window.clearTimeout(timer);
    learnedRef.current = {};

    if (duration === undefined && thumbnail === undefined) return;

    learn(key, {
      ...(duration !== undefined && { duration }),
      ...(thumbnail !== undefined && { thumbnail }),
    });
  }, [key, learn]);
  const writeLater = useCallback(
    (learned: Learned): void => {
      window.clearTimeout(learnedRef.current.timer);
      learnedRef.current = {
        ...learnedRef.current,
        ...learned,
        timer: window.setTimeout(writeLearned, DURATION_WRITE_MS),
      };
    },
    [writeLearned]
  );
  const learnDuration = useCallback(
    (duration: number): void => {
      const rounded = cleanDuration(Math.round(duration * 10) / 10);

      if (rounded === undefined || rounded <= 0) return;

      if (
        video.duration !== undefined &&
        Math.abs(video.duration - rounded) < 0.5
      ) {
        return;
      }

      writeLater({ duration: rounded });
    },
    [video.duration, writeLater]
  );
  const takeThumbnail = useCallback(
    (element: PlayerTarget): void => {
      const frame = frameRef.current;
      const {
        temporary: notListed,
        thumbnail,
        thumbnailsFromPlayback: wanted,
      } = latestRef.current;

      if (
        frame.done ||
        frame.taking ||
        !wanted ||
        notListed ||
        thumbnail !== undefined
      ) {
        return;
      }

      const due =
        frame.nextAt ??
        (Number.isFinite(element.duration) && element.duration > 0
          ? element.duration * FRAME_SHARE
          : FRAME_UNKNOWN_AT);

      if (!(element.currentTime >= due)) return;

      const took = (taken: TakenFrame): void => {
        if (taken.state === "taken") {
          frame.done = true;
          writeLater({ thumbnail: taken.url });
        } else if (taken.state === "blank" && frame.tries < FRAME_RETRIES) {
          frame.tries += 1;
          frame.nextAt = element.currentTime + FRAME_RETRY_SECONDS;
        } else {
          frame.done = true;
        }
      };
      const taken = frameOfTarget(element);

      if (taken instanceof Promise) {
        frame.taking = true;
        taken.then((result) => {
          frame.taking = false;
          if (frameRef.current === frame) took(result);
        });
      } else {
        took(taken);
      }
    },
    [writeLater]
  );
  const events = useMemo<PlayerEvents>(
    () => ({
      onEnded: (element) => {
        keepPlace(element);

        const {
          autoplay: playNext,
          next: [after],
          onOpen: openNext,
          order: playlist,
        } = latestRef.current;

        if (playNext && playlist && after) openNext(after.video, after.at);
      },
      onLeave: keepPlace,
      onMetadata: (element) => {
        learnDuration(element.duration);

        if (!resumingRef.current || !Number.isFinite(element.duration)) return;

        resumingRef.current = false;

        const { start: linkedAt, watchState: kept } = latestRef.current;

        if (linkedAt !== undefined) {
          // eslint-disable-next-line no-param-reassign
          if (linkedAt < element.duration) element.currentTime = linkedAt;
          return;
        }

        const from = resumePoint(kept, key);

        if (from !== undefined && from < element.duration * DONE_SHARE) {
          // eslint-disable-next-line no-param-reassign
          element.currentTime = from;
          setResumed(from);
        }
      },
      onPause: keepPlace,
      onStarted: (element) => {
        if (!Number.isFinite(element.duration)) resumingRef.current = false;
        latestRef.current.changeWatch((current) => withWatched(current, key));
      },
      onTime: (element) => {
        if (Date.now() - savedAtRef.current >= SAVE_EVERY_MS) {
          keepPlace(element);
        }
        takeThumbnail(element);
      },
    }),
    [keepPlace, key, learnDuration, takeThumbnail]
  );
  const playedSourceRef = useRef(video.source);
  const player = usePlayer(playedSourceRef.current, events, video.size, linked);
  const { ref: playerElementRef, target: playerTarget } = player;
  const setElement = useCallback(
    (element: HTMLVideoElement | null): void => {
      if (element) {
        // eslint-disable-next-line no-param-reassign
        element.volume = clamp(volume / 100, 0, 1);
      }
      playerElementRef(element);
    },
    [playerElementRef, volume]
  );

  useEffect(() => {
    resumingRef.current = true;
    savedAtRef.current = Date.now();
    frameRef.current = { done: false, tries: 0 };
    setResumed(undefined);
  }, [  key]);

  useEffect(() => () => writeLearned(), [writeLearned]);

  useEffect(() => {
    pageRef.current?.focus({ preventScroll: true });
  }, [  key]);

  useEffect(() => {
    const pageElement = pageRef.current;

    if (
      overlayFocusRef.current &&
      pageElement &&
      !pageElement.contains(document.activeElement)
    ) {
      overlayFocusRef.current = false;
      pageElement.focus({ preventScroll: true });
    }
  }, [  player.state]);

  useEffect(() => {
    const timer =
      resumed === undefined
        ? undefined
        : window.setTimeout(() => setResumed(undefined), TOAST_MS);

    return () => window.clearTimeout(timer);
  }, [resumed]);

  useEffect(() => {
    const timer = thumbnailSet?.updated
      ? window.setTimeout(() => setThumbnailSet(undefined), THUMBNAIL_TOAST_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [thumbnailSet]);

  const windowFullRef = useRef(false);
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const stop = inOs()
      ? os().on("fullscreen", ({ on }) => {
          windowFullRef.current = on;
          setFilled(on);
        })
      : undefined;

    return () => {
      stop?.();
      if (windowFullRef.current) {
        windowFullRef.current = false;
        Promise.resolve(document.exitFullscreen()).catch(refused);
      }
    };
  }, []);

  const toggleFullscreen = useCallback((): void => {
    const target = playerTarget();

    if (!target) return;
    if (target instanceof RemoteMedia && target.fullscreen) {
      target.exitFullscreen().catch(refused);
      return;
    }
    if (windowFullRef.current || document.fullscreenElement) {
      Promise.resolve(document.exitFullscreen()).catch(refused);
      return;
    }

    Promise.resolve(target.requestFullscreen()).catch(refused);
  }, [playerTarget]);
  const onPlayerKey = useCallback(
    (event: KeyboardEvent): void => {
      const pageElement = pageRef.current;

      if (
        !pageElement ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        isOwnKey(event.target, event.key, pageElement)
      ) {
        return;
      }

      if (
        playerKey(event.key, playerTarget(), {
          back: () => latestRef.current.onBack(),
          filled: windowFullRef.current,
          fullscreen: toggleFullscreen,
        })
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    [playerTarget, toggleFullscreen]
  );

  useEffect(() => {
    const pageElement = pageRef.current;

    pageElement?.addEventListener("keydown", onPlayerKey);

    return () => pageElement?.removeEventListener("keydown", onPlayerKey);
  }, [onPlayerKey]);

  useEffect(
    () => () => {
      if (!downloadByOsRef.current) downloadRef.current?.abort();
    },
    []
  );

  const copyAddress = (): void => {
    if (!address) return;

    copyText(address)
      .then(() => setCopied(COPIED_TEXT))
      .catch(() => setCopied(COPY_REFUSED_TEXT));
  };
  const share = (): void => {
    if (!address) return;

    const copiedAs = (text: string) => (): void =>
      setShared({ failed: false, text });
    const notCopied = (error: unknown): void =>
      setShared({ failed: true, text: linkNotCopiedText(error) });

    setShared(undefined);

    if (!mayShare()) {
      copyText(`autonomi://${address}`)
        .then(copiedAs(SHARE_LINK_COPIED_TEXT))
        .catch(notCopied);
      return;
    }

    shareLinkOf({
      address,
      ...(video.title !== shortAddress(address) && { title: video.title }),
    })
      .then(copyText)
      .then(copiedAs(LINK_COPIED_TEXT))
      .catch(notCopied);
  };
  const browse = (): void => {
    if (address) {
      openLink(`autonomi://${address}`).catch(() => {
        // empty
      });
    }
  };
  const startDownload = (): void => {
    if (!address || downloadRef.current) return;

    const controller = new AbortController();

    downloadRef.current = controller;
    downloadByOsRef.current = false;
    downloadVideo({
      address,
      ...(video.contentType && { contentType: video.contentType }),
      played: player.file(),
      report: (state) => {
        downloadByOsRef.current =
          state.phase !== "ended" && state.byOs === true;
        if (!controller.signal.aborted || state.phase === "ended") {
          setDownload(state);
        }
      },
      signal: controller.signal,
      size: video.size,
      title: video.title,
    }).finally(() => {
      if (downloadRef.current === controller) downloadRef.current = undefined;
    });
  };
  const setAsThumbnail = (): void => {
    const element = playerTarget();

    if (!element) return;

    Promise.resolve(frameOfTarget(element)).then((taken) => {
      if (taken.state !== "taken") {
        setThumbnailSet({
          text: taken.state === "blank" ? BLACK_FRAME_TEXT : NO_FRAME_TEXT,
          updated: false,
        });
        return;
      }

      setThumbnailSet(undefined);
      changeCatalog((current) =>
        updateVideos(
          fromCatalog ? withOwnEntry(current, video).catalog : current,
          key,
          (listed) =>
            listed.thumbnail === taken.url
              ? listed
              : { ...listed, thumbnail: taken.url }
        )
      ).then((saved) => {
        if ("problem" in saved) {
          setThumbnailSet({
            text: thumbnailNotSavedText(saved.problem),
            updated: false,
          });
        } else if (
          saved.catalog.videos.some(
            (listed) =>
              sourceKey(listed.source) === key && listed.thumbnail === taken.url
          )
        ) {
          setResumed(undefined);
          setThumbnailSet({ text: THUMBNAIL_UPDATED_TEXT, updated: true });
        }
      });
    });
  };
  const longDescription =
    (video.description?.length ?? 0) > LONG_DESCRIPTION ||
    (video.description?.split("\n").length ?? 0) > 4;
  const alone = next.length === 0 && !narrow;
  const showToasts =
    resumed !== undefined || Boolean(thumbnailSet?.updated) || player.autoMuted;
  const toasts = (
    <>
      {player.autoMuted && (
        <div className="toast sound">
          <button
            className="toast-action"
            onClick={player.unmute}
            type="button"
          >
            {TAP_FOR_SOUND_LABEL}
          </button>
        </div>
      )}
      {resumed !== undefined && (
        <div className="toast" role="status">
          <span>{resumedText(resumed)}</span>
          <span aria-hidden="true">·</span>
          <button
            className="toast-action"
            onClick={() => {
              const target = playerTarget();

              if (target) target.currentTime = 0;
              setResumed(undefined);
            }}
            type="button"
          >
            Start over
          </button>
        </div>
      )}
      {thumbnailSet?.updated && (
        <div className="toast" role="status">
          {thumbnailSet.text}
        </div>
      )}
    </>
  );

  return (
    <div
      ref={pageRef}
      aria-label={video.title}
      className="video-page"
      data-alone={alone || undefined}
      data-filled={filled || undefined}
      data-narrow={narrow || undefined}
      role="region"
      tabIndex={-1}
    >
      <div className="watch">
        <div ref={playerRef} className="player" tabIndex={-1}>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={setElement}
            aria-label={video.title}
            autoPlay
            controls
            playsInline
          />
          <Overlay
            focusWatch={focusWatch}
            onBrowse={address ? browse : undefined}
            onChoose={player.choose}
            onPlay={player.start}
            onRetry={player.retry}
            onStop={player.stop}
            start={start}
            state={player.state}
          />
          {!player.remote && toasts}
        </div>
        {player.remote && showToasts && (
          <div className="player-notes">{toasts}</div>
        )}
        <h1 className="page-title watch-title">{video.title}</h1>
        <p className="meta watch-meta">{pageMetaLine(video)}</p>
        {fromCatalog && onHideCatalog && (
          <CatalogLine
            onHide={() => onHideCatalog(fromCatalog)}
            title={fromCatalog.title}
          />
        )}
        <div className="watch-actions">
          <AddToPlaylist
            catalog={catalog.catalog}
            change={changeCatalog}
            unlisted={temporary || fromCatalog ? video : undefined}
            videoId={video.id}
          />
          <button
            className="pill"
            disabled={temporary || player.state.phase !== "playing"}
            onClick={setAsThumbnail}
            title={temporary ? NOT_LISTED_TITLE : undefined}
            type="button"
          >
            {SET_THUMBNAIL_LABEL}
          </button>
          {address && (
            <>
              <button className="pill" onClick={share} type="button">
                {SHARE_LABEL}
              </button>
              <button className="pill" onClick={copyAddress} type="button">
                {copied === COPIED_TEXT ? COPIED_TEXT : "Copy address"}
              </button>
              <button
                className="pill"
                disabled={download !== undefined && download.phase !== "ended"}
                onClick={startDownload}
                type="button"
              >
                Download
              </button>
            </>
          )}
        </div>
        {download && (
          <div aria-label="Download" className="download-state" role="group">
            <p role="status">{downloadText(download)}</p>
            {download.phase !== "ended" && (
              <button
                className="pill"
                onClick={() => downloadRef.current?.abort()}
                type="button"
              >
                Cancel
              </button>
            )}
            {download.phase === "ended" && download.tooLarge && (
              <button className="pill" onClick={browse} type="button">
                {OPEN_IN_BROWSER_LABEL}
              </button>
            )}
          </div>
        )}
        { }
        {"path" in playedSourceRef.current && (
          <UploadVideo catalog={catalog} video={video} />
        )}
        {copied === COPY_REFUSED_TEXT && (
          <p className="note" role="alert">
            {COPY_REFUSED_TEXT}
          </p>
        )}
        {shared && (
          <p className="note" role={shared.failed ? "alert" : "status"}>
            {shared.text}
          </p>
        )}
        {thumbnailSet && !thumbnailSet.updated && (
          <p className="note" role="alert">
            {thumbnailSet.text}
          </p>
        )}
        {video.description && (
          <div className="description" data-clamped={!expanded || undefined}>
            <p className="description-text">{video.description}</p>
            {longDescription && (
              <button
                className="text-button"
                onClick={() => setExpanded((shown) => !shown)}
                type="button"
              >
                {expanded ? "Show less" : "Show more"}
              </button>
            )}
          </div>
        )}
        {video.tags.length > 0 && (
          <div aria-label="Tags" className="tags watch-tags" role="toolbar">
            {video.tags.map((tag) => (
              <button
                key={tag}
                className="chip"
                onClick={() => onTag(tag)}
                title={`Videos tagged ${tag}`}
                type="button"
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>
      {!alone && (
        <aside aria-label="Up next" className="up-next">
          <h2 className="section-title">Up next</h2>
          {playlistTitle && (
            <p className="meta up-next-from">{`From ${playlistTitle}`}</p>
          )}
          {next.length > 0 ? (
            <ul className="rows">
              {next.map(({ at: place, video: other }) => (
                <VideoRow
                  key={`${place ?? ""}:${other.id}`}
                  now={now}
                  onOpen={(chosen) => onOpen(chosen, place)}
                  video={other}
                />
              ))}
            </ul>
          ) : (
            <p className="meta">{NOTHING_MORE_TEXT}</p>
          )}
        </aside>
      )}
    </div>
  );
};

export default memo(VideoPage);
