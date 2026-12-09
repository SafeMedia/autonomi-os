import type * as BackUpAfterUploadsModule from "components/apps/FilesToUpdate/backUpAfterUploads";
import type * as BatchUploadModule from "utils/apps/batchUpload";
import {
  type BatchUploadCallbacks,
  type BatchUploadEnd,
  type BatchUploadFile,
  type BatchUploadOptions,
} from "utils/apps/batchUpload";
import {
  type AutonomiPriceQuestion,
  RETAINED_MESSAGE,
} from "utils/apps/bridgeAutonomi";
import {
  type BridgeFileSystem,
  type BridgeHost,
  type BridgeLimits,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import { createFileHandleTable } from "utils/apps/fileHandles";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { createFolderHandleTable } from "utils/apps/folderGrants";
import {
  type AppManifest,
  type Grants,
  validateManifest,
} from "utils/apps/manifest";
import {
  type AutonomiProgressEvent,
  type BridgeResponse,
  type PortMessage,
  type UploadOutcome,
} from "utils/apps/protocol";
import { resetUploads, setUploadsStorage } from "utils/apps/uploads";
import type * as Wallet from "utils/wallet";


const USER = `0x${"5".repeat(40)}`;
const ADDRESS = `${"c0ffee".repeat(10)}abcd`;
const BEFORE = `${"be".repeat(31)}ef`;
const COST = { atto: "300000000000000", text: "0.0003 ANT" };
const OS_FILE = "/Users/Public/Music/song.mp3";
const OS_TEXT = "a song kept on the OS";
const OS_TIME = 1_700_000_000_000;
const CANCELLED_WORDS = "Cancelled. Nothing was paid.";

type BatchPlan = {
  ends?: Record<string, "failed" | "retained">;
};

let mockBatchPlan: BatchPlan;
let mockCurrentUser: string;
const mockConnectWallet = jest.fn(() => Promise.resolve(USER));
const mockFiles = new Map<string, string>();
const mockBatches: {
  files: BatchUploadFile[];
  options?: BatchUploadOptions;
  source: string;
}[] = [];

const mockUploadBatch = async (
  files: readonly BatchUploadFile[],
  source: string,
  { confirm, onFile, onPhase }: BatchUploadCallbacks,
  signal: AbortSignal,
  options?: BatchUploadOptions
): Promise<BatchUploadEnd> => {
  mockBatches.push({ files: [...files], options, source });

  const end: BatchUploadEnd = {
    failed: 0,
    notUploaded: 0,
    retained: 0,
    transactionHashes: [],
    uploaded: 0,
  };

  onPhase({ state: "connecting" });
  files.forEach((file, index) =>
    onPhase({
      count: files.length,
      current: index + 1,
      name: file.name,
      state: "staging",
    })
  );
  onPhase({ state: "quoting" });
  onPhase({ state: "asking" });

  const pay = await confirm(COST, files.length);

  if (!pay || signal.aborted) {
    files.forEach(({ key }) =>
      onFile(key, { status: "notUploaded", text: CANCELLED_WORDS })
    );

    return { ...end, notUploaded: files.length, text: CANCELLED_WORDS };
  }

  onPhase({ state: "paying", text: "Opening your wallet…" });
  onPhase({ done: 1, state: "storing", total: 2 });
  onPhase({ done: 2, state: "storing", total: 2 });
  files.forEach((file) => {
    const other = mockBatchPlan.ends?.[file.key];

    if (other === "retained") {
      onFile(file.key, { status: "retained", text: "Paid, not stored." });
    } else if (other === "failed") {
      onFile(file.key, { status: "failed", text: "The network said no." });
    } else {
      onFile(file.key, {
        contentType: file.contentType,
        ...(file.path !== undefined && { path: file.path }),
        size: file.input.size,
        status: "uploaded",
        uploaded: { address: ADDRESS },
      });
    }
  });

  return { ...end, uploaded: files.length };
};

jest.mock<Partial<typeof BatchUploadModule>>("utils/apps/batchUpload", () => ({
  CANCELLED_TEXT: "Cancelled. Nothing was paid.",
  uploadBatch: (...args: Parameters<typeof BatchUploadModule.uploadBatch>) =>
    mockUploadBatch(...args),
}));
jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
  getCurrentUser: () => mockCurrentUser,
}));
jest.mock<Partial<typeof BackUpAfterUploadsModule>>(
  "components/apps/FilesToUpdate/backUpAfterUploads",
  () => ({ backUpAfterUploads: jest.fn() })
);

const MANIFEST = ((): AppManifest => {
  const result = validateManifest({
    entry: "index.html",
    id: "music-app",
    name: "Music App",
    permissions: [{ key: "autonomi.upload" }, { key: "files" }],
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

const osFiles = new Map<string, { text: string; time: number }>();

const fileSystem: BridgeFileSystem = {
  deletePath: () => Promise.resolve(false),
  exists: (path) => Promise.resolve(osFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readdir: () => Promise.resolve([]),
  readFile: (path) =>
    Promise.resolve(
      Uint8Array.from(Buffer.from(osFiles.get(path)?.text ?? ""))
    ),
  stat: (path) => {
    const file = osFiles.get(path);

    return Promise.resolve(
      file
        ? {
            isDirectory: false,
            modified: file.time,
            size: Buffer.byteLength(file.text),
          }
        : { isDirectory: false, modified: 0, size: -1 }
    );
  },
  writeFile: () => Promise.resolve(false),
};

const mockAsk = jest.fn<
  Promise<boolean>,
  [AutonomiPriceQuestion, AbortSignal]
>();
const mockKept = jest.fn<undefined, [UploadOutcome]>();
const hosts: BridgeHost[] = [];

type Harness = {
  events: () => AutonomiProgressEvent[];
  handle: (path: string) => string;
  request: (method: string, params?: unknown) => Promise<BridgeResponse>;
  responseTo: (id: number) => Promise<BridgeResponse>;
  sendRequest: (method: string, params?: unknown) => number;
  terminated: jest.Mock;
};

const createHarness = ({
  grants = { "autonomi.upload": true, files: true },
  limits,
}: { grants?: Grants; limits?: Partial<BridgeLimits> } = {}): Harness => {
  const app = new FakePort();
  const os = new FakePort();
  const handles = createFileHandleTable();
  const terminated = jest.fn();

  app.other = os;
  os.other = app;

  const host = createBridgeHost({
    app: { grants, identity: MANIFEST.id, manifest: MANIFEST },
    callbacks: {
      close: jest.fn(),
      setPeekImage: jest.fn(),
      setTitle: jest.fn(),
      terminate: terminated,
    },
    limits,
    osOrigin: "https://os.example",
    port: os as unknown as MessagePort,
    services: {
      autonomi: { askPrice: mockAsk, recordOutcome: mockKept },
      fileHandles: handles,
      files: fileSystem,
      folderHandles: createFolderHandleTable(),
      readPackFile: () => Promise.resolve(undefined),
      storage: {
        get: () => Promise.resolve(undefined),
        keys: () => Promise.resolve([]),
        remove: () => Promise.resolve(0),
        set: () => Promise.resolve(0),
        size: () => Promise.resolve(0),
      },
    },
    ui: {
      alert: jest.fn(),
      confirm: jest.fn(() => true),
      hasUserActivation: () => true,
      openUrl: jest.fn(),
      prompt: jest.fn(() => ""),
      saveFile: jest.fn(),
      writeClipboard: () => Promise.resolve(),
    },
  });
  let nextId = 1;
  const sendRequest = (method: string, params?: unknown): number => {
    const id = nextId;

    nextId += 1;
    app.postMessage({ id, method, params, type: "request" });

    return id;
  };
  const find = (id: number): BridgeResponse | undefined =>
    os.sent
      .map(({ message }) => message as PortMessage)
      .find(
        (message): message is BridgeResponse =>
          message.type === "response" && message.id === id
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
      os.sent
        .map(({ message }) => message as PortMessage)
        .filter(
          (message): message is AutonomiProgressEvent =>
            message.type === "autonomi.progress"
        ),
    handle: (path) => handles.create(path, { writable: false }),
    request: (method, params) => responseTo(sendRequest(method, params)),
    responseTo,
    sendRequest,
    terminated,
  };
};

const resultOf = (response: BridgeResponse): unknown =>
  "result" in response ? response.result : undefined;
const errorOf = (
  response: BridgeResponse
): { code: string; message: string } | undefined =>
  "error" in response ? response.error : undefined;

const bytesOf = (text: string): ArrayBuffer =>
  Uint8Array.from(Buffer.from(text)).buffer;

const large = (name: string): Record<string, unknown> => ({
  file: new Blob(["x".repeat(3000)]),
  name,
});

const twoFiles = (): Record<string, unknown>[] => [
  {
    bytes: bytesOf("first song"),
    contentType: "audio/mpeg",
    name: "one.mp3",
    requestId: "song-1",
  },
  {
    contentType: "audio/mpeg",
    file: new Blob(["second song!"], { type: "audio/mpeg" }),
    name: "two.mp3",
    requestId: "song-2",
  },
];

describe("the Autonomi network for sandboxed apps: several files for one payment", () => {
  beforeEach(async () => {
    mockBatchPlan = {};
    mockCurrentUser = USER;
    mockAsk.mockResolvedValue(true);
    osFiles.set(OS_FILE, { text: OS_TEXT, time: OS_TIME });
    setUploadsStorage({
      exists: (path) => Promise.resolve(mockFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        Promise.resolve(Buffer.from(mockFiles.get(path) ?? "")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockFiles.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    setSyncStorage({
      exists: (path) => Promise.resolve(mockFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) => {
        const text = mockFiles.get(path);

        return text === undefined
          ? Promise.reject(new Error(path))
          : Promise.resolve(Buffer.from(text));
      },
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockFiles.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
  });

  afterEach(async () => {
    hosts.splice(0).forEach((host) => host.dispose());
    await tick(10);
    mockBatches.length = 0;
    mockFiles.clear();
    osFiles.clear();
    resetUploads();
    resetSyncRecords();
    jest.clearAllMocks();
  });

  it("asks the price of all the files once, in the OS's dialog, and answers each file's address in their order", async () => {
    const { request } = createHarness();
    const response = await request("autonomi.uploadFiles", {
      files: twoFiles(),
    });

    expect(mockAsk.mock.calls.map(([question]) => question)).toStrictEqual([
      {
        appName: "Music App",
        cost: COST,
        files: 2,
        name: "2 files",
        size: 22,
      },
    ]);
    expect(resultOf(response)).toStrictEqual({
      files: [
        { address: ADDRESS, size: 10 },
        { address: ADDRESS, size: 12 },
      ],
    });
  });

  it("hands the batch engine the files as public files of the app, with their requestIds, no Pay on their rows and the app named", async () => {
    const { request } = createHarness();

    await request("autonomi.uploadFiles", { files: twoFiles() });

    const [batch] = mockBatches;

    expect(batch.source).toBe("Music App");
    expect(batch.options).toStrictEqual({
      answerOnRows: false,
      app: { identity: "music-app" },
    });
    expect(
      batch.files.map(({ name, requestId, visibility }) => ({
        name,
        requestId,
        visibility,
      }))
    ).toStrictEqual([
      { name: "one.mp3", requestId: "song-1", visibility: "public" },
      { name: "two.mp3", requestId: "song-2", visibility: "public" },
    ]);
  });

  it("tells the app where its files are: each file prepared, the price on show, and the bytes stored of all of them", async () => {
    const { events, request } = createHarness();

    await request("autonomi.uploadFiles", {
      files: twoFiles(),
      requestId: "album",
    });

    expect(
      events().map(({ file, loaded, phase, total }) =>
        [phase, file, loaded, total]
          .filter((part) => part !== undefined)
          .join(" ")
      )
    ).toStrictEqual([
      "connecting",
      "preparing 0",
      "preparing 1",
      "quoting",
      "awaitingConfirmation",
      "paying",
      "uploading 11 22",
      "uploading 22 22",
    ]);
  });

  it("answers a file of the OS uploaded before, as it is now, at once, leaving it out of the batch and its price", async () => {
    await recordUploaded({
      address: BEFORE,
      blake3: await blake3Hex(Buffer.from(OS_TEXT)),
      contentType: "audio/mpeg",
      mtimeMs: OS_TIME,
      name: "song.mp3",
      path: OS_FILE,
      size: Buffer.byteLength(OS_TEXT),
      uploadedAt: 1,
    });

    const { handle, request } = createHarness();
    const response = await request("autonomi.uploadFiles", {
      files: [
        { handle: handle(OS_FILE), name: "song.mp3", requestId: "song-0" },
        ...twoFiles(),
      ],
    });

    expect(resultOf(response)).toMatchObject({
      files: [
        { address: BEFORE, known: true, size: Buffer.byteLength(OS_TEXT) },
        { address: ADDRESS },
        { address: ADDRESS },
      ],
    });
    expect(mockBatches[0].files.map(({ name }) => name)).toStrictEqual([
      "one.mp3",
      "two.mp3",
    ]);
    expect(mockKept).toHaveBeenCalledWith(
      expect.objectContaining({ address: BEFORE, requestId: "song-0" })
    );
  });

  it("uploads a file of the OS the app holds a handle to, read by the OS, with its place kept for its record", async () => {
    const { handle, request } = createHarness();
    const response = await request("autonomi.uploadFiles", {
      files: [{ handle: handle(OS_FILE), name: "song.mp3" }, twoFiles()[0]],
    });

    expect(resultOf(response)).toStrictEqual({
      files: [
        { address: ADDRESS, size: Buffer.byteLength(OS_TEXT) },
        { address: ADDRESS, size: 10 },
      ],
    });
    expect(mockBatches[0].files[0].path).toBe(OS_FILE);
  });

  it("answers Cancel at the price for every file, cancelled with nothing paid, and keeps that for each", async () => {
    mockAsk.mockResolvedValue(false);

    const { request } = createHarness();
    const response = await request("autonomi.uploadFiles", {
      files: twoFiles(),
    });
    const cancelled = {
      failure: { code: "cancelled", message: CANCELLED_WORDS },
    };

    expect(resultOf(response)).toStrictEqual({
      files: [cancelled, cancelled],
    });
    expect(
      mockKept.mock.calls.map(([{ failure, requestId }]) => [
        requestId,
        failure?.code,
      ])
    ).toStrictEqual([
      ["song-1", "cancelled"],
      ["song-2", "cancelled"],
    ]);
  });

  it("answers a file paid for and not stored as retained, for Resume in the Uploads window, and one the network refused as failed", async () => {
    mockBatchPlan = { ends: { "file-0": "retained", "file-1": "failed" } };

    const { request } = createHarness();
    const response = await request("autonomi.uploadFiles", {
      files: twoFiles(),
    });

    expect(resultOf(response)).toStrictEqual({
      files: [
        { failure: { code: "retained", message: RETAINED_MESSAGE } },
        { failure: { code: "failed", message: "The network said no." } },
      ],
    });
  });

  it("connects a wallet first when none is, telling the app so", async () => {
    mockCurrentUser = "";

    const { events, request } = createHarness();

    await request("autonomi.uploadFiles", {
      files: twoFiles(),
      requestId: "album",
    });

    expect(mockConnectWallet).toHaveBeenCalledTimes(1);
    expect(events()[0]).toMatchObject({ phase: "connecting-wallet" });
  });

  it("refuses the request when a file is not one it can take, saying which", async () => {
    const { request } = createHarness();
    const response = await request("autonomi.uploadFiles", {
      files: [twoFiles()[0], { bytes: bytesOf("x y z"), name: "../" }],
    });

    expect(errorOf(response)).toStrictEqual({
      code: "bad-request",
      message: "files[1]: name is not a usable file name",
    });
    expect(mockBatches).toHaveLength(0);
  });

  it("refuses no files, too many, and two files under one requestId", async () => {
    const { request } = createHarness({ limits: { autonomiUploadFiles: 2 } });
    const [one, two] = twoFiles();

    await expect(
      request("autonomi.uploadFiles", { files: [] }).then(errorOf)
    ).resolves.toMatchObject({ code: "bad-request" });
    await expect(
      request("autonomi.uploadFiles", {
        files: [one, two, { ...one, requestId: "song-3" }],
      }).then(errorOf)
    ).resolves.toMatchObject({ code: "bad-request" });
    await expect(
      request("autonomi.uploadFiles", {
        files: [one, { ...two, requestId: "song-1" }],
      }).then(errorOf)
    ).resolves.toMatchObject({
      code: "bad-request",
      message: "each file's requestId must be its own",
    });
  });

  it("refuses bytes that add up to more than an upload may hold in memory", async () => {
    const { request } = createHarness({ limits: { autonomiUploadBytes: 15 } });
    const response = await request("autonomi.uploadFiles", {
      files: [
        { bytes: bytesOf("ten bytes!"), name: "a.mp3" },
        { bytes: bytesOf("ten again!"), name: "b.mp3" },
      ],
    });

    expect(errorOf(response)).toMatchObject({ code: "too-large" });
  });

  it("is busy while another upload of the app's runs", async () => {
    mockAsk.mockImplementation(
      (_question, signal) =>
        new Promise((resolve) => {
          signal.addEventListener("abort", () => resolve(false), {
            once: true,
          });
        })
    );

    const { request, sendRequest } = createHarness();

    sendRequest("autonomi.uploadFiles", { files: twoFiles() });
    await tick(20);

    await expect(
      request("autonomi.uploadFiles", { files: twoFiles() }).then(errorOf)
    ).resolves.toMatchObject({ code: "busy" });
  });

  it("stops before Pay when the app cancels, the price question taken down", async () => {
    const taken: AbortSignal[] = [];

    mockAsk.mockImplementation(
      (_question, signal) =>
        new Promise((resolve) => {
          taken.push(signal);
          signal.addEventListener("abort", () => resolve(false), {
            once: true,
          });
        })
    );

    const { request, responseTo, sendRequest } = createHarness();
    const id = sendRequest("autonomi.uploadFiles", {
      files: twoFiles(),
      requestId: "album",
    });

    await tick(20);
    await request("autonomi.cancel", { requestId: "album" });

    const response = await responseTo(id);

    expect(taken.map(({ aborted }) => aborted)).toStrictEqual([true]);
    expect(resultOf(response)).toMatchObject({
      files: [
        { failure: { code: "cancelled" } },
        { failure: { code: "cancelled" } },
      ],
    });
  });

  it("needs the autonomi.upload permission", async () => {
    const { request } = createHarness({ grants: { files: true } });
    const response = await request("autonomi.uploadFiles", {
      files: twoFiles(),
    });

    expect(errorOf(response)).toMatchObject({ code: "denied" });
  });

  it("lets a message carry several files past the message cap, each within the upload bound", async () => {
    const { request, terminated } = createHarness({
      limits: { maxMessageBytes: 4096 },
    });
    const response = await request("autonomi.uploadFiles", {
      files: [large("a.mp3"), large("b.mp3")],
    });

    expect(terminated).not.toHaveBeenCalled();
    expect(resultOf(response)).toMatchObject({
      files: [{ address: ADDRESS }, { address: ADDRESS }],
    });
  });
});
