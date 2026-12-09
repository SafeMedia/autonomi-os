import {
  type FakeOs,
  installFakeOs,
  osError,
  removeFakeOs,
} from "__tests__/apps/autotube/fakeOs";
import {
  type Catalog,
  type CatalogVideo,
  sourceKey,
} from "apps/autotube/catalog";
import {
  type DefaultCatalog,
  hasDefaults,
  hideDefault,
  onDefaultsChange,
  readDefaults,
} from "apps/autotube/defaults";
import {
  applyLearned,
  DEFAULTS_LEARNED_KEY,
  defaultsLearned,
  heldEntries,
} from "apps/autotube/held";
import { mergeLibrary, withOwnEntry } from "apps/autotube/library";
import { type OsDefaultCatalog, type OsWindow } from "apps/autotube/os";


const NIGHT = "a".repeat(64);
const OLIVER = "b".repeat(64);
const LEGO = "c".repeat(64);
const OWN = "d".repeat(64);

const video = (
  id: string,
  address: string,
  fields: Partial<CatalogVideo> = {}
): CatalogVideo => ({
  id,
  source: { address },
  tags: [],
  title: id,
  ...fields,
});

const catalogOf = (
  videos: CatalogVideo[],
  playlists: Catalog["playlists"] = []
): Catalog => ({ playlists, version: 1, videos });

const defaultOf = (
  id: string,
  catalog: Catalog,
  fields: Partial<DefaultCatalog> = {}
): DefaultCatalog => ({
  catalog,
  from: "os",
  hidden: false,
  id,
  title: id,
  ...fields,
});

const FREE = defaultOf(
  "free-videos",
  catalogOf(
    [video("v-night", NIGHT), video("v-oliver", OLIVER), video("v-lego", LEGO)],
    [
      {
        id: "p-films",
        tags: [],
        title: "Films",
        videos: ["v-night", "v-oliver"],
      },
    ]
  ),
  { title: "Free videos" }
);

const given = (fields: Partial<OsDefaultCatalog> = {}): OsDefaultCatalog => ({
  from: "os",
  hidden: false,
  id: "free-videos",
  kind: "videos",
  text: JSON.stringify({
    title: "Free videos",
    version: 1,
    videos: [{ id: "v-night", source: { address: NIGHT }, title: "Night" }],
  }),
  title: "Free videos",
  ...fields,
});

describe("autoTube's library in its pack", () => {
  describe("merged", () => {
    it("is the user's catalog itself while no default catalog adds anything to it, and none while there is neither", () => {
      const own = catalogOf([video("v-own", OWN)]);

      expect(mergeLibrary(own, []).catalog).toBe(own);
      expect(mergeLibrary(undefined, []).catalog).toBeUndefined();
      expect(
        mergeLibrary(own, [defaultOf("empty", catalogOf([]))]).catalog
      ).toBe(own);
    });

    it("shows the default catalogs' videos and playlists after the user's, each marked as its catalog's, with no catalog of the user's too", () => {
      const own = catalogOf(
        [video("v-own", OWN)],
        [{ id: "p-mine", tags: [], title: "Mine", videos: ["v-own"] }]
      );
      const library = mergeLibrary(own, [FREE]);
      const alone = mergeLibrary(undefined, [FREE]);

      expect(library.catalog?.videos.map(({ id }) => id)).toStrictEqual([
        "v-own",
        "v-night",
        "v-oliver",
        "v-lego",
      ]);
      expect(library.catalog?.playlists.map(({ id }) => id)).toStrictEqual([
        "p-mine",
        "p-films",
      ]);
      expect(
        [...library.videoDefaults].map(([id, { title }]) => [id, title])
      ).toStrictEqual([
        ["v-night", "Free videos"],
        ["v-oliver", "Free videos"],
        ["v-lego", "Free videos"],
      ]);
      expect([...library.playlistDefaults.keys()]).toStrictEqual(["p-films"]);
      expect(alone.catalog?.videos).toHaveLength(3);
    });

    it("shows a default video at an address the user's catalog lists once, as the user's entry, which the default playlists then list", () => {
      const own = catalogOf([
        video("v-old", NIGHT, { title: "Night (my copy)" }),
      ]);
      const { catalog, videoDefaults } = mergeLibrary(own, [FREE]);

      expect(catalog?.videos.map(({ title }) => title)).toStrictEqual([
        "Night (my copy)",
        "v-oliver",
        "v-lego",
      ]);
      expect(videoDefaults.has("v-old")).toBe(false);
      expect(catalog?.playlists[0].videos).toStrictEqual(["v-old", "v-oliver"]);
    });

    it("shows a video two default catalogs list once, the first's", () => {
      const other = defaultOf(
        "more",
        catalogOf(
          [video("v-also-night", NIGHT), video("v-more", OWN)],
          [
            {
              id: "p-more",
              tags: [],
              title: "More",
              videos: ["v-also-night", "v-more"],
            },
          ]
        )
      );
      const { catalog, videoDefaults } = mergeLibrary(undefined, [FREE, other]);

      expect(catalog?.videos.map(({ id }) => id)).toStrictEqual([
        "v-night",
        "v-oliver",
        "v-lego",
        "v-more",
      ]);
      expect(videoDefaults.get("v-night")?.id).toBe("free-videos");
      expect(videoDefaults.get("v-more")?.id).toBe("more");
      expect(
        catalog?.playlists.find(({ id }) => id === "p-more")?.videos
      ).toStrictEqual(["v-night", "v-more"]);
    });

    it("gives a default item whose id another item has one made from it, the same at every merge, which its playlists name", () => {
      const own = catalogOf(
        [video("v-night", OWN, { title: "Another video, the same id" })],
        [{ id: "p-films", tags: [], title: "Not a copy", videos: [] }]
      );
      const first = mergeLibrary(own, [FREE]);
      const again = mergeLibrary(own, [FREE]);
      const madeVideo = first.catalog?.videos[1];

      expect(madeVideo?.id).toMatch(/^v-[a-z2-7]{12}$/);
      expect(madeVideo?.source).toStrictEqual({ address: NIGHT });
      expect(again.catalog?.videos[1].id).toBe(madeVideo?.id);
      expect(first.videoDefaults.get(madeVideo?.id ?? "")?.id).toBe(
        "free-videos"
      );
      expect(first.catalog?.playlists.map(({ title }) => title)).toStrictEqual([
        "Not a copy",
      ]);
    });

    it("gives a default playlist whose id another default catalog's has one made from it", () => {
      const other = defaultOf(
        "more",
        catalogOf(
          [video("v-more", OWN)],
          [{ id: "p-films", tags: [], title: "More films", videos: ["v-more"] }]
        )
      );
      const { catalog, playlistDefaults } = mergeLibrary(undefined, [
        FREE,
        other,
      ]);
      const [, made] = catalog?.playlists ?? [];

      expect(made.id).toMatch(/^p-[a-z2-7]{12}$/);
      expect(made.videos).toStrictEqual(["v-more"]);
      expect(playlistDefaults.get(made.id)?.id).toBe("more");
    });

    it("shows on a default video what was learned of it, its catalog as it was", () => {
      const learned = [
        { at: 1, duration: 61, key: sourceKey({ address: LEGO }) },
      ];
      const { catalog } = mergeLibrary(
        undefined,
        [FREE],
        (listed) => applyLearned(listed, learned).catalog
      );

      expect(catalog?.videos.find(({ id }) => id === "v-lego")?.duration).toBe(
        61
      );
      expect(FREE.catalog.videos[2].duration).toBeUndefined();
    });
  });

  describe("a default video's entry, copied into the user's catalog", () => {
    it("is added as the library shows it, its id kept where it is free, and when it was added kept", () => {
      const shown = video("v-night", NIGHT, {
        addedAt: "2026-11-10",
        duration: 61,
      });
      const { catalog, id } = withOwnEntry(catalogOf([]), shown);

      expect(id).toBe("v-night");
      expect(catalog.videos).toStrictEqual([shown]);
    });

    it("is added now when it says not when, under a new id when its own is taken", () => {
      const own = catalogOf([video("v-night", OWN)]);
      const { catalog, id } = withOwnEntry(own, video("v-night", NIGHT));
      const [, added] = catalog.videos;

      expect(id).not.toBe("v-night");
      expect(added.id).toBe(id);
      expect(Number.isNaN(Date.parse(added.addedAt ?? ""))).toBe(false);
    });

    it("is not added again: the user's entry at its address is used", () => {
      const own = catalogOf([video("v-old", NIGHT)]);
      const result = withOwnEntry(own, video("v-night", NIGHT));

      expect(result.catalog).toBe(own);
      expect(result.id).toBe("v-old");
    });
  });

  describe("the default catalogs the OS gives", () => {
    let fake: FakeOs;

    beforeEach(() => {
      localStorage.clear();
      fake = installFakeOs();
    });

    afterEach(() => {
      removeFakeOs();
    });

    it("are none from an OS without them, which is asked nothing", async () => {
      const none = [hasDefaults(), await readDefaults()];

      Object.defineProperty((window as OsWindow).os, "catalogs", {
        configurable: true,
        value: {},
      });

      expect(none).toStrictEqual([false, []]);
      expect(hasDefaults()).toBe(false);
      await expect(readDefaults()).resolves.toStrictEqual([]);
      await expect(hideDefault("free-videos")).rejects.toMatchObject({
        code: "unsupported",
      });
      expect(fake.requests).toStrictEqual([]);
    });

    it("are those of AutoTube's kind that are catalogs, read, in the OS's order, hidden or not, each id once", async () => {
      fake.defaults = [
        given(),
        given({ id: "flash", kind: "flash" }),
        given({ id: "broken", text: "{ not json" }),
        given({ id: "old", text: JSON.stringify({ version: 2, videos: [] }) }),
        given({ from: "pack", hidden: true, id: "classics", title: " " }),
        given({ title: "Twice" }),
      ];

      const read = await readDefaults();

      expect(hasDefaults()).toBe(true);
      expect(
        read.map(({ from, hidden, id, title }) => [id, title, from, hidden])
      ).toStrictEqual([
        ["free-videos", "Free videos", "os", false],
        ["classics", "Free videos", "pack", true],
      ]);
      expect(read[0].catalog.videos.map(({ title }) => title)).toStrictEqual([
        "Night",
      ]);
    });

    it("are read from an answer that gives them under its catalogs, and are none when the OS fails", async () => {
      const catalogs = (window as OsWindow).os?.catalogs;

      Object.defineProperty((window as OsWindow).os, "catalogs", {
        configurable: true,
        value: {
          ...catalogs,
          defaults: () => Promise.resolve({ catalogs: [given()] }),
        },
      });

      const wrapped = await readDefaults();

      Object.defineProperty((window as OsWindow).os, "catalogs", {
        configurable: true,
        value: {
          ...catalogs,
          defaults: () => Promise.reject(osError("unreachable")),
        },
      });

      expect(wrapped.map(({ id }) => id)).toStrictEqual(["free-videos"]);
      await expect(readDefaults()).resolves.toStrictEqual([]);
    });

    it("are heard of as the hidden ones change, until that is stopped", () => {
      fake.defaults = [given()];

      const heard = jest.fn();
      const stop = onDefaultsChange(heard);

      fake.changeDefaults((current) =>
        current.map((listed) => ({ ...listed, hidden: true }))
      );
      stop();
      fake.changeDefaults((current) =>
        current.map((listed) => ({ ...listed, hidden: false }))
      );

      expect(heard).toHaveBeenCalledTimes(1);
    });
  });

  describe("what is learned of a default video", () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it("is kept under a key of its own, apart from what is held for the user's catalog, and stays kept", () => {
      const key = sourceKey({ address: LEGO });

      defaultsLearned.hold(key, { duration: 61 }, 5);
      defaultsLearned.hold(key, { duration: 62 }, 6);

      expect(defaultsLearned.entries()).toStrictEqual([
        { at: 6, duration: 62, key },
      ]);
      expect(heldEntries()).toStrictEqual([]);
      expect(localStorage.getItem(DEFAULTS_LEARNED_KEY)).toContain(LEGO);
      expect(
        defaultsLearned.apply(FREE.catalog).catalog.videos[2].duration
      ).toBe(62);
    });
  });
});
