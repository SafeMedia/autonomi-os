import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as builder from "scripts/buildPacks";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import { legacyAppPid } from "utils/apps/registryState";
import { unzipPackSync } from "utils/apps/zip";


type Handler = (event?: Record<string, unknown>) => unknown;
type SaveRecords = (name: unknown, score: unknown) => string;
type Init = jest.Mock<void, [() => void, SaveRecords]>;
type Game = { init: Init; levels?: string };
type Permission = { key: string };
type DxBallManifest = AppManifest & { bootstrap?: unknown; eval?: unknown };

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs/dx-ball");
const APP_DIR = join(ROOT, "apps/DX-Ball");
const BUILT_ZIP = join(ROOT, "public/packs/dx-ball.zip");
const LEVEL_SIZE = 400;
const COPYRIGHT_LINES = [
  "Copyright  1996-98  by Michael P. Welch,  All Rights Reserved.",
  "You may freely distribute this game so long as it's not sold for profit without the author's written consent.",
];

const readText = (path: string): string =>
  readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const packText = (name: string): string => readText(join(PACK_DIR, name));

const ADAPTER = readFileSync(join(PACK_DIR, "adapter.js"), "utf8");
const GAME = readText(join(APP_DIR, "game.js"));
const MANIFEST = JSON.parse(packText("manifest.json")) as DxBallManifest;
const { PACKS } = builder as unknown as {
  PACKS: Record<string, Record<string, unknown>>;
};
const testWindow = window as unknown as Record<string, unknown>;

const runScript = (source: string): void => {
  // eslint-disable-next-line no-eval
  (0, eval)(source);
};

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 10);
  });

const levelBytes = (levels: number): Uint8Array =>
  Uint8Array.from({ length: levels * LEVEL_SIZE }, (_, index) => index % 256);

const codes = (text: string): number[] =>
  Array.from(text, (character) => character.codePointAt(0) ?? -1);

describe("the DX-Ball adapter", () => {
  let handlers: Map<string, Handler>;
  let game: Game;
  let read: jest.Mock<Promise<ArrayBuffer>, [string]>;
  let error: jest.SpyInstance;

  const install = (
    file: Promise<ArrayBuffer> = Promise.resolve(
      levelBytes(2).buffer as ArrayBuffer
    )
  ): void => {
    handlers = new Map();
    game = { init: jest.fn() };
    read = jest.fn<Promise<ArrayBuffer>, [string]>(() => file);
    testWindow.DXBall = game;
    testWindow.os = {
      files: { read },
      on: (type: string, handler: Handler) => handlers.set(type, handler),
    };
    runScript(ADAPTER);
  };

  const startedGame = async (): Promise<SaveRecords> => {
    install();
    await flush();

    return game.init.mock.calls[0][1];
  };

  beforeEach(() => {
    error = jest.spyOn(console, "error").mockReturnValue(undefined);
    localStorage.clear();
  });

  afterEach(() => {
    delete testWindow.os;
    delete testWindow.DXBall;
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it("paces the frames the game asks for to sixty a second, whatever the display's rate", async () => {
    let callbacks: FrameRequestCallback[] = [];
    let clock = 0;

    jest
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback: FrameRequestCallback) =>
        callbacks.push(callback)
      );

    const loopRuns = (hertz: number, frames: number): number => {
      const loop: jest.Mock<number, []> = jest.fn(() =>
        window.requestAnimationFrame(loop)
      );

      callbacks = [];
      window.requestAnimationFrame(loop);
      for (let frame = 0; frame < frames; frame += 1) {
        clock += 1000 / hertz;
        for (const callback of callbacks.splice(0)) callback(clock);
      }

      return loop.mock.calls.length;
    };

    install();
    await flush();

    expect(loopRuns(60, 120)).toBe(120);
    expect(Math.abs(loopRuns(120, 240) - 120)).toBeLessThanOrEqual(1);
    expect(Math.abs(loopRuns(144, 288) - 120)).toBeLessThanOrEqual(2);
    expect(loopRuns(30, 60)).toBe(60);
  });

  it("does nothing without the OS bridge or without the game", () => {
    testWindow.DXBall = { init: jest.fn() };
    runScript(ADAPTER);

    expect((testWindow.DXBall as Game).init).not.toHaveBeenCalled();

    delete testWindow.DXBall;
    testWindow.os = { files: { read: jest.fn() }, on: jest.fn() };

    expect(() => runScript(ADAPTER)).not.toThrow();
    expect(
      (testWindow.os as { files: { read: jest.Mock } }).files.read
    ).not.toHaveBeenCalled();
  });

  it("reads the level file from the pack before it starts the game", async () => {
    install();

    expect(read).toHaveBeenCalledWith("default.bds");
    expect(game.init).not.toHaveBeenCalled();

    await flush();

    expect(game.init).toHaveBeenCalledTimes(1);
  });

  it("hands the levels over as one character per byte", async () => {
    install();
    await flush();

    expect(codes(game.levels ?? "")).toStrictEqual([...levelBytes(2)]);
  });

  it("gives the game a loaded callback and its high score hook", async () => {
    install();
    await flush();

    const [loaded, saveRecords] = game.init.mock.calls[0];

    expect(loaded()).toBeUndefined();
    expect(saveRecords("", "")).toBe("\r");
  });

  it.each([
    ["an empty level file", 0],
    ["a level file that ends inside a level", LEVEL_SIZE + 1],
  ])("does not start the game with %s", async (_label, size) => {
    install(Promise.resolve(new ArrayBuffer(size)));
    await flush();

    expect(game.init).not.toHaveBeenCalled();
    expect(game.levels).toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      "[dx-ball] could not start the game: default.bds does not hold whole levels"
    );
  });

  it("does not start the game when the pack has no level file", async () => {
    install(Promise.reject(new Error("default.bds is not in the pack")));
    await flush();

    expect(game.init).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      "[dx-ball] could not start the game: default.bds is not in the pack"
    );
  });

  it("keeps the high score table in the app's storage, best first", async () => {
    const saveRecords = await startedGame();

    expect(saveRecords("ann", 300)).toBe("0&300&ann\r");
    expect(saveRecords("bob", 1200)).toBe("0&1200&bob\r1&300&ann\r");
    expect(saveRecords("cy", 300)).toBe("0&1200&bob\r1&300&ann\r2&300&cy\r");
    expect(localStorage.getItem("records")).toBe(
      "0&1200&bob\r1&300&ann\r2&300&cy"
    );
  });

  it("starts from the table kept in storage", async () => {
    localStorage.setItem("records", "0&5000&kept");

    const saveRecords = await startedGame();

    expect(saveRecords("new", 70)).toBe("0&5000&kept\r1&70&new\r");
  });

  it("adds nothing when the game asks again to scroll the table", async () => {
    const saveRecords = await startedGame();

    saveRecords("ann", 300);

    const setItem = jest.spyOn(Storage.prototype, "setItem");

    expect(saveRecords("", "")).toBe("0&300&ann\r");
    expect(saveRecords(undefined, 0)).toBe("0&300&ann\r");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("still answers the game when the storage is full", async () => {
    const saveRecords = await startedGame();

    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(saveRecords("ann", 300)).toBe("0&300&ann\r");
    expect(error).toHaveBeenCalledWith(
      "[dx-ball] could not keep the high scores: full"
    );
  });

  it("gives the frame the keyboard when its window comes to the front", () => {
    const focus = jest.spyOn(window, "focus").mockImplementation();

    install();
    handlers.get("focus")?.({ type: "focus" });

    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe("game.js in the DX-Ball pack", () => {
  it("finds its files relative to the pack", () => {
    expect(GAME).toContain('  basePath: ".",\n');
    expect(GAME).not.toMatch(/\/Program(?: |%20)Files\//);
  });

  it("reads its levels from what the adapter hands over", () => {
    expect(GAME).toContain(
      'file = window.DXBall.levels ?? _0x56c3x13(window.DXBall.basePath + "/default.bds"),'
    );
  });

  it("keeps its synchronous request only as the fallback", () => {
    expect(GAME.match(/\["open"\]\("GET", [^,]+, !1\)/g)).toHaveLength(1);
    expect(GAME.match(/_0x56c3x13\(/g)).toHaveLength(2);
    expect(GAME).toContain("function _0x56c3x13(_0x56c3xc)");
  });

  it("names only files that are in its folder", () => {
    const images = Array.from(
      GAME.matchAll(/basePath \+ "\/(images\/[\w.]+)"/g),
      ([, path]) => path
    );
    const fonts = Array.from(
      GAME.matchAll(/\["([\w.]+\.sbk)", \d, \d+\]/g),
      ([, path]) => path
    );
    const sounds = Array.from(
      /audioName = \[([^\]]+)\]/.exec(GAME)?.[1].matchAll(/"([^"]+)"/g) ?? [],
      ([, name]) =>
        name.endsWith("3") ? `audio/sound/${name}` : `audio/sfx/wav/${name}.wav`
    );
    const named = [...images, ...fonts, ...sounds, "default.bds"];

    expect([images.length, fonts.length, sounds.length]).toStrictEqual([
      6, 7, 32,
    ]);
    expect(
      named.filter((path) => !existsSync(join(APP_DIR, ...path.split("/"))))
    ).toStrictEqual([]);
  });
});

describe("the DX-Ball pack", () => {
  it("has a manifest the OS accepts", () => {
    expect(validateManifest(MANIFEST)).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
    expect([MANIFEST.id, MANIFEST.name, MANIFEST.publisher]).toStrictEqual([
      "dx-ball",
      "DX-Ball",
      "Autonomi OS",
    ]);
  });

  it("asks only for sound and its own storage", () => {
    expect(
      (MANIFEST.permissions as Permission[]).map(({ key }) => key)
    ).toStrictEqual(["audio", "storage"]);
  });

  it("needs no generated code, WebAssembly or Emscripten hooks", () => {
    expect([MANIFEST.eval, MANIFEST.wasm, MANIFEST.bootstrap]).toStrictEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("opens a 640 x 480 window that keeps its shape, once", () => {
    expect(MANIFEST.window).toStrictEqual({
      defaultSize: { height: 480, width: 640 },
      lockAspectRatio: true,
      singleton: true,
    });
  });

  it("is built from apps/DX-Ball with the OS's DX-Ball icon", () => {
    expect(PACKS["dx-ball"]).toStrictEqual({
      folder: "DX-Ball",
      icon: "dxball.webp",
    });
    expect(existsSync(join(APP_DIR, "game.js"))).toBe(true);
    expect(existsSync(join(ROOT, "public/Program Files/DX-Ball"))).toBe(false);
  });

  it("draws on the canvas the game looks for, and then loads the game", () => {
    const page = packText("index.html");

    expect(page).toContain('<canvas id="dx-ball"');
    expect(page.indexOf('<canvas id="dx-ball"')).toBeLessThan(
      page.indexOf('<script src="game.js"></script>')
    );
  });
});

describe("the DX-Ball pack's notices", () => {
  it("quotes the copyright and distribution lines the game shows", () => {
    const licence = packText("LICENSE.txt");

    for (const line of COPYRIGHT_LINES) {
      expect(GAME).toContain(`"${line}"`);
      expect(licence).toContain(line);
    }
  });

  it("says that Autonomi OS publishes it, as packs/publishing.json does", () => {
    const licence = packText("LICENSE.txt").replaceAll(/\s+/g, " ");
    const publishing = JSON.parse(
      readText(join(ROOT, "packs/publishing.json"))
    ) as Record<string, { publishedBy?: string }>;

    expect(publishing["dx-ball"]?.publishedBy).toBe("self");
    expect(licence).toContain(
      "Autonomi OS publishes this pack under the terms above"
    );
    expect(licence).not.toContain("does not publish");
  });

  it("covers the pack's own files with the repository's licence", () => {
    const repositoryLicence = readText(join(ROOT, "LICENSE")).trim();

    expect(
      packText("THIRD_PARTY_NOTICES.txt").trim().endsWith(repositoryLicence)
    ).toBe(true);
  });

  it("lists each change made to the game as it now reads", () => {
    const changed = Array.from(
      packText("CHANGES.txt").matchAll(/^ {3}Now: {2}(.+)$/gm),
      ([, line]) => line
    );

    expect(changed).toHaveLength(2);
    expect(changed.filter((line) => !GAME.includes(line))).toStrictEqual([]);
  });

  it("ships the same files in its built zip (ours without their comments), if one is built", () => {
    if (!existsSync(BUILT_ZIP)) return;

    const { files } = unzipPackSync(new Uint8Array(readFileSync(BUILT_ZIP)));
    const sources = [
      ...[
        "adapter.js",
        "CHANGES.txt",
        "index.html",
        "LICENSE.txt",
        "manifest.json",
        "THIRD_PARTY_NOTICES.txt",
      ].map((name) => [name, join(PACK_DIR, name)]),
      ["game.js", join(APP_DIR, "game.js")],
      ["default.bds", join(APP_DIR, "default.bds")],
    ];

    const { withoutOurComments } = builder as unknown as {
      withoutOurComments: (data: Buffer, path: string, id: string) => Buffer;
    };
    const expected = (name: string, path: string): Buffer =>
      name === "adapter.js" || name === "index.html"
        ? withoutOurComments(readFileSync(path), name, "dx-ball")
        : readFileSync(path);

    expect(
      sources
        .filter(([name, path]) => {
          const built = files.get(name);

          return !built || !Buffer.from(built).equals(expected(name, path));
        })
        .map(([name]) => name)
    ).toStrictEqual([]);
  });
});

describe("the OS, with DX-Ball as a pack", () => {
  it("opens links made for the old built-in window as the pack", () => {
    expect(legacyAppPid("DXBall")).toBe("app-dx-ball");
    expect(legacyAppPid("dxball")).toBe("app-dx-ball");
  });

  it("has no built-in window left", () => {
    expect(existsSync(join(ROOT, "components/apps/DX-Ball"))).toBe(false);
    expect(readText(join(ROOT, "contexts/process/directory.ts"))).not.toMatch(
      /DXBall|DX-Ball/
    );
  });

  it("keeps its Start Menu shortcut, which now opens the pack", () => {
    const shortcut = readText(
      join(ROOT, "public/Users/Public/Start Menu/Games/DX-Ball.url")
    );

    expect(shortcut).toMatch(/^BaseURL=app-dx-ball$/m);
    expect(shortcut).toMatch(/^IconFile=\/System\/Icons\/dxball\.webp$/m);
  });

  it("is among the games Search suggests, by its pack id", () => {
    const search = readText(
      join(ROOT, "components/system/Taskbar/Search/index.tsx")
    );

    expect(search).toContain('"app-dx-ball"');
    expect(search).not.toContain('"DXBall"');
  });
});
