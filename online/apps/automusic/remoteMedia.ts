import {
  type MediaEvent,
  type MediaState,
  type OsMedia,
} from "apps/automusic/os";


const noop = (): void => undefined;

const INITIAL_STATE: MediaState = {
  buffered: 0,
  currentTime: 0,
  duration: Number.NaN,
  ended: false,
  muted: false,
  paused: true,
  rate: 1,
  videoHeight: 0,
  videoWidth: 0,
  volume: 1,
};

const notAllowed = (): Error =>
  Object.assign(new Error("The browser plays it after a click"), {
    name: "NotAllowedError",
  });

export class RemoteMedia {
  public readonly media: OsMedia;

  private state: MediaState = INITIAL_STATE;

  private closed = false;

  private readonly handlers = new Set<(event: MediaEvent) => void>();

  private readonly stopHearing: () => void;

  public constructor(media: OsMedia) {
    this.media = media;
    this.stopHearing = media.on((event) => {
      this.state = event.state;
      this.handlers.forEach((handler) => handler(event));
    });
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

  public get muted(): boolean {
    return this.state.muted;
  }

  public set muted(muted: boolean) {
    this.state = { ...this.state, muted };
    this.media.set({ muted }).catch(noop);
  }

  public get paused(): boolean {
    return this.state.paused;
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

  public listen(handler: (event: MediaEvent) => void): () => void {
    this.handlers.add(handler);

    return () => this.handlers.delete(handler);
  }

  public close(): void {
    if (this.closed) return;

    this.closed = true;
    this.stopHearing();
    this.handlers.clear();
    this.media.close().catch(noop);
  }
}
