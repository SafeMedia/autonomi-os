import { basename } from "path";
import { type FSModule } from "browserfs/dist/node/core/FS";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as TransferModule from "components/system/Dialogs/Transfer/useTransferDialog";
import FileEntry from "components/system/Files/FileEntry";
import extensions from "components/system/Files/FileEntry/extensions";
import {
  getFileType,
  getInfoWithExtension,
  getProcessByFileExtension,
} from "components/system/Files/FileEntry/functions";
import useFile, {
  osRecordText,
} from "components/system/Files/FileEntry/useFile";
import { type FileInfo } from "components/system/Files/FileEntry/useFileInfo";
import {
  type FileStat,
  iterateFileName,
} from "components/system/Files/FileManager/functions";
import useFileKeyboardShortcuts from "components/system/Files/FileManager/useFileKeyboardShortcuts";
import useFolder, {
  type FileActions,
  type FolderActions,
} from "components/system/Files/FileManager/useFolder";
import { type FileManagerViewNames } from "components/system/Files/Views";
import { endNotice, getNotices } from "components/system/Notices/functions";
import Details from "components/system/Taskbar/Search/Details";
import { getResultInfo } from "components/system/Taskbar/Search/functions";
import ResultEntry from "components/system/Taskbar/Search/ResultEntry";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as MenuContext from "contexts/menu";
import { type MenuItem } from "contexts/menu/useMenuContextState";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import type * as UseIsVisibleModule from "hooks/useIsVisible";
import type * as UseWindowAIModule from "hooks/useWindowAI";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { encodeDataMap } from "utils/apps/antManifest";
import {
  AUTONOMI_SYNC_RECORDS,
  AUTONOMI_SYNC_RECORDS_ASIDE,
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
} from "utils/apps/fileSync";
import { CHANGED_TEXT, NOT_UPLOADED_TEXT } from "utils/apps/fileSyncState";
import { AUTONOMI_UPLOADS_HISTORY } from "utils/apps/uploads";
import { INTERNET_OFF_TEXT } from "utils/connections";
import {
  AUTONOMI_BADGE_ICON,
  DESKTOP_PATH,
  PHOTO_ICON,
  SHORTCUT_ICON,
  SYNC_CHANGED_ICON,
  SYNC_PENDING_ICON,
  UNKNOWN_ICON_PATH,
} from "utils/constants";
import {
  displayFileName,
  saveUnpositionedDesktopIcons,
  updateIconPositionsIfEmpty,
} from "utils/functions";
import { loadSettings, resetSettings } from "utils/settings";


const PHOTO = `${DESKTOP_PATH}/holiday.jpg.ant`;
const DATA_MAP_TEXT = Buffer.from(
  encodeDataMap({ chunks: new Uint8Array(68), kind: "embedded" })
).toString("base64");

type PublicRecord = Extract<SyncRecord, { address: string }>;

const mockOpen = jest.fn();
const mockRename = jest.fn((_from: string, _to: string) =>
  Promise.resolve(true)
);
const mockUpdateFolder = jest.fn(() => Promise.resolve());
const mockFileStats = {
  atime: new Date(0),
  ctime: new Date(0),
  isDirectory: () => false,
  mtime: new Date(0),
  mtimeMs: 0,
  size: 120,
};
const mockStat = jest.fn((_path: string): Promise<typeof mockFileStats> =>
  Promise.resolve(mockFileStats)
);
const mockLstat = jest.fn();
const mockFs = {
  lstat: (_path: string, done: (error: Error) => void) =>
    done(new Error("ENOENT")),
  readFile: (_path: string, done: (error: Error) => void) =>
    done(new Error("ENOENT")),
} as unknown as FSModule;
const mockUserFiles = new Set<string>();
const mockLayerStat = jest.fn(
  (
    path: string,
    _isLstat: boolean,
    done: (error?: Error, stats?: { isDirectory: () => boolean }) => void
  ) =>
    mockUserFiles.has(path)
      ? done(undefined, { isDirectory: () => false })
      : done(new Error("ENOENT"))
);
const mockRootFs = {
  _getFs: () => ({
    fs: {
      getOverlayedFileSystems: () => ({ writable: { stat: mockLayerStat } }),
    },
  }),
  mntMap: {},
  mountList: [],
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      addFsWatcher: jest.fn(),
      copyEntries: jest.fn(),
      createPath: jest.fn(),
      deletePath: jest.fn(),
      exists: () => Promise.resolve(false),
      lstat: mockLstat,
      moveEntries: jest.fn(),
      readdir: () => Promise.resolve([]),
      readFile: jest.fn(),
      removeFsWatcher: jest.fn(),
      rename: mockRename,
      stat: mockStat,
      updateFolder: mockUpdateFolder,
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
  useFs: () => mockFs,
  usePasteList: () => ({}),
  useRootFs: () =>
    mockRootFs as unknown as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcessesActions: () =>
    ({
      close: jest.fn(),
      closeProcessesByUrl: jest.fn(),
      minimize: jest.fn(),
      open: mockOpen,
      url: jest.fn(),
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useAiEnabled: () => false,
  useForegroundId: () => "",
  useIconPositions: () => ({}),
  useSessionActions: () =>
    ({
      setIconPositions: jest.fn(),
      setSortOrder: jest.fn(),
      updateRecentFiles: jest.fn(),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useSessionLoaded: () => false,
  useSortOrder: () =>
    [] as unknown as ReturnType<typeof SessionContext.useSortOrder>,
}));
let mockGetItems: (() => MenuItem[]) | undefined;

jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenuActions: () => ({
    contextMenu: (getItems: () => MenuItem[]) => {
      mockGetItems = getItems;

      return { onContextMenuCapture: jest.fn() };
    },
    setMenu: jest.fn(),
  }),
}));
jest.mock<Partial<typeof TransferModule>>(
  "components/system/Dialogs/Transfer/useTransferDialog",
  () => ({
    __esModule: true,
    default: () => ({ openTransferDialog: jest.fn() }),
  })
);
jest.mock<Partial<typeof UseWindowAIModule>>("hooks/useWindowAI", () => ({
  useShowAI: () => false,
  useWindowAI: () => "unavailable",
}));
jest.mock<Partial<typeof UseIsVisibleModule>>("hooks/useIsVisible", () => ({
  useIsVisible: () => true,
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({
    $eager,
    displaySize,
    imgSize,
    src,
    style,
    title,
  }: {
    $eager?: boolean;
    displaySize?: number;
    imgSize?: number;
    src?: string;
    style?: React.CSSProperties;
    title?: string;
  }) => (
    <img
      alt=""
      data-display-size={displaySize}
      data-eager={String(Boolean($eager))}
      data-img-size={imgSize}
      data-src={src}
      style={style}
      title={title}
    />
  ),
}));

let container: HTMLDivElement | undefined;
let root: Root | undefined;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const mount = async (element: React.JSX.Element): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>)
  );
  await settle();
};

const fileStats = { isDirectory: () => false, size: 120 } as FileStat;
const fileActions = {
  archiveFiles: jest.fn(),
  deleteLocalPath: jest.fn(),
  downloadFiles: jest.fn(),
  extractFiles: jest.fn(),
  newShortcut: jest.fn(),
  renameFile: jest.fn(),
} as unknown as FileActions;

const drawEntry = async (
  path: string,
  view: FileManagerViewNames = "icon",
  stats: FileStat = fileStats
): Promise<void> => {
  const list = document.createElement("ol");

  await mount(
    <FileEntry
      fileActions={fileActions}
      fileManagerRef={{ current: list }}
      focusedEntries={[]}
      focusFunctions={{ blurEntry: jest.fn(), focusEntry: jest.fn() }}
      isLoadingFileManager={false}
      name={displayFileName(path)}
      path={path}
      renaming={false}
      setRenaming={jest.fn()}
      stats={stats}
      view={view}
      isDesktop
    />
  );
};

const pictures = (): HTMLImageElement[] => [
  ...(container?.querySelectorAll("img") ?? []),
];
const pictureOf = (src: string): HTMLImageElement | undefined =>
  pictures().find((picture) => picture.dataset.src === src);

const autonomiItems = (): (string | undefined)[] | undefined =>
  mockGetItems?.()
    .find(({ label }) => label === "Autonomi")
    ?.menu?.map(({ label }) => label);

const entryButton = (): HTMLButtonElement => {
  const found = container?.querySelector("button");

  if (!found) throw new Error("No entry");

  return found;
};

const FileOpener = ({
  onReady,
  path,
  url,
}: {
  onReady: (open: (pid: string) => Promise<void>) => void;
  path: string;
  url: string;
}): React.JSX.Element => {
  onReady(useFile(url, path));

  return <i />;
};

const doubleClick = async (): Promise<void> => {
  act(() => entryButton().click());
  act(() => entryButton().click());
  await settle();
};

const gridOf = (files: string[]): HTMLOListElement => {
  const grid = document.createElement("ol");

  files.forEach((file, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");

    button.setAttribute("aria-label", displayFileName(file));
    button.dataset.file = file;
    item.append(button);
    item.getBoundingClientRect = () =>
      ({ height: 100, width: 80, x: 0, y: 100 * index }) as DOMRect;
    grid.append(item);
  });

  return grid;
};

const withCssEscape = <T,>(run: () => T): T => {
  const had = "CSS" in globalThis;
  const before = (globalThis as { CSS?: unknown }).CSS;

  Object.assign(globalThis, {
    CSS: {
      escape: (value: string) => value.replace(/["'\\]/g, String.raw`\$&`),
    },
  });

  try {
    return run();
  } finally {
    if (had) Object.assign(globalThis, { CSS: before });
    else delete (globalThis as { CSS?: unknown }).CSS;
  }
};

const badgeSizes = (): DOMStringMap | undefined =>
  pictureOf(AUTONOMI_BADGE_ICON)?.dataset;

const infoOf = (path: string, extension: string): FileInfo => {
  const shown: FileInfo[] = [];

  getInfoWithExtension(mockFs, path, extension, (info) => shown.push(info));

  return shown[0];
};

describe("autonomi files in the file system", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      measureText: (text: string) => ({
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: text.length * 6,
      }),
    } as unknown as ReturnType<HTMLCanvasElement["getContext"]>);
  });

  afterEach(() => {
    if (root) act(() => root?.unmount());
    container?.remove();
    root = undefined;
    jest.clearAllMocks();
  });

  describe("their type", () => {
    it("is opened by the Autonomi Browser", () => {
      expect(extensions[".ant"].process).toStrictEqual(["AutonomiBrowser"]);
      expect(getProcessByFileExtension(".ant")).toBe("AutonomiBrowser");
      expect(processDirectory.AutonomiBrowser).toBeDefined();
    });

    it("is named Autonomi file", () => {
      expect(getFileType(".ant")).toBe("Autonomi file");
    });
  });

  describe("in the taskbar's Search", () => {
    it("keep the badge among their result's sub-icons, which drop a shortcut's arrow", async () => {
      const shortcutFs = {
        lstat: (_path: string, done: (error: Error) => void) =>
          done(new Error("ENOENT")),
        readFile: (
          _path: string,
          done: (error: undefined, data: Buffer) => void
        ) =>
          done(
            undefined,
            Buffer.from(
              "[InternetShortcut]\nURL=/Users/Public/Documents/notes.txt\nBaseURL=Marked\n"
            )
          ),
      } as unknown as FSModule;

      await expect(getResultInfo(mockFs, PHOTO)).resolves.toMatchObject({
        icon: PHOTO_ICON,
        subIcons: [AUTONOMI_BADGE_ICON],
      });
      await expect(
        getResultInfo(shortcutFs, `${DESKTOP_PATH}/notes.url`)
      ).resolves.toMatchObject({ subIcons: [] });
    });

    it("show the badge over a best match's icon, at its size", async () => {
      await mount(
        <ResultEntry
          openApp={jest.fn()}
          searchTerm="holi"
          setActiveItem={jest.fn()}
          url={PHOTO}
          details
        />
      );

      expect(pictureOf(PHOTO_ICON)?.dataset.displaySize).toBe("32");
      expect(badgeSizes()).toMatchObject({ displaySize: "32", imgSize: "32" });
    });

    it("show the badge over a result's small icon, the larger picture drawn small", async () => {
      await mount(
        <ResultEntry
          openApp={jest.fn()}
          searchTerm="holi"
          setActiveItem={jest.fn()}
          url={PHOTO}
        />
      );

      expect(badgeSizes()).toMatchObject({ displaySize: "16", imgSize: "48" });
    });

    it("show the badge over the icon of the details pane, at its size", async () => {
      await mount(
        <Details
          openApp={jest.fn()}
          setActiveItem={jest.fn()}
          singleLineView={false}
          url={PHOTO}
        />
      );

      expect(pictureOf(PHOTO_ICON)?.dataset).toMatchObject({
        displaySize: "64",
        imgSize: "96",
      });
      expect(badgeSizes()).toMatchObject({ displaySize: "64", imgSize: "96" });
    });
  });

  describe("their icon", () => {
    it("is that of the type of file they stand for, a picture's page for a picture, with no thumbnail", () => {
      const info = infoOf(PHOTO, ".ant");

      expect(info.icon).toBe(PHOTO_ICON);
      expect(info.getIcon).toBeUndefined();
      expect(info.pid).toBe("AutonomiBrowser");
      expect(info.url).toBe(PHOTO);
    });

    it("has the Autonomi badge over it", () => {
      expect(infoOf(PHOTO, ".ant").subIcons).toStrictEqual([
        AUTONOMI_BADGE_ICON,
      ]);
    });

    it("is the blank page for a file of no type, and the type's own for others", () => {
      expect(infoOf(`${DESKTOP_PATH}/notes.ant`, ".ant").icon).toBe(
        UNKNOWN_ICON_PATH
      );
      expect(infoOf(`${DESKTOP_PATH}/song.mp3.ant`, ".ant").icon).toBe(
        "/System/Icons/audio.webp"
      );
      expect(infoOf(`${DESKTOP_PATH}/paper.pdf.ant`, ".ant").icon).toBe(
        "/System/Icons/pdf.webp"
      );
    });
  });

  describe("a FileEntry of one", () => {
    it("shows the icon of its file's type with the badge over it, the badge drawn first", async () => {
      await drawEntry(PHOTO);

      expect(pictures().map(({ dataset }) => dataset.src)).toStrictEqual([
        PHOTO_ICON,
        AUTONOMI_BADGE_ICON,
      ]);
    });

    it("draws the badge at the icon's full size, as a shortcut's arrow is drawn", async () => {
      await drawEntry(PHOTO);

      expect(pictureOf(AUTONOMI_BADGE_ICON)?.dataset).toMatchObject({
        eager: "true",
        imgSize: "48",
      });
      expect(pictureOf(PHOTO_ICON)?.dataset.imgSize).toBe("48");
    });

    it("draws the badge as small as the shortcut's arrow in the details view", async () => {
      await drawEntry(PHOTO, "details");

      expect(pictureOf(AUTONOMI_BADGE_ICON)?.dataset).toMatchObject({
        displaySize: "16",
        imgSize: "48",
      });
    });

    it("is named without .ant", async () => {
      await drawEntry(PHOTO);

      expect(container?.querySelector("figcaption")?.textContent).toBe(
        "holiday.jpg"
      );
      expect(
        container?.querySelector("button")?.getAttribute("aria-label")
      ).toBe("holiday.jpg");
    });

    it("leaves other files without the badge", async () => {
      await drawEntry(`${DESKTOP_PATH}/plain.txt`);

      expect(pictureOf(AUTONOMI_BADGE_ICON)).toBeUndefined();
      expect(pictureOf(SHORTCUT_ICON)).toBeUndefined();
    });
  });

  describe("their name", () => {
    it("is shown without .ant, as a shortcut's is without .url", () => {
      expect(displayFileName(`${DESKTOP_PATH}/holiday.jpg.ant`)).toBe(
        "holiday.jpg"
      );
      expect(displayFileName(`${DESKTOP_PATH}/HOLIDAY.JPG.ANT`)).toBe(
        "HOLIDAY.JPG"
      );
      expect(displayFileName(`${DESKTOP_PATH}/Notes.url`)).toBe("Notes");
      expect(displayFileName(`${DESKTOP_PATH}/plant`)).toBe("plant");
    });

    it("is numbered before its file's own extension when a copy needs another, so its type stays", () => {
      expect(iterateFileName("photo.jpg.ant", 1)).toBe("photo (1).jpg.ant");
      expect(iterateFileName("PHOTO.JPG.ANT", 2)).toBe("PHOTO (2).JPG.ANT");
      expect(iterateFileName("notes.ant", 3)).toBe("notes (3).ant");
      expect(iterateFileName("photo.jpg", 1)).toBe("photo (1).jpg");
      expect(iterateFileName("archive.tar.gz", 1)).toBe("archive.tar (1).gz");
    });

    it("is kept apart from its label on its entry, which another file may share", async () => {
      await drawEntry(PHOTO);

      const entry = container?.querySelector("button");

      expect(entry?.getAttribute("aria-label")).toBe("holiday.jpg");
      expect(entry?.dataset.file).toBe("holiday.jpg.ant");
    });

    it("places each of two files of one label at its own entry's cell, not the first's", () => {
      const grid = gridOf(["photo.jpg.ant", "other.txt", "photo.jpg"]);

      jest.spyOn(window, "getComputedStyle").mockReturnValue({
        getPropertyValue: (name: string) =>
          ({
            "grid-template-columns": "80px 80px",
            "grid-template-rows": "100px 100px 100px",
          })[name] ?? "0px",
      } as CSSStyleDeclaration);

      const positions = withCssEscape(() =>
        updateIconPositionsIfEmpty(DESKTOP_PATH, grid, {}, [
          "photo.jpg",
          "photo.jpg.ant",
          "other.txt",
        ])
      );

      jest.mocked(window.getComputedStyle).mockRestore();

      expect(positions).toStrictEqual({
        [`${DESKTOP_PATH}/other.txt`]: { gridColumnStart: 1, gridRowStart: 2 },
        [`${DESKTOP_PATH}/photo.jpg.ant`]: {
          gridColumnStart: 1,
          gridRowStart: 1,
        },
        [`${DESKTOP_PATH}/photo.jpg`]: { gridColumnStart: 1, gridRowStart: 3 },
      });
    });

    it("finds the entry Enter opens by its file, not by its label", () => {
      const grid = gridOf(["photo.jpg.ant", "photo.jpg"]);
      const [antButton, copyButton] = grid.querySelectorAll("button");
      const clicked: string[] = [];
      const keys: { onKeyDown?: React.KeyboardEventHandler } = {};
      const Keys: FC = () => {
        const onKeyDown = useFileKeyboardShortcuts(
          { "photo.jpg": fileStats, "photo.jpg.ant": fileStats },
          DESKTOP_PATH,
          ["photo.jpg"],
          jest.fn(),
          { blurEntry: jest.fn(), focusEntry: jest.fn() },
          {} as FolderActions,
          jest.fn(),
          { current: grid },
          "FileExplorer"
        );

        useEffect(() => {
          keys.onKeyDown = onKeyDown;
        }, [onKeyDown]);

        return <span hidden />;
      };

      [antButton, copyButton].forEach((button) =>
        button.addEventListener("click", () =>
          clicked.push(button.dataset.file ?? "")
        )
      );
      act(() => {
        root = createRoot(document.createElement("div"));
        root.render(<Keys />);
      });
      act(() =>
        keys.onKeyDown?.({
          getModifierState: () => false,
          key: "Enter",
          preventDefault: jest.fn(),
          stopPropagation: jest.fn(),
          target: grid,
        } as unknown as React.KeyboardEvent)
      );

      expect(clicked).toStrictEqual(["photo.jpg", "photo.jpg"]);
    });

    it("is the file's own when the desktop notes where its icon is", () => {
      const desktop = document.createElement("main");

      desktop.innerHTML = [
        "<ol>",
        '<li><button aria-label="holiday.jpg"><img src="/System/Icons/48x48/autonomi_badge.webp"></button></li>',
        '<li><button aria-label="Notes"><img src="/System/Icons/48x48/shortcut.webp"></button></li>',
        '<li><button aria-label="plain.txt"><img src="/System/Icons/48x48/unknown.webp"></button></li>',
        "</ol>",
      ].join("");
      document.body.append(desktop);

      const setIconPositions = jest.fn();

      saveUnpositionedDesktopIcons(setIconPositions);
      desktop.remove();

      const [[update]] = setIconPositions.mock.calls as [
        [(positions: object) => object],
      ];

      expect(Object.keys(update({}))).toStrictEqual([
        PHOTO,
        `${DESKTOP_PATH}/Notes.url`,
        `${DESKTOP_PATH}/plain.txt`,
      ]);
    });

    it("keeps .ant through a rename, which names the file it stands for", async () => {
      let actions: FileActions | undefined;
      const Folder: FC = () => {
        const { fileActions: folderActions } = useFolder(
          DESKTOP_PATH,
          jest.fn(),
          { blurEntry: jest.fn(), focusEntry: jest.fn() },
          { skipFsWatcher: true }
        );

        useEffect(() => {
          actions = folderActions;
        }, [folderActions]);

        return <span hidden />;
      };

      await mount(<Folder />);
      await act(() => actions?.renameFile(PHOTO, "beach.png"));
      await act(() =>
        actions?.renameFile(`${DESKTOP_PATH}/plain.txt`, "other.txt")
      );

      expect(mockRename.mock.calls).toStrictEqual([
        [PHOTO, `${DESKTOP_PATH}/beach.png.ant`],
        [`${DESKTOP_PATH}/plain.txt`, `${DESKTOP_PATH}/other.txt`],
      ]);
    });
  });

  describe("a FileEntry of a file of the user's", () => {
    const NOTES = `${DESKTOP_PATH}/notes.txt`;
    const recordFiles = new Map<string, string>();
    const recordOf = (
      fields: Partial<Omit<PublicRecord, "address" | "dataMap">> = {}
    ): PublicRecord => ({
      address: "ab".repeat(32),
      blake3: "12".repeat(32),
      contentType: "text/plain",
      mtimeMs: 0,
      name: "notes.txt",
      path: NOTES,
      size: 120,
      uploadedAt: 1000,
      ...fields,
    });
    const privateRecordOf = (): SyncRecord => ({
      blake3: "12".repeat(32),
      contentType: "text/plain",
      dataMap: DATA_MAP_TEXT,
      mtimeMs: 0,
      name: "notes.txt",
      path: NOTES,
      size: 120,
      uploadedAt: 1000,
    });
    beforeEach(async () => {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: () => ({ matches: false }),
      });
      mockUserFiles.add(NOTES);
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
    });

    afterEach(() => {
      if (root) act(() => root?.unmount());
      container?.remove();
      root = undefined;
      Reflect.deleteProperty(window, "matchMedia");
      mockUserFiles.clear();
      resetSyncRecords();
      recordFiles.clear();
    });

    it("only in this OS (not uploaded), has the blue badge over its icon at the icon's size, saying the OS snapshot uploads it", async () => {
      await drawEntry(NOTES);

      expect(pictureOf(SYNC_PENDING_ICON)?.dataset).toMatchObject({
        eager: "true",
        imgSize: "48",
      });
      expect(pictureOf(SYNC_PENDING_ICON)?.title).toBe(NOT_UPLOADED_TEXT);
      expect(NOT_UPLOADED_TEXT).toBe(
        "The OS has no record of this file on the Autonomi network. Saving an OS snapshot keeps its address if the network has it already, for free, or uploads it after showing the price. AutoScan can check it now."
      );
      expect(pictureOf(SYNC_CHANGED_ICON)).toBeUndefined();
    });

    it("changed since its upload, has the amber badge, saying so", async () => {
      await recordUploaded(recordOf({ size: 99 }));
      await drawEntry(NOTES);

      expect(pictureOf(SYNC_CHANGED_ICON)?.title).toBe(CHANGED_TEXT);
      expect(CHANGED_TEXT).toBe(
        "This file has changed and has not been updated on the network."
      );
      expect(pictureOf(SYNC_PENDING_ICON)).toBeUndefined();
    });

    it("uploaded as it is, has no badge", async () => {
      await recordUploaded(recordOf());
      await drawEntry(NOTES);

      expect(pictureOf(SYNC_PENDING_ICON)).toBeUndefined();
      expect(pictureOf(SYNC_CHANGED_ICON)).toBeUndefined();
    });

    it("loses its badge as soon as it is recorded uploaded", async () => {
      await drawEntry(NOTES);

      expect(pictureOf(SYNC_PENDING_ICON)).toBeDefined();

      await act(() => recordUploaded(recordOf()));
      await settle();

      expect(pictureOf(SYNC_PENDING_ICON)).toBeUndefined();
    });

    it("has no badge before the records are read", async () => {
      resetSyncRecords();
      await drawEntry(NOTES);

      expect(pictureOf(SYNC_PENDING_ICON)).toBeUndefined();
    });

    it("draws its badge after the type's own sub-icons, the badge on top", async () => {
      await drawEntry(NOTES);

      expect(pictures().map(({ dataset }) => dataset.src)).toStrictEqual([
        "/System/Icons/unknown.webp",
        SYNC_PENDING_ICON,
      ]);
    });

    it("draws its badge as small as the Autonomi badge in the details view, and at the list's size in the list view", async () => {
      await drawEntry(NOTES, "details");

      expect(pictureOf(SYNC_PENDING_ICON)?.dataset).toMatchObject({
        displaySize: "16",
        imgSize: "48",
      });

      act(() => root?.unmount());
      container?.remove();
      await drawEntry(NOTES, "list");

      expect(pictureOf(SYNC_PENDING_ICON)?.dataset).toMatchObject({
        displaySize: "24",
        imgSize: "48",
      });
    });

    it("has its badge pointed at on its dot alone, which says what it means", async () => {
      await drawEntry(NOTES);

      const badge = pictureOf(SYNC_PENDING_ICON);

      expect(badge?.style.pointerEvents).toBe("auto");
      expect(badge?.style.clipPath).toMatch(/^circle\(/);
      expect(pictureOf("/System/Icons/unknown.webp")?.style.pointerEvents).toBe(
        ""
      );
    });

    it("says in its own tooltip, last, what its badge says", async () => {
      await drawEntry(NOTES, "icon", {
        ...fileStats,
        birthtimeMs: 0,
        ctimeMs: 1,
        mtimeMs: Date.UTC(2026, 9, 19, 12),
      } as FileStat);
      act(() => {
        entryButton().dispatchEvent(
          new MouseEvent("mouseover", { bubbles: true })
        );
      });
      await settle();

      expect(entryButton().title).toMatch(/^Type: Text Document\n/);
      expect(entryButton().title).toMatch(/\nDate modified: [^\n]+\n/);
      expect(entryButton().title.endsWith(`\n${NOT_UPLOADED_TEXT}`)).toBe(true);
    });

    it("has in its context menu what its badge says: Upload File, then Upload again once changed", async () => {
      await drawEntry(NOTES);

      expect(autonomiItems()).toStrictEqual([
        "Upload File",
        undefined,
        "Scan with AutoScan",
      ]);

      await act(() => recordUploaded(recordOf({ size: 99 })));
      await settle();

      expect(autonomiItems()).toStrictEqual([
        "Upload again",
        undefined,
        "Scan with AutoScan",
      ]);

      await act(() => recordUploaded(recordOf()));
      await settle();

      expect(autonomiItems()).toStrictEqual([
        "Copy address",
        "Save Autonomi file",
        "Up to date",
        undefined,
        "Scan with AutoScan",
      ]);
    });

    it("has Private file in its context menu, in place of Copy address, once uploaded as a private file as it is", async () => {
      await recordUploaded(privateRecordOf());
      await drawEntry(NOTES);

      expect(autonomiItems()).toStrictEqual([
        "Private file",
        "Save Autonomi file",
        "Up to date",
        undefined,
        "Scan with AutoScan",
      ]);
      expect(pictureOf(SYNC_PENDING_ICON)).toBeUndefined();
      expect(pictureOf(SYNC_CHANGED_ICON)).toBeUndefined();
    });

    it.each([
      ["a file the OS shipped", `${DESKTOP_PATH}/plain.txt`],
      ["a shortcut", `${DESKTOP_PATH}/Notes.url`],
      ["an Autonomi file", PHOTO],
    ])("has no badge on %s", async (_label, path) => {
      mockUserFiles.add(`${DESKTOP_PATH}/Notes.url`);
      mockUserFiles.add(PHOTO);
      await drawEntry(path);

      expect(
        pictures().filter(({ dataset }) =>
          [SYNC_CHANGED_ICON, SYNC_PENDING_ICON].includes(dataset.src ?? "")
        )
      ).toStrictEqual([]);
    });

    it.each([
      ["a shortcut", `${DESKTOP_PATH}/Notes.url`],
      ["an Autonomi file", PHOTO],
      ["a file the OS keeps for itself", `${DESKTOP_PATH}/desktop.ini`],
      [
        "a file of an archive opened as a folder",
        `${DESKTOP_PATH}/a.zip/b.txt`,
      ],
    ])(
      "asks the file system nothing of %s: its path says it is not the user's",
      async (_label, path) => {
        mockUserFiles.add(path);
        await drawEntry(path);

        expect(mockStat).not.toHaveBeenCalled();
        expect(mockLstat).not.toHaveBeenCalled();
        expect(mockLayerStat).not.toHaveBeenCalled();
      }
    );

    it("stats a file its path does not rule out, and looks for it in the writable layer", async () => {
      await drawEntry(NOTES);

      expect(mockStat).toHaveBeenCalledWith(NOTES);
      expect(mockLayerStat).toHaveBeenCalledWith(
        NOTES,
        false,
        expect.any(Function)
      );
    });

    it("asks the file system nothing of a folder: its folder's stats say so", async () => {
      await drawEntry(`${DESKTOP_PATH}/Work`, "icon", {
        ...fileStats,
        isDirectory: () => true,
      } as FileStat);

      expect(mockStat).not.toHaveBeenCalled();
      expect(mockLayerStat).not.toHaveBeenCalled();
    });
  });

  describe("a FileEntry of one of the OS's own records", () => {
    afterEach(() => {
      if (root) act(() => root?.unmount());
      container?.remove();
      root = undefined;
      getNotices().forEach(({ id }) => endNotice(id, "replaced"));
      mockOpen.mockClear();
    });

    it.each([
      AUTONOMI_SYNC_RECORDS,
      AUTONOMI_UPLOADS_HISTORY,
      AUTONOMI_SYNC_RECORDS_ASIDE,
      `${AUTONOMI_UPLOADS_HISTORY}.2.bad`,
    ])(
      "%s, double-clicked, opens in no app, and a notice says why",
      async (path) => {
        await drawEntry(path);
        await doubleClick();

        expect(mockOpen).not.toHaveBeenCalled();
        expect(getNotices().map(({ title }) => title)).toStrictEqual([
          osRecordText(basename(path)),
        ]);
      }
    );

    it("is not opened through a shortcut to it either", async () => {
      let openIt: ((pid: string) => Promise<void>) | undefined;

      await mount(
        <FileOpener
          onReady={(open) => {
            openIt = open;
          }}
          path={`${DESKTOP_PATH}/Sync records.url`}
          url={AUTONOMI_SYNC_RECORDS}
        />
      );
      await act(() => openIt?.("MonacoEditor"));

      expect(mockOpen).not.toHaveBeenCalled();
      expect(getNotices().map(({ title }) => title)).toStrictEqual([
        osRecordText("Autonomi sync.json"),
      ]);
    });

    it("opens no IPFS address under Connections at autonomi: no gateway is tried, a notice says why", async () => {
      let openIt: ((pid: string) => Promise<void>) | undefined;
      const realFetch = globalThis.fetch;
      const fetches = jest.fn();

      loadSettings({ connections: "autonomi" });
      Object.assign(globalThis, { fetch: fetches });

      try {
        await mount(
          <FileOpener
            onReady={(open) => {
              openIt = open;
            }}
            path={`${DESKTOP_PATH}/Pinned.url`}
            url="ipfs://bafybeibwzifw52ttrkqlikfzext5akxu7lz4xiwjgwzmqcpdzmp3n5vnbe"
          />
        );
        await act(() => openIt?.("Photos"));

        expect(fetches).not.toHaveBeenCalled();
        expect(mockOpen).not.toHaveBeenCalled();
        expect(
          getNotices().map(({ text, title }) => [title, text])
        ).toStrictEqual([["IPFS", INTERNET_OFF_TEXT]]);
      } finally {
        Object.assign(globalThis, { fetch: realFetch });
        resetSettings();
      }
    });

    it("leaves any other JSON file opened in its app, with no notice", async () => {
      await drawEntry(`${DESKTOP_PATH}/Autonomi sync.json.txt`);
      await doubleClick();

      expect(mockOpen).toHaveBeenCalledTimes(1);
      expect(getNotices()).toHaveLength(0);
    });

    it("says the same for Open with, from its context menu", async () => {
      await drawEntry(AUTONOMI_SYNC_RECORDS);
      act(() => {
        mockGetItems?.()
          .find(({ label }) => label === "Open with")
          ?.menu?.find(({ action }) => Boolean(action))
          ?.action?.();
      });
      await settle();

      expect(mockOpen).not.toHaveBeenCalled();
      expect(getNotices()).toHaveLength(1);
    });
  });
});
