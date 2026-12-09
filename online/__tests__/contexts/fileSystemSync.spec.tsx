import { basename, dirname } from "path";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as TransferDialog from "components/system/Dialogs/Transfer/useTransferDialog";
import type * as FileManagerFunctions from "components/system/Files/FileManager/functions";
import type * as FileSystemCore from "contexts/fileSystem/core";
import type * as AsyncFs from "contexts/fileSystem/useAsyncFs";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import useFileSystemContextState from "contexts/fileSystem/useFileSystemContextState";
import type * as ProcessContext from "contexts/process";
import type * as FileSync from "utils/apps/fileSync";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import { resetSyncHashes, syncStateOf } from "utils/apps/fileSyncState";
import type * as PendingSync from "utils/apps/pendingSync";


const DESKTOP = "/Users/Public/Desktop";
const DOCS = "/Users/Public/Documents";
const NOTES = `${DOCS}/notes.md`;
const WORK = `${DOCS}/Work`;
const ADDRESS = "ab".repeat(32);

const mockFiles = new Map<string, Buffer>();
const mockFolders = new Set<string>();
const mockTimes = new Map<string, number>();
const mockClock = { now: 10_000 };
const mockRenameResult = { copies: false, value: true };
const mockNoted: [string, boolean][] = [];
const mockStoreFails = { value: false };

const errno = (code: string): Error => Object.assign(new Error(code), { code });

jest.mock<Partial<typeof AsyncFs>>("contexts/fileSystem/useAsyncFs", () => ({
  __esModule: true,
  default: () => ({
    exists: (path: string) =>
      Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
    lstat: jest.fn(),
    mkdir: () => Promise.resolve(true),
    readdir: (path: string) =>
      Promise.resolve(
        [...mockFiles.keys(), ...mockFolders]
          .filter((entry) => dirname(entry) === path)
          .map((entry) => basename(entry))
      ),
    readFile: (path: string) => {
      const data = mockFiles.get(path);

      return data ? Promise.resolve(data) : Promise.reject(new Error(path));
    },
    rename: (oldPath: string, newPath: string) => {
      if (mockRenameResult.value) {
        [...mockFiles].forEach(([path, data]) => {
          if (path === oldPath || path.startsWith(`${oldPath}/`)) {
            const moved = `${newPath}${path.slice(oldPath.length)}`;

            mockFiles.delete(path);
            mockFiles.set(moved, data);
            mockClock.now += 1000;
            mockTimes.set(
              moved,
              path === oldPath ? mockClock.now : (mockTimes.get(path) ?? 0)
            );
            mockTimes.delete(path);
          }
        });
        if (mockFolders.delete(oldPath)) mockFolders.add(newPath);
      } else if (mockRenameResult.copies) {
        mockClock.now += 1000;
        mockFiles.set(newPath, Buffer.from(mockFiles.get(oldPath) ?? ""));
        mockTimes.set(newPath, mockClock.now);
      }

      return Promise.resolve(mockRenameResult.value);
    },
    rmdir: (path: string) => Promise.resolve(mockFolders.delete(path)),
    stat: (path: string) => {
      const data = mockFiles.get(path);

      if (!data && !mockFolders.has(path)) {
        return Promise.reject(errno("ENOENT"));
      }

      return Promise.resolve({
        isDirectory: () => !data,
        mtimeMs: mockTimes.get(path) ?? 0,
        size: data?.length ?? 0,
      } as unknown as Awaited<ReturnType<AsyncFs.AsyncFS["stat"]>>);
    },
    unlink: (path: string) =>
      mockFolders.has(path)
        ? Promise.reject(errno("EISDIR"))
        : Promise.resolve(mockFiles.delete(path)),
    writeFile: (path: string, data: Buffer | string) => {
      mockFiles.set(path, Buffer.from(data));
      mockClock.now += 1000;
      mockTimes.set(path, mockClock.now);

      return Promise.resolve(true);
    },
  }),
}));
jest.mock<Partial<typeof FileSystemCore>>("contexts/fileSystem/core", () => ({
  getFileSystemHandles: jest.fn(),
  getMountUrl: jest.fn(),
  hasIndexedDB: jest.fn(),
  isMountedFolder: jest.fn(),
  KEYVAL_DB: "keyval-store",
  parseDirectory: jest.fn(),
}));
jest.mock<Partial<typeof FileManagerFunctions>>(
  "components/system/Files/FileManager/functions",
  () => ({
    getEventData: jest.fn(),
    handleFileInputEvent: jest.fn(),
    iterateFileName: (name: string, iteration: number) =>
      `${name} (${iteration})`,
    removeInvalidFilenameCharacters: (name = "") => name,
  })
);
jest.mock<Partial<typeof TransferDialog>>(
  "components/system/Dialogs/Transfer/useTransferDialog",
  () => ({
    __esModule: true,
    default: () => ({ openTransferDialog: jest.fn() }),
  })
);
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    ({
      closeWithTransition: jest.fn(),
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<typeof FileSync>("utils/apps/fileSync", () => {
  const actual = jest.requireActual<typeof FileSync>("utils/apps/fileSync");

  return {
    ...actual,
    moveSyncRecord: (from: string, to: string, seen?: FileSync.SeenBytes) =>
      mockStoreFails.value
        ? Promise.reject(new Error("records unavailable"))
        : actual.moveSyncRecord(from, to, seen),
    removeSyncRecord: (path: string) =>
      mockStoreFails.value
        ? Promise.reject(new Error("records unavailable"))
        : actual.removeSyncRecord(path),
  };
});

jest.mock<typeof PendingSync>("utils/apps/pendingSync", () => {
  const actual = jest.requireActual<typeof PendingSync>(
    "utils/apps/pendingSync"
  );
  const { syncRecordOf: recordOf } = jest.requireActual<typeof FileSync>(
    "utils/apps/fileSync"
  );

  return {
    ...actual,
    notePathChanged: (path: string) => {
      mockNoted.push([path, Boolean(recordOf(path))]);
      actual.notePathChanged(path);
    },
  };
});

type Actions = ReturnType<typeof useFileSystemContextState>["actions"];

const recordFiles = new Map<string, string>();
const recordStorage = {
  exists: (path: string) => Promise.resolve(recordFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readFile: (path: string) => {
    const text = recordFiles.get(path);

    return text === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(text));
  },
  updateFolder: () => Promise.resolve(),
  writeFile: (path: string, data: Buffer | string) => {
    recordFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
};

const recordOf = (path: string): SyncRecord => ({
  address: ADDRESS,
  blake3: "12".repeat(32),
  contentType: "text/markdown",
  mtimeMs: 1000,
  name: basename(path),
  path,
  size: 7,
  uploadedAt: 2000,
});

const RENAMED = `${DOCS}/renamed.md`;

const hashRead = jest.fn((path: string) =>
  Promise.resolve(mockFiles.get(path) ?? Buffer.from(""))
);

const layers = {
  _getFs: () => ({
    fs: {
      getOverlayedFileSystems: () => ({
        writable: {
          stat: (
            path: string,
            _isLstat: boolean,
            done: (
              error?: Error,
              stats?: { isDirectory: () => boolean }
            ) => void
          ) =>
            mockFiles.has(path)
              ? done(undefined, { isDirectory: () => false })
              : done(new Error("ENOENT")),
        },
      }),
    },
  }),
  mntMap: {},
  mountList: [],
} as unknown as RootFileSystem;

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

describe("the OS's file operations keep the sync records with their files", () => {
  let root: Root;
  let actions: Actions;

  const Probe = (): React.JSX.Element => {
    const { actions: current } = useFileSystemContextState();

    useEffect(() => {
      actions = current;
    });

    return <span hidden />;
  };

  const stateOf = async (path: string): Promise<string | undefined> =>
    syncStateOf(path, await actions.stat(path), syncSnapshot().records, {
      readFile: hashRead,
      rootFs: layers,
    });

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    mockFiles.clear();
    mockFolders.clear();
    [DESKTOP, DOCS, WORK].forEach((folder) => mockFolders.add(folder));
    mockFiles.set(NOTES, Buffer.from("# notes"));
    mockFiles.set(`${WORK}/a.md`, Buffer.from("# a"));
    mockFiles.set(`${WORK}/b.md`, Buffer.from("# b"));
    mockTimes.clear();
    mockFiles.forEach((_data, path) => mockTimes.set(path, 1000));
    mockRenameResult.value = true;
    mockRenameResult.copies = false;
    mockNoted.length = 0;
    hashRead.mockClear();
    mockStoreFails.value = false;
    setSyncStorage(recordStorage);
    await loadSyncRecords();
    await Promise.all(
      [NOTES, `${WORK}/a.md`, `${WORK}/b.md`].map((path) =>
        recordUploaded(recordOf(path))
      )
    );
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
  });

  afterEach(() => {
    act(() => root.unmount());
    resetSyncRecords();
    resetSyncHashes();
    recordFiles.clear();
    jest.restoreAllMocks();
  });

  it("a rename takes the record along, at the file's new time where the record held the file", async () => {
    await expect(actions.rename(NOTES, RENAMED)).resolves.toBe(true);

    const { mtimeMs } = await actions.stat(RENAMED);

    expect(mtimeMs).toBeGreaterThan(recordOf(NOTES).mtimeMs);
    expect(syncRecordOf(NOTES)).toBeUndefined();
    expect(syncRecordOf(RENAMED)).toStrictEqual({
      ...recordOf(NOTES),
      mtimeMs,
      path: RENAMED,
    });
  });

  it("a file renamed or moved as its record held it is uploaded as it is, with no hash", async () => {
    await actions.rename(NOTES, RENAMED);
    await expect(actions.createPath(RENAMED, DESKTOP)).resolves.toBe(
      "renamed.md"
    );

    await expect(stateOf(`${DESKTOP}/renamed.md`)).resolves.toBe("uploaded");
    expect(hashRead).not.toHaveBeenCalled();
  });

  it("a file renamed after a change keeps its record's time: it is hashed, and has changed", async () => {
    mockFiles.set(NOTES, Buffer.from("# NOTES"));
    mockTimes.set(NOTES, 5000);
    await actions.rename(NOTES, RENAMED);

    expect(syncRecordOf(RENAMED)?.mtimeMs).toBe(recordOf(NOTES).mtimeMs);
    await expect(stateOf(RENAMED)).resolves.toBe("changed");
    expect(hashRead).toHaveBeenCalledWith(RENAMED);
  });

  it("a rename of a folder takes every record under it along", async () => {
    await actions.rename(WORK, `${DOCS}/Done`);

    expect(syncRecordOf(`${WORK}/a.md`)).toBeUndefined();
    expect(syncRecordOf(`${DOCS}/Done/a.md`)?.address).toBe(ADDRESS);
    expect(syncRecordOf(`${DOCS}/Done/b.md`)?.address).toBe(ADDRESS);
  });

  it("a rename that ends as a copy (a file system that cannot rename) leaves the record where its file is, and gives the copy one", async () => {
    mockRenameResult.value = false;
    mockRenameResult.copies = true;

    await expect(actions.rename(NOTES, `${DOCS}/other.md`)).resolves.toBe(
      false
    );

    expect(syncRecordOf(NOTES)).toStrictEqual(recordOf(NOTES));
    expect(syncRecordOf(`${DOCS}/other.md`)).toStrictEqual({
      ...recordOf(NOTES),
      mtimeMs: mockTimes.get(`${DOCS}/other.md`),
      path: `${DOCS}/other.md`,
    });
    expect(mockNoted).toStrictEqual([[`${DOCS}/other.md`, true]]);
  });

  it("a rename that did nothing gives no record anywhere else", async () => {
    mockRenameResult.value = false;

    await expect(actions.rename(NOTES, `${DOCS}/other.md`)).resolves.toBe(
      false
    );

    expect(syncRecordOf(NOTES)?.address).toBe(ADDRESS);
    expect(syncRecordOf(`${DOCS}/other.md`)).toBeUndefined();
  });

  it("a move into another folder (a cut and paste, a drag) takes it along, into the record file too", async () => {
    await expect(actions.createPath(NOTES, DESKTOP)).resolves.toBe("notes.md");
    await settle();

    expect(syncRecordOf(`${DESKTOP}/notes.md`)?.address).toBe(ADDRESS);
    expect(
      recordFiles.get("/Users/Public/Documents/Autonomi sync.json")
    ).toContain(`"path":"${DESKTOP}/notes.md"`);
  });

  it("a copy written from the buffer the OS read (a paste, the Terminal's copy) gets the file's record, at its own time", async () => {
    const data = await actions.readFile(NOTES);

    await expect(actions.createPath("notes.md", DESKTOP, data)).resolves.toBe(
      "notes.md"
    );

    expect(syncRecordOf(`${DESKTOP}/notes.md`)).toStrictEqual({
      ...recordOf(NOTES),
      mtimeMs: mockTimes.get(`${DESKTOP}/notes.md`),
      path: `${DESKTOP}/notes.md`,
    });
    expect(syncRecordOf(NOTES)).toStrictEqual(recordOf(NOTES));
    await expect(stateOf(`${DESKTOP}/notes.md`)).resolves.toBe("uploaded");
    expect(hashRead).not.toHaveBeenCalled();
  });

  it("a copy's record is made before the list of files to update hears of the copy", async () => {
    await actions.createPath(
      "notes.md",
      DESKTOP,
      await actions.readFile(NOTES)
    );

    expect(mockNoted).toStrictEqual([[`${DESKTOP}/notes.md`, true]]);
  });

  it("a copy of a file changed since its upload gets no record: its bytes are not the upload's", async () => {
    mockFiles.set(NOTES, Buffer.from("# NOTES"));
    mockTimes.set(NOTES, 5000);
    await actions.createPath(
      "notes.md",
      DESKTOP,
      await actions.readFile(NOTES)
    );

    expect(syncRecordOf(`${DESKTOP}/notes.md`)).toBeUndefined();
    expect(mockNoted).toStrictEqual([[`${DESKTOP}/notes.md`, false]]);
  });

  it("a file written from other bytes than the OS read (a converted copy) gets no record", async () => {
    const data = await actions.readFile(NOTES);

    await actions.createPath("notes.md", DESKTOP, Buffer.from(data));

    expect(syncRecordOf(`${DESKTOP}/notes.md`)).toBeUndefined();
    expect(mockFiles.get(`${DESKTOP}/notes.md`)).toStrictEqual(data);
  });

  it("a delete drops the record, and only a delete that happened", async () => {
    await expect(actions.deletePath(NOTES)).resolves.toBe(true);
    await expect(actions.deletePath(`${WORK}/missing.md`)).resolves.toBe(false);

    expect(syncRecordOf(NOTES)).toBeUndefined();
    expect(syncRecordOf(`${WORK}/a.md`)?.address).toBe(ADDRESS);
  });

  it("a delete of a folder drops every record under it", async () => {
    await expect(actions.deletePath(WORK)).resolves.toBe(true);
    await settle();

    expect(syncRecordOf(`${WORK}/a.md`)).toBeUndefined();
    expect(syncRecordOf(`${WORK}/b.md`)).toBeUndefined();
    expect(syncRecordOf(NOTES)?.address).toBe(ADDRESS);
  });

  it("a failure of the records never fails the file operation", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {
      // empty
    });

    mockStoreFails.value = true;

    await expect(actions.rename(NOTES, `${DOCS}/moved.md`)).resolves.toBe(true);
    await expect(actions.deletePath(`${DOCS}/moved.md`)).resolves.toBe(true);
    await settle();

    expect(logged).toHaveBeenCalledWith(
      "Sync records not updated",
      expect.any(Error)
    );
  });
});
