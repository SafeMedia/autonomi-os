import { backgroundSlot } from "apps/autotube/backgroundSlot";
import {
  type CatalogVideo,
  cleanDuration,
  cleanThumbnail,
  MAX_THUMBNAIL_LENGTH,
} from "apps/autotube/catalog";
import { chosenFile } from "apps/autotube/localFiles";
import { isPlayable, unloadMedia } from "apps/autotube/media";
import { headFormat, type MediaSignature } from "apps/autotube/mediaSignature";
import { type AutonomiFrame, errorCode, os, readFile } from "apps/autotube/os";


export const THUMBNAIL_WIDTH = 320;
export const THUMBNAIL_HEIGHT = 180;
const JPEG_QUALITY = 0.82;
export const FRAME_QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3] as const;
export const MAX_FRAME_LENGTH = 64 * 1024;
export const BLANK_LUMA = 8;
export const FRAME_SHARE = 0.1;
export const AUTONOMI_FRAME_AT = 0.5;
export const FRAME_UNKNOWN_AT = 3;
export const FRAME_RETRY_SECONDS = 2;
export const FRAME_RETRIES = 5;

type Drawable = CanvasImageSource & { height: number; width: number };

type Drawn = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
};

const drawn = (
  source: CanvasImageSource,
  width: number,
  height: number
): Drawn | undefined => {
  if (!(width > 0 && height > 0)) return undefined;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) return undefined;

  canvas.width = THUMBNAIL_WIDTH;
  canvas.height = THUMBNAIL_HEIGHT;

  const scale = Math.max(THUMBNAIL_WIDTH / width, THUMBNAIL_HEIGHT / height);
  const cropWidth = THUMBNAIL_WIDTH / scale;
  const cropHeight = THUMBNAIL_HEIGHT / scale;

  context.drawImage(
    source,
    (width - cropWidth) / 2,
    (height - cropHeight) / 2,
    cropWidth,
    cropHeight,
    0,
    0,
    THUMBNAIL_WIDTH,
    THUMBNAIL_HEIGHT
  );

  return { canvas, context };
};

export const thumbnailOf = (
  source: CanvasImageSource,
  width: number,
  height: number
): string | undefined => {
  const picture = drawn(source, width, height);

  if (!picture) return undefined;

  const url = picture.canvas.toDataURL("image/jpeg", JPEG_QUALITY);

  return url.startsWith("data:image/jpeg;base64,") &&
    url.length < MAX_THUMBNAIL_LENGTH
    ? url
    : undefined;
};

export const videoFrame = (video: HTMLVideoElement): string | undefined =>
  thumbnailOf(video, video.videoWidth, video.videoHeight);

const meanLuma = ({ context }: Drawn): number => {
  const { data } = context.getImageData(
    0,
    0,
    THUMBNAIL_WIDTH,
    THUMBNAIL_HEIGHT
  );
  const pixels = data.length / 4;
  let sum = 0;

  for (let index = 0; index < data.length; index += 4) {
    sum += 299 * data[index] + 587 * data[index + 1] + 114 * data[index + 2];
  }

  return pixels > 0 ? sum / (1000 * pixels) : 0;
};

const smallJpeg = ({ canvas }: Drawn): string | undefined => {
  for (const quality of FRAME_QUALITIES) {
    const url = canvas.toDataURL("image/jpeg", quality);

    if (!url.startsWith("data:image/jpeg;base64,")) return undefined;
    if (url.length < MAX_FRAME_LENGTH) return cleanThumbnail(url);
  }

  return undefined;
};

export type TakenFrame =
  | { state: "blank" }
  | { state: "none" }
  | { state: "taken"; url: string };

const takenFrom = (
  source: CanvasImageSource,
  width: number,
  height: number
): TakenFrame => {
  try {
    const frame = drawn(source, width, height);

    if (!frame) return { state: "none" };
    if (meanLuma(frame) < BLANK_LUMA) return { state: "blank" };

    const url = smallJpeg(frame);

    return url ? { state: "taken", url } : { state: "none" };
  } catch {
    return { state: "none" };
  }
};

export const takeFrame = (video: HTMLVideoElement): TakenFrame =>
  takenFrom(video, video.videoWidth, video.videoHeight);

export type CapturedFrame = { duration?: number; url: string };

export class FrameBusyError extends Error {
  public constructor() {
    super("The OS is reading as much for AutoTube as it may");
    this.name = "FrameBusyError";
  }
}

type OpenedVideo = { close: () => void; src: string };

const isVideo = (format?: MediaSignature): format is MediaSignature =>
  format?.kind === "video" && isPlayable(format);

const openedFrom = (bytes: Uint8Array): OpenedVideo | undefined => {
  const format = headFormat(bytes, bytes.length);

  if (!isVideo(format)) return undefined;

  const src = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: format.browserType })
  );

  return { close: () => URL.revokeObjectURL(src), src };
};

const openForFrame = async (
  path: string,
  signal: AbortSignal
): Promise<OpenedVideo | undefined> => {
  const handle = chosenFile(path);

  if (handle === undefined) return undefined;

  let bytes: Uint8Array;

  try {
    bytes = await readFile(handle);
  } catch {
    bytes = new Uint8Array();
  }

  if (signal.aborted) throw signal.reason as Error;

  return bytes.length > 0 ? openedFrom(bytes) : undefined;
};

export const frameFromPicture = async ({
  bytes,
  contentType,
}: {
  bytes: ArrayBuffer | Uint8Array;
  contentType: string;
}): Promise<TakenFrame> => {
  try {
    const drawable: Drawable & { close?: () => void } = await createImageBitmap(
      new Blob([bytes as BlobPart], { type: contentType })
    );

    try {
      return takenFrom(drawable, drawable.width, drawable.height);
    } finally {
      drawable.close?.();
    }
  } catch {
    return { state: "none" };
  }
};

const thumbnailOfFrame = async (
  frame: AutonomiFrame
): Promise<string | undefined> => {
  const taken = await frameFromPicture(frame);

  return taken.state === "taken" ? taken.url : undefined;
};

const autonomiFrame = async (
  address: string,
  signal: AbortSignal
): Promise<CapturedFrame | undefined> => {
  const release = await backgroundSlot("frame", signal);
  let frame: AutonomiFrame;

  try {
    frame = await os().autonomi.frame(address, {
      at: AUTONOMI_FRAME_AT,
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw signal.reason as Error;
    if (errorCode(error) === "busy") throw new FrameBusyError();

    return undefined;
  } finally {
    release();
  }

  if (signal.aborted) throw signal.reason as Error;

  const url = await thumbnailOfFrame(frame);
  const duration =
    Number.isFinite(frame.duration) && frame.duration > 0
      ? cleanDuration(Math.round(frame.duration * 10) / 10)
      : undefined;

  if (!url) return undefined;

  return duration === undefined ? { url } : { duration, url };
};

const nextEvent = (
  element: HTMLVideoElement,
  types: readonly string[],
  signal: AbortSignal
): Promise<string> =>
  new Promise<string>((resolve, reject) => {
    const removers: (() => void)[] = [];
    const stop = (): void => removers.forEach((remove) => remove());
    const listen = (
      target: EventTarget,
      type: string,
      listener: () => void
    ): void => {
      target.addEventListener(type, listener);
      removers.push(() => target.removeEventListener(type, listener));
    };

    if (signal.aborted) {
      reject(signal.reason as Error);
      return;
    }

    types.forEach((type) =>
      listen(element, type, () => {
        stop();
        resolve(type);
      })
    );
    listen(signal, "abort", () => {
      stop();
      reject(signal.reason as Error);
    });
  });

export const captureVideoFrame = async (
  { source }: Pick<CatalogVideo, "source">,
  { element, signal }: { element?: HTMLVideoElement; signal: AbortSignal }
): Promise<CapturedFrame | undefined> => {
  if ("address" in source) return autonomiFrame(source.address, signal);

  const opened = await openForFrame(source.path, signal);

  if (!opened) return undefined;

  const player = element ?? document.createElement("video");

  try {
    Object.assign(player, { muted: true, preload: "metadata" });
    player.setAttribute("playsinline", "");
    player.setAttribute("src", opened.src);

    if (
      (await nextEvent(player, ["loadedmetadata", "error"], signal)) !==
      "loadedmetadata"
    ) {
      return undefined;
    }

    const known = Number.isFinite(player.duration) && player.duration > 0;
    const duration = known
      ? cleanDuration(Math.round(player.duration * 10) / 10)
      : undefined;
    let at = known ? player.duration * FRAME_SHARE : FRAME_UNKNOWN_AT;

    for (let tries = 0; tries <= FRAME_RETRIES; tries += 1) {
      Object.assign(player, { currentTime: at });

      // eslint-disable-next-line no-await-in-loop
      const seeked = await nextEvent(player, ["seeked", "error"], signal);

      if (seeked !== "seeked") return undefined;

      const taken = takeFrame(player);

      if (taken.state === "taken") {
        return duration === undefined
          ? { url: taken.url }
          : { duration, url: taken.url };
      }
      if (taken.state === "none") return undefined;

      at += FRAME_RETRY_SECONDS;
    }

    return undefined;
  } finally {
    unloadMedia(player);
    opened.close();
  }
};

export const pictureThumbnail = async (
  picture: Blob
): Promise<string | undefined> => {
  try {
    const drawable: Drawable & { close?: () => void } =
      await createImageBitmap(picture);

    try {
      return thumbnailOf(drawable, drawable.width, drawable.height);
    } finally {
      drawable.close?.();
    }
  } catch {
    return undefined;
  }
};
