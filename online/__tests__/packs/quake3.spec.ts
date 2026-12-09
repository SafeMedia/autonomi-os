import { existsSync, readFileSync } from "fs";
import { join } from "path";
import * as builder from "scripts/buildPacks";
import { validateManifest } from "utils/apps/manifest";
import { isShippedAppId, legacyAppPid } from "utils/apps/registryState";


type Handler = (event?: Record<string, unknown>) => unknown;
type QuakeModule = {
  callMain?: jest.Mock;
  canvas?: HTMLCanvasElement;
  elementPointerLock?: boolean;
  exit?: jest.Mock;
  print?: (text: string) => void;
  printErr?: (text: string) => void;
  setCanvasSize?: jest.Mock;
  viewport?: HTMLElement;
};
type HostWindow = Window &
  typeof globalThis & {
    eval: (code: string) => unknown;
    Module?: QuakeModule;
    os?: unknown;
  };
type Host = { canvas: HTMLCanvasElement; doc: Document; win: HostWindow };
type FakeOs = {
  close: jest.Mock;
  handlers: Map<string, Handler>;
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACK_DIR = join(ROOT, "packs/quake3");
const INDEX_HTML = readFileSync(join(PACK_DIR, "index.html"), "utf8");
const ADAPTER = readFileSync(join(PACK_DIR, "adapter.js"), "utf8");
const MANIFEST = JSON.parse(
  readFileSync(join(PACK_DIR, "manifest.json"), "utf8")
) as Record<string, unknown> & { permissions: { key: string }[] };
const HOST_SCRIPT = /<script>(.*?)<\/script>/s.exec(INDEX_HTML)?.[1] ?? "";
const DATA_FILE = "./Program Files/Quake3/Quake3Game.pk3";
const CONFIG_KEY = "q3config.cfg";
const CONFIG_PATH = "/base/baseq3/q3config.cfg";
const QUIT_LINE = "SDL_Quit called (and ignored)";
const { PACKS } = builder as unknown as {
  PACKS: Record<string, Record<string, unknown>>;
};
const testWindow = window as unknown as Record<string, unknown>;

const runScript = (source: string): void => {
  // eslint-disable-next-line no-eval
  (0, eval)(source);
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const createHost = (prepare?: (win: HostWindow) => void): Host => {
  const iframe = document.createElement("iframe");

  document.body.append(iframe);

  const win = iframe.contentWindow as HostWindow;
  const doc = win.document;

  doc.body.innerHTML = '<canvas id="canvas" tabindex="-1"></canvas>';
  jest.spyOn(win.console, "debug").mockReturnValue(undefined);
  prepare?.(win);
  win.eval(HOST_SCRIPT);

  return { canvas: doc.querySelector("canvas") as HTMLCanvasElement, doc, win };
};

const bodySized =
  (width: number, height: number) =>
  (win: HostWindow): void => {
    const { body } = win.document;

    body.getBoundingClientRect = () => ({ height, width }) as DOMRect;
  };

const moduleOf = (win: HostWindow): QuakeModule => {
  if (!win.Module) throw new Error("the host page did not define Module");

  return win.Module;
};

const startAdapter = (game?: QuakeModule, fs?: unknown): FakeOs => {
  const fake: FakeOs = {
    close: jest.fn(() => Promise.resolve()),
    handlers: new Map(),
  };

  testWindow.os = {
    on: (type: string, handler: Handler) => fake.handlers.set(type, handler),
    window: { close: fake.close },
  };
  testWindow.Module = game ?? { callMain: jest.fn() };
  if (fs !== undefined) testWindow.FS = fs;
  runScript(ADAPTER);

  return fake;
};

const fsWith = (text?: string): { readFile: jest.Mock } => ({
  readFile: jest.fn((path: string) => {
    if (path !== CONFIG_PATH || text === undefined) {
      throw new Error("ENOENT");
    }

    return text;
  }),
});

const gameOf = (): QuakeModule => testWindow.Module as QuakeModule;

describe("the Quake III host page", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    jest.restoreAllMocks();
  });

  it("runs its setup before the game's script, which is the only other one", () => {
    const scripts = INDEX_HTML.match(/<script[^>]*>/g) ?? [];

    expect(scripts).toStrictEqual(["<script>", '<script src="Quake3Game.js">']);
    expect(INDEX_HTML).toContain('<canvas id="canvas"');
    expect(INDEX_HTML).toContain(`<title>${String(MANIFEST.name)}</title>`);
  });

  it("gives the game its canvas, its viewport and pointer lock on click", () => {
    const { canvas, doc, win } = createHost();
    const game = moduleOf(win);

    expect(game.canvas).toBe(canvas);
    expect(game.viewport).toBe(doc.body);
    expect(game.elementPointerLock).toBe(true);
    expect(() => game.print?.("line")).not.toThrow();
  });

  it("gives the game this window as its parent", () => {
    const { win } = createHost();

    expect(win.parent).toBe(win);
  });

  it("asks the pack loader for the data file the game requests by its OS path", () => {
    const open = jest.fn();
    const locateFile = jest.fn(() => "blob:null/pk3");
    const { win } = createHost((frame) => {
      // eslint-disable-next-line no-param-reassign
      frame.XMLHttpRequest.prototype.open = open;
      // eslint-disable-next-line no-param-reassign
      frame.os = { loader: { locateFile } };
    });

    new win.XMLHttpRequest().open("GET", DATA_FILE, true);
    new win.XMLHttpRequest().open("GET", "maps/q3dm1.bsp");

    expect(locateFile).toHaveBeenCalledWith(DATA_FILE);
    expect(open.mock.calls).toStrictEqual([
      ["GET", "blob:null/pk3", true],
      ["GET", "maps/q3dm1.bsp"],
    ]);
  });

  it("answers no gamepads when the frame may not use them", () => {
    const { win } = createHost((frame) => {
      Object.defineProperty(frame.navigator, "getGamepads", {
        configurable: true,
        value: () => {
          throw new frame.DOMException("not allowed", "SecurityError");
        },
        writable: true,
      });
    });

    expect(win.navigator.getGamepads()).toStrictEqual([]);
  });

  it("passes the gamepads on when the frame may use them", () => {
    const { win } = createHost((frame) => {
      Object.defineProperty(frame.navigator, "getGamepads", {
        configurable: true,
        value: () => ["pad"],
        writable: true,
      });
    });

    expect(win.navigator.getGamepads()).toStrictEqual(["pad"]);
  });

  it("lets the game play on when pointer lock is not allowed", () => {
    const { canvas } = createHost((frame) => {
      // eslint-disable-next-line no-param-reassign
      frame.Element.prototype.requestPointerLock = () => {
        throw new frame.DOMException("Blocked pointer lock", "SecurityError");
      };
    });

    expect(() => canvas.requestPointerLock()).not.toThrow();
  });

  it("keeps the pointer lock request when it is allowed", async () => {
    const { canvas } = createHost((frame) => {
      // eslint-disable-next-line no-param-reassign
      frame.Element.prototype.requestPointerLock = () => Promise.resolve();
    });

    await expect(canvas.requestPointerLock()).resolves.toBeUndefined();
  });

  it("draws whole WebGL frames that stay readable", () => {
    const getContext = jest.fn();
    const { canvas } = createHost((frame) => {
      // eslint-disable-next-line no-param-reassign
      frame.HTMLCanvasElement.prototype.getContext = getContext;
    });

    canvas.getContext("webgl", { alpha: false });
    canvas.getContext("2d");

    expect(getContext.mock.calls).toStrictEqual([
      [
        "webgl",
        { alpha: false, desynchronized: false, preserveDrawingBuffer: true },
      ],
      ["2d", undefined],
    ]);
  });

  it("sizes the canvas to the largest 4:3 picture in the window", () => {
    const { canvas } = createHost(bodySized(800, 450));

    expect([canvas.width, canvas.height]).toStrictEqual([600, 450]);
  });

  it("tells the game the new size a moment after the window is resized", async () => {
    const { win } = createHost(bodySized(640, 480));
    const setCanvasSize = jest.fn();

    moduleOf(win).setCanvasSize = setCanvasSize;
    bodySized(1000, 600)(win);
    win.dispatchEvent(new win.Event("resize"));
    win.dispatchEvent(new win.Event("resize"));

    expect(setCanvasSize).not.toHaveBeenCalled();
    await wait(300);
    expect(setCanvasSize.mock.calls).toStrictEqual([[800, 600]]);
  });

  it("keeps the browser's context menu off the canvas", () => {
    const { canvas, win } = createHost();
    const event = new win.MouseEvent("contextmenu", { cancelable: true });

    canvas.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });
});

describe("the Quake III adapter", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockReturnValue(undefined);
    jest.spyOn(window, "focus").mockReturnValue(undefined);
    document.body.innerHTML = '<canvas id="canvas"></canvas>';
  });

  afterEach(() => {
    for (const key of [
      "os",
      "Module",
      "FS",
      "profileData",
      "clearProfileData",
    ]) {
      delete testWindow[key];
    }
    window.localStorage.clear();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("does nothing without the OS bridge", () => {
    const callMain = jest.fn();

    testWindow.Module = { callMain };
    runScript(ADAPTER);

    expect(callMain).not.toHaveBeenCalled();
  });

  it("says so when the game's script did not load", () => {
    const fake = startAdapter({});

    expect(console.error).toHaveBeenCalledWith(
      "[quake3] Quake3Game.js did not load"
    );
    expect(fake.handlers.size).toBe(0);
  });

  it("starts the game once, with no arguments", () => {
    const callMain = jest.fn();
    const fake = startAdapter({ callMain });

    expect(callMain.mock.calls).toStrictEqual([[[]]]);
    expect([...fake.handlers.keys()].sort()).toStrictEqual([
      "closing",
      "focus",
    ]);
  });

  it("says so when the game does not start", () => {
    startAdapter({
      callMain: jest.fn(() => {
        throw new Error("abort");
      }),
    });

    expect(console.error).toHaveBeenCalledWith(
      "[quake3] the game did not start: abort"
    );
  });

  it("closes the window once when the game quits, and still prints", () => {
    const print = jest.fn();
    const fake = startAdapter({ callMain: jest.fn(), print });

    gameOf().print?.(QUIT_LINE);
    gameOf().print?.(QUIT_LINE);

    expect(fake.close).toHaveBeenCalledTimes(1);
    expect(print.mock.calls).toStrictEqual([[QUIT_LINE], [QUIT_LINE]]);
  });

  it("passes other console lines on without closing", () => {
    const print = jest.fn();
    const fake = startAdapter({ callMain: jest.fn(), print });

    gameOf().print?.("----- Client Initialization -----");

    expect(print).toHaveBeenCalledWith("----- Client Initialization -----");
    expect(fake.close).not.toHaveBeenCalled();
  });

  it("keeps the settings before it asks to close the window", () => {
    const fake = startAdapter(
      { callMain: jest.fn() },
      fsWith('seta name "player"\n')
    );
    const setItem = jest.spyOn(Storage.prototype, "setItem");

    gameOf().print?.(QUIT_LINE);

    expect(setItem).toHaveBeenCalledWith(CONFIG_KEY, 'seta name "player"\n');
    expect(setItem.mock.invocationCallOrder[0]).toBeLessThan(
      fake.close.mock.invocationCallOrder[0]
    );
  });

  it("keeps the settings when the window closes", async () => {
    const fake = startAdapter(
      { callMain: jest.fn() },
      fsWith("seta r_mode -2")
    );

    await fake.handlers.get("closing")?.({ type: "closing" });

    expect(window.localStorage.getItem(CONFIG_KEY)).toBe("seta r_mode -2");
  });

  it("stops the game when the window closes, after keeping the settings", async () => {
    const exit = jest.fn(() => {
      throw new Error("Program terminated with exit(0)");
    });
    const print = jest.fn();
    const fake = startAdapter(
      { callMain: jest.fn(), exit, print },
      fsWith("seta r_mode -2")
    );
    const setItem = jest.spyOn(Storage.prototype, "setItem");

    await fake.handlers.get("closing")?.({ type: "closing" });
    gameOf().print?.(QUIT_LINE);

    expect(exit.mock.calls).toStrictEqual([[0]]);
    expect(setItem.mock.invocationCallOrder[0]).toBeLessThan(
      exit.mock.invocationCallOrder[0]
    );
    expect(fake.close).not.toHaveBeenCalled();
    expect(print).toHaveBeenCalledWith(QUIT_LINE);
  });

  it("keeps the settings every half minute, only when they changed", () => {
    jest.useFakeTimers();

    const fs = fsWith("seta sensitivity 5");
    const setItem = jest.spyOn(Storage.prototype, "setItem");

    startAdapter({ callMain: jest.fn() }, fs);
    jest.advanceTimersByTime(29_000);
    expect(setItem).not.toHaveBeenCalled();
    jest.advanceTimersByTime(31_000);
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["not written yet", undefined],
    ["empty", ""],
    ["too long", "x".repeat(64 * 1024 + 1)],
  ])("keeps nothing when the config is %s", async (_, text) => {
    const fake = startAdapter({ callMain: jest.fn() }, fsWith(text));

    await fake.handlers.get("closing")?.({ type: "closing" });

    expect(window.localStorage.getItem(CONFIG_KEY)).toBeNull();
  });

  it("hands kept settings back for the game to write into its config", () => {
    window.localStorage.setItem(CONFIG_KEY, 'seta name "BenchPlayer"\n');
    startAdapter();

    expect(testWindow.profileData).toBe('seta name "BenchPlayer"\n');
    (testWindow.clearProfileData as () => void)();
    expect(testWindow.profileData).toBeUndefined();
  });

  it("hands nothing back when the kept settings are unusable", () => {
    window.localStorage.setItem(CONFIG_KEY, "x".repeat(64 * 1024 + 1));
    startAdapter();

    expect(testWindow.profileData).toBeUndefined();
  });

  it("puts the keyboard on the canvas when the window gets the focus", () => {
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const focus = jest.spyOn(canvas, "focus");
    const fake = startAdapter({ callMain: jest.fn(), canvas });

    fake.handlers.get("focus")?.({ type: "focus" });

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe("the Quake III pack", () => {
  it("is a valid manifest that the OS accepts", () => {
    expect(validateManifest(MANIFEST)).toMatchObject({ ok: true });
    expect([MANIFEST.id, MANIFEST.name, MANIFEST.publisher]).toStrictEqual([
      "quake3",
      "Quake III Arena",
      "Autonomi OS",
    ]);
  });

  it("asks for what the game uses", () => {
    expect(MANIFEST.permissions.map(({ key }) => key)).toStrictEqual([
      "pointerLock",
      "fullscreen",
      "audio",
      "gamepad",
      "storage",
    ]);
    expect(MANIFEST.window).toStrictEqual({
      defaultSize: { height: 480, width: 640 },
      lockAspectRatio: true,
    });
  });

  it("allows eval for the asm.js build and keeps IDBFS in memory", () => {
    expect(MANIFEST.eval).toBe(true);
    expect(MANIFEST.wasm).toBeUndefined();
    expect(MANIFEST.bootstrap).toStrictEqual({ idbfs: "memfs" });
  });

  it("is built from apps/Quake3 with its own icon, which the OS no longer carries", () => {
    expect(PACKS.quake3).toStrictEqual({
      folder: "Quake3",
      icon: "quake3.webp",
    });
    expect(existsSync(join(PACK_DIR, "icon.webp"))).toBe(true);
    expect(
      existsSync(join(ROOT, "public/System/Icons/144x144/quake3.webp"))
    ).toBe(false);
  });

  it("replaces the built-in app", () => {
    const directory = readFileSync(
      join(ROOT, "contexts/process/directory.ts"),
      "utf8"
    );

    expect(directory).not.toMatch(/\bQuake3\b/);
    expect(existsSync(join(ROOT, "components/apps/Quake3"))).toBe(false);
    expect(existsSync(join(ROOT, "public/Program Files/Quake3"))).toBe(false);
  });

  it("does not come with the OS: no Start Menu entry, its id not reserved, old links still name it", () => {
    expect(
      existsSync(
        join(ROOT, "public/Users/Public/Start Menu/Games/Quake III Arena.url")
      )
    ).toBe(false);
    expect(isShippedAppId("quake3")).toBe(false);
    expect(legacyAppPid("Quake3")).toBe("app-quake3");
  });
});

describe("the Quake III build the pack relies on", () => {
  const GAME = readFileSync(join(ROOT, "apps/Quake3/Quake3Game.js"), "utf8");

  it("requests its data by the path the host page maps", () => {
    expect(GAME).toContain(`"${DATA_FILE}"`);
    expect(existsSync(join(ROOT, "apps/Quake3/Quake3Game.pk3"))).toBe(true);
  });

  it("reads parent.profileData into the config file the adapter keeps", () => {
    expect(GAME).toContain("parent.profileData");
    expect(GAME).toContain(`FS.writeFile("${CONFIG_PATH}"`);
  });

  it("needs eval, runs main only when asked and says when it quits", () => {
    expect(GAME.startsWith("var Module;Module||(Module=eval(")).toBe(true);
    expect(GAME).toContain("var shouldRunNow=!1;");
    expect(GAME).toContain('Module.print("SDL_Quit called (and ignored)")');
  });

  it("runs one more frame on unload unless exit() has stopped it", () => {
    expect(GAME).toContain(
      'case"unload":return void(Browser.mainLoop.runner&&(SDL.events.push(e),Browser.mainLoop.runner()))'
    );
    expect(GAME).toContain("Browser.mainLoop.runner=function(){if(!ABORT)");
    expect(GAME).toContain("Module.exit=Module.exit=exit");
  });

  it("mounts IDBFS, whose failed sync it treats as fatal", () => {
    expect(GAME).toContain("FS.mount(IDBFS,{},r)");
    expect(GAME).toContain('if(i)return SYSC.Error("fatal",i.message)');
  });
});
