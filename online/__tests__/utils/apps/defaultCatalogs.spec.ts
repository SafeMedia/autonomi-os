import {
  installServedFetch,
  serveCatalogs,
  type ServedCatalog,
  servedFetch,
} from "__tests__/utils/apps/servedCatalogs";
import {
  catalogKey,
  DEFAULT_CATALOGS_INDEX,
  defaultCatalogs,
  defaultCatalogsFor,
  HIDDEN_CATALOGS_KEY,
  hiddenCatalogIds,
  hiddenCatalogs,
  hideCatalog,
  parseDefaultCatalogsIndex,
  resetDefaultCatalogs,
  showCatalog,
  subscribeHiddenCatalogs,
} from "utils/apps/defaultCatalogs";


const SHA256 = "a".repeat(64);

const FLASH: ServedCatalog = {
  app: "ruffle",
  id: "open-flash",
  kind: "flash",
  text: '{\r\n  "version": 1,\r\n  "kind": "flash",\r\n  "movies": []\r\n}\r\n',
  title: "Open Flash",
};
const MUSIC: ServedCatalog = {
  app: "automusic",
  id: "free-music",
  kind: "music",
  text: '{"version":1,"title":"Free music","tracks":[]}',
  title: "Free music",
};
const GAMES: ServedCatalog = {
  app: "Emulator",
  id: "homebrew-games",
  kind: "games",
  text: '{"version":1,"kind":"games","games":[]}',
  title: "Homebrew games",
};

const entry = (overrides: Record<string, unknown> = {}): unknown => ({
  app: "ruffle",
  id: "open-flash",
  kind: "flash",
  path: "ruffle/open-flash.json",
  sha256: SHA256,
  size: 10,
  title: "Open Flash",
  ...overrides,
});

const fetched = (): [string, RequestCache | undefined][] =>
  servedFetch.mock.calls.map(([url, init]) => [url, init?.cache]);

describe("the default catalogs", () => {
  let removeFetch: () => void;

  beforeEach(() => {
    localStorage.clear();
    resetDefaultCatalogs();
    serveCatalogs([FLASH, MUSIC, GAMES]);
    removeFetch = installServedFetch();
  });

  afterEach(() => {
    removeFetch();
    servedFetch.mockClear();
  });

  describe("the index", () => {
    it("lists each catalog as the build writes it", () => {
      expect(
        parseDefaultCatalogsIndex({ catalogs: [entry()], version: 1 })
      ).toStrictEqual([entry()]);
    });

    it("leaves out what is not an entry, and an id given twice after the first", () => {
      expect(
        parseDefaultCatalogsIndex({
          catalogs: [
            entry({ title: "First" }),
            entry({ title: "Again" }),
            entry({ id: "Upper-Case" }),
            entry({ id: "x".repeat(65) }),
            entry({ id: "up", path: "../secret.json" }),
            entry({ id: "abs", path: "/catalogs/a.json" }),
            entry({ id: "not-json", path: "ruffle/a.txt" }),
            entry({ id: "sha", sha256: "A".repeat(64) }),
            entry({ id: "empty", size: 0 }),
            entry({ id: "huge", size: 16 * 1024 ** 2 + 1 }),
            entry({ id: "long", title: "x".repeat(81) }),
            entry({ id: "hidden", title: "Open\u202EFlash" }),
            entry({ app: "../x", id: "app" }),
            entry({ id: "kind", kind: "Flash" }),
            "not an entry",
          ],
          version: 1,
        })
      ).toStrictEqual([entry({ title: "First" })]);
    });

    it("is nothing of another version or shape", () => {
      expect(
        parseDefaultCatalogsIndex({ catalogs: [entry()], version: 2 })
      ).toStrictEqual([]);
      expect(parseDefaultCatalogsIndex([entry()])).toStrictEqual([]);
      expect(parseDefaultCatalogsIndex(undefined)).toStrictEqual([]);
    });
  });

  describe("the catalogs", () => {
    it("are read once a page, revalidated, each with its text and its JSON, in the index's order", async () => {
      const first = await defaultCatalogs();

      expect(
        first.map(({ app, id, json, kind, path, text, title }) => [
          app,
          id,
          kind,
          title,
          path,
          text,
          json,
        ])
      ).toStrictEqual(
        [FLASH, MUSIC, GAMES].map(({ app, id, kind, text, title }) => [
          app,
          id,
          kind,
          title,
          `${app}/${id}.json`,
          text,
          JSON.parse(text) as unknown,
        ])
      );

      await defaultCatalogs();

      expect(fetched()).toStrictEqual([
        [DEFAULT_CATALOGS_INDEX, "no-cache"],
        ["/catalogs/ruffle/open-flash.json", "no-cache"],
        ["/catalogs/automusic/free-music.json", "no-cache"],
        ["/catalogs/Emulator/homebrew-games.json", "no-cache"],
      ]);
    });

    it("of an app, or of a kind, are the only ones read", async () => {
      const music = await defaultCatalogsFor({ app: "automusic" });
      const games = await defaultCatalogsFor({ kind: "games" });
      const none = await defaultCatalogsFor({
        app: "automusic",
        kind: "games",
      });

      expect(
        [music, games, none].map((list) => list.map(({ id }) => id))
      ).toStrictEqual([["free-music"], ["homebrew-games"], []]);
      expect(fetched().map(([url]) => url)).toStrictEqual([
        DEFAULT_CATALOGS_INDEX,
        "/catalogs/automusic/free-music.json",
        "/catalogs/Emulator/homebrew-games.json",
      ]);
    });

    it("leave out one whose bytes are not the ones listed, or that is not JSON", async () => {
      serveCatalogs([
        { ...FLASH, sha256: SHA256 },
        { ...MUSIC, text: "{ not json" },
        GAMES,
      ]);

      await expect(
        defaultCatalogs().then((list) => list.map(({ id }) => id))
      ).resolves.toStrictEqual(["homebrew-games"]);
    });

    it("are the browser's copies when the site cannot be reached", async () => {
      const served = servedFetch.getMockImplementation();

      if (!served) throw new Error("servedFetch serves nothing");

      servedFetch
        .mockRejectedValueOnce(new Error("offline"))
        .mockImplementationOnce(served)
        .mockRejectedValueOnce(new Error("offline"));

      await expect(
        defaultCatalogsFor({ app: "ruffle" }).then((list) =>
          list.map(({ id }) => id)
        )
      ).resolves.toStrictEqual(["open-flash"]);
      expect(fetched()).toStrictEqual([
        [DEFAULT_CATALOGS_INDEX, "no-cache"],
        [DEFAULT_CATALOGS_INDEX, "force-cache"],
        ["/catalogs/ruffle/open-flash.json", "no-cache"],
        ["/catalogs/ruffle/open-flash.json", "force-cache"],
      ]);
    });

    it("are none while they cannot be had at all, and read again at the next call", async () => {
      removeFetch();

      await expect(defaultCatalogs()).resolves.toStrictEqual([]);

      removeFetch = installServedFetch();

      await expect(defaultCatalogs().then((list) => list.length)).resolves.toBe(
        3
      );
    });
  });

  describe("the catalogs hidden", () => {
    it("are kept by app and id in localStorage, the same set until they change, and told to listeners", () => {
      const listener = jest.fn();
      const unsubscribe = subscribeHiddenCatalogs(listener);
      const before = hiddenCatalogs();

      hideCatalog(catalogKey("ruffle", "open-flash"));
      hideCatalog(catalogKey("Emulator", "homebrew-games"));
      hideCatalog(catalogKey("ruffle", "open-flash"));
      hideCatalog("no key");

      expect(hiddenCatalogs()).toStrictEqual(
        new Set(["ruffle:open-flash", "Emulator:homebrew-games"])
      );
      expect(hiddenCatalogs()).toBe(hiddenCatalogs());
      expect(before).not.toBe(hiddenCatalogs());
      expect(
        JSON.parse(localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? "")
      ).toStrictEqual({
        "Emulator:homebrew-games": true,
        "ruffle:open-flash": true,
      });
      expect(listener).toHaveBeenCalledTimes(2);
      unsubscribe();
    });

    it("are shown again one by one, nothing kept once none is hidden", () => {
      hideCatalog("ruffle:open-flash");
      hideCatalog("ruffle:classics");
      showCatalog("ruffle:open-flash");
      showCatalog("ruffle:not-hidden");

      expect(hiddenCatalogIds("ruffle")).toStrictEqual(new Set(["classics"]));

      showCatalog("ruffle:classics");

      expect(localStorage.getItem(HIDDEN_CATALOGS_KEY)).toBeNull();
    });

    it("give each app its own ids", () => {
      hideCatalog("autotube:free-videos");
      hideCatalog("autotube-two:free-videos");

      expect(hiddenCatalogIds("autotube")).toStrictEqual(
        new Set(["free-videos"])
      );
      expect(hiddenCatalogIds("automusic")).toStrictEqual(new Set());
    });

    it("are heard of from another tab, and read again then, a clear of the storage too", () => {
      const listener = jest.fn();
      const unsubscribe = subscribeHiddenCatalogs(listener);

      localStorage.setItem(
        HIDDEN_CATALOGS_KEY,
        JSON.stringify({ "bad key": true, "PDF:open-library": true })
      );
      window.dispatchEvent(
        new StorageEvent("storage", { key: HIDDEN_CATALOGS_KEY })
      );

      expect(hiddenCatalogs()).toStrictEqual(new Set(["PDF:open-library"]));

      localStorage.clear();
      // eslint-disable-next-line unicorn/no-null
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
      window.dispatchEvent(new StorageEvent("storage", { key: "other" }));

      expect(hiddenCatalogs()).toStrictEqual(new Set());
      expect(listener).toHaveBeenCalledTimes(2);
      unsubscribe();
    });

    it("read as none from storage that holds no list of them", () => {
      localStorage.setItem(HIDDEN_CATALOGS_KEY, "[1, 2]");

      expect(hiddenCatalogs()).toStrictEqual(new Set());

      resetDefaultCatalogs();
      localStorage.setItem(HIDDEN_CATALOGS_KEY, "{ not json");

      expect(hiddenCatalogs()).toStrictEqual(new Set());
    });
  });
});
