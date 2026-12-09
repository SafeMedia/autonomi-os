import { frameFromPicture, type TakenFrame } from "apps/autotube/frames";
import {
  type MediaEvent,
  type MediaRect,
  type MediaState,
  type OsMedia,
} from "apps/autotube/os";


export const FOLLOW_EVERY_MS = 500;
export const FRAME_PICTURE_WIDTH = 640;

const noop = (): void => undefined;

const round = (value: number): number => Math.round(value * 100) / 100;

export const rectOf = (element: Element): MediaRect => {
  const { height, left, top, width } = element.getBoundingClientRect();

  return {
    height: round(height),
    width: round(width),
    x: round(left),
    y: round(top),
  };
};

const CLIP_SLACK = 1;

const inView = (element: Element): boolean => {
  const { bottom, left, right, top } = element.getBoundingClientRect();

  for (let box = element.parentElement; box; box = box.parentElement) {
    const { overflowX, overflowY } = window.getComputedStyle(box);

    if (overflowX !== "visible" || overflowY !== "visible") {
      const clip = box.getBoundingClientRect();

      if (
        top < clip.top - CLIP_SLACK ||
        left < clip.left - CLIP_SLACK ||
        bottom > clip.bottom + CLIP_SLACK ||
        right > clip.right + CLIP_SLACK
      ) {
        return false;
      }
    }
  }

  return true;
};

const samePlace = (one: MediaRect | null, other: MediaRect | null): boolean =>
  one === other ||
  (one !== null &&
    other !== null &&
    one.x === other.x &&
    one.y === other.y &&
    one.width === other.width &&
    one.height === other.height);

const INITIAL_STATE: MediaState = {
  buffered: 0,
  currentTime: 0,
  duration: Number.NaN,
  ended: false,
  fullscreen: false,
  muted: false,
  paused: true,
  rate: 1,
  videoHeight: 0,
  videoWidth: 0,
  volume: 1,
};

const notAllowed = (): Error =>
  Object.assign(
    new Error("The browser plays it after a click on its controls"),
    { name: "NotAllowedError" }
  );

export class RemoteMedia {
  public readonly media: OsMedia;

  private state: MediaState = INITIAL_STATE;

  private closed = false;

  private placed?: MediaRect | null;

  private stopFollowing: () => void = noop;

  public constructor(media: OsMedia) {
    this.media = media;
  }

  public get currentTime(): number {
    return this.state.currentTime;
  }

  public set currentTime(time: number) {
    const to = Math.max(0, Number.isFinite(time) ? time : 0);

    this.state = { ...this.state, currentTime: to };
    this.media.seek(to).catch(noop);
  }

  public get duration(): number {
    return this.state.duration;
  }

  public get ended(): boolean {
    return this.state.ended;
  }

  public get fullscreen(): boolean {
    return this.state.fullscreen;
  }

  public get muted(): boolean {
    return this.state.muted;
  }

  public set muted(muted: boolean) {
    this.state = { ...this.state, muted };
    this.media.set({ muted }).catch(noop);
  }

  public async setMuted(muted: boolean): Promise<void> {
    this.state = { ...this.state, muted };
    await this.media.set({ muted });
  }

  public get paused(): boolean {
    return this.state.paused;
  }

  public get videoHeight(): number {
    return this.state.videoHeight;
  }

  public get videoWidth(): number {
    return this.state.videoWidth;
  }

  public get volume(): number {
    return this.state.volume;
  }

  public set volume(volume: number) {
    const to = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));

    this.state = { ...this.state, volume: to };
    this.media.set({ volume: to }).catch(noop);
  }

  public play(): Promise<void> {
    return this.media.play().then(({ playing }) => {
      if (!playing) throw notAllowed();

      this.state = { ...this.state, paused: false };
    });
  }

  public pause(): void {
    this.state = { ...this.state, paused: true };
    this.media.pause().catch(noop);
  }

  public async requestFullscreen(): Promise<void> {
    const { fullscreen } = await this.media.fullscreen(true);

    this.state = { ...this.state, fullscreen };
  }

  public async exitFullscreen(): Promise<void> {
    const { fullscreen } = await this.media.fullscreen(false);

    this.state = { ...this.state, fullscreen };
  }

  public async frame(): Promise<TakenFrame> {
    try {
      return await frameFromPicture(
        await this.media.frame({ maxWidth: FRAME_PICTURE_WIDTH })
      );
    } catch {
      return { state: "none" };
    }
  }

  public listen(handler: (event: MediaEvent) => void): () => void {
    return this.media.on((event) => {
      this.state = event.state;
      handler(event);
    });
  }

  public follow(element: Element): void {
    this.stopFollowing();

    const update = (): void => {
      if (this.closed) return;

      // eslint-disable-next-line unicorn/no-null
      const rect = inView(element) ? rectOf(element) : null;

      if (this.placed !== undefined && samePlace(this.placed, rect)) return;

      this.placed = rect;
      this.media.place(rect).catch(noop);
    };
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(update)
        : undefined;
    const timer = window.setInterval(update, FOLLOW_EVERY_MS);

    observer?.observe(element);
    observer?.observe(document.documentElement);
    document.addEventListener("scroll", update, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", update);
    update();

    this.stopFollowing = () => {
      observer?.disconnect();
      window.clearInterval(timer);
      document.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      this.stopFollowing = noop;
      this.placed = undefined;
    };
  }

  public hide(): void {
    this.stopFollowing();
    // eslint-disable-next-line unicorn/no-null
    if (!this.closed) this.media.place(null).catch(noop);
  }

  public close(): void {
    if (this.closed) return;

    this.closed = true;
    this.stopFollowing();
    this.media.close().catch(noop);
  }
}
