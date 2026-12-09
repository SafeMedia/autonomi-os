import { readFileSync } from "fs";
import { join } from "path";
import { TextDecoder, TextEncoder } from "util";


type Request = jest.Mock<Promise<unknown>, [string, unknown, unknown[]?]>;
type Handler = (event: Record<string, unknown>) => unknown;
type EditorEvent = {
  command?: string;
  defaultPrevented: boolean;
  preventDefault: () => void;
};
type EditorHandler = (event: EditorEvent) => void;
type FakeUndoManager = {
  add: jest.Mock<void, []>;
  levels: string[];
  reset: jest.Mock<void, []>;
  typing: boolean;
};
type FakeEditor = {
  content: string;
  dirty: boolean;
  execCommand: (command: string) => boolean;
  fire: (name: string, data?: Record<string, unknown>) => EditorEvent;
  focus: jest.Mock;
  getContent: jest.Mock<string, []>;
  handlers: Map<string, EditorHandler[]>;
  isDirty: () => boolean;
  on: (names: string, handler: EditorHandler) => void;
  resetContent: jest.Mock<void, [string?]>;
  setDirty: jest.Mock<void, [boolean]>;
  type: (text: string) => void;
  undo: (text: string) => void;
  undoManager: FakeUndoManager;
};
type Config = Record<string, unknown> & {
  setup: (editor: FakeEditor) => void;
  target: Element;
};
type Deferred = {
  promise: Promise<unknown>;
  reject: (reason: Error) => void;
  resolve: (value: unknown) => void;
};

// eslint-disable-next-line unicorn/prefer-module
const PACKS_DIR = join(__dirname, "../../packs");
const ADAPTER = readFileSync(join(PACKS_DIR, "tinymce/adapter.js"), "utf8");
const MANIFEST = JSON.parse(
  readFileSync(join(PACKS_DIR, "tinymce/manifest.json"), "utf8")
) as {
  eval?: boolean;
  permissions: { key: string; types?: string[] }[];
  wasm?: boolean;
};
const DOC = '<p>Hello <a href="https://example.com/">link</a></p>';
const NEW_NAME = "New Rich Text Document.whtml";
const SCRIPT_URL = ["javascript", "alert(1)"].join(":");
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

  settled.promise = new Promise((resolve, reject) => {
    settled.resolve = resolve;
    settled.reject = reject;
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

const makeEditor = (): FakeEditor => {
  const editor: FakeEditor = {
    content: "",
    dirty: false,
    execCommand: (command) => {
      if (editor.fire("BeforeExecCommand", { command }).defaultPrevented) {
        return false;
      }
      if (command === "mceNewDocument") editor.content = "";
      editor.fire("ExecCommand", { command });

      return true;
    },
    fire: (name, data = {}) => {
      const event: EditorEvent = {
        ...data,
        defaultPrevented: false,
        preventDefault: () => {
          event.defaultPrevented = true;
        },
      };

      (editor.handlers.get(name) ?? []).forEach((handler) => handler(event));

      return event;
    },
    focus: jest.fn(),
    getContent: jest.fn<string, []>(() => editor.content),
    handlers: new Map(),
    isDirty: () => editor.dirty,
    on: (names, handler) => {
      names.split(" ").forEach((name) => {
        editor.handlers.set(name, [
          ...(editor.handlers.get(name) ?? []),
          handler,
        ]);
      });
    },
    resetContent: jest.fn<void, [string?]>((html = "") => {
      editor.content = html;
      editor.undoManager.reset();
      editor.dirty = false;
    }),
    setDirty: jest.fn<void, [boolean]>((state) => {
      const was = editor.dirty;

      editor.dirty = state;
      if (state && !was) editor.fire("dirty");
    }),
    type: (text) => {
      const startsRun = !editor.undoManager.typing;

      if (startsRun) {
        editor.undoManager.typing = true;
        editor.undoManager.add();
      }
      editor.content = text;
      if (startsRun && !editor.dirty) editor.setDirty(true);
    },
    undo: (text) => {
      editor.undoManager.typing = false;
      editor.content = text;
      editor.fire("Undo");
    },
    undoManager: {
      add: jest.fn<void, []>(() => {
        const { levels } = editor.undoManager;

        if (levels.at(-1) === editor.content) return;
        levels.push(editor.content);
        if (levels.length > 1) editor.setDirty(true);
      }),
      levels: [],
      reset: jest.fn<void, []>(() => {
        editor.undoManager.levels = [editor.content];
        editor.undoManager.typing = false;
      }),
      typing: false,
    },
  };

  return editor;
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

const click = (
  element: Element,
  init: MouseEventInit = {},
  type = "click"
): MouseEvent => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });

  element.dispatchEvent(event);

  return event;
};

const editorElement = (): HTMLElement =>
  document.querySelector("#editor") as HTMLElement;

const addLink = (attributes: string, into = editorElement()): Element => {
  into.insertAdjacentHTML("beforeend", `<p><a ${attributes}>link</a></p>`);

  return into.querySelector("p:last-child a") as Element;
};

describe("the TinyMCE adapter", () => {
  let handlers: Map<string, Handler>;
  let request: Request;
  let editor: FakeEditor;
  let init: jest.Mock<Promise<unknown>, [Config]>;
  let error: jest.SpyInstance;
  let info: jest.SpyInstance;
  let started: Deferred;
  let seen: { defaultPrevented: boolean; type: string }[];
  const added: [string, EventListenerOrEventListenerObject, boolean][] = [];

  const install = async ({ ready = true } = {}): Promise<void> => {
    handlers = new Map();
    request = jest.fn<Promise<unknown>, [string, unknown, unknown[]?]>();
    editor = makeEditor();
    started = deferred();
    init = jest.fn<Promise<unknown>, [Config]>((config) => {
      config.setup(editor);

      return started.promise;
    });
    testWindow.tinymce = { init };
    testWindow.os = {
      on: (type: string, handler: Handler) => handlers.set(type, handler),
      request,
    };
    runScript(ADAPTER);
    if (ready) {
      started.resolve([editor]);
      await flush();
    }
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

  const config = (): Config => init.mock.calls[0][0];

  const calls = (method: string): unknown[][] =>
    request.mock.calls.filter(([name]) => name === method);

  const sent = (method: string, index = 0): Record<string, unknown> =>
    calls(method)[index][1] as Record<string, unknown>;

  beforeAll(() => {
    Object.assign(globalThis, { TextDecoder, TextEncoder });
  });

  beforeEach(() => {
    error = jest.spyOn(console, "error").mockReturnValue(undefined);
    info = jest.spyOn(console, "info").mockReturnValue(undefined);
    jest.spyOn(window, "focus").mockImplementation();

    const addEventListener = window.addEventListener.bind(window);

    jest
      .spyOn(window, "addEventListener")
      .mockImplementation((type, listener, options) => {
        added.push([type, listener, options === true]);
        addEventListener(type, listener, options);
      });
    seen = [];
    document.body.innerHTML =
      '<div id="app"><div id="toolbar"></div><div id="editor"></div></div><p id="message" hidden></p>';
  });

  afterEach(() => {
    added
      .splice(0)
      .forEach(([type, listener, capture]) =>
        window.removeEventListener(type, listener, capture)
      );
    delete testWindow.os;
    delete testWindow.tinymce;
    document.title = "";
    jest.restoreAllMocks();
  });

  const watcher = (event: Event): void => {
    seen.push({ defaultPrevented: event.defaultPrevented, type: event.type });
    event.preventDefault();
  };

  const watchClicks = (): void => {
    window.addEventListener("click", watcher);
    window.addEventListener("auxclick", watcher);
  };

  it("does nothing without the OS bridge or without TinyMCE", () => {
    const tinymceInit = jest.fn();

    testWindow.tinymce = { init: tinymceInit };
    runScript(ADAPTER);
    testWindow.os = { on: jest.fn(), request: jest.fn() };
    delete testWindow.tinymce;

    expect(() => runScript(ADAPTER)).not.toThrow();
    expect(tinymceInit).not.toHaveBeenCalled();
  });

  it("starts TinyMCE inline on #editor with its toolbar in #toolbar", async () => {
    await install();

    expect(config().target).toBe(editorElement());
    expect(config()).toMatchObject({
      fixed_toolbar_container: "#toolbar",
      inline: true,
      menubar: true,
      plugins: "code help image link save wordcount",
      toolbar_persist: true,
    });
    expect(config().toolbar).toContain("| blocks |");
    expect([...handlers.keys()].sort()).toStrictEqual([
      "closing",
      "drop",
      "focus",
      "launch",
      "open-file",
    ]);
  });

  it("loads TinyMCE's parts from the frame's base URL and keeps addresses as written", async () => {
    await install();

    expect(config().base_url).toBe(new URL(".", document.baseURI).href);
    expect(config()).toMatchObject({
      content_css: false,
      convert_urls: false,
      suffix: ".min",
    });
  });

  it("shows a message when TinyMCE cannot start", async () => {
    await install({ ready: false });
    started.reject(new Error("Failed to load theme"));
    await flush();

    expect((document.querySelector("#message") as HTMLElement).hidden).toBe(
      false
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not start the editor")
    );
  });

  it("shows a message when TinyMCE finds no editor to start", async () => {
    await install({ ready: false });
    started.resolve([]);
    await flush();

    expect((document.querySelector("#message") as HTMLElement).hidden).toBe(
      false
    );
  });

  it("opens the launched document", async () => {
    await install();
    launch(file("doc.whtml", DOC));

    expect(editor.resetContent).toHaveBeenCalledWith(DOC);
    expect(document.title).toBe("doc.whtml - TinyMCE");
  });

  it("starts a new document when there is no file", async () => {
    await install();
    launch();

    expect(editor.resetContent).toHaveBeenCalledWith("");
    expect(document.title).toBe(`${NEW_NAME} - TinyMCE`);
  });

  it("opens a document launched before the editor is ready, once", async () => {
    await install({ ready: false });
    launch(file("doc.whtml", DOC));
    launch(file("other.whtml", "<p>no</p>"));

    expect(editor.resetContent).not.toHaveBeenCalled();

    started.resolve([editor]);
    await flush();

    expect(editor.resetContent).toHaveBeenCalledTimes(1);
    expect(editor.resetContent).toHaveBeenCalledWith(DOC);
  });

  it("keeps file names to one line without path separators", async () => {
    await install();
    launch(file("../a\\b\r.whtml", DOC));

    expect(document.title).toBe(".._a_b_.whtml - TinyMCE");
  });

  it("marks unsaved changes until they are undone back to the saved text", async () => {
    await install();
    launch(file("doc.whtml", DOC));
    editor.type("<p>Hello</p>");

    expect(document.title).toBe("*doc.whtml - TinyMCE");

    editor.undo(DOC);

    expect(editor.isDirty()).toBe(false);
    expect(document.title).toBe("doc.whtml - TinyMCE");
  });

  it("saves with Ctrl+S through fs.write on the launch handle, transferred", async () => {
    await install();
    answer({ "fs.write": { ok: true } });
    launch(file("doc.whtml", DOC));
    editor.type("<p>changed</p>");

    const event = save();

    await flush();

    const [, params, transfer] = calls("fs.write")[0] as [
      string,
      { bytes: ArrayBuffer; handle: string },
      unknown[],
    ];

    expect(event.defaultPrevented).toBe(true);
    expect(params.handle).toBe("h1");
    expect(decode(params.bytes)).toBe("<p>changed</p>");
    expect(transfer).toStrictEqual([params.bytes]);
    expect(document.title).toBe("doc.whtml - TinyMCE");
  });

  it("saves from TinyMCE's Save button through the OS, not a form", async () => {
    await install();
    answer({ "fs.write": { ok: true } });
    launch(file("doc.whtml", DOC));
    editor.type("<p>changed</p>");

    expect(editor.execCommand("mceSave")).toBe(false);

    await flush();

    expect(calls("fs.write")).toHaveLength(1);
  });

  it("does not send a document the OS already has", async () => {
    await install();
    launch(file("doc.whtml", DOC));
    save();
    pressKey({ code: "KeyS", key: "s", metaKey: true, repeat: true });
    await flush();

    expect(request).not.toHaveBeenCalled();
  });

  it("saves a new document through pick.save as HTML, transferred", async () => {
    await install();
    answer({ "pick.save": { handle: "h2", name: NEW_NAME } });
    launch();
    editor.type("<p>fresh</p>");
    pressKey({ code: "KeyS", key: "s", metaKey: true });
    await flush();

    const [, params, transfer] = calls("pick.save")[0] as [
      string,
      { bytes: ArrayBuffer; name: string; type: string },
      unknown[],
    ];

    expect(params.name).toBe(NEW_NAME);
    expect(params.type).toBe("text/html");
    expect(decode(params.bytes)).toBe("<p>fresh</p>");
    expect(transfer).toStrictEqual([params.bytes]);
  });

  it("keeps the handle and name the save dialog gives", async () => {
    await install();
    answer({
      "fs.write": { ok: true },
      "pick.save": { handle: "h2", name: "letter.whtml" },
    });
    launch();
    editor.type("<p>fresh</p>");
    save();
    await flush();

    expect(document.title).toBe("letter.whtml - TinyMCE");

    editor.type("<p>fresh 2</p>");
    save();
    await flush();

    expect(calls("pick.save")).toHaveLength(1);
    expect(sent("fs.write").handle).toBe("h2");
  });

  it("saves a copy through pick.save with Ctrl+Shift+S", async () => {
    await install();
    answer({ "pick.save": { handle: "h3", name: "copy.whtml" } });
    launch(file("doc.whtml", DOC));
    pressKey({ code: "KeyS", ctrlKey: true, key: "S", shiftKey: true });
    await flush();

    expect(calls("fs.write")).toHaveLength(0);
    expect(sent("pick.save").name).toBe("doc.whtml");
    expect(document.title).toBe("copy.whtml - TinyMCE");
  });

  it("keeps the changes unsaved when the OS refuses the write", async () => {
    await install();
    answer({ "fs.write": bridgeError("denied") });
    launch(file("doc.whtml", DOC));
    editor.type("<p>x</p>");
    save();
    await flush();

    expect(document.title).toBe("*doc.whtml - TinyMCE");
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not save doc.whtml")
    );
  });

  it("keeps the changes unsaved when the save dialog is cancelled", async () => {
    await install();
    answer({ "pick.save": undefined });
    launch();
    editor.type("<p>x</p>");
    save();
    await flush();
    save();
    await flush();

    expect(document.title).toBe(`*${NEW_NAME} - TinyMCE`);
    expect(calls("pick.save")).toHaveLength(2);
  });

  it("runs saves one after another and keeps later edits unsaved", async () => {
    await install();

    const write = deferred();

    request.mockReturnValueOnce(write.promise);
    request.mockResolvedValue({ ok: true });
    launch(file("doc.whtml", DOC));
    editor.type("<p>first</p>");
    save();
    editor.type("<p>second</p>");
    save();
    await flush();

    expect(calls("fs.write")).toHaveLength(1);

    write.resolve({ ok: true });
    await flush();

    expect(
      calls("fs.write").map(([, params]) =>
        decode((params as { bytes: ArrayBuffer }).bytes)
      )
    ).toStrictEqual(["<p>first</p>", "<p>second</p>"]);
    expect(document.title).toBe("doc.whtml - TinyMCE");
  });

  it("stays unsaved when the document changed while the OS was saving", async () => {
    await install();

    const write = deferred();

    request.mockReturnValueOnce(write.promise);
    launch(file("doc.whtml", DOC));
    editor.type("<p>saved</p>");
    save();
    editor.type("<p>newer</p>");
    write.resolve({ ok: true });
    await flush();

    expect(document.title).toBe("*doc.whtml - TinyMCE");
  });

  it("marks the edits after a save as unsaved when the keyup of Ctrl+S never came", async () => {
    await install();
    answer({ "fs.write": { ok: true } });
    launch(file("doc.whtml", DOC));
    editor.type("<p>more</p>");
    save();
    await flush();

    expect(document.title).toBe("doc.whtml - TinyMCE");

    editor.type("<p>more again</p>");

    expect(document.title).toBe("*doc.whtml - TinyMCE");

    save();
    await flush();

    expect(
      calls("fs.write").map(([, params]) =>
        decode((params as { bytes: ArrayBuffer }).bytes)
      )
    ).toStrictEqual(["<p>more</p>", "<p>more again</p>"]);
    expect(document.title).toBe("doc.whtml - TinyMCE");
  });

  it("ends the run of typing at a save, which becomes one undo step", async () => {
    await install();
    answer({ "fs.write": { ok: true } });
    launch(file("doc.whtml", DOC));
    editor.type("<p>more</p>");
    save();
    await flush();

    expect(editor.undoManager.typing).toBe(false);
    expect(editor.undoManager.levels).toStrictEqual([DOC, "<p>more</p>"]);
    expect(editor.isDirty()).toBe(false);
  });

  it("never saves a new document over the file that was open", async () => {
    await install();
    answer({ "pick.save": undefined });
    launch(file("doc.whtml", DOC));
    editor.execCommand("mceNewDocument");

    expect(document.title).toBe(`${NEW_NAME} - TinyMCE`);

    editor.type("<p>new</p>");
    save();
    await flush();

    expect(calls("fs.write")).toHaveLength(0);
    expect(sent("pick.save").name).toBe(NEW_NAME);
  });

  it("asks before a new document replaces unsaved changes", async () => {
    await install();

    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);

    launch(file("doc.whtml", DOC));
    editor.type("<p>changed</p>");

    expect(editor.execCommand("mceNewDocument")).toBe(false);
    expect(confirm).toHaveBeenCalledWith(
      "Discard the unsaved changes to doc.whtml?"
    );
    expect(editor.content).toBe("<p>changed</p>");
  });

  it("opens a document the OS hands over and saves it to its own handle", async () => {
    await install();
    answer({ "fs.write": { ok: true } });
    launch(file("doc.whtml", DOC));
    handlers.get("open-file")?.({
      file: file("next.whtml", "<p>next</p>", "h9"),
      type: "open-file",
    });
    editor.type("<p>next!</p>");
    save();
    await flush();

    expect(editor.resetContent).toHaveBeenLastCalledWith("<p>next</p>");
    expect(sent("fs.write").handle).toBe("h9");
  });

  it("opens the first usable file of a drop after asking about unsaved changes", async () => {
    await install();

    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);

    launch(file("doc.whtml", DOC));
    editor.type("<p>changed</p>");
    handlers.get("drop")?.({
      files: [{ name: "bad" }, file("dropped.whtml", "<p>dropped</p>")],
      type: "drop",
    });

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(document.title).toBe("dropped.whtml - TinyMCE");
  });

  it("ignores a malformed file from the OS", async () => {
    await install();
    launch();
    handlers.get("open-file")?.({ file: { bytes: "x", name: "x.whtml" } });
    handlers.get("drop")?.({ files: "x.whtml" });

    expect(editor.resetContent).toHaveBeenCalledTimes(1);
  });

  it("does not follow a click on a link in the document", async () => {
    await install();
    watchClicks();

    const event = click(addLink('href="https://example.com/x"'));

    expect(event.defaultPrevented).toBe(true);
    expect(seen).toStrictEqual([{ defaultPrevented: true, type: "click" }]);
    expect(request).not.toHaveBeenCalled();
  });

  it("opens a web link on Ctrl+click through shell.open", async () => {
    await install();
    answer({ "shell.open": true });
    watchClicks();
    click(addLink('href="https://example.com/x?a=1#top"'), { ctrlKey: true });

    expect(request).toHaveBeenCalledWith("shell.open", {
      url: "https://example.com/x?a=1#top",
    });
    expect(seen).toHaveLength(0);
  });

  it("opens the address TinyMCE kept on Cmd+click", async () => {
    await install();
    answer({ "shell.open": false });
    click(
      addLink('href="blob:null/1" data-mce-href="https://example.com/real"'),
      { metaKey: true }
    );

    expect(sent("shell.open")).toStrictEqual({
      url: "https://example.com/real",
    });
  });

  it.each([
    SCRIPT_URL,
    "mailto:someone@example.com",
    "file:///etc/hosts",
    "data:text/html,<p>",
    "page.html",
  ])("does not open %s", async (href) => {
    await install();
    click(addLink(`href="${href}"`), { ctrlKey: true });

    expect(request).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith(expect.stringContaining("not opened"));
  });

  it("scrolls to a place in the document on Ctrl+click", async () => {
    await install();

    const target = document.createElement("h2");

    target.id = "part 2";
    Object.assign(target, { scrollIntoView: jest.fn() });
    editorElement().append(target);
    click(addLink('href="#part%202"'), { ctrlKey: true });

    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("leaves links outside the document alone", async () => {
    await install();
    watchClicks();

    const toolbar = document.querySelector("#toolbar") as HTMLElement;

    click(addLink('href="#help"', toolbar), { ctrlKey: true });

    expect(seen).toStrictEqual([{ defaultPrevented: false, type: "click" }]);
    expect(request).not.toHaveBeenCalled();
  });

  it("does not follow a middle click on a link in the document", async () => {
    await install();
    watchClicks();

    const event = click(
      addLink('href="https://example.com/x"'),
      { button: 1 },
      "auxclick"
    );

    expect(event.defaultPrevented).toBe(true);
    expect(request).not.toHaveBeenCalled();
  });

  it("logs a link the OS refuses to open", async () => {
    await install();
    answer({ "shell.open": bridgeError("denied") });
    click(addLink('href="https://example.com/x"'), { ctrlKey: true });
    await flush();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not open the link")
    );
  });

  it("holds the closing event until the saves are done", async () => {
    await install();

    const write = deferred();

    request.mockReturnValueOnce(write.promise);
    launch(file("doc.whtml", DOC));
    editor.type("<p>final</p>");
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

  it("focuses the editor when the window gets the focus", async () => {
    await install();
    handlers.get("focus")?.({ type: "focus" });

    expect(editor.focus).toHaveBeenCalledTimes(1);
  });
});

describe("the TinyMCE pack", () => {
  it("asks for files, .whtml, storage and links, without eval or wasm", () => {
    expect(MANIFEST.permissions.map(({ key }) => key)).toStrictEqual([
      "files",
      "files.types",
      "storage",
      "links",
    ]);
    expect(
      MANIFEST.permissions.find(({ key }) => key === "files.types")?.types
    ).toStrictEqual([".whtml"]);
    expect(MANIFEST.eval).toBeUndefined();
    expect(MANIFEST.wasm).toBeUndefined();
  });
});
