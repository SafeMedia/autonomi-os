import { readFileSync } from "fs";
import { join } from "path";


type Request = jest.Mock<Promise<unknown>, [string, unknown, unknown[]?]>;
type Handler = (event: Record<string, unknown>) => unknown;
type Callback = (error: Error | null) => void;
type Mount = { mountpoint: string };
type Idbfs = {
  mount: (mount: Mount) => unknown;
  syncfs: (mount: Mount, populate: boolean, callback: Callback) => void;
};
type TicModule = {
  arguments?: string[];
  canvas?: HTMLElement;
  preRun?: (() => void)[];
  saveAs?: (blob: Blob, name: string) => void;
};
type FakeFs = {
  dirs: Set<string>;
  files: Map<string, Uint8Array>;
  isDir: (mode: number) => boolean;
  isFile: (mode: number) => boolean;
  mkdirTree: jest.Mock;
  readdir: (path: string) => string[];
  readFile: (path: string) => Uint8Array;
  stat: (path: string) => { mode: number };
  writeFile: jest.Mock;
};

// eslint-disable-next-line unicorn/prefer-module
const PACKS_DIR = join(__dirname, "../../packs");
const ADAPTER = readFileSync(join(PACKS_DIR, "tic80/adapter.js"), "utf8");
const testWindow = window as unknown as Record<string, unknown>;
const DIR_MODE = 0o40_000;
const FILE_MODE = 0o100_000;

const runScript = (source: string): void => {
  // eslint-disable-next-line no-eval
  (0, eval)(source);
};

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 10);
  });

const encode = (text: string): ArrayBuffer =>
  Uint8Array.from(text, (character) => character.codePointAt(0) ?? 0).buffer;
const decode = (bytes: ArrayBuffer | Uint8Array): string =>
  String.fromCodePoint(...new Uint8Array(bytes));
const base64 = (text: string): string =>
  Buffer.from(text, "latin1").toString("base64");

const readBlob = (blob: Blob): Promise<ArrayBuffer> =>
  new Promise((resolve) => {
    const reader = new FileReader();

    reader.addEventListener("load", () =>
      resolve(reader.result as ArrayBuffer)
    );
    // eslint-disable-next-line unicorn/prefer-blob-reading-methods
    reader.readAsArrayBuffer(blob);
  });

const makeFs = (): FakeFs => {
  const files = new Map<string, Uint8Array>();
  const dirs = new Set<string>(["/"]);
  const fs: FakeFs = {
    dirs,
    files,
    isDir: (mode) => mode === DIR_MODE,
    isFile: (mode) => mode === FILE_MODE,
    mkdirTree: jest.fn((path: string) => {
      let current = "";

      for (const part of path.split("/").filter(Boolean)) {
        current += `/${part}`;
        dirs.add(current);
      }
    }),
    readdir: (path) => {
      if (!dirs.has(path)) throw new Error(`ENOENT ${path}`);

      const prefix = path.endsWith("/") ? path : `${path}/`;
      const names = new Set<string>([".", ".."]);

      for (const entry of [...files.keys(), ...dirs]) {
        if (entry.startsWith(prefix) && entry !== prefix) {
          names.add(entry.slice(prefix.length).split("/")[0]);
        }
      }

      return [...names];
    },
    readFile: (path) => {
      const data = files.get(path);

      if (!data) throw new Error(`ENOENT ${path}`);

      return data;
    },
    stat: (path) => {
      if (dirs.has(path)) return { mode: DIR_MODE };
      if (files.has(path)) return { mode: FILE_MODE };
      throw new Error(`ENOENT ${path}`);
    },
    writeFile: jest.fn((path: string, data: Uint8Array) => {
      files.set(path, new Uint8Array(data));
    }),
  };

  return fs;
};

const cart = (name: string, text = "TIC"): Record<string, unknown> => ({
  bytes: encode(text),
  handle: "h1",
  name,
});

const script = (): HTMLScriptElement | null =>
  document.body.querySelector("script");

describe("the TIC-80 adapter", () => {
  let handlers: Map<string, Handler>;
  let request: Request;
  let tic: TicModule;
  let filesUrl: jest.Mock;
  let error: jest.SpyInstance;

  const install = (): void => {
    handlers = new Map();
    request = jest.fn<Promise<unknown>, [string, unknown, unknown[]?]>();
    filesUrl = jest.fn((path: string) => `blob:pack/${path}`);
    tic = { canvas: document.querySelector("#canvas") as HTMLElement };
    testWindow.Module = tic;
    testWindow.os = {
      files: { url: filesUrl },
      on: (type: string, handler: Handler) => handlers.set(type, handler),
      request,
    };
    jest.spyOn(window, "focus").mockImplementation();
    runScript(ADAPTER);
  };

  const installStorage = (fs: FakeFs): Idbfs => {
    testWindow.FS = fs;
    testWindow.MEMFS = { mount: jest.fn(() => "root-node") };
    testWindow.IDBFS = { original: true };
    tic.preRun?.forEach((run) => run());

    return testWindow.IDBFS as Idbfs;
  };

  beforeAll(() => {
    if (typeof Blob.prototype.arrayBuffer !== "function") {
      Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob) {
        return readBlob(this);
      };
    }
  });

  beforeEach(() => {
    error = jest.spyOn(console, "error").mockReturnValue(undefined);
    document.body.innerHTML = '<canvas id="canvas"></canvas>';
    Object.assign(URL, {
      createObjectURL: jest.fn(() => "blob:null/cart-1"),
    });
  });

  afterEach(() => {
    for (const key of ["os", "Module", "FS", "MEMFS", "IDBFS"]) {
      delete testWindow[key];
    }
    window.localStorage.clear();
    delete (document as { title?: string }).title;
    document.title = "";
    jest.restoreAllMocks();
  });

  it("does nothing without the OS bridge", () => {
    testWindow.Module = {};

    expect(() => runScript(ADAPTER)).not.toThrow();
    expect(testWindow.Module).toStrictEqual({});
  });

  it("waits for the launch event before adding tic80.js", () => {
    install();

    expect([...handlers.keys()].sort()).toStrictEqual(["focus", "launch"]);
    expect(script()).toBeNull();
  });

  it("starts the launched cartridge from an in-frame blob URL", () => {
    install();
    handlers.get("launch")?.({ file: cart("Game.tic"), type: "launch" });

    const [blob] = jest.mocked(URL.createObjectURL).mock.calls[0] as [Blob];

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBe(3);
    expect(tic.arguments).toStrictEqual(["blob:null/cart-1?e=.tic"]);
    expect(document.title).toBe("TIC-80 - Game.tic");
  });

  it("adds tic80.js from the pack with the hooks in place", () => {
    install();
    handlers.get("launch")?.({ file: cart("Game.tic"), type: "launch" });

    expect(script()?.src).toBe("blob:pack/tic80.js");
    expect(filesUrl).toHaveBeenCalledWith("tic80.js");
    expect(typeof tic.saveAs).toBe("function");
    expect(tic.preRun).toHaveLength(1);
  });

  it("boots to the console when there is no cartridge", () => {
    install();
    handlers.get("launch")?.({ type: "launch" });

    expect(tic.arguments).toBeUndefined();
    expect(script()?.src).toBe("blob:pack/tic80.js");
    expect(document.title).toBe("");
  });

  it("starts once, keeps the host page's Module and its preRun", () => {
    install();
    tic.preRun = [jest.fn()];
    handlers.get("launch")?.({ file: cart("a.tic"), type: "launch" });
    handlers.get("launch")?.({ file: cart("b.tic"), type: "launch" });

    expect(document.body.querySelectorAll("script")).toHaveLength(1);
    expect(testWindow.Module).toBe(tic);
    expect(tic.canvas).toBe(document.querySelector("#canvas"));
    expect(tic.preRun).toHaveLength(2);
  });

  it("keeps the cartridge in the title SDL sets later", () => {
    install();
    handlers.get("launch")?.({ file: cart("../x/Game.tic"), type: "launch" });

    expect(document.title).toBe("TIC-80 - .._x_Game.tic");

    document.title = "TIC-80 tiny computer";

    expect(document.title).toBe("TIC-80 tiny computer - .._x_Game.tic");

    document.title = ".._x_Game.tic | TIC-80";

    expect(document.title).toBe(".._x_Game.tic | TIC-80");
  });

  describe("storage behind the IDBFS mount", () => {
    it("mounts through MEMFS and leaves the original alone without an FS", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });
      tic.preRun?.forEach((run) => run());

      expect(testWindow.IDBFS).toBeUndefined();
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("saves will not persist")
      );

      const idbfs = installStorage(makeFs());
      const mount = { mountpoint: "/home" };

      expect(idbfs.mount(mount)).toBe("root-node");
      expect(
        (testWindow.MEMFS as { mount: jest.Mock }).mount
      ).toHaveBeenCalledWith(mount);
    });

    it("persists the files under the mount point as base64 and drops stale keys", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });

      const fs = makeFs();
      const idbfs = installStorage(fs);
      const callback = jest.fn();

      window.localStorage.setItem("fs:/home/old.tic", base64("old"));
      window.localStorage.setItem("fs:/elsewhere/keep.tic", base64("keep"));
      fs.mkdirTree("/home/carts");
      fs.files.set(
        "/home/carts/game.tic",
        new Uint8Array(encode("TIC\u0000ÿ"))
      );
      fs.files.set("/home/.tic80", new Uint8Array(encode("cfg")));
      fs.files.set("/other/outside.tic", new Uint8Array(encode("no")));
      fs.dirs.add("/other");
      fs.mkdirTree("/home/blob:null");
      fs.files.set("/home/blob:null/uuid?e=.tic", new Uint8Array(encode("x")));

      idbfs.syncfs({ mountpoint: "/home" }, false, callback);

      expect(callback).toHaveBeenCalledWith();
      expect(Object.keys(window.localStorage).sort()).toStrictEqual([
        "fs:/elsewhere/keep.tic",
        "fs:/home/.tic80",
        "fs:/home/carts/game.tic",
      ]);
      expect(window.localStorage.getItem("fs:/home/carts/game.tic")).toBe(
        base64("TIC\u0000ÿ")
      );
    });

    it("restores the stored files into the mount point", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });

      const fs = makeFs();
      const idbfs = installStorage(fs);
      const callback = jest.fn();

      window.localStorage.setItem("fs:/home/carts/game.tic", base64("TICÿ"));
      window.localStorage.setItem("fs:/home/.tic80", base64("cfg"));
      window.localStorage.setItem("fs:/homework/x", base64("x"));
      window.localStorage.setItem("other", "y");

      idbfs.syncfs({ mountpoint: "/home/" }, true, callback);

      expect(callback).toHaveBeenCalledWith();
      expect(fs.mkdirTree).toHaveBeenCalledWith("/home/carts");
      expect(decode(fs.files.get("/home/carts/game.tic") as Uint8Array)).toBe(
        "TICÿ"
      );
      expect(decode(fs.files.get("/home/.tic80") as Uint8Array)).toBe("cfg");
      expect(fs.files.has("/homework/x")).toBe(false);
    });

    it("reports a failed sync through the callback", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });

      const fs = makeFs();
      const idbfs = installStorage(fs);
      const callback = jest.fn();

      idbfs.syncfs({ mountpoint: "/missing" }, false, callback);

      expect(callback).toHaveBeenCalledWith(expect.any(Error));
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("could not sync the file system")
      );
    });

    it("skips a stored file it cannot recreate and keeps going", () => {
      install();
      handlers.get("launch")?.({ type: "launch" });

      const fs = makeFs();
      const idbfs = installStorage(fs);
      const callback = jest.fn();

      fs.writeFile.mockImplementationOnce(() => {
        throw new Error("EACCES");
      });
      window.localStorage.setItem("fs:/home/a", base64("a"));
      window.localStorage.setItem("fs:/home/b", base64("b"));

      idbfs.syncfs({ mountpoint: "/home" }, true, callback);

      expect(callback).toHaveBeenCalledWith();
      expect(fs.files.size).toBe(1);
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("could not restore /home/")
      );
    });
  });

  it("sends TIC-80's downloads to download.save", async () => {
    install();
    request.mockResolvedValue(true);
    handlers.get("launch")?.({ type: "launch" });
    tic.saveAs?.(new Blob(["png-bytes"], { type: "image/png" }), "a/shot.png");
    await flush();

    const [method, params, transfer] = request.mock.calls[0] as [
      string,
      { bytes: ArrayBuffer; name: string; type: string },
      unknown[],
    ];

    expect(method).toBe("download.save");
    expect(params.name).toBe("a_shot.png");
    expect(params.type).toBe("image/png");
    expect(decode(params.bytes)).toBe("png-bytes");
    expect(transfer).toStrictEqual([params.bytes]);
  });

  it("logs a refused download and ignores non-blobs", async () => {
    install();
    request.mockRejectedValue(
      Object.assign(new Error("denied"), { code: "denied" })
    );
    handlers.get("launch")?.({ type: "launch" });
    tic.saveAs?.("text" as unknown as Blob, "x.txt");
    tic.saveAs?.(new Blob(["x"]), "");
    await flush();

    expect(request).toHaveBeenCalledTimes(1);
    expect((request.mock.calls[0][1] as { name: string }).name).toBe(
      "tic80-export"
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not save tic80-export: denied")
    );
  });

  it("focuses the canvas when the window comes to the front", () => {
    install();

    const canvas = document.querySelector("#canvas") as HTMLElement;
    const focus = jest.spyOn(canvas, "focus");

    handlers.get("focus")?.({ type: "focus" });

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
