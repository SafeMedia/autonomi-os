import {
  type CatalogAddressFileSystem,
  catalogAddressOf,
  catalogLink,
  copyCatalogLink,
} from "components/apps/AutonomiBrowser/catalogLinks";
import {
  CATALOG_OFFERS,
  craftedCatalogOf,
  IMPORT_INTO_SEARCH_LABEL,
  listsText,
  type OfferedKind,
  offerLabel,
} from "components/apps/AutonomiBrowser/catalogOffers";
import {
  type BuiltInKind,
  KINDS,
  parseCatalogText,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import { recordUploaded, resetSyncRecords } from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import {
  followCatalog,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";


const ADDRESS = "a".repeat(64);
const POINTER = "b".repeat(64);
const PATH = "/Users/Public/Documents/Catalogs/Games.json";

const catalogOf = (
  kind: BuiltInKind,
  title = "Homebrew",
  rest: Record<string, unknown> = {},
  count = 1
): string =>
  serializeCatalog({
    info: KINDS[kind],
    items: Array.from({ length: count }, (_, index) => ({
      extra: {},
      fields: {},
      id: `${KINDS[kind].prefix}-${index}`,
      source: { address: index.toString(16).padStart(64, "0") },
      title: `Item ${index}`,
    })),
    kind,
    rest,
    title,
  });

const files = new Map<string, { bytes: Buffer; mtimeMs: number }>();
const readFile = jest.fn((path: string) => {
  const file = files.get(path);

  return file
    ? Promise.resolve(file.bytes)
    : Promise.reject(new Error("ENOENT"));
});
const fs: CatalogAddressFileSystem = {
  readFile,
  stat: (path: string) => {
    const file = files.get(path);

    return file
      ? Promise.resolve({ mtimeMs: file.mtimeMs, size: file.bytes.length })
      : Promise.reject(new Error("ENOENT"));
  },
};

const putFile = (text: string, mtimeMs = 1000): Buffer => {
  const bytes = Buffer.from(text, "utf8");

  files.set(PATH, { bytes, mtimeMs });

  return bytes;
};

const recordUpload = async (
  bytes: Buffer,
  mtimeMs = 1000,
  dataMap?: string
): Promise<void> => {
  await recordUploaded({
    ...(dataMap ? { dataMap } : { address: ADDRESS }),
    blake3: await blake3Hex(bytes),
    contentType: "application/json",
    mtimeMs,
    name: "Games.json",
    path: PATH,
    size: bytes.length,
    uploadedAt: 2000,
  });
};

describe("catalog links", () => {
  beforeEach(() => {
    window.localStorage.clear();
    files.clear();
    readFile.mockClear();
    resetFollowedCatalogs();
  });

  afterEach(() => {
    resetSyncRecords();
    resetFollowedCatalogs();
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  describe("the link to a catalog", () => {
    it("opens it in the app named, by its address, with its title, on the public OS from an OS only this computer reaches", () => {
      expect(catalogLink(ADDRESS, "Jane's apps", "appstore")).toBe(
        `${PUBLIC_OS_URL}?app=appstore&catalog=${ADDRESS}&title=Jane%27s+apps`
      );
    });

    it("names no app for the Autonomi Browser, and no title when it has none to show", () => {
      expect(catalogLink(ADDRESS, "  ")).toBe(
        `${PUBLIC_OS_URL}?catalog=${ADDRESS}`
      );
      expect(catalogLink(ADDRESS, "Sea\u202E sites")).toBe(
        `${PUBLIC_OS_URL}?catalog=${ADDRESS}&title=Sea+sites`
      );
    });

    it("is copied from the call itself, before anything is awaited, and resolves once it is", async () => {
      const writeText = jest.fn((_text: string) => Promise.resolve());

      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
      });

      const copying = copyCatalogLink(ADDRESS, "Sites");
      const asked = writeText.mock.calls.length;

      await expect(copying).resolves.toBeUndefined();
      expect([asked, writeText.mock.calls]).toStrictEqual([
        1,
        [[`${PUBLIC_OS_URL}?catalog=${ADDRESS}&title=Sites`]],
      ]);
    });

    it("rejects when there is no clipboard, or the browser refuses it", async () => {
      await expect(copyCatalogLink(ADDRESS)).rejects.toThrow(TypeError);

      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("Not allowed")) },
      });

      await expect(copyCatalogLink(ADDRESS)).rejects.toThrow("Not allowed");
    });
  });

  describe("the address a catalog file is shared by", () => {
    it("is the lasting address it is followed at, its file not read", async () => {
      const bytes = putFile(catalogOf("games"));

      await followCatalog({
        bytes,
        catalog: {
          info: KINDS.games,
          items: [],
          kind: "games",
          rest: {},
          title: "Homebrew",
        },
        path: PATH,
        pointer: POINTER,
        state: { counter: "1", target: ADDRESS },
      });

      await expect(catalogAddressOf(fs, PATH)).resolves.toBe(POINTER);
      expect(readFile).not.toHaveBeenCalled();
    });

    it("is none for a file only this computer has, its file not read", async () => {
      putFile(catalogOf("games"));

      await expect(catalogAddressOf(fs, PATH)).resolves.toBeUndefined();
      expect(readFile).not.toHaveBeenCalled();
    });

    it("is the lasting address its file names, once the OS knows the file is on the network: published at it, changed since or not", async () => {
      const published = putFile(
        catalogOf("games", "Homebrew", {
          lasting: { address: POINTER, id: "1".repeat(32) },
        })
      );

      await recordUpload(published);
      putFile(
        catalogOf(
          "games",
          "Homebrew",
          { lasting: { address: POINTER, id: "1".repeat(32) } },
          2
        ),
        5000
      );

      await expect(catalogAddressOf(fs, PATH)).resolves.toBe(POINTER);
    });

    it("is the file's own address while it holds the bytes uploaded, by their time or by their hash", async () => {
      const bytes = putFile(catalogOf("games"));

      await recordUpload(bytes);

      const byTime = await catalogAddressOf(fs, PATH);

      putFile(catalogOf("games"), 9000);

      expect([byTime, await catalogAddressOf(fs, PATH)]).toStrictEqual([
        ADDRESS,
        ADDRESS,
      ]);
    });

    it.each([
      ["of another size", catalogOf("games", "Homebrew", {}, 2)],
      ["of the same size", catalogOf("games", "Homebrow")],
    ])(
      "is none for a file changed since its upload, %s",
      async (_, changed) => {
        await recordUpload(putFile(catalogOf("games")));
        putFile(changed, 9000);

        await expect(catalogAddressOf(fs, PATH)).resolves.toBeUndefined();
      }
    );

    it("is none for a private file, which has no address, or one that cannot be read", async () => {
      const bytes = putFile(catalogOf("games"));

      await recordUpload(
        bytes,
        1000,
        Buffer.from("a data map").toString("base64")
      );

      const privately = await catalogAddressOf(fs, PATH);

      await recordUpload(bytes);
      files.clear();

      expect([privately, await catalogAddressOf(fs, PATH)]).toStrictEqual([
        undefined,
        undefined,
      ]);
    });
  });

  describe("the catalogs the Autonomi Browser offers to their apps", () => {
    const OFFERED: [OfferedKind, string][] = [
      ["addresses", IMPORT_INTO_SEARCH_LABEL],
      ["apps", "Open in App Store"],
      ["documents", "Open in PDF"],
      ["flash", "Open in Flash Player"],
      ["games", "Open in Emulator"],
      ["programs", "Open in BoxedWine"],
      ["systems", "Open in Virtual x86"],
    ];

    it.each(OFFERED)(
      "are read as the Catalog Crafter reads them: %s, offered by %s",
      (kind, label) => {
        expect([
          craftedCatalogOf(catalogOf(kind, "Homebrew", {}, 2)),
          offerLabel(kind),
          CATALOG_OFFERS[kind].heading.length > 0,
        ]).toStrictEqual([{ count: 2, kind, title: "Homebrew" }, label, true]);
      }
    );

    it.each([
      ["AutoTube's own videos, offered to AutoTube as before", "videos"],
      ["AutoMusic's own songs, offered to AutoMusic as before", "music"],
      ["plain files, which no app of the OS's opens", "files"],
    ] as const)("leave out a catalog of %s", (_, kind) => {
      expect(craftedCatalogOf(catalogOf(kind))).toBeUndefined();
    });

    it("leave out a catalog of a kind its file defines, whatever app it names, and anything that is no catalog", () => {
      const custom = JSON.stringify({
        kind: "recipes",
        recipes: [{ source: { address: ADDRESS }, title: "Soup" }],
        schema: {
          app: { name: "Terminal", pid: "Terminal" },
          fields: [],
          imageKey: "photo",
          itemName: "recipe",
          itemNamePlural: "recipes",
          itemsKey: "recipes",
          name: "Recipes",
        },
        title: "Soups",
        version: 1,
      });

      const read = parseCatalogText(custom);

      expect("catalog" in read && read.catalog.info.app?.pid).toBe("Terminal");
      expect([
        craftedCatalogOf(custom),
        craftedCatalogOf("# A page"),
        craftedCatalogOf('{"version":1,"games":{}}'),
        craftedCatalogOf("[1, 2, 3]"),
      ]).toStrictEqual([undefined, undefined, undefined, undefined]);
    });

    it("say what they list, by their title, or as it with none", () => {
      expect([
        listsText({ count: 12, kind: "games", title: "Homebrew" }),
        listsText({ count: 1, kind: "addresses", title: "" }),
        listsText({ count: 3, kind: "flash", title: "Classics" }),
      ]).toStrictEqual([
        "“Homebrew” lists 12 games.",
        "It lists 1 address.",
        "“Classics” lists 3 movies.",
      ]);
    });
  });
});
