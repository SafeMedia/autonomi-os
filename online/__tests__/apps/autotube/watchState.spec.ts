import { type CatalogVideo } from "apps/autotube/catalog";
import {
  continueWatching,
  EMPTY_WATCH_STATE,
  loadWatchState,
  MAX_CONTINUE,
  MAX_POSITIONS,
  MAX_WATCHED,
  parseWatchState,
  resumePoint,
  saveWatchState,
  serializeWatchState,
  WATCH_STATE_KEY,
  withPosition,
  withWatched,
} from "apps/autotube/watchState";


const KEY = "address:aa";

const video = (n: number, duration?: number): CatalogVideo => ({
  id: `v-${n}`,
  source: { address: String(n).repeat(64).slice(0, 64) },
  tags: [],
  title: `Video ${n}`,
  ...(duration !== undefined && { duration }),
});

const keyOf = (n: number): string =>
  `address:${String(n).repeat(64).slice(0, 64)}`;

describe("autoTube's watch state", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps a place from 5 s in, and drops it before", () => {
    const kept = withPosition(EMPTY_WATCH_STATE, KEY, 5, 100, 1);

    expect(resumePoint(kept, KEY)).toBe(5);
    expect(
      resumePoint(withPosition(kept, KEY, 4.9, 100, 2), KEY)
    ).toBeUndefined();
  });

  it("drops a place once the video is watched to 95% of its length", () => {
    const kept = withPosition(EMPTY_WATCH_STATE, KEY, 94.9, 100, 1);

    expect(resumePoint(kept, KEY)).toBe(94.9);
    expect(
      resumePoint(withPosition(kept, KEY, 95, 100, 2), KEY)
    ).toBeUndefined();
  });

  it("keeps the most recent places only", () => {
    let state = EMPTY_WATCH_STATE;

    for (let n = 0; n <= MAX_POSITIONS; n += 1) {
      state = withPosition(state, `key-${n}`, 10, undefined, n);
    }

    expect(Object.keys(state.positions)).toHaveLength(MAX_POSITIONS);
    expect(resumePoint(state, "key-0")).toBeUndefined();
    expect(resumePoint(state, `key-${MAX_POSITIONS}`)).toBe(10);
  });

  it("keeps the 50 videos watched last, the latest first, each once", () => {
    let state = EMPTY_WATCH_STATE;

    for (let n = 0; n < MAX_WATCHED + 5; n += 1) {
      state = withWatched(state, `key-${n}`, n);
    }
    state = withWatched(state, "key-10", 100);

    expect(state.watched).toHaveLength(MAX_WATCHED);
    expect(state.watched[0]).toStrictEqual({ at: 100, key: "key-10" });
    expect(state.watched.filter(({ key }) => key === "key-10")).toHaveLength(1);
  });

  it("lists the videos to continue, the most recent first, with how far each was watched", () => {
    let state = withPosition(EMPTY_WATCH_STATE, keyOf(1), 30, 120, 1);

    state = withPosition(state, keyOf(2), 50, undefined, 2);
    state = withPosition(state, keyOf(9), 50, 100, 3);

    expect(
      continueWatching(state, [video(1), video(2, 200)]).map(
        ({ progress, video: { id } }) => [id, progress]
      )
    ).toStrictEqual([
      ["v-2", 0.25],
      ["v-1", 0.25],
    ]);
  });

  it("lists at most 12 videos to continue", () => {
    let state = EMPTY_WATCH_STATE;
    const videos = Array.from({ length: MAX_CONTINUE + 2 }, (_, n) =>
      video(n + 1, 100)
    );

    videos.forEach((_, n) => {
      state = withPosition(state, keyOf(n + 1), 10, 100, n);
    });

    expect(continueWatching(state, videos)).toHaveLength(MAX_CONTINUE);
  });

  it("reads back what it writes, and leaves out entries that are not what they should be", () => {
    const state = withWatched(
      withPosition(EMPTY_WATCH_STATE, KEY, 42, 100, 7),
      KEY,
      8
    );
    const text = JSON.stringify({
      positions: {
        bad: { at: "x", position: 1 },
        [KEY]: { at: 7, duration: 100, position: 42 },
      },
      version: 1,
      watched: [{ at: 8, key: KEY }, { key: 3 }],
    });

    expect(parseWatchState(serializeWatchState(state))).toStrictEqual(state);
    expect(parseWatchState(text)).toStrictEqual(state);
    expect(parseWatchState("{")).toBe(EMPTY_WATCH_STATE);
  });

  it("is kept in the app's own storage, read before each change, as the OS app's state.json was", () => {
    expect(loadWatchState()).toBe(EMPTY_WATCH_STATE);

    window.localStorage.setItem(
      WATCH_STATE_KEY,
      serializeWatchState(withPosition(EMPTY_WATCH_STATE, KEY, 42, 100, 7))
    );

    const kept = saveWatchState((state) => withWatched(state, KEY, 8));

    expect(kept && resumePoint(kept, KEY)).toBe(42);
    expect(loadWatchState()).toStrictEqual(kept);
    expect(
      JSON.parse(window.localStorage.getItem(WATCH_STATE_KEY) ?? "{}")
    ).toMatchObject({ version: 1, watched: [{ at: 8, key: KEY }] });
  });

  it("says so when the app's storage refuses it, and starts afresh from what it cannot read", () => {
    const setItem = jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });

    expect(
      saveWatchState((state) => withWatched(state, KEY, 1))
    ).toBeUndefined();

    setItem.mockRestore();
    window.localStorage.setItem(WATCH_STATE_KEY, "not json");

    expect(loadWatchState()).toBe(EMPTY_WATCH_STATE);
  });
});
