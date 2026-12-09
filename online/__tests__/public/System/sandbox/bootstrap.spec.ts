import { readFileSync } from "fs";
import { join } from "path";
import { HANDSHAKE_TYPE } from "utils/apps/protocol";


const BOOTSTRAP = readFileSync(
  join(process.cwd(), "public/System/sandbox/bootstrap.js"),
  "utf8"
);
const NONCE = "nonce-for-tests";
const OS_ORIGIN = window.location.origin;

type FakePort = {
  onmessage?: (event: { data: unknown }) => void;
  postMessage: (message: unknown, transfer?: unknown[]) => void;
  sent: Record<string, unknown>[];
  transfers: unknown[][];
};

type AutonomiOptions = {
  at?: number;
  maxBytes?: number;
  maxWidth?: number;
  onProgress?: (event: unknown) => void;
  signal?: AbortSignal;
};

type MediaApi = {
  close: () => Promise<unknown>;
  frame: (options?: { maxWidth?: number }) => Promise<unknown>;
  fullscreen: (on?: boolean) => Promise<unknown>;
  id: string;
  kind: string;
  mime: string;
  on: (handler: (event: unknown) => void) => () => void;
  pause: () => Promise<unknown>;
  place: (rect: unknown) => Promise<unknown>;
  play: () => Promise<unknown>;
  seek: (time: unknown) => Promise<unknown>;
  set: (values: unknown) => Promise<unknown>;
  size: number;
  state: () => Promise<unknown>;
  streamed: boolean;
};

type DefaultCatalog = {
  address?: string;
  from: string;
  hidden: boolean;
  id: string;
  kind: string;
  text: string;
  title: string;
};

type OsApi = {
  autonomi: {
    download: (address: string, options?: AutonomiOptions) => Promise<unknown>;
    downloadFiles: (
      files: unknown,
      options?: AutonomiOptions & { requestId?: string; to?: unknown }
    ) => Promise<unknown>;
    frame: (address: string, options?: AutonomiOptions) => Promise<unknown>;
    head: (address: string, options?: AutonomiOptions) => Promise<unknown>;
    upload: (
      file: Record<string, unknown>,
      options?: AutonomiOptions
    ) => Promise<unknown>;
    uploadFiles: (
      files: unknown,
      options?: AutonomiOptions & { requestId?: string }
    ) => Promise<unknown>;
  };
  catalogs: {
    defaults: () => Promise<DefaultCatalog[]>;
    edit: (handle: unknown) => Promise<unknown>;
    hide: (id: unknown) => Promise<unknown>;
    onChange: (listener: unknown) => () => void;
    show: (id: unknown) => Promise<unknown>;
  };
  diagnostics: {
    blocked: unknown[];
    droppedHandshakes: number;
    misses: unknown[];
  };
  files: { list: () => string[] };
  media: {
    open: (
      address: string,
      options?: AutonomiOptions & { requestId?: string }
    ) => Promise<MediaApi>;
  };
  on: (type: string, handler: (event: unknown) => void) => () => void;
  ready: Promise<{ appId: string }>;
  request: (method: string, params?: unknown) => Promise<unknown>;
  share: {
    link: (link: unknown) => Promise<unknown>;
    open: (link: unknown) => Promise<unknown>;
  };
  window: {
    setUnsaved: (unsaved: unknown, what?: unknown) => Promise<unknown>;
  };
};

type FrameWindow = Window &
  typeof globalThis & {
    __OS?: unknown;
    eval: (code: string) => unknown;
    os?: OsApi;
  };

type Frame = {
  blobs: Map<string, Blob>;
  doc: Document;
  win: FrameWindow;
};

const flush = async (): Promise<void> => {
  for (let index = 0; index < 20; index += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
};

const readBlob = (blob: Blob, as: "arrayBuffer" | "text"): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", () =>
      reject(new Error(reader.error?.message ?? "read failed"))
    );
    // eslint-disable-next-line unicorn/prefer-blob-reading-methods
    if (as === "text") reader.readAsText(blob);
    // eslint-disable-next-line unicorn/prefer-blob-reading-methods
    else reader.readAsArrayBuffer(blob);
  });

const createFrame = (prepare?: (win: FrameWindow) => void): Frame => {
  const iframe = document.createElement("iframe");

  document.body.append(iframe);

  const win = iframe.contentWindow as FrameWindow;
  const { document: doc } = win;
  const blobs = new Map<string, Blob>();
  let counter = 0;

  doc.head.innerHTML =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">';
  Object.defineProperty(win.Blob.prototype, "text", {
    configurable: true,
    value(this: Blob) {
      return readBlob(this, "text");
    },
  });
  Object.defineProperty(win.Blob.prototype, "arrayBuffer", {
    configurable: true,
    value(this: Blob) {
      return readBlob(this, "arrayBuffer");
    },
  });
  win.URL.createObjectURL = (blob: Blob): string => {
    counter += 1;

    const url = `blob:null/${counter}`;

    blobs.set(url, blob);

    return url;
  };
  prepare?.(win);
  win.__OS = { nonce: NONCE, origin: OS_ORIGIN };
  win.eval(BOOTSTRAP);

  return { blobs, doc, win };
};

const handshake = (
  { win }: Frame,
  {
    nonce = NONCE,
    origin = OS_ORIGIN,
    source = win.parent,
  }: { nonce?: string; origin?: string; source?: Window } = {}
): FakePort => {
  const port: FakePort = {
    postMessage: (message, transfer) => {
      port.sent.push(message as Record<string, unknown>);
      port.transfers.push(transfer ?? []);
    },
    sent: [],
    transfers: [],
  };
  const event = new win.MessageEvent("message", {
    data: { nonce, type: HANDSHAKE_TYPE, version: 1 },
    origin,
    ports: [port as unknown as MessagePort],
    source,
  });

  win.dispatchEvent(event);

  return port;
};

const packFiles = (win: FrameWindow): Record<string, Blob> => ({
  "app.js": new win.Blob(["window.__ran = true;"], {
    type: "text/javascript",
  }),
  "img/px.png": new win.Blob([new Uint8Array([137, 80, 78, 71])]),
  "index.html": new win.Blob(
    [
      '<!DOCTYPE html><html><head><title>Pack App</title><link rel="stylesheet" href="style.css"></head>' +
        '<body style="background: url(img/px.png)"><img src="img/px.png" srcset="img/px.png 1x, img/px.png 2x">' +
        '<a href="https://example.com/x">x</a><script src="app.js"></script></body></html>',
    ],
    { type: "text/html" }
  ),
  "style.css": new win.Blob(["body { background-image: url('img/px.png'); }"], {
    type: "text/css",
  }),
});

const init = (
  frame: Frame,
  port: FakePort,
  overrides: Record<string, unknown> = {}
): void => {
  port.onmessage?.({
    data: {
      appId: "app-pack",
      files: packFiles(frame.win),
      grants: { storage: true },
      manifest: { entry: "index.html", name: "Pack App" },
      storage: { seeded: "yes" },
      type: "init",
      ...overrides,
    },
  });
};

const requests = (port: FakePort, method: string): Record<string, unknown>[] =>
  port.sent.filter(
    (message) => message.type === "request" && message.method === method
  );

const params = (port: FakePort, method: string): unknown[] =>
  requests(port, method).map((message) => message.params);

const running = async (): Promise<{ frame: Frame; port: FakePort }> => {
  const frame = createFrame();
  const port = handshake(frame);

  init(frame, port);
  await flush();

  return { frame, port };
};

const osOf = (frame: Frame): OsApi => {
  if (!frame.win.os) throw new Error("window.os is not defined");

  return frame.win.os;
};

const unanswered = (pending: Promise<unknown> | undefined): void => {
  pending?.catch(() => {
    // empty
  });
};

describe("bootstrap handshake", () => {
  it("drops the wrong nonce, the wrong origin and the wrong source", () => {
    const frame = createFrame();
    const wrongNonce = handshake(frame, { nonce: "other" });
    const wrongOrigin = handshake(frame, { origin: "https://evil.example" });
    const wrongSource = handshake(frame, { source: frame.win });

    expect(wrongNonce.onmessage).toBeUndefined();
    expect(wrongOrigin.onmessage).toBeUndefined();
    expect(wrongSource.onmessage).toBeUndefined();
  });

  it("accepts the right handshake once and removes the config", () => {
    const frame = createFrame();
    const right = handshake(frame);
    const late = handshake(frame);

    expect(typeof right.onmessage).toBe("function");
    expect(late.onmessage).toBeUndefined();
    expect(frame.win.__OS).toBeUndefined();
  });

  it("does nothing at top level", () => {
    const win = window as FrameWindow;
    const nativeOpen = win.open;

    win.__OS = { nonce: NONCE, origin: OS_ORIGIN };
    win.eval(BOOTSTRAP);

    expect(win.open).toBe(nativeOpen);
    expect(win.__OS).toStrictEqual({ nonce: NONCE, origin: OS_ORIGIN });
    delete win.__OS;
  });
});

describe("bootstrap init", () => {
  it("rejects a file table with a path that escapes the pack", async () => {
    const frame = createFrame();
    const port = handshake(frame);
    const errors = jest.spyOn(frame.win.console, "error").mockReturnValue();

    init(frame, port, { files: { "../escape.js": new frame.win.Blob(["x"]) } });
    await flush();

    expect(errors).toHaveBeenCalledWith(
      '[os] init rejected: files["../escape.js"]'
    );
    expect(frame.win.os).toBeUndefined();
    expect(port.sent).toHaveLength(0);
  });

  it("rejects an entry that is not in the pack", async () => {
    const frame = createFrame();
    const port = handshake(frame);
    const errors = jest.spyOn(frame.win.console, "error").mockReturnValue();

    init(frame, port, { manifest: { entry: "missing.html", name: "X" } });
    await flush();

    expect(errors).toHaveBeenCalledWith("[os] init rejected: manifest.entry");
    expect(frame.win.os).toBeUndefined();
  });

  it("says hello, exposes window.os and writes the app document", async () => {
    const { frame, port } = await running();

    expect(params(port, "hello")).toStrictEqual([{ version: 1 }]);
    expect(frame.doc.title).toBe("Pack App");
    expect(osOf(frame).files.list()).toStrictEqual([
      "app.js",
      "img/px.png",
      "index.html",
      "style.css",
    ]);
    await expect(osOf(frame).ready).resolves.toStrictEqual({
      appId: "app-pack",
      grants: { folders: [], storage: true },
      name: "Pack App",
    });
  });

  it("maps src, srcset and inline styles to blob URLs", async () => {
    const { frame } = await running();
    const { doc } = frame;

    expect(doc.querySelector("script[src]")?.getAttribute("src")).toMatch(
      /^blob:null\/\d+$/
    );
    expect(doc.querySelector("img")?.getAttribute("srcset")).toMatch(
      /^blob:null\/\d+ 1x, blob:null\/\d+ 2x$/
    );
    expect(doc.body.getAttribute("style")).toMatch(/url\("blob:null\/\d+"\)/);
    expect(doc.documentElement.outerHTML).not.toContain("img/px.png");
    expect(osOf(frame).diagnostics.misses).toStrictEqual([]);
  });

  it("leaves outside links alone and does not repeat the policy", async () => {
    const { frame } = await running();
    const { doc } = frame;

    expect(doc.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com/x"
    );
    expect(
      doc.querySelector('meta[http-equiv="Content-Security-Policy"]')
    ).toBeNull();
  });

  it("rewrites url() in styles set through the CSSOM at once", async () => {
    const { frame } = await running();
    const { style } = frame.doc.body;

    style.cursor = "url(img/px.png) 4 4, pointer";
    expect(style.cursor).toContain("blob:null/");
    style.setProperty("background-image", "url('img/px.png')");
    expect(style.getPropertyValue("background-image")).toContain("blob:null/");
    style.cssText = "background: url(img/px.png)";
    expect(style.cssText).toContain("blob:null/");
    expect(osOf(frame).diagnostics.misses).toStrictEqual([]);
  });

  it("keeps the native behaviour of patched style setters for other values", async () => {
    const { frame } = await running();
    const { style } = frame.doc.body;

    style.cursor = "pointer";
    // eslint-disable-next-line unicorn/no-null
    style.color = null as unknown as string;
    style.setProperty("z-index", "3");
    expect(style.cursor).toBe("pointer");
    expect(style.color).toBe("");
    expect(style.zIndex).toBe("3");
  });

  it("rewrites url() inside a pack stylesheet and types it as CSS", async () => {
    const { frame } = await running();
    const styleUrl =
      frame.doc.querySelector("link")?.getAttribute("href") ?? "";
    const styleBlob = frame.blobs.get(styleUrl);

    expect(styleBlob?.type).toBe("text/css");
    await expect(readBlob(styleBlob as Blob, "text")).resolves.toMatch(
      /url\("blob:null\/\d+"\)/
    );
  });

  it("reports a missing pack file instead of letting it through", async () => {
    const frame = createFrame();
    const port = handshake(frame);
    const warnings = jest.spyOn(frame.win.console, "warn").mockReturnValue();

    init(frame, port, {
      files: {
        "index.html": new frame.win.Blob(
          ['<html><body><img src="nope.png"></body></html>'],
          { type: "text/html" }
        ),
      },
    });
    await flush();

    expect(frame.doc.querySelector("img")?.getAttribute("src")).toBe(
      "about:blank#missing:nope.png"
    );
    expect(osOf(frame).diagnostics.misses).toStrictEqual([
      { detail: "nope.png (from index.html)", kind: "missing pack file" },
    ]);
    expect(warnings).toHaveBeenCalledTimes(1);
  });
});

describe("bootstrap OS integration", () => {
  it("answers localStorage from the snapshot and writes through the bridge", async () => {
    const { frame, port } = await running();
    const { localStorage: storage } = frame.win;

    expect(storage.getItem("seeded")).toBe("yes");
    storage.setItem("count", "1");
    storage.removeItem("seeded");
    expect(storage).toHaveLength(1);
    await flush();

    expect(params(port, "storage.set")).toStrictEqual([
      { key: "count", value: "1" },
    ]);
    expect(params(port, "storage.remove")).toStrictEqual([{ key: "seeded" }]);
  });

  it("keeps sessionStorage in memory and cookies inert", async () => {
    const { frame } = await running();

    frame.win.sessionStorage.setItem("x", "1");
    frame.doc.cookie = "a=b";

    expect(frame.win.sessionStorage.getItem("x")).toBe("1");
    expect(frame.doc.cookie).toBe("");
  });

  it("forwards title changes and clipboard writes", async () => {
    const { frame, port } = await running();

    frame.doc.title = "Changed";
    frame.win.navigator.clipboard.writeText("copied").catch(() => {
      // empty
    });
    await flush();

    expect(params(port, "window.setTitle")).toStrictEqual([
      { title: "Pack App" },
      { title: "Changed" },
    ]);
    expect(params(port, "clipboard.write")).toStrictEqual([{ text: "copied" }]);
  });

  it("turns window.open into shell.open for web links only", async () => {
    const { frame, port } = await running();

    expect(frame.win.open("https://example.com/popup")).toBeNull();
    expect(frame.win.open("ftp://example.com/file")).toBeNull();
    await flush();

    expect(params(port, "shell.open")).toStrictEqual([
      { url: "https://example.com/popup" },
    ]);
    expect(osOf(frame).diagnostics.blocked).toStrictEqual([
      { detail: "ftp://example.com/file", kind: "window.open" },
    ]);
  });

  it("resolves and rejects requests from responses", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const pending = os.request("storage.keys", {});
    const sent = requests(port, "storage.keys")[0];

    port.onmessage?.({
      data: { id: sent.id, result: ["a"], type: "response" },
    });
    await expect(pending).resolves.toStrictEqual(["a"]);

    const failing = os.request("fs.read", {});
    const failingSent = requests(port, "fs.read")[0];

    port.onmessage?.({
      data: {
        error: { code: "unsupported", message: "no" },
        id: failingSent.id,
        type: "response",
      },
    });
    await expect(failing).rejects.toMatchObject({
      code: "unsupported",
      message: "no",
    });
  });

  it("replays a launch event that arrived before its handler", async () => {
    const { frame, port } = await running();

    port.onmessage?.({ data: { arguments: ["--flag"], type: "launch" } });

    const launched = new Promise((resolve) => {
      osOf(frame).on("launch", resolve);
    });

    await expect(launched).resolves.toStrictEqual({
      arguments: ["--flag"],
      type: "launch",
    });
  });

  it("hands the app another file with the arguments it came with, as the OS sent them", async () => {
    const { frame, port } = await running();
    const opened = new Promise((resolve) => {
      osOf(frame).on("open-file", resolve);
    });
    const event = {
      arguments: [`autonomi://${"a7".repeat(32)}`],
      file: {
        bytes: new ArrayBuffer(1),
        handle: "h-1",
        name: "DBViewer-a7a7a7a7.sqlite",
      },
      type: "open-file",
    };

    port.onmessage?.({ data: event });

    await expect(opened).resolves.toStrictEqual(event);
  });

  it("answers closing with closed after flushing writes", async () => {
    const { frame, port } = await running();

    frame.win.localStorage.setItem("late", "1");
    port.onmessage?.({ data: { deadlineMs: 1000, type: "closing" } });
    await flush();

    const types = port.sent.map((message) => message.type);

    expect(params(port, "storage.set")).toStrictEqual([
      { key: "late", value: "1" },
    ]);
    expect(types.at(-1)).toBe("closed");
  });
});

const runningWith = async (
  overrides: Record<string, unknown>
): Promise<{ frame: Frame; port: FakePort }> => {
  const frame = createFrame();
  const port = handshake(frame);

  init(frame, port, overrides);
  await flush();

  return { frame, port };
};

const setItemError = (
  storage: Storage,
  key: string,
  value: string
): string | undefined => {
  try {
    storage.setItem(key, value);
  } catch (error) {
    return (error as Error).name;
  }

  return undefined;
};

describe("bootstrap storage limit", () => {
  it("keeps localStorage to the app's limit, counted as the OS counts, and asks the OS to say so", async () => {
    const { frame, port } = await runningWith({ storageLimit: 100 });
    const { localStorage: storage } = frame.win;
    const fitting = setItemError(storage, "k", "x".repeat(40));
    const refused = setItemError(storage, "k2", "y");

    await flush();

    expect({
      fitting,
      full: params(port, "storage.full"),
      refused,
      stored: storage.getItem("k2"),
      written: params(port, "storage.set"),
    }).toStrictEqual({
      fitting: undefined,
      full: [{ bytes: 106 }],
      refused: "QuotaExceededError",
      // eslint-disable-next-line unicorn/no-null
      stored: null,
      written: [{ key: "k", value: "x".repeat(40) }],
    });
  });

  it("lets a change that adds nothing through above the limit, as the OS does", async () => {
    const { frame, port } = await runningWith({
      storage: { save: "z".repeat(100) },
      storageLimit: 100,
    });
    const { localStorage: storage } = frame.win;
    const shrink = setItemError(storage, "save", "z".repeat(90));
    const same = setItemError(storage, "save", "z".repeat(90));
    const grow = setItemError(storage, "save", "z".repeat(91));

    await flush();

    const written = params(port, "storage.set");

    storage.removeItem("save");
    await flush();

    expect({
      grow,
      removed: params(port, "storage.remove"),
      same,
      shrink,
      written,
    }).toStrictEqual({
      grow: "QuotaExceededError",
      removed: [{ key: "save" }],
      same: undefined,
      shrink: undefined,
      written: [{ key: "save", value: "z".repeat(90) }],
    });
  });

  it("asks the OS at most once in ten seconds, however often the app tries", async () => {
    const { frame, port } = await runningWith({ storageLimit: 100 });

    Array.from({ length: 5 }, (_try, index) =>
      setItemError(frame.win.localStorage, `k${index}`, "x".repeat(60))
    );
    await flush();

    expect(params(port, "storage.full")).toHaveLength(1);
  });

  it("follows a new limit from the OS at once, and may ask again at it", async () => {
    const { frame, port } = await runningWith({ storageLimit: 100 });
    const { localStorage: storage } = frame.win;
    const before = setItemError(storage, "k", "x".repeat(60));

    port.onmessage?.({ data: { limit: 1000, type: "storage-limit" } });

    const after = setItemError(storage, "k", "x".repeat(60));
    const pastNew = setItemError(storage, "big", "y".repeat(500));

    await flush();

    expect({
      after,
      before,
      full: params(port, "storage.full"),
      pastNew,
    }).toStrictEqual({
      after: undefined,
      before: "QuotaExceededError",
      full: [{ bytes: 140 }, { bytes: 1146 }],
      pastNew: "QuotaExceededError",
    });
  });

  it("tells the app its new limit, and nothing of a limit it does not take", async () => {
    const { frame, port } = await runningWith({ storageLimit: 100 });
    const heard: unknown[] = [];

    osOf(frame).on("storage-limit", (event: unknown) => heard.push(event));
    port.onmessage?.({ data: { limit: -5, type: "storage-limit" } });
    port.onmessage?.({ data: { limit: 1000, type: "storage-limit" } });
    await flush();

    expect(heard).toStrictEqual([{ limit: 1000, type: "storage-limit" }]);
  });

  it.each([[-5], ["100"], [0], [1.5]])(
    "keeps the 50 MB default for a limit of %p",
    async (storageLimit) => {
      const { frame, port } = await runningWith({ storageLimit });

      expect(
        setItemError(frame.win.localStorage, "k", "x".repeat(6 * 1024 * 1024))
      ).toBeUndefined();
      port.onmessage?.({
        data: { limit: storageLimit, type: "storage-limit" },
      });
      expect(
        setItemError(frame.win.localStorage, "k2", "x".repeat(6 * 1024 * 1024))
      ).toBeUndefined();
    }
  );

  it("refuses an item too large for one bridge message without asking the OS", async () => {
    const { frame, port } = await runningWith({
      storageLimit: 1024 * 1024 * 1024,
    });
    const refused = setItemError(
      frame.win.localStorage,
      "k",
      "x".repeat(15.5 * 1024 * 1024)
    );

    await flush();

    expect({
      full: params(port, "storage.full"),
      refused,
      written: params(port, "storage.set"),
    }).toStrictEqual({ full: [], refused: "QuotaExceededError", written: [] });
  });

  it("keeps sessionStorage in memory to 10 MB of its own, without the OS", async () => {
    const { frame, port } = await runningWith({ storageLimit: 100 });
    const { sessionStorage: storage } = frame.win;
    const outcomes = [
      setItemError(storage, "a", "x".repeat(1000)),
      setItemError(storage, "b", "x".repeat(5 * 1024 * 1024)),
    ];

    await flush();

    expect({ full: params(port, "storage.full"), outcomes }).toStrictEqual({
      full: [],
      outcomes: [undefined, "QuotaExceededError"],
    });
  });

  it("answers navigator.storage.estimate from the OS, else from the app's limit", async () => {
    const { frame, port } = await runningWith({ storageLimit: 4096 });
    const { navigator: frameNavigator } = frame.win;
    const fromOs = frameNavigator.storage.estimate();
    const asked = requests(port, "storage.estimate");

    port.onmessage?.({
      data: {
        id: asked[0].id,
        result: { quota: 4096, usage: 99 },
        type: "response",
      },
    });

    const fallback = frameNavigator.storage.estimate();
    const second = requests(port, "storage.estimate");

    port.onmessage?.({
      data: {
        error: { code: "denied", message: "no" },
        id: second[1].id,
        type: "response",
      },
    });

    await expect(Promise.all([fromOs, fallback])).resolves.toStrictEqual([
      { quota: 4096, usage: 99 },
      { quota: 4096, usage: 18 },
    ]);
  });
});

type Idbfs = {
  mount: () => unknown;
  syncfs: (mount: unknown, populate: boolean, done: unknown) => unknown;
};

const idbfsOf = (frame: Frame): Idbfs =>
  (frame.win as unknown as { IDBFS: Idbfs }).IDBFS;

const CLASSIC_IDBFS =
  "var IDBFS = { mount: function () { return 'memfs-node'; }, " +
  "syncfs: function (mount, populate, done) { window.__idbSync = true; done(new Error('no IndexedDB')); } };";

const memfsInit = async (): Promise<Frame> => {
  const frame = createFrame();
  const port = handshake(frame);

  init(frame, port, {
    manifest: {
      bootstrap: { idbfs: "memfs" },
      entry: "index.html",
      name: "Pack App",
    },
  });
  await flush();

  return frame;
};

describe("bootstrap IDBFS in memory (bootstrap.idbfs memfs)", () => {
  it("makes the sync of a classic build's IDBFS succeed, later", async () => {
    const frame = await memfsInit();

    frame.win.eval(CLASSIC_IDBFS);

    const done = jest.fn<void, [unknown]>();

    idbfsOf(frame).syncfs({}, true, done);
    expect(done).not.toHaveBeenCalled();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toBeNull();
    expect((frame.win as { __idbSync?: boolean }).__idbSync).toBeUndefined();
  });

  it("keeps the rest of IDBFS, which mounts through MEMFS", async () => {
    const frame = await memfsInit();

    frame.win.eval(CLASSIC_IDBFS);

    expect(idbfsOf(frame).mount()).toBe("memfs-node");
    expect(() => idbfsOf(frame).syncfs({}, false, undefined)).not.toThrow();
  });

  it("leaves IDBFS to the app without the option", async () => {
    const { frame } = await running();
    const done = jest.fn<void, [unknown]>();

    frame.win.eval(CLASSIC_IDBFS);
    idbfsOf(frame).syncfs({}, true, done);

    expect(done.mock.calls[0][0]).toHaveProperty("message", "no IndexedDB");
    expect((frame.win as { __idbSync?: boolean }).__idbSync).toBe(true);
  });
});

const reply = (
  port: FakePort,
  sent: Record<string, unknown> | undefined,
  response: Record<string, unknown>
): void => {
  port.onmessage?.({ data: { id: sent?.id, type: "response", ...response } });
};

const progress = (port: FakePort, requestId: string, phase: string): void => {
  port.onmessage?.({ data: { phase, requestId, type: "autonomi.progress" } });
};

describe("bootstrap Autonomi network", () => {
  const ADDRESS =
    "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";

  it("asks the OS for a file's size and type", async () => {
    const { frame, port } = await running();
    const pending = osOf(frame).autonomi.head(ADDRESS);

    expect(params(port, "autonomi.head")).toStrictEqual([
      { address: ADDRESS, requestId: "os-1" },
    ]);

    reply(port, requests(port, "autonomi.head")[0], {
      result: { contentType: "image/png", size: 3 },
    });

    await expect(pending).resolves.toStrictEqual({
      contentType: "image/png",
      size: 3,
    });
  });

  it("downloads a file whole, its progress to its onProgress alone while it runs, and to os.on", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const onProgress = jest.fn();
    const heard = jest.fn();
    const bytes = new ArrayBuffer(3);

    os.on("autonomi.progress", heard);

    const pending = os.autonomi.download(ADDRESS, {
      maxBytes: 100,
      onProgress,
    });

    progress(port, "os-1", "connecting");
    progress(port, "someone-else", "locating");
    reply(port, requests(port, "autonomi.download")[0], {
      result: { bytes, contentType: "video/mp4", size: 3 },
    });

    await expect(pending).resolves.toStrictEqual({
      bytes,
      contentType: "video/mp4",
      size: 3,
    });

    progress(port, "os-1", "downloading");

    expect(params(port, "autonomi.download")).toStrictEqual([
      { address: ADDRESS, maxBytes: 100, requestId: "os-1" },
    ]);
    expect(onProgress.mock.calls).toStrictEqual([
      [{ phase: "connecting", requestId: "os-1", type: "autonomi.progress" }],
    ]);
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it("asks the OS to download files and save them where the app says: Downloads, this computer, or a granted folder, by its handle", async () => {
    const { frame, port } = await running();
    const { autonomi } = osOf(frame);
    const folder = { folder: "/Users/Public/Music", handle: "f-1", list: {} };

    unanswered(
      autonomi.downloadFiles(
        [{ address: ADDRESS, name: 7 }, { address: ADDRESS }],
        {
          to: "downloads",
        }
      )
    );
    unanswered(
      autonomi.downloadFiles([{ address: ADDRESS }], { to: "computer" })
    );
    unanswered(autonomi.downloadFiles([{ address: ADDRESS }], { to: folder }));
    unanswered(
      autonomi.downloadFiles([{ address: ADDRESS }], {
        requestId: "album",
        to: { folder, path: "Albums" },
      })
    );

    expect(
      params(port, "autonomi.downloadFiles").map(
        (sent) => (sent as { to: unknown }).to
      )
    ).toStrictEqual([
      "downloads",
      "computer",
      { folder: "f-1" },
      { folder: "f-1", path: "Albums" },
    ]);
    expect(
      (params(port, "autonomi.downloadFiles")[0] as { files: unknown }).files
    ).toStrictEqual([{ address: ADDRESS, name: "7" }, { address: ADDRESS }]);
    expect(
      (params(port, "autonomi.downloadFiles")[3] as { requestId: unknown })
        .requestId
    ).toBe("album");
  });

  it("asks the OS to upload several files for one payment, each with its own requestId, the bytes moved once", async () => {
    const { frame, port } = await running();
    const shared = new ArrayBuffer(4);
    const blob = new frame.win.Blob(["a song"]);

    unanswered(
      osOf(frame).autonomi.uploadFiles(
        [
          { bytes: shared, name: "a.mp3", requestId: "song-a" },
          { bytes: shared, contentType: "audio/mpeg", name: "b.mp3" },
          { file: blob, name: "c.mp3" },
        ],
        { requestId: "album" }
      )
    );

    const [sent] = requests(port, "autonomi.uploadFiles");
    const at = port.sent.indexOf(sent);
    const { files, requestId } = sent.params as {
      files: Record<string, unknown>[];
      requestId: string;
    };

    expect(requestId).toBe("album");
    expect(files.map((file) => file.requestId)).toStrictEqual([
      "song-a",
      expect.stringMatching(/^os-[\da-f]{8}-1$/),
      expect.stringMatching(/^os-[\da-f]{8}-2$/),
    ]);
    expect(files[2].file).toBe(blob);
    expect(port.transfers[at]).toStrictEqual([shared]);
  });

  it("asks the OS for a frame of a video, where and how large the app says, and gives the picture", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const bytes = new ArrayBuffer(7);
    const pending = os.autonomi.frame(ADDRESS, { at: 0.25, maxWidth: 320 });

    os.autonomi.frame(ADDRESS).catch(() => {
      // empty
    });
    reply(port, requests(port, "autonomi.frame")[0], {
      result: {
        bytes,
        contentType: "image/jpeg",
        duration: 200,
        height: 180,
        width: 320,
      },
    });

    expect(params(port, "autonomi.frame")).toStrictEqual([
      { address: ADDRESS, at: 0.25, maxWidth: 320, requestId: "os-1" },
      { address: ADDRESS, requestId: "os-2" },
    ]);
    await expect(pending).resolves.toStrictEqual({
      bytes,
      contentType: "image/jpeg",
      duration: 200,
      height: 180,
      width: 320,
    });
  });

  it("tells a frame's progress to its onProgress, and cancels it through autonomi.cancel when its signal aborts", async () => {
    const { frame, port } = await running();
    const onProgress = jest.fn();
    const stop = new AbortController();
    const pending = osOf(frame).autonomi.frame(ADDRESS, {
      onProgress,
      signal: stop.signal,
    });

    progress(port, "os-1", "locating");
    stop.abort();
    reply(port, requests(port, "autonomi.frame")[0], {
      error: { code: "cancelled", message: "Reading the frame was cancelled" },
    });

    expect(onProgress.mock.calls).toStrictEqual([
      [{ phase: "locating", requestId: "os-1", type: "autonomi.progress" }],
    ]);
    expect(params(port, "autonomi.cancel")).toStrictEqual([
      { requestId: "os-1" },
    ]);
    await expect(pending).rejects.toMatchObject({ code: "cancelled" });
  });

  it("lets nothing an onProgress throws change the request", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const heard = jest.fn();

    os.on("autonomi.progress", heard);

    const pending = os.autonomi.head(ADDRESS, {
      onProgress: () => {
        throw new Error("the app's own mistake");
      },
    });

    progress(port, "os-1", "connecting");
    reply(port, requests(port, "autonomi.head")[0], {
      result: { contentType: "image/png", size: 3 },
    });

    await expect(pending).resolves.toMatchObject({ size: 3 });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("cancels through autonomi.cancel when its signal aborts, and sends nothing for one aborted already", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const stop = new AbortController();
    const pending = os.autonomi.download(ADDRESS, { signal: stop.signal });

    stop.abort();
    reply(port, requests(port, "autonomi.download")[0], {
      error: { code: "cancelled", message: "The download was cancelled" },
    });

    expect(params(port, "autonomi.cancel")).toStrictEqual([
      { requestId: "os-1" },
    ]);
    await expect(pending).rejects.toMatchObject({ code: "cancelled" });
    await expect(
      os.autonomi.head(ADDRESS, { signal: stop.signal })
    ).rejects.toMatchObject({ code: "cancelled" });
    expect(requests(port, "autonomi.head")).toHaveLength(0);
  });

  it("sends no cancel for a request that has ended", async () => {
    const { frame, port } = await running();
    const stop = new AbortController();
    const pending = osOf(frame).autonomi.head(ADDRESS, { signal: stop.signal });

    reply(port, requests(port, "autonomi.head")[0], {
      result: { contentType: "image/png", size: 3 },
    });
    await pending;
    stop.abort();

    expect(requests(port, "autonomi.cancel")).toHaveLength(0);
  });

  it("uploads bytes, transferred, a File or Blob as it is, or a file it holds a handle to, with a name and type", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const bytes = new ArrayBuffer(8);
    const file = new Blob(["a video of the phone"], { type: "video/mp4" });
    const pending = os.autonomi.upload({
      bytes,
      contentType: "text/plain",
      name: "notes.txt",
    });

    os.autonomi.upload({ handle: "h-1", name: "photo.jpg" }).catch(() => {
      // empty
    });
    os.autonomi
      .upload({ contentType: "video/mp4", file, name: "clip.mp4" })
      .catch(() => {
        // empty
      });

    expect(params(port, "autonomi.upload")).toStrictEqual([
      {
        bytes,
        contentType: "text/plain",
        name: "notes.txt",
        requestId: expect.stringMatching(/^os-[\da-f]{8}-1$/) as string,
      },
      {
        handle: "h-1",
        name: "photo.jpg",
        requestId: expect.stringMatching(/^os-[\da-f]{8}-2$/) as string,
      },
      {
        contentType: "video/mp4",
        file,
        name: "clip.mp4",
        requestId: expect.stringMatching(/^os-[\da-f]{8}-3$/) as string,
      },
    ]);
    expect(
      port.transfers.filter((_, index) => {
        const message = port.sent[index];

        return message.method === "autonomi.upload";
      })
    ).toStrictEqual([[bytes], [], []]);

    reply(port, requests(port, "autonomi.upload")[0], {
      result: { address: ADDRESS, size: 8 },
    });

    await expect(pending).resolves.toStrictEqual({ address: ADDRESS, size: 8 });
  });

  it("uploads under the app's own requestId when it gives one", async () => {
    const { frame, port } = await running();
    const { autonomi } = osOf(frame) as unknown as {
      autonomi: {
        upload: (
          file: Record<string, unknown>,
          options: { requestId: string }
        ) => Promise<unknown>;
      };
    };

    autonomi
      .upload({ handle: "h-1", name: "a.mp4" }, { requestId: "tube-7" })
      .catch(() => {
        // empty
      });

    expect(params(port, "autonomi.upload")).toStrictEqual([
      { handle: "h-1", name: "a.mp4", requestId: "tube-7" },
    ]);
  });

  it("asks the OS how the app's uploads ended, and acknowledges one", async () => {
    const { frame, port } = await running();
    const { autonomi } = osOf(frame) as unknown as {
      autonomi: {
        ack: (requestId: string) => Promise<unknown>;
        outcomes: () => Promise<unknown>;
      };
    };
    const outcomes = autonomi.outcomes();

    autonomi.ack("tube-7").catch(() => {
      // empty
    });
    reply(port, requests(port, "autonomi.outcomes")[0], {
      result: [{ requestId: "tube-7" }],
    });

    await expect(outcomes).resolves.toStrictEqual([{ requestId: "tube-7" }]);
    expect(params(port, "autonomi.ack")).toStrictEqual([
      { requestId: "tube-7" },
    ]);
  });

  it("gives a refusal its size, for a file over a cap", async () => {
    const { frame, port } = await running();
    const pending = osOf(frame).autonomi.download(ADDRESS);

    reply(port, requests(port, "autonomi.download")[0], {
      error: { code: "too-large", message: "too large", size: 300 },
    });

    await expect(pending).rejects.toMatchObject({
      code: "too-large",
      size: 300,
    });
  });

  it("opens links to files on the Autonomi network through shell.open", async () => {
    const { frame, port } = await running();
    const link = frame.doc.createElement("a");

    expect(frame.win.open(`ant://${ADDRESS}`)).toBeNull();

    link.href = `autonomi://${ADDRESS}`;
    frame.doc.body.append(link);
    link.click();
    await flush();

    expect(params(port, "shell.open")).toStrictEqual([
      { url: `ant://${ADDRESS}` },
      { url: `autonomi://${ADDRESS}` },
    ]);
  });
});

const answer = (port: FakePort, method: string, result: unknown): void => {
  port.onmessage?.({
    data: { id: requests(port, method).at(-1)?.id, result, type: "response" },
  });
};

describe("bootstrap folders (files.folder)", () => {
  const VIDEOS = "/Users/Public/Videos";
  const HANDLE = "a".repeat(32);

  type FolderApi = {
    folder: string;
    handle: string;
    list: (path?: string) => Promise<unknown>;
    read: (path: string) => Promise<unknown>;
    write: (
      path: string,
      bytes: unknown,
      options?: { overwrite?: boolean }
    ) => Promise<unknown>;
  };
  type Folders = {
    granted: () => Promise<FolderApi[]>;
    pick: (options?: Record<string, unknown>) => Promise<FolderApi | null>;
  };

  const foldersOf = (frame: Frame): Folders =>
    (osOf(frame) as unknown as { folders: Folders }).folders;

  it("carries the folders the user granted in os.ready, ready to use with no click", async () => {
    const { frame, port } = await runningWith({
      folders: [{ folder: VIDEOS, handle: HANDLE }],
    });
    const { grants } = (await osOf(frame).ready) as unknown as {
      grants: { folders: FolderApi[] };
    };
    const [videos] = grants.folders;

    expect({ folder: videos.folder, handle: videos.handle }).toStrictEqual({
      folder: VIDEOS,
      handle: HANDLE,
    });

    unanswered(videos.read("Trips/a.mp4"));
    unanswered(videos.list());

    expect(params(port, "folder.read")).toStrictEqual([
      { handle: HANDLE, path: "Trips/a.mp4" },
    ]);
    expect(params(port, "folder.list")).toStrictEqual([{ handle: HANDLE }]);
  });

  it("refuses an init whose folders are not as the OS sends them", async () => {
    const frame = createFrame();
    const port = handshake(frame);
    const errors = jest.spyOn(frame.win.console, "error").mockReturnValue();

    init(frame, port, {
      folders: [{ folder: VIDEOS, handle: "not-a-handle" }],
    });
    await flush();

    expect(errors).toHaveBeenCalledWith("[os] init rejected: folders");
    expect(frame.win.os).toBeUndefined();
  });

  it("asks the OS for a folder, and hands back a folder to use, or null", async () => {
    const { frame, port } = await running();
    const picked = foldersOf(frame).pick({
      reason: "For videos",
      suggested: VIDEOS,
    });

    expect(params(port, "pick.folder")).toStrictEqual([
      { reason: "For videos", suggested: VIDEOS },
    ]);

    answer(port, "pick.folder", { folder: VIDEOS, handle: HANDLE });

    await expect(picked).resolves.toMatchObject({
      folder: VIDEOS,
      handle: HANDLE,
    });

    const cancelled = foldersOf(frame).pick();

    // eslint-disable-next-line unicorn/no-null
    answer(port, "pick.folder", null);

    await expect(cancelled).resolves.toBeNull();
  });

  it("writes through a folder, moving the bytes to the OS", async () => {
    const { frame, port } = await running();
    const [videos] = await (async () => {
      const granted = foldersOf(frame).granted();

      answer(port, "folder.granted", [{ folder: VIDEOS, handle: HANDLE }]);

      return granted;
    })();
    const bytes = new frame.win.ArrayBuffer(4);

    unanswered(videos.write("AutoTube.json", bytes, { overwrite: false }));

    const [sent] = requests(port, "folder.write");

    expect(sent.params).toStrictEqual({
      bytes,
      handle: HANDLE,
      overwrite: false,
      path: "AutoTube.json",
    });
    expect(port.transfers[port.sent.indexOf(sent)]).toStrictEqual([bytes]);
  });
});

describe("bootstrap unsaved work", () => {
  it("tells the OS with os.window.setUnsaved: true or false, and the work's name as text when given", async () => {
    const { frame, port } = await running();
    const { window: osWindow } = osOf(frame);

    unanswered(osWindow.setUnsaved(true, "trips.sqlite"));
    unanswered(osWindow.setUnsaved(1));
    unanswered(osWindow.setUnsaved(true, 2));
    unanswered(osWindow.setUnsaved(false));

    expect(params(port, "window.setUnsaved")).toStrictEqual([
      { unsaved: true, what: "trips.sqlite" },
      { unsaved: true },
      { unsaved: true, what: "2" },
      { unsaved: false },
    ]);
  });

  it("resolves with the OS's answer", async () => {
    const { frame, port } = await running();
    const told = osOf(frame).window.setUnsaved(true, "notes.txt");
    const [sent] = requests(port, "window.setUnsaved");

    port.onmessage?.({
      data: { id: sent.id, result: { ok: true }, type: "response" },
    });

    await expect(told).resolves.toStrictEqual({ ok: true });
  });
});

describe("bootstrap full screen", () => {
  it("asks the OS to fill the screen with the window for requestFullscreen, and to leave it for exitFullscreen", async () => {
    const frame = createFrame((win) => {
      Object.assign(win.Element.prototype, {
        requestFullscreen: () => Promise.reject(new Error("not the OS's")),
      });
      Object.assign(win.Document.prototype, {
        exitFullscreen: () => Promise.reject(new Error("not the OS's")),
      });
    });
    const port = handshake(frame);

    init(frame, port);
    await flush();

    const element = frame.doc.createElement("div") as HTMLElement & {
      requestFullscreen?: () => Promise<void>;
    };
    const doc = frame.doc as Document & {
      exitFullscreen?: () => Promise<void>;
    };

    frame.doc.body.append(element);
    unanswered(element.requestFullscreen?.());
    unanswered(doc.exitFullscreen?.());

    expect(params(port, "window.setFullscreen")).toStrictEqual([
      { on: true },
      { on: false },
    ]);
  });

  it("tells the app when its window goes full screen or leaves it", async () => {
    const { frame, port } = await running();
    const heard = new Promise((resolve) => {
      osOf(frame).on("fullscreen", resolve);
    });

    port.onmessage?.({ data: { on: false, type: "fullscreen" } });

    await expect(heard).resolves.toStrictEqual({
      on: false,
      type: "fullscreen",
    });
  });
});

const mediaEvent = (
  port: FakePort,
  id: string,
  name: string,
  state: Record<string, unknown> = {}
): void => {
  port.onmessage?.({ data: { id, name, state, type: "media.event" } });
};

describe("bootstrap media (os.media)", () => {
  const ADDRESS =
    "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
  const OPENED = {
    id: "m1",
    kind: "video",
    mime: "video/mp4",
    size: 3,
    streamed: true,
  };

  const opened = async (
    frame: Frame,
    port: FakePort,
    options?: AutonomiOptions & { requestId?: string }
  ): Promise<MediaApi> => {
    const pending = osOf(frame).media.open(ADDRESS, options);

    await flush();
    reply(port, requests(port, "media.open").at(-1), { result: OPENED });

    return pending;
  };

  it("asks the OS to play a file, under a requestId, and hands back a Media with what the OS answered", async () => {
    const { frame, port } = await running();
    const media = await opened(frame, port, { requestId: "play-1" });

    expect(params(port, "media.open")).toStrictEqual([
      { address: ADDRESS, requestId: "play-1" },
    ]);
    expect([
      media.id,
      media.kind,
      media.mime,
      media.size,
      media.streamed,
    ]).toStrictEqual(["m1", "video", "video/mp4", 3, true]);
  });

  it("drives the OS's element by its Media's id: place (a rectangle, or hidden), play, pause and seek", async () => {
    const { frame, port } = await running();
    const media = await opened(frame, port);
    const asked = [
      media.place({ height: "360", width: 640, x: 1.5, y: 2 }),
      // eslint-disable-next-line unicorn/no-null
      media.place(null),
      media.play(),
      media.pause(),
      media.seek("12"),
    ];

    asked.forEach(unanswered);

    expect(params(port, "media.place")).toStrictEqual([
      { id: "m1", rect: { height: 360, width: 640, x: 1.5, y: 2 } },
      // eslint-disable-next-line unicorn/no-null
      { id: "m1", rect: null },
    ]);
    expect(params(port, "media.play")).toStrictEqual([{ id: "m1" }]);
    expect(params(port, "media.pause")).toStrictEqual([{ id: "m1" }]);
    expect(params(port, "media.seek")).toStrictEqual([{ id: "m1", time: 12 }]);
  });

  it("drives the OS's element by its Media's id: set, frame, state and close", async () => {
    const { frame, port } = await running();
    const media = await opened(frame, port);
    const asked = [
      media.set({ muted: 1, volume: "0.5" }),
      media.frame({ maxWidth: 320 }),
      media.frame(),
      media.state(),
      media.close(),
    ];

    asked.forEach(unanswered);

    expect(params(port, "media.set")).toStrictEqual([
      { id: "m1", muted: true, volume: 0.5 },
    ]);
    expect(params(port, "media.frame")).toStrictEqual([
      { id: "m1", maxWidth: 320 },
      { id: "m1" },
    ]);
    expect(params(port, "media.state")).toStrictEqual([{ id: "m1" }]);
    expect(params(port, "media.close")).toStrictEqual([{ id: "m1" }]);
  });

  it("asks the OS for the element full screen, back, or the other way, with a Media's fullscreen", async () => {
    const { frame, port } = await running();
    const media = await opened(frame, port);
    const asked = [
      media.fullscreen(true),
      media.fullscreen(false),
      media.fullscreen(),
    ];

    asked.forEach(unanswered);

    expect(params(port, "media.fullscreen")).toStrictEqual([
      { id: "m1", on: true },
      { id: "m1", on: false },
      { id: "m1" },
    ]);
  });

  it("hands a Media the OS's events for its element, and os.on all of them; nothing once it is closed", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const media = await opened(frame, port);
    const heard = jest.fn();
    const all = jest.fn();
    const off = media.on(heard);

    os.on("media.event", all);
    mediaEvent(port, "m1", "timeupdate", { currentTime: 1 });
    mediaEvent(port, "m2", "timeupdate");

    expect(heard.mock.calls).toStrictEqual([
      [
        {
          id: "m1",
          name: "timeupdate",
          state: { currentTime: 1 },
          type: "media.event",
        },
      ],
    ]);
    expect(all).toHaveBeenCalledTimes(2);

    off();
    mediaEvent(port, "m1", "ended");

    expect(heard).toHaveBeenCalledTimes(1);

    media.on(heard);
    unanswered(media.close());
    mediaEvent(port, "m1", "ended");

    expect(heard).toHaveBeenCalledTimes(1);
    expect(() => media.on("not a function" as unknown as () => void)).toThrow(
      "media.on(handler) needs a function"
    );
  });

  it("cancels an open through autonomi.cancel when its signal aborts, and refuses an answer that is no media", async () => {
    const { frame, port } = await running();
    const os = osOf(frame);
    const controller = new AbortController();
    const pending = os.media.open(ADDRESS, { signal: controller.signal });

    controller.abort();
    await flush();

    expect(params(port, "autonomi.cancel")).toStrictEqual([
      { requestId: "os-1" },
    ]);

    reply(port, requests(port, "media.open")[0], {
      error: { code: "cancelled", message: "The request was cancelled" },
    });

    await expect(pending).rejects.toMatchObject({ code: "cancelled" });

    const bad = os.media.open(ADDRESS);

    await flush();
    reply(port, requests(port, "media.open")[1], { result: { nothing: true } });

    await expect(bad).rejects.toThrow(
      "The OS answered media.open with no media"
    );
  });
});

describe("bootstrap default catalogs (os.catalogs)", () => {
  const FREE: DefaultCatalog = {
    from: "os",
    hidden: false,
    id: "free-music",
    kind: "music",
    text: '{"version":1,"tracks":[]}',
    title: "Free music",
  };

  it("asks the OS for the app's default catalogs and gives them as a list, leaving out what is no catalog, with an OS catalog's lasting address", async () => {
    const { frame, port } = await running();
    const listed = osOf(frame).catalogs.defaults();
    const lasting = "c".repeat(64);

    expect(params(port, "catalogs.defaults")).toStrictEqual([{}]);

    answer(port, "catalogs.defaults", {
      catalogs: [
        { ...FREE, address: lasting, extra: "dropped" },
        { ...FREE, from: "elsewhere", id: "odd" },
        { id: "no-text", title: "No text" },
        { ...FREE, from: "pack", hidden: true, id: "classics" },
        { ...FREE, address: "NOT AN ADDRESS", id: "odd-address" },
      ],
    });

    await expect(listed).resolves.toStrictEqual([
      { ...FREE, address: lasting },
      { ...FREE, from: "pack", hidden: true, id: "classics" },
      { ...FREE, id: "odd-address" },
    ]);
  });

  it("gives an empty list when the OS answers with no list", async () => {
    const { frame, port } = await running();
    const listed = osOf(frame).catalogs.defaults();

    answer(port, "catalogs.defaults", { catalogs: "none" });

    await expect(listed).resolves.toStrictEqual([]);
  });

  it("hides and shows a catalog by its id, as text, and resolves once the OS has done it", async () => {
    const { frame, port } = await running();
    const { catalogs } = osOf(frame);
    const hidden = catalogs.hide("free-music");

    unanswered(catalogs.show(7));

    expect(params(port, "catalogs.hide")).toStrictEqual([{ id: "free-music" }]);
    expect(params(port, "catalogs.show")).toStrictEqual([{ id: "7" }]);

    answer(port, "catalogs.hide", { ok: true });

    await expect(hidden).resolves.toStrictEqual({ ok: true });
  });

  it("hands a catalog file the app holds to the OS's Catalog Crafter by its handle, as text, and resolves once the OS has opened it", async () => {
    const { frame, port } = await running();
    const { catalogs } = osOf(frame);
    const handle = "b".repeat(32);
    const edited = catalogs.edit(handle);

    expect(params(port, "catalogs.edit")).toStrictEqual([{ handle }]);

    answer(port, "catalogs.edit", { ok: true });

    await expect(edited).resolves.toStrictEqual({ ok: true });

    const refused = catalogs.edit(7);

    expect(params(port, "catalogs.edit").at(-1)).toStrictEqual({ handle: "7" });

    port.onmessage?.({
      data: {
        error: {
          code: "denied",
          message: "only a catalog, a .json file, can be edited",
        },
        id: requests(port, "catalogs.edit").at(-1)?.id,
        type: "response",
      },
    });

    await expect(refused).rejects.toMatchObject({
      code: "denied",
      message: "only a catalog, a .json file, can be edited",
    });
  });

  it("tells onChange of each change of the hidden catalogs, with their ids, until it is stopped", async () => {
    const { frame, port } = await running();
    const heard: unknown[] = [];
    const stop = osOf(frame).catalogs.onChange((change: unknown) =>
      heard.push(change)
    );

    port.onmessage?.({
      data: { hidden: ["free-music", 3], type: "catalogs.change" },
    });
    port.onmessage?.({ data: { type: "catalogs.change" } });
    stop();
    port.onmessage?.({ data: { hidden: [], type: "catalogs.change" } });
    await flush();

    expect(heard).toStrictEqual([{ hidden: ["free-music"] }, { hidden: [] }]);
    expect(() => osOf(frame).catalogs.onChange("not a function")).toThrow(
      "catalogs.onChange(listener) needs a function"
    );
  });
});

describe("bootstrap share links (os.share)", () => {
  const ADDRESS = "a".repeat(64);

  it("asks the OS for a link, or its Share window, with what the link names as plain values", async () => {
    const { frame, port } = await running();
    const { share } = osOf(frame);

    unanswered(share.link({ address: ADDRESS, extra: "dropped", title: 7 }));
    unanswered(share.open({ playlist: ADDRESS, start: "90" }));
    unanswered(share.link("not an object"));

    expect(params(port, "share.link")).toStrictEqual([
      { address: ADDRESS, title: "7" },
      {},
    ]);
    expect(params(port, "share.open")).toStrictEqual([
      { playlist: ADDRESS, start: 90 },
    ]);
  });

  it("resolves with the OS's answer", async () => {
    const { frame, port } = await running();
    const linked = osOf(frame).share.link({ address: ADDRESS });
    const [sent] = requests(port, "share.link");

    port.onmessage?.({
      data: { id: sent.id, result: { url: "https://os/?x" }, type: "response" },
    });

    await expect(linked).resolves.toStrictEqual({ url: "https://os/?x" });
  });

  it("hands the app a link for a window open already, replayed until it listens", async () => {
    const { frame, port } = await running();
    const event = { link: { address: ADDRESS, start: 5 }, type: "link" };

    port.onmessage?.({ data: event });

    const heard = new Promise((resolve) => {
      osOf(frame).on("link", resolve);
    });

    await expect(heard).resolves.toStrictEqual(event);
  });
});

type NoticesApi = {
  close: (id: unknown) => Promise<unknown>;
  show: (text: unknown, options?: { action?: unknown }) => Promise<unknown>;
};
type FrameNotification = EventTarget & {
  body: string;
  close: () => void;
  onclick: ((event: Event) => void) | null;
  title: string;
};
type NotificationClass = {
  new (title: string, options?: { body?: string }): FrameNotification;
  permission: string;
  requestPermission: () => Promise<string>;
};

const noticesOf = (frame: Frame): NoticesApi =>
  (osOf(frame) as unknown as { notices: NoticesApi }).notices;
const notificationOf = (frame: Frame): NotificationClass =>
  (frame.win as unknown as { Notification: NotificationClass }).Notification;
const answerLast = (port: FakePort, method: string, result: unknown): void => {
  const sent = requests(port, method).at(-1);

  port.onmessage?.({ data: { id: sent?.id, result, type: "response" } });
};
const withDialogs = async (): Promise<{ frame: Frame; port: FakePort }> => {
  const frame = createFrame();
  const port = handshake(frame);

  init(frame, port, { grants: { dialogs: true } });
  await flush();

  return { frame, port };
};

describe("bootstrap notices (os.notices, Notification)", () => {
  it("asks the OS for a notice with its words and its button's label, as text, and resolves with its id", async () => {
    const { frame, port } = await withDialogs();
    const shown = noticesOf(frame).show(7, { action: "Open" });

    answerLast(port, "notice.show", { id: "notice-1" });
    unanswered(noticesOf(frame).show("Saved."));
    unanswered(noticesOf(frame).close(3));

    expect(params(port, "notice.show")).toStrictEqual([
      { action: "Open", text: "7" },
      { text: "Saved." },
    ]);
    expect(params(port, "notice.close")).toStrictEqual([{ id: "3" }]);
    await expect(shown).resolves.toStrictEqual({ id: "notice-1" });
  });

  it("tells the app how each notice went", async () => {
    const { frame, port } = await withDialogs();
    const event = { end: "action", id: "notice-1", type: "notice" };
    const heard = new Promise((resolve) => {
      osOf(frame).on("notice", resolve);
    });

    port.onmessage?.({ data: event });

    await expect(heard).resolves.toStrictEqual(event);
  });

  it("keeps the web's Notification denied without the dialogs permission: an error, nothing asked", async () => {
    const { frame, port } = await running();
    const Notification = notificationOf(frame);
    const notification = new Notification("Hello");
    const failed = new Promise((resolve) => {
      notification.addEventListener("error", resolve);
    });

    expect(Notification.permission).toBe("denied");
    await expect(Notification.requestPermission()).resolves.toBe("denied");
    await expect(failed).resolves.toBeInstanceOf(frame.win.Event);
    expect(requests(port, "notice.show")).toHaveLength(0);
  });

  it("shows a Notification as a notice, 'title: body' with Show, with the dialogs permission", async () => {
    const { frame, port } = await withDialogs();
    const Notification = notificationOf(frame);
    const shown = new Promise((resolve) => {
      new Notification("New message", {
        body: "Are you coming?",
      }).addEventListener("show", resolve);
    });

    expect(Notification.permission).toBe("granted");
    expect(params(port, "notice.show")).toStrictEqual([
      { action: "Show", text: "New message: Are you coming?" },
    ]);
    answerLast(port, "notice.show", { id: "notice-2" });
    await expect(shown).resolves.toBeInstanceOf(frame.win.Event);
  });

  it("fires a Notification's click when its notice's Show is pressed, then its close, and closes its notice on close()", async () => {
    const { frame, port } = await withDialogs();
    const Notification = notificationOf(frame);
    const notification = new Notification("Done.", { body: "3 files saved" });
    const order: string[] = [];

    // eslint-disable-next-line unicorn/prefer-add-event-listener
    notification.onclick = () => order.push("click");
    notification.addEventListener("close", () => order.push("close"));
    answerLast(port, "notice.show", { id: "notice-3" });
    await flush();
    port.onmessage?.({
      data: { end: "action", id: "notice-3", type: "notice" },
    });
    notification.close();

    expect(params(port, "notice.show")).toStrictEqual([
      { action: "Show", text: "Done. 3 files saved" },
    ]);
    expect(order).toStrictEqual(["click", "close"]);
    expect(params(port, "notice.close")).toStrictEqual([{ id: "notice-3" }]);
  });
});
