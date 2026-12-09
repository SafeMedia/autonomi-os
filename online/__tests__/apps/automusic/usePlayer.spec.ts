import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/automusic/fakeOs";
import { type CatalogTrack } from "apps/automusic/catalog";
import {
  type AutonomiOptions,
  type MediaEvent,
  type MediaState,
  type OsMedia,
} from "apps/automusic/os";
import {
  clearPlayState,
  getPlayState,
  type PlayContext,
} from "apps/automusic/playState";
import usePlayer, {
  MEDIA_BUSY_TEXT,
  notSongByOsText,
  type Player,
  type PlayerOptions,
} from "apps/automusic/usePlayer";


// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

class FakeAudio extends EventTarget {
  public static instances: FakeAudio[] = [];

  public currentTime = 0;

  public duration = Number.NaN;

  public muted = false;

  public paused = true;

  public src = "";

  public volume = 1;

  public constructor() {
    super();
    FakeAudio.instances.push(this);
  }

  public end(): void {
    this.dispatchEvent(new Event("ended"));
  }

  public load(): void {
    this.duration = Number.NaN;
  }

  public pause(): void {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }

  public play(): Promise<void> {
    this.paused = false;
    queueMicrotask(() => this.dispatchEvent(new Event("play")));

    return Promise.resolve();
  }

  public removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }

  public setAttribute(name: string, value: string): void {
    if (name !== "src") return;

    this.src = value;
    queueMicrotask(() => {
      this.duration = 100;
      this.dispatchEvent(new Event("loadedmetadata"));
    });
  }
}

const ALBUM: PlayContext = { id: "a-album", kind: "album" };
const addressOf = (n: number): string => n.toString(16).padStart(64, "0");
const track = (n: number): CatalogTrack => ({
  album: "The album",
  artist: "The band",
  id: `t-${n}`,
  source: { address: addressOf(n) },
  title: `Song ${n}`,
});
const TRACKS = [track(1), track(2), track(3)];
const MP3 = new Uint8Array([
  0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

let player: Player;
let container: HTMLDivElement;
let root: Root | undefined;
let fake: FakeOs;
let options: PlayerOptions;
const realAudio = globalThis.Audio;
const realUrls = {
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
};
const revoked: string[] = [];

const Harness = (): React.JSX.Element => {
  const value = usePlayer(options);

  useEffect(() => {
    player = value;
  });

  return createElement("span", { hidden: true });
};

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const mount = async (): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(createElement(Harness));
  });
  await settle();
};

const audio = (): FakeAudio => {
  const [element] = FakeAudio.instances;

  if (!element) throw new Error("No sound element");

  return element;
};

const downloadsAnswer = (): void => {
  fake.autonomi.download.mockImplementation(
    (_address, downloadOptions) =>
      new Promise((resolve, reject) => {
        downloadOptions?.signal?.addEventListener("abort", () =>
          reject(osError("cancelled", "The download was cancelled"))
        );
        setTimeout(
          () =>
            resolve({
              bytes: new Uint8Array(MP3).buffer,
              contentType: "audio/mpeg",
              size: MP3.length,
            }),
          0
        );
      })
  );
};

const downloadedAddresses = (): string[] =>
  fake.autonomi.download.mock.calls.map(([address]) => address);
const openedAddresses = (): string[] =>
  fake.media.open.mock.calls.map(([address]) => address);
const ok = (): Promise<{ ok: true }> => Promise.resolve({ ok: true });

const upcomingIds = (): string[] =>
  player.upcoming.map(({ track: next }) => next.id);

describe("the player of AutoMusic", () => {
  beforeEach(() => {
    fake = installFakeOs();
    downloadsAnswer();
    FakeAudio.instances = [];
    globalThis.Audio = FakeAudio as unknown as typeof Audio;
    Object.assign(URL, {
      createObjectURL: () => "blob:fake",
      revokeObjectURL: (url: string) => revoked.push(url),
    });
    options = { autoplay: true, rememberLast: true, volume: 80 };
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container.remove();
    removeFakeOs();
    clearPlayState();
    localStorage.clear();
    globalThis.Audio = realAudio;
    Object.assign(URL, realUrls);
  });

  it("plays a list from one of its songs, downloaded through the OS, and notes what was played", async () => {
    await mount();
    act(() => player.play(TRACKS, 1, ALBUM));
    await settle();

    expect(player.current?.id).toBe("t-2");
    expect(player.status.phase).toBe("playing");
    expect(downloadedAddresses()).toStrictEqual([addressOf(2)]);
    expect(upcomingIds()).toStrictEqual(["t-3"]);
    expect(getPlayState().recent[0]).toMatchObject({
      id: "a-album",
      kind: "album",
    });
  });

  it("goes to the next and the previous song; Previous restarts one played past three seconds", async () => {
    await mount();
    act(() => player.play(TRACKS, 1, ALBUM));
    await settle();
    act(() => player.next());
    await settle();

    expect(player.current?.id).toBe("t-3");

    act(() => player.previous());
    await settle();

    expect(player.current?.id).toBe("t-2");

    audio().currentTime = 10;
    act(() => player.previous());
    await settle();

    expect(player.current?.id).toBe("t-2");
    expect(audio().currentTime).toBe(0);
  });

  it("queues songs by hand before the rest, plays them next, removes and clears them", async () => {
    await mount();
    act(() => player.play(TRACKS, 0, ALBUM));
    await settle();
    act(() => player.addToQueue(TRACKS[2]));

    expect(upcomingIds()).toStrictEqual(["t-3", "t-2", "t-3"]);
    expect(player.upcoming[0].manual).toBe(true);

    act(() => player.next());
    await settle();

    expect(player.current?.id).toBe("t-3");

    act(() => player.addToQueue(TRACKS[0]));
    act(() => player.removeFromQueue(0));

    expect(upcomingIds()).toStrictEqual(["t-2", "t-3"]);

    act(() => player.clearQueue());

    expect(upcomingIds()).toStrictEqual([]);
  });

  it("shuffles with the song playing first, and repeats one song when asked", async () => {
    await mount();
    act(() => player.play(TRACKS, 1, ALBUM));
    await settle();
    act(() => player.toggleShuffle());

    expect(player.shuffle).toBe(true);
    expect(player.current?.id).toBe("t-2");
    expect(upcomingIds()).toHaveLength(2);

    act(() => player.cycleRepeat());
    act(() => player.cycleRepeat());

    expect(player.repeat).toBe("one");

    act(() => audio().end());
    await settle();

    expect(downloadedAddresses()).toStrictEqual([addressOf(2), addressOf(2)]);
  });

  it("jumps to a song further down the queue", async () => {
    await mount();
    act(() => player.play(TRACKS, 0, ALBUM));
    await settle();
    act(() => player.jumpTo(1));
    await settle();

    expect(player.current?.id).toBe("t-3");
    expect(upcomingIds()).toStrictEqual([]);
  });

  it("prepares the last song without a download, and plays it from where it stopped", async () => {
    await mount();
    act(() => player.prepare(TRACKS, 0, ALBUM, 42));
    await settle();

    expect(player.status.phase).toBe("stopped");
    expect(player.position).toBe(42);
    expect(downloadedAddresses()).toStrictEqual([]);

    act(() => player.toggle());
    await settle();

    expect(player.status.phase).toBe("playing");
    expect(audio().currentTime).toBe(42);
  });

  it("plays a prepared song from where it was prepared to start when its row plays it, and another from its top", async () => {
    await mount();
    act(() => player.prepare(TRACKS, 1, ALBUM, 30));
    await settle();

    expect(downloadedAddresses()).toStrictEqual([]);

    act(() => player.play(TRACKS, 1, ALBUM));
    await settle();

    expect(player.status.phase).toBe("playing");
    expect(audio().currentTime).toBe(30);

    act(() => player.prepare(TRACKS, 1, ALBUM, 30));
    await settle();
    audio().currentTime = 0;
    act(() => player.play(TRACKS, 2, ALBUM));
    await settle();

    expect(player.current?.id).toBe("t-3");
    expect([player.position, audio().currentTime]).toStrictEqual([0, 0]);
  });

  it("plays a song from a place in it (a share link's start), once its length is known", async () => {
    await mount();
    act(() => player.play(TRACKS, 1, ALBUM, 30));
    await settle();

    expect([player.status.phase, audio().currentTime]).toStrictEqual([
      "playing",
      30,
    ]);
  });

  it("leaves a song the browser will not start without a click paused for want of one, and Play starts it then", async () => {
    await mount();

    const allowed = audio().play.bind(audio());

    audio().play = () =>
      Promise.reject(
        Object.assign(new Error("A click first"), { name: "NotAllowedError" })
      );
    act(() => player.play(TRACKS, 0, ALBUM));
    await settle();

    expect(player.status).toStrictEqual({ phase: "paused", refused: true });

    audio().play = allowed;
    act(() => player.toggle());
    await settle();

    expect([player.status.phase, downloadedAddresses()]).toStrictEqual([
      "playing",
      [addressOf(1)],
    ]);
  });

  it("says why a song could not be downloaded, and tries again on Try again", async () => {
    fake.autonomi.download.mockRejectedValue(
      osError("unreachable", "No network")
    );
    await mount();
    act(() => player.play(TRACKS, 0, ALBUM));
    await settle();

    expect(player.status).toStrictEqual({
      phase: "failed",
      text: "No network.",
    });

    act(() => player.retry());
    await settle();

    expect(fake.autonomi.download).toHaveBeenCalledTimes(2);
  });

  it("stops at the end of the list on Next, rewound, and Play goes on with no new download", async () => {
    await mount();
    act(() => player.play(TRACKS, 2, ALBUM));
    await settle();
    act(() => player.next());
    await settle();

    expect(player.status.phase).toBe("stopped");
    expect([audio().paused, audio().currentTime]).toStrictEqual([true, 0]);

    act(() => player.toggle());
    await settle();

    expect(player.status.phase).toBe("playing");
    expect(downloadedAddresses()).toStrictEqual([addressOf(3)]);
  });

  it("keeps the place when the song is paused, not only every five seconds", async () => {
    await mount();
    act(() => player.play(TRACKS, 0, ALBUM));
    await settle();
    audio().currentTime = 9.4;
    act(() => audio().dispatchEvent(new Event("timeupdate")));
    act(() => player.pause());
    await settle();

    expect(getPlayState().last).toMatchObject({
      position: 9.4,
      trackId: "t-1",
    });
  });

  it("keeps the top of the song as the place once Next has stopped it at the end", async () => {
    await mount();
    act(() => player.play(TRACKS, 2, ALBUM));
    await settle();
    audio().currentTime = 12;
    act(() => audio().dispatchEvent(new Event("timeupdate")));

    expect(getPlayState().last).toMatchObject({ position: 12, trackId: "t-3" });

    act(() => player.next());
    await settle();

    expect(getPlayState().last).toMatchObject({ position: 0, trackId: "t-3" });
  });

  it("stops a download under way", async () => {
    fake.autonomi.download.mockImplementation(
      (_address, downloadOptions) =>
        new Promise((_resolve, reject) => {
          downloadOptions?.signal?.addEventListener("abort", () =>
            reject(osError("cancelled", "The download was cancelled"))
          );
        })
    );
    await mount();
    act(() => player.play(TRACKS, 0, ALBUM));
    await settle();

    expect(player.status.phase).toBe("starting");

    act(() => player.stop());
    await settle();

    expect(player.status.phase).toBe("stopped");
    expect(player.current?.id).toBe("t-1");
  });

  describe("played by the OS", () => {
    type FakeMedia = {
      closed: boolean;
      emit: (name: string, change?: Partial<MediaState>) => Promise<void>;
      media: OsMedia;
      pauses: number;
      playAnswer: boolean;
      plays: number;
      seeks: number[];
      settings: Record<string, unknown>[];
      state: MediaState;
    };

    let opened: FakeMedia[];

    const fakeMedia = (kind: "audio" | "video"): FakeMedia => {
      const handlers = new Set<(event: MediaEvent) => void>();
      const remote: FakeMedia = {
        closed: false,
        emit: async (name, change = {}) => {
          remote.state = { ...remote.state, ...change };
          act(() => {
            handlers.forEach((handler) =>
              handler({
                id: "m1",
                name,
                state: remote.state,
                type: "media.event",
              })
            );
          });
          await settle();
        },
        media: undefined as unknown as OsMedia,
        pauses: 0,
        playAnswer: true,
        plays: 0,
        seeks: [],
        settings: [],
        state: {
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
        },
      };

      remote.media = {
        close: () => {
          remote.closed = true;

          return ok();
        },
        id: "m1",
        kind,
        mime: kind === "audio" ? "audio/mpeg" : "video/mp4",
        on: (handler) => {
          handlers.add(handler);

          return () => handlers.delete(handler);
        },
        pause: () => {
          remote.pauses += 1;
          remote.state = { ...remote.state, paused: true };

          return ok();
        },
        play: () => {
          remote.plays += 1;
          if (remote.playAnswer) {
            remote.state = { ...remote.state, paused: false };
          }

          return Promise.resolve({ playing: remote.playAnswer });
        },
        seek: (time) => {
          remote.seeks.push(time);
          remote.state = { ...remote.state, currentTime: time };

          return ok();
        },
        set: (values) => {
          remote.settings.push(values);
          remote.state = { ...remote.state, ...values };

          return ok();
        },
        size: 8000,
        streamed: true,
      };

      return remote;
    };

    const byOs = (kind: "audio" | "video" = "audio"): void => {
      fake.media.open.mockImplementation(() => {
        const remote = fakeMedia(kind);

        opened.push(remote);

        return Promise.resolve(remote.media);
      });
    };

    beforeEach(() => {
      opened = [];
    });

    it("plays a song through the OS where the OS plays for a pack, nothing downloaded, the bar's sound settings sent first", async () => {
      byOs();
      await mount();
      act(() => player.play(TRACKS, 1, ALBUM));
      await settle();

      expect(openedAddresses()).toStrictEqual([addressOf(2)]);
      expect(downloadedAddresses()).toStrictEqual([]);
      expect([player.status.phase, opened[0].plays]).toStrictEqual([
        "playing",
        1,
      ]);
      expect(opened[0].settings).toStrictEqual([
        { muted: false },
        { volume: 0.8 },
      ]);
      expect(audio().src).toBe("");
    });

    it("says how far the OS has got as it opens, and Stop cancels the open", async () => {
      let held: AutonomiOptions | undefined;

      fake.media.open.mockImplementation(
        (_address, mediaOptions) =>
          new Promise<OsMedia>((_resolve, reject) => {
            held = mediaOptions;
            mediaOptions?.signal?.addEventListener("abort", () =>
              reject(osError("cancelled", "The request was cancelled"))
            );
          })
      );
      await mount();
      act(() => player.play(TRACKS, 0, ALBUM));
      await settle();

      const connecting = player.status;

      act(() => held?.onProgress?.({ phase: "locating" }));
      await settle();

      const locating = player.status;

      act(() =>
        held?.onProgress?.({ loaded: 10, phase: "downloading", total: 40 })
      );
      await settle();

      const downloading = player.status;

      act(() => player.stop());
      await settle();

      expect([connecting, locating, downloading]).toStrictEqual([
        { phase: "starting", progress: { phase: "connecting" } },
        { phase: "starting", progress: { phase: "locating" } },
        {
          phase: "starting",
          progress: { loaded: 10, phase: "downloading", total: 40 },
        },
      ]);
      expect(held?.signal?.aborted).toBe(true);
      expect(player.status.phase).toBe("stopped");
    });

    it("keeps a song starting until the OS's element plays: asked to play, or waiting for the stream, is no sound yet", async () => {
      let answer: ((result: { playing: boolean }) => void) | undefined;

      fake.media.open.mockImplementation(() => {
        const remote = fakeMedia("audio");

        remote.media = {
          ...remote.media,
          play: () => {
            remote.plays += 1;

            return new Promise((resolve) => {
              answer = resolve;
            });
          },
        };
        opened.push(remote);

        return Promise.resolve(remote.media);
      });
      await mount();
      act(() => player.play(TRACKS, 0, ALBUM));
      await settle();
      await opened[0].emit("play");

      const asked = player.status;

      await opened[0].emit("waiting");

      const waiting = player.status;

      await opened[0].emit("playing", { paused: false });
      act(() => answer?.({ playing: true }));
      await settle();

      expect([asked, waiting]).toStrictEqual([
        { phase: "starting", progress: { phase: "starting" } },
        { phase: "starting", progress: { phase: "starting" } },
      ]);
      expect([player.status.phase, opened[0].plays]).toStrictEqual([
        "playing",
        1,
      ]);
    });

    it("downloads a song as before where the OS does not play for a pack", async () => {
      await mount();
      act(() => player.play(TRACKS, 0, ALBUM));
      await settle();

      expect(openedAddresses()).toStrictEqual([addressOf(1)]);
      expect(downloadedAddresses()).toStrictEqual([addressOf(1)]);
      expect(player.status.phase).toBe("playing");
    });

    it("opens the next song ahead through the OS past 60 % of this one, and plays it at once on Next, its length known, the first let go", async () => {
      byOs();
      await mount();
      act(() => player.play(TRACKS, 0, ALBUM));
      await settle();
      await opened[0].emit("loadedmetadata", { duration: 100 });
      await opened[0].emit("timeupdate", { currentTime: 70 });

      const ahead = openedAddresses();

      await opened[1].emit("loadedmetadata", { duration: 250 });
      act(() => player.next());
      await settle();

      expect(ahead).toStrictEqual([addressOf(1), addressOf(2)]);
      expect(openedAddresses()).toHaveLength(2);
      expect([
        player.current?.id,
        player.duration,
        player.status.phase,
      ]).toStrictEqual(["t-2", 250, "playing"]);
      expect([opened[0].closed, opened[1].plays]).toStrictEqual([true, 1]);
    });

    it("seeks, pauses and plays on through the OS; Previous restarts a song played past three seconds", async () => {
      byOs();
      await mount();
      act(() => player.play(TRACKS, 1, ALBUM));
      await settle();
      await opened[0].emit("loadedmetadata", { duration: 100 });
      act(() => player.seek(30));
      act(() => player.pause());
      await opened[0].emit("pause");

      const paused = player.status.phase;

      act(() => player.toggle());
      await opened[0].emit("playing");
      await opened[0].emit("timeupdate", { currentTime: 10 });
      act(() => player.previous());
      await settle();

      expect(paused).toBe("paused");
      expect([player.status.phase, player.current?.id]).toStrictEqual([
        "playing",
        "t-2",
      ]);
      expect(opened[0].seeks).toStrictEqual([30, 0]);
      expect([opened[0].pauses, opened[0].plays]).toStrictEqual([1, 2]);
      expect(player.position).toBe(0);
    });

    it("prepares the last song with nothing opened; Play opens it through the OS where it stopped, and its place is kept from what the OS tells", async () => {
      byOs();
      await mount();
      act(() => player.prepare(TRACKS, 0, ALBUM, 42));
      await settle();

      const before = openedAddresses();

      act(() => player.toggle());
      await settle();
      await opened[0].emit("loadedmetadata", { duration: 100 });
      await opened[0].emit("timeupdate", { currentTime: 50 });

      expect(before).toStrictEqual([]);
      expect(openedAddresses()).toStrictEqual([addressOf(1)]);
      expect(opened[0].seeks).toStrictEqual([42]);
      expect(player.position).toBe(50);
      expect(getPlayState().last).toMatchObject({
        position: 50,
        trackId: "t-1",
      });
    });

    it("says why the OS cannot play a song, in its own words: too large, or as many open as it may; a video is not a song", async () => {
      fake.media.open.mockRejectedValueOnce(
        osError(
          "too-large",
          "The file at that address is larger than 8 GB, too large to play here",
          9e9
        )
      );
      await mount();
      act(() => player.play(TRACKS, 0, ALBUM));
      await settle();

      const tooLarge = player.status;

      fake.media.open.mockRejectedValueOnce(
        osError(
          "busy",
          "an app may have at most 2 files from the Autonomi network open for playing at a time"
        )
      );
      act(() => player.retry());
      await settle();

      const busy = player.status;

      byOs("video");
      act(() => player.retry());
      await settle();

      expect(tooLarge).toStrictEqual({
        phase: "failed",
        text: "The file at that address is larger than 8 GB, too large to play here.",
        tooLarge: true,
      });
      expect(busy).toStrictEqual({ phase: "failed", text: MEDIA_BUSY_TEXT });
      expect(player.status).toStrictEqual({
        phase: "failed",
        text: notSongByOsText("The file at that address"),
      });
      expect(opened[0].closed).toBe(true);
      expect(downloadedAddresses()).toStrictEqual([]);
    });

    it("lets the OS's files go when the window closes: the song playing and the one opened ahead", async () => {
      byOs();
      await mount();
      act(() => player.play(TRACKS, 0, ALBUM));
      await settle();
      await opened[0].emit("loadedmetadata", { duration: 100 });
      await opened[0].emit("timeupdate", { currentTime: 90 });
      act(() => {
        root?.unmount();
      });
      root = undefined;
      await settle();

      expect(opened.map((remote) => remote.closed)).toStrictEqual([true, true]);
    });
  });
});
