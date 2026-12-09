import { readFileSync } from "fs";
import { join } from "path";
import { TextDecoder, TextEncoder } from "util";


type Request = jest.Mock<Promise<unknown>, [string, unknown, unknown[]?]>;
type Handler = (event: Record<string, unknown>) => unknown;
type Listener = () => void;
type FakeModel = {
  dispose: () => void;
  disposed: boolean;
  edit: (text: string) => void;
  getAlternativeVersionId: () => number;
  getValue: jest.Mock<string, [number?, boolean?]>;
  language?: string;
  onDidChangeContent: (listener: Listener) => void;
  revert: (text: string, version: number) => void;
  text: string;
};
type Action = { id: string; keybindings: number[]; run: () => void };
type FakeEditor = {
  actions: Action[];
  addAction: jest.Mock;
  focus: jest.Mock;
  model?: FakeModel;
  options: Record<string, unknown>;
  setModel: jest.Mock;
  updateOptions: jest.Mock;
};
type FakeMonaco = {
  api: {
    editor: {
      create: jest.Mock;
      createModel: jest.Mock<FakeModel, [string, string?]>;
      EndOfLinePreference: { TextDefined: number };
      setModelLanguage: jest.Mock;
    };
    KeyCode: { KeyZ: number };
    KeyMod: { Alt: number };
    languages: { getLanguages: () => { extensions: string[]; id: string }[] };
  };
  editor: FakeEditor;
  models: FakeModel[];
};
type Loader = {
  error?: Error;
  iframeUtils: Record<string, unknown>;
  load?: () => void;
};
type Deferred = {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
};

// eslint-disable-next-line unicorn/prefer-module
const PACKS_DIR = join(__dirname, "../../packs");
const ADAPTER = readFileSync(join(PACKS_DIR, "monaco/adapter.js"), "utf8");
const INDEX_HTML = readFileSync(join(PACKS_DIR, "monaco/index.html"), "utf8");
const MANIFEST = JSON.parse(
  readFileSync(join(PACKS_DIR, "monaco/manifest.json"), "utf8")
) as {
  eval?: boolean;
  permissions: { key: string; types?: string[] }[];
  wasm?: boolean;
};
const LANGUAGES = [
  { extensions: [".txt"], id: "plaintext" },
  { extensions: [".js", ".es6", ".jsx", ".mjs"], id: "javascript" },
  { extensions: [".html", ".htm", ".xhtml"], id: "html" },
  { extensions: [".md", ".markdown"], id: "markdown" },
  { extensions: [".log"], id: "log" },
];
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
const decode = (bytes: ArrayBuffer): string => new TextDecoder().decode(bytes);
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

const makeModel = (text: string, language?: string): FakeModel => {
  const listeners: Listener[] = [];
  let version = 1;
  const model: FakeModel = {
    dispose: () => {
      model.disposed = true;
    },
    disposed: false,
    edit: (next) => {
      model.text = next;
      version += 1;
      listeners.forEach((listener) => listener());
    },
    getAlternativeVersionId: () => version,
    getValue: jest.fn<string, [number?, boolean?]>(() => model.text),
    language,
    onDidChangeContent: (listener) => {
      listeners.push(listener);
    },
    revert: (previous, previousVersion) => {
      model.text = previous;
      version = previousVersion;
      listeners.forEach((listener) => listener());
    },
    text,
  };

  return model;
};

const makeMonaco = (): FakeMonaco => {
  const models: FakeModel[] = [];
  const editor: FakeEditor = {
    actions: [],
    addAction: jest.fn((action: Action) => {
      editor.actions.push(action);
    }),
    focus: jest.fn(),
    options: {},
    setModel: jest.fn((model: FakeModel) => {
      editor.model = model;
    }),
    updateOptions: jest.fn((options: Record<string, unknown>) => {
      Object.assign(editor.options, options);
    }),
  };

  return {
    api: {
      editor: {
        create: jest.fn((_element: Element, options: object) => {
          Object.assign(editor.options, options);

          return editor;
        }),
        createModel: jest.fn<FakeModel, [string, string?]>((text, language) => {
          const model = makeModel(text, language);

          models.push(model);

          return model;
        }),
        EndOfLinePreference: { TextDefined: 0 },
        setModelLanguage: jest.fn((model: FakeModel, language: string) => {
          // eslint-disable-next-line no-param-reassign
          model.language = language;
        }),
      },
      KeyCode: { KeyZ: 56 },
      KeyMod: { Alt: 512 },
      languages: { getLanguages: () => LANGUAGES },
    },
    editor,
    models,
  };
};

const pressKey = (init: KeyboardEventInit): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ...init,
  });

  document.body.dispatchEvent(event);

  return event;
};

const save = (): KeyboardEvent =>
  pressKey({ code: "KeyS", ctrlKey: true, key: "s" });

const message = (): HTMLElement =>
  document.querySelector("#message") as HTMLElement;

describe("the Monaco adapter", () => {
  let handlers: Map<string, Handler>;
  let request: Request;
  let fake: FakeMonaco;
  let loader: Loader;
  let loaderRequire: jest.Mock;
  let error: jest.SpyInstance;
  const added: [string, EventListenerOrEventListenerObject, boolean][] = [];

  const amdRequire = (
    deps: string | string[],
    onLoad?: (api: unknown) => void,
    onError?: (reason: Error) => void
  ): unknown => {
    if (typeof deps === "string") {
      if (deps !== "vs/base/browser/iframe") throw new Error(`no ${deps}`);

      return { IframeUtils: loader.iframeUtils };
    }

    loader.load = () => {
      if (loader.error) {
        onError?.(loader.error);
      } else {
        testWindow.monaco = fake.api;
        onLoad?.(fake.api);
      }
    };

    return undefined;
  };

  const install = ({ load = true } = {}): void => {
    handlers = new Map();
    request = jest.fn<Promise<unknown>, [string, unknown, unknown[]?]>();
    fake = makeMonaco();
    loader = { iframeUtils: {} };
    loaderRequire = jest.fn(amdRequire);
    testWindow.require = loaderRequire;
    testWindow.os = {
      on: (type: string, handler: Handler) => handlers.set(type, handler),
      request,
    };
    runScript(ADAPTER);
    if (load) loader.load?.();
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
  };

  const model = (): FakeModel => fake.editor.model as FakeModel;

  const calls = (method: string): unknown[][] =>
    request.mock.calls.filter(([name]) => name === method);

  const sent = (method: string, index = 0): Record<string, unknown> =>
    calls(method)[index][1] as Record<string, unknown>;

  beforeAll(() => {
    Object.assign(globalThis, { TextDecoder, TextEncoder });
  });

  beforeEach(() => {
    error = jest.spyOn(console, "error").mockReturnValue(undefined);
    jest.spyOn(window, "focus").mockImplementation();

    const addEventListener = window.addEventListener.bind(window);

    jest
      .spyOn(window, "addEventListener")
      .mockImplementation((type, listener, options) => {
        added.push([type, listener, options === true]);
        addEventListener(type, listener, options);
      });
    document.body.innerHTML =
      '<div id="editor"></div><p id="message" hidden></p>';
  });

  afterEach(() => {
    added
      .splice(0)
      .forEach(([type, listener, capture]) =>
        window.removeEventListener(type, listener, capture)
      );
    delete testWindow.os;
    delete testWindow.require;
    delete testWindow.monaco;
    delete testWindow.MonacoEnvironment;
    window.localStorage.clear();
    document.title = "";
    jest.restoreAllMocks();
  });

  it("does nothing without the OS bridge or without the AMD loader", () => {
    const amd = jest.fn();

    testWindow.require = amd;
    runScript(ADAPTER);
    testWindow.os = { on: jest.fn(), request: jest.fn() };
    delete testWindow.require;

    expect(() => runScript(ADAPTER)).not.toThrow();
    expect(amd).not.toHaveBeenCalled();
  });

  it("loads the editor bundle and creates a dark editor in #editor", () => {
    install();

    const [element, options] = fake.api.editor.create.mock.calls[0] as [
      Element,
      Record<string, unknown>,
    ];

    expect(loaderRequire).toHaveBeenCalledWith(
      ["vs/editor/editor.main"],
      expect.any(Function),
      expect.any(Function)
    );
    expect(element).toBe(document.querySelector("#editor"));
    expect(options).toMatchObject({
      automaticLayout: true,
      theme: "vs-dark",
      wordWrap: "off",
    });
    expect(options.model).toBeNull();
    expect([...handlers.keys()].sort()).toStrictEqual([
      "closing",
      "drop",
      "focus",
      "launch",
      "open-file",
    ]);
  });

  it("keeps Monaco's mouse tracking inside the frame", () => {
    install();

    const { getSameOriginWindowChain, hasDifferentOriginAncestor } =
      loader.iframeUtils as Record<string, () => unknown>;

    expect(getSameOriginWindowChain()).toStrictEqual([
      { iframeElement: undefined, window },
    ]);
    expect(hasDifferentOriginAncestor()).toBe(true);
  });

  it("shows a message when the editor bundle does not load", () => {
    install({ load: false });
    loader.error = new Error("Script error for vs/editor/editor.main");
    loader.load?.();

    expect(message().hidden).toBe(false);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not load the editor")
    );
  });

  it("opens the launched file with the language of its extension", () => {
    install();
    launch(file("app.js", "const a = 1;"));

    expect(fake.api.editor.createModel).toHaveBeenCalledWith(
      "const a = 1;",
      "javascript"
    );
    expect(fake.editor.setModel).toHaveBeenCalledWith(fake.models[0]);
    expect(fake.editor.options.ariaLabel).toBe("app.js");
    expect(document.title).toBe("app.js - Monaco Editor");
  });

  it.each([
    ["page.whtml", "html"],
    ["README.MD", "markdown"],
    ["notes.txt", "plaintext"],
    ["server.log", undefined],
    [".babelrc", undefined],
    ["Makefile", undefined],
  ])("gives %s the language the OS gives it", (name, language) => {
    install();
    launch(file(name, "x"));

    expect(fake.api.editor.createModel).toHaveBeenCalledWith("x", language);
  });

  it("starts an empty Untitled.txt when there is no file", () => {
    install();
    launch();

    expect(fake.api.editor.createModel).toHaveBeenCalledWith("", "plaintext");
    expect(document.title).toBe("Untitled.txt - Monaco Editor");
  });

  it("treats a malformed launch file as no file and starts only once", () => {
    install();
    launch({ bytes: "text", name: "x.js" });
    launch(file("other.js", "y"));

    expect(fake.api.editor.createModel).toHaveBeenCalledTimes(1);
    expect(document.title).toBe("Untitled.txt - Monaco Editor");
  });

  it("keeps file names to one line without path separators", () => {
    install();
    launch(file("../a/b\\c\n.txt", "x"));

    expect(document.title).toBe(".._a_b_c_.txt - Monaco Editor");
  });

  it("opens a file launched before the editor has loaded", () => {
    install({ load: false });
    launch(file("app.js", "late"));

    expect(fake.api.editor.createModel).not.toHaveBeenCalled();

    loader.load?.();

    expect(fake.api.editor.createModel).toHaveBeenCalledWith(
      "late",
      "javascript"
    );
  });

  it("keeps a byte order mark in the text and asks for it back on save", async () => {
    install();
    answer({ "fs.write": { ok: true } });
    launch({
      bytes: Uint8Array.from([0xef, 0xbb, 0xbf, 0x41]).buffer,
      handle: "h1",
      name: "bom.txt",
    });

    expect(fake.api.editor.createModel).toHaveBeenCalledWith("﻿A", "plaintext");

    model().edit("﻿AB");
    save();
    await flush();

    expect(model().getValue).toHaveBeenLastCalledWith(0, true);
  });

  it("marks unsaved changes in the title until they are undone", () => {
    install();
    launch(file("app.js", "a"));
    model().edit("ab");

    expect(document.title).toBe("*app.js - Monaco Editor");

    model().revert("a", 1);

    expect(document.title).toBe("app.js - Monaco Editor");
  });

  it("saves with Ctrl+S through fs.write on the launch handle, transferred", async () => {
    install();
    answer({ "fs.write": { ok: true } });
    launch(file("app.js", "a"));
    model().edit("changed");

    const event = save();

    await flush();

    const [, params, transfer] = calls("fs.write")[0] as [
      string,
      { bytes: ArrayBuffer; handle: string },
      unknown[],
    ];

    expect(event.defaultPrevented).toBe(true);
    expect(params.handle).toBe("h1");
    expect(decode(params.bytes)).toBe("changed");
    expect(transfer).toStrictEqual([params.bytes]);
    expect(document.title).toBe("app.js - Monaco Editor");
  });

  it("saves with Cmd+S and ignores held keys and other shortcuts", async () => {
    install();
    answer({ "fs.write": { ok: true } });
    launch(file("app.js", "a"));
    model().edit("b");
    pressKey({ code: "KeyS", key: "s", metaKey: true, repeat: true });
    pressKey({ altKey: true, code: "KeyS", ctrlKey: true, key: "s" });
    pressKey({ code: "KeyA", ctrlKey: true, key: "a" });
    await flush();

    expect(request).not.toHaveBeenCalled();

    pressKey({ code: "KeyS", key: "s", metaKey: true });
    await flush();

    expect(calls("fs.write")).toHaveLength(1);
  });

  it("does not send a file the OS already has", async () => {
    install();
    launch(file("app.js", "a"));
    save();
    await flush();

    expect(request).not.toHaveBeenCalled();
  });

  it("saves a file without a handle through pick.save, transferred", async () => {
    install();
    answer({ "pick.save": { handle: "h2", name: "Untitled.txt" } });
    launch();
    model().edit("draft");
    save();
    await flush();

    const [, params, transfer] = calls("pick.save")[0] as [
      string,
      { bytes: ArrayBuffer; name: string; type: string },
      unknown[],
    ];

    expect(params.name).toBe("Untitled.txt");
    expect(params.type).toBe("text/plain");
    expect(decode(params.bytes)).toBe("draft");
    expect(transfer).toStrictEqual([params.bytes]);
  });

  it("keeps the handle and name the save dialog gives, with its language", async () => {
    install();
    answer({
      "fs.write": { ok: true },
      "pick.save": { handle: "h2", name: "script.js" },
    });
    launch();
    model().edit("draft");
    save();
    await flush();

    expect(document.title).toBe("script.js - Monaco Editor");
    expect(model().language).toBe("javascript");

    model().edit("draft 2");
    save();
    await flush();

    expect(calls("pick.save")).toHaveLength(1);
    expect(sent("fs.write").handle).toBe("h2");
  });

  it("saves a copy through pick.save with Ctrl+Shift+S", async () => {
    install();
    answer({ "pick.save": { handle: "h3", name: "copy.js" } });
    launch(file("app.js", "a"));
    pressKey({ code: "KeyS", ctrlKey: true, key: "S", shiftKey: true });
    await flush();

    expect(calls("fs.write")).toHaveLength(0);
    expect(sent("pick.save").name).toBe("app.js");
    expect(document.title).toBe("copy.js - Monaco Editor");
  });

  it("keeps the changes unsaved when the OS refuses the write", async () => {
    install();
    answer({ "fs.write": bridgeError("denied") });
    launch(file("app.js", "a"));
    model().edit("b");
    save();
    await flush();

    expect(document.title).toBe("*app.js - Monaco Editor");
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not save app.js")
    );

    save();
    await flush();

    expect(calls("fs.write")).toHaveLength(2);
  });

  it("keeps the changes unsaved when the save dialog is cancelled", async () => {
    install();
    answer({ "pick.save": undefined });
    launch();
    model().edit("draft");
    save();
    await flush();

    expect(document.title).toBe("*Untitled.txt - Monaco Editor");
    expect(error).not.toHaveBeenCalled();
  });

  it("runs saves one after another and sends the latest text next", async () => {
    install();

    const first = deferred();

    request.mockReturnValueOnce(first.promise);
    request.mockResolvedValue({ ok: true });
    launch(file("app.js", "a"));
    model().edit("first");
    save();
    model().edit("second");
    save();
    save();
    await flush();

    expect(calls("fs.write")).toHaveLength(1);

    first.resolve({ ok: true });
    await flush();

    expect(
      calls("fs.write").map(([, params]) =>
        decode((params as { bytes: ArrayBuffer }).bytes)
      )
    ).toStrictEqual(["first", "second"]);
  });

  it("stays unsaved when the text changed while the OS was saving", async () => {
    install();

    const write = deferred();

    request.mockReturnValueOnce(write.promise);
    launch(file("app.js", "a"));
    model().edit("saved");
    save();
    model().edit("newer");
    write.resolve({ ok: true });
    await flush();

    expect(document.title).toBe("*app.js - Monaco Editor");
  });

  it("opens a file the OS hands over and saves it to its own handle", async () => {
    install();
    answer({ "fs.write": { ok: true } });
    launch(file("app.js", "a"));

    const first = model();

    handlers.get("open-file")?.({
      file: file("page.html", "<p>", "h9"),
      type: "open-file",
    });
    model().edit("<p>x");
    save();
    await flush();

    expect(first.disposed).toBe(true);
    expect(model().language).toBe("html");
    expect(document.title).toBe("page.html - Monaco Editor");
    expect(sent("fs.write").handle).toBe("h9");
  });

  it("opens the first usable file of a drop", () => {
    install();
    launch();
    handlers.get("drop")?.({
      files: [{ name: "bad" }, file("notes.md", "# hi")],
      type: "drop",
    });

    expect(fake.api.editor.createModel).toHaveBeenLastCalledWith(
      "# hi",
      "markdown"
    );
  });

  it("asks before replacing unsaved changes, and keeps them on no", () => {
    install();

    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);

    launch(file("app.js", "a"));
    model().edit("b");
    handlers.get("open-file")?.({
      file: file("other.js", "c"),
      type: "open-file",
    });

    expect(confirm).toHaveBeenCalledWith(
      "Discard the unsaved changes to app.js?"
    );
    expect(fake.api.editor.createModel).toHaveBeenCalledTimes(1);

    confirm.mockReturnValue(true);
    handlers.get("open-file")?.({
      file: file("other.js", "c"),
      type: "open-file",
    });

    expect(document.title).toBe("other.js - Monaco Editor");
  });

  it("keeps the open file when the question cannot be asked", () => {
    install();
    jest.spyOn(window, "confirm").mockImplementation(() => {
      throw new Error("modals are not allowed");
    });
    launch(file("app.js", "a"));
    model().edit("b");
    handlers.get("drop")?.({ files: [file("other.js", "c")], type: "drop" });

    expect(fake.api.editor.createModel).toHaveBeenCalledTimes(1);
  });

  it("ignores a malformed file from the OS", () => {
    install();
    launch();
    handlers.get("open-file")?.({ file: { bytes: 1, name: "x" } });
    handlers.get("drop")?.({ files: "x.js" });

    expect(fake.api.editor.createModel).toHaveBeenCalledTimes(1);
  });

  it("holds the closing event until the saves are done", async () => {
    install();

    const write = deferred();

    request.mockReturnValueOnce(write.promise);
    launch(file("app.js", "a"));
    model().edit("final");
    save();

    const settled = jest.fn();
    const closing = handlers.get("closing")?.({
      type: "closing",
    }) as Promise<unknown>;

    closing.then(settled).catch(settled);
    await flush();

    expect(settled).not.toHaveBeenCalled();

    write.resolve({ ok: true });
    await flush();

    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("focuses the editor when the window gets the focus", () => {
    install();
    handlers.get("focus")?.({ type: "focus" });

    expect(fake.editor.focus).toHaveBeenCalledTimes(1);
  });

  it("starts with the word wrap kept in storage", () => {
    window.localStorage.setItem("wordWrap", "on");
    install();

    expect(fake.editor.options.wordWrap).toBe("on");
  });

  it("switches word wrap with Alt+Z and keeps the choice", () => {
    install();

    const [action] = fake.editor.actions;

    expect(action.keybindings).toStrictEqual([568]);

    action.run();

    expect(fake.editor.options.wordWrap).toBe("on");
    expect(window.localStorage.getItem("wordWrap")).toBe("on");

    action.run();

    expect(window.localStorage.getItem("wordWrap")).toBe("off");
  });
});

describe("the Monaco pack", () => {
  afterEach(() => {
    delete testWindow.require;
    delete testWindow.MonacoEnvironment;
  });

  it("loads the AMD loader and the editor stylesheet from the pack", () => {
    expect(INDEX_HTML).toContain('<script src="vs/loader.js"></script>');
    expect(INDEX_HTML).toMatch(
      /data-name="vs\/editor\/editor\.main"\s+href="vs\/editor\/editor\.main\.css"/
    );
  });

  it("points the loader and the workers at pack paths", () => {
    const config = jest.fn();
    const inline = /<script>(.*?)<\/script>/s.exec(INDEX_HTML);

    testWindow.require = Object.assign(jest.fn(), { config });
    runScript(inline?.[1] ?? "");

    const environment = testWindow.MonacoEnvironment as {
      getWorkerUrl: (moduleId: string, label: string) => string;
    };

    expect(config).toHaveBeenCalledWith({ paths: { vs: "vs" } });
    expect(environment.getWorkerUrl("workerMain.js", "json")).toBe(
      "vs/base/worker/workerMain.js"
    );
  });

  it("asks for files, the text types and storage, without eval or wasm", () => {
    const types =
      MANIFEST.permissions.find(({ key }) => key === "files.types")?.types ??
      [];

    expect(MANIFEST.permissions.map(({ key }) => key)).toStrictEqual([
      "files",
      "files.types",
      "storage",
    ]);
    expect(types).toStrictEqual(expect.arrayContaining([".txt", ".whtml"]));
    expect(types).not.toContain(".ini");
    expect(MANIFEST.eval).toBeUndefined();
    expect(MANIFEST.wasm).toBeUndefined();
  });
});
