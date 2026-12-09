import { join } from "path";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as TransferDialog from "components/system/Dialogs/Transfer/useTransferDialog";
import type * as FileManagerFunctions from "components/system/Files/FileManager/functions";
import type * as FileSystemCore from "contexts/fileSystem/core";
import type * as AsyncFs from "contexts/fileSystem/useAsyncFs";
import useFileSystemContextState from "contexts/fileSystem/useFileSystemContextState";
import type * as ProcessContext from "contexts/process";
import type * as FileOrigins from "utils/apps/fileOrigins";


const mockFiles = new Map<string, Buffer>();
const mockMove = jest.fn<Promise<void>, [string, string]>();
const mockCopy = jest.fn<Promise<void>, [string, string]>();
const mockRemove = jest.fn<Promise<void>, [string]>();
const mockRenameResult: { value: boolean } = { value: true };

jest.mock<Partial<typeof AsyncFs>>("contexts/fileSystem/useAsyncFs", () => ({
  __esModule: true,
  default: () => ({
    exists: (path: string) => Promise.resolve(mockFiles.has(path)),
    lstat: jest.fn(),
    mkdir: () => Promise.resolve(true),
    readdir: () => Promise.resolve([]),
    readFile: (path: string) => {
      const data = mockFiles.get(path);

      return data ? Promise.resolve(data) : Promise.reject(new Error(path));
    },
    rename: (oldPath: string, newPath: string) => {
      const data = mockFiles.get(oldPath);

      if (mockRenameResult.value && data) {
        mockFiles.delete(oldPath);
        mockFiles.set(newPath, data);
      }

      return Promise.resolve(mockRenameResult.value);
    },
    rmdir: () => Promise.resolve(true),
    stat: jest.fn(),
    unlink: (path: string) => Promise.resolve(mockFiles.delete(path)),
    writeFile: (path: string, data: Buffer | string) => {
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
jest.mock<typeof FileOrigins>("utils/apps/fileOrigins", () => ({
  ...jest.requireActual<typeof FileOrigins>("utils/apps/fileOrigins"),
  copyFileOrigins: (from: string, to: string) => mockCopy(from, to),
  moveFileOrigins: (from: string, to: string) => mockMove(from, to),
  removeFileOrigins: (path: string) => mockRemove(path),
}));

type Actions = ReturnType<typeof useFileSystemContextState>["actions"];

const DOCS = "/Users/Public/Documents";
const NOTES = `${DOCS}/notes.md`;

describe("the OS's file operations keep which app made which file", () => {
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
    mockFiles.set(NOTES, Buffer.from("# notes"));
    mockRenameResult.value = true;
    [mockMove, mockCopy, mockRemove].forEach((spy) => {
      spy.mockReset();
      spy.mockResolvedValue(undefined);
    });
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Probe />));
  });

  afterEach(() => {
    act(() => root.unmount());
    jest.restoreAllMocks();
  });

  it("a rename takes the origin along", async () => {
    await expect(actions.rename(NOTES, `${DOCS}/renamed.md`)).resolves.toBe(
      true
    );

    expect(mockMove.mock.calls).toStrictEqual([[NOTES, `${DOCS}/renamed.md`]]);
    expect(mockCopy).not.toHaveBeenCalled();
  });

  it("a rename that ends as a copy (a file system that cannot rename) copies it", async () => {
    mockRenameResult.value = false;

    await expect(actions.rename(NOTES, `${DOCS}/other.md`)).resolves.toBe(
      false
    );

    expect(mockCopy.mock.calls).toStrictEqual([[NOTES, `${DOCS}/other.md`]]);
    expect(mockMove).not.toHaveBeenCalled();
  });

  it("a move into another folder (a cut and paste, a drag) takes it along", async () => {
    await expect(
      actions.createPath(NOTES, "/Users/Public/Desktop")
    ).resolves.toBe("notes.md");

    expect(mockMove.mock.calls).toStrictEqual([
      [NOTES, "/Users/Public/Desktop/notes.md"],
    ]);
  });

  it("a copy written from the buffer the OS read keeps the origin", async () => {
    const data = await actions.readFile(NOTES);

    await expect(
      actions.createPath("notes.md", "/Users/Public/Desktop", data)
    ).resolves.toBe("notes.md");

    expect(mockCopy.mock.calls).toStrictEqual([
      [NOTES, join("/Users/Public/Desktop", "notes.md")],
    ]);
  });

  it("a new file from other bytes gets nothing", async () => {
    await actions.createPath(
      "fresh.md",
      "/Users/Public/Desktop",
      Buffer.from("# notes")
    );

    expect(mockCopy).not.toHaveBeenCalled();
  });

  it("a delete drops the origin, and only a delete that happened", async () => {
    await expect(actions.deletePath(NOTES)).resolves.toBe(true);
    await expect(actions.deletePath(`${DOCS}/missing.md`)).resolves.toBe(false);

    expect(mockRemove.mock.calls).toStrictEqual([[NOTES]]);
  });

  it("a failure to update the map never fails the file operation", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {
      // empty
    });

    mockMove.mockRejectedValue(new Error("map unavailable"));
    mockCopy.mockRejectedValue(new Error("map unavailable"));

    const data = await actions.readFile(NOTES);

    await expect(actions.createPath("copy.md", DOCS, data)).resolves.toBe(
      "copy.md"
    );
    await expect(actions.rename(NOTES, `${DOCS}/moved.md`)).resolves.toBe(true);

    expect(logged).toHaveBeenCalledTimes(2);
  });
});
