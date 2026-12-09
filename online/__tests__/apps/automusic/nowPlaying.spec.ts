import { act } from "react";
import {
  button,
  buttonByText,
  click,
  fake,
  mountWithCatalog,
  playedByOs,
  query,
  settle,
  unmount,
} from "__tests__/apps/automusic/harness";
import { cachedPicture, keepPicture } from "apps/automusic/coverCache";
import { type OsLink } from "apps/automusic/os";


const SONG_ONE = "1".repeat(64);
const SONG_TWO = "2".repeat(64);
const COVER_ONE = "c".repeat(64);
const COVER_TWO = "d".repeat(64);
const PNG_ONE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1,
]);
const PNG_TWO = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 2, 2,
]);
const MIX_LABEL = "Mix, Playlist · 2 songs";

const twoSongs = (
  one: unknown,
  two: unknown,
  albums: readonly unknown[] = []
): string =>
  JSON.stringify({
    albums,
    playlists: [
      {
        id: "p-mix000000000",
        title: "Mix",
        tracks: ["t-one000000000", "t-two000000000"],
      },
    ],
    title: "NIN",
    tracks: [
      {
        album: "Pretty Hate Machine",
        artist: "Nine Inch Nails",
        ...(one !== undefined && { cover: one }),
        duration: 300,
        id: "t-one000000000",
        source: { address: SONG_ONE },
        title: "Head Like a Hole",
      },
      {
        album: "The Downward Spiral",
        artist: "Nine Inch Nails",
        ...(two !== undefined && { cover: two }),
        duration: 300,
        id: "t-two000000000",
        source: { address: SONG_TWO },
        title: "Hurt",
      },
    ],
    version: 1,
  });

const oneAlbum = (one: string, two: string): string =>
  JSON.stringify({
    albums: [
      {
        artist: "Nine Inch Nails",
        cover: "data:image/png;base64,RlJH",
        title: "The Fragile",
      },
    ],
    title: "NIN",
    tracks: [
      {
        album: "The Fragile",
        artist: "Nine Inch Nails",
        cover: { path: `/Users/Public/Music/${one}` },
        duration: 300,
        id: "t-one000000000",
        source: { address: SONG_ONE },
        title: "Somewhat Damaged",
        trackNumber: 1,
      },
      {
        album: "The Fragile",
        artist: "Nine Inch Nails",
        cover: { path: `/Users/Public/Music/${two}` },
        duration: 300,
        id: "t-two000000000",
        source: { address: SONG_TWO },
        title: "The Day the World Went Away",
        trackNumber: 2,
      },
    ],
    version: 1,
  });

const slowRead = (slow: string): (() => void) => {
  const { folder } = fake();
  const read = folder.read.bind(folder);
  let release: (() => void) | undefined;

  folder.read = (path) =>
    path === slow
      ? new Promise((resolve) => {
          release = () => resolve(read(path));
        })
      : read(path);

  return () => release?.();
};

const playByLink = async (): Promise<void> => {
  playedByOs();
  act(() => fake().emit("link", { link: { address: SONG_ONE } }));
  await settle();
  await click(button("Now Playing view"));
};

const isDisabled = (selector: string): boolean | undefined =>
  (query(selector) as HTMLButtonElement | undefined)?.disabled;

const coversShown = (): (string | undefined)[] => [
  query(".now-playing .cover img")?.getAttribute("src") ?? undefined,
  query(".np-view-cover .cover img")?.getAttribute("src") ?? undefined,
];

const playFirst = async (): Promise<void> => {
  playedByOs();
  await click(button(MIX_LABEL));
  await click(button("Play Head Like a Hole"));
  await click(button("Now Playing view"));
};

const realUrls = {
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
};

describe("the cover of the song in the bar and on Now Playing", () => {
  beforeEach(() => {
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => `blob:${blob.size}`,
      revokeObjectURL: (): void => undefined,
    });
  });

  afterEach(() => {
    unmount();
    Object.assign(URL, realUrls);
  });

  it("follows the song as it changes, a picture in the catalog itself", async () => {
    await mountWithCatalog(
      twoSongs("data:image/png;base64,T05F", "data:image/png;base64,VFdP")
    );
    await playFirst();

    expect(coversShown()).toStrictEqual([
      "data:image/png;base64,T05F",
      "data:image/png;base64,T05F",
    ]);

    await click(button("Next"));

    expect(coversShown()).toStrictEqual([
      "data:image/png;base64,VFdP",
      "data:image/png;base64,VFdP",
    ]);
  });

  it("follows the song as it changes, a picture at an Autonomi address", async () => {
    keepPicture(COVER_ONE, PNG_ONE, "image/png");
    keepPicture(COVER_TWO, PNG_TWO, "image/png");
    await mountWithCatalog(
      twoSongs({ address: COVER_ONE }, { address: COVER_TWO })
    );
    await playFirst();
    await click(button("Next"));

    expect(coversShown()).toStrictEqual([
      cachedPicture(COVER_TWO),
      cachedPicture(COVER_TWO),
    ]);
  });

  it("follows the song as it changes, a file of the folder", async () => {
    await mountWithCatalog(
      twoSongs(
        { path: "/Users/Public/Music/one/cover.png" },
        { path: "/Users/Public/Music/two/cover.png" }
      ),
      [],
      {},
      { "one/cover.png": PNG_ONE, "two/cover.png": PNG_TWO }
    );
    await playFirst();

    expect(coversShown()).toStrictEqual(["blob:9", "blob:9"]);

    await click(button("Next"));

    expect(coversShown()).toStrictEqual(["blob:10", "blob:10"]);
  });

  it("shows a song's album's cover where it has none of its own, and its own over its album's", async () => {
    await mountWithCatalog(
      twoSongs(undefined, "data:image/png;base64,T1dO", [
        {
          artist: "Nine Inch Nails",
          cover: "data:image/png;base64,UEhN",
          title: "Pretty Hate Machine",
        },
        {
          artist: "Nine Inch Nails",
          cover: "data:image/png;base64,VERT",
          title: "The Downward Spiral",
        },
      ])
    );
    await playFirst();

    expect(coversShown()).toStrictEqual([
      "data:image/png;base64,UEhN",
      "data:image/png;base64,UEhN",
    ]);

    await click(button("Next"));

    expect(coversShown()).toStrictEqual([
      "data:image/png;base64,T1dO",
      "data:image/png;base64,T1dO",
    ]);
  });

  it("leaves no picture of the song before while the new song's file of the folder is read, and draws it once read", async () => {
    await mountWithCatalog(
      oneAlbum("three/cover.png", "four/cover.png"),
      [],
      {},
      { "four/cover.png": PNG_TWO, "three/cover.png": PNG_ONE }
    );

    const release = slowRead("four/cover.png");

    await playByLink();
    await click(button("Next"));

    expect(coversShown()).toStrictEqual([undefined, undefined]);

    act(() => release());
    await settle();

    expect(coversShown()).toStrictEqual(["blob:10", "blob:10"]);
  });

  it("draws nothing of the song before that arrives once the song has changed: a file of the folder read late", async () => {
    await mountWithCatalog(
      oneAlbum("five/cover.png", "six/cover.png"),
      [],
      {},
      { "five/cover.png": PNG_ONE, "six/cover.png": PNG_TWO }
    );

    const release = slowRead("five/cover.png");

    await playByLink();
    await click(button("Next"));
    act(() => release());
    await settle();

    expect(coversShown()).toStrictEqual(["blob:10", "blob:10"]);
  });

  it("leaves no picture of the song before while the new song's picture at an address is downloaded, and none of the song before's coming late", async () => {
    keepPicture(COVER_ONE, PNG_ONE, "image/png");
    await mountWithCatalog(
      twoSongs({ address: COVER_ONE }, { address: COVER_TWO })
    );
    await playFirst();
    await click(button("Next"));

    expect(coversShown()).toStrictEqual([undefined, undefined]);

    act(() => {
      keepPicture(COVER_TWO, PNG_TWO, "image/png");
    });
    await settle();

    expect(coversShown()).toStrictEqual([
      cachedPicture(COVER_TWO),
      cachedPicture(COVER_TWO),
    ]);

    act(() => {
      keepPicture(COVER_ONE, PNG_ONE, "image/png");
    });
    await settle();

    expect(coversShown()[0]).toBe(cachedPicture(COVER_TWO));
  });
});

type Told = {
  album: string;
  artist: string;
  artwork?: { src: string }[];
  title: string;
};

class FakeMetadata implements Told {
  public album: string;

  public artist: string;

  public artwork?: { src: string }[];

  public title: string;

  public constructor({ album, artist, artwork, title }: Told) {
    this.album = album;
    this.artist = artist;
    this.artwork = artwork;
    this.title = title;
  }
}

describe("the browser's media session", () => {
  const session: { metadata: null | Told; setActionHandler: () => void } = {
    // eslint-disable-next-line unicorn/no-null
    metadata: null,
    setActionHandler: () => {
      // empty
    },
  };

  beforeEach(() => {
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: session,
    });
    Object.assign(globalThis, { MediaMetadata: FakeMetadata });
  });

  afterEach(() => {
    unmount();
    Reflect.deleteProperty(navigator, "mediaSession");
    Reflect.deleteProperty(globalThis, "MediaMetadata");
  });

  it("is told the song in the bar as soon as it changes, before its file comes, with the picture its cover is drawn with", async () => {
    keepPicture(COVER_TWO, PNG_TWO, "image/png");
    await mountWithCatalog(
      twoSongs("data:image/png;base64,T05F", { address: COVER_TWO })
    );
    await playFirst();

    expect(session.metadata).toMatchObject({
      artwork: [{ src: "data:image/png;base64,T05F" }],
      title: "Head Like a Hole",
    });

    fake().media.open.mockReturnValue(
      new Promise(() => {
        // empty
      })
    );
    await click(button("Next"));

    expect(session.metadata).toMatchObject({
      artist: "Nine Inch Nails",
      artwork: [{ src: cachedPicture(COVER_TWO) }],
      title: "Hurt",
    });
  });
});

describe("a song a link opened that cannot play", () => {
  afterEach(unmount);

  it("says why on Now Playing, whole, with Try again, and offers no Play", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
    const link: OsLink = { address: "9".repeat(64) };

    await mountWithCatalog();
    fake().autonomi.download.mockResolvedValue({
      bytes: new Uint8Array(jpeg).buffer,
      contentType: "image/jpeg",
      size: jpeg.length,
    });
    act(() => fake().emit("link", { link }));
    await settle();

    expect([
      query('.np-view-problem [role="alert"]')?.textContent,
      query(".now-playing .np-title.problem")?.getAttribute("title"),
    ]).toStrictEqual([
      "The file at that address is a JPEG image, not a song.",
      "The file at that address is a JPEG image, not a song.",
    ]);
    expect([
      isDisabled(".np-view-play"),
      isDisabled(".now-playing .play-pause"),
    ]).toStrictEqual([true, true]);

    await click(buttonByText("Try again"));

    expect(fake().autonomi.download).toHaveBeenCalledTimes(2);
  });
});
