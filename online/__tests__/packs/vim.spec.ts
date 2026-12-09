import { readFileSync } from "fs";
import { join } from "path";
import { TextDecoder, TextEncoder } from "util";


type Request = jest.Mock<Promise<unknown>, [string, unknown, unknown[]?]>;
type Handler = (event: Record<string, unknown>) => unknown;
type Stream = { flags: number; path: string };
type VimConfig = {
  arguments: string[];
  locateFile: (path: string, directory?: string) => string;
  onExit: () => void;
  postRun: (() => void)[];
  preRun: (() => void)[];
  quitCallback: () => void;
  writeCallback: (contents: Uint8Array) => void;
};
type FakeVim = {
  config?: VimConfig;
  files: Map<string, Uint8Array>;
  module: {
    FS: {
      close: (stream: Stream) => void;
      readFile: (path: string, options?: unknown) => Uint8Array;
    };
    FS_createDataFile: jest.Mock;
    FS_createPath: jest.Mock;
  };
  wrapper: { init: jest.Mock; VimModule?: unknown };
};
type Deferred = {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
};

// eslint-disable-next-line unicorn/prefer-module
const PACKS_DIR = join(__dirname, "../../packs");
const ADAPTER = readFileSync(join(PACKS_DIR, "vim/adapter.js"), "utf8");
const testWindow = window as unknown as Record<string, unknown>;

const runScript = (source: string): void => {
  // eslint-disable-next-line no-eval
  (0, eval)(source);
};

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 10);
  });

const encode = (text: string): Uint8Array =>
  Uint8Array.from(new TextEncoder().encode(text));
const decode = (bytes: ArrayBuffer | Uint8Array): string =>
  new TextDecoder().decode(bytes);
const bridgeError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const deferred = (): Deferred => {
  const settled: Partial<Deferred> = {};

  settled.promise = new Promise((resolve) => {
    settled.resolve = resolve;
  });

  return settled as Deferred;
};

const file = (
  name: string,
  text: string,
  handle: string | undefined = "h1"
): Record<string, unknown> => ({
  bytes: encode(text).buffer,
  ...(handle === undefined ? {} : { handle }),
  name,
});

const makeVim = (): FakeVim => {
  const files = new Map<string, Uint8Array>();
  const vim: FakeVim = {
    files,
    module: {
      FS: {
        close: jest.fn(),
        readFile: (path) => {
          const data = files.get(path);

          if (!data) throw new Error(`ENOENT ${path}`);

          return data;
        },
      },
      FS_createDataFile: jest.fn(
        (parent: string, name: string, data: Uint8Array) => {
          const path = `${parent}/${name}`;

          files.set(path, new Uint8Array(data));
          if (vim.config?.arguments[0] === path) {
            vim.config.writeCallback(files.get(path) as Uint8Array);
          }
        }
      ),
      FS_createPath: jest.fn(),
    },
    wrapper: {
      init: jest.fn((config: VimConfig) => {
        vim.config = config;
        vim.wrapper.VimModule = vim.module;
      }),
    },
  };

  return vim;
};

describe("the Vim adapter", () => {
  let handlers: Map<string, Handler>;
  let request: Request;
  let vim: FakeVim;
  let close: jest.Mock;
  let error: jest.SpyInstance;

  const install = (): void => {
    handlers = new Map();
    request = jest.fn<Promise<unknown>, [string, unknown, unknown[]?]>();
    vim = makeVim();
    close = jest.fn();
    testWindow.VimWrapperModule = vim.wrapper;
    testWindow.os = {
      loader: { locateFile: (path: string) => `blob:${path}` },
      on: (type: string, handler: Handler) => handlers.set(type, handler),
      request,
    };
    window.close = close;
    jest.spyOn(window, "focus").mockImplementation();
    runScript(ADAPTER);
  };

  const answer = (answers: Record<string, unknown>): void => {
    request.mockImplementation((method) => {
      const result = answers[method];

      return result instanceof Error
        ? Promise.reject(result)
        : Promise.resolve(result);
    });
  };

  const launch = (launchFile?: Record<string, unknown>): void => {
    handlers.get("launch")?.({ file: launchFile, type: "launch" });
    vim.config?.preRun.forEach((run) => run());
    vim.config?.postRun.forEach((run) => run());
  };

  const write = (text: string): void => {
    const path = vim.config?.arguments[0] as string;

    vim.files.set(path, encode(text));
    vim.config?.writeCallback(vim.files.get(path) as Uint8Array);
  };

  const calls = (method: string): unknown[][] =>
    request.mock.calls.filter(([name]) => name === method);

  const written = (): string[] =>
    calls("fs.write").map(([, params]) =>
      decode((params as { bytes: ArrayBuffer }).bytes)
    );

  beforeAll(() => {
    Object.assign(globalThis, { TextDecoder, TextEncoder });
  });

  beforeEach(() => {
    error = jest.spyOn(console, "error").mockReturnValue(undefined);
    jest.spyOn(console, "info").mockReturnValue(undefined);
    document.body.innerHTML = '<canvas id="vimjs-canvas"></canvas>';
  });

  afterEach(() => {
    delete testWindow.os;
    delete testWindow.VimWrapperModule;
    window.localStorage.clear();
    document.title = "";
    jest.restoreAllMocks();
  });

  it("does nothing without the OS bridge or without vim.js", () => {
    const init = jest.fn();

    testWindow.VimWrapperModule = { init };
    runScript(ADAPTER);
    testWindow.os = { on: jest.fn(), request: jest.fn() };
    delete testWindow.VimWrapperModule;

    expect(() => runScript(ADAPTER)).not.toThrow();
    expect(init).not.toHaveBeenCalled();
  });

  it("waits for the launch event and listens for focus and closing", () => {
    install();

    expect([...handlers.keys()].sort()).toStrictEqual([
      "closing",
      "focus",
      "launch",
    ]);
    expect(vim.wrapper.init).not.toHaveBeenCalled();
  });

  it("starts Vim on the launched file placed under /root", () => {
    install();
    launch(file("notes.txt", "hello"));

    expect(vim.wrapper.init).toHaveBeenCalledTimes(1);
    expect(vim.config?.arguments).toStrictEqual(["/root/notes.txt"]);
    expect(vim.module.FS_createPath).toHaveBeenCalledWith(
      "/",
      "root",
      true,
      true
    );
    expect(decode(vim.files.get("/root/notes.txt") as Uint8Array)).toBe(
      "hello"
    );
    expect(document.title).toBe("notes.txt - Vim");
  });

  it("locates vim.js.mem through the pack loader", () => {
    install();
    launch(file("notes.txt", "hello"));

    expect(vim.config?.locateFile("vim.js.mem")).toBe("blob:vim.js.mem");
  });

  it("starts with an empty Untitled.txt when there is no file", () => {
    install();
    launch();

    expect(vim.config?.arguments).toStrictEqual(["/root/Untitled.txt"]);
    expect(vim.files.get("/root/Untitled.txt")).toHaveLength(0);
    expect(document.title).toBe("Untitled.txt - Vim");
  });

  it("starts only once and keeps odd names to one path segment", () => {
    install();
    launch(file(String.raw`../a/b\c.txt`, "x"));
    handlers.get("launch")?.({ file: file("other.txt", "y"), type: "launch" });

    expect(vim.wrapper.init).toHaveBeenCalledTimes(1);
    expect(vim.config?.arguments).toStrictEqual(["/root/.._a_b_c.txt"]);
  });

  it("treats a malformed launch file as no file", () => {
    install();
    launch({ bytes: "text", name: "x.txt" });

    expect(vim.config?.arguments).toStrictEqual(["/root/Untitled.txt"]);
  });

  it("does not send the file back when Vim only loaded it", async () => {
    install();
    launch(file("notes.txt", "hello"));
    await flush();

    expect(request).not.toHaveBeenCalled();
  });

  it("sends a changed file to fs.write with the launch handle, transferred", async () => {
    install();
    answer({ "fs.write": { ok: true } });
    launch(file("notes.txt", "hello"));
    write("hello world");
    await flush();

    const [method, params, transfer] = request.mock.calls[0] as [
      string,
      { bytes: ArrayBuffer; handle: string },
      unknown[],
    ];

    expect(method).toBe("fs.write");
    expect(params.handle).toBe("h1");
    expect(decode(params.bytes)).toBe("hello world");
    expect(transfer).toStrictEqual([params.bytes]);
  });

  it("does not resend unchanged content", async () => {
    install();
    answer({ "fs.write": { ok: true } });
    launch(file("notes.txt", "hello"));
    write("changed");
    await flush();
    write("changed");
    await flush();

    expect(calls("fs.write")).toHaveLength(1);
  });

  it("asks again after a refused write", async () => {
    install();
    answer({ "fs.write": bridgeError("denied") });
    launch(file("notes.txt", "hello"));
    write("changed");
    await flush();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not save notes.txt")
    );

    answer({ "fs.write": { ok: true } });
    write("changed");
    await flush();

    expect(calls("fs.write")).toHaveLength(2);
  });

  it("sends the latest bytes once more when Vim writes during a save", async () => {
    install();

    const first = deferred();

    request.mockReturnValueOnce(first.promise);
    request.mockResolvedValue({ ok: true });
    launch(file("notes.txt", "hello"));
    write("first");
    await flush();
    write("second");
    write("third");
    await flush();

    expect(calls("fs.write")).toHaveLength(1);

    first.resolve({ ok: true });
    await flush();

    expect(written()).toStrictEqual(["first", "third"]);
  });

  it("saves a new file through pick.save, transferred", async () => {
    install();
    answer({ "pick.save": { handle: "h2", name: "renamed.txt" } });
    launch();
    write("draft");
    await flush();

    const [method, params, transfer] = request.mock.calls[0] as [
      string,
      { bytes: ArrayBuffer; name: string; type: string },
      unknown[],
    ];

    expect(method).toBe("pick.save");
    expect(params.name).toBe("Untitled.txt");
    expect(params.type).toBe("text/plain");
    expect(decode(params.bytes)).toBe("draft");
    expect(transfer).toStrictEqual([params.bytes]);
  });

  it("keeps the handle and name the save dialog gives", async () => {
    install();
    answer({
      "fs.write": { ok: true },
      "pick.save": { handle: "h2", name: "renamed.txt" },
    });
    launch();
    write("draft");
    await flush();

    expect(document.title).toBe("renamed.txt - Vim");

    write("draft 2");
    await flush();

    expect(calls("pick.save")).toHaveLength(1);
    expect(calls("fs.write")).toHaveLength(1);
    expect((calls("fs.write")[0][1] as { handle: string }).handle).toBe("h2");
  });

  it("asks again after a cancelled save dialog", async () => {
    install();
    answer({ "pick.save": undefined });
    launch();
    write("draft");
    await flush();
    write("draft");
    await flush();

    expect(calls("pick.save")).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
  });

  it("closes the window when Vim exits, after the save of :wq", async () => {
    install();

    const save = deferred();

    request.mockReturnValue(save.promise);
    launch(file("notes.txt", "hello"));
    write("final");
    vim.config?.onExit();
    vim.config?.quitCallback();
    await flush();

    expect(written()).toStrictEqual(["final"]);
    expect(close).not.toHaveBeenCalled();

    save.resolve({ ok: true });
    await flush();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes at once when there is nothing to save", async () => {
    install();
    launch(file("notes.txt", "hello"));
    vim.config?.quitCallback();
    await flush();

    expect(request).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("holds the closing event until a save is answered", async () => {
    install();

    const save = deferred();

    request.mockReturnValue(save.promise);
    launch(file("notes.txt", "hello"));
    write("final");

    const settled = jest.fn();
    const closing = handlers.get("closing")?.({
      type: "closing",
    }) as Promise<unknown>;

    closing.then(settled).catch(settled);
    await flush();

    expect(settled).not.toHaveBeenCalled();

    save.resolve({ ok: true });
    await flush();

    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("restores ~/.vimrc from storage before Vim starts", () => {
    install();
    window.localStorage.setItem("vimrc", "set nonumber\n");
    launch();

    expect(decode(vim.files.get("/root/.vimrc") as Uint8Array)).toBe(
      "set nonumber\n"
    );
  });

  it("does not keep ~/.vimrc while Vim is still starting", () => {
    install();
    handlers.get("launch")?.({ type: "launch" });
    vim.config?.preRun.forEach((run) => run());
    vim.files.set("/root/.vimrc", encode("set number\n"));
    vim.module.FS.close({ flags: 1, path: "/root/.vimrc" });

    expect(window.localStorage.getItem("vimrc")).toBeNull();
  });

  it("keeps ~/.vimrc when Vim closes it after writing", () => {
    install();
    launch();
    vim.files.set("/root/.vimrc", encode("set number\n"));
    vim.module.FS.close({ flags: 0, path: "/root/.vimrc" });

    expect(window.localStorage.getItem("vimrc")).toBeNull();

    vim.module.FS.close({ flags: 577, path: "/root/.vimrc" });

    expect(window.localStorage.getItem("vimrc")).toBe("set number\n");

    vim.files.set("/root/.vimrc", encode("set nonumber\n"));
    vim.module.FS.close({ flags: 1, path: "/root/other" });

    expect(window.localStorage.getItem("vimrc")).toBe("set number\n");
  });

  it("focuses the canvas when the window comes to the front", () => {
    install();

    const canvas = document.querySelector("#vimjs-canvas") as HTMLElement;
    const focus = jest.spyOn(canvas, "focus");

    handlers.get("focus")?.({ type: "focus" });

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
