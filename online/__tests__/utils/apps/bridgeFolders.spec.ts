import { basename, dirname } from "path";
import { type PickFile } from "components/system/Dialogs/FilePicker/types";
import { type FolderServices } from "utils/apps/bridgeFolders";
import {
  type BridgeFileSystem,
  type BridgeHost,
  type BridgeHostCallbacks,
  type BridgeUi,
  createBridgeHost,
  FILE_MAX_BYTES,
} from "utils/apps/bridgeHost";
import {
  createFileHandleTable,
  type FileHandleTable,
  isFileHandle,
} from "utils/apps/fileHandles";
import {
  createFolderHandleTable,
  FOLDER_GRANT_LIMIT_ERROR_NAME,
  FOLDER_LIST_MAX_ENTRIES,
  isMountedPath,
} from "utils/apps/folderGrants";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import {
  type BridgeErrorDetails,
  type BridgeResponse,
  type FolderEntry,
  type FolderReadResult,
  type GrantedFolder,
  type PickedFile,
  type PortMessage,
} from "utils/apps/protocol";


const VIDEOS = "/Users/Public/Videos";
const DOCUMENTS = "/Users/Public/Documents";
const MUSIC = "/Users/Public/Music";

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
    { key: "files" },
    {
      key: "files.folder",
      reason: "Keeps its things in a folder.",
      suggested: VIDEOS,
    },
  ],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
});

class FakePort extends EventTarget {
  public closed = false;

  public other?: FakePort;

  public sent: { message: unknown; transfer: Transferable[] }[] = [];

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
    // empty
  }
}

const tick = (ms = 2): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const missing = (path: string): Error =>
  Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });

const NOT_THERE = { isDirectory: false, modified: 0, size: -1 } as const;

type FakeFs = {
  entries: Map<string, Uint8Array>;
  folders: Set<string>;
  fs: BridgeFileSystem;
  sizes: Map<string, number>;
};

const text = (value: string): Uint8Array => new Uint8Array(Buffer.from(value));

const createFakeFs = (): FakeFs => {
  const entries = new Map<string, Uint8Array>([
    [`${VIDEOS}/clip.mp4`, text("video")],
    [`${VIDEOS}/AutoTube.json`, text("{}")],
    [`${VIDEOS}/desktop.ini`, text("[x]")],
    [`${VIDEOS}/Home.url`, text("[InternetShortcut]")],
    [`${VIDEOS}/.autotube/state.json`, text("{}")],
    [`${VIDEOS}/Trips/beach.mp4`, text("beach")],
    [`${DOCUMENTS}/Autonomi sync.json`, text("[]")],
    [`${DOCUMENTS}/Autonomi uploads.json`, text("[]")],
    [`${DOCUMENTS}/Autonomi uploads.md`, text("# Uploads")],
    [`${DOCUMENTS}/notes.txt`, text("notes")],
    [`${VIDEOS}/archive.zip/inner.txt`, text("inner")],
  ]);
  const folders = new Set<string>([
    "/",
    "/Users",
    "/Users/Public",
    "/Users/Public/Start Menu",
    VIDEOS,
    `${VIDEOS}/.autotube`,
    `${VIDEOS}/Trips`,
    `${VIDEOS}/Empty`,
    `${VIDEOS}/archive.zip`,
    DOCUMENTS,
    MUSIC,
    "/AppData",
    "/AppData/demo-app",
  ]);
  const sizes = new Map<string, number>();

  return {
    entries,
    folders,
    fs: {
      deletePath: (path) =>
        Promise.resolve(entries.delete(path) || folders.delete(path)),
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
                size: sizes.get(path) ?? data.byteLength,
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
    sizes,
  };
};

type Setup = {
  activation?: boolean;
  getGrants?: () => Record<string, boolean>;
  granted?: string[];
  grants?: Record<string, boolean>;
  mounts?: string[];
};

type Harness = {
  code: (method: string, params?: unknown) => Promise<string | undefined>;
  fakeFs: FakeFs;
  folders: jest.Mocked<FolderServices>;
  granted: string[];
  handles: FileHandleTable;
  host: BridgeHost;
  os: FakePort;
  pickFile: jest.MockedFunction<PickFile>;
  recordWrite: jest.Mock<Promise<void>, [string]>;
  refusal: (
    method: string,
    params?: unknown
  ) => Promise<BridgeErrorDetails | undefined>;
  result: (method: string, params?: unknown) => Promise<unknown>;
  ui: jest.Mocked<BridgeUi>;
};

// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;

const createHarness = ({
  activation = true,
  getGrants,
  granted: grantedBefore = [],
  grants = { files: true, "files.folder": true },
  mounts = [],
}: Setup = {}): Harness => {
  const os = new FakePort();
  const app = new FakePort();

  os.other = app;
  app.other = os;

  const fakeFs = createFakeFs();
  const handles = createFileHandleTable("demo-app");
  const granted = [...grantedBefore];
  const mountTable = Object.fromEntries(mounts.map((mount) => [mount, {}]));
  const folders: jest.Mocked<FolderServices> = {
    grant: jest.fn((folder: string) => {
      if (granted.length >= 4) {
        return Promise.reject(
          Object.assign(new Error("full"), {
            name: FOLDER_GRANT_LIMIT_ERROR_NAME,
          })
        );
      }

      granted.push(folder);

      return Promise.resolve();
    }),
    granted: jest.fn(() => Promise.resolve([...granted])),
    isMounted: jest.fn((path: string) => isMountedPath(path, mountTable)),
  };
  const pickFile = jest.mocked<PickFile>(
    jest.fn<ReturnType<PickFile>, Parameters<PickFile>>(() =>
      Promise.resolve(CANCELLED)
    )
  );
  const recordWrite = jest.fn<Promise<void>, [string]>(() => Promise.resolve());
  const callbacks: jest.Mocked<BridgeHostCallbacks> = {
    close: jest.fn(),
    setPeekImage: jest.fn(),
    setTitle: jest.fn(),
    terminate: jest.fn(),
  };
  const ui: jest.Mocked<BridgeUi> = {
    alert: jest.fn(),
    confirm: jest.fn((_message: string) => true),
    hasUserActivation: jest.fn(() => activation),
    openCatalogEditor: jest.fn(),
    openUrl: jest.fn(),
    pickFile,
    prompt: jest.fn((_message: string, _defaultValue: string) => ""),
    saveFile: jest.fn(),
    writeClipboard: jest.fn((_text: string) => Promise.resolve()),
  };
  const host = createBridgeHost({
    app: { grants, identity: "demo-app", manifest: MANIFEST },
    callbacks,
    limits: { activationWaitMs: 20 },
    osOrigin: "https://os.example",
    port: os as unknown as MessagePort,
    services: {
      fileHandles: handles,
      files: fakeFs.fs,
      folderHandles: createFolderHandleTable(),
      folders,
      ...(getGrants && { getGrants }),
      readPackFile: () => Promise.resolve(undefined),
      recordWrite,
      storage: {
        get: () => Promise.resolve(undefined),
        keys: () => Promise.resolve([]),
        remove: () => Promise.resolve(0),
        set: () => Promise.resolve(0),
        size: () => Promise.resolve(0),
      },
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
    app.postMessage({ id, method, params, type: "request" });

    for (let waited = 0; waited < 1000; waited += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();

      const response = os.sent
        .map(({ message }) => message as PortMessage)
        .find(
          (message): message is BridgeResponse =>
            message.type === "response" && message.id === id
        );

      if (response) return response;
    }

    throw new Error(`no response to ${method}`);
  };

  return {
    code: async (method, params) => {
      const response = await request(method, params);

      return "error" in response ? response.error.code : undefined;
    },
    fakeFs,
    folders,
    granted,
    handles,
    host,
    os,
    pickFile,
    recordWrite,
    refusal: async (method, params) => {
      const response = await request(method, params);

      return "error" in response ? response.error : undefined;
    },
    result: async (method, params) => {
      const response = await request(method, params);

      if ("error" in response) {
        throw new Error(`${method}: ${response.error.code}`);
      }

      return response.result;
    },
    ui,
  };
};

const harnesses: Harness[] = [];

const setUp = (setup?: Setup): Harness => {
  const harness = createHarness(setup);

  harnesses.push(harness);

  return harness;
};

const disposeHosts = (): void => {
  harnesses.splice(0).forEach(({ host }) => host.dispose());
};

const withVideos = async (
  setup: Setup = {}
): Promise<Harness & { folder: GrantedFolder }> => {
  const harness = setUp({ granted: [VIDEOS], ...setup });
  const [folder] = (await harness.result("folder.granted")) as GrantedFolder[];

  return { ...harness, folder };
};

const textOf = (bytes: unknown): string =>
  Buffer.from(new Uint8Array(bytes as ArrayBuffer)).toString("utf8");

describe("pick.folder: the grant", () => {
  afterEach(disposeHosts);

  it("opens the OS's folder picker at the manifest's suggestion, with the app's reason", async () => {
    const { pickFile, result } = setUp();

    await result("pick.folder", { reason: "Keeps\u202E your\nvideos." });

    expect(pickFile).toHaveBeenCalledWith({
      defaultName: "Demo App",
      directory: VIDEOS,
      mode: "folder",
      reason: "Demo App says: Keeps your videos.",
      title: "Demo App wants a folder",
    });
  });

  it("starts where the app suggests, when that is a folder it could be given", async () => {
    const { pickFile, result } = setUp();

    await result("pick.folder", { suggested: MUSIC });
    await result("pick.folder", { suggested: "/AppData/demo-app" });

    expect(
      pickFile.mock.calls.map(([options]) => options.directory)
    ).toStrictEqual([MUSIC, VIDEOS]);
  });

  it("grants the folder chosen and hands back its handle", async () => {
    const { folders, granted, pickFile, result } = setUp();

    pickFile.mockResolvedValueOnce([MUSIC]);

    const grant = (await result("pick.folder")) as GrantedFolder;

    expect(grant.folder).toBe(MUSIC);
    expect(isFileHandle(grant.handle)).toBe(true);
    expect(folders.grant).toHaveBeenCalledWith(MUSIC);
    expect(granted).toStrictEqual([MUSIC]);
  });

  it("answers null when the picker is cancelled, granting nothing", async () => {
    const { folders, result } = setUp();

    await expect(result("pick.folder")).resolves.toBeNull();
    expect(folders.grant).not.toHaveBeenCalled();
  });

  it("needs the files.folder permission and a gesture", async () => {
    const denied = setUp({ grants: { files: true } });
    const noGesture = setUp({ activation: false });

    await expect(denied.code("pick.folder")).resolves.toBe("denied");
    await expect(noGesture.code("pick.folder")).resolves.toBe("denied");
    expect(noGesture.pickFile).not.toHaveBeenCalled();
  });

  it.each([
    ["the root", "/"],
    ["the home itself", "/Users/Public"],
    ["the Start Menu", "/Users/Public/Start Menu"],
    ["an app's data", "/AppData/demo-app"],
    ["a hidden folder", `${VIDEOS}/.autotube`],
    ["a folder that is not in its normal form", `${VIDEOS}/Trips/..`],
  ])("refuses %s whatever the picker answered", async (_label, chosen) => {
    const { code, folders, pickFile } = setUp();

    pickFile.mockResolvedValueOnce([chosen]);

    await expect(code("pick.folder")).resolves.toBe("denied");
    expect(folders.grant).not.toHaveBeenCalled();
  });

  it("refuses a mounted folder and a folder in a mount", async () => {
    const { code, folders, pickFile } = setUp({ mounts: [`${VIDEOS}/Trips`] });

    pickFile.mockResolvedValueOnce([`${VIDEOS}/Trips`]);
    await expect(code("pick.folder")).resolves.toBe("denied");
    expect(folders.grant).not.toHaveBeenCalled();
  });

  it("hands back the same handle for a folder granted already, granting nothing twice", async () => {
    const { folder, folders, pickFile, result } = await withVideos();

    pickFile.mockResolvedValueOnce([VIDEOS]);

    await expect(result("pick.folder")).resolves.toStrictEqual(folder);
    expect(folders.grant).not.toHaveBeenCalled();
  });

  it("keeps at most four folders", async () => {
    const { code, folders, pickFile } = setUp({
      granted: [VIDEOS, DOCUMENTS, MUSIC, `${VIDEOS}/Trips`],
    });

    pickFile.mockResolvedValueOnce([`${VIDEOS}/Empty`]);

    await expect(code("pick.folder")).resolves.toBe("quota");
    expect(folders.grant).not.toHaveBeenCalled();
  });
});

describe("folder.* inside a granted folder", () => {
  afterEach(disposeHosts);

  it("lists what an app may reach, by name, folders and files", async () => {
    const { folder, result } = await withVideos();

    await expect(
      result("folder.list", { handle: folder.handle })
    ).resolves.toStrictEqual([
      {
        kind: "file",
        mtimeMs: 1_700_000_000_000,
        name: "AutoTube.json",
        size: 2,
      },
      { kind: "folder", mtimeMs: 1, name: "Empty", size: 0 },
      { kind: "folder", mtimeMs: 1, name: "Trips", size: 0 },
      { kind: "folder", mtimeMs: 1, name: "archive.zip", size: 0 },
      { kind: "file", mtimeMs: 1_700_000_000_000, name: "clip.mp4", size: 5 },
    ]);
  });

  it("lists a folder in it, and leaves out a mounted archive", async () => {
    const { folder, result } = await withVideos({
      mounts: [`${VIDEOS}/archive.zip`],
    });
    const names = async (path?: string): Promise<string[]> =>
      (
        (await result("folder.list", {
          handle: folder.handle,
          path,
        })) as FolderEntry[]
      ).map(({ name }) => name);

    await expect(names("Trips")).resolves.toStrictEqual(["beach.mp4"]);
    await expect(names()).resolves.not.toContain("archive.zip");
  });

  it(`lists ${FOLDER_LIST_MAX_ENTRIES} entries at most, the first by name`, async () => {
    const { fakeFs, folder, result } = await withVideos();

    for (let index = 0; index < FOLDER_LIST_MAX_ENTRIES; index += 1) {
      fakeFs.entries.set(
        `${VIDEOS}/Empty/${String(index).padStart(5, "0")}.txt`,
        text("x")
      );
    }
    fakeFs.entries.set(`${VIDEOS}/Empty/zzz.txt`, text("x"));

    const listed = (await result("folder.list", {
      handle: folder.handle,
      path: "Empty",
    })) as FolderEntry[];

    expect(listed).toHaveLength(FOLDER_LIST_MAX_ENTRIES);
    expect(listed.at(-1)?.name).toBe("09999.txt");
  });

  it("reads a file whole, its bytes transferred", async () => {
    const { folder, os, result } = await withVideos();
    const read = (await result("folder.read", {
      handle: folder.handle,
      path: "Trips/beach.mp4",
    })) as FolderReadResult;

    expect(textOf(read.bytes)).toBe("beach");
    expect({ mtimeMs: read.mtimeMs, size: read.size }).toStrictEqual({
      mtimeMs: 1_700_000_000_000,
      size: 5,
    });
    expect(os.sent.at(-1)?.transfer).toStrictEqual([read.bytes]);
  });

  it("refuses to read a folder, a missing file, and one over 1 GB, saying so", async () => {
    const { code, fakeFs, folder, refusal } = await withVideos();

    fakeFs.sizes.set(`${VIDEOS}/clip.mp4`, FILE_MAX_BYTES + 1);

    await expect(
      code("folder.read", { handle: folder.handle, path: "Trips" })
    ).resolves.toBe("bad-request");
    await expect(
      code("folder.read", { handle: folder.handle, path: "gone.mp4" })
    ).resolves.toBe("not-found");
    await expect(
      refusal("folder.read", { handle: folder.handle, path: "clip.mp4" })
    ).resolves.toStrictEqual({
      code: "quota",
      message: "files over 1 GB cannot be read",
    });
  });

  it("reads a file of 1 GiB, the most an app may read", async () => {
    const { fakeFs, folder, refusal } = await withVideos();

    fakeFs.sizes.set(`${VIDEOS}/clip.mp4`, FILE_MAX_BYTES);

    await expect(
      refusal("folder.read", { handle: folder.handle, path: "clip.mp4" })
    ).resolves.toBeUndefined();
    expect(FILE_MAX_BYTES).toBe(1024 ** 3);
  });

  it("stats the folder itself and a file in it", async () => {
    const { folder, result } = await withVideos();

    await expect(
      result("folder.stat", { handle: folder.handle })
    ).resolves.toStrictEqual({
      kind: "folder",
      mtimeMs: 1,
      name: "Videos",
      size: 0,
    });
    await expect(
      result("folder.stat", { handle: folder.handle, path: "clip.mp4" })
    ).resolves.toMatchObject({ kind: "file", name: "clip.mp4", size: 5 });
  });

  it("answers a path the OS's file system says is not there as not there: stat, write, create", async () => {
    const { code, fakeFs, folder, result } = await withVideos();

    await expect(
      code("folder.stat", { handle: folder.handle, path: "Trip.json" })
    ).resolves.toBe("not-found");
    await expect(
      result("folder.write", {
        bytes: text("new").buffer,
        handle: folder.handle,
        overwrite: false,
        path: "Trip.json",
      })
    ).resolves.toStrictEqual({ written: true });
    expect(textOf(fakeFs.entries.get(`${VIDEOS}/Trip.json`))).toBe("new");
    await expect(
      result("folder.create", { handle: folder.handle, path: "Trip" })
    ).resolves.toStrictEqual({ created: true });
    await expect(
      code("folder.list", { handle: folder.handle, path: "Gone" })
    ).resolves.toBe("not-found");
  });

  it("answers a delete and a file handle of a path not there as not found, deleting nothing", async () => {
    const { code, fakeFs, folder } = await withVideos();
    const before = [...fakeFs.entries.keys(), ...fakeFs.folders];

    await expect(
      code("folder.delete", { handle: folder.handle, path: "gone.mp4" })
    ).resolves.toBe("not-found");
    await expect(
      code("folder.fileHandle", { handle: folder.handle, path: "gone.mp4" })
    ).resolves.toBe("not-found");
    expect([...fakeFs.entries.keys(), ...fakeFs.folders]).toStrictEqual(before);
  });

  it("answers a file gone between its stat and its read as not found, and reads an empty file", async () => {
    const { code, fakeFs, folder, result } = await withVideos();

    fakeFs.entries.set(`${VIDEOS}/clip.mp4`, new Uint8Array());
    fakeFs.sizes.set(`${VIDEOS}/clip.mp4`, 5);
    fakeFs.entries.set(`${VIDEOS}/empty.txt`, new Uint8Array());

    await expect(
      code("folder.read", { handle: folder.handle, path: "clip.mp4" })
    ).resolves.toBe("not-found");
    await expect(
      result("folder.read", { handle: folder.handle, path: "empty.txt" })
    ).resolves.toMatchObject({ size: 0 });
  });

  it("writes a file with no question, and tells who made it", async () => {
    const { fakeFs, folder, recordWrite, result, ui } = await withVideos();

    await expect(
      result("folder.write", {
        bytes: text("new").buffer,
        handle: folder.handle,
        path: "Trips/new.json",
      })
    ).resolves.toStrictEqual({ written: true });
    expect(textOf(fakeFs.entries.get(`${VIDEOS}/Trips/new.json`))).toBe("new");
    expect(recordWrite).toHaveBeenCalledWith(`${VIDEOS}/Trips/new.json`);
    expect(fakeFs.fs.updateFolder).toHaveBeenCalledWith(
      `${VIDEOS}/Trips`,
      "new.json"
    );
    expect(ui.confirm).not.toHaveBeenCalled();
  });

  it("overwrites a file unless told not to, then writing and recording nothing", async () => {
    const { fakeFs, folder, recordWrite, result } = await withVideos();
    const write = (value: string, overwrite?: boolean): Promise<unknown> =>
      result("folder.write", {
        bytes: text(value).buffer,
        handle: folder.handle,
        ...(overwrite === undefined ? {} : { overwrite }),
        path: "AutoTube.json",
      });

    await expect(write("[1]", false)).resolves.toStrictEqual({
      written: false,
    });
    expect([
      textOf(fakeFs.entries.get(`${VIDEOS}/AutoTube.json`)),
      recordWrite.mock.calls,
    ]).toStrictEqual(["{}", []]);
    await expect(write("[2]")).resolves.toStrictEqual({ written: true });
    expect(textOf(fakeFs.entries.get(`${VIDEOS}/AutoTube.json`))).toBe("[2]");
  });

  it("writes a 100 MB file sent as one transferred ArrayBuffer, past the message cap", async () => {
    const { fakeFs, folder, result } = await withVideos();

    await expect(
      result("folder.write", {
        bytes: new ArrayBuffer(100 * 1024 * 1024),
        handle: folder.handle,
        path: "film.mp4",
      })
    ).resolves.toStrictEqual({ written: true });
    expect(fakeFs.entries.get(`${VIDEOS}/film.mp4`)?.byteLength).toBe(
      100 * 1024 * 1024
    );
  });

  it("refuses a write into a missing folder, over a folder, or of no bytes", async () => {
    const { code, folder } = await withVideos();
    const write = (
      path: string,
      bytes: unknown = text("x").buffer
    ): Promise<string | undefined> =>
      code("folder.write", { bytes, handle: folder.handle, path });

    await expect(write("Nowhere/a.txt")).resolves.toBe("not-found");
    await expect(write("Trips")).resolves.toBe("bad-request");
    await expect(write("a.txt", "text")).resolves.toBe("bad-request");
  });

  it("creates a folder once, and not over a file", async () => {
    const { code, fakeFs, folder, result } = await withVideos();

    await expect(
      result("folder.create", { handle: folder.handle, path: "New/Deeper" })
    ).resolves.toStrictEqual({ created: true });
    expect(fakeFs.folders.has(`${VIDEOS}/New/Deeper`)).toBe(true);
    await expect(
      result("folder.create", { handle: folder.handle, path: "New" })
    ).resolves.toStrictEqual({ created: false });
    await expect(
      code("folder.create", { handle: folder.handle, path: "clip.mp4" })
    ).resolves.toBe("bad-request");
  });

  it("deletes a file and an empty folder, never one with something in it", async () => {
    const { code, fakeFs, folder, result } = await withVideos();

    await expect(
      result("folder.delete", { handle: folder.handle, path: "clip.mp4" })
    ).resolves.toStrictEqual({ deleted: true });
    await expect(
      result("folder.delete", { handle: folder.handle, path: "Empty" })
    ).resolves.toStrictEqual({ deleted: true });
    await expect(
      code("folder.delete", { handle: folder.handle, path: "Trips" })
    ).resolves.toBe("denied");
    expect([...fakeFs.entries.keys()]).not.toContain(`${VIDEOS}/clip.mp4`);
  });

  it("never deletes the folder itself", async () => {
    const { code, folder } = await withVideos();

    await expect(
      code("folder.delete", { handle: folder.handle, path: "" })
    ).resolves.toBe("bad-request");
    await expect(
      code("folder.delete", { handle: folder.handle })
    ).resolves.toBe("bad-request");
  });

  it("hands a file handle that fs.read, fs.stat and fs.write use, with no question", async () => {
    const { fakeFs, folder, handles, result, ui } = await withVideos();
    const { handle, name } = (await result("folder.fileHandle", {
      handle: folder.handle,
      path: "Trips/beach.mp4",
    })) as { handle: string; name: string };

    expect({ entry: handles.resolve(handle), name }).toStrictEqual({
      entry: {
        folder: VIDEOS,
        path: `${VIDEOS}/Trips/beach.mp4`,
        writable: true,
      },
      name: "beach.mp4",
    });
    expect(textOf(await result("fs.read", { handle }))).toBe("beach");
    await expect(result("fs.stat", { handle })).resolves.toMatchObject({
      size: 5,
    });
    await result("fs.write", { bytes: text("waves").buffer, handle });
    expect([
      textOf(fakeFs.entries.get(`${VIDEOS}/Trips/beach.mp4`)),
      ui.confirm.mock.calls,
    ]).toStrictEqual(["waves", []]);
  });

  it("hands no file handle for a folder or a missing file", async () => {
    const { code, folder } = await withVideos();

    await expect(
      code("folder.fileHandle", { handle: folder.handle, path: "Trips" })
    ).resolves.toBe("bad-request");
    await expect(
      code("folder.fileHandle", { handle: folder.handle, path: "gone.mp4" })
    ).resolves.toBe("not-found");
  });
});

describe("the folder's boundary", () => {
  afterEach(disposeHosts);

  it.each([
    [".."],
    ["../Music/song.mp3"],
    ["Trips/../../Music"],
    ["/Users/Public/Music"],
    ["./clip.mp4"],
    ["Trips/"],
    [".autotube/state.json"],
    ["desktop.ini"],
    ["Home.url"],
    [String.raw`Trips\beach.mp4`],
    ["\u202Eclip.mp4"],
    ["archive.zip/inner.txt"],
  ])("refuses %p as denied", async (path) => {
    const { code, folder } = await withVideos();

    await expect(
      code("folder.read", { handle: folder.handle, path })
    ).resolves.toBe("denied");
  });

  it("keeps the OS's records in Documents out of reach", async () => {
    const { code, result } = setUp({ granted: [DOCUMENTS] });
    const [{ handle }] = (await result("folder.granted")) as GrantedFolder[];

    await expect(result("folder.list", { handle })).resolves.toStrictEqual([
      expect.objectContaining({ name: "notes.txt" }),
    ]);
    await expect(
      code("folder.write", {
        bytes: text("[]").buffer,
        handle,
        path: "Autonomi sync.json",
      })
    ).resolves.toBe("denied");
    await expect(
      code("folder.read", { handle, path: "Autonomi uploads.md" })
    ).resolves.toBe("denied");
  });

  it("refuses a mounted archive in the folder, and anything in it", async () => {
    const { code, folder } = await withVideos({
      mounts: [`${VIDEOS}/archive.zip`],
    });

    await expect(
      code("folder.stat", { handle: folder.handle, path: "archive.zip" })
    ).resolves.toBe("denied");
    await expect(
      code("folder.delete", { handle: folder.handle, path: "archive.zip" })
    ).resolves.toBe("denied");
  });

  it("refuses a path that is not text, and an unknown handle", async () => {
    const { code, folder } = await withVideos();

    await expect(
      code("folder.read", { handle: folder.handle, path: 7 })
    ).resolves.toBe("bad-request");
    await expect(
      code("folder.read", { handle: "f".repeat(32), path: "clip.mp4" })
    ).resolves.toBe("not-found");
  });
});

describe("a grant that ends", () => {
  afterEach(disposeHosts);

  it("ends the folder's handle once the OS forgets the folder", async () => {
    const { code, folder, granted, result } = await withVideos();

    granted.splice(0);

    await expect(code("folder.list", { handle: folder.handle })).resolves.toBe(
      "denied"
    );
    await expect(result("folder.granted")).resolves.toStrictEqual([]);
  });

  it("ends the file handles made from it too", async () => {
    const { code, folder, granted, result } = await withVideos();
    const { handle } = (await result("folder.fileHandle", {
      handle: folder.handle,
      path: "clip.mp4",
    })) as { handle: string };

    granted.splice(0);

    await expect(code("fs.read", { handle })).resolves.toBe("denied");
    await expect(
      code("fs.write", { bytes: text("x").buffer, handle })
    ).resolves.toBe("denied");
  });

  it("ends the folder's handle and the file handles from it once files.folder is switched off, the app running", async () => {
    const now: Record<string, boolean> = { files: true, "files.folder": true };
    const { code, folder, result } = await withVideos({ getGrants: () => now });
    const { handle } = (await result("folder.fileHandle", {
      handle: folder.handle,
      path: "clip.mp4",
    })) as { handle: string };

    now["files.folder"] = false;

    await expect(code("folder.list", { handle: folder.handle })).resolves.toBe(
      "denied"
    );
    await expect(code("fs.read", { handle })).resolves.toBe("denied");
  });

  it("ends a file handle once a mount appears at its path, or above it in the folder", async () => {
    const { code, folder, folders, result } = await withVideos();
    const { handle } = (await result("folder.fileHandle", {
      handle: folder.handle,
      path: "Trips/beach.mp4",
    })) as { handle: string };
    const before = await code("fs.stat", { handle });

    folders.isMounted.mockImplementation(
      (path) =>
        path === `${VIDEOS}/Trips` || path.startsWith(`${VIDEOS}/Trips/`)
    );

    expect(before).toBeUndefined();
    await expect(code("fs.read", { handle })).resolves.toBe("denied");
    await expect(code("fs.stat", { handle })).resolves.toBe("denied");
    await expect(
      code("fs.write", { bytes: text("x").buffer, handle })
    ).resolves.toBe("denied");
  });

  it("refuses every folder method, and the file handles from a folder, while files.folder is off", async () => {
    const { code, handles } = setUp({
      granted: [VIDEOS],
      grants: { files: true },
    });
    const handle = handles.create(`${VIDEOS}/clip.mp4`, {
      folder: VIDEOS,
      writable: true,
    });

    await expect(code("folder.granted")).resolves.toBe("denied");
    await expect(code("pick.folder")).resolves.toBe("denied");
    await expect(code("fs.read", { handle })).resolves.toBe("denied");
  });

  it.each([
    "folder.create",
    "folder.delete",
    "folder.fileHandle",
    "folder.granted",
    "folder.list",
    "folder.read",
    "folder.stat",
    "folder.write",
    "pick.folder",
  ])("refuses %s outright while files.folder is off", async (method) => {
    const { code } = setUp({ granted: [VIDEOS], grants: { files: true } });

    await expect(
      code(method, {
        bytes: text("x").buffer,
        handle: "a".repeat(32),
        path: "x",
      })
    ).resolves.toBe("denied");
  });

  it("answers the app's other requests while the folder picker is open", async () => {
    const { folder, os, pickFile, result } = await withVideos();
    let choose: ((paths: null | string[]) => void) | undefined;

    pickFile.mockReturnValueOnce(
      new Promise((resolve) => {
        choose = resolve;
      })
    );

    const picking = result("pick.folder");

    await expect(
      result("folder.stat", { handle: folder.handle })
    ).resolves.toMatchObject({ kind: "folder" });

    choose?.(CANCELLED);

    await expect(picking).resolves.toBeNull();
    expect(os.closed).toBe(false);
  });

  it("lists the folders granted now, each with the window's handle", async () => {
    const { folder, granted, pickFile, result } = await withVideos();

    pickFile.mockResolvedValueOnce([MUSIC]);

    const music = (await result("pick.folder")) as GrantedFolder;

    expect(granted).toStrictEqual([VIDEOS, MUSIC]);
    await expect(result("folder.granted")).resolves.toStrictEqual([
      folder,
      music,
    ]);
  });
});

const picked = async (harness: Harness, path: string): Promise<PickedFile> => {
  harness.pickFile.mockResolvedValueOnce([path]);

  return (await harness.result("pick.open", {})) as PickedFile;
};

describe("pick.open of a file in a granted folder", () => {
  afterEach(disposeHosts);

  it("says where a file chosen in a folder the app holds lies there, at any depth", async () => {
    const harness = await withVideos();
    const top = await picked(harness, `${VIDEOS}/AutoTube.json`);
    const deeper = await picked(harness, `${VIDEOS}/Trips/beach.mp4`);

    expect(top.inFolder).toStrictEqual({
      folder: VIDEOS,
      path: "AutoTube.json",
    });
    expect(deeper.inFolder).toStrictEqual({
      folder: VIDEOS,
      path: "Trips/beach.mp4",
    });
    expect(harness.handles.resolve(deeper.handle)).toMatchObject({
      path: `${VIDEOS}/Trips/beach.mp4`,
      writable: false,
    });
    expect(textOf(deeper.bytes)).toBe("beach");
  });

  it("says nothing of a file in no folder the app holds", async () => {
    const harness = await withVideos();

    await expect(
      picked(harness, `${DOCUMENTS}/notes.txt`)
    ).resolves.not.toHaveProperty("inFolder");
  });

  it("says nothing while files.folder is off, the folder still kept", async () => {
    const harness = setUp({ granted: [VIDEOS], grants: { files: true } });

    await expect(
      picked(harness, `${VIDEOS}/AutoTube.json`)
    ).resolves.not.toHaveProperty("inFolder");
  });

  it("says nothing of a file the folder's methods would not reach there: hidden, or in a mount", async () => {
    const harness = await withVideos({ mounts: [`${VIDEOS}/archive.zip`] });
    const hidden = await picked(harness, `${VIDEOS}/.autotube/state.json`);
    const mounted = await picked(harness, `${VIDEOS}/archive.zip/inner.txt`);

    expect([hidden.inFolder, mounted.inFolder]).toStrictEqual([
      undefined,
      undefined,
    ]);
  });
});

const fileHandleIn = async (
  { folder, result }: Harness & { folder: GrantedFolder },
  path: string
): Promise<string> => {
  const { handle } = (await result("folder.fileHandle", {
    handle: folder.handle,
    path,
  })) as { handle: string };

  return handle;
};

describe("catalogs.edit of a file in a granted folder", () => {
  afterEach(disposeHosts);

  it("opens the Catalog Crafter at a catalog reached through the folder, under files.folder, and refuses what is no catalog there", async () => {
    const harness = await withVideos();
    const { refusal, result, ui } = harness;
    const catalog = await fileHandleIn(harness, "AutoTube.json");
    const clip = await fileHandleIn(harness, "clip.mp4");

    await expect(
      result("catalogs.edit", { handle: catalog })
    ).resolves.toStrictEqual({ ok: true });
    expect(ui.openCatalogEditor).toHaveBeenCalledWith(
      `${VIDEOS}/AutoTube.json`
    );
    await expect(
      refusal("catalogs.edit", { handle: clip })
    ).resolves.toStrictEqual({
      code: "denied",
      message: "only a catalog, a .json file, can be edited",
    });
    expect(ui.openCatalogEditor).toHaveBeenCalledTimes(1);
  });

  it("ends with the grant, and while files.folder is off, as fs.read does", async () => {
    const harness = await withVideos();
    const { code, granted, ui } = harness;
    const catalog = await fileHandleIn(harness, "AutoTube.json");

    granted.splice(0);

    await expect(code("catalogs.edit", { handle: catalog })).resolves.toBe(
      "denied"
    );
    await expect(code("fs.read", { handle: catalog })).resolves.toBe("denied");

    const off = setUp({ granted: [VIDEOS], grants: { files: true } });
    const kept = off.handles.create(`${VIDEOS}/AutoTube.json`, {
      folder: VIDEOS,
      writable: true,
    });

    await expect(off.code("catalogs.edit", { handle: kept })).resolves.toBe(
      "denied"
    );
    expect(ui.openCatalogEditor).not.toHaveBeenCalled();
    expect(off.ui.openCatalogEditor).not.toHaveBeenCalled();
  });
});
