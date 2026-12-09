import { serializeCatalog } from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import { EMULATOR_LIBRARY } from "components/apps/Emulator/library/config";
import {
  DEFAULT_FOLDER,
  folderGames,
  isRomName,
  type LibraryFileSystem,
  librarySections,
  romExtensions,
  romFileName,
  supportedSystems,
  systemNamed,
  systemOfFile,
} from "components/apps/Emulator/library/games";
import { ndsIcon } from "components/apps/Emulator/library/ndsIcon";
import { bitmapDataUrl, tileColors } from "components/system/Library/covers";
import {
  handedSection,
  isCatalogFile,
  systemWordOf,
  touchesLibrary,
} from "components/system/Library/items";
import {
  clearRecent,
  noteRecent,
  readRecent,
  RECENT_MOST,
  recentTitleOf,
} from "components/system/Library/recent";
import { CATALOG_NOT_READ_TEXT } from "components/system/Library/texts";
import { type FileChange } from "contexts/fileSystem/fileChanges";


const RECENT_KEY = EMULATOR_LIBRARY.recentKey;

const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";

const ndsRom = (): Uint8Array => {
  const banner = 0x200;
  const rom = new Uint8Array(banner + 0x240);
  const view = new DataView(rom.buffer);

  view.setUint32(0x68, banner, true);
  rom.fill(0x11, banner + 0x20, banner + 0x220);
  view.setUint16(banner + 0x220 + 2, 0x001f, true);

  return rom;
};

describe("the systems the emulator plays", () => {
  it("come from the emulator's own list, with their file extensions and cores", () => {
    const systems = supportedSystems();

    expect(systems.length).toBeGreaterThan(15);
    expect(
      systems.find(({ name }) => name === "Nintendo Entertainment System")
        ?.extensions
    ).toStrictEqual([".nes"]);
    expect(romExtensions()).toContain(".gba");
    expect([
      systemOfFile("Game.GBA"),
      systemOfFile("notes.txt"),
      isRomName("x.sfc"),
    ]).toStrictEqual(["Nintendo Game Boy Advance", undefined, true]);
    expect([
      systemNamed("nes"),
      systemNamed("gbc"),
      systemNamed("Game Boy"),
      systemNamed(undefined),
    ]).toStrictEqual([
      "Nintendo Entertainment System",
      "Nintendo Game Boy Color",
      "Game Boy",
      undefined,
    ]);
  });

  it("knows a system by its core in any letter case: a link carries it in lower case", () => {
    expect(
      ["segaMD", "segamd", "SNES", "gba"].map((core) => systemNamed(core))
    ).toStrictEqual([
      "Sega Genesis / Mega Drive",
      "Sega Genesis / Mega Drive",
      "Super Nintendo Entertainment System",
      "Nintendo Game Boy Advance",
    ]);
  });

  it("names a file's system in a link by its core, else by its extension where the core names another system first, so that the library knows it again", () => {
    const names = [
      "Pong.nes",
      "Sonic.MD",
      "Mario.sfc",
      "Zelda.gb",
      "Tetris DX.gbc",
      "notes.txt",
    ];

    expect(
      names.map((name) => systemWordOf(EMULATOR_LIBRARY, name))
    ).toStrictEqual(["nes", "segamd", "snes", "gb", "gbc", undefined]);
    expect(
      names
        .slice(0, -1)
        .map((name) => systemNamed(systemWordOf(EMULATOR_LIBRARY, name)))
    ).toStrictEqual(names.slice(0, -1).map((name) => systemOfFile(name)));
  });

  it("names the file a game on Autonomi is kept under from its title and its system", () => {
    expect(
      romFileName({
        id: "g",
        source: { address: ADDRESS },
        system: "nes",
        title: "My: Game?",
      })
    ).toBe("My Game.nes");
    expect(
      romFileName({ id: "g", source: { address: ADDRESS }, title: "" })
    ).toBe(ADDRESS.slice(0, 12));
    expect(
      romFileName({ id: "g", source: { path: "/a/b/c.gba" }, title: "x" })
    ).toBe("c.gba");
  });
});

describe("the games found", () => {
  const files = new Map<string, string>([
    [
      "/Users/Public/Documents/Catalogs/Arcade.json",
      serializeCatalog(sampleCatalog("games", "Arcade")),
    ],
    [
      "/Users/Public/Documents/Old/Tools.json",
      serializeCatalog(sampleCatalog("programs", "Tools")),
    ],
    ["/Users/Public/Documents/Old/notes.json", "not JSON"],
    ["/Users/Public/Documents/Games/Pong.nes", "NES"],
    ["/Users/Public/Documents/Games/readme.txt", "text"],
    ["/Users/Public/Documents/Games/Zelda.gba", "GBA"],
  ]);
  const fs: LibraryFileSystem = {
    readdir: (folder) =>
      Promise.resolve(
        [...files.keys()]
          .filter(
            (path) =>
              path.startsWith(`${folder}/`) &&
              !path.slice(folder.length + 1).includes("/")
          )
          .map((path) => path.slice(folder.length + 1))
      ),
    readFile: (path) => {
      const text = files.get(path);

      return text === undefined
        ? Promise.reject(new Error("ENOENT"))
        : Promise.resolve(Buffer.from(text));
    },
    stat: (path) =>
      Promise.resolve({ mtimeMs: 1, size: files.get(path)?.length ?? 0 }),
  };

  it("lists the folder's ROM files, by name, with their system", async () => {
    await expect(folderGames(fs, DEFAULT_FOLDER)).resolves.toStrictEqual([
      {
        id: `folder:${DEFAULT_FOLDER}/Pong.nes`,
        size: 3,
        source: { path: `${DEFAULT_FOLDER}/Pong.nes` },
        system: "Nintendo Entertainment System",
        title: "Pong",
      },
      {
        id: `folder:${DEFAULT_FOLDER}/Zelda.gba`,
        size: 3,
        source: { path: `${DEFAULT_FOLDER}/Zelda.gba` },
        system: "Nintendo Game Boy Advance",
        title: "Zelda",
      },
    ]);
  });

  it("makes a section of each games catalog, its system named the emulator's way, then one of the folder", async () => {
    const sections = await librarySections(fs, DEFAULT_FOLDER);

    expect(
      sections.map(({ items, title }) => [title, items.length])
    ).toStrictEqual([
      ["Arcade", 1],
      ["Your ROMs", 2],
    ]);
    expect(sections[0].items[0]).toMatchObject({
      catalog: { title: "Arcade" },
      system: "Nintendo Entertainment System",
      title: "Your first game",
    });
  });

  it("takes a .json file handed to it for a catalog, and no file it plays", () => {
    expect(
      ["/a/My games.JSON", "/a/Pong.nes", "/a/game.zip", ""].map(isCatalogFile)
    ).toStrictEqual([true, false, false, false]);
  });

  it("makes a section of a games catalog handed to it as its file, as the catalog's own, wherever the file is", async () => {
    const section = await handedSection(
      fs,
      "/Users/Public/Documents/Catalogs/Arcade.json",
      EMULATOR_LIBRARY
    );

    expect([
      section.title,
      section.items.length,
      section.problem,
    ]).toStrictEqual(["Arcade", 1, undefined]);
    expect(section.items[0].id).toBe(
      (await librarySections(fs, DEFAULT_FOLDER))[0].items[0].id
    );
  });

  it("says by its name why a file handed to it lists nothing: a catalog of another kind, a file that is no catalog, a file it cannot read", async () => {
    const sections = await Promise.all(
      [
        "/Users/Public/Documents/Old/Tools.json",
        "/Users/Public/Documents/Old/notes.json",
        "/Users/Public/Documents/Old/gone.json",
      ].map((path) => handedSection(fs, path, EMULATOR_LIBRARY))
    );

    expect(
      sections.map(({ items, problem, title }) => [
        title,
        items.length,
        problem,
      ])
    ).toStrictEqual([
      [
        "Tools.json",
        0,
        "That is a programs catalog, not a games catalog: BoxedWine shows those.",
      ],
      ["notes.json", 0, "That file is not a catalog: it is not a JSON file."],
      ["gone.json", 0, CATALOG_NOT_READ_TEXT],
    ]);
  });
});

describe("the changes the library lists again for", () => {
  const FOLDER = DEFAULT_FOLDER;
  const touches = (change: FileChange, handed?: string): boolean =>
    touchesLibrary(change, EMULATOR_LIBRARY, FOLDER, handed);

  it("are those of a catalog in a folder it reads catalogs from: one saved, told to its folder, moved in or out, removed", () => {
    expect([
      touches({
        path: "/Users/Public/Documents/Catalogs/New.json",
        type: "changed",
      }),
      touches({
        folder: "/Users/Public/Documents/Catalogs",
        newFile: "New.json",
        type: "folder",
      }),
      touches({
        from: "/Users/Public/Documents/Old/New.json",
        to: "/Users/Public/Desktop/New.json",
        type: "moved",
      }),
      touches({ path: "/Users/Public/Downloads/Old.JSON", type: "removed" }),
    ]).toStrictEqual([true, true, true, true]);
  });

  it("are those of the catalog handed to it, of a file it plays in its folder, and of those folders themselves or a folder above them", () => {
    expect([
      touches(
        { path: "/Users/Public/Documents/Old/Mine.json", type: "changed" },
        "/Users/Public/Documents/Old/Mine.json"
      ),
      touches({ path: `${FOLDER}/Zelda.gba`, type: "changed" }),
      touches({ folder: FOLDER, type: "folder" }),
      touches({ path: "/Users/Public/Documents", type: "removed" }),
    ]).toStrictEqual([true, true, true, true]);
  });

  it("are no others: a file it does not play in its folder, a .json file elsewhere, a catalog folder's other files", () => {
    expect([
      touches({ path: `${FOLDER}/readme.txt`, type: "changed" }),
      touches({
        path: "/Users/Public/Documents/Old/Mine.json",
        type: "changed",
      }),
      touches({
        folder: "/Users/Public/Documents/Catalogs",
        newFile: "notes.txt",
        type: "folder",
      }),
      touches({ path: "/Users/Public/Pictures/cat.png", type: "removed" }),
      touches({ folder: "/", newFile: "EmulatorJs_Pong", type: "folder" }),
    ]).toStrictEqual([false, false, false, false, false]);
  });
});

describe("the games played before", () => {
  beforeEach(() => {
    clearRecent(RECENT_KEY);
  });

  it("are kept newest first, each once, at most twelve", () => {
    noteRecent(RECENT_KEY, { source: { path: "/g/a.nes" }, title: "A" });
    noteRecent(RECENT_KEY, {
      source: { address: ADDRESS },
      system: "nes",
      title: "B",
    });
    noteRecent(RECENT_KEY, { source: { path: "/g/a.nes" }, title: "A again" });

    expect(readRecent(RECENT_KEY).map(({ title }) => title)).toStrictEqual([
      "A again",
      "B",
    ]);

    for (let index = 0; index < 20; index += 1) {
      noteRecent(RECENT_KEY, {
        source: { path: `/g/${index}.nes` },
        title: String(index),
      });
    }
    expect(readRecent(RECENT_KEY)).toHaveLength(RECENT_MOST);
    expect(readRecent(RECENT_KEY)[0].title).toBe("19");
  });

  it("know the title a file was played under, a catalog's for its game: none for a file not played lately", () => {
    noteRecent(RECENT_KEY, {
      source: { path: "/g/thwaite.nes" },
      title: "Thwaite ",
    });

    expect([
      recentTitleOf(RECENT_KEY, "/g/thwaite.nes"),
      recentTitleOf(RECENT_KEY, "/g/other.nes"),
    ]).toStrictEqual(["Thwaite", undefined]);
  });

  it("reads nothing from storage that is not a list of games", () => {
    localStorage.setItem("emulator-recent", '{"no": "list"}');
    expect(readRecent(RECENT_KEY)).toStrictEqual([]);
    localStorage.setItem("emulator-recent", '[{"title": 5}]');
    expect(readRecent(RECENT_KEY)).toStrictEqual([]);
  });
});

describe("the pictures", () => {
  it("reads a DS ROM's icon as a 32 by 32 bitmap, and nothing from a ROM with none", () => {
    const icon = ndsIcon(ndsRom());
    const bytes = Buffer.from((icon ?? "").split(",")[1] ?? "", "base64");

    expect(icon?.startsWith("data:image/bmp;base64,")).toBe(true);
    expect([
      bytes.toString("ascii", 0, 2),
      bytes.readInt32LE(18),
      bytes.readInt32LE(22),
    ]).toStrictEqual(["BM", 32, 32]);
    expect([bytes[54], bytes[55], bytes[56]]).toStrictEqual([0, 0, 255]);
    expect(ndsIcon(new Uint8Array(16))).toBeUndefined();
  });

  it("makes a bitmap of any size, and the same colours for the same title", () => {
    expect(
      bitmapDataUrl(1, 1, Uint8Array.from([1, 2, 3])).length
    ).toBeGreaterThan(60);
    expect(tileColors("Pong")).toStrictEqual(tileColors("Pong"));
    expect(tileColors("Pong")).not.toStrictEqual(tileColors("Zelda"));
  });
});
