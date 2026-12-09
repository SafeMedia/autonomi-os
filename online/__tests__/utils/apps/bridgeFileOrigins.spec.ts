import { basename, dirname } from "path";
import { type PickFile } from "components/system/Dialogs/FilePicker/types";
import {
  type BridgeFileSystem,
  type BridgeStorage,
  type BridgeUi,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import {
  createFileHandleTable,
  type FileHandleTable,
} from "utils/apps/fileHandles";
import { validateManifest } from "utils/apps/manifest";
import { type BridgeResponse, type PortMessage } from "utils/apps/protocol";


const DOC = "/Users/Public/Documents/notes.md";
const PICKED = "/Users/Public/Documents/new.md";
const OLD_TEXT = new Uint8Array([111, 108, 100]);
const NEW_TEXT = new Uint8Array([110, 101, 119]);

const result = validateManifest({
  entry: "index.html",
  id: "demo-app",
  name: "Demo App",
  permissions: [{ key: "files" }, { key: "storage" }],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
});

if (!result.ok) throw new Error(result.errors.join("; "));

const { manifest } = result;

class FakePort extends EventTarget {
  public closed = false;

  public other?: FakePort;

  public sent: unknown[] = [];

  public close(): void {
    this.closed = true;
  }

  public postMessage(message: unknown): void {
    if (this.closed) throw new Error("port is closed");

    this.sent.push(message);

    const { other } = this;

    if (other && !other.closed) {
      setTimeout(() => {
        other.dispatchEvent(new MessageEvent("message", { data: message }));
      }, 0);
    }
  }

  public start(): void {
    // empty
  }
}

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

type Harness = {
  confirm: jest.Mock<boolean, [string]>;
  entries: Map<string, Uint8Array>;
  handles: FileHandleTable;
  pickFile: jest.MockedFunction<PickFile>;
  recordWrite: jest.Mock<Promise<void>, [string]>;
  seenBeforeWrite: Map<string, number[] | undefined>;
  send: (method: string, params?: unknown) => Promise<BridgeResponse>;
};

const createHarness = (
  recordWrite: (path: string) => Promise<void> = () => Promise.resolve()
): Harness => {
  const entries = new Map<string, Uint8Array>([[DOC, OLD_TEXT]]);
  const folders = new Set([
    "/",
    "/Users",
    "/Users/Public",
    "/Users/Public/Documents",
  ]);
  const files: BridgeFileSystem = {
    deletePath: (path) => Promise.resolve(entries.delete(path)),
    exists: (path) => Promise.resolve(entries.has(path) || folders.has(path)),
    mkdirRecursive: (path) => {
      const parts = path.split("/").filter(Boolean);

      parts.forEach((_part, index) => {
        folders.add(`/${parts.slice(0, index + 1).join("/")}`);
      });

      return Promise.resolve();
    },
    readdir: (path) =>
      Promise.resolve(
        [...folders, ...entries.keys()]
          .filter((child) => child !== path && dirname(child) === path)
          .map((child) => basename(child))
      ),
    readFile: (path) => Promise.resolve(entries.get(path) ?? new Uint8Array()),
    stat: (path) => {
      const data = entries.get(path);

      if (folders.has(path)) {
        return Promise.resolve({ isDirectory: true, modified: 1, size: 0 });
      }

      return Promise.resolve(
        data
          ? { isDirectory: false, modified: 1, size: data.byteLength }
          : { isDirectory: false, modified: 0, size: -1 }
      );
    },
    writeFile: (path, data) => {
      if (!folders.has(dirname(path))) return Promise.resolve(false);

      entries.set(path, new Uint8Array(data));

      return Promise.resolve(true);
    },
  };
  const storage: BridgeStorage = {
    get: () => Promise.resolve(undefined),
    keys: () => Promise.resolve([]),
    remove: () => Promise.resolve(0),
    set: () => Promise.resolve(0),
    size: () => Promise.resolve(0),
  };
  const seenBeforeWrite = new Map<string, number[] | undefined>();
  const recorded = jest.fn((path: string) => {
    const data = entries.get(path);

    seenBeforeWrite.set(path, data && [...data]);

    return recordWrite(path);
  });
  const handles = createFileHandleTable("demo-app");
  const pickFile = jest.mocked<PickFile>(
    jest.fn<ReturnType<PickFile>, Parameters<PickFile>>(() =>
      Promise.resolve([PICKED])
    )
  );
  const confirm = jest.fn((_message: string) => true);
  const ui: BridgeUi = {
    alert: jest.fn(),
    confirm,
    hasUserActivation: () => true,
    openUrl: jest.fn(),
    pickFile,
    prompt: () => "",
    saveFile: jest.fn(),
    writeClipboard: () => Promise.resolve(),
  };
  const os = new FakePort();
  const app = new FakePort();

  os.other = app;
  app.other = os;
  createBridgeHost({
    app: {
      grants: { files: true, storage: true },
      identity: "demo-app",
      manifest,
    },
    callbacks: {
      close: jest.fn(),
      setPeekImage: jest.fn(),
      setTitle: jest.fn(),
      terminate: jest.fn(),
    },
    osOrigin: "https://os.example",
    port: os as unknown as MessagePort,
    services: {
      fileHandles: handles,
      files,
      readPackFile: () => Promise.resolve(undefined),
      recordWrite: recorded,
      storage,
    },
    ui,
  });

  let nextId = 1;
  const send = async (
    method: string,
    params?: unknown
  ): Promise<BridgeResponse> => {
    const id = nextId;

    nextId += 1;
    app.postMessage({ id, method, params, type: "request" });

    for (let waited = 0; waited < 100; waited += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();

      const response = os.sent
        .map((message) => message as PortMessage)
        .find(
          (message): message is BridgeResponse =>
            message.type === "response" && message.id === id
        );

      if (response) return response;
    }

    throw new Error(`no response to ${method}`);
  };

  return {
    confirm,
    entries,
    handles,
    pickFile,
    recordWrite: recorded,
    seenBeforeWrite,
    send,
  };
};

const errorCode = (response: BridgeResponse): string | undefined =>
  "error" in response ? response.error.code : undefined;

describe("the bridge tells the OS which files an app writes", () => {
  it("pick.save into a new file: told the picked path before the file exists", async () => {
    const harness = createHarness();
    const response = await harness.send("pick.save", {
      bytes: NEW_TEXT,
      name: "new.md",
    });

    expect(errorCode(response)).toBeUndefined();
    expect(harness.recordWrite.mock.calls).toStrictEqual([[PICKED]]);
    expect(harness.seenBeforeWrite.get(PICKED)).toBeUndefined();
    expect([...(harness.entries.get(PICKED) ?? [])]).toStrictEqual([
      ...NEW_TEXT,
    ]);
  });

  it("pick.save back onto a file the app holds: told before the old bytes go", async () => {
    const harness = createHarness();
    const handle = harness.handles.create(DOC, { writable: false });
    const response = await harness.send("pick.save", {
      bytes: NEW_TEXT,
      handle,
      name: "notes.md",
    });

    expect(errorCode(response)).toBeUndefined();
    expect(harness.recordWrite.mock.calls).toStrictEqual([[DOC]]);
    expect(harness.seenBeforeWrite.get(DOC)).toStrictEqual([...OLD_TEXT]);
    expect(harness.pickFile).not.toHaveBeenCalled();
  });

  it("fs.write through a handle: told before the write", async () => {
    const harness = createHarness();
    const handle = harness.handles.create(DOC, { writable: false });
    const response = await harness.send("fs.write", {
      bytes: NEW_TEXT,
      handle,
    });

    expect(errorCode(response)).toBeUndefined();
    expect(harness.recordWrite.mock.calls).toStrictEqual([[DOC]]);
    expect(harness.seenBeforeWrite.get(DOC)).toStrictEqual([...OLD_TEXT]);
    expect([...(harness.entries.get(DOC) ?? [])]).toStrictEqual([...NEW_TEXT]);
  });

  it("fs.create: told the path in the app's data folder (fileOrigins keeps none for it)", async () => {
    const harness = createHarness();
    const response = await harness.send("fs.create", {
      bytes: NEW_TEXT,
      path: "drafts/a.md",
    });

    expect(errorCode(response)).toBeUndefined();
    expect(harness.recordWrite.mock.calls).toStrictEqual([
      ["/AppData/demo-app/drafts/a.md"],
    ]);
    expect(
      harness.seenBeforeWrite.get("/AppData/demo-app/drafts/a.md")
    ).toBeUndefined();
  });

  it.each([
    ["pick.save", (handle: string) => ({ bytes: NEW_TEXT, handle, name: "x" })],
    ["fs.write", (handle: string) => ({ bytes: NEW_TEXT, handle })],
  ])(
    "%s: a file the user opened with the app is saved over without a question, told first",
    async (method, params) => {
      const harness = createHarness();
      const handle = harness.handles.create(DOC, { writable: false });

      await harness.send(method, params(handle));

      expect(harness.confirm).not.toHaveBeenCalled();
      expect(harness.recordWrite.mock.calls).toStrictEqual([[DOC]]);
      expect([...(harness.entries.get(DOC) ?? [])]).toStrictEqual([
        ...NEW_TEXT,
      ]);
    }
  );

  it.each([
    [
      "pick.save into a new file",
      PICKED,
      () => ({ bytes: NEW_TEXT, name: "new.md" }),
    ],
    [
      "fs.write",
      DOC,
      (harness: Harness) => ({
        bytes: NEW_TEXT,
        handle: harness.handles.create(DOC, { writable: true }),
      }),
    ],
  ])(
    "%s: a failure to remember the file stops the write",
    async (label, path, params) => {
      const harness = createHarness(() =>
        Promise.reject(new Error("the map is full"))
      );
      const logged = jest.spyOn(console, "error").mockImplementation(() => {
        // empty
      });

      try {
        const response = await harness.send(
          label.startsWith("pick") ? "pick.save" : "fs.write",
          params(harness)
        );

        expect(errorCode(response)).toBe("internal");
        expect(harness.recordWrite.mock.calls).toStrictEqual([[path]]);
        expect(harness.entries.get(path)).toBe(
          path === DOC ? OLD_TEXT : undefined
        );
      } finally {
        logged.mockRestore();
      }
    }
  );
});
