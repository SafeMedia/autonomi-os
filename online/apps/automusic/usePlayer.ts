import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type CatalogTrack, sourceKey } from "apps/automusic/catalog";
import { readInFolder, relativeIn, windowFolder } from "apps/automusic/folder";
import { chooseFile, chosenFile, fileName } from "apps/automusic/localFiles";
import {
  BUSY_TEXT,
  CANNOT_PLAY_TEXT,
  isPlayable,
  MAX_TRACK_BYTES,
  notSongText,
  READ_DENIED_TEXT,
  TOO_LARGE_TO_PLAY_TEXT,
  unloadMedia,
} from "apps/automusic/media";
import { headFormat } from "apps/automusic/mediaSignature";
import {
  type AutonomiProgress,
  deniedText,
  errorCode,
  errorText,
  os,
  readFile,
} from "apps/automusic/os";
import {
  COUNTED_AT_SECONDS,
  forgetLast,
  noteLast,
  notePlayed,
  noteRecent,
  type PlayContext,
} from "apps/automusic/playState";
import { RemoteMedia } from "apps/automusic/remoteMedia";


export const PREFETCH_AT = 0.6;
export const KEEP_EVERY_SECONDS = 5;
export const RESTART_AFTER_SECONDS = 3;

export type Repeat = "all" | "off" | "one";

export type PlayerProgress =
  | { loaded: number; phase: "downloading"; total: number }
  | { phase: "connecting" }
  | { phase: "locating" }
  | { phase: "reading" }
  | { phase: "starting" };

export type PlayerStatus =
  | { name: string; phase: "choose" }
  | { phase: "failed"; text: string; tooLarge?: boolean }
  | { phase: "idle" }
  | { phase: "paused"; refused?: true }
  | { phase: "playing" }
  | { phase: "starting"; progress: PlayerProgress }
  | { phase: "stopped" };

export type QueueItem = {
  manual?: boolean;
  track: CatalogTrack;
};

export type Player = {
  addToQueue: (track: CatalogTrack) => void;
  choose: () => void;
  clearQueue: () => void;
  context?: PlayContext;
  current?: CatalogTrack;
  cycleRepeat: () => void;
  duration: number;
  file: () => Blob | undefined;
  jumpTo: (index: number) => void;
  muted: boolean;
  next: () => void;
  pause: () => void;
  play: (
    tracks: readonly CatalogTrack[],
    index: number,
    context?: PlayContext,
    startAt?: number
  ) => void;
  position: number;
  prepare: (
    tracks: readonly CatalogTrack[],
    index: number,
    context?: PlayContext,
    position?: number
  ) => void;
  previous: () => void;
  removeFromQueue: (index: number) => void;
  repeat: Repeat;
  resume: () => void;
  retry: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  shuffle: boolean;
  status: PlayerStatus;
  stop: () => void;
  toggle: () => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  upcoming: QueueItem[];
  volume: number;
};

export type PlayerOptions = {
  autoplay: boolean;
  onDuration?: (track: CatalogTrack, seconds: number) => void;
  rememberLast: boolean;
  volume: number;
};

export const STOPPED_TEXT = "The song stopped before it started.";
export const READING_TEXT = "Reading the song from the OS…";
export const LOCAL_TOO_LARGE_TEXT =
  "This song file is larger than 256 MB, more than AutoMusic plays: a song is read whole to play it.";
export const chooseText = (name: string): string =>
  `${name} is a file of this OS, not in AutoMusic's folder: AutoMusic plays it once you choose it.`;

export const MEDIA_BUSY_TEXT =
  "AutoMusic has as many songs open through the OS as it may: try again in a moment.";
export const notSongByOsText = (what: string): string =>
  `${what} is a video, not a song.`;

export type PlayerTarget = Pick<
  HTMLMediaElement,
  | "currentTime"
  | "duration"
  | "ended"
  | "muted"
  | "pause"
  | "paused"
  | "play"
  | "volume"
>;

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

const mediaOf = (bytes: Uint8Array, what: string): OpenedMedia => {
  const format = headFormat(bytes, bytes.length);

  if (!format || !isPlayable(format)) {
    throw new PlayerError(notSongText(format, what));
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
      if (opened.kind !== "audio") {
        opened.close().catch(noop);
        throw new PlayerError(notSongByOsText("The file at that address"));
      }

      const remote = new RemoteMedia(opened);

      return { close: () => remote.close(), remote };
    } catch (error) {
      if (isStop(error, signal) || error instanceof PlayerError) throw error;
      if (errorCode(error) !== "unsupported") throw openFailure(error, true);
    }
  }

  if (size !== undefined && size > MAX_TRACK_BYTES) {
    throw new PlayerError(TOO_LARGE_TO_PLAY_TEXT, { tooLarge: true });
  }

  report({ phase: "connecting" });

  const { bytes } = await os()
    .autonomi.download(address, {
      maxBytes: MAX_TRACK_BYTES,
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

const openTrack = (
  track: CatalogTrack,
  given: Uint8Array | undefined,
  signal: AbortSignal,
  report: (progress: PlayerProgress) => void
): Promise<OpenedMedia> =>
  "address" in track.source
    ? openAddress(track.source.address, track.size, signal, report)
    : openPath(track.source.path, given, report);

const shuffled = (count: number, first: number): number[] => {
  const rest = Array.from({ length: count }, (_value, index) => index).filter(
    (index) => index !== first
  );

  for (let at = rest.length - 1; at > 0; at -= 1) {
    const other = Math.floor(Math.random() * (at + 1));

    [rest[at], rest[other]] = [rest[other], rest[at]];
  }

  return count > 0 ? [first, ...rest] : [];
};

type Queue = {
  context?: PlayContext;
  cursor: number;
  manual: CatalogTrack[];
  order: number[];
  tracks: CatalogTrack[];
};

const EMPTY_QUEUE: Queue = { cursor: -1, manual: [], order: [], tracks: [] };

const trackAt = (queue: Queue): CatalogTrack | undefined =>
  queue.tracks[queue.order[queue.cursor]];

const withManualNext = (queue: Queue, index: number): Queue => ({
  ...queue,
  cursor: queue.cursor + 1,
  manual: queue.manual.filter((_track, at) => at !== index),
  order: [
    ...queue.order.slice(0, queue.cursor + 1),
    queue.tracks.length,
    ...queue.order.slice(queue.cursor + 1),
  ],
  tracks: [...queue.tracks, queue.manual[index]],
});

export const announce = (track?: CatalogTrack, artwork?: string): void => {
  try {
    if (!("mediaSession" in navigator)) return;

    navigator.mediaSession.metadata = track
      ? new MediaMetadata({
          album: track.album ?? "",
          artist: track.artist ?? "",
          ...(artwork !== undefined && { artwork: [{ src: artwork }] }),
          title: track.title,
        })
      :
        // eslint-disable-next-line unicorn/no-null
        null;
  } catch {
    // empty
  }
};

const usePlayer = ({
  autoplay,
  onDuration,
  rememberLast,
  volume: startVolume,
}: PlayerOptions): Player => {
  const [queue, setQueue] = useState<Queue>(EMPTY_QUEUE);
  const [status, setStatus] = useState<PlayerStatus>({ phase: "idle" });
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  // eslint-disable-next-line react/hook-use-state
  const [volume, setVolumeState] = useState(startVolume);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>("off");
  const [attempt, setAttempt] = useState(0);
  const element = useMemo(
    () => (typeof Audio === "function" ? new Audio() : undefined),
    []
  );
  const queueRef = useRef(queue);
  const optionsRef = useRef({ autoplay, onDuration, rememberLast });
  const repeatRef = useRef(repeat);
  const mediaRef = useRef<OpenedMedia>(undefined);
  const remoteRef = useRef<RemoteMedia>(undefined);
  const controllerRef = useRef<AbortController>(undefined);
  const aheadRef = useRef<{ controller: AbortController; id: string; media?: Promise<OpenedMedia>; }>(undefined);
  const givenRef = useRef<Uint8Array>(undefined);
  const countedRef = useRef(false);
  const positionOfRef = useRef<string>(undefined);
  const keptAtRef = useRef(0);
  const armedRef = useRef(true);
  const resumeRef = useRef<{ id: string; position: number }>(undefined);
  const current = trackAt(queue);
  const currentId = current?.id;
  const currentKey = current ? sourceKey(current.source) : undefined;

  queueRef.current = queue;
  optionsRef.current = { autoplay, onDuration, rememberLast };
  repeatRef.current = repeat;

  useEffect(() => setVolumeState(startVolume), [startVolume]);
  useEffect(() => {
    if (element) {
      element.volume = volume / 100;
      element.muted = muted;
    }

    const remote = remoteRef.current;

    if (remote) {
      remote.volume = volume / 100;
      remote.muted = muted;
    }
  }, [element, muted, volume]);

  const targetOf = useCallback(
    (): PlayerTarget | undefined => remoteRef.current ?? element,
    [element]
  );
  const letGo = useCallback((): void => {
    controllerRef.current?.abort();
    controllerRef.current = undefined;
    if (element) unloadMedia(element);
    mediaRef.current?.close();
    mediaRef.current = undefined;
    remoteRef.current = undefined;
  }, [element]);

  const dropAhead = useCallback((keep?: string): void => {
    const ahead = aheadRef.current;

    if (!ahead || ahead.id === keep) return;

    ahead.controller.abort();
    ahead.media?.then((media) => media.close()).catch(() => {
  // empty
});
    aheadRef.current = undefined;
  }, []);

  const moveTo = useCallback(
    (cursor: number): void => {
      setQueue((now) => ({ ...now, cursor }));
      setAttempt((count) => count + 1);
    },
    []
  );

  const advance = useCallback(
    (byEnding: boolean): void => {
      const now = queueRef.current;

      if (now.manual.length > 0) {
        setQueue(withManualNext(now, 0));
        setAttempt((count) => count + 1);
        return;
      }
      if (byEnding && repeatRef.current === "one") {
        setAttempt((count) => count + 1);
        return;
      }

      const next = now.cursor + 1;

      if (next < now.order.length) {
        if (byEnding && !optionsRef.current.autoplay) {
          setStatus({ phase: "stopped" });
          return;
        }

        moveTo(next);
      } else if (repeatRef.current === "all" && now.order.length > 0) {
        moveTo(0);
      } else {
        const target = targetOf();

        if (!byEnding) {
          if (mediaRef.current) {
            target?.pause();
          } else {
            controllerRef.current?.abort();
            letGo();
          }
        }
        if (target && mediaRef.current) target.currentTime = 0;
        setPosition(0);
        setStatus({ phase: "stopped" });

        const stopped = trackAt(now);

        if (byEnding) {
          forgetLast();
        } else if (stopped && optionsRef.current.rememberLast) {
          keptAtRef.current = 0;
          noteLast(stopped.id, 0, now.context);
        }
      }
    },
    [letGo, moveTo, targetOf]
  );

  useEffect((): (() => void) | undefined => {
    if (!element || !current) return undefined;

    letGo();
    countedRef.current = false;
    keptAtRef.current = 0;
    setPosition(0);
    setDuration(current.duration ?? 0);

    if (resumeRef.current && resumeRef.current.id !== current.id) {
      resumeRef.current = undefined;
    }
    if (!armedRef.current) {
      armedRef.current = true;
      setPosition(resumeRef.current?.position ?? 0);
      setStatus({ phase: "stopped" });
      return undefined;
    }

    const controller = new AbortController();
    const given = givenRef.current;
    let left = false;

    givenRef.current = undefined;
    controllerRef.current = controller;

    const report = (progress: PlayerProgress): void => {
      if (!left && !controller.signal.aborted) {
        setStatus({ phase: "starting", progress });
      }
    };
    const ahead = aheadRef.current;
    const opened =
      ahead && ahead.id === current.id && ahead.media
        ? ahead.media
        : openTrack(current, given, controller.signal, report);

    if (ahead && ahead.id === current.id) aheadRef.current = undefined;
    setStatus({
      phase: "starting",
      progress: { phase: "address" in current.source ? "connecting" : "reading" },
    });

    let target: PlayerTarget = element;
    let unlisten: (() => void) | undefined;
    const onTime = (): void => {
      const at = target.currentTime;

      positionOfRef.current = current.id;
      setPosition(at);
      if (!countedRef.current && (at >= COUNTED_AT_SECONDS || (target.duration > 0 && at >= target.duration - 1))) {
        countedRef.current = true;
        notePlayed(current.id);
      }
      if (optionsRef.current.rememberLast && at - keptAtRef.current >= KEEP_EVERY_SECONDS) {
        keptAtRef.current = at;
        noteLast(current.id, at, queueRef.current.context);
      }
    };
    const onMetadata = (): void => {
      if (Number.isFinite(target.duration) && target.duration > 0) {
        setDuration(target.duration);
        optionsRef.current.onDuration?.(current, target.duration);

        const resume = resumeRef.current;

        resumeRef.current = undefined;
        if (
          resume &&
          resume.position > 0 &&
          resume.position < target.duration - 1
        ) {
          target.currentTime = resume.position;
          setPosition(resume.position);
        }
      }
    };
    const onEnded = (): void => {
      if (optionsRef.current.rememberLast) noteLast(current.id, 0, queueRef.current.context);
      advance(true);
    };
    const keepPlace = (): void => {
      if (
        optionsRef.current.rememberLast &&
        !target.ended &&
        target.currentTime > 0
      ) {
        keptAtRef.current = target.currentTime;
        noteLast(current.id, target.currentTime, queueRef.current.context);
      }
    };
    const onPause = (): void => {
      keepPlace();
      setStatus((now) => (now.phase === "playing" ? { phase: "paused" } : now));
    };
    const onPlay = (): void =>
      setStatus((now) =>
        now.phase === "paused" ||
        now.phase === "starting" ||
        now.phase === "stopped"
          ? { phase: "playing" }
          : now
      );
    const onPlayAsked = (): void =>
      setStatus((now) =>
        now.phase === "paused" || now.phase === "stopped"
          ? { phase: "playing" }
          : now
      );
    const onError = (): void => {
      letGo();
      setStatus({ phase: "failed", text: CANNOT_PLAY_TEXT });
    };
    const listeners: [string, () => void][] = [
      ["loadedmetadata", onMetadata],
      ["durationchange", onMetadata],
      ["timeupdate", onTime],
      ["ended", onEnded],
      ["pause", onPause],
      ["play", onPlayAsked],
      ["playing", onPlay],
      ["error", onError],
    ];
    const heard = new Map(listeners);

    opened
      .then((media) => {
        if (left || controller.signal.aborted) {
          media.close();
          return;
        }

        mediaRef.current = media;
        if (media.remote) {
          const { remote } = media;

          target = remote;
          remoteRef.current = remote;
          remote.muted = element.muted;
          remote.volume = element.volume;
          unlisten = remote.listen(({ name }) => heard.get(name)?.());
          onMetadata();
        } else {
          listeners.forEach(([type, listener]) =>
            element.addEventListener(type, listener)
          );
          element.setAttribute("src", media.src);
        }
        window.addEventListener("pagehide", keepPlace);
        setStatus({ phase: "starting", progress: { phase: "starting" } });
        Promise.resolve(target.play())
          .then(() => setStatus({ phase: "playing" }))
          .catch((error: unknown) => {
            if ((error as Partial<Error> | undefined)?.name === "NotAllowedError") {
              setStatus({ phase: "paused", refused: true });
            }
          });
      })
      .catch((error: unknown) => {
        if (left) return;

        if (error instanceof PlayerError && error.choose) {
          setStatus({ name: error.message, phase: "choose" });
        } else if (controller.signal.aborted || isStop(error, controller.signal)) {
          setStatus({ phase: "stopped" });
        } else {
          setStatus({
            phase: "failed",
            text:
              error instanceof PlayerError
                ? error.message
                : "The song could not be opened.",
            ...(error instanceof PlayerError && error.tooLarge && { tooLarge: true }),
          });
        }
      });

    return () => {
      left = true;
      keepPlace();
      window.removeEventListener("pagehide", keepPlace);
      listeners.forEach(([type, listener]) => element.removeEventListener(type, listener));
      unlisten?.();
      letGo();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advance,   attempt, currentId, currentKey, element, letGo]);

  useEffect(() => {
    if (
      !current ||
      positionOfRef.current !== current.id ||
      duration <= 0 ||
      position < duration * PREFETCH_AT
    ) {
      return;
    }

    const now = queueRef.current;
    const nextTrack =
      now.manual[0] ??
      (now.cursor + 1 < now.order.length
        ? now.tracks[now.order[now.cursor + 1]]
        : repeatRef.current === "all"
          ? now.tracks[now.order[0]]
          : undefined);

    if (!nextTrack || nextTrack.id === current.id || aheadRef.current?.id === nextTrack.id) {
      return;
    }
    if ("path" in nextTrack.source && relativeIn(windowFolder(), nextTrack.source.path) === undefined && !chosenFile(nextTrack.source.path)) {
      return;
    }

    dropAhead();

    const controller = new AbortController();
    const media = openTrack(nextTrack, undefined, controller.signal, () => {
  // empty
});

    aheadRef.current = { controller, id: nextTrack.id, media };
    media.catch(() => {
      if (aheadRef.current?.id === nextTrack.id) aheadRef.current = undefined;
    });
  }, [current, dropAhead, duration, position]);

  useEffect(
    () => () => {
      letGo();
      dropAhead();
      announce();
    },
    [dropAhead, letGo]
  );

  const keysRef = useRef({
    next: (): void => undefined,
    previous: (): void => undefined,
    toggle: (): void => undefined,
  });

  useEffect((): (() => void) | undefined => {
    if (!("mediaSession" in navigator)) return undefined;

    const session = navigator.mediaSession;
    const handlers: [MediaSessionAction, () => void][] = [
      ["nexttrack", () => keysRef.current.next()],
      ["pause", () => keysRef.current.toggle()],
      ["play", () => keysRef.current.toggle()],
      ["previoustrack", () => keysRef.current.previous()],
    ];

    handlers.forEach(([action, handler]) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // empty
      }
    });

    return () => {
      handlers.forEach(([action]) => {
        try {
          // eslint-disable-next-line unicorn/no-null
          session.setActionHandler(action, null);
        } catch {
          // empty
        }
      });
    };
  }, []);

  const play = useCallback(
    (
      tracks: readonly CatalogTrack[],
      index: number,
      context?: PlayContext,
      startAt?: number
    ): void => {
      if (tracks.length === 0 || index < 0 || index >= tracks.length) return;

      armedRef.current = true;
      if (startAt !== undefined) {
        resumeRef.current = { id: tracks[index].id, position: startAt };
      } else if (resumeRef.current?.id !== tracks[index].id) {
        resumeRef.current = undefined;
      }

      const order = shuffle
        ? shuffled(tracks.length, index)
        : tracks.map((_track, at) => at);

      dropAhead();
      setQueue({
        context,
        cursor: shuffle ? 0 : index,
        manual: [],
        order,
        tracks: [...tracks],
      });
      setAttempt((count) => count + 1);
      if (context && context.kind !== "search") {
        noteRecent(
          context.kind === "all" ? "track" : context.kind,
          "id" in context ? context.id : context.kind === "liked" ? "liked" : tracks[index].id
        );
      }
      if (!context || context.kind === "search") noteRecent("track", tracks[index].id);
    },
    [dropAhead, shuffle]
  );

  const toggle = useCallback((): void => {
    const target = targetOf();

    if (!target || !current) return;
    if (status.phase === "playing") {
      target.pause();
    } else if (
      status.phase === "paused" ||
      (status.phase === "stopped" && mediaRef.current)
    ) {
      target.play().catch(noop);
    } else if (status.phase === "stopped" || status.phase === "failed") {
      setAttempt((count) => count + 1);
    }
  }, [current, status.phase, targetOf]);

  const pause = useCallback((): void => targetOf()?.pause(), [targetOf]);
  const resume = useCallback((): void => {
    if (status.phase === "paused") targetOf()?.play().catch(noop);
  }, [status.phase, targetOf]);

  const next = useCallback((): void => advance(false), [advance]);
  const previous = useCallback((): void => {
    const now = queueRef.current;
    const target = targetOf();

    if (target && target.currentTime > RESTART_AFTER_SECONDS) {
      target.currentTime = 0;
      setPosition(0);
      return;
    }
    if (now.cursor > 0) {
      moveTo(now.cursor - 1);
    } else if (target) {
      target.currentTime = 0;
      setPosition(0);
    }
  }, [moveTo, targetOf]);

  keysRef.current = { next, previous, toggle };

  const seek = useCallback(
    (seconds: number): void => {
      const target = targetOf();

      if (!target || !Number.isFinite(seconds)) return;

      const at = Math.max(0, Math.min(seconds, target.duration || seconds));

      target.currentTime = at;
      setPosition(at);
    },
    [targetOf]
  );

  const setVolume = useCallback((value: number): void => {
    setVolumeState(Math.max(0, Math.min(100, Math.round(value))));
    setMuted(false);
  }, []);
  const toggleMute = useCallback((): void => setMuted((now) => !now), []);
  const toggleShuffle = useCallback((): void => {
    setShuffle((now) => {
      const on = !now;

      setQueue((queued) => {
        if (queued.tracks.length === 0) return queued;

        const currentIndex = queued.order[queued.cursor] ?? 0;
        const order = on
          ? shuffled(queued.tracks.length, currentIndex)
          : queued.tracks.map((_track, at) => at);

        return { ...queued, cursor: on ? 0 : currentIndex, order };
      });
      dropAhead();

      return on;
    });
  }, [dropAhead]);
  const cycleRepeat = useCallback((): void => {
    setRepeat((now) => (now === "off" ? "all" : now === "all" ? "one" : "off"));
  }, []);

  const addToQueue = useCallback((track: CatalogTrack): void => {
    setQueue((now) =>
      now.tracks.length === 0
        ? { ...now, context: undefined, cursor: 0, order: [0], tracks: [track] }
        : { ...now, manual: [...now.manual, track] }
    );
    if (queueRef.current.tracks.length === 0) setAttempt((count) => count + 1);
  }, []);
  const removeFromQueue = useCallback((index: number): void => {
    setQueue((now) => {
      if (index < now.manual.length) {
        return { ...now, manual: now.manual.filter((_track, at) => at !== index) };
      }

      const place = now.cursor + 1 + (index - now.manual.length);

      return place < now.order.length
        ? { ...now, order: now.order.filter((_at, at) => at !== place) }
        : now;
    });
    dropAhead();
  }, [dropAhead]);
  const clearQueue = useCallback((): void => {
    setQueue((now) => ({
      ...now,
      manual: [],
      order: now.order.slice(0, now.cursor + 1),
    }));
    dropAhead();
  }, [dropAhead]);

  const stop = useCallback((): void => {
    controllerRef.current?.abort();
    letGo();
    setStatus({ phase: "stopped" });
  }, [letGo]);
  const retry = useCallback((): void => setAttempt((count) => count + 1), []);
  const choose = useCallback((): void => {
    if (!current || !("path" in current.source)) return;

    chooseFile(current.source.path)
      .then((picked) => {
        if (!picked) return;

        givenRef.current = new Uint8Array(picked.bytes);
        setAttempt((count) => count + 1);
      })
      .catch((error: unknown) => {
        setStatus({
          phase: "failed",
          text: `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`,
        });
      });
  }, [current]);
  const file = useCallback((): Blob | undefined => mediaRef.current?.blob, []);
  const prepare = useCallback(
    (
      tracks: readonly CatalogTrack[],
      index: number,
      context?: PlayContext,
      startAt = 0
    ): void => {
      if (tracks.length === 0 || index < 0 || index >= tracks.length) return;

      armedRef.current = false;
      resumeRef.current = { id: tracks[index].id, position: startAt };
      dropAhead();
      setQueue({
        context,
        cursor: index,
        manual: [],
        order: tracks.map((_track, at) => at),
        tracks: [...tracks],
      });
      setAttempt((count) => count + 1);
    },
    [dropAhead]
  );
  const jumpTo = useCallback(
    (index: number): void => {
      const now = queueRef.current;

      if (index < now.manual.length) {
        setQueue(withManualNext(now, index));
        setAttempt((count) => count + 1);
        return;
      }

      const place = now.cursor + 1 + (index - now.manual.length);

      if (place < now.order.length) moveTo(place);
    },
    [moveTo]
  );

  const upcoming = useMemo<QueueItem[]>(
    () => [
      ...queue.manual.map((track) => ({ manual: true, track })),
      ...queue.order
        .slice(queue.cursor + 1)
        .map((index) => ({ track: queue.tracks[index] })),
    ],
    [queue]
  );

  return {
    addToQueue,
    choose,
    clearQueue,
    context: queue.context,
    current,
    cycleRepeat,
    duration,
    file,
    jumpTo,
    muted,
    next,
    pause,
    play,
    position,
    prepare,
    previous,
    removeFromQueue,
    repeat,
    resume,
    retry,
    seek,
    setVolume,
    shuffle,
    status,
    stop,
    toggle,
    toggleMute,
    toggleShuffle,
    upcoming,
    volume,
  };
};

export default usePlayer;
