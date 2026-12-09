import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
  shippedVideosText,
} from "__tests__/apps/autotube/fakeOs";
import {
  addToPlaylist,
  addVideo,
  BACKUP_NOT_WRITTEN_TEXT,
  type Catalog,
  type CatalogVideo,
  cleanDuration,
  cleanText,
  cleanThumbnail,
  MAX_PLAYLISTS,
  MAX_THUMBNAIL_LENGTH,
  MAX_VIDEOS,
  newPlaylistId,
  newVideoId,
  normalizeTags,
  NOT_A_CATALOG_TEXT,
  NOT_JSON_TEXT,
  NOT_WRITTEN_TEXT,
  parseCatalog,
  playlistVideos,
  removeVideo,
  searchVideos,
  serializeCatalog,
  sortVideos,
  sourceKey,
  tagsOf,
  TOO_LARGE_TEXT,
  UNREADABLE_TEXT,
  updateVideos,
  upsertPlaylist,
  WRONG_VERSION_TEXT,
} from "apps/autotube/catalog";
import {
  BACKUP_STORAGE_FULL_TEXT,
  backupName,
  CatalogFile,
  KEPT_AS_IT_WAS_TEXT,
} from "apps/autotube/catalogFile";
import { problemAfterColon } from "apps/autotube/format";
import { applyHeld, heldEntries, hold, withLearned } from "apps/autotube/held";
import { NOT_A_CATALOG_FILE_TEXT } from "apps/autotube/useLoadCatalog";
import {
  addingVideo,
  detailsProblem,
  NO_DETAILS,
} from "apps/autotube/VideoFields";


const LEGO = "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const OTHER =
  "08e07281787c501a99967501c48454057ae92c4ae5b5315e1f1d36654b410183";
const NAME = "AutoTube.json";
const BACKUP = `${NAME}.bak`;
const SMALL_JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

type Problem = { problem: string };

const catalogOf = (text: string): Catalog => {
  const parsed = parseCatalog(text);

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed.catalog;
};

const problemOf = (value: unknown): string =>
  (parseCatalog(JSON.stringify(value)) as Problem).problem ?? "";

const file = (videos: unknown[], playlists?: unknown[]): unknown => ({
  version: 1,
  videos,
  ...(playlists && { playlists }),
});

const video = (
  extra: Record<string, unknown> = {}
): Record<string, unknown> => ({
  source: { address: LEGO },
  title: "LEGO",
  ...extra,
});

const item = (
  fields: Partial<CatalogVideo> & { id: string }
): CatalogVideo => ({
  source: { address: LEGO },
  tags: [],
  title: fields.id,
  ...fields,
});

const ids = (videos: CatalogVideo[]): string[] => videos.map(({ id }) => id);

const titlesOf = (videos: CatalogVideo[]): string[] =>
  videos.map(({ title }) => title);

const jpegSize = (dataUrl: string): number[] => {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  let at = 2;

  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];

    if (marker >= 0xc0 && marker <= 0xc2) {
      return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    }

    at += 2 + bytes.readUInt16BE(at + 2);
  }

  return [];
};

const added = (catalog: Catalog): Catalog =>
  addVideo(catalog, item({ id: "v-new", title: "New" }));

describe("the AutoTube catalog", () => {
  describe("the file the OS ships", () => {
    const text = shippedVideosText();
    const shipped = catalogOf(text);
    const asWritten = JSON.parse(text) as {
      playlists: { id: string; videos: string[] }[];
      videos: Record<string, unknown>[];
    };
    const LEGO_TITLE = "LEGO (sample from try.autonomi.com)";
    const FILMS = [
      [
        "Night of the Living Dead (1968)",
        "ac855e1e8b17cb4ba0884a4e7025bd5f51d95ed69e4fa15ca37290496a400ea0",
      ],
      [
        "Oliver Twist (1933)",
        "5399b9ed24f6bf72f35cefc17ab09e74fe5d26959b6b11ffebf4878dd24396c2",
      ],
    ];
    const DOCUMENTARIES: [string, string, boolean][] = [
      [
        "Fixing the Decentralized Web: The Autonomi Blueprint",
        "1b3f16a189f50605ae51dd670a122a7806404296d21013e3f1e11e295dcbbdee",
        true,
      ],
      [
        "Engineering the Permanent Library",
        "191d51ae52efe7eaf91094ecb79ba0d99a623a0f2167294eeb5c7fe2a2375db5",
        true,
      ],
      [
        "The Lifecycle of a Serverless Stream",
        "ebf079b6712593c3f501ebce24d8902f1509c7d998ac12ef5acac2b9f88ccb30",
        true,
      ],
      [
        "Autonomi Network Optimization: The Decentralized CDN",
        "f1d4b39914216e09d18de1b0bc3a3785f77292d69f4ed1a8fd81fa4ad5ddb555",
        true,
      ],
      [
        "The Trust Spectrum",
        "8f1ab56686ac9c1619649b26b574e3364a4025110ba2bbc26d0cc714b5751c68",
        false,
      ],
      [
        "The Daily Transition Protocol",
        "7e84351a44a1689b35da37fb5a37d82630b95fd1737a8cccc63eb527f78739ee",
        false,
      ],
      [
        "The Mafia's Training Grounds",
        "ce8b4aa99f844a14d46adeaaf4d9b536a00f352045ea9e1c35c1333d88d7664d",
        false,
      ],
      [
        "Krastova Gora: The Mountain That Refused to Die",
        "7b4da952b96f7d62807a417b63c4ad5cb51f8d8f6a6b31711e5e3f1478d346d5",
        false,
      ],
      [
        "The Accidental Empire: How the UN Embargo Built the Bulgarian M…",
        "3b301bdd5a36c0eda7271e48e582fae5c0459eb7e5c764d9449792edbdee9a6d",
        false,
      ],
      [
        "The Nostradamus Effect: Why Chaos Needs Prophets",
        "3b06984dba97dc4d80045951a5cbee0393de8a16d2611193adbedba4de4793b9",
        false,
      ],
      [
        "The Shadow State's Restructuring",
        "d9aa33cfefc374e1793483fbf775872871728c98bc92f36d17b1c13085c44dbc",
        false,
      ],
    ];

    it("is a catalog of version 1, titled Free videos", () => {
      expect(shipped.version).toBe(1);
      expect(shipped.title).toBe("Free videos");
    });

    it("holds fourteen videos: the LEGO sample, then the two films in the public domain and the eleven documentaries, each at its address on Autonomi", () => {
      expect(
        shipped.videos.map(({ source, tags, title }) => [
          title,
          "address" in source ? source.address : source.path,
          tags,
        ])
      ).toStrictEqual([
        [LEGO_TITLE, LEGO, ["sample", "autonomi"]],
        ...FILMS.map(([title, address]) => [
          title,
          address,
          ["film", "public domain"],
        ]),
        ...DOCUMENTARIES.map(([title, address, aboutAutonomi]) => [
          title,
          address,
          aboutAutonomi ? ["documentary", "autonomi"] : ["documentary"],
        ]),
      ]);
    });

    it("writes each address as 64 lower-case hex digits, no two the same, and gives each video an id of its own, as AutoTube makes one", () => {
      const addresses = asWritten.videos.map(
        ({ source }) => (source as { address?: unknown }).address
      );
      const videoIds = asWritten.videos.map(({ id }) => id);

      expect(
        addresses.filter(
          (address) =>
            typeof address !== "string" || !/^[\da-f]{64}$/.test(address)
        )
      ).toStrictEqual([]);
      expect(new Set(addresses).size).toBe(14);
      expect(
        videoIds.filter(
          (id) => typeof id !== "string" || !/^v-[2-7a-z]{12}$/.test(id)
        )
      ).toStrictEqual([]);
      expect(new Set(videoIds).size).toBe(14);
    });

    it("gives each video its type", () => {
      expect(
        asWritten.videos.map(({ contentType }) => contentType)
      ).toStrictEqual(Array.from({ length: 14 }, () => "video/mp4"));
    });

    it("has a thumbnail, a size and a length for every video: the thirteen added on 2026-11-10 got theirs from the files, downloaded that day", () => {
      const later = shipped.videos.slice(1);
      const pictures = shipped.videos.map(({ thumbnail }) =>
        typeof thumbnail === "string" ? thumbnail : ""
      );

      expect(
        pictures.every(
          (picture) =>
            picture.startsWith("data:image/jpeg;base64,/9j/") &&
            picture.length < 64 * 1024
        )
      ).toBe(true);
      expect(pictures.map((picture) => jpegSize(picture))).toStrictEqual(
        Array.from({ length: 14 }, () => [320, 180])
      );
      expect(later.map(({ addedAt }) => addedAt)).toStrictEqual(
        Array.from({ length: 13 }, () => "2026-11-10T12:00:00Z")
      );
      expect(
        later.every(
          ({ duration, size }) =>
            Number.isSafeInteger(size) &&
            (size as number) > 0 &&
            typeof duration === "number" &&
            duration > 0
        )
      ).toBe(true);
      expect(later[0]).toMatchObject({
        duration: 5738.63,
        size: 1_902_907_166,
        title: "Night of the Living Dead (1968)",
      });
    });

    it("holds the LEGO video from try.autonomi.com, a frame of it its thumbnail", () => {
      const [{ thumbnail }] = shipped.videos;
      const picture = typeof thumbnail === "string" ? thumbnail : "";

      expect(shipped.videos[0]).toMatchObject({
        addedAt: "2026-10-20T10:00:00Z",
        contentType: "video/mp4",
        size: 54_903_201,
        source: { address: LEGO },
        tags: ["sample", "autonomi"],
        title: "LEGO (sample from try.autonomi.com)",
      });
      expect(picture.startsWith("data:image/jpeg;base64,/9j/")).toBe(true);
      expect([jpegSize(picture), picture.length < 64 * 1024]).toStrictEqual([
        [320, 180],
        true,
      ]);
    });

    it("gives the LEGO video's length, 231.34 s, so that playing it first writes nothing to the catalog", () => {
      expect(shipped.videos[0].duration).toBe(231.34);
    });

    it("has four playlists: Samples, holding it; Public domain films, the two films; From ants.tube, the eleven documentaries; About Autonomi, the four about Autonomi", () => {
      expect(
        shipped.playlists.map((playlist) => [
          playlist.title,
          titlesOf(playlistVideos(shipped, playlist)),
        ])
      ).toStrictEqual([
        ["Samples", [LEGO_TITLE]],
        ["Public domain films", FILMS.map(([title]) => title)],
        ["From ants.tube", DOCUMENTARIES.map(([title]) => title)],
        [
          "About Autonomi",
          DOCUMENTARIES.filter((documentary) => documentary[2]).map(
            ([title]) => title
          ),
        ],
      ]);
    });

    it("lists in its playlists only videos it holds, by their ids, each playlist with an id of its own", () => {
      const videoIds = new Set(asWritten.videos.map(({ id }) => id));
      const playlistIds = asWritten.playlists.map(({ id }) => id);

      expect(
        asWritten.playlists
          .flatMap(({ videos }) => videos)
          .filter((id) => !videoIds.has(id))
      ).toStrictEqual([]);
      expect(
        playlistIds.filter((id) => !/^p-[2-7a-z]{12}$/.test(id))
      ).toStrictEqual([]);
      expect(new Set(playlistIds).size).toBe(4);
    });
  });

  describe("a file read", () => {
    it("keeps every field of a video as given", () => {
      const read = catalogOf(
        JSON.stringify(
          file([
            video({
              addedAt: "2026-10-22T10:00:00Z",
              author: "Autonomi",
              contentType: "video/mp4",
              description: "Two\r\nlines",
              duration: 123.4,
              id: "v-lego",
              publishedAt: "2026-10-01",
              size: 12_345,
              thumbnail: SMALL_JPEG,
            }),
          ])
        )
      );

      expect(read.videos[0]).toStrictEqual({
        addedAt: "2026-10-22T10:00:00Z",
        author: "Autonomi",
        contentType: "video/mp4",
        description: "Two\nlines",
        duration: 123.4,
        id: "v-lego",
        publishedAt: "2026-10-01",
        size: 12_345,
        source: { address: LEGO },
        tags: [],
        thumbnail: SMALL_JPEG,
        title: "LEGO",
      });
    });

    it("takes an address in either case and keeps it in lower case", () => {
      const read = catalogOf(
        JSON.stringify(
          file([
            video({
              source: { address: LEGO.toUpperCase() },
              thumbnail: { address: OTHER.toUpperCase() },
            }),
          ])
        )
      );

      expect(read.videos[0].source).toStrictEqual({ address: LEGO });
      expect(read.videos[0].thumbnail).toStrictEqual({ address: OTHER });
    });

    it("takes a video, and a thumbnail, at a path of the OS", () => {
      const read = catalogOf(
        JSON.stringify(
          file([
            video({
              source: { path: "/Users/Public/Videos/clip.mp4" },
              thumbnail: { path: "/Users/Public/Pictures/clip.jpg" },
            }),
          ])
        )
      );

      expect(read.videos[0].source).toStrictEqual({
        path: "/Users/Public/Videos/clip.mp4",
      });
      expect(read.videos[0].thumbnail).toStrictEqual({
        path: "/Users/Public/Pictures/clip.jpg",
      });
    });

    it("keeps tags trimmed, in lower case, each once, the empty ones dropped", () => {
      const read = catalogOf(
        JSON.stringify(
          file([video({ tags: [" LEGO ", "lego", "Sample", "", "  "] })])
        )
      );

      expect(read.videos[0].tags).toStrictEqual(["lego", "sample"]);
      expect(normalizeTags([" A", "a", "B "])).toStrictEqual(["a", "b"]);
    });

    it("gives a video without an id one made from its source, the same each time the file is read", () => {
      const text = JSON.stringify(
        file([video(), video(), video({ id: "v-x" })])
      );
      const first = catalogOf(text);
      const again = catalogOf(text);

      expect(ids(first.videos)).toStrictEqual(ids(again.videos));
      expect(first.videos[0].id).toMatch(/^v-[2-7a-z]{12}$/);
      expect(new Set(ids(first.videos)).size).toBe(3);
      expect(first.videos[2].id).toBe("v-x");
    });

    it("lists a video given whole in a playlist among the videos, the playlist naming it by its id", () => {
      const read = catalogOf(
        JSON.stringify(
          file(
            [video({ id: "v-a" })],
            [
              {
                title: "Mixed",
                videos: [
                  video({ source: { address: OTHER }, title: "B" }),
                  "v-a",
                ],
              },
            ]
          )
        )
      );
      const [mixed] = read.playlists;

      expect(ids(read.videos)).toStrictEqual(["v-a", mixed.videos[0]]);
      expect(read.videos[1].title).toBe("B");
      expect(mixed.videos[1]).toBe("v-a");
      expect(mixed.id).toMatch(/^p-[2-7a-z]{12}$/);
    });

    it("reads a playlist's metadata: title, description, tags, cover and date", () => {
      const read = catalogOf(
        JSON.stringify(
          file(
            [],
            [
              {
                addedAt: "2026-10-22",
                cover: { address: OTHER },
                description: "About\nit",
                id: "p-1",
                tags: ["Mix"],
                title: "Mixed",
              },
            ]
          )
        )
      );

      expect(read.playlists[0]).toStrictEqual({
        addedAt: "2026-10-22",
        cover: { address: OTHER },
        description: "About\nit",
        id: "p-1",
        tags: ["mix"],
        title: "Mixed",
        videos: [],
      });
    });

    it("keeps the fields it does not know, and writes them back", () => {
      const text = JSON.stringify({
        ...(file(
          [
            video({
              id: "v-a",
              rating: 5,
              source: { address: LEGO, note: "x" },
            }),
          ],
          [{ id: "p-a", owner: "me", title: "P", videos: ["v-a"] }]
        ) as object),
        made: { by: "hand" },
      });
      const written = JSON.parse(serializeCatalog(catalogOf(text))) as {
        made: unknown;
        playlists: Record<string, unknown>[];
        videos: Record<string, unknown>[];
      };

      expect(written.made).toStrictEqual({ by: "hand" });
      expect(written.videos[0].rating).toBe(5);
      expect(written.videos[0].source).toStrictEqual({
        address: LEGO,
        note: "x",
      });
      expect(written.playlists[0].owner).toBe("me");
    });

    it("reads the same catalog back from what it writes", () => {
      const read = catalogOf(shippedVideosText());

      expect(catalogOf(serializeCatalog(read))).toStrictEqual(read);
    });

    it("writes a video given whole in a playlist under the videos, the playlist by ids", () => {
      const read = catalogOf(
        JSON.stringify(
          file([], [{ title: "P", videos: [video({ id: "v-n" })] }])
        )
      );
      const written = JSON.parse(serializeCatalog(read)) as {
        playlists: { videos: unknown[] }[];
        videos: { id: string }[];
      };

      expect(written.videos.map(({ id }) => id)).toStrictEqual(["v-n"]);
      expect(written.playlists[0].videos).toStrictEqual(["v-n"]);
    });
  });

  describe("a file refused, by its first problem", () => {
    it.each([
      ["not JSON", "{", NOT_JSON_TEXT],
      ["a list", "[]", NOT_A_CATALOG_TEXT],
      ["of version 2", '{"version":2,"videos":[]}', WRONG_VERSION_TEXT],
      ["of no version", '{"videos":[]}', WRONG_VERSION_TEXT],
      [
        "with videos that are no list",
        '{"version":1,"videos":{}}',
        NOT_A_CATALOG_TEXT,
      ],
    ])("%s", (_name, text, problem) => {
      expect(parseCatalog(text)).toStrictEqual({ problem });
    });

    it.each([
      ["a video with no title", video({ title: " " }), "Video 1 has no title."],
      [
        "a video with no source",
        { title: "LEGO" },
        "Video 1 “LEGO” has no source",
      ],
      [
        "a source with both an address and a path",
        video({ source: { address: LEGO, path: "/a.mp4" } }),
        "give an Autonomi address or a path in the OS, one of the two",
      ],
      [
        "an address that is not one",
        video({ source: { address: "abc" } }),
        "the address is not an Autonomi address",
      ],
      [
        "a relative path",
        video({ source: { path: "Videos/a.mp4" } }),
        "the path is not a path in the OS",
      ],
      [
        "a path with ..",
        video({ source: { path: "/Users/Public/../a.mp4" } }),
        "the path is not a path in the OS",
      ],
      [
        "a thumbnail from the web",
        video({ thumbnail: "https://example.com/a.jpg" }),
        "its thumbnail is on the web",
      ],
      [
        "a thumbnail from the web without a scheme",
        video({ thumbnail: "//example.com/a.jpg" }),
        "its thumbnail is on the web",
      ],
      [
        "a GIF thumbnail",
        video({ thumbnail: "data:image/gif;base64,R0lGOD==" }),
        "is not a JPEG, PNG or WebP picture's data URL",
      ],
      [
        "an SVG thumbnail",
        video({ thumbnail: "data:image/svg+xml;base64,PHN2Zz4=" }),
        "is not a JPEG, PNG or WebP picture's data URL",
      ],
      [
        "a title over 200 characters",
        video({ title: "a".repeat(201) }),
        "its title is longer than 200 characters",
      ],
      [
        "a title on two lines",
        video({ title: "a\nb" }),
        "its title holds characters that are not text",
      ],
      [
        "a title with a control character",
        video({ title: "a\u0007b" }),
        "its title holds characters that are not text",
      ],
      [
        "a tag over 32 characters",
        video({ tags: ["a".repeat(33)] }),
        "is longer than 32 characters",
      ],
      [
        "more than 20 tags",
        video({ tags: Array.from({ length: 21 }, (_, index) => `t${index}`) }),
        "it has more than 20 tags",
      ],
      [
        "tags that are not text",
        video({ tags: [1] }),
        "its tags are not a list of text",
      ],
      [
        "a negative size",
        video({ size: -1 }),
        "its size is not a number of bytes",
      ],
      [
        "a size in parts",
        video({ size: 1.5 }),
        "its size is not a number of bytes",
      ],
      [
        "a duration that is text",
        video({ duration: "12:00" }),
        "its duration is not a number of seconds",
      ],
      [
        "a date that is none",
        video({ addedAt: "soon" }),
        "its addedAt is not a date",
      ],
      [
        "a content type that is none",
        video({ contentType: "video" }),
        "its contentType is not a type",
      ],
      ["an id that is a number", video({ id: 7 }), "its id is not text"],
    ])("%s", (_name, entry, problem) => {
      expect(problemOf(file([entry]))).toContain(problem);
    });

    it("a thumbnail of 256 KB or more", () => {
      const prefix = "data:image/jpeg;base64,";
      const ofLength = (length: number): string =>
        `${prefix}${"A".repeat(length - prefix.length)}`;

      expect(
        problemOf(file([video({ thumbnail: ofLength(MAX_THUMBNAIL_LENGTH) })]))
      ).toContain("its thumbnail is 256 KB or more");
      expect(
        problemOf(
          file([video({ thumbnail: ofLength(MAX_THUMBNAIL_LENGTH - 1) })])
        )
      ).toBe("");
    });

    it("two videos with one id, or two playlists", () => {
      expect(
        problemOf(file([video({ id: "v-a" }), video({ id: "v-a" })]))
      ).toBe("Video 2 “LEGO”: its id “v-a” is the id of another video.");
      expect(
        problemOf(
          file(
            [],
            [
              { id: "p-a", title: "A" },
              { id: "p-a", title: "B" },
            ]
          )
        )
      ).toBe("Two playlists have the same id.");
    });

    it("a video given whole in a playlist with the id of another video", () => {
      expect(
        problemOf(
          file(
            [video({ id: "v-a" })],
            [{ title: "P", videos: [video({ id: "v-a" })] }]
          )
        )
      ).toBe(
        "Video 1 “LEGO” of Playlist 1 “P”: its id “v-a” is the id of another video."
      );
    });

    it("a playlist naming a video that is not in the catalog", () => {
      expect(
        problemOf(
          file([video({ id: "v-a" })], [{ title: "P", videos: ["v-b"] }])
        )
      ).toBe(
        "Playlist 1 “P” lists “v-b”, which is not the id of a video in the catalog."
      );
    });

    it("a playlist with no title, or videos that are no list", () => {
      expect(problemOf(file([], [{ videos: [] }]))).toBe(
        "Playlist 1 has no title."
      );
      expect(problemOf(file([], [{ title: "P", videos: "v-a" }]))).toBe(
        "Playlist 1 “P”: its videos are not a list."
      );
    });

    it("more than 20,000 videos, or 2,000 playlists", () => {
      const many = Array.from({ length: MAX_VIDEOS + 1 }, () => ({}));

      expect(problemOf(file(many))).toBe(
        "The catalog has more than 20,000 videos."
      );
      expect(
        problemOf(
          file(
            [],
            Array.from({ length: MAX_PLAYLISTS + 1 }, () => ({}))
          )
        )
      ).toBe("The catalog has more than 2,000 playlists.");
    });

    it("more than 20,000 videos once those of the playlists are counted", () => {
      const videos = Array.from({ length: MAX_VIDEOS }, (_, index) =>
        video({ id: `v-${index}` })
      );

      expect(
        problemOf(
          file(videos, [{ title: "P", videos: [video({ id: "v-new" })] }])
        )
      ).toBe("The catalog has more than 20,000 videos.");
    });

    it("is said in lower case after the colon of the refusal, the reader's own sentence keeping its capital", () => {
      const problem = problemOf(file([video({ title: " " })]));

      expect([NOT_JSON_TEXT, problem]).toStrictEqual([
        "The catalog is not a JSON file.",
        "Video 1 has no title.",
      ]);
      expect([
        NOT_A_CATALOG_FILE_TEXT(NOT_JSON_TEXT),
        NOT_A_CATALOG_FILE_TEXT(problem),
      ]).toStrictEqual([
        "That file is not a catalog AutoTube can use: the catalog is not a JSON file.",
        "That file is not a catalog AutoTube can use: video 1 has no title.",
      ]);
      expect(
        [
          "Two playlists have the same id.",
          "AutoTube plays MP4.",
          "JSON is text.",
        ].map(problemAfterColon)
      ).toStrictEqual([
        "two playlists have the same id.",
        "AutoTube plays MP4.",
        "JSON is text.",
      ]);
    });
  });

  describe("its file, read through the handle the OS gave", () => {
    let fake: FakeOs;

    beforeEach(() => {
      fake = installFakeOs();
      window.localStorage.clear();
    });

    afterEach(removeFakeOs);

    it("takes the bytes that came with the handle, asking the OS for nothing", () => {
      const opened = fake.addFile(NAME, JSON.stringify(file([video()])));
      const store = new CatalogFile({ ...opened });

      expect(store.getState()).toMatchObject({
        loading: false,
        readOnly: false,
      });
      expect(store.getState().catalog?.videos[0].title).toBe("LEGO");
      expect(fake.requests).toStrictEqual([]);
    });

    it("reads the file through its handle when no bytes came, and again on reload, a change by hand with it", async () => {
      const { handle } = fake.addFile(NAME, JSON.stringify(file([])));
      const store = new CatalogFile({ handle, name: NAME });

      await store.reload();

      expect(store.getState().catalog?.videos).toStrictEqual([]);

      fake.files.set(handle, {
        ...(fake.files.get(handle) as NonNullable<
          ReturnType<typeof fake.files.get>
        >),
        bytes: new TextEncoder().encode(JSON.stringify(file([video()]))),
      });
      await store.reload();

      expect(store.getState().catalog?.videos).toHaveLength(1);
      expect(fake.requests.map(({ method }) => method)).toStrictEqual([
        "fs.stat",
        "fs.read",
        "fs.stat",
        "fs.read",
        "fs.stat",
        "fs.read",
      ]);
    });

    it("is refused unread when it is larger than 16 MB", async () => {
      const { handle } = fake.addFile(NAME, "x".repeat(16 * 1024 ** 2 + 1));
      const store = new CatalogFile({ handle, name: NAME });

      await store.reload();

      expect(store.getState().problem).toBe(TOO_LARGE_TEXT);
      expect(fake.requests.map(({ method }) => method)).not.toContain(
        "fs.read"
      );
    });

    it("says why a file is not a catalog, or could not be read", async () => {
      const opened = fake.addFile(NAME, '{"version":3}');
      const store = new CatalogFile({ ...opened });

      expect(store.getState()).toMatchObject({
        catalog: undefined,
        problem: WRONG_VERSION_TEXT,
      });

      fake.failNext.set(
        "fs.read",
        osError("not-found", `${NAME} does not exist`)
      );
      await store.reload();

      expect(store.getState().problem).toBe(
        `${UNREADABLE_TEXT.replace(/\.$/, "")}: ${NAME} does not exist.`
      );
    });
  });

  describe("its file, written through the handle the OS gave", () => {
    let fake: FakeOs;

    const opened = (text: string): { handle: string; store: CatalogFile } => {
      const launch = fake.addFile(NAME, text);

      return { handle: launch.handle, store: new CatalogFile({ ...launch }) };
    };

    const writes = (): string[] =>
      fake.requests
        .filter(({ method }) => method === "fs.create" || method === "fs.write")
        .map(({ method }) => method);

    beforeEach(() => {
      fake = installFakeOs();
      window.localStorage.clear();
    });

    afterEach(removeFakeOs);

    it("keeps the version before as <name>.bak in AutoTube's own folder, written before the new one", async () => {
      const before = serializeCatalog(catalogOf(JSON.stringify(file([]))));
      const { handle, store } = opened(before);
      const saved = await store.change(added);

      expect(saved.state).toBe("saved");
      expect(new TextDecoder().decode(fake.appData.get(BACKUP))).toBe(before);
      expect(writes()).toStrictEqual(["fs.create", "fs.write"]);
      expect(catalogOf(fake.textOf(handle)).videos[0].title).toBe("New");
    });

    it("changes the file as it is when written, not as it was read", async () => {
      const { handle, store } = opened(JSON.stringify(file([])));
      const changed = new TextEncoder().encode(
        JSON.stringify(file([video({ id: "v-hand" })]))
      );

      fake.files.set(handle, {
        ...(fake.files.get(handle) as NonNullable<
          ReturnType<typeof fake.files.get>
        >),
        bytes: changed,
      });
      await store.change(added);

      expect(ids(catalogOf(fake.textOf(handle)).videos)).toStrictEqual([
        "v-hand",
        "v-new",
      ]);
    });

    it("writes nothing over a file that is not a catalog, and says why", async () => {
      const { store } = opened('{"version":1,"videos":[1]}');
      const saved = await store.change(added);

      expect(saved).toStrictEqual({
        problem: "Video 1 is not an object.",
        state: "refused",
      });
      expect(writes()).toStrictEqual([]);
    });

    it("writes nothing for a change that changes nothing", async () => {
      const { store } = opened(JSON.stringify(file([])));
      const saved = await store.change((catalog) => catalog);

      expect(saved.state).toBe("unchanged");
      expect(writes()).toStrictEqual([]);
    });

    it("makes one write at a time, each on the one before", async () => {
      const { handle, store } = opened(JSON.stringify(file([])));

      await Promise.all([
        store.change((catalog) => addVideo(catalog, item({ id: "v-1" }))),
        store.change((catalog) => addVideo(catalog, item({ id: "v-2" }))),
      ]);

      expect(ids(catalogOf(fake.textOf(handle)).videos)).toStrictEqual([
        "v-1",
        "v-2",
      ]);
    });

    it("writes nothing that would not read back, saying why as the reader would", async () => {
      const { store } = opened(JSON.stringify(file([video()])));
      const titled = await store.change((catalog) =>
        addVideo(catalog, item({ id: "v-bad", title: "A\u0007talk" }))
      );
      const long = await store.change((catalog) =>
        updateVideos(catalog, sourceKey({ address: LEGO }), (listed) => ({
          ...listed,
          duration: 2e7,
        }))
      );
      const large = await store.change((catalog) => ({
        ...catalog,
        extra: { notes: "x".repeat(16 * 1024 ** 2) },
      }));

      expect(titled).toStrictEqual({
        problem: problemOf(
          file([
            video(),
            { id: "v-bad", source: { address: LEGO }, title: "A\u0007talk" },
          ])
        ),
        state: "refused",
      });
      expect(long).toStrictEqual({
        problem: "Video 1 “LEGO”: its duration is not a number of seconds.",
        state: "refused",
      });
      expect(large).toStrictEqual({
        problem: TOO_LARGE_TEXT,
        state: "refused",
      });
      expect(writes()).toStrictEqual([]);
    });

    it("writes what was typed as the reader takes it: a form feed, a control character, a long tag, a length too long", async () => {
      const { handle, store } = opened(JSON.stringify(file([])));
      const saved = await store.change(
        addingVideo(
          {
            description: "Page one\fPage two",
            playlist: "new",
            playlistTitle: "My\u0000list",
            tags: ["X".repeat(40)],
            title: "A\u0007talk",
          },
          {
            addedAt: "2026-10-22T10:00:00Z",
            duration: 2e7,
            id: "v-new",
            source: { address: LEGO },
          }
        )
      );
      const read = catalogOf(fake.textOf(handle));

      expect(saved.state).toBe("saved");
      expect(read.videos[0]).toStrictEqual({
        addedAt: "2026-10-22T10:00:00Z",
        description: "Page one\nPage two",
        id: "v-new",
        source: { address: LEGO },
        tags: ["x".repeat(32)],
        title: "Atalk",
      });
      expect(read.playlists[0].title).toBe("Mylist");
      expect(detailsProblem({ ...NO_DETAILS, title: "\u0007 \u0000" })).toBe(
        "Give the video a title."
      );
    });

    it("gives a video listed at the same source the details instead of adding it again: its id, date and place kept, a playlist listing it once", async () => {
      const { handle, store } = opened(
        JSON.stringify(
          file(
            [
              video({
                addedAt: "2026-10-01",
                description: "Kept",
                id: "v-a",
                tags: ["old"],
              }),
            ],
            [{ id: "p-a", title: "P", videos: ["v-a"] }]
          )
        )
      );

      await store.change(
        addingVideo(
          {
            description: "",
            playlist: "p-a",
            playlistTitle: "",
            tags: [],
            title: "New title",
          },
          {
            addedAt: "2026-10-22",
            duration: 61,
            id: "v-new",
            source: { address: LEGO },
          }
        )
      );

      const read = catalogOf(fake.textOf(handle));

      expect(read.videos).toStrictEqual([
        {
          addedAt: "2026-10-01",
          description: "Kept",
          duration: 61,
          id: "v-a",
          source: { address: LEGO },
          tags: ["old"],
          title: "New title",
        },
      ]);
      expect(read.playlists[0].videos).toStrictEqual(["v-a"]);
    });

    it("tells what shows it of each write, and of the file as a change found it, not of a refused one, until it stops", async () => {
      const { handle, store } = opened(JSON.stringify(file([])));
      const heard: string[][] = [];
      const stop = store.subscribe(() =>
        heard.push(ids(store.getState().catalog?.videos ?? []))
      );
      const setText = (text: string): void => {
        fake.files.set(handle, {
          ...(fake.files.get(handle) as NonNullable<
            ReturnType<typeof fake.files.get>
          >),
          bytes: new TextEncoder().encode(text),
        });
      };

      await store.change(added);
      await store.change((catalog) => catalog);
      setText('{"version":2}');
      await store.change(added);
      setText(JSON.stringify(file([])));
      stop();
      await store.change(added);

      expect(heard).toStrictEqual([["v-new"], ["v-new"]]);
    });

    it("says so when the backup or the file cannot be written, the file then left as it was", async () => {
      const text = JSON.stringify(file([]));
      const { handle, store } = opened(text);

      fake.failNext.set("fs.create", osError("internal"));
      const noBackup = await store.change(added);

      fake.failNext.set("fs.create", osError("quota"));
      const full = await store.change(added);

      fake.failNext.set("fs.write", osError("internal"));
      const notWritten = await store.change(added);

      expect([noBackup, full, notWritten]).toStrictEqual([
        { problem: BACKUP_NOT_WRITTEN_TEXT, state: "failed" },
        { problem: BACKUP_STORAGE_FULL_TEXT, state: "failed" },
        { problem: NOT_WRITTEN_TEXT, state: "failed" },
      ]);
      expect(fake.textOf(handle)).toBe(text);
    });

    it("saves nothing more in the window once the user kept the file as it was at the OS's question", async () => {
      const text = JSON.stringify(file([]));
      const { handle, store } = opened(text);

      fake.replaceAnswer = false;

      const kept = await store.change(added);
      const after = await store.change(added);

      expect([kept, after]).toStrictEqual([
        { problem: KEPT_AS_IT_WAS_TEXT, state: "refused" },
        { problem: KEPT_AS_IT_WAS_TEXT, state: "refused" },
      ]);
      expect(store.getState().readOnly).toBe(true);
      expect(writes()).toStrictEqual(["fs.create", "fs.write"]);
      expect(fake.textOf(handle)).toBe(text);
    });

    it("never takes a refusal of a file written already for the user's answer: it says the OS's words and tells who shows the file", async () => {
      const text = JSON.stringify(file([]));
      const made = fake.addFile(NAME, text, { writable: true });
      const onGone = jest.fn();
      const store = new CatalogFile({ ...made, made: true, onGone });
      const forgotten = osError(
        "denied",
        "that folder is no longer given to the app (the App Store forgets or changes it)"
      );

      fake.failNext.set("fs.write", forgotten);

      await expect(store.change(added)).resolves.toStrictEqual({
        problem:
          "The catalog was not saved: that folder is no longer given to the app (the App Store forgets or changes it).",
        state: "failed",
      });
      expect(store.getState().readOnly).toBe(false);
      expect(onGone).toHaveBeenCalledWith(forgotten);
      expect(fake.textOf(made.handle)).toBe(text);
    });

    it.each([
      ["AutoTube.json", "AutoTube.json.bak"],
      [String.raw`A:b*c?"d<e>f|g\h/i.json`, "A_b_c__d_e_f_g_h_i.json.bak"],
      ["..hidden.json ", "hidden.json.bak"],
      ["...", "catalog.json.bak"],
    ])("keeps the copy of %p as %p", (name, kept) => {
      expect(backupName(name)).toBe(kept);
    });
  });

  describe("what it learns of a video by itself", () => {
    let fake: FakeOs;
    const KEY = sourceKey({ address: LEGO });

    const writes = (): string[] =>
      fake.requests
        .filter(({ method }) => method === "fs.write")
        .map(({ method }) => method);

    beforeEach(() => {
      fake = installFakeOs();
      window.localStorage.clear();
    });

    afterEach(removeFakeOs);

    it("is held, shown at once, while a file the user opened has not been written in the window", () => {
      const store = new CatalogFile({
        ...fake.addFile(NAME, JSON.stringify(file([video()]))),
      });

      store.learn(KEY, { duration: 61, thumbnail: SMALL_JPEG });

      expect(store.getState().catalog?.videos[0]).toMatchObject({
        duration: 61,
        thumbnail: SMALL_JPEG,
      });
      expect(writes()).toStrictEqual([]);
      expect(heldEntries()).toMatchObject([{ duration: 61, key: KEY }]);
    });

    it("is written with the next change, and let go of", async () => {
      const launch = fake.addFile(NAME, JSON.stringify(file([video()])));
      const store = new CatalogFile({ ...launch });

      store.learn(KEY, { duration: 61 });
      await store.change(added);

      expect(catalogOf(fake.textOf(launch.handle)).videos[0].duration).toBe(61);
      expect(heldEntries()).toStrictEqual([]);
    });

    it("is written at once once the file has been written in the window, or when AutoTube made it", async () => {
      const launch = fake.addFile(NAME, JSON.stringify(file([video()])));
      const store = new CatalogFile({ ...launch });
      const made = fake.addFile("Made.json", JSON.stringify(file([video()])), {
        writable: true,
      });
      const madeStore = new CatalogFile({ ...made, made: true });

      await store.change(added);
      store.learn(KEY, { duration: 61 });
      madeStore.learn(KEY, { duration: 62 });
      await Promise.all([store.change((c) => c), madeStore.change((c) => c)]);

      expect(catalogOf(fake.textOf(launch.handle)).videos[0].duration).toBe(61);
      expect(catalogOf(fake.textOf(made.handle)).videos[0].duration).toBe(62);
      expect(heldEntries()).toStrictEqual([]);
    });

    it("never puts a thumbnail over one the entry has, nor over one held first", () => {
      hold(KEY, { thumbnail: SMALL_JPEG });
      hold(KEY, { duration: 61, thumbnail: "data:image/png;base64,iVBORw==" });

      const given = catalogOf(
        JSON.stringify(
          file([video({ thumbnail: "data:image/webp;base64,UklGRg==" })])
        )
      );
      const bare = catalogOf(JSON.stringify(file([video()])));

      expect(applyHeld(given).catalog.videos[0].thumbnail).toBe(
        "data:image/webp;base64,UklGRg=="
      );
      expect(applyHeld(bare).catalog.videos[0]).toMatchObject({
        duration: 61,
        thumbnail: SMALL_JPEG,
      });
    });

    it("gives an entry a length only when it has none or one half a second off, and keeps what other catalogs' videos hold when one is written", async () => {
      const launch = fake.addFile(
        NAME,
        JSON.stringify(file([video({ duration: 61 })]))
      );
      const store = new CatalogFile({ ...launch });
      const [listed] = catalogOf(
        JSON.stringify(file([video({ duration: 61 })]))
      ).videos;

      expect(withLearned(listed, { duration: 61.4 })).toBe(listed);
      expect(withLearned(listed, { duration: 61.5 }).duration).toBe(61.5);

      hold("address:elsewhere", { duration: 12 });
      store.learn(KEY, { duration: 70 });
      await store.change(added);

      expect(heldEntries()).toMatchObject([
        { duration: 12, key: "address:elsewhere" },
      ]);
    });

    it("tells each one that shows the catalog, one that cannot hear it aside", async () => {
      const store = new CatalogFile({
        ...fake.addFile(NAME, JSON.stringify(file([]))),
      });
      const heard = jest.fn();

      store.subscribe(() => {
        throw new Error("Gone");
      });
      store.subscribe(heard);
      await store.change(added);

      expect(heard).toHaveBeenCalledTimes(1);
    });

    it("is held to 2 MB of text, the oldest dropped first", () => {
      Array.from({ length: 11 }, (_, index) =>
        hold(
          `address:${index}`,
          {
            thumbnail: `data:image/jpeg;base64,${String(index % 10).repeat(200_000)}`,
          },
          index
        )
      );

      expect(heldEntries().map(({ key }) => key)).toStrictEqual(
        Array.from({ length: 10 }, (_, index) => `address:${index + 1}`)
      );
    });

    it("is kept for the next window, for any catalog that lists the video, the oldest dropped past 200 videos", () => {
      Array.from({ length: 201 }, (_, index) =>
        hold(`address:${index}`, { duration: index + 1 }, index)
      );
      hold(KEY, { duration: 61 }, 300);

      const store = new CatalogFile({
        ...fake.addFile("Other.json", JSON.stringify(file([video()]))),
      });

      expect(store.getState().catalog?.videos[0].duration).toBe(61);
      expect(heldEntries()).toHaveLength(200);
      expect(heldEntries()[0].key).toBe("address:2");
    });
  });

  describe("changed", () => {
    const base = catalogOf(
      JSON.stringify(
        file(
          [
            video({ id: "v-a" }),
            video({ id: "v-b", source: { address: OTHER } }),
          ],
          [{ id: "p-a", title: "P", videos: ["v-a", "v-b"] }]
        )
      )
    );

    it("adds a video at the end, to a playlist too when one is named", () => {
      const next = addVideo(base, item({ id: "v-c" }), "p-a");

      expect(ids(next.videos)).toStrictEqual(["v-a", "v-b", "v-c"]);
      expect(next.playlists[0].videos).toStrictEqual(["v-a", "v-b", "v-c"]);
      expect(base.videos).toHaveLength(2);
    });

    it("gives a video added a new id when its own is taken", () => {
      const next = addVideo(base, item({ id: "v-a" }));

      expect(next.videos[2].id).not.toBe("v-a");
      expect(next.videos[2].id).toMatch(/^v-[2-7a-z]{12}$/);
    });

    it("lists a video at the end of a playlist, once", () => {
      const listed = addToPlaylist(removeVideo(base, "v-b"), "p-a", "v-a");
      const withB = addToPlaylist(
        { ...base, playlists: [{ ...base.playlists[0], videos: ["v-a"] }] },
        "p-a",
        "v-b"
      );

      expect(withB.playlists[0].videos).toStrictEqual(["v-a", "v-b"]);
      expect(addToPlaylist(base, "p-a", "v-a")).toBe(base);
      expect(listed.playlists[0].videos).toStrictEqual(["v-a"]);
    });

    it("lists nothing in a playlist that is not there, nor a video that is not", () => {
      expect(addToPlaylist(base, "p-none", "v-a")).toBe(base);
      expect(
        addToPlaylist(
          { ...base, playlists: [{ ...base.playlists[0], videos: [] }] },
          "p-a",
          "v-none"
        ).playlists[0].videos
      ).toStrictEqual([]);
    });

    it("removes a video from the catalog and from its playlists", () => {
      const next = removeVideo(base, "v-a");

      expect(ids(next.videos)).toStrictEqual(["v-b"]);
      expect(next.playlists[0].videos).toStrictEqual(["v-b"]);
      expect(removeVideo(base, "v-none")).toBe(base);
    });

    it("puts a playlist in place of the one with its id, or adds it", () => {
      const renamed = upsertPlaylist(base, {
        ...base.playlists[0],
        title: "Q",
      });
      const more = upsertPlaylist(base, {
        id: "p-b",
        tags: [],
        title: "B",
        videos: [],
      });

      expect(renamed.playlists.map(({ title }) => title)).toStrictEqual(["Q"]);
      expect(more.playlists.map(({ id }) => id)).toStrictEqual(["p-a", "p-b"]);
    });

    it("changes the videos at a source, and nothing when nothing changes", () => {
      const next = updateVideos(
        base,
        sourceKey({ address: OTHER }),
        (listed) => ({
          ...listed,
          duration: 61,
        })
      );

      expect(next.videos.map(({ duration }) => duration)).toStrictEqual([
        undefined,
        61,
      ]);
      expect(
        updateVideos(base, sourceKey({ address: OTHER }), (listed) => listed)
      ).toBe(base);
    });

    it("makes new ids of 12 base32 characters", () => {
      expect(newVideoId()).toMatch(/^v-[2-7a-z]{12}$/);
      expect(newPlaylistId()).toMatch(/^p-[2-7a-z]{12}$/);
      expect(newVideoId()).not.toBe(newVideoId());
    });
  });

  describe("what the app writes, made as the reader takes it", () => {
    it("keeps text: page breaks as line breaks (spaces on one line), the rest of what is not text left out, cut to its length", () => {
      expect(cleanText("One\fTwo\r\nThree\vFour", 100, true)).toBe(
        "One\nTwo\nThree\nFour"
      );
      expect(cleanText(" A\u0007 talk\nnow\t! ", 100)).toBe("A talk now\t!");
      expect(cleanText("abc\u{1F600}", 4)).toBe("abc");
      expect(cleanText("\u0001\u007F", 10)).toBe("");
    });

    it("keeps tags in lower case, cut to 32 characters, each once, 20 at most", () => {
      expect(
        normalizeTags(["A".repeat(40), "b\u0007c", " B C ", "bc"])
      ).toStrictEqual(["a".repeat(32), "bc", "b c"]);
      expect(
        normalizeTags(Array.from({ length: 25 }, (_, index) => `t${index}`))
      ).toHaveLength(20);
    });

    it("keeps a length only from 0 to the most the reader takes, and a thumbnail it takes", () => {
      expect(
        [2e7, Number.NaN, Infinity, -1, 61.5, 1e7].map(cleanDuration)
      ).toStrictEqual([undefined, undefined, undefined, undefined, 61.5, 1e7]);
      expect(
        [
          SMALL_JPEG,
          "https://example.com/a.jpg",
          `data:image/jpeg;base64,${"A".repeat(MAX_THUMBNAIL_LENGTH)}`,
        ].map(cleanThumbnail)
      ).toStrictEqual([SMALL_JPEG, undefined, undefined]);
    });
  });

  describe("sorted", () => {
    const videos = [
      item({ addedAt: "2026-10-01", duration: 30, id: "older", title: "b" }),
      item({ id: "undated", title: "a" }),
      item({ addedAt: "2026-10-20", duration: 600, id: "newest", title: "C" }),
      item({
        duration: 5,
        id: "published",
        publishedAt: "2026-10-10",
        title: "a2",
      }),
      item({ addedAt: "2026-10-05", id: "untimed", title: "a10" }),
    ];

    it.each([
      ["latest", ["newest", "published", "untimed", "older", "undated"]],
      ["oldest", ["older", "untimed", "published", "newest", "undated"]],
      ["shortest", ["published", "older", "newest", "undated", "untimed"]],
      ["longest", ["newest", "older", "published", "undated", "untimed"]],
      ["title", ["undated", "published", "untimed", "older", "newest"]],
    ] as const)("by %s", (order, expected) => {
      expect(ids(sortVideos(videos, order))).toStrictEqual(expected);
    });

    it("leaves the list it is given as it was", () => {
      sortVideos(videos, "title");

      expect(videos[0].id).toBe("older");
    });
  });

  describe("searched", () => {
    const videos = [
      item({ description: "Bricks that hold data", id: "lego", title: "LEGO" }),
      item({
        author: "Maidsafe",
        id: "talk",
        tags: ["network"],
        title: "A talk",
      }),
    ];

    it("finds each word in the title, description, tags or author, in any case", () => {
      expect(ids(searchVideos(videos, "lego DATA"))).toStrictEqual(["lego"]);
      expect(ids(searchVideos(videos, "maidsafe"))).toStrictEqual(["talk"]);
      expect(ids(searchVideos(videos, "Network"))).toStrictEqual(["talk"]);
    });

    it("finds nothing unless every word is there, and everything for no words", () => {
      expect(searchVideos(videos, "lego talk")).toStrictEqual([]);
      expect(ids(searchVideos(videos, "  "))).toStrictEqual(["lego", "talk"]);
    });
  });

  it("counts the tags of videos, the most common first", () => {
    expect(
      tagsOf([
        item({ id: "1", tags: ["sample", "lego"] }),
        item({ id: "2", tags: ["sample"] }),
        item({ id: "3", tags: ["autonomi", "sample", "lego"] }),
      ])
    ).toStrictEqual([
      { count: 3, tag: "sample" },
      { count: 2, tag: "lego" },
      { count: 1, tag: "autonomi" },
    ]);
  });
});
