import {
  clearPlayState,
  forgetLast,
  getPlayState,
  loadPlayState,
  MAX_COUNTS,
  MAX_RECENT,
  mostPlayed,
  noteLast,
  notePlayed,
  noteRecent,
  parsePlayState,
  PLAY_STATE_KEY,
  prunePlayState,
} from "apps/automusic/playState";


describe("the play state", () => {
  beforeEach(() => {
    localStorage.clear();
    loadPlayState();
  });

  it("starts empty and keeps what is noted in the app's storage", () => {
    expect(getPlayState()).toStrictEqual({ counts: {}, recent: [] });

    noteRecent("album", "a-1", 1000);
    notePlayed("t-1");
    notePlayed("t-1");
    noteLast("t-1", 42.5, { id: "a-1", kind: "album" }, 2000);

    expect(getPlayState()).toStrictEqual({
      counts: { "t-1": 2 },
      last: {
        at: 2000,
        context: { id: "a-1", kind: "album" },
        position: 42.5,
        trackId: "t-1",
      },
      recent: [{ at: 1000, id: "a-1", kind: "album" }],
    });
    expect(
      parsePlayState(JSON.parse(localStorage.getItem(PLAY_STATE_KEY) ?? "{}"))
    ).toStrictEqual(getPlayState());
  });

  it("puts what was played again at the front, fifty at most", () => {
    for (let index = 0; index < MAX_RECENT + 5; index += 1) {
      noteRecent("track", `t-${index}`, index);
    }
    noteRecent("track", "t-3", 999);

    const { recent } = getPlayState();

    expect(recent).toHaveLength(MAX_RECENT);
    expect(recent[0]).toStrictEqual({ at: 999, id: "t-3", kind: "track" });
    expect(recent.filter(({ id }) => id === "t-3")).toHaveLength(1);
  });

  it("counts plays and drops the least played past the bound", () => {
    for (let index = 0; index < MAX_COUNTS; index += 1) {
      notePlayed(`t-${index}`);
    }
    notePlayed("t-0");
    notePlayed("t-new");

    const { counts } = getPlayState();

    expect(Object.keys(counts)).toHaveLength(MAX_COUNTS);
    expect(counts["t-0"]).toBe(2);
    expect(counts["t-new"]).toBe(1);
    expect(mostPlayed(counts, 1)).toStrictEqual(["t-0"]);
  });

  it("forgets the last song, prunes what is gone, and clears whole", () => {
    noteRecent("playlist", "p-1");
    noteRecent("track", "t-1");
    notePlayed("t-1");
    notePlayed("t-2");
    noteLast("t-2", 3);

    prunePlayState((item) => item.kind !== "playlist", new Set(["t-1"]));
    expect(getPlayState()).toStrictEqual({
      counts: { "t-1": 1 },
      recent: [{ at: expect.any(Number) as number, id: "t-1", kind: "track" }],
    });

    noteLast("t-1", 7);
    forgetLast();
    expect(getPlayState().last).toBeUndefined();

    clearPlayState();
    expect(getPlayState()).toStrictEqual({ counts: {}, recent: [] });
    expect(localStorage.getItem(PLAY_STATE_KEY)).toBeNull();
  });

  it("reads back only what is of the shape", () => {
    expect(
      parsePlayState({
        counts: { "t-1": 3, "t-2": -1, "t-3": "many" },
        last: { position: -1, trackId: "t-1" },
        recent: [
          { at: 1, id: "a", kind: "album" },
          { at: "then", id: "b", kind: "album" },
          { at: 2, id: "c", kind: "film" },
        ],
      })
    ).toStrictEqual({
      counts: { "t-1": 3 },
      recent: [{ at: 1, id: "a", kind: "album" }],
    });
    expect(parsePlayState("nope")).toStrictEqual({ counts: {}, recent: [] });
  });
});
