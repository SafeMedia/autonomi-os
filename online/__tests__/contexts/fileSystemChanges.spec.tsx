import { basename, dirname } from "path";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as TransferDialog from "components/system/Dialogs/Transfer/useTransferDialog";
import type * as FileManagerFunctions from "components/system/Files/FileManager/functions";
import type * as FileSystemCore from "contexts/fileSystem/core";
import {
  type FileChange,
  subscribeFileChanges,
} from "contexts/fileSystem/fileChanges";
import type * as AsyncFs from "contexts/fileSystem/useAsyncFs";
import useFileSystemContextState from "contexts/fileSystem/useFileSystemContextState";
import type * as ProcessContext from "contexts/process";
import type * as PendingSync from "utils/apps/pendingSync";


const DESKTOP = "/Users/Public/Desktop";
const DOCS = "/Users/Public/Documents";
const NOTES = `${DOCS}/notes.md`;
const WORK = `${DOCS}/Work`;

const mockFiles = new Map<string, Buffer>();
const mockFolders = new Set<string>();
const mockRenameResult: { value: boolean } = { value: true };
const mockWriteFails = { value: false };
const changes: FileChange[] = [];

const errno = (code: string): Error => Object.assign(new Error(code), { code });

jest.mock<Partial<typeof AsyncFs>>("contexts/fileSystem/useAsyncFs", () => ({
  __esModule: true,
  default: () => ({
    exists: (path: string) =>
      Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
    lstat: jest.fn(),
    mkdir: (path: string) => {
      mockFolders.add(path);

      return Promise.resolve(true);
    },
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
            mockFiles.delete(path);
            mockFiles.set(`${newPath}${path.slice(oldPath.length)}`, data);
          }
        });
        if (mockFolders.delete(oldPath)) mockFolders.add(newPath);
      }

      return Promise.resolve(mockRenameResult.value);
    },
    rmdir: (path: string) => Promise.resolve(mockFolders.delete(path)),
    stat: jest.fn(),
    unlink: (path: string) =>
      mockFolders.has(path)
        ? Promise.reject(errno("EISDIR"))
        : Promise.resolve(mockFiles.delete(path)),
    writeFile: (path: string, data: Buffer | string) => {
      if (mockWriteFails.value) return Promise.reject(errno("ENOSPC"));

      mockFiles.set(path, Buffer.from(data));

      return Promise.resolve(true);
    },
  }),
}));
jest.mock<Partial<typeof FileSystemCore>>("contexts/fileSystem/core", () => ({
  getFileSystemHandles: jest.fn(),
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
jest.mock<Partial<typeof PendingSync>>("utils/apps/pendingSync", () => ({
  notePathChanged: jest.fn(),
  notePathMoved: jest.fn(),
  notePathRemoved: jest.fn(),
}));

type Actions = ReturnType<typeof useFileSystemContextState>["actions"];

describe("the OS's file operations tell the listeners of file changes", () => {
  let root: Root;
  let actions: Actions;
  let unsubscribe: () => void;

  const Probe = (): React.JSX.Element => {
    const { actions: current } = useFileSystemContextState();

    useEffect(() => {
      actions = current;
    });

    return <span hidden />;
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockFiles.clear();
    mockFolders.clear();
    [DESKTOP, DOCS, WORK].forEach((folder) => mockFolders.add(folder));
    mockFiles.set(NOTES, Buffer.from("# notes"));
    mockFiles.set(`${WORK}/a.md`, Buffer.from("# a"));
    mockRenameResult.value = true;
    mockWriteFails.value = false;
    changes.length = 0;
    unsubscribe = subscribeFileChanges((change) => changes.push(change));
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
  });

  afterEach(() => {
    act(() => root.unmount());
    unsubscribe();
  });

  it("a write, or a file made, tells of the file", async () => {
    await actions.writeFile(`${DESKTOP}/new.txt`, Buffer.from("new"));
    await actions.createPath("copy.md", DESKTOP, Buffer.from("# notes"));

    expect(changes).toStrictEqual([
      { path: `${DESKTOP}/new.txt`, type: "changed" },
      { path: `${DESKTOP}/copy.md`, type: "changed" },
    ]);
  });

  it("a write that fails tells of nothing", async () => {
    mockWriteFails.value = true;

    await expect(
      actions.writeFile(`${DESKTOP}/new.txt`, Buffer.from("new"))
    ).rejects.toThrow("ENOSPC");

    expect(changes).toStrictEqual([]);
  });

  it("a rename tells of the move; one that ends as a copy, of the copy", async () => {
    await actions.rename(NOTES, `${DOCS}/renamed.md`);
    mockRenameResult.value = false;
    await actions.rename(`${DOCS}/renamed.md`, `${DOCS}/other.md`);

    expect(changes).toStrictEqual([
      { from: NOTES, to: `${DOCS}/renamed.md`, type: "moved" },
      { path: `${DOCS}/other.md`, type: "changed" },
    ]);
  });

  it("a delete tells of each file and folder deleted, unlink and rmdir of what they removed", async () => {
    await actions.deletePath(WORK);
    await actions.deletePath(`${DOCS}/missing.md`);
    await actions.unlink(NOTES);
    await actions.rmdir(DESKTOP);

    expect(changes).toStrictEqual([
      { path: `${WORK}/a.md`, type: "removed" },
      { path: WORK, type: "removed" },
      { path: NOTES, type: "removed" },
      { path: DESKTOP, type: "removed" },
    ]);
  });

  it("a folder told to look again tells of it, and of the file named", async () => {
    await actions.updateFolder(DOCS, "notes.md");
    await actions.updateFolder(DESKTOP, undefined, `${DOCS}/gone.md`);

    expect(changes).toStrictEqual([
      { folder: DOCS, newFile: "notes.md", oldFile: undefined, type: "folder" },
      {
        folder: DESKTOP,
        newFile: undefined,
        oldFile: `${DOCS}/gone.md`,
        type: "folder",
      },
    ]);
  });
});
