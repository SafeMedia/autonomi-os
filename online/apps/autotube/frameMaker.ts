import {
  type CatalogVideo,
  sourceKey,
  updateVideos,
} from "apps/autotube/catalog";
import {
  type CapturedFrame,
  captureVideoFrame,
  FrameBusyError,
} from "apps/autotube/frames";
import { type Learned } from "apps/autotube/held";
import { type CatalogHandle } from "apps/autotube/useCatalog";


export const FRAMES_PER_OPEN = 12;
export const FRAME_TIMEOUT_MS = 10 * 60_000;

const STOPPED = new Error("Stopped");
const TIMED_OUT = new Error("Timed out");

const NOTHING = (): void => {
  // empty
};

const withFrame = (
  listed: CatalogVideo,
  { duration, url }: CapturedFrame
): CatalogVideo =>
  listed.thumbnail === undefined
    ? {
        ...listed,
        ...(listed.duration === undefined &&
          duration !== undefined && { duration }),
        thumbnail: url,
      }
    : listed;

export type FrameMakerOptions = {
  allowed: () => boolean;
  capture?: typeof captureVideoFrame;
  catalog: () => Pick<CatalogHandle, "catalog" | "change"> & {
    keepApart?: (key: string, learned: Learned) => boolean;
  };
};

export type FramesMade = { failed: number; made: number; stopped: boolean };

type Outcome = "busy" | "failed" | "made" | "stopped";

export class FrameMaker {
  private readonly asks = new Map<string, number>();

  private batching = false;

  private current?: Promise<Outcome>;

  private readonly failed = new Set<string>();

  private readonly made = new Set<string>();

  private readonly options: FrameMakerOptions;

  private running?: { auto: boolean; controller: AbortController; key: string };

  private started = 0;

  public constructor(options: FrameMakerOptions) {
    this.options = options;
  }

  public allowedChanged(): void {
    if (!this.options.allowed() && this.running?.auto) {
      this.running.controller.abort(STOPPED);
    }
    this.pump();
  }

  public hasFailed(video: CatalogVideo): boolean {
    return this.failed.has(sourceKey(video.source));
  }

  public async make(
    videos: readonly CatalogVideo[],
    {
      onProgress,
      signal,
    }: { onProgress?: (done: number) => void; signal: AbortSignal }
  ): Promise<FramesMade> {
    const result: FramesMade = { failed: 0, made: 0, stopped: false };

    this.batching = true;
    if (this.running?.auto) this.running.controller.abort(STOPPED);

    try {
      for (const video of videos) {
        // eslint-disable-next-line no-await-in-loop
        await this.current;

        if (signal.aborted) {
          result.stopped = true;
          break;
        }

        // eslint-disable-next-line no-await-in-loop
        const outcome = await this.run(video, false, signal);

        if (outcome === "stopped") {
          result.stopped = true;
          break;
        }

        result[outcome === "made" ? "made" : "failed"] += 1;
        onProgress?.(result.made + result.failed);
      }
    } finally {
      this.batching = false;
      this.pump();
    }

    return result;
  }

  public reset(): void {
    this.running?.controller.abort(STOPPED);
    this.started = 0;
    this.made.clear();
    this.pump();
  }

  public stop(): void {
    this.running?.controller.abort(STOPPED);
  }

  public want(video: CatalogVideo): () => void {
    const key = sourceKey(video.source);

    if (
      video.thumbnail !== undefined ||
      this.failed.has(key) ||
      this.made.has(key)
    ) {
      return NOTHING;
    }

    this.asks.set(key, (this.asks.get(key) ?? 0) + 1);
    this.pump();

    let withdrawn = false;

    return () => {
      if (withdrawn) return;

      withdrawn = true;

      const left = (this.asks.get(key) ?? 0) - 1;

      if (left > 0) {
        this.asks.set(key, left);
      } else {
        this.asks.delete(key);
      }
    };
  }

  private async capture(
    video: CatalogVideo,
    controller: AbortController
  ): Promise<Outcome> {
    const key = sourceKey(video.source);
    const { change, keepApart } = this.options.catalog();
    const capture = this.options.capture ?? captureVideoFrame;

    try {
      const frame = await capture(video, { signal: controller.signal });

      if (controller.signal.aborted) throw controller.signal.reason as Error;
      if (!frame) {
        this.failed.add(key);
        return "failed";
      }

      if (
        keepApart?.(key, { duration: frame.duration, thumbnail: frame.url })
      ) {
        this.made.add(key);
        return "made";
      }

      const saved = await change((current) =>
        updateVideos(current, key, (listed) => withFrame(listed, frame))
      );

      if ("problem" in saved) {
        this.failed.add(key);
        return "failed";
      }

      this.made.add(key);

      return "made";
    } catch (error) {
      if (controller.signal.reason === STOPPED) return "stopped";
      if (error instanceof FrameBusyError) return "busy";

      this.failed.add(key);

      return "failed";
    }
  }

  private pump(): void {
    if (this.running || this.batching || !this.options.allowed()) return;

    for (const key of this.asks.keys()) {
      if (this.started >= FRAMES_PER_OPEN) return;

      const listed = this.options
        .catalog()
        .catalog?.videos.find((video) => sourceKey(video.source) === key);

      if (
        !listed ||
        listed.thumbnail !== undefined ||
        this.failed.has(key) ||
        this.made.has(key)
      ) {
        this.asks.delete(key);
      } else {
        this.started += 1;
        this.run(listed, true).then((outcome) => {
          if (outcome !== "stopped") this.asks.delete(key);
          this.pump();
        });
        return;
      }
    }
  }

  private run(
    video: CatalogVideo,
    auto: boolean,
    signal?: AbortSignal
  ): Promise<Outcome> {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(TIMED_OUT),
      FRAME_TIMEOUT_MS
    );
    const onStop = (): void => controller.abort(STOPPED);
    const running = {
      auto,
      controller,
      key: sourceKey(video.source),
    };

    signal?.addEventListener("abort", onStop, { once: true });
    this.running = running;
    this.current = this.capture(video, controller).finally(() => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onStop);
      if (this.running === running) this.running = undefined;
    });

    return this.current;
  }
}
