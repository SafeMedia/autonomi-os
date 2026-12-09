import {
  type Catalog,
  type CatalogVideo,
  type SavedCatalog,
} from "apps/autotube/catalog";
import { FRAME_TIMEOUT_MS, FrameMaker } from "apps/autotube/frameMaker";
import { type captureVideoFrame, FrameBusyError } from "apps/autotube/frames";
import { type Learned } from "apps/autotube/held";


const FRAME = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD";

const videoOf = (fields: Partial<CatalogVideo> = {}): CatalogVideo => ({
  id: "v-1",
  source: { address: "1".repeat(64) },
  tags: [],
  title: "One",
  ...fields,
});

type Reading = {
  reject: (error: unknown) => void;
  resolve: (frame?: { duration?: number; url: string }) => void;
  signal: AbortSignal;
};

const readings: Reading[] = [];
const capture = jest.fn<
  ReturnType<typeof captureVideoFrame>,
  Parameters<typeof captureVideoFrame>
>(
  (_video, { signal }) =>
    new Promise((resolve, reject) => {
      readings.push({ reject, resolve, signal });
      signal.addEventListener("abort", () => reject(signal.reason as Error), {
        once: true,
      });
    })
);

const makerOf = (
  videos: CatalogVideo[],
  keepApart?: (key: string, learned: Learned) => boolean
): {
  edit: (changeOf: (current: Catalog) => Catalog) => void;
  frames: FrameMaker;
  writes: Catalog[];
} => {
  let catalog: Catalog = { playlists: [], version: 1, videos };
  const writes: Catalog[] = [];
  const change = (
    changeOf: (current: Catalog) => Catalog
  ): Promise<SavedCatalog> => {
    catalog = changeOf(catalog);
    writes.push(catalog);

    return Promise.resolve({ catalog, state: "saved" });
  };

  return {
    edit: (changeOf) => {
      catalog = changeOf(catalog);
    },
    frames: new FrameMaker({
      allowed: () => true,
      capture,
      catalog: () => ({ catalog, change, keepApart }),
    }),
    writes,
  };
};

const settle = async (): Promise<void> => {
  for (let round = 0; round < 5; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
};

describe("autoTube's frame maker in its pack", () => {
  beforeEach(() => {
    readings.length = 0;
    capture.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("gives up a frame that takes as long as AutoTube lets one take (its wait for the slot included), as one that could not be read: not read again while the window is open", async () => {
    jest.useFakeTimers();

    const video = videoOf();
    const { frames } = makerOf([video]);

    frames.want(video);
    jest.advanceTimersByTime(FRAME_TIMEOUT_MS - 1);

    const before = readings[0].signal.aborted;

    jest.advanceTimersByTime(1);
    await settle();
    frames.want(video);

    expect([FRAME_TIMEOUT_MS, before]).toStrictEqual([600_000, false]);
    expect(frames.hasFailed(video)).toBe(true);
    expect(capture).toHaveBeenCalledTimes(1);
  });

  it("counts no frame stopped (the window closed) as one that could not be read", async () => {
    const video = videoOf();
    const { frames } = makerOf([video]);

    frames.want(video);
    frames.stop();
    await settle();

    expect(readings[0].signal.aborted).toBe(true);
    expect(frames.hasFailed(video)).toBe(false);
  });

  it("counts no frame the OS had no room for as one that could not be read: a batch counts it, and the next asks for it again", async () => {
    const video = videoOf();
    const { frames } = makerOf([video]);
    const made = frames.make([video], { signal: new AbortController().signal });

    await settle();
    readings[0].reject(new FrameBusyError());

    const result = await made;

    frames.want(video);

    expect(result).toStrictEqual({ failed: 1, made: 0, stopped: false });
    expect(frames.hasFailed(video)).toBe(false);
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("writes a frame only into an entry still with no thumbnail, and its length only into one with none", async () => {
    const video = videoOf();
    const timed = videoOf({
      duration: 12.5,
      id: "v-2",
      source: { address: "2".repeat(64) },
    });
    const { frames, writes } = makerOf([video, timed]);

    frames.want(video);
    readings[0].resolve({ duration: 200, url: FRAME });
    await settle();
    frames.want(timed);
    readings[1].resolve({ duration: 99, url: FRAME });
    await settle();

    const [, second] = writes;

    expect(
      second.videos.map(({ duration, thumbnail }) => [thumbnail, duration])
    ).toStrictEqual([
      [FRAME, 200],
      [FRAME, 12.5],
    ]);
  });

  it("keeps a default catalog's video's frame apart, as what is learned of it, and writes nothing: its catalog is read-only", async () => {
    const own = videoOf();
    const free = videoOf({ id: "v-free", source: { address: "f".repeat(64) } });
    const kept: [string, Learned][] = [];
    const { frames, writes } = makerOf([own, free], (key, learned) => {
      if (key !== `address:${"f".repeat(64)}`) return false;

      kept.push([key, learned]);

      return true;
    });

    frames.want(free);
    readings[0].resolve({ duration: 200, url: FRAME });
    await settle();
    frames.want(free);
    frames.want(own);
    readings[1].resolve({ url: FRAME });
    await settle();

    expect(kept).toStrictEqual([
      [`address:${"f".repeat(64)}`, { duration: 200, thumbnail: FRAME }],
    ]);
    expect(capture).toHaveBeenCalledTimes(2);
    expect(writes.map(({ videos }) => videos[0].thumbnail)).toStrictEqual([
      FRAME,
    ]);
  });

  it("leaves an entry given a thumbnail while its frame was read as it is, its length too", async () => {
    const given = "data:image/png;base64,iVBORw0KGgo=";
    const video = videoOf();
    const { edit, frames, writes } = makerOf([video]);

    frames.want(video);
    edit((current) => ({
      ...current,
      videos: current.videos.map((listed) => ({ ...listed, thumbnail: given })),
    }));
    readings[0].resolve({ duration: 200, url: FRAME });
    await settle();

    expect(
      writes.map(({ videos: [{ duration, thumbnail }] }) => [
        thumbnail,
        duration,
      ])
    ).toStrictEqual([[given, undefined]]);
  });
});
