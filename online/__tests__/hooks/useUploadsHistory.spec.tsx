import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as FileSystemContext from "contexts/fileSystem";
import useUploadsHistory from "hooks/useUploadsHistory";
import {
  AUTONOMI_SYNC_RECORDS,
  recordUploaded,
  resetSyncRecords,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import {
  pendingSettled,
  pendingSnapshot,
  resetPendingSync,
} from "utils/apps/pendingSync";
import {
  AUTONOMI_UPLOADS_HISTORY,
  finishUpload,
  resetUploads,
  startTrackedUpload,
  uploadsSnapshot,
} from "utils/apps/uploads";


const ADDRESS = "ab".repeat(32);
const DOCUMENTS = "/Users/Public/Documents";
const ROOT_FS = {} as ReturnType<typeof FileSystemContext.useRootFs>;
const KEPT = JSON.stringify([
  {
    address: ADDRESS,
    finishedAt: 2000,
    id: "kept",
    name: "kept.png",
    size: 1,
    source: "Paint",
    startedAt: 1000,
    state: "uploaded",
    statusText: "Uploaded.",
  },
]);

const RECORD: SyncRecord = {
  address: ADDRESS,
  blake3: "12".repeat(32),
  contentType: "text/plain",
  mtimeMs: 1000,
  name: "notes.txt",
  path: "/Users/Public/Desktop/notes.txt",
  size: 10,
  uploadedAt: 2000,
};
const KEPT_RECORDS = JSON.stringify([RECORD]);

type ErrnoError = Error & { code?: string };

const errno = (code: string): ErrnoError =>
  Object.assign(new Error(code), { code });

const mockFiles = new Map<string, string>();
const mockFsReady = { value: false };
const mockBroken = { read: "", stat: "" };
const mockActions = {
  lstat: jest.fn<Promise<object>, [string]>((path) => {
    if (path === mockBroken.stat) return Promise.reject(errno("EIO"));

    return mockFiles.has(path) || path === DOCUMENTS
      ? Promise.resolve({})
      : Promise.reject(errno("ENOENT"));
  }),
  mkdirRecursive: jest.fn(() => Promise.resolve()),
  updateFolder: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn<Promise<boolean>, [string, Buffer | string, boolean?]>(
    (path, data) => {
      mockFiles.set(path, data.toString());

      return Promise.resolve(true);
    }
  ),
};
const mockRawFs = {
  readFile: jest.fn(
    (path: string, callback: (error?: ErrnoError, data?: Buffer) => void) => {
      const text = mockFiles.get(path);

      if (path === mockBroken.read) callback(errno("EIO"));
      else if (text === undefined) callback(errno("ENOENT"));
      else callback(undefined, Buffer.from(text));
    }
  ),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useFs: () =>
    (mockFsReady.value ? mockRawFs : undefined) as unknown as ReturnType<
      typeof FileSystemContext.useFs
    >,
  useRootFs: () => (mockFsReady.value ? ROOT_FS : undefined),
}));

const Desktop = (): React.ReactElement => {
  useUploadsHistory();

  return <span />;
};

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const historyIds = (): string[] =>
  (
    JSON.parse(mockFiles.get(AUTONOMI_UPLOADS_HISTORY) ?? "[]") as {
      id: string;
    }[]
  ).map(({ id }) => id);

const finishOne = async (): Promise<string> => {
  const { id } = startTrackedUpload({
    name: "new.png",
    size: 1,
    source: "Paint",
  });

  await act(() => finishUpload(id, { address: ADDRESS, status: "uploaded" }));

  return id;
};

describe("the desktop's history of uploads", () => {
  let container: HTMLDivElement;
  let root: Root;

  const render = async (): Promise<void> => {
    act(() => {
      root.render(<Desktop />);
    });
    await settle();
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockFsReady.value = false;
    mockBroken.read = "";
    mockBroken.stat = "";
    mockFiles.set(AUTONOMI_UPLOADS_HISTORY, KEPT);
    mockFiles.set(AUTONOMI_SYNC_RECORDS, KEPT_RECORDS);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mockFiles.clear();
    resetUploads();
    resetPendingSync();
    resetSyncRecords();
    sessionStorage.clear();
    jest.clearAllMocks();
  });

  it("is not read before the file system is ready", async () => {
    await render();

    expect(mockActions.lstat).not.toHaveBeenCalled();
    expect(uploadsSnapshot().earlier).toStrictEqual([]);
  });

  it("is read once the file system is ready", async () => {
    await render();
    mockFsReady.value = true;
    await render();

    expect(uploadsSnapshot().earlier.map(({ id }) => id)).toStrictEqual([
      "kept",
    ]);
  });

  it("is where the store writes what finishes", async () => {
    mockFsReady.value = true;
    await render();

    const id = await finishOne();

    expect(historyIds()).toStrictEqual(["kept", id]);
    expect(mockFiles.get(`${DOCUMENTS}/Autonomi uploads.md`)).toContain(
      String.raw`${ADDRESS} new\.png`
    );
  });

  it("is not written over when the file system cannot say whether it is there", async () => {
    mockFsReady.value = true;
    mockBroken.stat = AUTONOMI_UPLOADS_HISTORY;
    await render();
    await finishOne();

    expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe(KEPT);
  });

  it("is not written over when it is there but cannot be read, nor taken for a broken file", async () => {
    mockFsReady.value = true;
    mockBroken.read = AUTONOMI_UPLOADS_HISTORY;
    await render();
    await finishOne();

    expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe(KEPT);
    expect(mockFiles.has(`${AUTONOMI_UPLOADS_HISTORY}.bad`)).toBe(false);
    expect(uploadsSnapshot().historyBroken).toBe(false);
  });

  it("has the sync records read once the file system is ready, and not before", async () => {
    await render();

    expect(syncSnapshot().loaded).toBe(false);

    mockFsReady.value = true;
    await render();

    expect(syncSnapshot().loaded).toBe(true);
    expect(syncRecordOf(RECORD.path)).toStrictEqual(RECORD);
  });

  it("has the sync records written where they were read", async () => {
    mockFsReady.value = true;
    await render();
    await act(() =>
      recordUploaded({ ...RECORD, path: "/Users/Public/Desktop/new.txt" })
    );

    expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)).toContain(
      '"path":"/Users/Public/Desktop/new.txt"'
    );
    expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)).toContain(
      `"path":"${RECORD.path}"`
    );
  });

  it("has the user's files looked through once the sync records are read, and not before", async () => {
    await render();
    await act(() => pendingSettled());

    expect(pendingSnapshot().scanned).toBe(false);

    mockFsReady.value = true;
    await render();
    await act(() => pendingSettled());

    expect(pendingSnapshot().scanned).toBe(true);
  });

  it("never has the sync records written over when their file cannot be read", async () => {
    mockFsReady.value = true;
    mockBroken.read = AUTONOMI_SYNC_RECORDS;
    await render();
    await act(() =>
      recordUploaded({ ...RECORD, path: "/Users/Public/Desktop/new.txt" })
    );

    expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)).toBe(KEPT_RECORDS);
    expect(mockFiles.has(`${AUTONOMI_SYNC_RECORDS}.bad`)).toBe(false);
  });
});
