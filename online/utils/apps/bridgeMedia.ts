import {
  AUTONOMI_FRAME_DEFAULT_MAX_WIDTH,
  AUTONOMI_FRAME_MAX_WIDTH,
  AUTONOMI_FRAME_QUALITY,
  type AutonomiVideo,
  type AutonomiVideoProgress,
  isAutonomiVideoError,
  isFrameWidth,
  openAutonomiVideo,
} from "utils/apps/autonomiMedia";
import {
  addressOf,
  readError,
  refuseWhenOff,
  requestIdOf,
} from "utils/apps/bridgeAutonomi";
import {
  bridgeError,
  type BridgeEvent,
  type BridgeMethod,
  isBridgeError,
  type MediaEventName,
  type MediaFrameResult,
  type MediaFullscreenResult,
  type MediaOpenResult,
  type MediaPlayResult,
  type MediaRect,
  type MediaState,
} from "utils/apps/protocol";


export type MediaSurface = {
  askToPlay?: (element: HTMLVideoElement) => void;
  attach: (element: HTMLVideoElement) => void;
  detach: (element: HTMLVideoElement) => void;
};

export type MediaLimits = {
  mediaOpen: number;
};

export type MediaOutcome = { result?: unknown; transfer?: Transferable[] };

export type MediaBridge = {
  handlers: Partial<
    Record<
      BridgeMethod,
      (params: unknown) => MediaOutcome | Promise<MediaOutcome>
    >
  >;
  open: () => number;
};

export type MediaBridgeOptions = {
  identity: string;
  limits: MediaLimits;
  open?: typeof openAutonomiVideo;
  send: (event: BridgeEvent) => void;
  signal: AbortSignal;
  surface?: MediaSurface;
  track: (requestId?: string) => { end: () => void; signal: AbortSignal };
};

export const MEDIA_EVENTS: readonly MediaEventName[] = [
  "durationchange",
  "ended",
  "error",
  "fullscreenchange",
  "loadeddata",
  "loadedmetadata",
  "pause",
  "play",
  "playing",
  "ratechange",
  "seeked",
  "timeupdate",
  "volumechange",
  "waiting",
];
export const MEDIA_RATE_MIN = 0.25;
export const MEDIA_RATE_MAX = 4;
export const MEDIA_RECT_MAX = 32_768;
export const MEDIA_PLAYS_WAITING_MAX = 8;
export const MEDIA_ELEMENT_CLASS = "app-media";
const NO_FRAME_MESSAGE = "The file shows no frame to take a picture of";
const NOT_OPEN_MESSAGE = "no file with that id is open in this window";
const ID_PATTERN = /^m\d{1,9}$/;

type Session = {
  element: HTMLVideoElement;
  id: string;
  plays: number;
  unlisten: () => void;
  video: AutonomiVideo;
};

const appMedia = new Map<string, number>();

const openOf = (identity: string): number => appMedia.get(identity) ?? 0;

const hold = (identity: string, delta: number): void => {
  const count = openOf(identity) + delta;

  if (count > 0) appMedia.set(identity, count);
  else appMedia.delete(identity);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCoordinate = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Math.abs(value) <= MEDIA_RECT_MAX;

const idOf = (params: unknown): string => {
  const id = isRecord(params) ? params.id : params;

  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    throw bridgeError(
      "bad-request",
      "id must be that of a file media.open gave"
    );
  }

  return id;
};

const rectOf = (params: unknown): MediaRect | null => {
  const rect = isRecord(params) ? params.rect : undefined;

  // eslint-disable-next-line unicorn/no-null
  if (rect === null) return null;
  if (!isRecord(rect)) {
    throw bridgeError(
      "bad-request",
      "rect must be { x, y, width, height } in pixels, or null to hide the element"
    );
  }

  const { height, width, x, y } = rect;

  if (
    !isCoordinate(x) ||
    !isCoordinate(y) ||
    !isCoordinate(width) ||
    !isCoordinate(height) ||
    width < 0 ||
    height < 0
  ) {
    throw bridgeError(
      "bad-request",
      `rect needs finite x, y, width and height in pixels, within ${MEDIA_RECT_MAX}, its width and height 0 or more`
    );
  }

  return { height, width, x, y };
};

const timeOf = (params: unknown): number => {
  const time = isRecord(params) ? params.time : undefined;

  if (typeof time !== "number" || !Number.isFinite(time) || time < 0) {
    throw bridgeError(
      "bad-request",
      "time must be a number of seconds, 0 or more"
    );
  }

  return time;
};

const settingsOf = (
  params: unknown
): { muted?: boolean; rate?: number; volume?: number } => {
  const { muted, rate, volume } = isRecord(params) ? params : {};

  if (muted !== undefined && typeof muted !== "boolean") {
    throw bridgeError("bad-request", "muted must be true or false");
  }
  if (
    volume !== undefined &&
    (typeof volume !== "number" ||
      !Number.isFinite(volume) ||
      volume < 0 ||
      volume > 1)
  ) {
    throw bridgeError("bad-request", "volume must be a number from 0 to 1");
  }
  if (
    rate !== undefined &&
    (typeof rate !== "number" ||
      !Number.isFinite(rate) ||
      rate < MEDIA_RATE_MIN ||
      rate > MEDIA_RATE_MAX)
  ) {
    throw bridgeError(
      "bad-request",
      `rate must be a number from ${MEDIA_RATE_MIN} to ${MEDIA_RATE_MAX}`
    );
  }

  return {
    ...(muted !== undefined && { muted }),
    ...(rate !== undefined && { rate }),
    ...(volume !== undefined && { volume }),
  };
};

const frameWidthOf = (params: unknown): number => {
  const { maxWidth = AUTONOMI_FRAME_DEFAULT_MAX_WIDTH } = isRecord(params)
    ? params
    : {};

  if (!isFrameWidth(maxWidth)) {
    throw bridgeError(
      "bad-request",
      `maxWidth must be a whole number of pixels from 1 to ${AUTONOMI_FRAME_MAX_WIDTH}`
    );
  }

  return maxWidth;
};

const bufferedAround = (element: HTMLMediaElement): number => {
  try {
    const { buffered, currentTime } = element;

    for (let index = 0; index < buffered.length; index += 1) {
      if (
        buffered.start(index) <= currentTime &&
        currentTime <= buffered.end(index)
      ) {
        return buffered.end(index);
      }
    }
  } catch {
    // empty
  }

  return 0;
};

export const mediaStateOf = (element: HTMLVideoElement): MediaState => ({
  buffered: bufferedAround(element),
  currentTime: element.currentTime,
  duration: element.duration,
  ended: element.ended,
  ...(element.error && {
    error: { code: element.error.code, message: element.error.message },
  }),
  fullscreen: document.fullscreenElement === element,
  muted: element.muted,
  paused: element.paused,
  rate: element.playbackRate,
  videoHeight: element.videoHeight,
  videoWidth: element.videoWidth,
  volume: element.volume,
});

const fullscreenOf = (params: unknown): boolean | undefined => {
  const on = isRecord(params) ? params.on : undefined;

  if (on !== undefined && typeof on !== "boolean") {
    throw bridgeError(
      "bad-request",
      "on must be true or false, or left out to go the other way"
    );
  }

  return on;
};

const createElement = (): HTMLVideoElement => {
  const element = document.createElement("video");

  element.className = MEDIA_ELEMENT_CLASS;
  element.controls = true;
  element.playsInline = true;
  element.preload = "auto";
  element.setAttribute("playsinline", "");
  element.setAttribute("controlslist", "nodownload noremoteplayback");
  element.style.display = "none";

  return element;
};

const place = (element: HTMLVideoElement, rect: MediaRect | null): void => {
  if (!rect) {
    Object.assign(element.style, { display: "none" });

    return;
  }

  Object.assign(element.style, {
    display: "block",
    height: `${rect.height}px`,
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
  });
};

const jpegOf = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => resolve(blob),
        "image/jpeg",
        AUTONOMI_FRAME_QUALITY
      );
    } catch {
      // eslint-disable-next-line unicorn/no-null
      resolve(null);
    }
  });

const frameOf = async (
  element: HTMLVideoElement,
  maxWidth: number
): Promise<MediaFrameResult> => {
  const { videoHeight, videoWidth } = element;

  if (!(videoWidth > 0 && videoHeight > 0)) {
    throw bridgeError("failed", NO_FRAME_MESSAGE);
  }

  const scale = Math.min(1, maxWidth / Math.max(videoWidth, videoHeight));
  const width = Math.max(1, Math.round(videoWidth * scale));
  const height = Math.max(1, Math.round(videoHeight * scale));
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");

    if (!context) throw bridgeError("failed", NO_FRAME_MESSAGE);

    context.drawImage(element, 0, 0, width, height);

    const jpeg = await jpegOf(canvas);

    if (!jpeg) throw bridgeError("failed", NO_FRAME_MESSAGE);

    return {
      bytes: await jpeg.arrayBuffer(),
      contentType: "image/jpeg",
      height,
      width,
    };
  } catch (error) {
    throw isBridgeError(error)
      ? error
      : bridgeError("failed", NO_FRAME_MESSAGE);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

const openError = (error: unknown): Error => {
  if (isAutonomiVideoError(error)) {
    const { reason, size } = error as { reason?: unknown; size?: unknown };

    return reason === "too-large"
      ? bridgeError(
          "too-large",
          error.message,
          Number.isSafeInteger(size) ? (size as number) : undefined
        )
      : bridgeError("failed", error.message);
  }

  return readError(error);
};

export const createMediaBridge = ({
  identity,
  limits,
  open = openAutonomiVideo,
  send,
  signal,
  surface,
  track,
}: MediaBridgeOptions): MediaBridge => {
  const sessions = new Map<string, Session>();
  let nextId = 1;

  const surfaceOrThrow = (): MediaSurface => {
    if (!surface) {
      throw bridgeError(
        "unsupported",
        "the OS cannot play files for this app here"
      );
    }

    return surface;
  };

  const sessionOf = (params: unknown): Session => {
    const session = sessions.get(idOf(params));

    if (!session) throw bridgeError("not-found", NOT_OPEN_MESSAGE);

    return session;
  };

  const askToPlay = (session: Session): void => {
    if (sessions.get(session.id) !== session) return;

    try {
      surface?.askToPlay?.(session.element);
    } catch {
      // empty
    }
  };

  const close = (session: Session): void => {
    if (!sessions.delete(session.id)) return;

    session.unlisten();

    if (document.fullscreenElement === session.element) {
      document.exitFullscreen().catch(() => {
        // empty
      });
    }

    try {
      session.element.pause();
      session.element.removeAttribute("src");
      session.element.load();
    } catch {
      // empty
    }

    try {
      surface?.detach(session.element);
    } catch {
      // empty
    }

    try {
      session.video.close();
    } catch {
      // empty
    }

    hold(identity, -1);
  };

  const start = (video: AutonomiVideo, shown: MediaSurface): Session => {
    const id = `m${nextId}`;
    const element = createElement();

    nextId += 1;

    const listeners = MEDIA_EVENTS.map((name) => {
      const listener = (): void =>
        send({ id, name, state: mediaStateOf(element), type: "media.event" });

      element.addEventListener(name, listener);

      return () => element.removeEventListener(name, listener);
    });
    const session: Session = {
      element,
      id,
      plays: 0,
      unlisten: () => listeners.forEach((off) => off()),
      video,
    };

    sessions.set(id, session);
    shown.attach(element);
    element.src = video.src;

    return session;
  };

  signal.addEventListener(
    "abort",
    () => {
      [...sessions.values()].forEach(close);
    },
    { once: true }
  );

  return {
    handlers: {
      "media.close": (params) => {
        close(sessionOf(params));

        return { result: { ok: true } };
      },
      "media.frame": async (params) => {
        const { element } = sessionOf(params);
        const result = await frameOf(element, frameWidthOf(params));

        return { result, transfer: [result.bytes] };
      },
      "media.fullscreen": async (params) => {
        const { element } = sessionOf(params);
        const shown = (): boolean => document.fullscreenElement === element;
        const on = fullscreenOf(params) ?? !shown();

        try {
          if (on && !shown()) await element.requestFullscreen();
          else if (!on && shown()) await document.exitFullscreen();
        } catch {
          // empty
        }

        const result: MediaFullscreenResult = { fullscreen: shown() };

        return { result };
      },
      "media.open": async (params) => {
        refuseWhenOff();

        const address = addressOf(params);
        const requestId = requestIdOf(params);
        const shown = surfaceOrThrow();

        if (openOf(identity) >= limits.mediaOpen) {
          throw bridgeError(
            "busy",
            `an app may have at most ${limits.mediaOpen} files from the Autonomi network open for playing at a time`
          );
        }

        const request = track(requestId);
        const onProgress = (progress: AutonomiVideoProgress): void => {
          if (requestId === undefined) return;

          if (progress.phase === "downloading") {
            send({
              loaded: progress.loaded,
              phase: "downloading",
              requestId,
              total: progress.total,
              type: "autonomi.progress",
            });
          } else if (
            progress.phase === "connecting" ||
            progress.phase === "locating"
          ) {
            send({
              phase: progress.phase,
              requestId,
              type: "autonomi.progress",
            });
          }
        };

        hold(identity, 1);

        try {
          const video = await open(address, {
            onProgress,
            signal: request.signal,
          });
          const session = start(video, shown);
          const result: MediaOpenResult = {
            id: session.id,
            kind: video.mime.startsWith("audio/") ? "audio" : "video",
            mime: video.mime,
            size: video.size,
            streamed: video.streamed,
          };

          return { result };
        } catch (error) {
          hold(identity, -1);

          throw openError(error);
        } finally {
          request.end();
        }
      },
      "media.pause": (params) => {
        sessionOf(params).element.pause();

        return { result: { ok: true } };
      },
      "media.place": (params) => {
        place(sessionOf(params).element, rectOf(params));

        return { result: { ok: true } };
      },
      "media.play": async (params) => {
        const session = sessionOf(params);
        let playing = true;

        if (session.plays >= MEDIA_PLAYS_WAITING_MAX) {
          throw bridgeError(
            "busy",
            `a file may have at most ${MEDIA_PLAYS_WAITING_MAX} plays waiting for its first bytes`
          );
        }

        session.plays += 1;

        try {
          await session.element.play();
        } catch (error) {
          playing = false;
          if (
            (error as Partial<Error> | undefined)?.name === "NotAllowedError"
          ) {
            askToPlay(session);
          }
        } finally {
          session.plays -= 1;
        }

        const result: MediaPlayResult = { playing };

        return { result };
      },
      "media.seek": (params) => {
        const { element } = sessionOf(params);

        element.currentTime = timeOf(params);

        return { result: { ok: true } };
      },
      "media.set": (params) => {
        const session = sessionOf(params);
        const { element } = session;
        const { muted, rate, volume } = settingsOf(params);
        const wasPlaying = !element.paused;

        if (muted !== undefined) element.muted = muted;
        if (volume !== undefined) element.volume = volume;
        if (rate !== undefined) element.playbackRate = rate;
        if (muted === false && wasPlaying && element.paused) askToPlay(session);

        return { result: { ok: true } };
      },
      "media.state": (params) => ({
        result: mediaStateOf(sessionOf(params).element),
      }),
    },
    open: () => sessions.size,
  };
};
