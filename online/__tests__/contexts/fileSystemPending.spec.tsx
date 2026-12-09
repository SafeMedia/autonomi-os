import { basename, dirname } from "path";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as TransferDialog from "components/system/Dialogs/Transfer/useTransferDialog";
import type * as FileManagerFunctions from "components/system/Files/FileManager/functions";
import type * as FileSystemCore from "contexts/fileSystem/core";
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
const mockNotes: string[] = [];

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
  notePathChanged: (path: string) => {
    mockNotes.push(`changed ${path}`);
  },
  notePathMoved: (from: string, to: string) => {
    mockNotes.push(`moved ${from} -> ${to}`);
  },
  notePathRemoved: (path: string) => {
    mockNotes.push(`removed ${path}`);
  },
}));

type Actions = ReturnType<typeof useFileSystemContextState>["actions"];

describe("the OS's file operations tell the list of files to update", () => {
  let root: Root;
  let actions: Actions;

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
    mockNotes.length = 0;
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it("a write tells of the file written", async () => {
    await expect(
      actions.writeFile(`${DESKTOP}/new.txt`, Buffer.from("new"))
    ).resolves.toBe(true);

    expect(mockNotes).toStrictEqual([`changed ${DESKTOP}/new.txt`]);
  });

  it("a write that fails tells of nothing", async () => {
    mockWriteFails.value = true;

    await expect(
      actions.writeFile(`${DESKTOP}/new.txt`, Buffer.from("new"))
    ).rejects.toThrow("ENOSPC");

    expect(mockNotes).toStrictEqual([]);
  });

  it("a file made with createPath (a save, a paste of a copy) tells of the file made", async () => {
    await expect(
      actions.createPath("copy.md", DESKTOP, Buffer.from("# notes"))
    ).resolves.toBe("copy.md");

    expect(mockNotes).toStrictEqual([`changed ${DESKTOP}/copy.md`]);
  });

  it("a rename or a move tells of the move, a folder's too", async () => {
    await actions.rename(NOTES, `${DOCS}/renamed.md`);
    await actions.createPath(WORK, DESKTOP);

    expect(mockNotes).toStrictEqual([
      `moved ${NOTES} -> ${DOCS}/renamed.md`,
      `moved ${WORK} -> ${DESKTOP}/Work`,
    ]);
  });

  it("a rename that ends as a copy tells of the copy alone: the file is still where it was", async () => {
    mockRenameResult.value = false;

    await actions.rename(NOTES, `${DOCS}/other.md`);

    expect(mockNotes).toStrictEqual([`changed ${DOCS}/other.md`]);
  });

  it("a delete tells of each file and folder deleted, and of nothing not deleted", async () => {
    await expect(actions.deletePath(WORK)).resolves.toBe(true);
    await expect(actions.deletePath(`${DOCS}/missing.md`)).resolves.toBe(false);

    expect(mockNotes).toStrictEqual([
      `removed ${WORK}/a.md`,
      `removed ${WORK}`,
    ]);
  });

  it("unlink and rmdir tell of what they removed", async () => {
    await actions.unlink(NOTES);
    await actions.unlink(`${DOCS}/missing.md`);
    await actions.rmdir(DESKTOP);

    expect(mockNotes).toStrictEqual([`removed ${NOTES}`, `removed ${DESKTOP}`]);
  });
});
