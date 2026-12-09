import type * as AutonomiSource from "utils/apps/autonomiSource";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import {
  CANCEL_LABEL,
  DOWNLOAD_LABEL,
  NOTHING_DOWNLOADED_TEXT,
  OPEN_FOLDER_LABEL,
} from "utils/apps/bridgeDownloads";
import {
  type AppNotice,
  type BridgeFileSystem,
  type BridgeHost,
  type BridgeUi,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import { createFileHandleTable } from "utils/apps/fileHandles";
import {
  loadSyncRecords,
  resetSyncRecords,
  setSyncStorage,
  syncRecordOf,
} from "utils/apps/fileSync";
import { createFolderHandleTable } from "utils/apps/folderGrants";
import {
  type AppManifest,
  type AutoAcceptKey,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import {
  type AutonomiProgressEvent,
  type BridgeResponse,
  type PortMessage,
} from "utils/apps/protocol";
import { resetUploads, setUploadsStorage } from "utils/apps/uploads";
import { DOWNLOADS_FOLDER } from "utils/constants";


const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const MUSIC = "/Users/Public/Music";
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

const mockNetwork = new Map<string, Error | Uint8Array>();
const mockHeld = new Map<string, () => void>();
const mockHolding = new Set<string>();

const mockDownload = async (
  file: unknown,
  {
    onProgress,
    signal,
  }: {
    onProgress?: (progress: AutonomiSource.AutonomiProgress) => void;
    signal?: AbortSignal;
  } = {}
): Promise<Uint8Array> => {
  const address = String(file);
  const held = mockNetwork.get(address);

  onProgress?.({ phase: "connecting" });
  onProgress?.({ phase: "locating" });
  if (mockHolding.has(address)) {
    await new Promise<void>((resolve, reject) => {
      mockHeld.set(address, resolve);
      signal?.addEventListener(
        "abort",
        () =>
          reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
        { once: true }
      );
    });
  }
  if (!held) throw autonomiDownloadError("not-found");
  if (held instanceof Error) throw held;

  onProgress?.({
    loaded: held.length,
    phase: "downloading",
    total: held.length,
  });

  return held;
};

jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    ...args: Parameters<typeof AutonomiSource.downloadFromAutonomi>
  ) => mockDownload(...(args as [unknown, Parameters<typeof mockDownload>[1]])),
}));

const MANIFEST = ((): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "music-app",
    name: "Music App",
    permissions: [
      { key: "autonomi.read" },
      { key: "downloads" },
      { key: "files.folder" },
    ],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
})();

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

const tick = (ms = 2): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const osFiles = new Map<string, Uint8Array>();
const osFolders = new Set<string>(["/Users/Public", MUSIC]);
const records = new Map<string, string>();

const fileSystem: BridgeFileSystem = {
  deletePath: () => Promise.resolve(false),
  exists: (path) => Promise.resolve(osFiles.has(path) || osFolders.has(path)),
  mkdirRecursive: (path) => {
    osFolders.add(path);

    return Promise.resolve();
  },
  readdir: () => Promise.resolve([]),
  readFile: (path) => Promise.resolve(osFiles.get(path) ?? new Uint8Array()),
  stat: (path) => {
    const bytes = osFiles.get(path);

    return Promise.resolve(
      bytes
        ? { isDirectory: false, modified: 5, size: bytes.length }
        : { isDirectory: osFolders.has(path), modified: 0, size: -1 }
    );
  },
  writeFile: (path, data, overwrite) => {
    if (osFiles.has(path) && !overwrite) return Promise.resolve(false);

    osFiles.set(path, Uint8Array.from(data));

    return Promise.resolve(true);
  },
};

type Harness = {
  events: () => AutonomiProgressEvent[];
  folder: string;
  host: BridgeHost;
  notices: Map<string, AppNotice>;
  recordWrite: jest.Mock;
  request: (method: string, params?: unknown) => Promise<BridgeResponse>;
  responseTo: (id: number) => Promise<BridgeResponse>;
  sendRequest: (method: string, params?: unknown) => number;
  shown: AppNotice[];
  ui: jest.Mocked<BridgeUi>;
};

const hosts: BridgeHost[] = [];

const createHarness = ({
  autoAccepted,
  grants = { "autonomi.read": true, downloads: true, "files.folder": true },
}: {
  autoAccepted?: (key: AutoAcceptKey) => boolean;
  grants?: Grants;
} = {}): Harness => {
  const app = new FakePort();
  const os = new FakePort();
  const folderHandles = createFolderHandleTable();
  const notices = new Map<string, AppNotice>();
  const shown: AppNotice[] = [];
  const recordWrite = jest.fn((_path: string) => Promise.resolve());
  const ui: jest.Mocked<BridgeUi> = {
    alert: jest.fn(),
    confirm: jest.fn((_message: string) => true),
    endNotice: jest.fn((id: string, end: "closed" | "replaced") => {
      const notice = notices.get(id);

      notices.delete(id);
      notice?.onEnd(end);
    }),
    hasUserActivation: jest.fn(() => true),
    openFolder: jest.fn(),
    openUrl: jest.fn(),
    prompt: jest.fn((_message: string, _defaultValue: string) => ""),
    saveFile: jest.fn(),
    showNotice: jest.fn((notice: AppNotice) => {
      notices.set(notice.id, notice);
      shown.push(notice);
    }),
    updateNotice: jest.fn(
      (id: string, patch: Partial<Pick<AppNotice, "progress" | "text">>) => {
        const notice = notices.get(id);

        if (notice) notices.set(id, { ...notice, ...patch });
      }
    ),
    writeClipboard: jest.fn((_text: string) => Promise.resolve()),
  };

  app.other = os;
  os.other = app;

  const host = createBridgeHost({
    app: { grants, identity: MANIFEST.id, manifest: MANIFEST },
    callbacks: {
      close: jest.fn(),
      setPeekImage: jest.fn(),
      setTitle: jest.fn(),
      terminate: jest.fn(),
    },
    osOrigin: "https://os.example",
    port: os as unknown as MessagePort,
    services: {
      ...(autoAccepted && { autoAccepted }),
      fileHandles: createFileHandleTable(),
      files: fileSystem,
      folderHandles,
      folders: {
        grant: () => Promise.resolve(),
        granted: () => Promise.resolve([MUSIC]),
        isMounted: () => false,
      },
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
  const sendRequest = (method: string, params?: unknown): number => {
    const id = nextId;

    nextId += 1;
    app.postMessage({ id, method, params, type: "request" });

    return id;
  };
  const find = (id: number): BridgeResponse | undefined =>
    os.sent.find(
      (message): message is BridgeResponse =>
        (message as PortMessage).type === "response" &&
        (message as BridgeResponse).id === id
    );
  const responseTo = async (id: number): Promise<BridgeResponse> => {
    for (let round = 0; round < 400 && !find(id); round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }

    const response = find(id);

    if (!response) throw new Error(`no response to ${id}`);

    return response;
  };

  hosts.push(host);

  return {
    events: () =>
      os.sent.filter(
        (message): message is AutonomiProgressEvent =>
          (message as PortMessage).type === "autonomi.progress"
      ),
    folder: folderHandles.handleFor(MUSIC),
    host,
    notices,
    recordWrite,
    request: (method, params) => responseTo(sendRequest(method, params)),
    responseTo,
    sendRequest,
    shown,
    ui,
  };
};

const resultOf = (response: BridgeResponse): unknown =>
  "result" in response ? response.result : undefined;
const codeOf = (response: BridgeResponse): string | undefined =>
  "error" in response ? response.error.code : undefined;

const text = (words: string): Uint8Array => Uint8Array.from(Buffer.from(words));

describe("downloads the OS runs for an app (autonomi.downloadFiles)", () => {
  beforeEach(async () => {
    mockNetwork.set(A, text("first song"));
    mockNetwork.set(B, text("second song"));
    setUploadsStorage({
      exists: () => Promise.resolve(false),
      mkdirRecursive: () => Promise.resolve(),
      readFile: () => Promise.resolve(Buffer.from("")),
      updateFolder: () => Promise.resolve(),
      writeFile: () => Promise.resolve(true),
    });
    setSyncStorage({
      exists: (path) => Promise.resolve(records.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) => {
        const kept = records.get(path);

        return kept === undefined
          ? Promise.reject(new Error(path))
          : Promise.resolve(Buffer.from(kept));
      },
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        records.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
  });

  afterEach(async () => {
    hosts.splice(0).forEach((host) => host.dispose());
    mockHeld.forEach((release) => release());
    await tick(10);
    mockNetwork.clear();
    mockHeld.clear();
    mockHolding.clear();
    osFiles.clear();
    records.clear();
    osFolders.clear();
    osFolders.add("/Users/Public");
    osFolders.add(MUSIC);
    resetUploads();
    resetSyncRecords();
    jest.clearAllMocks();
  });

  it("saves files into Downloads without a question, each under its name, with its address kept", async () => {
    const { request, ui } = createHarness();
    const response = await request("autonomi.downloadFiles", {
      files: [
        { address: A, name: "one.mp3" },
        { address: B, name: "two.mp3" },
      ],
      to: "downloads",
    });

    expect(ui.confirm).not.toHaveBeenCalled();
    expect(resultOf(response)).toStrictEqual({
      files: [
        { name: "one.mp3", size: 10 },
        { name: "two.mp3", size: 11 },
      ],
    });
    expect(syncRecordOf(`${DOWNLOADS_FOLDER}/one.mp3`)?.address).toBe(A);
    expect(
      Buffer.from(osFiles.get(`${DOWNLOADS_FOLDER}/two.mp3`) ?? []).toString()
    ).toBe("second song");
  });

  it("downloads nothing when the user says Cancel to its question before files go onto this computer", async () => {
    const { request, ui } = createHarness();

    ui.confirm.mockReturnValueOnce(false);

    const response = await request("autonomi.downloadFiles", {
      files: [{ address: A, name: "one.mp3" }],
      to: "computer",
    });

    expect("error" in response ? response.error : undefined).toStrictEqual({
      code: "cancelled",
      message: NOTHING_DOWNLOADED_TEXT,
    });
    expect(osFiles.size).toBe(0);
  });

  it("saves into a folder the user granted the app without a question, at a path in it, a free name where one is taken, told as the app's", async () => {
    osFiles.set(`${MUSIC}/Albums/one.mp3`, text("kept"));
    osFolders.add(`${MUSIC}/Albums`);

    const { folder, recordWrite, request, ui } = createHarness();
    const response = await request("autonomi.downloadFiles", {
      files: [{ address: A, name: "one.mp3" }],
      to: { folder, path: "Albums" },
    });

    expect(ui.confirm).not.toHaveBeenCalled();
    expect(resultOf(response)).toStrictEqual({
      files: [{ name: "one (1).mp3", path: "Albums/one (1).mp3", size: 10 }],
    });
    expect(recordWrite).toHaveBeenCalledWith(`${MUSIC}/Albums/one (1).mp3`);
  });

  it("hands files for this computer to the browser after its question", async () => {
    const { request, ui } = createHarness();
    const response = await request("autonomi.downloadFiles", {
      files: [{ address: A, name: "one.mp3" }],
      to: "computer",
    });

    expect(ui.confirm.mock.calls).toStrictEqual([
      [
        "Music App wants to download one.mp3 from the Autonomi network and save it on this computer.",
        { yes: DOWNLOAD_LABEL },
      ],
    ]);
    expect(ui.saveFile).toHaveBeenCalledWith("one.mp3", expect.any(Blob));
    expect(resultOf(response)).toStrictEqual({
      files: [{ name: "one.mp3", size: 10 }],
    });
  });

  it("saves onto this computer without its question for an app the user lets save without asking", async () => {
    const { request, ui } = createHarness({
      autoAccepted: (key) => key === "downloads",
    });
    const response = await request("autonomi.downloadFiles", {
      files: [{ address: A, name: "one.mp3" }],
      to: "computer",
    });

    expect(ui.confirm).not.toHaveBeenCalled();
    expect(resultOf(response)).toStrictEqual({
      files: [{ name: "one.mp3", size: 10 }],
    });
  });

  it("names a file the app gave no name by its first bytes, as the Download window does", async () => {
    mockNetwork.set(C, PNG);

    const { request } = createHarness();
    const response = await request("autonomi.downloadFiles", {
      files: [{ address: C }],
      to: "downloads",
    });

    expect(resultOf(response)).toStrictEqual({
      files: [{ name: `${C.slice(0, 12)}.png`, size: PNG.length }],
    });
  });

  it("answers each file's own failure, the others saved, and its last notice says so with Open folder", async () => {
    const { request, shown, ui } = createHarness();
    const response = await request("autonomi.downloadFiles", {
      files: [
        { address: A, name: "one.mp3" },
        { address: C, name: "gone.mp3" },
      ],
      to: "downloads",
    });
    const last = shown.at(-1);

    expect(resultOf(response)).toMatchObject({
      files: [{ name: "one.mp3" }, { failure: { code: "not-found" } }],
    });
    expect(last?.text).toMatch(
      /^1 of 2 files were downloaded into Downloads\. The rest was not: /
    );
    expect(last?.action).toBe(OPEN_FOLDER_LABEL);
    last?.onAction?.();
    expect(ui.openFolder).toHaveBeenCalledWith(DOWNLOADS_FOLDER);
  });

  it("shows the download in a notice that stays, with its bar and Cancel, then gives way to its end", async () => {
    mockHolding.add(B);

    const { notices, responseTo, sendRequest, shown } = createHarness();
    const id = sendRequest("autonomi.downloadFiles", {
      files: [
        { address: A, name: "one.mp3" },
        { address: B, name: "two.mp3" },
      ],
      to: "downloads",
    });

    for (let round = 0; round < 100 && !mockHeld.has(B); round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }

    const [running] = notices.values();

    expect(running).toMatchObject({
      action: CANCEL_LABEL,
      persistent: true,
      progress: 0.5,
      text: "Downloading 2 of 2: two.mp3",
    });

    mockHeld.get(B)?.();
    await responseTo(id);

    expect(notices.has(running.id)).toBe(false);
    expect(shown.at(-1)?.text).toBe(
      "All 2 files were downloaded into Downloads."
    );
  });

  it("stops at its notice's Cancel: the file under way and the rest cancelled, the ones saved kept", async () => {
    mockHolding.add(B);

    const { responseTo, sendRequest, shown } = createHarness();
    const id = sendRequest("autonomi.downloadFiles", {
      files: [
        { address: A, name: "one.mp3" },
        { address: B, name: "two.mp3" },
        { address: C, name: "three.mp3" },
      ],
      to: "downloads",
    });

    for (let round = 0; round < 100 && !mockHeld.has(B); round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }
    shown[0].onAction?.();

    expect(resultOf(await responseTo(id))).toMatchObject({
      files: [
        { name: "one.mp3" },
        { failure: { code: "cancelled" } },
        { failure: { code: "cancelled" } },
      ],
    });
    expect(shown.at(-1)?.text).toBe(
      "1 of 3 files were downloaded into Downloads. The rest was cancelled."
    );
  });

  it("goes on when the app's window closes, telling the app nothing more", async () => {
    mockHolding.add(B);

    const { events, host, sendRequest, shown } = createHarness();

    sendRequest("autonomi.downloadFiles", {
      files: [
        { address: A, name: "one.mp3" },
        { address: B, name: "two.mp3" },
      ],
      requestId: "album",
      to: "downloads",
    });

    for (let round = 0; round < 100 && !mockHeld.has(B); round += 1) {
      // eslint-disable-next-line no-await-in-loop
      await tick();
    }

    const told = events().length;

    host.dispose();
    mockHeld.get(B)?.();
    await tick(20);

    expect(osFiles.has(`${DOWNLOADS_FOLDER}/two.mp3`)).toBe(true);
    expect(events()).toHaveLength(told);
    expect(shown.at(-1)?.text).toBe(
      "All 2 files were downloaded into Downloads."
    );
  });

  it("tells the app each file's progress by its place in the request", async () => {
    const { events, request } = createHarness();

    await request("autonomi.downloadFiles", {
      files: [{ address: A, name: "one.mp3" }],
      requestId: "album",
      to: "downloads",
    });

    expect(
      events().map(({ file, loaded, phase, total }) =>
        [phase, file, loaded, total]
          .filter((part) => part !== undefined)
          .join(" ")
      )
    ).toStrictEqual(["connecting 0", "locating 0", "downloading 0 10 10"]);
  });

  it("is busy while another download of files of the app's runs", async () => {
    mockHolding.add(A);

    const { request, sendRequest } = createHarness();

    sendRequest("autonomi.downloadFiles", {
      files: [{ address: A, name: "one.mp3" }],
      to: "downloads",
    });
    await tick(20);

    await expect(
      request("autonomi.downloadFiles", {
        files: [{ address: B, name: "two.mp3" }],
        to: "downloads",
      }).then(codeOf)
    ).resolves.toBe("busy");
  });

  it("needs downloads for Downloads and this computer, files.folder for a granted folder, and autonomi.read for any", async () => {
    const noDownloads = createHarness({
      grants: { "autonomi.read": true, "files.folder": true },
    });

    await expect(
      noDownloads
        .request("autonomi.downloadFiles", {
          files: [{ address: A }],
          to: "downloads",
        })
        .then(codeOf)
    ).resolves.toBe("denied");

    const noFolder = createHarness({
      grants: { "autonomi.read": true, downloads: true },
    });

    await expect(
      noFolder
        .request("autonomi.downloadFiles", {
          files: [{ address: A }],
          to: { folder: noFolder.folder },
        })
        .then(codeOf)
    ).resolves.toBe("denied");

    const noRead = createHarness({ grants: { downloads: true } });

    await expect(
      noRead
        .request("autonomi.downloadFiles", {
          files: [{ address: A }],
          to: "downloads",
        })
        .then(codeOf)
    ).resolves.toBe("denied");
  });

  it("refuses no files, a file that is no address or no usable name, and a place it does not know", async () => {
    const { request } = createHarness();

    await expect(
      request("autonomi.downloadFiles", { files: [], to: "downloads" }).then(
        codeOf
      )
    ).resolves.toBe("bad-request");
    await expect(
      request("autonomi.downloadFiles", {
        files: [{ address: "nope" }],
        to: "downloads",
      }).then(codeOf)
    ).resolves.toBe("invalid");
    await expect(
      request("autonomi.downloadFiles", {
        files: [{ address: A, name: "../" }],
        to: "downloads",
      }).then(codeOf)
    ).resolves.toBe("bad-request");
    await expect(
      request("autonomi.downloadFiles", {
        files: [{ address: A }],
        to: "desktop",
      }).then(codeOf)
    ).resolves.toBe("bad-request");
  });
});
