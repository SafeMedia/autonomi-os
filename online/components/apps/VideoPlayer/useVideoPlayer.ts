import { basename } from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  config,
  CONTROL_BAR_HEIGHT,
  DEFAULT_QUALITY_SIZE,
  MENU_BAR_HEIGHT,
  VideoResizeKey,
  YOUTUBE_TECH,
  YT_TYPE,
  ytQualitySizeMap,
} from "components/apps/VideoPlayer/config";
import {
  CANNOT_PLAY_STREAM_TEXT,
  isAudioName,
  isDecodeError,
  playerTypeOfName,
  STREAM_STOPPED_TEXT,
} from "components/apps/VideoPlayer/functions";
import {
  type CodecBox,
  type ControlBar,
  type SourceKey,
  type VideoPlayer,
  type YouTubePlayer,
  type YouTubeTech,
} from "components/apps/VideoPlayer/types";
import { type VideoPlayerState } from "components/apps/VideoPlayer/useOpenVideo";
import { type ContainerHookProps } from "components/system/Apps/AppContainer";
import { getCoverArt } from "components/system/Files/FileEntry/functions";
import useTitle from "components/system/Window/useTitle";
import useWindowSize from "components/system/Window/useWindowSize";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import { useViewport } from "contexts/viewport";
import { getFullscreenElement } from "contexts/viewport/useViewportContextState";
import { INTERNET_OFF_TEXT, internetAllowed } from "utils/connections";
import { PREVENT_SCROLL } from "utils/constants";
import {
  bufferToUrl,
  cleanUpBufferUrl,
  isSafari,
  isYouTubeUrl,
  loadFiles,
  viewHeight,
  viewWidth,
} from "utils/functions";

type Loaded = {
  audio: boolean;
  coverUrl?: string;
  key: SourceKey;
  objectUrl?: string;
  src: string;
  stopped?: boolean;
  title: string;
  type: string;
};

const DECODER_SCRIPT = "/Program Files/Video.js/codecbox.js/codecbox_init.js";
const OWN_INPUT_SELECTOR =
  "button, input, .address-bar, .menu-bar, .open-panel";
const PLAY_PROMPT_CLASS = "play-prompt";
const AUDIO_FILE_CLASS = "audio-file";
const CANNOT_PLAY_TEXT = "This file cannot be played here.";
const UNREADABLE_TEXT = "That file could not be opened.";

const isOwnInput = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(OWN_INPUT_SELECTOR) !== null;

const playOrPrompt = (videoPlayer: VideoPlayer): void => {
  videoPlayer.removeClass(PLAY_PROMPT_CLASS);

  Promise.resolve(videoPlayer.play()).catch((error: unknown) => {
    if ((error as Partial<Error> | undefined)?.name === "NotAllowedError") {
      videoPlayer.addClass(PLAY_PROMPT_CLASS);
      videoPlayer.one("play", () => videoPlayer.removeClass(PLAY_PROMPT_CLASS));
    }
  });
};

const failureText = ({ key }: Loaded, code?: number): string => {
  if (typeof key === "string" || !key.address) return CANNOT_PLAY_TEXT;

  return key.streamed && code === MediaError.MEDIA_ERR_NETWORK
    ? STREAM_STOPPED_TEXT
    : CANNOT_PLAY_STREAM_TEXT;
};

const fileToDecode = async (
  { key }: Loaded,
  readFile: (path: string) => Promise<Buffer>
): Promise<File | undefined> => {
  if (typeof key !== "string") return key.file;

  try {
    return new File([(await readFile(key)) as BlobPart], basename(key));
  } catch {
    return undefined;
  }
};

const useVideoPlayer = (
  { containerRef, id, loading, setLoading, url }: ContainerHookProps,
  {
    openCount,
    openLocalFile,
    releaseSources,
    reportFailure,
    reportReady,
    source,
    status,
  }: VideoPlayerState
): void => {
  const { readFile } = useFileSystemActions();
  const { argument, linkElement, url: setUrl } = useProcessesActions();
  const { closing = false, componentWindow, libs = [] } = useProcess(id);
  const { updateWindowSize } = useWindowSize(id);
  const [player, setPlayer] = useState<VideoPlayer>();
  const [ytPlayer, setYtPlayer] = useState<YouTubePlayer>();
  const { prependFileToTitle } = useTitle(id);
  const { toggleFullscreen: switchFullscreen } = useViewport();
  const loadedRef = useRef<Loaded>(undefined);
  const loadsRef = useRef(0);
  const requestedUrlRef = useRef("");
  const initializedUrlRef = useRef(false);
  const playerInitialized = useRef(false);
  const codecBox = useRef<CodecBox>(undefined);
  const decodedRef = useRef<SourceKey>(undefined);
  const latestRef = useRef({
    openCount,
    openLocalFile,
    readFile,
    reportFailure,
    reportReady,
  });

  latestRef.current = {
    openCount,
    openLocalFile,
    readFile,
    reportFailure,
    reportReady,
  };

  const canvasMode = useCallback(
    (
      enable: boolean,
      videoPlayer?: VideoPlayer & ControlBar,
      reset = true
    ): void => {
      if (!enable) {
        codecBox.current?.exit?.();
        codecBox.current = undefined;
      }

      const videoElement = containerRef.current?.querySelector("video");
      const canvasElement = containerRef.current?.querySelector("canvas");

      if (videoElement) {
        videoElement.style.visibility = enable ? "hidden" : "visible";
      }
      if (canvasElement) {
        canvasElement.style.visibility = enable ? "visible" : "hidden";
      }

      if (videoPlayer) {
        if (reset) {
          if (!videoPlayer.paused()) videoPlayer.pause();
          videoPlayer.reset();
        }

        if (enable) {
          videoPlayer.controlBar.playToggle.hide();
          videoPlayer.controlBar.pictureInPictureToggle.hide();
          videoPlayer.controlBar.fullscreenToggle.hide();
        } else {
          videoPlayer.controlBar.playToggle.show();
          videoPlayer.controlBar.pictureInPictureToggle.show();
          videoPlayer.controlBar.fullscreenToggle.show();
        }

        argument(id, "play", enable ? false : () => videoPlayer.play());
        argument(id, "pause", enable ? false : () => videoPlayer.pause());
      }

      const peekElement = enable
        ? canvasElement
        : loadedRef.current?.type === YT_TYPE
          ? containerRef.current
          : videoElement;

      if (peekElement) linkElement(id, "peekElement", peekElement);
    },
    [argument, containerRef, id, linkElement]
  );
  const maybeHideControlbar = useCallback(
    (type?: string): void => {
      const controlBar =
        containerRef.current?.querySelector(".vjs-control-bar");

      if (controlBar instanceof HTMLElement) {
        controlBar.classList.toggle("no-interaction", type === YT_TYPE);
      }
    },
    [containerRef]
  );
  const putSource = useCallback(
    (videoPlayer: VideoPlayer, next: Loaded, stopOpening = true): void => {
      const previous = loadedRef.current;
      const volume = videoPlayer.volume();
      const muted = videoPlayer.muted();

      loadsRef.current += 1;
      videoPlayer.pause();
      canvasMode(
        false,
        videoPlayer as VideoPlayer & ControlBar,
        videoPlayer.paused()
      );
      if (previous?.objectUrl) cleanUpBufferUrl(previous.objectUrl);
      if (previous?.coverUrl) cleanUpBufferUrl(previous.coverUrl);
      loadedRef.current = next;
      releaseSources(
        typeof next.key === "string" ? undefined : next.key,
        stopOpening
      );
      initializedUrlRef.current = false;
      decodedRef.current = undefined;
      videoPlayer.poster("");
      videoPlayer.toggleClass(AUDIO_FILE_CLASS, next.audio);
      videoPlayer.src({ src: next.src, type: next.type });
      videoPlayer.volume(volume);
      videoPlayer.muted(muted);
      maybeHideControlbar(next.type);
      prependFileToTitle(next.title);

      const peekElement =
        next.type === YT_TYPE || next.audio
          ? componentWindow
          : containerRef.current?.querySelector("video");

      if (peekElement) linkElement(id, "peekElement", peekElement);
      argument(id, "peekImage", "");
      playOrPrompt(videoPlayer);
    },
    [
      argument,
      canvasMode,
      componentWindow,
      containerRef,
      id,
      linkElement,
      maybeHideControlbar,
      prependFileToTitle,
      releaseSources,
    ]
  );
  const loadUrl = useCallback(
    async (videoPlayer: VideoPlayer, newUrl: string): Promise<void> => {
      const isYouTube = isYouTubeUrl(newUrl);
      const type = isYouTube ? YT_TYPE : playerTypeOfName(newUrl);
      let buffer: Buffer | undefined;

      requestedUrlRef.current = newUrl;
      loadsRef.current += 1;

      if (isYouTube && !internetAllowed()) {
        latestRef.current.reportFailure(newUrl, INTERNET_OFF_TEXT);

        return;
      }

      const load = loadsRef.current;
      const opens = latestRef.current.openCount();

      if (!isYouTube) {
        try {
          buffer = await latestRef.current.readFile(newUrl);
        } catch {
          buffer = undefined;
        }

        if (load !== loadsRef.current) return;
        if (!buffer) {
          latestRef.current.reportFailure(newUrl, UNREADABLE_TEXT);

          return;
        }
      }

      const objectUrl =
        buffer && bufferToUrl(buffer, isSafari() ? type : undefined);
      const audio = !isYouTube && isAudioName(newUrl);
      const next: Loaded = {
        audio,
        key: newUrl,
        objectUrl,
        src: objectUrl ?? newUrl,
        title: isYouTube ? ytPlayer?.videoTitle || "YouTube" : basename(newUrl),
        type,
      };

      putSource(videoPlayer, next, latestRef.current.openCount() === opens);

      if (buffer && audio) {
        getCoverArt(newUrl, buffer).then((coverPicture) => {
          if (
            coverPicture &&
            loadedRef.current === next &&
            !videoPlayer.isDisposed()
          ) {
            next.coverUrl = bufferToUrl(coverPicture);
            videoPlayer.poster(next.coverUrl);
            argument(id, "peekImage", next.coverUrl);
          }
        });
      }
    },
    [argument, id, putSource, ytPlayer]
  );
  const loadPlayer = useCallback(() => {
    if (playerInitialized.current) return;

    const videoElement = containerRef.current?.querySelector("video");
    const canvasElement = containerRef.current?.querySelector("canvas");

    if (!videoElement || !canvasElement) return;

    playerInitialized.current = true;

    const videoPlayer = window.videojs(videoElement, config, () => {
      const { playToggle } = (videoPlayer as VideoPlayer & ControlBar)
        .controlBar;

      videoPlayer.on(["canplay", "play"], ({ type }: Event) => {
        const loaded = loadedRef.current;

        if (
          !loaded ||
          type !== (loaded.type === YT_TYPE ? "play" : "canplay")
        ) {
          return;
        }

        latestRef.current.reportReady(loaded.key);

        if (initializedUrlRef.current) return;

        initializedUrlRef.current = true;

        const { ytPlayer: youTubePlayer } =
          (videoPlayer as YouTubeTech).tech_ || {};

        if (youTubePlayer) setYtPlayer(youTubePlayer);

        const [height, width] = youTubePlayer
          ? ytQualitySizeMap[youTubePlayer.getPlaybackQuality()] ||
            DEFAULT_QUALITY_SIZE
          : [videoPlayer.videoHeight(), videoPlayer.videoWidth()];
        const [vh, vw] = [viewHeight(), viewWidth()];

        if (height && width) {
          const heightWithBars =
            height + MENU_BAR_HEIGHT + (youTubePlayer ? 0 : CONTROL_BAR_HEIGHT);

          if (heightWithBars > vh || width > vw) {
            updateWindowSize(
              Math.floor(vw * (heightWithBars / width)),
              Math.min(width, vw)
            );
          } else {
            updateWindowSize(heightWithBars, width);
          }
        }
      });
      const requestFullscreen = videoPlayer.requestFullscreen.bind(videoPlayer);
      const exitFullscreen = videoPlayer.exitFullscreen.bind(videoPlayer);

      videoPlayer.requestFullscreen = () => {
        if (getFullscreenElement()) {
          switchFullscreen(videoPlayer.el() as HTMLElement);
        } else {
          requestFullscreen();
        }

        return videoPlayer;
      };
      videoPlayer.exitFullscreen = () => {
        if (getFullscreenElement() === videoPlayer.el()) {
          switchFullscreen(videoPlayer.el() as HTMLElement);
        } else {
          exitFullscreen();
        }

        return videoPlayer;
      };

      const toggleFullscreen = (): void => {
        try {
          if (videoPlayer.isFullscreen()) videoPlayer.exitFullscreen();
          else videoPlayer.requestFullscreen();
        } catch {
          // empty
        }
      };
      const passed = (loaded: Loaded): boolean =>
        loadedRef.current !== loaded ||
        Boolean(loaded.stopped) ||
        videoPlayer.isDisposed();
      const maybeLoadToCanvas = async (): Promise<void> => {
        const loaded = loadedRef.current;
        const playerError = videoPlayer.error();

        if (!loaded || !playerError || loaded.stopped) return;

        if (
          isDecodeError(playerError.code) &&
          decodedRef.current !== loaded.key
        ) {
          decodedRef.current = loaded.key;

          const file = await fileToDecode(loaded, latestRef.current.readFile);

          if (passed(loaded)) return;

          if (file) {
            canvasMode(true, videoPlayer as VideoPlayer & ControlBar);

            await loadFiles([DECODER_SCRIPT], false, true);

            if (passed(loaded)) return;

            codecBox.current = window.initCodecBox?.({
              canvas: canvasElement,
              file,
              onDecoding: (currentTime) => {
                if (!Number.isNaN(currentTime)) {
                  (videoPlayer as VideoPlayer).tech_?.stopTrackingCurrentTime();
                  (videoPlayer as VideoPlayer).tech_?.setCurrentTime(
                    currentTime
                  );
                }
              },
              onError: () => {
                canvasMode(false, videoPlayer as VideoPlayer & ControlBar);
                videoPlayer.error(playerError);
              },
              onPlay: ({ duration }) => {
                videoPlayer.duration(duration);
                videoPlayer.trigger("play");
                videoPlayer.trigger("playing");
                latestRef.current.reportReady(loaded.key);

                requestAnimationFrame(() => {
                  const { height, width } = canvasElement;

                  updateWindowSize(
                    height + MENU_BAR_HEIGHT + CONTROL_BAR_HEIGHT,
                    width
                  );
                });
              },
            });

            return;
          }
        }

        latestRef.current.reportFailure(
          loaded.key,
          failureText(loaded, playerError.code)
        );
      };

      videoPlayer.on("error", maybeLoadToCanvas);
      videoPlayer.on("volumechange", () =>
        codecBox.current?.volume?.(
          videoPlayer.muted() ? 0 : videoPlayer.volume()
        )
      );

      playToggle.on("click", () => {
        if (!videoPlayer.currentSrc()) latestRef.current.openLocalFile();
      });

      containerRef.current?.addEventListener(
        "wheel",
        ({ deltaY, target }) => {
          if (deltaY && !isOwnInput(target)) {
            videoPlayer.volume(
              videoPlayer.volume() + (deltaY > 0 ? -0.1 : 0.1)
            );
          }
        },
        { passive: true }
      );
      containerRef.current
        ?.closest("section")
        ?.addEventListener("keydown", ({ altKey, ctrlKey, key, target }) => {
          if (isOwnInput(target)) return;

          if (altKey) {
            if (VideoResizeKey[key]) {
              updateWindowSize(
                videoPlayer.videoHeight() / VideoResizeKey[key] +
                  MENU_BAR_HEIGHT +
                  (loadedRef.current?.type === YT_TYPE
                    ? 0
                    : CONTROL_BAR_HEIGHT),
                videoPlayer.videoWidth() / VideoResizeKey[key]
              );
            } else if (key === "Enter") {
              toggleFullscreen();
            }
          } else if (!ctrlKey) {
            // eslint-disable-next-line default-case
            switch (key) {
              case " ":
                if (videoPlayer.paused()) videoPlayer.play();
                else videoPlayer.pause();
                break;
              case "ArrowUp":
                videoPlayer.volume(videoPlayer.volume() + 0.1);
                break;
              case "ArrowDown":
                videoPlayer.volume(videoPlayer.volume() - 0.1);
                break;
              case "ArrowLeft":
                videoPlayer.currentTime(videoPlayer.currentTime() - 10);
                break;
              case "ArrowRight":
                videoPlayer.currentTime(videoPlayer.currentTime() + 10);
                break;
            }
          }
        });
      setPlayer(videoPlayer as VideoPlayer);
      setLoading(false);
      if (!isYouTubeUrl(url)) linkElement(id, "peekElement", videoElement);
      videoPlayer.on("pause", () => argument(id, "paused", true));
      videoPlayer.on("play", () => argument(id, "paused", false));
    });
  }, [
    argument,
    canvasMode,
    containerRef,
    id,
    linkElement,
    setLoading,
    switchFullscreen,
    updateWindowSize,
    url,
  ]);

  useEffect(() => {
    if (loading && !player) {
      const maybeLoadPlayer = (): boolean => {
        const isLibLoaded = typeof window.videojs === "function";

        if (isLibLoaded) loadPlayer();

        return isLibLoaded;
      };

      if (!maybeLoadPlayer()) {
        loadFiles(
          internetAllowed() ? libs : libs.filter((lib) => lib !== YOUTUBE_TECH)
        ).then(maybeLoadPlayer);
      }
    }

    return () => {
      if (closing) {
        loadsRef.current += 1;
        codecBox.current?.exit?.();
        if (loadedRef.current?.objectUrl) {
          cleanUpBufferUrl(loadedRef.current.objectUrl);
        }
        if (loadedRef.current?.coverUrl) {
          cleanUpBufferUrl(loadedRef.current.coverUrl);
        }
        player?.dispose();
      }
    };
  }, [closing, libs, loadPlayer, loading, player]);

  useEffect(() => {
    if (!url) {
      requestedUrlRef.current = "";
    } else if (
      !loading &&
      !closing &&
      player &&
      url !== requestedUrlRef.current
    ) {
      loadUrl(player, url);
    }
  }, [closing, loadUrl, loading, player, url]);

  useEffect(() => {
    if (
      !loading &&
      !closing &&
      player &&
      source &&
      loadedRef.current?.key !== source
    ) {
      putSource(player, {
        audio: source.audio,
        key: source,
        src: source.src,
        title: source.name,
        type: source.playerType,
      });

      const focused =
        document.activeElement === document.body ||
        Boolean(componentWindow?.contains(document.activeElement));

      if (focused) {
        if (url) setUrl(id, "");
        componentWindow?.focus(PREVENT_SCROLL);
      } else if (url && componentWindow) {
        const used = (): void => {
          componentWindow.removeEventListener("focusin", used);
          componentWindow.removeEventListener("dragenter", used);
          if (loadedRef.current?.key === source) setUrl(id, "");
        };

        componentWindow.addEventListener("focusin", used);
        componentWindow.addEventListener("dragenter", used);
      }
    }
  }, [
    closing,
    componentWindow,
    id,
    loading,
    player,
    putSource,
    setUrl,
    source,
    url,
  ]);

  useEffect(() => {
    const loaded = loadedRef.current;

    if (
      player &&
      !player.isDisposed() &&
      loaded &&
      !loaded.stopped &&
      status?.state === "failed" &&
      status.key === loaded.key
    ) {
      loaded.stopped = true;
      player.pause();
      canvasMode(false, player as VideoPlayer & ControlBar, player.paused());
    }
  }, [canvasMode, player, status]);

  useEffect(() => {
    if (ytPlayer?.videoTitle && loadedRef.current?.type === YT_TYPE) {
      prependFileToTitle(ytPlayer.videoTitle);
    }
  }, [prependFileToTitle, ytPlayer]);

  useEffect(() => {
    const allowDrop = (): void => {
      const iframe = containerRef.current?.querySelector("iframe");

      if (!iframe || iframe.style.pointerEvents === "none") return;

      iframe.style.pointerEvents = "none";
      window.addEventListener(
        "mousemove",
        () => iframe.style.removeProperty("pointer-events"),
        { once: true }
      );
    };

    window.addEventListener("dragenter", allowDrop, { capture: true });

    return () =>
      window.removeEventListener("dragenter", allowDrop, { capture: true });
  }, [containerRef]);
};

export default useVideoPlayer;
