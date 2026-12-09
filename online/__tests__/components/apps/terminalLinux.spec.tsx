import { act, type RefObject, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { type CommandInterpreter } from "components/apps/Terminal/types";
import useCommandInterpreter from "components/apps/Terminal/useCommandInterpreter";
import {
  LINUX_ADDRESS,
  LINUX_ITEM,
  linuxBootingText,
  linuxDownloadingText,
} from "components/apps/V86/config";
import { DEFAULT_FOLDER } from "components/apps/V86/library";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import defaultTheme from "styles/defaultTheme";
import { recordUploaded, resetSyncRecords } from "utils/apps/fileSync";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { getSettings, loadSettings, resetSettings } from "utils/settings";


const CHOSEN_FOLDER = "/Users/Public/Documents/VMs";
const mockFolders = new Map<string, string[]>();
const mockMkdirRecursive = jest.fn<Promise<void>, [string]>(() =>
  Promise.resolve()
);
const mockOpen = jest.fn<void, [string, Record<string, unknown>]>();
const mockUpdateRecentFiles = jest.fn<void, [string, string]>();

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      createPath: jest.fn(() => Promise.resolve("x")),
      exists: () => Promise.resolve(false),
      mkdirRecursive: (path: string) => mockMkdirRecursive(path),
      readdir: (folder: string) =>
        Promise.resolve(mockFolders.get(folder) ?? []),
      readFile: () => Promise.reject(new Error("ENOENT")),
      updateFolder: jest.fn(),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
  useFs: () => ({}) as ReturnType<typeof FileSystemContext.useFs>,
  useRootFs: () => ({}) as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcessesActions: () =>
    ({
      closeWithTransition: jest.fn(),
      open: (id: string, processArguments: Record<string, unknown>) =>
        mockOpen(id, processArguments),
      title: jest.fn(),
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({
      setIconPositions: jest.fn(),
      updateRecentFiles: (path: string, pid: string) =>
        mockUpdateRecentFiles(path, pid),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));

let root: Root;
const held: { interpreter?: RefObject<CommandInterpreter> } = {};

const Host: FC<{
  onReady: (interpreter: RefObject<CommandInterpreter>) => void;
}> = ({ onReady }) => {
  const interpreter = useCommandInterpreter("Terminal", { current: "/" });

  useEffect(() => onReady(interpreter), [interpreter, onReady]);

  return <i hidden />;
};

const run = async (command: string): Promise<string[]> => {
  const lines: string[] = [];

  const runCommand = held.interpreter?.current as unknown as (
    text: string,
    printLn: (line: string) => void,
    print: (text: string) => void
  ) => Promise<string>;

  await act(async () => {
    await runCommand(command, (line) => lines.push(line), jest.fn());
  });

  return lines;
};

const holdLinux = async (folder: string): Promise<string> => {
  const path = `${folder}/Linux.bin`;

  mockFolders.set(folder, ["FreeDOS.iso", "Linux.bin"]);
  await recordUploaded({
    address: LINUX_ADDRESS,
    blake3: "ab".repeat(32),
    contentType: "application/octet-stream",
    mtimeMs: 1000,
    name: "Linux.bin",
    path,
    size: 6,
    uploadedAt: 1000,
  });

  return path;
};

describe("the Terminal's linux command", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;

    const container = document.createElement("div");

    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Host
            onReady={(interpreter) => {
              held.interpreter = interpreter;
            }}
          />
        </ThemeProvider>
      )
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockFolders.clear();
    resetSyncRecords();
    loadSettings({ connections: "autonomi" });
  });

  afterEach(() => {
    resetSettings();
  });

  afterAll(() => {
    act(() => root.unmount());
  });

  it("boots the copy of Linux the disk-image folder holds (the default folder while none is chosen), says so, and notes it among the recent files", async () => {
    const path = await holdLinux(DEFAULT_FOLDER);

    await expect(run("linux")).resolves.toStrictEqual([linuxBootingText(path)]);
    expect(mockOpen.mock.calls).toStrictEqual([["V86", { url: path }]]);
    expect(mockUpdateRecentFiles.mock.calls).toStrictEqual([[path, "V86"]]);
    expect(mockMkdirRecursive).not.toHaveBeenCalled();
    expect(getSettings().v86Folder).toBe("");
  });

  it("looks in the folder the user chose, not the default one", async () => {
    loadSettings({ connections: "autonomi", v86Folder: CHOSEN_FOLDER });
    await holdLinux(DEFAULT_FOLDER);

    const path = await holdLinux(CHOSEN_FOLDER);

    await expect(run("linux")).resolves.toStrictEqual([linuxBootingText(path)]);
    expect(mockOpen.mock.calls).toStrictEqual([["V86", { url: path }]]);
  });

  it("knows the copy by the OS's record of its address, not by its name: a Linux.bin of another origin is not it", async () => {
    mockFolders.set(DEFAULT_FOLDER, ["Linux.bin"]);

    await expect(run("linux")).resolves.toStrictEqual([
      linuxDownloadingText(DEFAULT_FOLDER),
    ]);
    expect(mockOpen.mock.calls).toStrictEqual([
      ["V86", { libraryItem: LINUX_ITEM }],
    ]);
  });

  it("with no copy and no folder chosen: chooses the default folder, says that Virtual x86 downloads Linux into it, and opens Virtual x86 on its library with the Linux to boot", async () => {
    await expect(run("linux")).resolves.toStrictEqual([
      linuxDownloadingText(DEFAULT_FOLDER),
    ]);
    expect(mockMkdirRecursive.mock.calls).toStrictEqual([[DEFAULT_FOLDER]]);
    expect(getSettings().v86Folder).toBe(DEFAULT_FOLDER);
    expect(mockOpen.mock.calls).toStrictEqual([
      ["V86", { libraryItem: LINUX_ITEM }],
    ]);
    expect(mockUpdateRecentFiles).not.toHaveBeenCalled();
  });

  it("with no copy in the folder the user chose: keeps that folder, and names it", async () => {
    loadSettings({ connections: "autonomi", v86Folder: CHOSEN_FOLDER });

    await expect(run("linux")).resolves.toStrictEqual([
      linuxDownloadingText(CHOSEN_FOLDER),
    ]);
    expect(mockMkdirRecursive).not.toHaveBeenCalled();
    expect(getSettings().v86Folder).toBe(CHOSEN_FOLDER);
    expect(mockOpen.mock.calls).toStrictEqual([
      ["V86", { libraryItem: LINUX_ITEM }],
    ]);
  });

  it("wsl is the same command", async () => {
    const path = await holdLinux(DEFAULT_FOLDER);

    await expect(run("wsl")).resolves.toStrictEqual([linuxBootingText(path)]);
    expect(mockOpen.mock.calls).toStrictEqual([["V86", { url: path }]]);
  });

  it("under Connections none with no copy, says that the Autonomi network is off and opens nothing; the copy boots all the same", async () => {
    loadSettings({ connections: "none" });

    await expect(run("linux")).resolves.toStrictEqual([AUTONOMI_OFF_TEXT]);
    expect(mockOpen).not.toHaveBeenCalled();
    expect(getSettings().v86Folder).toBe("");

    const path = await holdLinux(DEFAULT_FOLDER);

    await expect(run("linux")).resolves.toStrictEqual([linuxBootingText(path)]);
    expect(mockOpen.mock.calls).toStrictEqual([["V86", { url: path }]]);
  });
});
