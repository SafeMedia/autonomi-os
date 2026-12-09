import { basename, dirname } from "path";
import { type PickFile } from "components/system/Dialogs/FilePicker/types";
import {
  type AppStorage,
  appStorageSize,
  withAppStorageItem,
  withoutAppStorageItem,
} from "utils/apps/appStorage";
import {
  APP_DATA_MAX_ENTRIES,
  appDataPathFor,
  type AppNotice,
  type BridgeCatalogServices,
  type BridgeFileSystem,
  type BridgeHost,
  type BridgeHostCallbacks,
  type BridgeHostOptions,
  type BridgeLimits,
  type BridgeServices,
  type BridgeStorage,
  type BridgeUi,
  checkExternalUrl,
  clampWindowSize,
  createBridgeHost,
  createTokenBucket,
  describeLink,
  estimateMessageBytes,
  FILE_MAX_BYTES,
  formatSize,
  isLocalHostName,
  isPeekImage,
  MAX_WAITING_DIALOGS,
  measureAppDataFolder,
  OPEN_LABEL,
  PACK_CATALOG_MAX_BYTES,
  pickTypes,
  readForApp,
  sanitizeDialogText,
  sanitizeFileName,
  sanitizeTitle,
  sanitizeUnsavedWhat,
  SAVE_LABEL,
  TITLE_MAX_LENGTH,
  toArrayBuffer,
  toBytes,
  typesForName,
  UNSAVED_WHAT_MAX_LENGTH,
  UNSUPPORTED_MESSAGE_BYTES,
} from "utils/apps/bridgeHost";
import {
  createFileHandleTable,
  type FileHandleTable,
  isFileHandle,
} from "utils/apps/fileHandles";
import {
  type AppManifest,
  type AutoAcceptKey,
  DEFAULT_STORAGE_QUOTA,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import {
  type AppNoticeEnd,
  BRIDGE_LIMITS,
  BRIDGE_VERSION,
  type BridgeResponse,
  type LaunchFile,
  NOTICE_TEXT_MAX_LENGTH,
  type PortMessage,
} from "utils/apps/protocol";
import { loadSettings, resetSettings } from "utils/settings";

const OS_ORIGIN = "https://os.example";
const AUTONOMI_ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

const manifestOf = (value: unknown): AppManifest => {
  const result = validateManifest(value);

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const MANIFEST = manifestOf({
  entry: "index.html",
  id: "demo-app",
  name: "Demo App",
  permissions: [
    { key: "storage" },
    { key: "dialogs" },
    { key: "links" },
    { key: "downloads" },
    { key: "clipboard.write" },
  ],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
});

class FakePort extends EventTarget {
  public closed = false;

  public other?: FakePort;

  public sent: { message: unknown; transfer: Transferable[] }[] = [];

  public started = false;

  public close(): void {
    this.closed = true;
  }

  public postMessage(message: unknown, transfer: Transferable[] = []): void {
    if (this.closed) throw new Error("port is closed");

    this.sent.push({ message, transfer });

    const { other } = this;

    if (other && !other.closed) {
      setTimeout(() => {
        other.dispatchEvent(new MessageEvent("message", { data: message }));
      }, 0);
    }
  }

  public start(): void {
    this.started = true;
  }
}

const createChannel = (): { app: FakePort; os: FakePort } => {
  const os = new FakePort();
  const app = new FakePort();

  os.other = app;
  app.other = os;

  return { app, os };
};

const tick = (ms = 5): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const LEVEL_BYTES = new Uint8Array([1, 2, 3]);

const levelFile = (): Blob =>
  Object.assign(new Blob([LEVEL_BYTES]), {
    arrayBuffer: () => Promise.resolve(new Uint8Array(LEVEL_BYTES).buffer),
  });

type FakeStorage = BridgeStorage & {
  otherBytes: number[];
  sizeCalls: () => number;
};

const createStorage = (quota?: (() => number) | number): FakeStorage => {
  let record: AppStorage = {};
  let sizeCalls = 0;
  const otherBytes: number[] = [];
  const quotaNow = (): number | undefined =>
    typeof quota === "function" ? quota() : quota;

  return {
    get: (key) =>
      Promise.resolve(Object.hasOwn(record, key) ? record[key] : undefined),
    keys: () => Promise.resolve(Object.keys(record)),
    otherBytes,
    remove: (key) => {
      record = withoutAppStorageItem(record, key);

      return Promise.resolve(appStorageSize(record));
    },
    set: (key, value, other) => {
      otherBytes.push(other);

      try {
        const limit = quotaNow();

        if (limit === undefined && value.length > 100) {
          throw Object.assign(new Error("full"), {
            name: "QuotaExceededError",
          });
        }

        record = withAppStorageItem(
          record,
          key,
          value,
          limit ?? Number.POSITIVE_INFINITY,
          other
        );
      } catch (error) {
        return Promise.reject(
          error instanceof Error ? error : new Error(String(error))
        );
      }

      return Promise.resolve(appStorageSize(record));
    },
    size: () => {
      sizeCalls += 1;

      return Promise.resolve(appStorageSize(record));
    },
    sizeCalls: () => sizeCalls,
  };
};

const createServices = (quota?: number): BridgeServices => ({
  readPackFile: (path) =>
    Promise.resolve(path === "data/level.bin" ? levelFile() : undefined),
  storage: createStorage(quota),
});

type Harness = {
  app: FakePort;
  callbacks: jest.Mocked<Required<BridgeHostCallbacks>>;
  code: (method: string, params?: unknown) => Promise<string | undefined>;
  host: BridgeHost;
  openAutonomi: jest.Mock<void, [string]>;
  os: FakePort;
  request: (method: string, params?: unknown) => Promise<BridgeResponse>;
  result: (method: string, params?: unknown) => Promise<unknown>;
  setUnsaved: jest.Mock<void, [{ what?: string } | undefined]>;
  ui: jest.Mocked<BridgeUi>;
};

const createHarness = (
  options: Partial<
    Pick<
      BridgeHostOptions,
      "app" | "limits" | "now" | "osOrigin" | "services" | "ui"
    >
  > = {}
): Harness => {
  const { app, os } = createChannel();
  const callbacks: jest.Mocked<Required<BridgeHostCallbacks>> = {
    close: jest.fn(),
    hello: jest.fn(),
    resize: jest.fn((size: { height: number; width: number }) => size),
    setFullscreen: jest.fn((on: boolean) => on),
    setPeekImage: jest.fn(),
    setTitle: jest.fn(),
    storageFull: jest.fn(),
    terminate: jest.fn(),
  };
  const openAutonomi = jest.fn<void, [string]>();
  const setUnsaved = jest.fn<void, [{ what?: string } | undefined]>();
  const ui: jest.Mocked<BridgeUi> = {
    alert: jest.fn(),
    confirm: jest.fn((_message: string) => true),
    hasUserActivation: jest.fn(() => true),
    openAutonomi,
    openUrl: jest.fn(),
    prompt: jest.fn((_message: string, _defaultValue: string) => "typed"),
    saveFile: jest.fn(),
    setUnsaved,
    writeClipboard: jest.fn((_text: string) => Promise.resolve()),
  };
  const host = createBridgeHost({
    app: {
      grants: {
        "clipboard.write": true,
        dialogs: true,
        downloads: true,
        links: true,
        storage: true,
      },
      identity: "demo-app",
      manifest: MANIFEST,
    },
    callbacks,
    osOrigin: OS_ORIGIN,
    port: os as unknown as MessagePort,
    services: createServices(),
    ui,
    ...options,
  });
  let nextId = 1;
  const request = async (
    method: string,
    params?: unknown
  ): Promise<BridgeResponse> => {
    const id = nextId;

    nextId += 1;

    const sentBefore = os.sent.length;

    app.postMessage({ id, method, params, type: "request" });

    for (let waited = 0; waited < 50; waited += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();

      const response = os.sent
        .slice(sentBefore)
        .map(({ message }) => message as PortMessage)
        .find(
          (message): message is BridgeResponse =>
            message.type === "response" && message.id === id
        );

      if (response) return response;
    }

    throw new Error(`no response to ${method}`);
  };
  const code = async (
    method: string,
    params?: unknown
  ): Promise<string | undefined> => {
    const response = await request(method, params);

    return "error" in response ? response.error.code : undefined;
  };
  const result = async (method: string, params?: unknown): Promise<unknown> => {
    const response = await request(method, params);

    return "result" in response ? response.result : undefined;
  };

  return {
    app,
    callbacks,
    code,
    host,
    openAutonomi,
    os,
    request,
    result,
    setUnsaved,
    ui,
  };
};

describe("sanitizeTitle", () => {
  it("collapses whitespace, strips hidden characters and caps the length", () => {
    expect(sanitizeTitle("  Hello\n\u202Eworld\u200B  ")).toBe("Hello world");
    expect(sanitizeTitle("x".repeat(TITLE_MAX_LENGTH + 20))).toHaveLength(
      TITLE_MAX_LENGTH
    );
    expect(sanitizeTitle(42)).toBeUndefined();
  });
});

describe("sanitizeUnsavedWhat", () => {
  it("makes one line of the name, strips hidden characters and cuts it to 120 characters", () => {
    expect(sanitizeUnsavedWhat("  trips​.sqlite\n‮ ")).toBe("trips.sqlite");
    expect(sanitizeUnsavedWhat("2\nfiles")).toBe("2 files");
    expect(sanitizeUnsavedWhat("x".repeat(200))).toBe(
      `${"x".repeat(UNSAVED_WHAT_MAX_LENGTH - 1)}…`
    );
    expect(UNSAVED_WHAT_MAX_LENGTH).toBe(120);
    expect(sanitizeUnsavedWhat(42)).toBeUndefined();
  });
});

describe("sanitizeDialogText", () => {
  it("keeps newlines but drops control and formatting characters", () => {
    expect(sanitizeDialogText("a\r\nb\u0007c")).toBe("a\nbc");
    expect(sanitizeDialogText({})).toBeUndefined();
  });
});

describe("sanitizeFileName", () => {
  it.each([
    ["../../etc/passwd", "passwd"],
    [String.raw`C:\dir\report.txt`, "report.txt"],
    ["notes: final?.txt", "notes final.txt"],
    ["trailing dots...", "trailing dots"],
  ])("reduces %s to a safe basename", (name, expected) => {
    expect(sanitizeFileName(name)).toBe(expected);
  });

  it.each([
    ".bashrc",
    "evil.url",
    "desktop.ini",
    "CON",
    "con.txt",
    "   ",
    "",
    "x".repeat(300),
  ])("refuses %s", (name) => {
    expect(sanitizeFileName(name)).toBeUndefined();
  });
});

describe("isLocalHostName", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "app.localhost",
    "printer.local",
    "127.0.0.1",
    "10.1.2.3",
    "192.168.0.1",
    "172.16.5.5",
    "172.31.255.255",
    "169.254.1.1",
    "0.0.0.0",
    "[::1]",
    "[fe80::1]",
    "[fd00::1]",
    "localhost.",
    "app.localhost.",
    "100.64.0.1",
    "100.127.255.255",
    "[::ffff:7f00:1]",
    "[::7f00:1]",
    "[::ffff:a00:1]",
    "[::ffff:c0a8:101]",
    "[::ffff:0:7f00:1]",
    "[64:ff9b::7f00:1]",
    "[::]",
    "[febf::1]",
    "[fec0::1]",
    "[fc00::1]",
  ])("treats %s as local", (host) => {
    expect(isLocalHostName(host)).toBe(true);
  });

  it.each([
    "example.com",
    "example.com.",
    "172.32.0.1",
    "8.8.8.8",
    "100.63.255.255",
    "100.128.0.1",
    "[2001:db8::1]",
    "[::ffff:808:808]",
    "[64:ff9b::808:808]",
  ])("treats %s as remote", (host) => {
    expect(isLocalHostName(host)).toBe(false);
  });
});

describe("checkExternalUrl", () => {
  it("accepts a plain https link", () => {
    const check = checkExternalUrl("https://example.com/path?q=1", OS_ORIGIN);

    expect(check.ok && check.url.host).toBe("example.com");
  });

  it.each([
    "data:text/html,hi",
    "file:///etc/passwd",
    "ftp://example.com/",
    "/relative",
    "https://user:pw@example.com/",
    "https://exa mple.com/",
    "https://example.com/\u200B",
    "https://localhost:3000/",
    "https://192.168.1.1/",
    "https://os.example/anything",
    "https://OS.EXAMPLE/",
    "https://os.example./anything",
    "http://localhost.:3000/",
    "http://[::ffff:127.0.0.1]:8080/admin?x=1",
    "http://[::127.0.0.1]/",
    "http://[64:ff9b::192.168.0.1]/",
    "http://100.64.0.1/",
    `https://example.com/${"a".repeat(3000)}`,
    42,
  ])("refuses %s", (value) => {
    expect(checkExternalUrl(value, OS_ORIGIN).ok).toBe(false);
  });
});

describe("describeLink", () => {
  it("shows the host first and warns about long queries", () => {
    const short = describeLink("Demo", new URL("https://example.com/a"));
    const long = describeLink(
      "Demo",
      new URL(`https://example.com/a?${"x".repeat(100)}`)
    );

    expect(
      short.startsWith("Demo wants to open a link to:\n\nexample.com")
    ).toBe(true);
    expect(short).not.toContain("carry data");
    expect(long).toContain("This link may carry data from the app.");
  });
});

describe("isPeekImage", () => {
  it("accepts only small base64 raster data URLs", () => {
    expect(isPeekImage(PNG)).toBe(true);
    expect(isPeekImage("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
    expect(isPeekImage("https://example.com/a.png")).toBe(false);
    expect(isPeekImage(`data:image/png;base64,${"A".repeat(3_000_000)}`)).toBe(
      false
    );
  });
});

describe("clampWindowSize", () => {
  it("clamps sizes to the allowed range", () => {
    expect(clampWindowSize({ height: 10, width: 9999 })).toStrictEqual({
      height: 100,
      width: 4096,
    });
    expect(clampWindowSize({ height: 300.4, width: 400.6 })).toStrictEqual({
      height: 300,
      width: 401,
    });
    expect(clampWindowSize({ height: Number.NaN, width: 1 })).toBeUndefined();
    expect(clampWindowSize("big")).toBeUndefined();
  });
});

describe("estimateMessageBytes", () => {
  it("counts text, binary and blobs", () => {
    expect(estimateMessageBytes("abcd")).toBe(8);
    expect(estimateMessageBytes(new Uint8Array(100))).toBe(100);
    expect(estimateMessageBytes(new ArrayBuffer(50))).toBe(50);
    expect(estimateMessageBytes(new Blob(["12345"]))).toBe(5);
    expect(estimateMessageBytes({ a: [1, 2, 3] })).toBe(2 + 24 + 24);
  });

  it("is not fooled by cycles", () => {
    const cyclic: Record<string, unknown> = { text: "abcd" };

    cyclic.self = cyclic;

    expect(estimateMessageBytes(cyclic)).toBe(8 + 8 + 8);
  });

  it("stops early once the limit is passed", () => {
    const big = {
      chunks: Array.from({ length: 1000 }, () => "x".repeat(1000)),
    };

    expect(estimateMessageBytes(big, 10)).toBeGreaterThan(10);
    expect(estimateMessageBytes(big, 10)).toBeLessThan(2_000_000);
  });

  it("treats absurdly wide structures as too large", () => {
    expect(
      estimateMessageBytes({ list: Array.from({ length: 100_001 }) })
    ).toBe(Number.POSITIVE_INFINITY);
  });

  it("walks plain data only: an Error, a RegExp, a Date, a Map, a Set or a wrapped text is no message's", () => {
    const plain = Object.assign(Object.create(null) as object, { a: "b" });

    expect(
      [
        new Error("x".repeat(1000)),
        /x{1000}/,
        new Date(0),
        new Map([["a", "b"]]),
        new Set(["a"]),
        // eslint-disable-next-line no-new-wrappers, unicorn/new-for-builtins
        new String("abc"),
        { deep: [{ error: new TypeError("hidden") }] },
      ].map((value) => estimateMessageBytes(value))
    ).toStrictEqual(Array.from({ length: 7 }, () => UNSUPPORTED_MESSAGE_BYTES));
    expect(estimateMessageBytes(plain)).toBe(2 + 2);
    // eslint-disable-next-line unicorn/no-null
    expect(estimateMessageBytes({ a: undefined, b: null })).toBe(4);
  });

  it("refuses a wrapped text of millions of characters at once, never walking them", () => {
    // eslint-disable-next-line no-new-wrappers, unicorn/new-for-builtins
    const wrapped = new String("x".repeat(8_000_000));
    const walked = { nodes: 0 };
    const started = performance.now();
    const bytes = estimateMessageBytes({ params: wrapped }, Infinity, walked);

    expect(bytes).toBe(UNSUPPORTED_MESSAGE_BYTES);
    expect(walked.nodes).toBe(2);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it("answers a structure of more nodes than a message may have as too large, with no more work than that", () => {
    const walked = { nodes: 0 };

    expect(
      estimateMessageBytes(
        { list: Array.from({ length: 100_000 }, () => ({ a: 1 })) },
        Infinity,
        walked
      )
    ).toBe(Number.POSITIVE_INFINITY);
    expect(walked.nodes).toBe(100_002);
  });
});

describe("createTokenBucket", () => {
  it("refills over time", () => {
    let now = 0;
    const bucket = createTokenBucket(2, 10, () => now);

    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
    now = 100;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });
});

describe("formatSize", () => {
  it("formats sizes", () => {
    expect(formatSize(12)).toBe("12 bytes");
    expect(formatSize(2048)).toBe("2.0 KB");
    expect(formatSize(3 * 1024 * 1024)).toBe("3.0 MB");
    expect(formatSize(1.5 * 1024 ** 3)).toBe("1.5 GB");
  });

  it("says the largest file an app may read or write as the bound it is", () => {
    expect([FILE_MAX_BYTES, formatSize(FILE_MAX_BYTES)]).toStrictEqual([
      1024 ** 3,
      "1 GB",
    ]);
  });
});

const fileOf = (
  size: number
): Pick<BridgeFileSystem, "readFile" | "stat"> & {
  readFile: jest.Mock<Promise<Uint8Array>, [string]>;
} => ({
  readFile: jest.fn((_path: string) => Promise.resolve(new Uint8Array(3))),
  stat: () => Promise.resolve({ isDirectory: false, modified: 1, size }),
});

describe("readForApp", () => {
  it("refuses a file over 1 GB before reading any of it, saying so", async () => {
    const file = fileOf(FILE_MAX_BYTES + 1);

    await expect(
      readForApp(file, "/Users/Public/Documents/trips.sqlite")
    ).rejects.toMatchObject({
      bridgeCode: "quota",
      message: "files over 1 GB cannot be read",
    });
    expect(file.readFile).not.toHaveBeenCalled();
  });

  it("reads a file of 1 GiB, the most an app may read", async () => {
    const file = fileOf(FILE_MAX_BYTES);

    await expect(
      readForApp(file, "/Users/Public/Documents/trips.sqlite")
    ).resolves.toHaveLength(3);
  });
});

describe("createBridgeHost", () => {
  it("answers hello with the protocol version and tells the host", async () => {
    const { callbacks, host, result } = createHarness();

    await expect(result("hello")).resolves.toStrictEqual({
      version: BRIDGE_VERSION,
    });
    expect(callbacks.hello).toHaveBeenCalledTimes(1);
    host.dispose();
  });

  it("refuses unknown and not yet supported methods", async () => {
    const { code, host } = createHarness();

    await expect(code("fs.read", { handle: "x" })).resolves.toBe("unsupported");
    await expect(code("constructor")).resolves.toBe("unsupported");
    await expect(code("__proto__")).resolves.toBe("unsupported");
    host.dispose();
  });

  it("ignores requests without a safe integer id", async () => {
    const { app, host, os } = createHarness();

    app.postMessage({ id: 1.5, method: "hello", type: "request" });
    app.postMessage({ id: "1", method: "hello", type: "request" });
    await tick(20);
    expect(os.sent).toHaveLength(0);
    host.dispose();
  });

  it("checks the permission before the handler runs", async () => {
    const { code, host } = createHarness({
      app: { grants: {}, identity: "demo-app", manifest: MANIFEST },
    });

    await expect(code("storage.get", "k")).resolves.toBe("denied");
    await expect(code("dialog.alert", "hi")).resolves.toBe("denied");
    await expect(code("shell.open", "https://a.example/")).resolves.toBe(
      "denied"
    );
    host.dispose();
  });

  it("serves storage", async () => {
    const { code, host, result } = createHarness();

    await expect(result("storage.get", "missing")).resolves.toBeUndefined();
    await expect(
      code("storage.set", { key: "a", value: "1" })
    ).resolves.toBeUndefined();
    await expect(result("storage.get", { key: "a" })).resolves.toBe("1");
    await expect(result("storage.keys")).resolves.toStrictEqual(["a"]);
    await code("storage.remove", "a");
    await expect(result("storage.keys")).resolves.toStrictEqual([]);
    host.dispose();
  });

  it("maps quota errors and refuses bad keys and values", async () => {
    const { code, host } = createHarness();

    await expect(
      code("storage.set", { key: "b", value: "x".repeat(200) })
    ).resolves.toBe("quota");
    await expect(code("storage.set", { key: "", value: "" })).resolves.toBe(
      "bad-request"
    );
    await expect(code("storage.set", { key: "c", value: 1 })).resolves.toBe(
      "bad-request"
    );
    host.dispose();
  });

  it("cleans titles before they reach the OS", async () => {
    const { callbacks, code, host } = createHarness();

    await code("window.setTitle", { title: "  Level\u200B 2\n" });
    await code("window.setTitle", "plain");
    expect(callbacks.setTitle.mock.calls).toStrictEqual([
      ["Level 2"],
      ["plain"],
    ]);
    await expect(code("window.setTitle", { title: 1 })).resolves.toBe(
      "bad-request"
    );
    host.dispose();
  });

  it("accepts peek images under image or url, and an empty one", async () => {
    const { callbacks, code, host } = createHarness();

    await code("window.setPeekImage", { image: PNG });
    await code("window.setPeekImage", { url: PNG });
    await code("window.setPeekImage", "");
    expect(callbacks.setPeekImage.mock.calls).toStrictEqual([
      [PNG],
      [PNG],
      [""],
    ]);
    await expect(
      code("window.setPeekImage", { image: "https://x.example/a.png" })
    ).resolves.toBe("bad-request");
    host.dispose();
  });

  describe("window.setUnsaved: the OS asks before it closes the window while the app has unsaved work", () => {
    it("tells the OS of the work by its name, cleaned and cut, and when there is none any more", async () => {
      const { host, result, setUnsaved } = createHarness();
      const answers = [
        await result("window.setUnsaved", {
          unsaved: true,
          what: "  trips​.sqlite\n",
        }),
        await result("window.setUnsaved", {
          unsaved: true,
          what: "y".repeat(200),
        }),
        await result("window.setUnsaved", { unsaved: false }),
        await result("window.setUnsaved", { unsaved: false, what: "a.csv" }),
      ];

      expect(answers).toStrictEqual(
        Array.from({ length: 4 }, () => ({ ok: true }))
      );
      expect(setUnsaved.mock.calls).toStrictEqual([
        [{ what: "trips.sqlite" }],
        [{ what: `${"y".repeat(UNSAVED_WHAT_MAX_LENGTH - 1)}…` }],
        [undefined],
        [undefined],
      ]);
      host.dispose();
    });

    it("tells unsaved work with no name as such, a name of hidden characters only too", async () => {
      const { host, result, setUnsaved } = createHarness();

      await expect(
        result("window.setUnsaved", { unsaved: true })
      ).resolves.toStrictEqual({ ok: true });
      await result("window.setUnsaved", { unsaved: true, what: "‮ ​" });
      expect(setUnsaved.mock.calls).toStrictEqual([[{}], [{}]]);
      host.dispose();
    });

    it("needs no permission", async () => {
      const { host, result, setUnsaved } = createHarness({
        app: { grants: {}, identity: "demo-app", manifest: MANIFEST },
      });

      await expect(
        result("window.setUnsaved", { unsaved: true, what: "notes.txt" })
      ).resolves.toStrictEqual({ ok: true });
      expect(setUnsaved).toHaveBeenCalledWith({ what: "notes.txt" });
      host.dispose();
    });

    it.each([
      ["nothing", undefined],
      ["a bare true", true],
      ["text", "unsaved"],
      ["an array", [true]],
      ["no unsaved", { what: "trips.sqlite" }],
      ["unsaved as text", { unsaved: "yes" }],
      ["unsaved as a number", { unsaved: 1 }],
      ["what as a number", { unsaved: true, what: 3 }],
      // eslint-disable-next-line unicorn/no-null
      ["what as null", { unsaved: true, what: null }],
      ["anything else beside them", { extra: 1, unsaved: true }],
    ])(
      "refuses %s as a bad request, telling the OS nothing",
      async (_label, params) => {
        const { code, host, setUnsaved } = createHarness();

        await expect(code("window.setUnsaved", params)).resolves.toBe(
          "bad-request"
        );
        expect(setUnsaved).not.toHaveBeenCalled();
        host.dispose();
      }
    );

    it("answers unsupported where the OS has no window to ask for", async () => {
      const other = createHarness();
      const { code, host } = createHarness({
        ui: { ...other.ui, setUnsaved: undefined },
      });

      other.host.dispose();

      await expect(code("window.setUnsaved", { unsaved: true })).resolves.toBe(
        "unsupported"
      );
      host.dispose();
    });
  });

  it("closes the window on request and validates resize", async () => {
    const { callbacks, code, host } = createHarness();

    await code("window.close");
    expect(callbacks.close).toHaveBeenCalledTimes(1);
    await expect(code("window.resize", { width: 10 })).resolves.toBe(
      "bad-request"
    );
    expect(callbacks.resize).not.toHaveBeenCalled();
    host.dispose();
  });

  it("resizes the window through the OS, within the bridge's bounds, and says whether it did", async () => {
    const { callbacks, host, result } = createHarness();

    await expect(
      result("window.resize", { height: 300.4, width: 99_999 })
    ).resolves.toStrictEqual({ applied: true, height: 300, width: 4096 });
    expect(callbacks.resize).toHaveBeenCalledWith({ height: 300, width: 4096 });

    callbacks.resize.mockReturnValueOnce(undefined);

    await expect(
      result("window.resize", { height: 300, width: 400 })
    ).resolves.toStrictEqual({ applied: false });
    host.dispose();
  });

  it("prefixes dialogs with the app name", async () => {
    const { code, host, result, ui } = createHarness();

    await expect(result("dialog.confirm", "Sure?")).resolves.toBe(true);
    expect(ui.confirm).toHaveBeenCalledWith("Demo App says:\n\nSure?");
    await expect(
      result("dialog.prompt", { default: "d", message: "Name" })
    ).resolves.toBe("typed");
    expect(ui.prompt).toHaveBeenCalledWith("Demo App says:\n\nName", "d");
    await code("dialog.alert", { message: "Done" });
    expect(ui.alert).toHaveBeenCalledWith("Demo App says:\n\nDone");
    host.dispose();
  });

  it("shows the app's dialogs one at a time, each once the one before is answered, the app's other requests answered meanwhile", async () => {
    const { host, request, result, ui } = createHarness();
    const answers: ((yes: boolean) => void)[] = [];
    const answerLater = (): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        answers.push(resolve);
      });

    ui.confirm.mockImplementation(answerLater);

    const first = request("dialog.confirm", "First?");
    const second = request("dialog.confirm", "Second?");

    await expect(result("hello")).resolves.toStrictEqual({
      version: BRIDGE_VERSION,
    });
    expect(ui.confirm.mock.calls).toStrictEqual([["Demo App says:\n\nFirst?"]]);
    answers[0](false);
    await expect(first).resolves.toMatchObject({ result: false });
    await tick();
    expect(ui.confirm).toHaveBeenLastCalledWith("Demo App says:\n\nSecond?");
    answers[1](true);
    await expect(second).resolves.toMatchObject({ result: true });
    host.dispose();
  });

  it(`lets at most ${MAX_WAITING_DIALOGS} dialogs wait (busy past them), and shows none whose turn comes once the app has gone`, async () => {
    const { app, code, host, ui } = createHarness();
    const answers: (() => void)[] = [];
    const answerLater = (): Promise<void> =>
      new Promise<void>((resolve) => {
        answers.push(resolve);
      });

    ui.alert.mockImplementation(answerLater);
    for (let index = 0; index < MAX_WAITING_DIALOGS; index += 1) {
      app.postMessage({
        id: 1000 + index,
        method: "dialog.alert",
        params: `Message ${index}`,
        type: "request",
      });
    }
    await tick();

    await expect(code("dialog.alert", "One more")).resolves.toBe("busy");
    expect(ui.alert).toHaveBeenCalledTimes(1);
    host.dispose();
    answers[0]();
    await tick();
    await tick();
    expect(ui.alert).toHaveBeenCalledTimes(1);
  });

  it("refuses a dialog without text", async () => {
    const { code, host } = createHarness();

    await expect(code("dialog.alert", { message: 5 })).resolves.toBe(
      "bad-request"
    );
    host.dispose();
  });

  it("opens a link after confirmation, not after refusal", async () => {
    const { host, result, ui } = createHarness();

    await expect(result("shell.open", "https://example.com/x")).resolves.toBe(
      true
    );
    expect(ui.openUrl).toHaveBeenCalledWith("https://example.com/x");
    ui.confirm.mockReturnValueOnce(false);
    await expect(result("shell.open", "https://example.com/y")).resolves.toBe(
      false
    );
    expect(ui.openUrl).toHaveBeenCalledTimes(1);
    host.dispose();
  });

  it("asks before a link as a question of the OS's: its yes says Open, and runs inside its click", async () => {
    const { host, result, ui } = createHarness();

    await result("shell.open", "https://example.com/x");

    const [message, question] = ui.confirm.mock.calls.at(-1) ?? [];

    expect(message).toContain("example.com");
    expect(question?.yes).toBe(OPEN_LABEL);
    expect(typeof question?.onYes).toBe("function");
    host.dispose();
  });

  it("opens a link without a question when the app may reach that server itself: any server, or one of its own", async () => {
    const manifest = manifestOf({
      entry: "index.html",
      id: "web-app",
      name: "Web App",
      permissions: [
        { key: "links" },
        { hosts: ["api.example.com"], key: "internet.hosts" },
        { key: "internet.any" },
      ],
      publisher: "Tests",
      sdk: 1,
      version: "1.0.0",
    });
    const any = createHarness({
      app: {
        grants: { "internet.any": true, links: true },
        identity: "web-app",
        manifest,
      },
    });

    await expect(
      any.result("shell.open", "https://elsewhere.example/x?id=1")
    ).resolves.toBe(true);
    expect(any.ui.confirm).not.toHaveBeenCalled();
    any.host.dispose();

    const own = createHarness({
      app: {
        grants: { "internet.hosts": true, links: true },
        identity: "web-app",
        manifest,
      },
    });

    await own.result("shell.open", "https://API.example.com/docs");
    await own.result("shell.open", "https://elsewhere.example/x");

    expect(own.ui.openUrl.mock.calls).toStrictEqual([
      ["https://api.example.com/docs"],
      ["https://elsewhere.example/x"],
    ]);
    expect(own.ui.confirm).toHaveBeenCalledTimes(1);
    own.host.dispose();
  });

  it("opens links and saves files without the question for an app the user lets do so, and only those", async () => {
    const accepted = new Set<AutoAcceptKey>(["links"]);
    const { host, result, ui } = createHarness({
      services: {
        ...createServices(),
        autoAccepted: (key) => accepted.has(key),
      },
    });

    await expect(result("shell.open", "https://example.com/x")).resolves.toBe(
      true
    );
    expect(ui.confirm).not.toHaveBeenCalled();

    await result("download.save", {
      bytes: new Uint8Array([1]),
      name: "a.txt",
    });

    expect(ui.confirm).toHaveBeenCalledTimes(1);

    accepted.add("downloads");
    await result("download.save", {
      bytes: new Uint8Array([2]),
      name: "b.txt",
    });

    expect(ui.confirm).toHaveBeenCalledTimes(1);
    expect(ui.saveFile.mock.calls.map(([name]) => name)).toStrictEqual([
      "a.txt",
      "b.txt",
    ]);
    host.dispose();
  });

  it("opens a link once, inside the click on Open, when the OS's window runs it there", async () => {
    const { host, result, ui } = createHarness();

    ui.confirm.mockImplementationOnce((_message, question) => {
      question?.onYes?.();

      return Promise.resolve(true);
    });

    await expect(result("shell.open", "https://example.com/x")).resolves.toBe(
      true
    );
    expect(ui.openUrl).toHaveBeenCalledTimes(1);
    expect(ui.openUrl).toHaveBeenCalledWith("https://example.com/x");
    host.dispose();
  });

  it("opens no website under Connections at autonomi or none: code denied, nothing asked of the user", async () => {
    const { code, host, ui } = createHarness();

    loadSettings({ connections: "autonomi" });

    try {
      await expect(code("shell.open", "https://example.com/x")).resolves.toBe(
        "denied"
      );
      expect(ui.confirm).not.toHaveBeenCalled();
      expect(ui.openUrl).not.toHaveBeenCalled();
    } finally {
      resetSettings();
      host.dispose();
    }
  });

  it("refuses links to local addresses, the OS and other schemes", async () => {
    const { code, host } = createHarness();

    await expect(code("shell.open", "https://localhost/")).resolves.toBe(
      "bad-request"
    );
    await expect(code("shell.open", `${OS_ORIGIN}/`)).resolves.toBe(
      "bad-request"
    );
    await expect(code("shell.open", "data:text/html,x")).resolves.toBe(
      "bad-request"
    );
    host.dispose();
  });

  it("opens a link to a file on the Autonomi network in the Autonomi Browser, never a web tab", async () => {
    const { host, openAutonomi, result, ui } = createHarness();

    await expect(
      result("shell.open", `autonomi://${AUTONOMI_ADDRESS}`)
    ).resolves.toBe(true);
    await expect(
      result("shell.open", { url: `ant://${AUTONOMI_ADDRESS.toUpperCase()}` })
    ).resolves.toBe(true);
    expect(openAutonomi.mock.calls).toStrictEqual([
      [AUTONOMI_ADDRESS],
      [AUTONOMI_ADDRESS],
    ]);
    expect(ui.openUrl).not.toHaveBeenCalled();
    expect(ui.confirm).not.toHaveBeenCalled();
    host.dispose();
  });

  it.each([
    ["no address", "autonomi://not-an-address"],
    ["no slashes", `ant:${AUTONOMI_ADDRESS}`],
    ["a path after the address", `autonomi://${AUTONOMI_ADDRESS}/notes.md`],
    ["a hidden character", `autonomi://${AUTONOMI_ADDRESS}\u200B`],
  ])(
    "refuses an Autonomi link with %s, opening nothing",
    async (_label, url) => {
      const { code, host, openAutonomi, ui } = createHarness();

      await expect(code("shell.open", url)).resolves.toBe("bad-request");
      expect(openAutonomi).not.toHaveBeenCalled();
      expect(ui.openUrl).not.toHaveBeenCalled();
      host.dispose();
    }
  );

  it("needs the links permission and a gesture for an Autonomi link, and opens none where nothing can", async () => {
    const link = `autonomi://${AUTONOMI_ADDRESS}`;
    const denied = createHarness({
      app: { grants: {}, identity: "demo-app", manifest: MANIFEST },
    });
    const idle = createHarness({ limits: { activationWaitMs: 30 } });
    const bare = createHarness();

    idle.ui.hasUserActivation.mockReturnValue(false);
    delete (bare.ui as Partial<BridgeUi>).openAutonomi;

    await expect(denied.code("shell.open", link)).resolves.toBe("denied");
    await expect(idle.code("shell.open", link)).resolves.toBe("denied");
    await expect(bare.code("shell.open", link)).resolves.toBe("unsupported");
    expect(
      [denied, idle].map(({ openAutonomi }) => openAutonomi.mock.calls)
    ).toStrictEqual([[], []]);
    [denied, idle, bare].forEach(({ host }) => host.dispose());
  });

  it("needs a recent gesture for links and the clipboard", async () => {
    const { code, host, ui } = createHarness({
      limits: { activationWaitMs: 30 },
    });

    ui.hasUserActivation.mockReturnValue(false);
    await expect(code("shell.open", "https://example.com/")).resolves.toBe(
      "denied"
    );
    await expect(code("clipboard.write", "copied")).resolves.toBe("denied");
    expect(ui.openUrl).not.toHaveBeenCalled();
    host.dispose();
  });

  it("waits for a gesture that lands on the OS page just after the request", async () => {
    const { host, result, ui } = createHarness();

    ui.hasUserActivation
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    await expect(result("shell.open", "https://example.com/")).resolves.toBe(
      true
    );
    expect(ui.hasUserActivation).toHaveBeenCalledTimes(4);
    expect(ui.openUrl).toHaveBeenCalledWith("https://example.com/");
    host.dispose();
  });

  it("saves downloads under a cleaned name after confirmation", async () => {
    const { host, result, ui } = createHarness();
    const bytes = new Uint8Array([1, 2, 3]);

    await expect(
      result("download.save", { bytes, name: "../x/out.txt" })
    ).resolves.toBe(true);
    expect(ui.saveFile).toHaveBeenCalledWith("out.txt", expect.any(Blob));
    expect(ui.confirm.mock.calls.at(-1)?.[0]).toContain("out.txt");
    expect(ui.confirm.mock.calls.at(-1)?.[0]).toContain("3 bytes");
    expect(ui.confirm.mock.calls.at(-1)?.[1]).toStrictEqual({
      yes: SAVE_LABEL,
    });
    host.dispose();
  });

  it("refuses downloads with a bad name or no bytes", async () => {
    const { code, host } = createHarness();
    const bytes = new Uint8Array([1, 2, 3]);

    await expect(
      code("download.save", { bytes, name: "evil.url" })
    ).resolves.toBe("bad-request");
    await expect(
      code("download.save", { bytes: "text", name: "a.txt" })
    ).resolves.toBe("bad-request");
    await expect(code("download.save", "a.txt")).resolves.toBe("bad-request");
    host.dispose();
  });

  it("writes the clipboard and reports when it is not available", async () => {
    const { code, host, ui } = createHarness();

    await expect(code("clipboard.write", "copied")).resolves.toBeUndefined();
    expect(ui.writeClipboard).toHaveBeenCalledWith("copied");
    ui.writeClipboard.mockRejectedValueOnce(new Error("nope"));
    await expect(code("clipboard.write", "copied")).resolves.toBe("denied");
    host.dispose();
  });

  it("reads pack files by pack path only", async () => {
    const { code, host } = createHarness();

    await expect(code("pack.read", "../secret")).resolves.toBe("bad-request");
    await expect(code("pack.read", "/abs")).resolves.toBe("bad-request");
    await expect(code("pack.read", "missing.bin")).resolves.toBe("not-found");
    host.dispose();
  });

  it("transfers the bytes of a pack file", async () => {
    const { host, os, result } = createHarness();
    const bytes = await result("pack.read", { path: "data/level.bin" });

    expect(bytes).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(bytes as ArrayBuffer)]).toStrictEqual([1, 2, 3]);
    expect(os.sent.at(-1)?.transfer).toStrictEqual([bytes]);
    host.dispose();
  });

  it("stops the app when it floods the port", async () => {
    let now = 0;
    const { app, callbacks, code, os } = createHarness({
      limits: { burstMessages: 2, messagesPerSecond: 1 },
      now: () => now,
    });

    await code("hello");
    await code("hello");
    app.postMessage({ id: 3, method: "hello", type: "request" });
    await tick(20);
    expect(callbacks.terminate).toHaveBeenCalledWith(
      "rate-limited: too many messages"
    );
    expect(os.closed).toBe(true);

    now = 5000;
    app.postMessage({ id: 4, method: "hello", type: "request" });
    await tick(20);
    expect(
      os.sent.filter(({ message }) => (message as BridgeResponse).id === 4)
    ).toHaveLength(0);
  });

  it.each([
    ["an Error", new Error("x".repeat(100_000))],
    ["a RegExp", /x{100000}/],
  ])(
    "stops the app when a message carries %s, whose text the cap would not see",
    async (_what, value) => {
      const { app, callbacks } = createHarness();

      app.postMessage({
        id: 1,
        method: "window.setTitle",
        params: value,
        type: "request",
      });
      await tick(20);

      expect(callbacks.terminate).toHaveBeenCalledWith(
        "unsupported value in message"
      );
    }
  );

  it("stops the app when a message is too large", async () => {
    const { app, callbacks } = createHarness({
      limits: { maxMessageBytes: 64 },
    });

    app.postMessage({
      id: 1,
      method: "window.setTitle",
      params: { title: "x".repeat(100) },
      type: "request",
    });
    await tick(20);
    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");
  });

  it("asks the app to close and waits for its answer", async () => {
    const { app, host, os } = createHarness();
    let resolved = false;
    const closing = host.requestClose(1000).then(() => {
      resolved = true;
    });

    await tick();
    expect(os.sent.at(-1)?.message).toStrictEqual({
      deadlineMs: 1000,
      type: "closing",
    });
    expect(resolved).toBe(false);
    app.postMessage({ type: "closed" });
    await closing;
    expect(resolved).toBe(true);
    host.dispose();
  });

  it("gives up waiting for the app at the deadline", async () => {
    const { host } = createHarness();
    const started = Date.now();

    await host.requestClose(30);
    expect(Date.now() - started).toBeGreaterThanOrEqual(25);
    host.dispose();
  });

  it("sends events and the init message over the port until disposed", async () => {
    const { host, os } = createHarness();

    host.sendInit({
      appId: "demo-app",
      files: {},
      grants: {},
      manifest: { entry: "index.html", name: "Demo App" },
      storage: {},
      storageLimit: DEFAULT_STORAGE_QUOTA,
      type: "init",
    });
    host.send({ type: "focus" });
    expect(
      os.sent.map(({ message }) => (message as PortMessage).type)
    ).toStrictEqual(["init", "focus"]);
    host.dispose();
    host.send({ type: "blur" });
    expect(os.sent).toHaveLength(2);
    expect(os.closed).toBe(true);
    await tick();
  });
});

describe("appDataPathFor", () => {
  it("places plain relative paths inside the app's data folder", () => {
    expect(appDataPathFor("demo-app", "settings.json")).toBe(
      "/AppData/demo-app/settings.json"
    );
    expect(appDataPathFor("demo-app", "saves/slot 1.bin")).toBe(
      "/AppData/demo-app/saves/slot 1.bin"
    );
  });

  it.each([
    "../other/x",
    "/abs.txt",
    ".hidden",
    "a/../b",
    "a/./b",
    "a//b",
    "x.url",
    "con",
    "",
    `${"a/".repeat(10)}b`,
    "x".repeat(300),
    42,
    undefined,
  ])("refuses %p", (path) => {
    expect(appDataPathFor("demo-app", path)).toBeUndefined();
  });

  it("refuses an identity that is not a plain id", () => {
    expect(appDataPathFor("../etc", "x.txt")).toBeUndefined();
    expect(appDataPathFor("Demo", "x.txt")).toBeUndefined();
  });
});

describe("typesForName", () => {
  it("derives the extension with the dot, lower case, or nothing", () => {
    expect(typesForName("untitled.PNG")).toStrictEqual([".png"]);
    expect(typesForName("README")).toStrictEqual([]);
    expect(typesForName("archive.tar.gz")).toStrictEqual([".gz"]);
  });
});

describe("pickTypes", () => {
  it("keeps plain lower-case extensions, at most 64", () => {
    expect(
      pickTypes([".png", ".JPG", "gif", ".too-long-extension", 7])
    ).toStrictEqual([".png", ".jpg"]);
    expect(pickTypes("png")).toStrictEqual([]);
    expect(pickTypes(Array.from({ length: 100 }, () => ".a"))).toHaveLength(64);
  });
});

describe("toBytes", () => {
  it("accepts buffers and views, and nothing else", async () => {
    const backing = new Uint8Array([1, 2, 3, 4, 5]);
    const view = backing.subarray(1, 3);

    expect([...((await toBytes(view)) as Uint8Array)]).toStrictEqual([2, 3]);
    expect([
      ...((await toBytes(new Uint8Array([7]).buffer)) as Uint8Array),
    ]).toStrictEqual([7]);
    await expect(toBytes("text")).resolves.toBeUndefined();
    await expect(toBytes({ byteLength: 3 })).resolves.toBeUndefined();
  });
});

describe("toArrayBuffer", () => {
  it("copies a view into its own buffer", () => {
    const backing = new Uint8Array([1, 2, 3, 4, 5]);
    const copy = toArrayBuffer(backing.subarray(1, 3));

    expect([...new Uint8Array(copy)]).toStrictEqual([2, 3]);
    expect(copy).not.toBe(backing.buffer);
  });
});

const FILES_MANIFEST = manifestOf({
  entry: "index.html",
  id: "demo-app",
  name: "Demo App",
  permissions: [{ key: "files" }, { key: "storage" }],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
});

type FakeFs = {
  entries: Map<string, Uint8Array>;
  folders: Set<string>;
  fs: BridgeFileSystem;
};

const missing = (path: string): Error =>
  Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });

const NOT_THERE = { isDirectory: false, modified: 0, size: -1 } as const;

const createFakeFs = (): FakeFs => {
  const entries = new Map<string, Uint8Array>([
    ["/Users/Public/Documents/a.txt", new Uint8Array([65, 66, 67])],
    ["/Users/Public/Pictures/p.png", new Uint8Array([137, 80])],
  ]);
  const folders = new Set<string>([
    "/",
    "/Users",
    "/Users/Public",
    "/Users/Public/Documents",
    "/Users/Public/Pictures",
  ]);

  return {
    entries,
    folders,
    fs: {
      deletePath: (path) => Promise.resolve(entries.delete(path)),
      exists: (path) => Promise.resolve(entries.has(path) || folders.has(path)),
      mkdirRecursive: (path) => {
        const parts = path.split("/").filter(Boolean);

        parts.forEach((_part, index) => {
          folders.add(`/${parts.slice(0, index + 1).join("/")}`);
        });

        return Promise.resolve();
      },
      readdir: (path) => {
        if (!folders.has(path)) return Promise.reject(missing(path));

        const children = new Set<string>();

        for (const child of [...folders, ...entries.keys()]) {
          if (child !== path && dirname(child) === path) {
            children.add(basename(child));
          }
        }

        return Promise.resolve([...children]);
      },
      readFile: (path) =>
        Promise.resolve(entries.get(path) ?? new Uint8Array()),
      stat: (path) => {
        if (folders.has(path)) {
          return Promise.resolve({ isDirectory: true, modified: 1, size: 0 });
        }

        const data = entries.get(path);

        return Promise.resolve(
          data
            ? {
                isDirectory: false,
                modified: 1_700_000_000_000,
                size: data.byteLength,
              }
            : NOT_THERE
        );
      },
      updateFolder: jest.fn(),
      writeFile: (path, data, overwrite) => {
        if (!folders.has(dirname(path))) return Promise.reject(missing(path));
        if (entries.has(path) && !overwrite) return Promise.resolve(false);

        entries.set(path, new Uint8Array(data));

        return Promise.resolve(true);
      },
    },
  };
};

type FileHarness = Omit<Harness, "openAutonomi" | "setUnsaved"> & {
  fakeFs: FakeFs;
  handles: FileHandleTable;
  openCatalogEditor: jest.Mock<void, [string]>;
  pickFile: jest.MockedFunction<PickFile>;
  storage: FakeStorage;
};

type FileHarnessSetup = {
  fakeFs?: FakeFs;
  getGrants?: () => Record<string, boolean>;
  manifest?: AppManifest;
  storage?: FakeStorage;
  storageLimit?: () => Promise<number>;
};

const FILE_GRANTS: Record<string, boolean> = { files: true, storage: true };
// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;

const createFileHarness = (
  grants = FILE_GRANTS,
  limits?: Partial<BridgeLimits>,
  {
    fakeFs = createFakeFs(),
    getGrants,
    manifest = FILES_MANIFEST,
    storage = createStorage(),
    storageLimit,
  }: FileHarnessSetup = {}
): FileHarness => {
  const { app, os } = createChannel();
  const handles = createFileHandleTable("demo-app");
  const pickFile = jest.mocked<PickFile>(
    jest.fn<ReturnType<PickFile>, Parameters<PickFile>>(() =>
      Promise.resolve(CANCELLED)
    )
  );
  const callbacks: jest.Mocked<Required<BridgeHostCallbacks>> = {
    close: jest.fn(),
    hello: jest.fn(),
    resize: jest.fn((size: { height: number; width: number }) => size),
    setFullscreen: jest.fn((on: boolean) => on),
    setPeekImage: jest.fn(),
    setTitle: jest.fn(),
    storageFull: jest.fn(),
    terminate: jest.fn(),
  };
  const openCatalogEditor = jest.fn<void, [string]>();
  const ui: jest.Mocked<BridgeUi> = {
    alert: jest.fn(),
    confirm: jest.fn((_message: string) => true),
    hasUserActivation: jest.fn(() => true),
    openCatalogEditor,
    openUrl: jest.fn(),
    pickFile,
    prompt: jest.fn((_message: string, _defaultValue: string) => "typed"),
    saveFile: jest.fn(),
    writeClipboard: jest.fn((_text: string) => Promise.resolve()),
  };
  const host = createBridgeHost({
    app: { grants, identity: "demo-app", manifest },
    callbacks,
    limits,
    osOrigin: OS_ORIGIN,
    port: os as unknown as MessagePort,
    services: {
      ...createServices(),
      fileHandles: handles,
      files: fakeFs.fs,
      ...(getGrants && { getGrants }),
      storage,
      ...(storageLimit && { storageLimit }),
    },
    ui,
  });
  let nextId = 1;
  const request = async (
    method: string,
    params?: unknown
  ): Promise<BridgeResponse> => {
    const id = nextId;

    nextId += 1;

    const sentBefore = os.sent.length;

    app.postMessage({ id, method, params, type: "request" });

    for (let waited = 0; waited < 50; waited += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();

      const response = os.sent
        .slice(sentBefore)
        .map(({ message }) => message as PortMessage)
        .find(
          (message): message is BridgeResponse =>
            message.type === "response" && message.id === id
        );

      if (response) return response;
    }

    throw new Error(`no response to ${method}`);
  };
  const code = async (
    method: string,
    params?: unknown
  ): Promise<string | undefined> => {
    const response = await request(method, params);

    return "error" in response ? response.error.code : undefined;
  };
  const result = async (method: string, params?: unknown): Promise<unknown> => {
    const response = await request(method, params);

    return "result" in response ? response.result : undefined;
  };

  return {
    app,
    callbacks,
    code,
    fakeFs,
    handles,
    host,
    openCatalogEditor,
    os,
    pickFile,
    request,
    result,
    storage,
    ui,
  };
};

const bytesOf = (value: unknown): number[] => [
  ...new Uint8Array(value as ArrayBuffer),
];

type Choice = { choose: (paths: null | string[]) => void };

const deferPicker = (pickFile: jest.MockedFunction<PickFile>): Choice => {
  const choice: Choice = {
    choose: () => {
      throw new Error("the picker was not opened");
    },
  };

  pickFile.mockReturnValueOnce(
    new Promise((resolve) => {
      choice.choose = resolve;
    })
  );

  return choice;
};

const sendRequest = (
  { app }: FileHarness,
  id: number,
  method: string,
  params: unknown
): void => {
  app.postMessage({ id, method, params, type: "request" });
};

const responseTo = (
  { os }: FileHarness,
  id: number
): BridgeResponse | undefined =>
  os.sent
    .map(({ message }) => message as PortMessage)
    .find(
      (message): message is BridgeResponse =>
        message.type === "response" && message.id === id
    );

describe("createBridgeHost files", () => {
  it("answers unsupported without a file system or a picker", async () => {
    const { code, host } = createHarness({
      app: {
        grants: { files: true, storage: true },
        identity: "demo-app",
        manifest: FILES_MANIFEST,
      },
    });

    await expect(code("pick.open", {})).resolves.toBe("unsupported");
    await expect(
      code("fs.create", { bytes: new ArrayBuffer(1), path: "a" })
    ).resolves.toBe("unsupported");
    host.dispose();
  });

  it("opens a file through the picker and hands back bytes with a read-only handle", async () => {
    const { handles, host, os, pickFile, result } = createFileHarness();

    pickFile.mockResolvedValueOnce(["/Users/Public/Documents/a.txt"]);

    const file = (await result("pick.open", {
      types: [".txt", ".MD", "bad"],
    })) as LaunchFile;

    expect(pickFile).toHaveBeenCalledWith({
      mode: "open",
      multiple: false,
      title: "Demo App wants to open a file",
      types: [".txt", ".md"],
    });
    expect({ bytes: bytesOf(file.bytes), name: file.name }).toStrictEqual({
      bytes: [65, 66, 67],
      name: "a.txt",
    });
    expect(isFileHandle(file.handle)).toBe(true);
    expect(handles.resolve(file.handle)).toStrictEqual({
      path: "/Users/Public/Documents/a.txt",
      writable: false,
    });
    expect(os.sent.at(-1)?.transfer).toStrictEqual([file.bytes]);
    host.dispose();
  });

  it("returns null when the picker is cancelled and an array when multiple", async () => {
    const { host, pickFile, result } = createFileHarness();

    await expect(result("pick.open", {})).resolves.toBeNull();
    pickFile.mockResolvedValueOnce([
      "/Users/Public/Documents/a.txt",
      "/Users/Public/Pictures/p.png",
    ]);

    const files = (await result("pick.open", {
      multiple: true,
    })) as LaunchFile[];

    expect(files.map(({ name }) => name)).toStrictEqual(["a.txt", "p.png"]);
    host.dispose();
  });

  it("needs the files permission and a gesture for pick.open", async () => {
    const denied = createFileHarness({ storage: true });

    await expect(denied.code("pick.open", {})).resolves.toBe("denied");
    denied.host.dispose();

    const { code, host, pickFile, ui } = createFileHarness(FILE_GRANTS, {
      activationWaitMs: 30,
    });

    ui.hasUserActivation.mockReturnValue(false);
    await expect(code("pick.open", {})).resolves.toBe("denied");
    expect(pickFile).not.toHaveBeenCalled();
    host.dispose();
  });

  it("refuses protected and relative paths even if the picker returned them", async () => {
    const { code, host, pickFile } = createFileHarness();

    pickFile.mockResolvedValueOnce(["/session.json"]);
    await expect(code("pick.open", {})).resolves.toBe("denied");
    pickFile.mockResolvedValueOnce(["relative.txt"]);
    await expect(code("pick.open", {})).resolves.toBe("denied");
    pickFile.mockResolvedValueOnce(["/Users/Public/Documents"]);
    await expect(code("pick.open", {})).resolves.toBe("bad-request");
    pickFile.mockResolvedValueOnce(["/Users/Public/Documents/missing.txt"]);
    await expect(code("pick.open", {})).resolves.toBe("not-found");
    host.dispose();
  });

  it("reads and stats a picked handle, and nothing else", async () => {
    const { code, handles, host, result } = createFileHarness();
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });

    expect(bytesOf(await result("fs.read", { handle }))).toStrictEqual([
      65, 66, 67,
    ]);
    await expect(result("fs.stat", { handle })).resolves.toStrictEqual({
      modified: 1_700_000_000_000,
      name: "a.txt",
      size: 3,
    });
    await expect(
      code("fs.read", { handle: "/Users/Public/Documents/a.txt" })
    ).resolves.toBe("not-found");
    await expect(code("fs.read", { handle: "f".repeat(32) })).resolves.toBe(
      "not-found"
    );
    await expect(code("fs.read", {})).resolves.toBe("not-found");
    host.dispose();
  });

  it("ends what a switch allowed as soon as it is turned off in the App Store, the app running", async () => {
    const now: Record<string, boolean> = { ...FILE_GRANTS };
    const { code, handles, host } = createFileHarness(FILE_GRANTS, undefined, {
      getGrants: () => now,
    });
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });
    const before = await code("fs.read", { handle });

    now.files = false;

    expect(before).toBeUndefined();
    await expect(code("fs.read", { handle })).resolves.toBe("denied");
    await expect(code("fs.stat", { handle })).resolves.toBe("denied");
    host.dispose();
  });

  it("answers a handle's file that is not there any more as not there, as the OS's file system says it", async () => {
    const { code, fakeFs, handles, host, result } = createFileHarness();
    const path = "/Users/Public/Documents/a.txt";
    const handle = handles.create(path, { writable: false });
    const empty = handles.create("/Users/Public/Documents/empty.txt", {
      writable: false,
    });

    fakeFs.entries.set("/Users/Public/Documents/empty.txt", new Uint8Array());
    fakeFs.entries.delete(path);

    await expect(code("fs.stat", { handle })).resolves.toBe("not-found");
    await expect(code("fs.read", { handle })).resolves.toBe("not-found");
    expect(bytesOf(await result("fs.read", { handle: empty }))).toStrictEqual(
      []
    );

    const other = handles.create("/Users/Public/Pictures/p.png", {
      writable: false,
    });

    jest.spyOn(fakeFs.fs, "readFile").mockResolvedValueOnce(new Uint8Array());

    await expect(code("fs.read", { handle: other })).resolves.toBe("not-found");
    host.dispose();
  });

  it("writes through a read-only handle (a file the user opened with the app) without a question, then holds it writable", async () => {
    const { fakeFs, handles, host, result, ui } = createFileHarness();
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });

    await expect(
      result("fs.write", { bytes: new Uint8Array([1, 2]), handle })
    ).resolves.toStrictEqual({ ok: true });
    expect([
      ...(fakeFs.entries.get("/Users/Public/Documents/a.txt") ?? []),
    ]).toStrictEqual([1, 2]);
    expect(handles.resolve(handle)?.writable).toBe(true);
    expect(fakeFs.fs.updateFolder).toHaveBeenCalledWith(
      "/Users/Public/Documents",
      "a.txt"
    );

    ui.confirm.mockClear();
    await result("fs.write", { bytes: new Uint8Array([3]), handle });
    expect(ui.confirm).not.toHaveBeenCalled();
    host.dispose();
  });

  it("refuses writes without bytes and reads of handles without the permission", async () => {
    const { code, handles, host } = createFileHarness({ storage: true });
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    await expect(code("fs.read", { handle })).resolves.toBe("denied");
    await expect(code("fs.write", { bytes: "text", handle })).resolves.toBe(
      "denied"
    );
    host.dispose();

    const allowed = createFileHarness();
    const writable = allowed.handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    await expect(
      allowed.code("fs.write", { bytes: "text", handle: writable })
    ).resolves.toBe("bad-request");
    allowed.host.dispose();
  });

  it("saves a new file where the picker says and returns a writable handle", async () => {
    const { fakeFs, handles, host, pickFile, result, ui } = createFileHarness();

    pickFile.mockResolvedValueOnce(["/Users/Public/Pictures/drawing.png"]);

    const saved = (await result("pick.save", {
      bytes: new Uint8Array([9, 9]),
      name: "../untitled.png",
      type: "image/png",
    })) as { handle: string; name: string };

    expect(pickFile).toHaveBeenCalledWith({
      defaultName: "untitled.png",
      mode: "save",
      title: "Demo App wants to save a file",
      types: [".png"],
    });
    expect({
      ...handles.resolve(saved.handle),
      name: saved.name,
    }).toStrictEqual({
      name: "drawing.png",
      path: "/Users/Public/Pictures/drawing.png",
      writable: true,
    });
    expect([
      ...(fakeFs.entries.get("/Users/Public/Pictures/drawing.png") ?? []),
    ]).toStrictEqual([9, 9]);

    await result("fs.write", {
      bytes: new Uint8Array([1]),
      handle: saved.handle,
    });
    expect(ui.confirm).not.toHaveBeenCalled();
    host.dispose();
  });

  it("answers null when the save dialog is cancelled and refuses bad names", async () => {
    const { code, host, pickFile, result } = createFileHarness();
    const bytes = new Uint8Array([1]);

    await expect(
      result("pick.save", { bytes, name: "a.txt" })
    ).resolves.toBeNull();
    await expect(code("pick.save", { bytes, name: "evil.url" })).resolves.toBe(
      "bad-request"
    );
    await expect(
      code("pick.save", { bytes: "x", name: "a.txt" })
    ).resolves.toBe("bad-request");
    await expect(code("pick.save", "a.txt")).resolves.toBe("bad-request");
    pickFile.mockResolvedValueOnce(["/Users/Public/Start Menu/x.txt"]);
    await expect(code("pick.save", { bytes, name: "x.txt" })).resolves.toBe(
      "denied"
    );
    host.dispose();
  });

  it.each([
    ["the OS's sync records", "/Users/Public/Documents/Autonomi sync.json"],
    [
      "a copy of them kept aside",
      "/Users/Public/Documents/Autonomi sync.json.bad",
    ],
    [
      "the OS's uploads history",
      "/Users/Public/Documents/Autonomi uploads.json",
    ],
  ])(
    "refuses an app %s, to write or to open, whatever the picker returned",
    async (_label, path) => {
      const { code, fakeFs, host, pickFile } = createFileHarness();

      fakeFs.entries.set(path, new Uint8Array([7]));
      pickFile.mockResolvedValueOnce([path]);
      await expect(
        code("pick.save", { bytes: new Uint8Array([1]), name: "x.json" })
      ).resolves.toBe("denied");
      pickFile.mockResolvedValueOnce([path]);
      await expect(code("pick.open", {})).resolves.toBe("denied");
      expect([...(fakeFs.entries.get(path) ?? [])]).toStrictEqual([7]);
      host.dispose();
    }
  );

  it("saves back to a known handle without the dialog", async () => {
    const { fakeFs, handles, host, pickFile, result, ui } = createFileHarness();
    const readOnly = handles.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });
    const bytes = new Uint8Array([5]);

    await expect(
      result("pick.save", { bytes, handle: readOnly, name: "renamed.txt" })
    ).resolves.toStrictEqual({ handle: readOnly, name: "a.txt" });
    expect(ui.confirm).not.toHaveBeenCalled();
    expect([
      ...(fakeFs.entries.get("/Users/Public/Documents/a.txt") ?? []),
    ]).toStrictEqual([5]);
    expect(handles.resolve(readOnly)?.writable).toBe(true);
    expect(pickFile).not.toHaveBeenCalled();
    host.dispose();
  });

  it("falls back to the dialog for a handle it does not know", async () => {
    const { host, pickFile, result } = createFileHarness();

    await expect(
      result("pick.save", {
        bytes: new Uint8Array([5]),
        handle: "0".repeat(32),
        name: "b.txt",
      })
    ).resolves.toBeNull();
    expect(pickFile).toHaveBeenCalledTimes(1);
    host.dispose();
  });

  it("creates, reads and deletes files in the app's own data folder", async () => {
    const { code, fakeFs, handles, host, result } = createFileHarness();
    const created = (await result("fs.create", {
      bytes: new Uint8Array([1, 2, 3]),
      path: "saves/slot1.bin",
    })) as { handle: string };

    expect(handles.resolve(created.handle)).toStrictEqual({
      path: "/AppData/demo-app/saves/slot1.bin",
      writable: true,
    });
    expect(fakeFs.folders.has("/AppData/demo-app/saves")).toBe(true);
    expect(bytesOf(await result("fs.read", created))).toStrictEqual([1, 2, 3]);
    await expect(result("fs.delete", created)).resolves.toStrictEqual({
      ok: true,
    });
    expect({
      entry: fakeFs.entries.has("/AppData/demo-app/saves/slot1.bin"),
      handle: handles.resolve(created.handle),
      secondDelete: await code("fs.delete", created),
    }).toStrictEqual({
      entry: false,
      handle: undefined,
      secondDelete: "not-found",
    });
    host.dispose();
  });

  it("keeps fs.create inside the folder and fs.delete out of everything else", async () => {
    const { code, handles, host } = createFileHarness();
    const bytes = new Uint8Array([1]);

    await expect(
      code("fs.create", { bytes, path: "../other/x" })
    ).resolves.toBe("bad-request");
    await expect(
      code("fs.create", { bytes, path: "/AppData/demo-app/x" })
    ).resolves.toBe("bad-request");
    await expect(code("fs.create", { bytes, path: ".secret" })).resolves.toBe(
      "bad-request"
    );
    await expect(
      code("fs.create", { bytes: "x", path: "ok.txt" })
    ).resolves.toBe("bad-request");

    const picked = handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    await expect(code("fs.delete", { handle: picked })).resolves.toBe("denied");
    host.dispose();
  });

  it("gates app data handles on the storage permission", async () => {
    const { code, handles, host } = createFileHarness({ files: true });
    const own = handles.create("/AppData/demo-app/x.bin", { writable: true });

    await expect(
      code("fs.create", { bytes: new Uint8Array([1]), path: "x.bin" })
    ).resolves.toBe("denied");
    await expect(code("fs.read", { handle: own })).resolves.toBe("denied");
    await expect(code("fs.delete", { handle: own })).resolves.toBe("denied");
    host.dispose();
  });

  it("keeps answering other requests while the picker is open", async () => {
    const harness = createFileHarness();
    const { host, pickFile, result } = harness;
    const choice = deferPicker(pickFile);

    sendRequest(harness, 900, "pick.open", {});
    await tick();

    await expect(result("hello")).resolves.toStrictEqual({
      version: BRIDGE_VERSION,
    });
    await result("storage.set", { key: "k", value: "v" });
    await expect(result("storage.get", "k")).resolves.toBe("v");
    expect(responseTo(harness, 900)).toBeUndefined();

    choice.choose(["/Users/Public/Documents/a.txt"]);
    await tick();
    await tick();
    expect(
      (responseTo(harness, 900) as { result: LaunchFile }).result.name
    ).toBe("a.txt");
    host.dispose();
  });

  it("refuses a second dialog while one is open, and allows the next", async () => {
    const harness = createFileHarness();
    const { code, host, pickFile, result } = harness;
    const choice = deferPicker(pickFile);

    sendRequest(harness, 900, "pick.open", {});
    await tick();

    await expect(code("pick.open", {})).resolves.toBe("denied");
    await expect(
      code("pick.save", { bytes: new Uint8Array([1]), name: "b.txt" })
    ).resolves.toBe("denied");
    expect(pickFile).toHaveBeenCalledTimes(1);

    choice.choose(CANCELLED);
    await tick();
    await tick();
    pickFile.mockResolvedValueOnce(["/Users/Public/Pictures/p.png"]);
    expect(((await result("pick.open", {})) as LaunchFile).name).toBe("p.png");
    host.dispose();
  });

  it("writes nothing for a save dialog answered after the app has gone", async () => {
    const harness = createFileHarness();
    const { fakeFs, handles, host, pickFile } = harness;
    const choice = deferPicker(pickFile);

    sendRequest(harness, 901, "pick.save", {
      bytes: new Uint8Array([7]),
      name: "late.txt",
    });
    await tick();
    expect(pickFile).toHaveBeenCalledTimes(1);

    host.dispose();
    choice.choose(["/Users/Public/Documents/late.txt"]);
    await tick();
    await tick();
    expect(fakeFs.entries.has("/Users/Public/Documents/late.txt")).toBe(false);
    expect(handles.size).toBe(0);
  });
});

describe("measureAppDataFolder", () => {
  const FOLDER = "/AppData/demo-app";

  it("adds up the files in every folder and counts the entries; a missing folder holds nothing", async () => {
    const { entries, folders, fs } = createFakeFs();

    await expect(measureAppDataFolder(fs, FOLDER)).resolves.toStrictEqual({
      bytes: 0,
      complete: true,
      entries: 0,
    });

    folders.add("/AppData");
    folders.add(FOLDER);
    folders.add(`${FOLDER}/saves`);
    entries.set(`${FOLDER}/a.bin`, new Uint8Array(10));
    entries.set(`${FOLDER}/saves/b.bin`, new Uint8Array(5));
    entries.set("/AppData/other-app/c.bin", new Uint8Array(99));

    await expect(measureAppDataFolder(fs, FOLDER)).resolves.toStrictEqual({
      bytes: 15,
      complete: true,
      entries: 3,
    });
  });

  it("counts only the plain children of each folder", async () => {
    const stat = jest.fn((_path: string) =>
      Promise.resolve({ isDirectory: false, modified: 1, size: 7 })
    );
    const odd = {
      exists: () => Promise.resolve(true),
      readdir: () => Promise.resolve(["", ".", "..", "x/../..", "a/b", "ok"]),
      stat,
    };

    await expect(measureAppDataFolder(odd, FOLDER)).resolves.toStrictEqual({
      bytes: 7,
      complete: true,
      entries: 1,
    });
    expect(stat.mock.calls).toStrictEqual([[`${FOLDER}/ok`]]);
  });

  it("stops counting past the entry cap", async () => {
    const names = Array.from(
      { length: APP_DATA_MAX_ENTRIES + 50 },
      (_name, index) => `f${index}`
    );
    const stat = jest.fn(() =>
      Promise.resolve({ isDirectory: false, modified: 1, size: 1 })
    );
    const crowded = {
      exists: () => Promise.resolve(true),
      readdir: () => Promise.resolve(names),
      stat,
    };

    await expect(measureAppDataFolder(crowded, FOLDER)).resolves.toStrictEqual({
      bytes: APP_DATA_MAX_ENTRIES,
      complete: false,
      entries: APP_DATA_MAX_ENTRIES + 1,
    });
    expect(stat).toHaveBeenCalledTimes(APP_DATA_MAX_ENTRIES);
  });
});

const create = (
  harness: FileHarness,
  path: string,
  size: number
): Promise<string | undefined> =>
  harness.code("fs.create", { bytes: new Uint8Array(size), path });

const setting = (bytes: number): { key: string; value: string } => ({
  key: "k",
  value: "v".repeat(bytes / 2 - 1),
});

describe("createBridgeHost app data limit", () => {
  const LIMIT = 1000;
  const LIMITED_MANIFEST = manifestOf({
    entry: "index.html",
    id: "demo-app",
    name: "Demo App",
    permissions: [{ key: "files" }, { key: "storage", quota: LIMIT }],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });
  const FOLDER = "/AppData/demo-app";

  const limitedHarness = (setup: FileHarnessSetup = {}): FileHarness =>
    createFileHarness(FILE_GRANTS, undefined, {
      manifest: LIMITED_MANIFEST,
      storage: createStorage(LIMIT),
      ...setup,
    });

  const fsWithAppData = (files: Record<string, number>): FakeFs => {
    const fakeFs = createFakeFs();

    fakeFs.folders.add("/AppData");
    fakeFs.folders.add(FOLDER);
    Object.entries(files).forEach(([name, size]) => {
      fakeFs.entries.set(`${FOLDER}/${name}`, new Uint8Array(size));
    });

    return fakeFs;
  };

  it("refuses an fs.create that would take the settings and files past the limit, before writing anything", async () => {
    const harness = limitedHarness();
    const { code, fakeFs, host, request } = harness;

    await expect(code("storage.set", setting(400))).resolves.toBeUndefined();
    await expect(create(harness, "a.bin", 600)).resolves.toBeUndefined();

    const refused = await request("fs.create", {
      bytes: new Uint8Array(1),
      path: "deep/er/b.bin",
    });

    expect(refused).toMatchObject({
      error: {
        code: "quota",
        message:
          "the app's storage is full (its settings and files may take 1000 bytes)",
      },
    });
    expect(fakeFs.entries.has(`${FOLDER}/deep/er/b.bin`)).toBe(false);
    expect(fakeFs.folders.has(`${FOLDER}/deep`)).toBe(false);
    host.dispose();
  });

  it("refuses a storage.set that would pass the limit with what the folder holds", async () => {
    const harness = limitedHarness();
    const { code, host, storage } = harness;

    await expect(create(harness, "a.bin", 900)).resolves.toBeUndefined();
    await expect(code("storage.set", setting(102))).resolves.toBe("quota");
    await expect(code("storage.set", setting(100))).resolves.toBeUndefined();
    expect(storage.otherBytes).toStrictEqual([900, 900]);
    await expect(create(harness, "b.bin", 1)).resolves.toBe("quota");
    host.dispose();
  });

  it("lets a write that adds nothing through when over the limit, and refuses one that grows", async () => {
    const fakeFs = fsWithAppData({ "big.bin": 1200 });
    const { code, handles, host } = limitedHarness({ fakeFs });
    const own = handles.create(`${FOLDER}/big.bin`, { writable: true });

    await expect(
      code("fs.write", { bytes: new Uint8Array(1201), handle: own })
    ).resolves.toBe("quota");
    expect(fakeFs.entries.get(`${FOLDER}/big.bin`)?.byteLength).toBe(1200);
    await expect(
      code("fs.write", { bytes: new Uint8Array(1000), handle: own })
    ).resolves.toBeUndefined();
    expect(fakeFs.entries.get(`${FOLDER}/big.bin`)?.byteLength).toBe(1000);
    await expect(code("storage.set", setting(4))).resolves.toBe("quota");
    host.dispose();
  });

  it("checks pick.save to a file in the data folder as well", async () => {
    const harness = limitedHarness();
    const { code, fakeFs, host, result } = harness;
    const { handle } = (await result("fs.create", {
      bytes: new Uint8Array(10),
      path: "a.bin",
    })) as { handle: string };

    await expect(
      code("pick.save", { bytes: new Uint8Array(1001), handle, name: "a.bin" })
    ).resolves.toBe("quota");
    expect(fakeFs.entries.get(`${FOLDER}/a.bin`)?.byteLength).toBe(10);
    await expect(
      result("pick.save", {
        bytes: new Uint8Array(1000),
        handle,
        name: "a.bin",
      })
    ).resolves.toStrictEqual({ handle, name: "a.bin" });
    host.dispose();
  });

  it("counts files outside the data folder against nothing", async () => {
    const { code, handles, host } = limitedHarness();
    const picked = handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    await expect(
      code("fs.write", { bytes: new Uint8Array(5000), handle: picked })
    ).resolves.toBeUndefined();
    host.dispose();
  });

  it("frees the space of a deleted file and of a removed setting", async () => {
    const harness = limitedHarness();
    const { code, host, result } = harness;
    const first = await result("fs.create", {
      bytes: new Uint8Array(500),
      path: "a.bin",
    });

    await expect(code("storage.set", setting(400))).resolves.toBeUndefined();
    await expect(create(harness, "b.bin", 400)).resolves.toBe("quota");
    await result("fs.delete", first);
    await expect(create(harness, "b.bin", 400)).resolves.toBeUndefined();
    await expect(create(harness, "c.bin", 300)).resolves.toBe("quota");
    await code("storage.remove", "k");
    await expect(create(harness, "c.bin", 300)).resolves.toBeUndefined();
    host.dispose();
  });

  it("walks the folder once per session and keeps count of its own changes", async () => {
    const fakeFs = fsWithAppData({ "old.bin": 100 });
    const storage = createStorage(LIMIT);
    const readdir = jest.spyOn(fakeFs.fs, "readdir");
    const first = limitedHarness({ fakeFs, storage });

    const outcomes = [
      await create(first, "a.bin", 300),
      await create(first, "sub/b.bin", 300),
      await first.code("storage.set", setting(100)),
      await create(first, "c.bin", 201),
      await create(first, "c.bin", 200),
    ];

    expect(outcomes).toStrictEqual([
      undefined,
      undefined,
      undefined,
      "quota",
      undefined,
    ]);
    expect({
      sizeCalls: storage.sizeCalls(),
      walks: readdir.mock.calls.length,
    }).toStrictEqual({ sizeCalls: 1, walks: 1 });
    first.host.dispose();

    fakeFs.entries.delete(`${FOLDER}/old.bin`);

    const second = limitedHarness({ fakeFs, storage });

    await expect(create(second, "d.bin", 100)).resolves.toBeUndefined();
    expect(readdir.mock.calls.map(([path]) => path)).toStrictEqual([
      FOLDER,
      FOLDER,
      `${FOLDER}/sub`,
    ]);
    second.host.dispose();
  });

  it("shares one count between two windows of the app and runs their changes one at a time", async () => {
    const fakeFs = createFakeFs();
    const storage = createStorage(LIMIT);
    const one = limitedHarness({ fakeFs, storage });
    const two = limitedHarness({ fakeFs, storage });

    await expect(create(one, "a.bin", 600)).resolves.toBeUndefined();
    await expect(create(two, "b.bin", 600)).resolves.toBe("quota");

    const { writeFile } = fakeFs.fs;

    jest
      .spyOn(fakeFs.fs, "writeFile")
      .mockImplementation(async (path, data, overwrite) => {
        await tick(10);

        return writeFile(path, data, overwrite);
      });
    sendRequest(one, 501, "fs.create", {
      bytes: new Uint8Array(300),
      path: "c.bin",
    });
    sendRequest(two, 502, "fs.create", {
      bytes: new Uint8Array(300),
      path: "d.bin",
    });

    for (let round = 0; round < 20; round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }

    const outcomes = [responseTo(one, 501), responseTo(two, 502)].map(
      (response) =>
        response && "error" in response ? response.error.code : "ok"
    );

    expect(outcomes.sort()).toStrictEqual(["ok", "quota"]);
    expect(
      [...fakeFs.entries.keys()].filter((path) => path.startsWith(FOLDER))
    ).toHaveLength(2);
    one.host.dispose();
    two.host.dispose();
  });

  it("refuses a new file once the folder holds the most entries, but overwrites one in place", async () => {
    const fakeFs = fsWithAppData(
      Object.fromEntries(
        Array.from({ length: APP_DATA_MAX_ENTRIES }, (_file, index) => [
          `f${index}`,
          0,
        ])
      )
    );
    const harness = createFileHarness(FILE_GRANTS, undefined, { fakeFs });
    const { host, request } = harness;

    await expect(
      request("fs.create", { bytes: new Uint8Array(1), path: "more.bin" })
    ).resolves.toMatchObject({
      error: {
        code: "quota",
        message: `the app's data folder is full (at most ${APP_DATA_MAX_ENTRIES} files and folders)`,
      },
    });
    await expect(create(harness, "f0", 1)).resolves.toBeUndefined();
    host.dispose();
  });

  it("refuses growth for good when the walk was cut short, until a delete makes it walk again", async () => {
    const fakeFs = fsWithAppData(
      Object.fromEntries(
        Array.from({ length: APP_DATA_MAX_ENTRIES + 1 }, (_file, index) => [
          `f${index}`,
          1,
        ])
      )
    );
    const harness = createFileHarness(FILE_GRANTS, undefined, {
      fakeFs,
      storage: createStorage(DEFAULT_STORAGE_QUOTA),
    });
    const { code, handles, host } = harness;
    const own = handles.create(`${FOLDER}/f0`, { writable: true });

    await expect(code("storage.set", setting(4))).resolves.toBe("quota");
    await expect(
      code("fs.write", { bytes: new Uint8Array(2), handle: own })
    ).resolves.toBe("quota");
    await expect(
      code("fs.write", { bytes: new Uint8Array(1), handle: own })
    ).resolves.toBeUndefined();
    await expect(code("fs.delete", { handle: own })).resolves.toBeUndefined();
    await expect(code("storage.set", setting(4))).resolves.toBeUndefined();
    host.dispose();
  });

  it("applies the 50 MB default when the manifest names no quota", async () => {
    const fakeFs = fsWithAppData({ "huge.bin": 1 });
    const { stat } = fakeFs.fs;

    jest.spyOn(fakeFs.fs, "stat").mockImplementation((path) =>
      path === `${FOLDER}/huge.bin`
        ? Promise.resolve({
            isDirectory: false,
            modified: 1,
            size: DEFAULT_STORAGE_QUOTA,
          })
        : stat(path)
    );

    const { host, request } = createFileHarness(FILE_GRANTS, undefined, {
      fakeFs,
    });

    await expect(
      request("fs.create", { bytes: new Uint8Array(1), path: "one.bin" })
    ).resolves.toMatchObject({
      error: {
        code: "quota",
        message:
          "the app's storage is full (its settings and files may take 50 MB)",
      },
    });
    host.dispose();
  });

  it("walks again after a write that failed", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockReturnValue(undefined);
    const fakeFs = fsWithAppData({});
    const readdir = jest.spyOn(fakeFs.fs, "readdir");
    const harness = limitedHarness({ fakeFs });

    try {
      await create(harness, "a.bin", 10);
      jest
        .spyOn(fakeFs.fs, "writeFile")
        .mockRejectedValueOnce(new Error("disk full"));

      const failed = await create(harness, "b.bin", 10);
      const walksBefore = readdir.mock.calls.length;
      const next = await create(harness, "c.bin", 10);

      expect({
        failed,
        next,
        walks: [walksBefore, readdir.mock.calls.length],
      }).toStrictEqual({ failed: "internal", next: undefined, walks: [1, 2] });
    } finally {
      consoleError.mockRestore();
      harness.host.dispose();
    }
  });

  it("refuses changes while the folder cannot be measured", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockReturnValue(undefined);
    const fakeFs = fsWithAppData({});

    jest.spyOn(fakeFs.fs, "readdir").mockRejectedValue(new Error("broken"));

    const harness = limitedHarness({ fakeFs });

    try {
      await expect(create(harness, "e.bin", 10)).resolves.toBe("internal");
      await expect(harness.code("storage.set", setting(4))).resolves.toBe(
        "internal"
      );
      expect(fakeFs.entries.has(`${FOLDER}/e.bin`)).toBe(false);
    } finally {
      consoleError.mockRestore();
      harness.host.dispose();
    }
  });
});

const fullMessage = (limit: string): string =>
  `the app's storage is full (its settings and files may take ${limit})`;

describe("createBridgeHost storage limit as it stands now, and the OS told", () => {
  const LIMIT = 1000;
  const MB = 1024 * 1024;
  const LIMITED_MANIFEST = manifestOf({
    entry: "index.html",
    id: "demo-app",
    name: "Demo App",
    permissions: [{ key: "files" }, { key: "storage", quota: LIMIT }],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });
  const FOLDER = "/AppData/demo-app";

  const limitedHarness = (setup: FileHarnessSetup = {}): FileHarness =>
    createFileHarness(FILE_GRANTS, undefined, {
      manifest: LIMITED_MANIFEST,
      storage: createStorage(LIMIT),
      ...setup,
    });

  const adjustableHarness = (): FileHarness & {
    setLimit: (limit: number) => void;
    storageLimit: jest.Mock<Promise<number>, []>;
  } => {
    let limit = LIMIT;
    const storageLimit = jest.fn(() => Promise.resolve(limit));
    const harness = limitedHarness({
      storage: createStorage(() => limit),
      storageLimit,
    });

    return {
      ...harness,
      setLimit: (next) => {
        limit = next;
      },
      storageLimit,
    };
  };

  const crowdedFs = (count: number): FakeFs => {
    const fakeFs = createFakeFs();

    fakeFs.folders.add("/AppData");
    fakeFs.folders.add(FOLDER);
    Array.from({ length: count }, (_file, index) =>
      fakeFs.entries.set(`${FOLDER}/f${index}`, new Uint8Array(0))
    );

    return fakeFs;
  };

  it("reads the limit at every check: a raised limit lets the next write through without a new session", async () => {
    const harness = adjustableHarness();
    const { code, host, request, setLimit, storageLimit } = harness;
    const atFirst = [
      await create(harness, "a.bin", 600),
      await create(harness, "b.bin", 500),
      await code("storage.set", setting(500)),
    ];

    setLimit(1023);

    const raised = [
      await create(harness, "b.bin", 400),
      await code("storage.set", setting(20)),
    ];
    const refused = await request("fs.create", {
      bytes: new Uint8Array(4),
      path: "c.bin",
    });

    expect({ atFirst, raised }).toStrictEqual({
      atFirst: [undefined, "quota", "quota"],
      raised: [undefined, undefined],
    });
    expect(refused).toMatchObject({
      error: { code: "quota", message: fullMessage("1023 bytes") },
    });
    expect(storageLimit.mock.calls.length).toBeGreaterThanOrEqual(5);
    host.dispose();
  });

  it("lets a lowered limit refuse the next write at once", async () => {
    const harness = adjustableHarness();
    const { host, setLimit } = harness;

    await expect(create(harness, "a.bin", 600)).resolves.toBeUndefined();
    setLimit(500);
    await expect(create(harness, "b.bin", 1)).resolves.toBe("quota");
    await expect(create(harness, "a.bin", 600)).resolves.toBeUndefined();
    host.dispose();
  });

  it("tells the OS what the app keeps when its limit refuses a file or a setting, and the app still gets quota", async () => {
    const harness = limitedHarness();
    const { callbacks, code, host } = harness;
    const fitting = [
      await code("storage.set", setting(100)),
      await create(harness, "a.bin", 800),
    ];
    const toldWhileFitting = callbacks.storageFull.mock.calls.length;
    const refused = [
      await create(harness, "b.bin", 101),
      await code("storage.set", { key: "x", value: "y".repeat(50) }),
    ];

    expect({ fitting, refused, toldWhileFitting }).toStrictEqual({
      fitting: [undefined, undefined],
      refused: ["quota", "quota"],
      toldWhileFitting: 0,
    });
    expect(callbacks.storageFull.mock.calls).toStrictEqual([
      [{ limit: LIMIT, used: 900 }],
      [{ limit: LIMIT, used: 900 }],
    ]);
    host.dispose();
  });

  it("does not tell the OS when the browser's own storage refused a setting far below the limit", async () => {
    const harness = createFileHarness(FILE_GRANTS, undefined, {
      storage: createStorage(),
    });
    const { callbacks, code, host } = harness;

    await expect(
      code("storage.set", { key: "k", value: "v".repeat(101) })
    ).resolves.toBe("quota");
    expect(callbacks.storageFull).not.toHaveBeenCalled();
    host.dispose();
  });

  it("does not tell the OS when the most entries refuse a file: a bigger limit would not help", async () => {
    const harness = createFileHarness(FILE_GRANTS, undefined, {
      fakeFs: crowdedFs(APP_DATA_MAX_ENTRIES),
    });
    const { callbacks, host } = harness;

    await expect(create(harness, "more.bin", 1)).resolves.toBe("quota");
    expect(callbacks.storageFull).not.toHaveBeenCalled();
    host.dispose();
  });

  it("does not tell the OS while a walk cut short leaves what the app keeps unknown", async () => {
    const fakeFs = crowdedFs(APP_DATA_MAX_ENTRIES + 1);
    const harness = createFileHarness(FILE_GRANTS, undefined, {
      fakeFs,
      storage: createStorage(DEFAULT_STORAGE_QUOTA),
    });
    const { callbacks, code, handles, host, result } = harness;
    const own = handles.create(`${FOLDER}/f0`, { writable: true });

    await expect(code("storage.set", setting(4))).resolves.toBe("quota");
    await expect(
      code("fs.write", { bytes: new Uint8Array(1), handle: own })
    ).resolves.toBe("quota");
    await expect(result("storage.full", { bytes: 4 })).resolves.toBe(false);
    expect(callbacks.storageFull).not.toHaveBeenCalled();
    host.dispose();
  });

  it("checks the frame's storage.full against its own count before telling the OS", async () => {
    const consoleInfo = jest.spyOn(console, "info").mockReturnValue(undefined);
    const harness = limitedHarness();
    const { callbacks, code, host, result } = harness;

    try {
      const kept = [
        await create(harness, "a.bin", 600),
        await code("storage.set", setting(100)),
      ];
      const atLimit = await result("storage.full", { bytes: 400 });
      const toldAtLimit = callbacks.storageFull.mock.calls.length;
      const past = [
        await result("storage.full", { bytes: 401 }),
        await result("storage.full", 402),
      ];

      expect({ atLimit, kept, past, toldAtLimit }).toStrictEqual({
        atLimit: false,
        kept: [undefined, undefined],
        past: [true, true],
        toldAtLimit: 0,
      });
      expect(callbacks.storageFull.mock.calls).toStrictEqual([
        [{ limit: LIMIT, used: 700 }],
        [{ limit: LIMIT, used: 700 }],
      ]);
      expect(consoleInfo.mock.calls).toStrictEqual([
        [
          "[demo-app] storage.full ignored: the OS counts 700 of 1000 bytes (the app said 400 for its settings)",
        ],
      ]);
    } finally {
      consoleInfo.mockRestore();
      host.dispose();
    }
  });

  it("does not believe a frame that says it is full far from its limit, whatever it claims", async () => {
    const consoleInfo = jest.spyOn(console, "info").mockReturnValue(undefined);
    const harness = adjustableHarness();
    const { callbacks, code, host, result, setLimit } = harness;

    try {
      const kept = [
        await create(harness, "a.bin", 600),
        await code("storage.set", setting(100)),
      ];

      setLimit(50 * MB);

      const claims = [
        await result("storage.full", { bytes: 1e9 }),
        await result("storage.full", 50 * MB - 599),
        await result("storage.full", Number.MAX_SAFE_INTEGER),
      ];

      expect({ claims, kept }).toStrictEqual({
        claims: [false, false, false],
        kept: [undefined, undefined],
      });
      expect(callbacks.storageFull).not.toHaveBeenCalled();
      expect(consoleInfo).toHaveBeenCalledTimes(3);
      expect(consoleInfo).toHaveBeenCalledWith(
        `[demo-app] storage.full ignored: the OS counts 700 of ${50 * MB} bytes (the app said 1000000000 for its settings)`
      );
    } finally {
      consoleInfo.mockRestore();
      host.dispose();
    }
  });

  it("believes the item a frame names up to a tenth of the limit: near the limit it is full", async () => {
    const consoleInfo = jest.spyOn(console, "info").mockReturnValue(undefined);
    const harness = adjustableHarness();
    const { callbacks, host, result, setLimit } = harness;
    const limit = 4 * MB;

    try {
      setLimit(limit);
      await expect(create(harness, "a.bin", 3.5 * MB)).resolves.toBeUndefined();

      const far = await result("storage.full", { bytes: 1e9 });

      await expect(
        create(harness, "a.bin", 3.75 * MB)
      ).resolves.toBeUndefined();

      const near = await result("storage.full", { bytes: 1e9 });

      expect({ far, near }).toStrictEqual({ far: false, near: true });
      expect(callbacks.storageFull.mock.calls).toStrictEqual([
        [{ limit, used: 3.75 * MB }],
      ]);
    } finally {
      consoleInfo.mockRestore();
      host.dispose();
    }
  });

  it.each([[{ bytes: -1 }], [{ bytes: 1.5 }], [{ bytes: "9" }], [{}]])(
    "refuses storage.full with %j",
    async (params) => {
      const harness = limitedHarness();

      await expect(harness.code("storage.full", params)).resolves.toBe(
        "bad-request"
      );
      expect(harness.callbacks.storageFull).not.toHaveBeenCalled();
      harness.host.dispose();
    }
  );

  it("answers storage.estimate with the limit now and what the app keeps", async () => {
    const harness = adjustableHarness();
    const { code, host, result, setLimit } = harness;

    await expect(create(harness, "a.bin", 300)).resolves.toBeUndefined();
    await expect(code("storage.set", setting(100))).resolves.toBeUndefined();
    await expect(result("storage.estimate")).resolves.toStrictEqual({
      quota: LIMIT,
      usage: 400,
    });
    setLimit(5000);
    await expect(result("storage.estimate")).resolves.toStrictEqual({
      quota: 5000,
      usage: 400,
    });
    host.dispose();
  });

  it("refuses storage.estimate and storage.full without the storage permission", async () => {
    const harness = createFileHarness({ files: true });
    const { callbacks, code, host } = harness;

    await expect(code("storage.estimate")).resolves.toBe("denied");
    await expect(code("storage.full", { bytes: 1e9 })).resolves.toBe("denied");
    expect(callbacks.storageFull).not.toHaveBeenCalled();
    host.dispose();
  });

  it.each([
    ["fails", (): Promise<number> => Promise.reject(new Error("no database"))],
    ["is not a byte count", (): Promise<number> => Promise.resolve(Number.NaN)],
    ["is zero", (): Promise<number> => Promise.resolve(0)],
  ])(
    "falls back to the manifest's quota when reading the limit %s",
    async (_case, storageLimit) => {
      const consoleError = jest
        .spyOn(console, "error")
        .mockReturnValue(undefined);
      const harness = limitedHarness({ storageLimit });

      try {
        await expect(
          harness.request("fs.create", {
            bytes: new Uint8Array(LIMIT + 1),
            path: "a.bin",
          })
        ).resolves.toMatchObject({
          error: { code: "quota", message: fullMessage("1000 bytes") },
        });
        await expect(create(harness, "a.bin", LIMIT)).resolves.toBeUndefined();
      } finally {
        consoleError.mockRestore();
        harness.host.dispose();
      }
    }
  );

  it("still answers the app with quota when the OS cannot show its dialog", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockReturnValue(undefined);
    const harness = limitedHarness();

    harness.callbacks.storageFull.mockImplementation(() => {
      throw new Error("no dialog");
    });

    try {
      await expect(create(harness, "a.bin", LIMIT + 1)).resolves.toBe("quota");
      expect(consoleError).toHaveBeenCalledWith(
        "[Demo App] storage full not shown",
        expect.any(Error)
      );
    } finally {
      consoleError.mockRestore();
      harness.host.dispose();
    }
  });
});

describe("createBridgeHost: a file's bytes past the message cap", () => {
  const MB = 1024 * 1024;

  it("takes a 100 MB file to Downloads when its bytes are one transferred ArrayBuffer", async () => {
    const { callbacks, host, result, ui } = createHarness();

    await expect(
      result("download.save", {
        bytes: new ArrayBuffer(100 * MB),
        name: "film.mp4",
      })
    ).resolves.toBe(true);
    expect(ui.saveFile).toHaveBeenCalledWith("film.mp4", expect.any(Blob));
    expect(ui.saveFile.mock.calls[0][1].size).toBe(100 * MB);
    expect(callbacks.terminate).not.toHaveBeenCalled();
    host.dispose();
  });

  it.each([
    ["a typed array", { bytes: new Uint8Array(40 * MB), name: "a.bin" }],
    ["text", { bytes: "x".repeat(20 * MB), name: "a.bin" }],
    [
      "a buffer under another name",
      { bytes: new ArrayBuffer(1), extra: new ArrayBuffer(40 * MB), name: "a" },
    ],
    [
      "a buffer with 40 MB of text beside it",
      { bytes: new ArrayBuffer(1), name: "x".repeat(20 * MB) },
    ],
  ])("still stops the app for 40 MB of %s", async (_label, params) => {
    const { app, callbacks, host, ui } = createHarness();

    app.postMessage({
      id: 1,
      method: "download.save",
      params,
      type: "request",
    });
    await tick(20);

    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");
    expect(ui.saveFile).not.toHaveBeenCalled();
    host.dispose();
  });

  it("allows no file over the method's own limit, nor one for an app without its permission", async () => {
    const over = createHarness();
    const withoutDownloads = createHarness({
      app: {
        grants: { storage: true },
        identity: "demo-app",
        manifest: MANIFEST,
      },
    });

    for (const { app } of [over, withoutDownloads]) {
      app.postMessage({
        id: 1,
        method: "download.save",
        params: {
          bytes: new ArrayBuffer(
            app === over.app ? FILE_MAX_BYTES + 1 : 40 * MB
          ),
          name: "a.bin",
        },
        type: "request",
      });
    }
    await tick(20);

    expect(over.callbacks.terminate).toHaveBeenCalledWith("message too large");
    expect(withoutDownloads.callbacks.terminate).toHaveBeenCalledWith(
      "message too large"
    );
    over.host.dispose();
    withoutDownloads.host.dispose();
  });

  it("creates a 40 MB file in the app's own folder, or refuses it with quota past the app's limit, without stopping the app", async () => {
    const fits = createFileHarness();
    const over = createFileHarness(FILE_GRANTS, undefined, {
      storageLimit: () => Promise.resolve(10 * MB),
    });

    for (const harness of [fits, over]) {
      sendRequest(harness, 1, "fs.create", {
        bytes: new ArrayBuffer(40 * MB),
        path: "film.bin",
      });
    }
    await tick(20);

    expect(responseTo(fits, 1)).toHaveProperty("result.handle");
    expect(
      fits.fakeFs.entries.get("/AppData/demo-app/film.bin")?.byteLength
    ).toBe(40 * MB);
    expect(responseTo(over, 1)).toMatchObject({ error: { code: "quota" } });
    expect([
      fits.callbacks.terminate.mock.calls,
      over.callbacks.terminate.mock.calls,
    ]).toStrictEqual([[], []]);
    fits.host.dispose();
    over.host.dispose();
  });

  it("still stops an app without the storage permission that sends 40 MB to fs.create", async () => {
    const harness = createFileHarness({ files: true });

    sendRequest(harness, 1, "fs.create", {
      bytes: new ArrayBuffer(40 * MB),
      path: "film.bin",
    });
    await tick(20);

    expect(harness.callbacks.terminate).toHaveBeenCalledWith(
      "message too large"
    );
    harness.host.dispose();
  });

  it("takes one such message per method at a time: a save waiting for its dialog, and a write beside it", async () => {
    const harness = createFileHarness();
    const { callbacks, handles, host, pickFile } = harness;
    const choice = deferPicker(pickFile);
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    sendRequest(harness, 1, "pick.save", {
      bytes: new ArrayBuffer(40 * MB),
      name: "big.bin",
    });
    await tick(20);
    sendRequest(harness, 2, "fs.write", {
      bytes: new ArrayBuffer(40 * MB),
      handle,
    });
    await tick(20);

    expect(responseTo(harness, 2)).toMatchObject({ result: { ok: true } });

    sendRequest(harness, 3, "pick.save", {
      bytes: new ArrayBuffer(40 * MB),
      name: "more.bin",
    });
    await tick(20);

    expect(callbacks.terminate).toHaveBeenCalledWith("message too large");

    choice.choose(CANCELLED);
    host.dispose();
  });

  it("keeps no method's place for a message that is never answered (an id that is not one)", async () => {
    const harness = createFileHarness();
    const { callbacks, handles, host, result } = harness;
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    harness.app.postMessage({
      id: 1.5,
      method: "fs.write",
      params: { bytes: new ArrayBuffer(40 * MB), handle },
      type: "request",
    });
    await tick(20);

    await expect(
      result("fs.write", { bytes: new ArrayBuffer(40 * MB), handle })
    ).resolves.toStrictEqual({ ok: true });
    expect(callbacks.terminate).not.toHaveBeenCalled();
    host.dispose();
  });

  it("takes the next one once the last is answered", async () => {
    const { callbacks, handles, host, result } = createFileHarness();
    const handle = handles.create("/Users/Public/Documents/a.txt", {
      writable: true,
    });

    for (let round = 0; round < 2; round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await expect(
        result("fs.write", { bytes: new ArrayBuffer(40 * MB), handle })
      ).resolves.toStrictEqual({ ok: true });
    }
    expect(callbacks.terminate).not.toHaveBeenCalled();
    host.dispose();
  });
});

describe("createBridgeHost: full screen through the OS", () => {
  const FULLSCREEN_MANIFEST = manifestOf({
    entry: "index.html",
    id: "demo-app",
    name: "Demo App",
    permissions: [{ key: "fullscreen" }],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });
  const withFullscreen = (granted = true): Harness =>
    createHarness({
      app: {
        grants: { fullscreen: granted },
        identity: "demo-app",
        manifest: FULLSCREEN_MANIFEST,
      },
      limits: { activationWaitMs: 20 },
    });

  it("asks the OS to fill the screen with the window, after a gesture, and says whether it does", async () => {
    const { callbacks, host, result } = withFullscreen();

    await expect(result("window.setFullscreen", { on: true })).resolves.toBe(
      true
    );
    await expect(result("window.setFullscreen", { on: false })).resolves.toBe(
      false
    );
    expect(callbacks.setFullscreen.mock.calls).toStrictEqual([[true], [false]]);
    host.dispose();
  });

  it("takes the word the bootstrap used before ({ fullscreen })", async () => {
    const { callbacks, host, result } = withFullscreen();

    await result("window.setFullscreen", { fullscreen: true });

    expect(callbacks.setFullscreen).toHaveBeenCalledWith(true);
    host.dispose();
  });

  it("needs the fullscreen permission, and a gesture to fill the screen but not to leave it", async () => {
    const off = withFullscreen(false);
    const noGesture = withFullscreen();

    noGesture.ui.hasUserActivation.mockReturnValue(false);

    await expect(off.code("window.setFullscreen", { on: true })).resolves.toBe(
      "denied"
    );
    await expect(
      noGesture.code("window.setFullscreen", { on: true })
    ).resolves.toBe("denied");
    await expect(
      noGesture.result("window.setFullscreen", { on: false })
    ).resolves.toBe(false);
    expect(noGesture.callbacks.setFullscreen.mock.calls).toStrictEqual([
      [false],
    ]);
    off.host.dispose();
    noGesture.host.dispose();
  });

  it("refuses anything but true or false", async () => {
    const { code, host } = withFullscreen();

    await expect(code("window.setFullscreen", { on: "yes" })).resolves.toBe(
      "bad-request"
    );
    host.dispose();
  });
});

const packText = (text: string, size?: number): Blob => {
  const bytes = Buffer.from(text);
  const blob = Object.assign(new Blob([bytes]), {
    arrayBuffer: () =>
      Promise.resolve(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
      ),
  });

  return size === undefined
    ? blob
    : Object.defineProperty(blob, "size", { value: size });
};

const createCatalogs = (
  os: {
    autonomi?: string;
    id: string;
    kind: string;
    text: string;
    title: string;
  }[]
): {
  change: () => void;
  hidden: Set<string>;
  listeners: Set<() => void>;
  services: jest.Mocked<BridgeCatalogServices>;
} => {
  const hidden = new Set<string>();
  const listeners = new Set<() => void>();
  const change = (): void => listeners.forEach((listener) => listener());

  return {
    change,
    hidden,
    listeners,
    services: {
      defaults: jest.fn((app: string) =>
        Promise.resolve(app === "radio-app" ? os : [])
      ),
      hidden: jest.fn(
        (app: string) =>
          new Set(
            [...hidden]
              .filter((key) => key.startsWith(`${app}:`))
              .map((key) => key.slice(app.length + 1))
          )
      ),
      hide: jest.fn((app: string, id: string) => {
        hidden.add(`${app}:${id}`);
        change();
      }),
      show: jest.fn((app: string, id: string) => {
        hidden.delete(`${app}:${id}`);
        change();
      }),
      subscribe: jest.fn((listener: () => void) => {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      }),
    },
  };
};

const changes = (os: FakePort): unknown[] =>
  os.sent
    .map(({ message }) => message)
    .filter(
      (message) => (message as { type?: unknown }).type === "catalogs.change"
    );

describe("createBridgeHost: default catalogs", () => {
  const FREE = '{\r\n  "version": 1,\r\n  "tracks": []\r\n}\r\n';
  const CLASSICS = '{"version":1,"tracks":[{"title":"Aria"}]}';
  const RADIO = manifestOf({
    catalogs: [
      {
        id: "classics",
        kind: "music",
        path: "catalogs/classics.json",
        title: "Classics",
      },
      {
        id: "free-music",
        kind: "music",
        path: "catalogs/free.json",
        title: "Not given",
      },
      {
        id: "broken",
        kind: "music",
        path: "catalogs/broken.json",
        title: "Broken",
      },
      {
        id: "huge",
        kind: "music",
        path: "catalogs/huge.json",
        title: "Huge",
      },
    ],
    entry: "index.html",
    id: "radio-app",
    name: "Radio",
    permissions: [],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });
  const PACK_FILES: Record<string, Blob> = {
    "catalogs/broken.json": packText("{ not json"),
    "catalogs/classics.json": packText(CLASSICS),
    "catalogs/free.json": packText("{}"),
    "catalogs/huge.json": packText("{}", PACK_CATALOG_MAX_BYTES + 1),
  };
  const OS_CATALOGS = [
    { id: "free-music", kind: "music", text: FREE, title: "Free music" },
  ];

  const radio = (
    catalogs?: BridgeCatalogServices
  ): ReturnType<typeof createHarness> =>
    createHarness({
      app: { grants: {}, identity: "radio-app", manifest: RADIO },
      services: {
        ...(catalogs && { catalogs }),
        readPackFile: (path) =>
          Promise.resolve(
            Object.hasOwn(PACK_FILES, path) ? PACK_FILES[path] : undefined
          ),
        storage: createStorage(),
      },
    });

  it("gives the OS's catalogs for the app's id, then its manifest's, each id once, with its text and whether it is hidden, and needs no permission", async () => {
    const catalogs = createCatalogs(OS_CATALOGS);

    catalogs.hidden.add("radio-app:classics");
    catalogs.hidden.add("other-app:free-music");

    const { host, result } = radio(catalogs.services);

    await expect(result("catalogs.defaults")).resolves.toStrictEqual({
      catalogs: [
        {
          from: "os",
          hidden: false,
          id: "free-music",
          kind: "music",
          text: FREE,
          title: "Free music",
        },
        {
          from: "pack",
          hidden: true,
          id: "classics",
          kind: "music",
          text: CLASSICS,
          title: "Classics",
        },
      ],
    });
    expect(catalogs.services.defaults).toHaveBeenCalledWith("radio-app");
    host.dispose();
  });

  it("gives an OS catalog's copy on the Autonomi network where the OS names one, for a link to it", async () => {
    const uploaded = "c".repeat(64);
    const catalogs = createCatalogs([
      { ...OS_CATALOGS[0], autonomi: uploaded },
    ]);
    const { host, result } = radio(catalogs.services);
    const { catalogs: given } = (await result("catalogs.defaults")) as {
      catalogs: { address?: string; from: string; id: string }[];
    };

    expect(
      given.map(({ address, from, id }) => ({ address, from, id }))
    ).toStrictEqual([
      { address: uploaded, from: "os", id: "free-music" },
      { address: undefined, from: "pack", id: "classics" },
    ]);
    host.dispose();
  });

  it("hides and shows one of the app's own catalogs, the OS's or its pack's", async () => {
    const catalogs = createCatalogs(OS_CATALOGS);
    const { host, result } = radio(catalogs.services);

    await expect(
      result("catalogs.hide", { id: "free-music" })
    ).resolves.toStrictEqual({ ok: true });
    await expect(result("catalogs.hide", "classics")).resolves.toStrictEqual({
      ok: true,
    });
    expect([...catalogs.hidden].sort()).toStrictEqual([
      "radio-app:classics",
      "radio-app:free-music",
    ]);
    await expect(
      result("catalogs.show", { id: "classics" })
    ).resolves.toStrictEqual({ ok: true });
    expect([...catalogs.hidden]).toStrictEqual(["radio-app:free-music"]);
    host.dispose();
  });

  it("hides nothing that is not one of the app's catalogs: not found, or not an id", async () => {
    const catalogs = createCatalogs(OS_CATALOGS);
    const { code, host } = radio(catalogs.services);

    await expect(code("catalogs.hide", { id: "broken" })).resolves.toBe(
      "not-found"
    );
    await expect(code("catalogs.show", { id: "open-flash" })).resolves.toBe(
      "not-found"
    );
    await expect(code("catalogs.hide", { id: 7 })).resolves.toBe("bad-request");
    expect(catalogs.services.hide).not.toHaveBeenCalled();
    host.dispose();
  });

  it("tells the app of each change of its own hidden catalogs, wherever it was made, and stops once it goes", async () => {
    const catalogs = createCatalogs(OS_CATALOGS);
    const { host, os, result } = radio(catalogs.services);

    await result("catalogs.hide", { id: "free-music" });
    catalogs.hidden.add("radio-app:classics");
    catalogs.change();
    catalogs.change();
    catalogs.hidden.add("other-app:songs");
    catalogs.change();

    expect(changes(os)).toStrictEqual([
      { hidden: ["free-music"], type: "catalogs.change" },
      { hidden: ["classics", "free-music"], type: "catalogs.change" },
    ]);

    host.dispose();

    expect(catalogs.listeners.size).toBe(0);
  });

  it("answers unsupported without the OS's catalogs", async () => {
    const { code, host } = radio();

    await expect(code("catalogs.defaults")).resolves.toBe("unsupported");
    await expect(code("catalogs.hide", { id: "classics" })).resolves.toBe(
      "unsupported"
    );
    host.dispose();
  });
});

const notFound = (count: number): string[] =>
  Array.from({ length: count }, () => "not-found");

describe("createBridgeHost: catalogs.edit, a catalog file of the app's to the Catalog Crafter", () => {
  const SONGS = "/Users/Public/Documents/songs.json";
  const NOTES = "/Users/Public/Documents/notes.md";
  const MIX = "/Users/Public/Documents/MIX.JSON";
  const OWN = "/AppData/demo-app/lists/mine.json";
  const JSON_BYTES = new Uint8Array([123, 125]);
  const REFUSED = "only a catalog, a .json file, can be edited";

  const withCatalogs = (
    ...setup: Parameters<typeof createFileHarness>
  ): FileHarness => {
    const harness = createFileHarness(...setup);

    harness.fakeFs.entries.set(SONGS, JSON_BYTES);
    harness.fakeFs.entries.set(MIX, JSON_BYTES);
    harness.fakeFs.entries.set(NOTES, new Uint8Array([35]));

    return harness;
  };

  it("opens the Catalog Crafter at a file the user picked, by its path, .json in any case, and says so", async () => {
    const { handles, host, openCatalogEditor, pickFile, result } =
      withCatalogs();

    pickFile.mockResolvedValueOnce([SONGS]);

    const { handle } = (await result("pick.open", {})) as LaunchFile;
    const upper = handles.create(MIX, { writable: false });

    await expect(result("catalogs.edit", { handle })).resolves.toStrictEqual({
      ok: true,
    });
    await expect(
      result("catalogs.edit", { handle: upper })
    ).resolves.toStrictEqual({ ok: true });
    expect(openCatalogEditor.mock.calls).toStrictEqual([[SONGS], [MIX]]);
    host.dispose();
  });

  it("needs what fs.read needs for the handle: files for the user's file, storage alone for one in the app's data folder", async () => {
    const { code, handles, host, openCatalogEditor, result } = withCatalogs({
      storage: true,
    });
    const picked = handles.create(SONGS, { writable: false });
    const { handle: own } = (await result("fs.create", {
      bytes: JSON_BYTES,
      path: "lists/mine.json",
    })) as { handle: string };

    await expect(code("catalogs.edit", { handle: picked })).resolves.toBe(
      "denied"
    );
    await expect(code("fs.read", { handle: picked })).resolves.toBe("denied");
    await expect(
      result("catalogs.edit", { handle: own })
    ).resolves.toStrictEqual({ ok: true });
    expect(openCatalogEditor.mock.calls).toStrictEqual([[OWN]]);
    host.dispose();
  });

  it("refuses what is no catalog, a file not named .json, and says why", async () => {
    const { handles, host, openCatalogEditor, request } = withCatalogs();
    const notes = handles.create(NOTES, { writable: false });
    const text = handles.create("/Users/Public/Documents/a.txt", {
      writable: false,
    });

    await expect(
      request("catalogs.edit", { handle: notes })
    ).resolves.toMatchObject({ error: { code: "denied", message: REFUSED } });
    await expect(
      request("catalogs.edit", { handle: text })
    ).resolves.toMatchObject({ error: { code: "denied", message: REFUSED } });
    expect(openCatalogEditor).not.toHaveBeenCalled();
    host.dispose();
  });

  it("needs a recent gesture, as shell.open does", async () => {
    const { code, handles, host, openCatalogEditor, ui } = withCatalogs(
      FILE_GRANTS,
      { activationWaitMs: 30 }
    );
    const handle = handles.create(SONGS, { writable: false });

    ui.hasUserActivation.mockReturnValue(false);
    await expect(code("catalogs.edit", { handle })).resolves.toBe("denied");
    expect(openCatalogEditor).not.toHaveBeenCalled();
    host.dispose();
  });

  it("answers a handle it does not know, one revoked, or a file gone since, as fs.read does", async () => {
    const { code, fakeFs, handles, host, openCatalogEditor } = withCatalogs();
    const unknown = [{ handle: "f".repeat(32) }, { handle: SONGS }, {}];
    const codes = async (
      ...params: unknown[]
    ): Promise<(string | undefined)[][]> =>
      Promise.all(
        ["catalogs.edit", "fs.read"].map((method) =>
          Promise.all(params.map((given) => code(method, given)))
        )
      );

    await expect(codes(...unknown)).resolves.toStrictEqual([
      notFound(3),
      notFound(3),
    ]);

    const revoked = handles.create(SONGS, { writable: false });

    handles.revoke(revoked);
    await expect(codes({ handle: revoked })).resolves.toStrictEqual([
      notFound(1),
      notFound(1),
    ]);

    const gone = handles.create(SONGS, { writable: false });

    fakeFs.entries.delete(SONGS);
    await expect(codes({ handle: gone })).resolves.toStrictEqual([
      notFound(1),
      notFound(1),
    ]);
    expect(openCatalogEditor).not.toHaveBeenCalled();
    host.dispose();
  });

  it("answers unsupported where the OS opens no Catalog Crafter for it, or has no files for the app", async () => {
    const bare = withCatalogs();
    const handle = bare.handles.create(SONGS, { writable: false });

    delete (bare.ui as Partial<BridgeUi>).openCatalogEditor;

    await expect(
      bare.request("catalogs.edit", { handle })
    ).resolves.toMatchObject({
      error: { code: "unsupported", message: "catalogs cannot be edited here" },
    });
    bare.host.dispose();

    const { code, host } = createHarness({
      app: {
        grants: FILE_GRANTS,
        identity: "demo-app",
        manifest: FILES_MANIFEST,
      },
    });

    await expect(code("catalogs.edit", { handle })).resolves.toBe(
      "unsupported"
    );
    host.dispose();
  });
});

describe("share links of an app", () => {
  const ADDRESS = "a".repeat(64);
  const CATALOG = "c".repeat(64);
  const BASE = "https://safemedia.com/autonomi-os/";

  it("are written for the app, by its id, with what they name checked", async () => {
    const { host, result } = createHarness();

    await expect(
      result("share.link", {
        address: `0x${ADDRESS.toUpperCase()}`,
        start: 83.9,
        title: "  A talk\n",
      })
    ).resolves.toStrictEqual({
      url: `${BASE}?app=demo-app&address=${ADDRESS}&t=83&title=A+talk`,
    });
    await expect(
      result("share.link", { playlist: CATALOG })
    ).resolves.toStrictEqual({
      url: `${BASE}?app=demo-app&catalog=${CATALOG}`,
    });
    host.dispose();
  });

  it("need no permission", async () => {
    const { host, result } = createHarness({
      app: { grants: {}, identity: "bare-app", manifest: MANIFEST },
    });

    await expect(
      result("share.link", { address: ADDRESS })
    ).resolves.toStrictEqual({
      url: `${BASE}?app=bare-app&address=${ADDRESS}`,
    });
    host.dispose();
  });

  it.each([
    ["nothing named", {}],
    ["no object", "text"],
    ["an address that is none", { address: "not-an-address" }],
    ["a catalog that is none", { address: ADDRESS, playlist: "nope" }],
  ])("are refused for %s", async (_label, params) => {
    const { code, host } = createHarness();

    await expect(code("share.link", params)).resolves.toBe("bad-request");
    await expect(code("share.open", params)).resolves.toBe("bad-request");
    host.dispose();
  });

  it("open the OS's Share window after a click, its start left out of the answer", async () => {
    const { host, result, ui } = createHarness();
    const share = jest.fn();

    ui.share = share;

    await expect(
      result("share.open", { address: ADDRESS, start: 90, title: "Talk" })
    ).resolves.toStrictEqual({
      url: `${BASE}?app=demo-app&address=${ADDRESS}&title=Talk`,
    });
    expect(share).toHaveBeenCalledWith({
      address: ADDRESS,
      start: 90,
      title: "Talk",
    });
    host.dispose();
  });

  it("open no window without a click, nor on an OS without one", async () => {
    const { code, host, ui } = createHarness({
      limits: { activationWaitMs: 0 },
    });
    const share = jest.fn();

    await expect(code("share.open", { address: ADDRESS })).resolves.toBe(
      "unsupported"
    );
    ui.share = share;
    ui.hasUserActivation.mockReturnValue(false);
    await expect(code("share.open", { address: ADDRESS })).resolves.toBe(
      "denied"
    );
    expect(share).not.toHaveBeenCalled();
    host.dispose();
  });
});

const noticeHarness = (
  identity: string,
  grants?: Grants
): Harness & {
  end: (id: string, end: AppNoticeEnd) => void;
  shown: Map<string, AppNotice>;
} => {
  const shown = new Map<string, AppNotice>();
  const end = (id: string, how: AppNoticeEnd): void => {
    const notice = shown.get(id);

    shown.delete(id);
    notice?.onEnd(how);
  };
  const harness = createHarness({
    app: { grants: grants ?? { dialogs: true }, identity, manifest: MANIFEST },
  });

  Object.assign(harness.ui, {
    endNotice: jest.fn(end),
    showNotice: jest.fn((notice: AppNotice) => {
      shown.set(notice.id, notice);
    }),
  });

  return { ...harness, end, shown };
};
const noticeEvents = (os: FakePort): unknown[] =>
  os.sent
    .map(({ message }) => message as { type?: string })
    .filter((message) => message.type === "notice");

describe("createBridgeHost notices (notice.show, notice.close)", () => {
  it("shows the app's notice with its words on one line, cleaned, and its button's label, and answers its id", async () => {
    const { host, result, shown } = noticeHarness("notice-app-1");
    const answered = (await result("notice.show", {
      action: " Open ",
      text: "Saved\n3 files​.",
    })) as { id: string };

    const [notice] = shown.values();

    expect(shown.size).toBe(1);
    expect(notice).toMatchObject({
      action: "Open",
      id: answered.id,
      text: "Saved 3 files.",
    });
    expect(typeof notice?.onEnd).toBe("function");
    host.dispose();
  });

  it("refuses words that are empty or too long, and a label too long", async () => {
    const { code, host } = noticeHarness("notice-app-2");

    await expect(code("notice.show", { text: "  " })).resolves.toBe(
      "bad-request"
    );
    await expect(
      code("notice.show", { text: "x".repeat(NOTICE_TEXT_MAX_LENGTH + 1) })
    ).resolves.toBe("bad-request");
    await expect(
      code("notice.show", { action: "x".repeat(33), text: "Hi" })
    ).resolves.toBe("bad-request");
    host.dispose();
  });

  it("keeps one notice per window: a new one replaces the one on show, and the app hears how each went", async () => {
    const { end, host, os, result, shown } = noticeHarness("notice-app-3");
    const first = (await result("notice.show", "First")) as { id: string };
    const second = (await result("notice.show", "Second")) as { id: string };

    end(second.id, "action");
    await tick();

    expect(shown.size).toBe(0);
    expect(noticeEvents(os)).toStrictEqual([
      { end: "replaced", id: first.id, type: "notice" },
      { end: "action", id: second.id, type: "notice" },
    ]);
    host.dispose();
  });

  it("takes the app's notice down on notice.close, answering whether one was on show", async () => {
    const { host, result, shown } = noticeHarness("notice-app-4");
    const { id } = (await result("notice.show", "Working")) as { id: string };

    await expect(result("notice.close", { id })).resolves.toBe(true);
    await expect(result("notice.close", { id })).resolves.toBe(false);
    expect(shown.size).toBe(0);
    host.dispose();
  });

  it(`lets an app show at most ${BRIDGE_LIMITS.noticesPerMinute} notices a minute: rate-limited past them`, async () => {
    const { code, host } = noticeHarness("notice-app-5");

    for (let index = 0; index < BRIDGE_LIMITS.noticesPerMinute; index += 1) {
      // eslint-disable-next-line no-await-in-loop
      await expect(
        code("notice.show", `Notice ${index}`)
      ).resolves.toBeUndefined();
    }

    await expect(code("notice.show", "One more")).resolves.toBe("rate-limited");
    host.dispose();
  });

  it("takes the app's notice down with its window", async () => {
    const { host, result, shown, ui } = noticeHarness("notice-app-6");

    await result("notice.show", "Still here");
    host.dispose();

    expect(shown.size).toBe(0);
    expect(ui.endNotice).toHaveBeenCalledWith(expect.any(String), "closed");
  });

  it("needs the dialogs permission, and answers unsupported where the OS shows no notices", async () => {
    const denied = noticeHarness("notice-app-7", {});

    await expect(denied.code("notice.show", "Hi")).resolves.toBe("denied");
    denied.host.dispose();

    const bare = createHarness();

    await expect(bare.code("notice.show", "Hi")).resolves.toBe("unsupported");
    bare.host.dispose();
  });
});
