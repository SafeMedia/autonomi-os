import { useCallback, useEffect, useRef, useState } from "react";
import { sourceKey, type VideoSource } from "apps/autotube/catalog";
import { readInFolder, relativeIn, windowFolder } from "apps/autotube/folder";
import { takeFrame, type TakenFrame } from "apps/autotube/frames";
import { chooseFile, chosenFile, fileName } from "apps/autotube/localFiles";
import {
  BUSY_TEXT,
  CANNOT_PLAY_TEXT,
  isPlayable,
  MAX_VIDEO_BYTES,
  notVideoText,
  READ_DENIED_TEXT,
  TOO_LARGE_TO_PLAY_TEXT,
  unloadMedia,
} from "apps/autotube/media";
import { headFormat } from "apps/autotube/mediaSignature";
import {
  type AutonomiProgress,
  deniedText,
  errorCode,
  errorText,
  os,
  readFile,
} from "apps/autotube/os";
import { RemoteMedia } from "apps/autotube/remoteMedia";


export type PlayerProgress =
  | { loaded: number; phase: "downloading"; total: number }
  | { phase: "connecting" }
  | { phase: "locating" }
  | { phase: "reading" }
  | { phase: "starting" };

export type PlayerState =
  | { name: string; phase: "choose" }
  | { phase: "blocked" }
  | { phase: "failed"; text: string; tooLarge?: boolean }
  | { phase: "playing" }
  | { phase: "starting"; progress: PlayerProgress }
  | { phase: "stopped" };

export type PlayerTarget = Pick<
  HTMLVideoElement,
  | "currentTime"
  | "duration"
  | "ended"
  | "muted"
  | "pause"
  | "paused"
  | "play"
  | "requestFullscreen"
  | "videoHeight"
  | "videoWidth"
  | "volume"
>;

export type PlayerEvents = {
  onEnded?: (target: PlayerTarget) => void;
  onLeave?: (target: PlayerTarget) => void;
  onMetadata?: (target: PlayerTarget) => void;
  onPause?: (target: PlayerTarget) => void;
  onStarted?: (target: PlayerTarget) => void;
  onTime?: (target: PlayerTarget) => void;
};

export type Player = {
  autoMuted: boolean;
  choose: () => void;
  file: () => Blob | undefined;
  ref: (element: HTMLVideoElement | null) => void;
  remote: boolean;
  retry: () => void;
  start: () => void;
  state: PlayerState;
  stop: () => void;
  target: () => PlayerTarget | undefined;
  unmute: () => void;
};

export const STOPPED_TEXT = "The video stopped before it started.";
export const READING_TEXT = "Reading the video from the OS…";
export const LOCAL_TOO_LARGE_TEXT =
  "This video file is larger than 1 GB, more than the OS hands an app: AutoTube cannot play it.";
export const MEDIA_BUSY_TEXT =
  "AutoTube has as many videos open through the OS as it may: try again in a moment.";
export const chooseText = (name: string): string =>
  `${name} is a file of this OS, not in AutoTube's folder: AutoTube plays it once you choose it.`;

type OpenedMedia =
  | { blob: Blob; close: () => void; remote?: undefined; src: string }
  | { blob?: undefined; close: () => void; remote: RemoteMedia };

class PlayerError extends Error {
  public readonly choose: boolean;

  public readonly tooLarge: boolean;

  public constructor(
    message: string,
    { choose = false, tooLarge = false } = {}
  ) {
    super(message);
    this.name = "PlayerError";
    this.choose = choose;
    this.tooLarge = tooLarge;
  }
}

const noop = (): void => undefined;

const isStop = (error: unknown, signal: AbortSignal): boolean =>
  signal.aborted || errorCode(error) === "cancelled";

export const frameOfTarget = (
  target: PlayerTarget
): Promise<TakenFrame> | TakenFrame => {
  if (target instanceof RemoteMedia) return target.frame();
  if (
    typeof HTMLVideoElement === "function" &&
    target instanceof HTMLVideoElement
  ) {
    return takeFrame(target);
  }

  return { state: "none" };
};

const mediaOf = (bytes: Uint8Array, what: string): OpenedMedia => {
  const format = headFormat(bytes, bytes.length);

  if (!format || !isPlayable(format)) {
    throw new PlayerError(notVideoText(format, what));
  }

  const blob = new Blob([bytes as BlobPart], { type: format.browserType });
  const src = URL.createObjectURL(blob);

  return { blob, close: () => URL.revokeObjectURL(src), src };
};

const openFailure = (error: unknown, byOs: boolean): PlayerError => {
  switch (errorCode(error)) {
    case "too-large":
      return new PlayerError(
        byOs && errorText(error)
          ? `${errorText(error)}.`
          : TOO_LARGE_TO_PLAY_TEXT,
        { tooLarge: true }
      );
    case "busy":
      return new PlayerError(byOs ? MEDIA_BUSY_TEXT : BUSY_TEXT);
    case "denied":
      return new PlayerError(deniedText(error, READ_DENIED_TEXT));
    default:
      return new PlayerError(
        errorText(error)
          ? `${errorText(error)}.`
          : "The file at that address could not be opened."
      );
  }
};

const reported =
  (report: (progress: PlayerProgress) => void) =>
  ({ loaded, phase, total }: AutonomiProgress): void => {
    if (phase === "downloading") {
      report({ loaded: loaded ?? 0, phase, total: total ?? 0 });
    } else if (phase === "connecting" || phase === "locating") {
      report({ phase });
    }
  };

const openAddress = async (
  address: string,
  size: number | undefined,
  signal: AbortSignal,
  report: (progress: PlayerProgress) => void
): Promise<OpenedMedia> => {
  const { media } = os();

  if (media) {
    report({ phase: "connecting" });

    try {
      const opened = await media.open(address, {
        onProgress: reported(report),
        signal,
      });

      if (signal.aborted) {
        opened.close().catch(noop);
        throw new Error(STOPPED_TEXT);
      }

      const remote = new RemoteMedia(opened);

      return { close: () => remote.close(), remote };
    } catch (error) {
      if (isStop(error, signal)) throw error;
      if (errorCode(error) !== "unsupported") throw openFailure(error, true);
    }
  }

  if (size !== undefined && size > MAX_VIDEO_BYTES) {
    throw new PlayerError(TOO_LARGE_TO_PLAY_TEXT, { tooLarge: true });
  }

  report({ phase: "connecting" });

  const { bytes } = await os()
    .autonomi.download(address, {
      maxBytes: MAX_VIDEO_BYTES,
      onProgress: reported(report),
      signal,
    })
    .catch((error: unknown) => {
      throw isStop(error, signal) ? error : openFailure(error, false);
    });

  if (signal.aborted) throw new Error(STOPPED_TEXT);

  return mediaOf(new Uint8Array(bytes), "The file at that address");
};

const openPath = async (
  path: string,
  given: Uint8Array | undefined,
  report: (progress: PlayerProgress) => void
): Promise<OpenedMedia> => {
  const name = fileName(path);

  if (!given && relativeIn(windowFolder(), path) !== undefined) {
    report({ phase: "reading" });

    const read = await readInFolder(path).catch((error: unknown) => {
      throw new PlayerError(
        errorCode(error) === "quota"
          ? LOCAL_TOO_LARGE_TEXT
          : `${name} could not be read: it is not in the folder any more, or the OS refused it.`
      );
    });

    if (read) return mediaOf(read, name);
  }

  const handle = chosenFile(path);

  if (!handle && !given) throw new PlayerError(name, { choose: true });

  report({ phase: "reading" });

  const bytes =
    given ??
    (await readFile(handle as string).catch((error: unknown) => {
      throw new PlayerError(
        errorCode(error) === "quota"
          ? LOCAL_TOO_LARGE_TEXT
          : `${name} could not be read: it is not there any more, or the OS refused it.`
      );
    }));

  return mediaOf(bytes, name);
};

type AutoStart = {
  blocked: (startIt: () => void) => void;
  muted: () => void;
  unmuted: () => void;
};

type Starting = {
  auto?: AutoStart;
  started: () => void;
  stopped: () => void;
};

const isNotAllowed = (error: unknown): boolean =>
  (error as Partial<Error> | undefined)?.name === "NotAllowedError";

const startByItself = async (
  target: {
    play: () => Promise<unknown>;
    setMuted: (muted: boolean) => Promise<void> | void;
  },
  { blocked, muted }: { blocked: () => void; muted: () => void }
): Promise<void> => {
  try {
    await target.play();
    return;
  } catch (error) {
    if (!isNotAllowed(error)) return;
  }

  await target.setMuted(true);

  try {
    await target.play();
    muted();
  } catch (error) {
    await target.setMuted(false);
    if (isNotAllowed(error)) blocked();
  }
};

const attach = (
  element: HTMLVideoElement,
  media: OpenedMedia & { src: string },
  events: React.RefObject<PlayerEvents>,
  { auto, started, stopped }: Starting
): (() => void) => {
  const listeners: [string, () => void][] = [
    ["loadedmetadata", () => events.current.onMetadata?.(element)],
    ["durationchange", () => events.current.onMetadata?.(element)],
    [
      "loadeddata",
      () => {
        started();
        events.current.onStarted?.(element);
      },
    ],
    ["error", stopped],
    ["timeupdate", () => events.current.onTime?.(element)],
    ["pause", () => events.current.onPause?.(element)],
    ["ended", () => events.current.onEnded?.(element)],
    [
      "volumechange",
      () => {
        if (!element.muted) auto?.unmuted();
      },
    ],
  ];

  listeners.forEach(([type, listener]) =>
    element.addEventListener(type, listener)
  );
  element.setAttribute("src", media.src);

  if (auto) {
    startByItself(
      {
        play: () => Promise.resolve(element.play()),
        setMuted: (muted) => {
          Object.assign(element, { muted });
        },
      },
      {
        blocked: () =>
          auto.blocked(() => {
            Promise.resolve(element.play()).catch(() => {
              // empty
            });
          }),
        muted: auto.muted,
      }
    ).catch(noop);
  } else {
    Promise.resolve(element.play()).catch((error: unknown) => {
      if (isNotAllowed(error)) started();
    });
  }

  return () => {
    events.current.onLeave?.(element);
    listeners.forEach(([type, listener]) =>
      element.removeEventListener(type, listener)
    );
    unloadMedia(element);
  };
};

const attachRemote = (
  element: HTMLVideoElement,
  remote: RemoteMedia,
  events: React.RefObject<PlayerEvents>,
  { auto, started, stopped }: Starting
): (() => void) => {
  let shown = false;
  let blocked = false;
  const show = (): void => {
    if (shown || blocked) return;

    shown = true;
    remote.follow(element);
  };
  const stop = remote.listen(({ name, state }) => {
    switch (name) {
      case "loadedmetadata":
      case "durationchange":
        events.current.onMetadata?.(remote);
        break;
      case "loadeddata":
        show();
        started();
        events.current.onStarted?.(remote);
        break;
      case "error":
        stopped();
        break;
      case "timeupdate":
        events.current.onTime?.(remote);
        break;
      case "pause":
        events.current.onPause?.(remote);
        break;
      case "ended":
        events.current.onEnded?.(remote);
        break;
      case "volumechange":
        if (!state.muted) auto?.unmuted();
        break;
      default:
        break;
    }
  });

  Object.assign(remote, { muted: element.muted, volume: element.volume });

  if (auto) {
    startByItself(
      {
        play: () => remote.play(),
        setMuted: (muted) => remote.setMuted(muted),
      },
      {
        blocked: () => {
          blocked = true;
          if (shown) {
            shown = false;
            remote.hide();
          }
          auto.blocked(() => {
            blocked = false;
            show();
            remote.play().catch(() => {
              // empty
            });
          });
        },
        muted: auto.muted,
      }
    ).catch(noop);
  } else {
    remote.play().catch((error: unknown) => {
      if (isNotAllowed(error)) {
        show();
        started();
      }
    });
  }

  return () => {
    events.current.onLeave?.(remote);
    stop();
    remote.hide();
  };
};

type Playing = {
  auto?: AutoStart;
  events: React.RefObject<PlayerEvents>;
  given?: Uint8Array;
  setFile: (file?: Blob) => void;
  setRemote: (remote?: RemoteMedia) => void;
  setState: React.Dispatch<React.SetStateAction<PlayerState>>;
  size?: number;
};

const play = (
  element: HTMLVideoElement,
  source: VideoSource,
  { auto, events, given, setFile, setRemote, setState, size }: Playing
): { leave: () => void; stop: () => void } => {
  const controller = new AbortController();
  let media: OpenedMedia | undefined;
  let detach: (() => void) | undefined;
  let left = false;
  const told: AutoStart | undefined = auto && {
    blocked: (startIt) => {
      if (!left) auto.blocked(startIt);
    },
    muted: () => {
      if (!left) auto.muted();
    },
    unmuted: () => {
      if (!left) auto.unmuted();
    },
  };
  const letGo = (): void => {
    detach?.();
    detach = undefined;
    media?.close();
    media = undefined;
    setFile();
    setRemote();
  };
  const report = (progress: PlayerProgress): void => {
    if (!left && !controller.signal.aborted) {
      setState({ phase: "starting", progress });
    }
  };

  setState({
    phase: "starting",
    progress: { phase: "address" in source ? "connecting" : "reading" },
  });

  ("address" in source
    ? openAddress(source.address, size, controller.signal, report)
    : openPath(source.path, given, report)
  )
    .then((ready) => {
      if (left || controller.signal.aborted) {
        ready.close();
        return;
      }

      const started = (): void =>
        setState((now) =>
          now.phase === "starting" ? { phase: "playing" } : now
        );
      const failed = (): void => {
        letGo();
        setState({ phase: "failed", text: CANNOT_PLAY_TEXT });
      };

      media = ready;
      setFile(ready.blob);
      setRemote(ready.remote);
      setState({ phase: "starting", progress: { phase: "starting" } });
      detach = ready.remote
        ? attachRemote(element, ready.remote, events, {
            auto: told,
            started,
            stopped: failed,
          })
        : attach(element, ready, events, {
            auto: told,
            started,
            stopped: failed,
          });
    })
    .catch((error: unknown) => {
      if (left) return;

      if (error instanceof PlayerError && error.choose) {
        setState({ name: error.message, phase: "choose" });
      } else if (
        controller.signal.aborted ||
        isStop(error, controller.signal)
      ) {
        setState({ phase: "stopped" });
      } else {
        setState({
          phase: "failed",
          text:
            error instanceof PlayerError
              ? error.message
              : "The video could not be opened.",
          ...(error instanceof PlayerError &&
            error.tooLarge && { tooLarge: true }),
        });
      }
    });

  return {
    leave: () => {
      left = true;
      controller.abort();
      letGo();
    },
    stop: () => {
      controller.abort();
      letGo();
      setState({ phase: "stopped" });
    },
  };
};

const usePlayer = (
  source: VideoSource,
  events: PlayerEvents,
  size?: number,
  linked = false
): Player => {
  const [element, setElement] = useState<HTMLVideoElement>();
  const [state, setState] = useState<PlayerState>({
    phase: "starting",
    progress: { phase: "address" in source ? "connecting" : "reading" },
  });
  const [attempt, setAttempt] = useState(0);
  const [remote, setRemote] = useState(false);
  const [autoMuted, setAutoMuted] = useState(false);
  const blockedStartRef = useRef<() => void>(undefined);
  const linkedRef = useRef(linked);
  const eventsRef = useRef(events);
  const sourceRef = useRef(source);
  const sizeRef = useRef(size);
  const stopRef = useRef<() => void>(undefined);
  const fileRef = useRef<Blob>(undefined);
  const elementRef = useRef<HTMLVideoElement>(undefined);
  const remoteRef = useRef<RemoteMedia>(undefined);
  const givenRef = useRef<Uint8Array>(undefined);
  const key = sourceKey(source);

  eventsRef.current = events;
  linkedRef.current = linked;
  sourceRef.current = source;
  sizeRef.current = size;

  const ref = useCallback((video: HTMLVideoElement | null): void => {
    elementRef.current = video ?? undefined;
    setElement(video ?? undefined);
  }, []);

  useEffect(() => {
    const given = givenRef.current;
    const auto: AutoStart | undefined = linkedRef.current
      ? {
          blocked: (startIt) => {
            blockedStartRef.current = startIt;
            setState({ phase: "blocked" });
          },
          muted: () => setAutoMuted(true),
          unmuted: () => setAutoMuted(false),
        }
      : undefined;

    givenRef.current = undefined;
    blockedStartRef.current = undefined;
    setAutoMuted(false);

    const playing = element
      ? play(element, sourceRef.current, {
          auto,
          events: eventsRef,
          given,
          setFile: (file) => {
            fileRef.current = file;
          },
          setRemote: (media) => {
            remoteRef.current = media;
            setRemote(media !== undefined);
          },
          setState,
          size: sizeRef.current,
        })
      : undefined;

    stopRef.current = playing?.stop;

    return playing
      ? () => {
          stopRef.current = undefined;
          playing.leave();
        }
      : undefined;
  }, [  attempt, element,   key]);

  const stop = useCallback((): void => stopRef.current?.(), []);
  const retry = useCallback((): void => {
    setAttempt((count) => count + 1);
  }, []);
  const start = useCallback((): void => {
    const startIt = blockedStartRef.current;

    if (!startIt) return;

    blockedStartRef.current = undefined;
    setState({ phase: "playing" });
    startIt();
  }, []);
  const unmute = useCallback((): void => {
    const playing = remoteRef.current ?? elementRef.current;

    if (playing) Object.assign(playing, { muted: false });
    setAutoMuted(false);
  }, []);
  const choose = useCallback((): void => {
    const { current } = sourceRef;

    if (!("path" in current)) return;

    chooseFile(current.path)
      .then((picked) => {
        if (!picked) return;

        givenRef.current = new Uint8Array(picked.bytes);
        setAttempt((count) => count + 1);
      })
      .catch((error: unknown) => {
        setState({
          phase: "failed",
          text: `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`,
        });
      });
  }, []);
  const file = useCallback((): Blob | undefined => fileRef.current, []);
  const target = useCallback(
    (): PlayerTarget | undefined => remoteRef.current ?? elementRef.current,
    []
  );

  return {
    autoMuted,
    choose,
    file,
    ref,
    remote,
    retry,
    start,
    state,
    stop,
    target,
    unmute,
  };
};

export default usePlayer;
