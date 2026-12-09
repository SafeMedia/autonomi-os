import { blake3 } from "@noble/hashes/blake3";
import { bytesToHex } from "@noble/hashes/utils";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  DOWNLOAD_FILE_LABEL,
  UPLOAD_FILE_LABEL,
} from "components/apps/AutonomiDownload/constants";
import { takeFilesToChoose } from "components/apps/FilesToUpdate/filesToChoose";
import type * as TransferModule from "components/system/Dialogs/Transfer/useTransferDialog";
import {
  COPY_REFUSED_TEXT,
  copyUploadedAddress,
  DOWNLOAD_CANCELLED_TEXT,
  DOWNLOADING_TEXT,
  NO_RECORD_TEXT,
  NOT_ONE_FILE_TEXT,
  NOT_VALID_TEXT,
  PRIVATE_FILE_TEXT,
  REFUSED_ACTIVE_TEXT,
  REFUSED_ANT_TEXT,
  resetAntReads,
  SAVED_ANT_TEXT,
} from "components/system/Files/FileEntry/autonomiFileActions";
import useFileContextMenu from "components/system/Files/FileEntry/useFileContextMenu";
import { ADD_DESKTOP_ICON_LABEL } from "components/system/Files/FileManager/desktopIcons";
import { type FileStat } from "components/system/Files/FileManager/functions";
import {
  type FileActions,
  type FolderActions,
} from "components/system/Files/FileManager/useFolder";
import useFolderContextMenu from "components/system/Files/FileManager/useFolderContextMenu";
import { endNotice, getNotices } from "components/system/Notices/functions";
import type * as FileSystemContext from "contexts/fileSystem";
import { noteFileChange } from "contexts/fileSystem/fileChanges";
import type * as MenuContext from "contexts/menu";
import {
  type MenuItem,
  type MenuState,
} from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as UseWebGPUCheckModule from "hooks/useWebGPUCheck";
import type * as UseWindowAIModule from "hooks/useWindowAI";
import {
  decodeDataMap,
  decodeManifest,
  encodeDataMap,
  encodeManifest,
  MAX_MANIFEST_BYTES,
  singleFileManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import type * as FileOrigins from "utils/apps/fileOrigins";
import {
  AUTONOMI_SYNC_RECORDS,
  loadSyncRecords,
  recordUploaded,
  removeSyncRecord,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
  syncRecordOf,
} from "utils/apps/fileSync";
import { type SyncState } from "utils/apps/fileSyncState";
import { uploadedFileOfSource } from "utils/apps/uploadedFile";
import {
  AUTONOMI_ICON,
  DESKTOP_PATH,
  FOLDER_ICON,
  START_MENU_PATH,
} from "utils/constants";


const DOCUMENTS = "/Users/Public/Documents";
const REPORT = `${DOCUMENTS}/report.pdf`;
const PHOTO_ANT = `${DESKTOP_PATH}/holiday.jpg.ant`;
const ADDRESS = "ab".repeat(32);
const DATA_MAP = encodeDataMap({
  chunks: Uint8Array.from({ length: 68 }, (_, index) => index),
  kind: "embedded",
});
const DATA_MAP_TEXT = Buffer.from(DATA_MAP).toString("base64");

const privateAnt = (name: string, size = 3): Uint8Array =>
  encodeManifest({
    entries: [{ path: name, size, source: decodeDataMap(DATA_MAP) }],
  });

const mockOpen = jest.fn();
const mockFiles = new Map<string, Uint8Array>();
const mockReadFile = jest.fn((path: string) =>
  Promise.resolve(Buffer.from(mockFiles.get(path) ?? new Uint8Array()))
);
const mockWriteText = jest.fn((_text: string) => Promise.resolve());
const mockCreatePath = jest.fn(
  (name: string, _directory: string, _buffer?: Buffer) => Promise.resolve(name)
);
const mockFolders = new Map<string, string[]>();
const mockExists = jest.fn((path: string) =>
  Promise.resolve(mockFiles.has(path) || mockFolders.has(path))
);
const mockReaddir = jest.fn((path: string) => {
  const names = mockFolders.get(path);

  return names
    ? Promise.resolve([...names])
    : Promise.reject(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
});
const MOCK_WRITTEN_AT = 5000;
const mockStat = jest.fn((path: string) =>
  Promise.resolve({
    isDirectory: () => mockFolders.has(path),
    mtimeMs: MOCK_WRITTEN_AT,
    size: mockFiles.get(path)?.length ?? -1,
  })
);
const mockMappedFolder = { ignoresNoOverwrite: false };
const mockWriteFile = jest.fn(
  (path: string, data: Buffer | string, overwrite = false) => {
    if (
      mockFiles.has(path) &&
      !overwrite &&
      !mockMappedFolder.ignoresNoOverwrite
    ) {
      return Promise.reject(
        Object.assign(new Error("EEXIST"), { code: "EEXIST" })
      );
    }

    mockFiles.set(path, Buffer.from(data));

    return Promise.resolve(true);
  }
);
const mockUpdateFolder = jest.fn((_folder: string, _newFile?: string) =>
  Promise.resolve()
);
const mockDownloads: {
  file: AutonomiSource.AutonomiFileRef;
  reject: (error: Error) => void;
  resolve: (bytes: Uint8Array) => void;
}[] = [];
const mockDownloadFromAutonomi = jest.fn(
  (
    file: AutonomiSource.AutonomiFileRef,
    { signal }: AutonomiSource.AutonomiDownloadOptions = {}
  ) =>
    new Promise<Uint8Array>((resolve, reject) => {
      mockDownloads.push({ file, reject, resolve });
      signal?.addEventListener(
        "abort",
        () =>
          reject(
            Object.assign(new Error("The download was cancelled"), {
              name: "AbortError",
            })
          ),
        { once: true }
      );
    })
);
let mockMadeBy: FileOrigins.OnlineImagesBlock | undefined;
const mockBlockFor = jest.fn((_path: string) => Promise.resolve(mockMadeBy));
let mockMounts: Record<string, { getName: () => string }>;
let mockGetItems: ((event?: unknown) => MenuItem[]) | undefined;
let mockMenuState: MenuState;
const mockSetMenu = jest.fn((next: React.SetStateAction<MenuState>) => {
  mockMenuState = typeof next === "function" ? next(mockMenuState) : next;
});

jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenuActions: () =>
    ({
      contextMenu: (getItems: (event?: unknown) => MenuItem[]) => {
        mockGetItems = getItems;

        return { onContextMenuCapture: jest.fn() };
      },
      setMenu: mockSetMenu,
    }) as unknown as ReturnType<typeof MenuContext.useMenuActions>,
}));
const mockFsActions = {
  addFsWatcher: jest.fn(),
  copyEntries: jest.fn(),
  createPath: mockCreatePath,
  exists: mockExists,
  lstat: jest.fn(),
  mapFs: jest.fn(),
  moveEntries: jest.fn(),
  readdir: mockReaddir,
  readFile: mockReadFile,
  removeFsWatcher: jest.fn(),
  stat: mockStat,
  unMapFs: jest.fn(),
  updateFolder: mockUpdateFolder,
  writeFile: mockWriteFile,
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFsActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  usePasteList: () => ({}),
  useRootFs: () =>
    ({
      mntMap: mockMounts,
      mountList: Object.keys(mockMounts),
    }) as unknown as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcessesActions: () =>
    ({
      close: jest.fn(),
      minimize: jest.fn(),
      open: mockOpen,
      url: jest.fn(),
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useAiEnabled: () => false,
  useCloseEffect: () => "",
  useIconPositions: () => ({}),
  useSessionActions: () =>
    ({
      setCloseEffect: jest.fn(),
      setCursor: jest.fn(),
      setForegroundId: jest.fn(),
      setIconPositions: jest.fn(),
      setWallpaper: jest.fn(),
      updateRecentFiles: jest.fn(),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useSortOrder: () =>
    [] as unknown as ReturnType<typeof SessionContext.useSortOrder>,
  useWallpaperImage: () => "",
}));
jest.mock<Partial<typeof TransferModule>>(
  "components/system/Dialogs/Transfer/useTransferDialog",
  () => ({
    __esModule: true,
    default: () => ({ openTransferDialog: jest.fn() }),
  })
);
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: AutonomiSource.AutonomiDownloadOptions
  ) => mockDownloadFromAutonomi(file, options),
}));
jest.mock<Partial<typeof FileOrigins>>("utils/apps/fileOrigins", () => ({
  ...jest.requireActual<typeof FileOrigins>("utils/apps/fileOrigins"),
  onlineImagesBlockFor: (path: string) => mockBlockFor(path),
}));
jest.mock<Partial<typeof UseWindowAIModule>>("hooks/useWindowAI", () => ({
  useShowAI: () => false,
  useWindowAI: () => "unavailable",
}));
jest.mock<Partial<typeof UseWebGPUCheckModule>>("hooks/useWebGPUCheck", () => ({
  useWebGPUCheck: () => false,
}));

let container: HTMLDivElement;
let root: Root;

const mount = (element: React.JSX.Element): void => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(element));
};

const folderActions = {
  addToFolder: jest.fn(),
  newPath: jest.fn(),
  pasteToFolder: jest.fn(),
  resetFiles: jest.fn(),
  sortByOrder: [["name", true], jest.fn()],
} as unknown as FolderActions;
const fileActions = {
  archiveFiles: jest.fn(),
  deleteLocalPath: jest.fn(),
  downloadFiles: jest.fn(),
  extractFiles: jest.fn(),
  newShortcut: jest.fn(),
  renameFile: jest.fn(),
} as unknown as FileActions;
const statsOf = (directory = false, size = 10): FileStat =>
  ({ isDirectory: () => directory, size }) as FileStat;

const FolderMenu: FC<{ isDesktop?: boolean; ready?: boolean; url: string }> = ({
  isDesktop,
  ready,
  url,
}) => {
  useFolderContextMenu(url, folderActions, isDesktop, false, ready);

  return <span hidden />;
};

type FileMenuProps = {
  directory?: boolean;
  focused?: string[];
  path: string;
  pid?: string;
  readOnly?: boolean;
  size?: number;
  syncState?: SyncState;
};

const NONE_FOCUSED: string[] = [];

const FileMenu: FC<FileMenuProps> = ({
  directory,
  focused = NONE_FOCUSED,
  path,
  pid = "",
  readOnly,
  size,
  syncState,
}) => {
  useFileContextMenu(
    path,
    pid,
    path,
    jest.fn(),
    fileActions,
    { blurEntry: jest.fn(), focusEntry: jest.fn() },
    focused,
    statsOf(directory, size),
    undefined,
    readOnly,
    syncState
  );

  return <span hidden />;
};

const openMenu = (): MenuItem[] => {
  const items =
    mockGetItems?.({
      nativeEvent: {
        offsetX: 0,
        offsetY: 0,
        target: document.createElement("div"),
      },
    }) ?? [];

  mockMenuState = { items };

  return items;
};

const autonomiItem = (items: MenuItem[]): MenuItem | undefined =>
  items.find(({ label }) => label === "Autonomi");

const labels = (items: MenuItem[] = []): (string | undefined)[] =>
  items.map(({ label, seperator }) => (seperator ? "-" : label));

const shownAutonomiLabels = (): (string | undefined)[] =>
  labels(autonomiItem(mockMenuState.items ?? [])?.menu);

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const pick = async (items: MenuItem[], label: string): Promise<void> => {
  const item = autonomiItem(items)?.menu?.find(
    (entry) => entry.label === label
  );

  if (!item?.action) throw new Error(`No Autonomi > ${label}`);

  act(() => {
    item.action?.();
  });
  await settle();
};

const shortcut = (pid: string, icon: string): Uint8Array =>
  Buffer.from(`[InternetShortcut]\nBaseURL=${pid}\nIconFile=${icon}\n`);

const addIconItem = (items: MenuItem[]): MenuItem | undefined =>
  items.find(({ label }) => label === ADD_DESKTOP_ICON_LABEL);

const startMenu = (): void => {
  mockFolders.set(START_MENU_PATH, [
    "Terminal.url",
    "Games",
    "App Store.url",
    "notes.txt",
  ]);
  mockFolders.set(`${START_MENU_PATH}/Games`, ["Doom.url"]);
  mockFiles.set(
    `${START_MENU_PATH}/App Store.url`,
    shortcut("AppStore", "/System/Icons/wapm.webp")
  );
  mockFiles.set(
    `${START_MENU_PATH}/Terminal.url`,
    shortcut("Terminal", "/System/Icons/xterm.webp")
  );
  mockFiles.set(
    `${START_MENU_PATH}/Games/Doom.url`,
    shortcut("DOOM", "/System/Icons/doom.webp")
  );
};

describe("the context menus' Autonomi items", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockMounts = {};
    mockMadeBy = undefined;
    mockMenuState = {};
    mockMappedFolder.ignoresNoOverwrite = false;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: mockWriteText },
    });
  });

  afterEach(async () => {
    act(() => root.unmount());
    container.remove();
    mockGetItems = undefined;
    mockDownloads
      .splice(0)
      .forEach(({ reject }) => reject(new Error("The test is over")));
    await settle();
    mockFiles.clear();
    mockFolders.clear();
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
    resetSyncRecords();
    resetAntReads();
    jest.clearAllMocks();
  });

  describe("of a folder", () => {
    it("is Autonomi, after New, with the Autonomi mark", () => {
      mount(<FolderMenu url={DOCUMENTS} />);

      const items = labels(openMenu());

      expect(items[items.indexOf("New") + 1]).toBe("Autonomi");
      expect(autonomiItem(openMenu())?.icon).toBe(AUTONOMI_ICON);
    });

    it("holds Upload File, which opens the Add files to Autonomi window for the folder, and Download File", async () => {
      mount(<FolderMenu url={DOCUMENTS} />);

      const items = openMenu();

      expect(labels(autonomiItem(items)?.menu)).toStrictEqual([
        UPLOAD_FILE_LABEL,
        DOWNLOAD_FILE_LABEL,
      ]);
      expect(autonomiItem(items)?.menu?.map(({ icon }) => icon)).toStrictEqual([
        "/System/Icons/autonomi_add_file.webp",
        "/System/Icons/autonomi_download.webp",
      ]);

      await pick(items, UPLOAD_FILE_LABEL);

      expect(mockOpen).toHaveBeenCalledWith("AutonomiAddFile", {
        autonomiFolder: DOCUMENTS,
      });
    });

    it("has Download File open the Download from Autonomi window for the folder, where it saves", async () => {
      mount(<FolderMenu url={DOCUMENTS} />);
      await pick(openMenu(), DOWNLOAD_FILE_LABEL);

      expect(mockOpen).toHaveBeenCalledWith("AutonomiDownload", {
        autonomiFolder: DOCUMENTS,
      });
    });

    it("is on the desktop's menu, for the desktop", async () => {
      mount(<FolderMenu url={DESKTOP_PATH} isDesktop />);
      await pick(openMenu(), UPLOAD_FILE_LABEL);

      expect(mockOpen).toHaveBeenCalledWith("AutonomiAddFile", {
        autonomiFolder: DESKTOP_PATH,
      });
    });

    it("is not in a folder the OS cannot change, a .zip opened as one", () => {
      mount(<FolderMenu url={`${DOCUMENTS}/photos.zip`} />);

      expect(autonomiItem(openMenu())).toBeUndefined();
    });

    it.each([
      "/Users/Public/AppData",
      "/Users/Public/AppData/Ant",
      "/AppData",
      "/AppData/demo-app",
    ])("is not in %s, data the OS keeps for itself", (url) => {
      mount(<FolderMenu url={url} />);

      const items = labels(openMenu());

      expect(items).not.toContain("Autonomi");
      expect(items).toContain("New");
    });
  });

  describe("of a file", () => {
    it("is not of the OS's own record of its uploads, which holds private files' keys", () => {
      mount(<FileMenu path={AUTONOMI_SYNC_RECORDS} pid="MonacoEditor" />);

      expect(labels(openMenu())).not.toContain("Autonomi");
    });

    it("is Autonomi, after Download, with the Autonomi mark", () => {
      mount(<FileMenu path={REPORT} pid="PDF" />);

      const items = labels(openMenu());

      expect(items[items.indexOf("Download") + 1]).toBe("Autonomi");
      expect(autonomiItem(openMenu())?.icon).toBe(AUTONOMI_ICON);
    });

    it("holds Upload File, which opens the Add files to Autonomi window with the file chosen", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" />);

      const items = openMenu();

      expect(labels(autonomiItem(items)?.menu)).toStrictEqual([
        "Upload File",
        "-",
        "Scan with AutoScan",
      ]);

      await pick(items, "Upload File");

      expect(mockOpen).toHaveBeenCalledWith("AutonomiAddFile", {
        url: REPORT,
      });
    });

    it.each([
      [
        "a folder",
        { directory: true, path: `${DOCUMENTS}/Photos`, pid: "FileExplorer" },
      ],
      ["a shortcut", { path: `${DESKTOP_PATH}/Notes.url`, pid: "Marked" }],
      [
        "one of several files chosen",
        { focused: ["report.pdf", "other.pdf"], path: REPORT, pid: "PDF" },
      ],
      [
        "a file the menu cannot change",
        { path: REPORT, pid: "PDF", readOnly: true },
      ],
    ] as [string, FileMenuProps][])(
      "is not offered for %s",
      (_label, props) => {
        mount(<FileMenu {...props} />);

        expect(autonomiItem(openMenu())).toBeUndefined();
      }
    );

    it.each([
      [
        "Ant's index of the user's files",
        "/Users/Public/AppData/Ant/index.sqlite",
      ],
      ["an Autonomi file kept there", "/Users/Public/AppData/Ant/backup.ant"],
      ["an app's own data", "/AppData/demo-app/notes.json"],
    ])("is not offered for %s, which is never uploaded", (_label, path) => {
      mount(<FileMenu path={path} pid="DBViewer" />);

      const items = labels(openMenu());

      expect(items).not.toContain("Autonomi");
      expect(items).toContain("Download");
    });

    it("is not offered for a file of AppData whatever its sync state", () => {
      mount(
        <FileMenu
          path="/Users/Public/AppData/Ant/index.sqlite"
          pid="DBViewer"
          syncState="notUploaded"
        />
      );

      expect(autonomiItem(openMenu())).toBeUndefined();
    });

    it("is not offered for a file of a .zip opened as a folder", () => {
      mockMounts = {
        [`${DOCUMENTS}/photos.zip`]: { getName: () => "ZipFS" },
      };
      mount(<FileMenu path={`${DOCUMENTS}/photos.zip/a.jpg`} pid="Photos" />);

      expect(autonomiItem(openMenu())).toBeUndefined();
    });
  });

  describe("of an Autonomi file", () => {
    it("holds Copy address and Download a copy, not Upload File", () => {
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);

      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Copy address",
        "Download a copy",
      ]);
    });

    it("copies the address of the file it stands for", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 1, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      expect(mockReadFile).toHaveBeenCalledWith(PHOTO_ANT);
      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(getNotices()).toStrictEqual([]);
    });

    it("says in a notice why there is no address to copy", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [
            { path: "a", source: { address: ADDRESS, kind: "public" } },
            { path: "b", source: { address: ADDRESS, kind: "public" } },
          ],
        })
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      expect(mockWriteText).not.toHaveBeenCalled();
      expect(getNotices()).toMatchObject([
        { text: NOT_ONE_FILE_TEXT, title: "holiday.jpg" },
      ]);
    });

    it("says in a notice that a file that is not one is not a valid Autonomi file", async () => {
      mockFiles.set(PHOTO_ANT, Buffer.from("not a manifest"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      expect(getNotices()).toMatchObject([{ text: NOT_VALID_TEXT }]);
    });

    it("downloads a copy of its file and saves it beside it, under its name", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(mockDownloadFromAutonomi.mock.calls[0][0]).toBe(ADDRESS);
      expect(mockWriteFile).toHaveBeenCalledWith(
        `${DESKTOP_PATH}/holiday.jpg`,
        Buffer.from([1, 2, 3]),
        false
      );
      expect(mockUpdateFolder).toHaveBeenCalledWith(
        DESKTOP_PATH,
        "holiday.jpg"
      );
      expect(getNotices()).toMatchObject([
        { text: "Saved a copy beside it, as holiday.jpg." },
      ]);
    });

    it("gives the copy the sync record of the upload it is, before it is written, at its time once written", async () => {
      const recordWhenWritten: unknown[] = [];
      const startedAt = Date.now();

      mockWriteFile.mockImplementationOnce((path, data) => {
        recordWhenWritten.push(syncRecordOf(path)?.address);
        mockFiles.set(path, Buffer.from(data));

        return Promise.resolve(true);
      });
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(recordWhenWritten).toStrictEqual([ADDRESS]);
      expect(syncRecordOf(`${DESKTOP_PATH}/holiday.jpg`)).toStrictEqual({
        address: ADDRESS,
        blake3: bytesToHex(blake3(Uint8Array.of(1, 2, 3))),
        contentType: "image/jpeg",
        mtimeMs: MOCK_WRITTEN_AT,
        name: "holiday.jpg",
        path: `${DESKTOP_PATH}/holiday.jpg`,
        size: 3,
        uploadedAt: expect.any(Number) as number,
      });
      expect(
        syncRecordOf(`${DESKTOP_PATH}/holiday.jpg`)?.uploadedAt
      ).toBeGreaterThanOrEqual(startedAt);
    });

    it("leaves no sync record for a copy that was not written", async () => {
      mockWriteFile.mockResolvedValueOnce(false);
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(syncRecordOf(`${DESKTOP_PATH}/holiday.jpg`)).toBeUndefined();
      expect(getNotices()).toMatchObject([
        { text: "The copy could not be saved." },
      ]);
    });

    it("numbers the copy as the OS numbers copies when its name is taken", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mockFiles.set(`${DESKTOP_PATH}/holiday.jpg`, Buffer.from("mine"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(mockFiles.get(`${DESKTOP_PATH}/holiday (1).jpg`)).toStrictEqual(
        Buffer.from([1, 2, 3])
      );
      expect(getNotices()).toMatchObject([
        { text: "Saved a copy beside it, as holiday (1).jpg." },
      ]);
    });

    it("never writes over a file, even in a folder whose writes would (a mapped folder)", async () => {
      mockMappedFolder.ignoresNoOverwrite = true;
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mockFiles.set(`${DESKTOP_PATH}/holiday.jpg`, Buffer.from("mine"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(mockFiles.get(`${DESKTOP_PATH}/holiday.jpg`)).toStrictEqual(
        Buffer.from("mine")
      );
      expect(mockFiles.get(`${DESKTOP_PATH}/holiday (1).jpg`)).toStrictEqual(
        Buffer.from([1, 2, 3])
      );
    });

    it("names the copy by the last part of its file's path", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [
            {
              path: "photos/2024/beach.jpg",
              size: 3,
              source: { address: ADDRESS, kind: "public" },
            },
          ],
        })
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(mockFiles.get(`${DESKTOP_PATH}/beach.jpg`)).toStrictEqual(
        Buffer.from([1, 2, 3])
      );
      expect(getNotices()).toMatchObject([
        { text: "Saved a copy beside it, as beach.jpg." },
      ]);
    });

    it("names the copy by the Autonomi file's own name when its file has no path", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest({
          entries: [{ size: 3, source: { address: ADDRESS, kind: "public" } }],
        })
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(mockFiles.has(`${DESKTOP_PATH}/holiday.jpg`)).toBe(true);
    });

    it.each([
      ["a shortcut", "Bank.url", REFUSED_ACTIVE_TEXT],
      ["folder settings", "desktop.ini", REFUSED_ACTIVE_TEXT],
      ["another Autonomi file", "other.jpg.ant", REFUSED_ANT_TEXT],
    ])(
      "saves no copy named as %s, saying why, asking nothing of the network",
      async (_label, name, why) => {
        mockFiles.set(
          PHOTO_ANT,
          encodeManifest(singleFileManifest(name, 3, ADDRESS))
        );
        mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
        await pick(openMenu(), "Download a copy");

        expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
        expect(mockWriteFile).not.toHaveBeenCalled();
        expect(getNotices()).toMatchObject([{ text: why(name) }]);
      }
    );

    it("says in a notice that it is downloading, with Cancel, which stops it and saves nothing", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");

      expect(getNotices()).toMatchObject([
        {
          action: { label: "Cancel" },
          text: DOWNLOADING_TEXT,
          title: "holiday.jpg",
        },
      ]);

      act(() => {
        getNotices()[0].action?.onClick();
      });
      await settle();

      expect(getNotices()).toMatchObject([{ text: DOWNLOAD_CANCELLED_TEXT }]);
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("says why the download failed", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].reject(
          Object.assign(new Error("Not found on the Autonomi network"), {
            name: "AutonomiDownloadError",
            reason: "not-found",
          })
        );
      });
      await settle();

      expect(getNotices()).toMatchObject([
        { text: "Not found on the Autonomi network." },
      ]);
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("downloads nothing for an Autonomi file without one public file, and says why", async () => {
      mockFiles.set(PHOTO_ANT, Buffer.from("not a manifest"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");

      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
      expect(getNotices()).toMatchObject([{ text: NOT_VALID_TEXT }]);
    });

    it("keeps its notice, with Cancel, while it runs: no time ends it", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");

      expect(getNotices()).toMatchObject([
        {
          action: { label: "Cancel" },
          persistent: true,
          text: DOWNLOADING_TEXT,
        },
      ]);
    });

    it("starts no second download of a file while one runs, its notice closed or not, and brings the notice back", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => endNotice(getNotices()[0].id, "closed"));
      await pick(openMenu(), "Download a copy");

      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(1);
      expect(getNotices()).toMatchObject([
        { action: { label: "Cancel" }, text: DOWNLOADING_TEXT },
      ]);

      act(() => getNotices()[0].action?.onClick());
      await settle();

      expect(mockDownloads[0]).toBeDefined();
      expect(getNotices()).toMatchObject([{ text: DOWNLOAD_CANCELLED_TEXT }]);
    });

    it("downloads a file again once its last download has ended", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => mockDownloads[0].resolve(Uint8Array.of(1, 2, 3)));
      await settle();
      await pick(openMenu(), "Download a copy");

      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
      expect(getNotices()).toMatchObject([{ text: DOWNLOADING_TEXT }]);
    });

    it("downloads one copy of a file at a time", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      await pick(openMenu(), "Download a copy");

      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(1);
    });

    it("asks before downloading a copy of one an app without internet access made", async () => {
      mockMadeBy = { appName: "Notes" };
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");

      expect(mockBlockFor).toHaveBeenCalledWith(PHOTO_ANT);
      expect(getNotices()).toMatchObject([
        {
          action: { label: "Download" },
          text: "This Autonomi file was made by Notes. Downloading a copy asks the Autonomi network for the file it names.",
          title: "holiday.jpg",
        },
      ]);
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();

      act(() => {
        getNotices()[0].action?.onClick();
      });
      await settle();

      expect(mockDownloadFromAutonomi.mock.calls[0][0]).toBe(ADDRESS);
    });

    it("copies the address of one an app made without asking", async () => {
      mockMadeBy = { appName: "Notes" };
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 1, ADDRESS))
      );
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(getNotices()).toStrictEqual([]);
    });

    it("refuses an Autonomi file over 64 MiB by its size, unread, for both of its items", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 3, ADDRESS))
      );
      const tooLarge = {
        isDirectory: () => false,
        mtimeMs: MOCK_WRITTEN_AT,
        size: MAX_MANIFEST_BYTES + 1,
      };

      mockStat.mockResolvedValueOnce(tooLarge).mockResolvedValueOnce(tooLarge);
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      const afterCopy = getNotices().map(({ text }) => text);

      mockStat.mockResolvedValueOnce({
        isDirectory: () => false,
        mtimeMs: MOCK_WRITTEN_AT,
        size: MAX_MANIFEST_BYTES + 1,
      });
      await pick(openMenu(), "Download a copy");

      expect(afterCopy).toStrictEqual([NOT_VALID_TEXT]);
      expect(getNotices()).toMatchObject([{ text: NOT_VALID_TEXT }]);
      expect(mockReadFile).not.toHaveBeenCalled();
      expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    });

    it("says in a notice when copying is refused", async () => {
      mockFiles.set(
        PHOTO_ANT,
        encodeManifest(singleFileManifest("holiday.jpg", 1, ADDRESS))
      );
      mockWriteText.mockRejectedValueOnce(new Error("NotAllowedError"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      expect(getNotices()).toMatchObject([{ text: COPY_REFUSED_TEXT }]);
    });

    it("of a private file, says Private file in place of Copy address once it has read it, the menu still on show, and keeps that for the next time", async () => {
      mockFiles.set(PHOTO_ANT, privateAnt("holiday.jpg"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);

      const first = labels(autonomiItem(openMenu())?.menu);

      await settle();

      expect(first).toStrictEqual(["Copy address", "Download a copy"]);
      expect(shownAutonomiLabels()).toStrictEqual([
        "Private file",
        "Download a copy",
      ]);
      expect(autonomiItem(mockMenuState.items ?? [])?.menu?.[0]).toStrictEqual({
        disabled: true,
        label: "Private file",
      });
      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Private file",
        "Download a copy",
      ]);
      expect(mockReadFile).toHaveBeenCalledTimes(1);
    });

    it("reads a private file again once it has changed, and leaves a menu alone that has moved on meanwhile", async () => {
      mockFiles.set(PHOTO_ANT, privateAnt("holiday.jpg"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" size={20} />);
      openMenu();
      mockMenuState = { items: [] };
      await settle();

      expect(mockSetMenu).toHaveBeenCalledTimes(1);
      expect(mockMenuState).toStrictEqual({ items: [] });

      act(() => root.unmount());
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" size={21} />);

      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Copy address",
        "Download a copy",
      ]);

      await settle();

      expect(mockReadFile).toHaveBeenCalledTimes(2);
    });

    it("keeps Copy address for one that is no valid Autonomi file, whose items say why when picked", async () => {
      mockFiles.set(PHOTO_ANT, Buffer.from("not a manifest"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      openMenu();
      await settle();

      expect(mockSetMenu).not.toHaveBeenCalled();
      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Copy address",
        "Download a copy",
      ]);
    });

    it("says in a notice that a private file has no address, when Copy address is picked before it was read", async () => {
      mockFiles.set(PHOTO_ANT, privateAnt("holiday.jpg"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Copy address");

      expect(mockWriteText).not.toHaveBeenCalled();
      expect(getNotices()).toMatchObject([
        { text: PRIVATE_FILE_TEXT, title: "holiday.jpg" },
      ]);
      expect(PRIVATE_FILE_TEXT).toBe(
        "This is a private file: it has no address. Share its Autonomi file instead."
      );
    });

    it("downloads a copy of a private file by its key, and records the copy by it", async () => {
      mockFiles.set(PHOTO_ANT, privateAnt("holiday.jpg"));
      mount(<FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" />);
      await pick(openMenu(), "Download a copy");
      act(() => {
        mockDownloads[0].resolve(Uint8Array.of(1, 2, 3));
      });
      await settle();

      expect(mockDownloads[0].file).toStrictEqual({ dataMap: DATA_MAP });
      expect(mockFiles.get(`${DESKTOP_PATH}/holiday.jpg`)).toStrictEqual(
        Buffer.from([1, 2, 3])
      );
      expect(syncRecordOf(`${DESKTOP_PATH}/holiday.jpg`)).toMatchObject({
        dataMap: DATA_MAP_TEXT,
        name: "holiday.jpg",
        size: 3,
      });
      expect(
        syncRecordOf(`${DESKTOP_PATH}/holiday.jpg`)?.address
      ).toBeUndefined();
      expect(getNotices()).toMatchObject([
        { text: "Saved a copy beside it, as holiday.jpg." },
      ]);
    });
  });

  describe("of a file of the user's", () => {
    const recordFiles = new Map<string, string>();
    const BYTES = 10;
    const privateRecord = (): SyncRecord => ({
      blake3: "12".repeat(32),
      contentType: "application/pdf",
      dataMap: DATA_MAP_TEXT,
      mtimeMs: 1000,
      name: "Annual report.pdf",
      path: REPORT,
      size: BYTES,
      uploadedAt: 2000,
    });

    beforeEach(async () => {
      setSyncStorage({
        exists: (path) => Promise.resolve(recordFiles.has(path)),
        mkdirRecursive: () => Promise.resolve(),
        readFile: (path) =>
          Promise.resolve(Buffer.from(recordFiles.get(path) ?? "")),
        updateFolder: () => Promise.resolve(),
        writeFile: (path, data) => {
          recordFiles.set(path, data.toString());

          return Promise.resolve(true);
        },
      });
      await loadSyncRecords();
      await recordUploaded({
        address: ADDRESS,
        blake3: "12".repeat(32),
        contentType: "application/pdf",
        mtimeMs: 1000,
        name: "Annual report.pdf",
        path: REPORT,
        size: BYTES,
        uploadedAt: 2000,
      });
    });

    afterEach(() => {
      resetSyncRecords();
      recordFiles.clear();
    });

    it("not uploaded, holds Upload File", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="notUploaded" />);

      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Upload File",
        "-",
        "Scan with AutoScan",
      ]);

      await pick(openMenu(), "Upload File");

      expect(mockOpen).toHaveBeenCalledWith("AutonomiAddFile", { url: REPORT });
    });

    it("holds Scan with AutoScan under its items, which opens AutoScan at the file", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);

      const items = autonomiItem(openMenu())?.menu;

      expect(items?.at(-1)).toMatchObject({
        icon: "/System/Icons/autoscan.webp",
        label: "Scan with AutoScan",
      });

      await pick(openMenu(), "Scan with AutoScan");

      expect(mockOpen).toHaveBeenCalledWith("AutoScan", { url: REPORT });
    });

    it("empty, or too small for the network, holds no upload but says why, changed or not", () => {
      mount(<FileMenu path={REPORT} pid="PDF" size={0} syncState="changed" />);

      expect(autonomiItem(openMenu())?.menu).toStrictEqual([
        { disabled: true, label: "Empty file: nothing to upload" },
      ]);

      mount(
        <FileMenu path={REPORT} pid="PDF" size={2} syncState="notUploaded" />
      );

      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Too small to upload",
      ]);
    });

    it("changed since its upload, holds Upload again, which opens Files to update with it chosen", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="changed" />);

      const items = autonomiItem(openMenu())?.menu;

      expect(labels(items)).toStrictEqual([
        "Upload again",
        "-",
        "Scan with AutoScan",
      ]);
      expect(items?.[0].icon).toBe("/System/Icons/files_to_update.webp");

      await pick(openMenu(), "Upload again");

      expect(mockOpen).toHaveBeenCalledWith("FilesToUpdate");
      expect(takeFilesToChoose()).toStrictEqual([REPORT]);
      expect(mockOpen).not.toHaveBeenCalledWith(
        "AutonomiAddFile",
        expect.anything()
      );
    });

    it("uploaded as it is, holds Copy address and Save Autonomi file, and says it is up to date, which cannot be picked", () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);

      const items = autonomiItem(openMenu())?.menu;

      expect(labels(items)).toStrictEqual([
        "Copy address",
        "Save Autonomi file",
        "Up to date",
        "-",
        "Scan with AutoScan",
      ]);
      expect(items?.[2]).toMatchObject({ disabled: true });
      expect(items?.[2].action).toBeUndefined();
    });

    it("uploaded, copies the address of its last upload, which its record keeps", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);
      await pick(openMenu(), "Copy address");

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(mockReadFile).not.toHaveBeenCalled();
      expect(getNotices()).toStrictEqual([]);
    });

    it("says in a notice when copying the address is refused", async () => {
      mockWriteText.mockRejectedValueOnce(new Error("NotAllowedError"));
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);
      await pick(openMenu(), "Copy address");

      expect(getNotices()).toMatchObject([
        { text: COPY_REFUSED_TEXT, title: "report.pdf" },
      ]);
    });

    it("says in a notice that there is no address, once its record has gone", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);
      await removeSyncRecord(REPORT);
      await pick(openMenu(), "Copy address");

      expect(mockWriteText).not.toHaveBeenCalled();
      expect(getNotices()).toMatchObject([{ text: NO_RECORD_TEXT }]);
    });

    it("uploaded, saves its Autonomi file beside it, named after it, of the address and size its record keeps", async () => {
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);
      await pick(openMenu(), "Save Autonomi file");

      expect(mockFiles.get(`${DOCUMENTS}/report.pdf.ant`)).toStrictEqual(
        Buffer.from(
          encodeManifest(singleFileManifest("report.pdf", BYTES, ADDRESS))
        )
      );
      expect(mockUpdateFolder).toHaveBeenCalledWith(
        DOCUMENTS,
        "report.pdf.ant"
      );
      expect(getNotices()).toMatchObject([
        { text: SAVED_ANT_TEXT("report.pdf.ant"), title: "report.pdf" },
      ]);
    });

    it("numbers its Autonomi file as the OS numbers copies when one of its name is there", async () => {
      mockFiles.set(`${DOCUMENTS}/report.pdf.ant`, Buffer.from("earlier"));
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);
      await pick(openMenu(), "Save Autonomi file");

      expect(mockFiles.get(`${DOCUMENTS}/report.pdf.ant`)).toStrictEqual(
        Buffer.from("earlier")
      );
      expect(getNotices()).toMatchObject([
        { text: "Saved its Autonomi file beside it, as report (1).pdf.ant." },
      ]);
    });

    it("uploaded as a private file, says Private file in place of Copy address, which cannot be picked; Save Autonomi file and Up to date stay", async () => {
      await recordUploaded(privateRecord());
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);

      const items = autonomiItem(openMenu())?.menu;

      expect(labels(items)).toStrictEqual([
        "Private file",
        "Save Autonomi file",
        "Up to date",
        "-",
        "Scan with AutoScan",
      ]);
      expect(items?.[0]).toStrictEqual({
        disabled: true,
        label: "Private file",
      });
      expect(mockReadFile).not.toHaveBeenCalled();
    });

    it("uploaded as a private file, saves its Autonomi file as an entry of its key, which reads back as its record's", async () => {
      await recordUploaded(privateRecord());
      mount(<FileMenu path={REPORT} pid="PDF" syncState="uploaded" />);
      await pick(openMenu(), "Save Autonomi file");

      const manifest = decodeManifest(
        mockFiles.get(`${DOCUMENTS}/report.pdf.ant`) ?? new Uint8Array()
      );
      const source = singleSourceOf(manifest);

      expect(
        manifest.entries.map(({ path, size }) => [path, size])
      ).toStrictEqual([["report.pdf", BYTES]]);
      expect(source?.kind).toBe("embedded");
      expect(source && uploadedFileOfSource(source)).toStrictEqual({
        dataMap: DATA_MAP_TEXT,
      });
      expect(getNotices()).toMatchObject([
        { text: SAVED_ANT_TEXT("report.pdf.ant"), title: "report.pdf" },
      ]);
    });

    it("uploaded as a private file, has no address to copy: asked all the same, a notice says so", async () => {
      await recordUploaded(privateRecord());
      await copyUploadedAddress(REPORT);

      expect(mockWriteText).not.toHaveBeenCalled();
      expect(getNotices()).toMatchObject([
        { text: PRIVATE_FILE_TEXT, title: "report.pdf" },
      ]);
    });

    it("an Autonomi file keeps its own items, whatever state is given", () => {
      mount(
        <FileMenu path={PHOTO_ANT} pid="AutonomiBrowser" syncState="uploaded" />
      );

      expect(labels(autonomiItem(openMenu())?.menu)).toStrictEqual([
        "Copy address",
        "Download a copy",
      ]);
    });
  });

  describe("the desktop's Add Desktop Icon", () => {
    it("lists the Start Menu's apps with their icons, its folders first as submenus, after Autonomi", async () => {
      startMenu();
      mount(<FolderMenu url={DESKTOP_PATH} isDesktop />);
      await settle();

      const items = openMenu();
      const item = addIconItem(items);

      expect(labels(items).indexOf(ADD_DESKTOP_ICON_LABEL)).toBe(
        labels(items).indexOf("Autonomi") + 1
      );
      expect(item?.menu?.map(({ icon, label }) => [label, icon])).toStrictEqual(
        [
          ["Games", FOLDER_ICON],
          ["App Store", "/System/Icons/wapm.webp"],
          ["Terminal", "/System/Icons/xterm.webp"],
        ]
      );
      expect(
        item?.menu?.[0].menu?.map(({ icon, label }) => [label, icon])
      ).toStrictEqual([["Doom", "/System/Icons/doom.webp"]]);
    });

    it("lists an app filed in a folder of the Start Menu while the desktop is open", async () => {
      startMenu();
      mount(<FolderMenu url={DESKTOP_PATH} isDesktop />);
      await settle();
      mockFolders.set(`${START_MENU_PATH}/Games`, ["Doom.url", "Quake.url"]);
      mockFiles.set(
        `${START_MENU_PATH}/Games/Quake.url`,
        shortcut("Quake", "/System/Icons/quake.webp")
      );
      act(() =>
        noteFileChange({
          folder: `${START_MENU_PATH}/Games`,
          newFile: "Quake.url",
          type: "folder",
        })
      );
      await settle();

      expect(
        addIconItem(openMenu())?.menu?.[0].menu?.map(({ label }) => label)
      ).toStrictEqual(["Doom", "Quake"]);
    });

    it("takes a shortcut the OS ships from the shortcut cache, without reading it", async () => {
      mockFolders.set(START_MENU_PATH, ["Settings.url", "Games"]);
      mockFolders.set(`${START_MENU_PATH}/Games`, ["Doom.url"]);
      mockFiles.set(
        `${START_MENU_PATH}/Games/Doom.url`,
        shortcut("DOOM", "/System/Icons/doom.webp")
      );
      mount(<FolderMenu url={DESKTOP_PATH} isDesktop />);
      await settle();

      expect(
        addIconItem(openMenu())?.menu?.map(({ icon, label }) => [label, icon])
      ).toStrictEqual([
        ["Games", FOLDER_ICON],
        ["Settings", "/System/Icons/settings.webp"],
      ]);
      expect(mockReadFile.mock.calls.map(([path]) => path)).not.toContain(
        `${START_MENU_PATH}/Settings.url`
      );
      expect(mockReadFile).toHaveBeenCalledWith(
        `${START_MENU_PATH}/Games/Doom.url`
      );
    });

    it("reads the Start Menu's shortcuts without a stat of each", async () => {
      startMenu();
      mount(<FolderMenu url={DESKTOP_PATH} isDesktop />);
      await settle();

      const statted = mockStat.mock.calls.map(([path]) => path);

      expect(addIconItem(openMenu())?.menu).toHaveLength(3);
      expect(statted).toContain(`${START_MENU_PATH}/Games`);
      expect(statted.filter((path) => path.endsWith(".url"))).toStrictEqual([]);
    });

    it("reads the Start Menu only once the desktop's own files are listed", async () => {
      startMenu();
      mount(<FolderMenu ready={false} url={DESKTOP_PATH} isDesktop />);
      await settle();

      expect(mockStat.mock.calls.map(([path]) => path)).not.toContain(
        `${START_MENU_PATH}/Games`
      );
      expect(addIconItem(openMenu())?.menu).toStrictEqual([]);

      mount(<FolderMenu url={DESKTOP_PATH} isDesktop ready />);
      await settle();

      expect(addIconItem(openMenu())?.menu).toHaveLength(3);
    });

    it("is not on a folder's menu", () => {
      startMenu();
      mount(<FolderMenu url={DOCUMENTS} />);

      expect(addIconItem(openMenu())).toBeUndefined();
    });

    it("puts the app's shortcut on the desktop where the menu was opened, and not twice", async () => {
      startMenu();
      mount(<FolderMenu url={DESKTOP_PATH} isDesktop />);
      await settle();

      const app = addIconItem(openMenu())?.menu?.find(
        ({ label }) => label === "App Store"
      );

      act(() => app?.action?.());
      await settle();

      expect(mockCreatePath).toHaveBeenCalledWith(
        "App Store.url",
        DESKTOP_PATH,
        Buffer.from(shortcut("AppStore", "/System/Icons/wapm.webp"))
      );
      expect(mockUpdateFolder).toHaveBeenCalledWith(
        DESKTOP_PATH,
        "App Store.url"
      );

      mockFiles.set(`${DESKTOP_PATH}/App Store.url`, shortcut("AppStore", ""));
      act(() => app?.action?.());
      await settle();

      expect(mockCreatePath).toHaveBeenCalledTimes(1);
    });
  });
});
