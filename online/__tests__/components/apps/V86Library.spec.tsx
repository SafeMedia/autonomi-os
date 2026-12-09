import { readFileSync } from "fs";
import { join } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  installServedFetch,
  serveCatalogs,
} from "__tests__/utils/apps/servedCatalogs";
import { serializeCatalog } from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import V86 from "components/apps/V86";
import { LINUX_ADDRESS, LINUX_ITEM } from "components/apps/V86/config";
import {
  FRESH_LABEL,
  MAX_IMAGE_BYTES,
  V86_LIBRARY,
} from "components/apps/V86/library";
import type * as UseV86Module from "components/apps/V86/useV86";
import { ACTUAL_SIZE_LABEL } from "components/apps/V86/useV86ScreenSize";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as AddressModule from "components/system/Library/address";
import { COPY_SHARE_LINK_LABEL } from "components/system/Library/CopyShareLink";
import {
  heldCopyOf,
  itemFileName,
  systemOfFile,
} from "components/system/Library/items";
import {
  CANCEL_LABEL,
  CATALOGS_LABEL,
  EDIT_LABEL,
  HIDE_LABEL,
  REMOVE_LABEL,
} from "components/system/Library/Library";
import {
  clearRecent,
  noteRecent,
  readRecent,
} from "components/system/Library/recent";
import { BACK_LABEL } from "components/system/Library/StyledShell";
import {
  LINK_COPIED_TEXT,
  LINKED_TEXT,
  WITH_THE_OS_TEXT,
} from "components/system/Library/texts";
import {
  type LibraryCatalogRequest,
  type LibraryRequest,
} from "components/system/Library/types";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as UploadFlowModule from "hooks/useAutonomiUploadFlow";
import defaultTheme from "styles/defaultTheme";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  HIDDEN_CATALOGS_KEY,
  resetDefaultCatalogs,
} from "utils/apps/defaultCatalogs";
import {
  recordUploaded,
  resetSyncRecords,
  syncRecordOf,
} from "utils/apps/fileSync";
import type * as ListPointer from "utils/apps/listPointer";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import { ICON_CACHE, SAVE_PATH } from "utils/constants";
import { getFormattedSize } from "utils/functions";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const { texts } = V86_LIBRARY;
const RECENT_KEY = V86_LIBRARY.recentKey;
const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const ID = "V86";
const FOLDER = "/Users/Public/Documents/Disk images";
const LINUX_PATH = `${FOLDER}/Linux.bin`;
const LINUX_SAVE = `${SAVE_PATH}/Linux.bin.bin.save`;
const LINUX_SAVE_ICON = `${ICON_CACHE}${LINUX_SAVE}.cache`;
const KOLIBRIOS_ADDRESS =
  "56a569c4bc2a29640795e604ab52c993cd471a19a81af0588cb5b21f620c789a";
const KOLIBRIOS_PATH = `${FOLDER}/KolibriOS.img`;
const OPEN_SYSTEMS = readFileSync(
  join(process.cwd(), "public/catalogs/V86/open-systems.json"),
  "utf8"
);
const LIBRARY_SIZE = { height: 480, width: 720 };

const mockFiles = new Map<string, string>();
const mockArgument = jest.fn();
const mockSetTitle = jest.fn<void, [string, string]>();
const mockOpen = jest.fn<void, [string, { url: string }?]>();
const mockShowLibrary = jest.fn();
const mockAskFresh = jest.fn();
const mockCancelFresh = jest.fn();
const mockStartFresh = jest.fn();
const mockActualSize = jest.fn();
const mockSizeWindow = jest.fn<void, [number, number]>();
let mockAskingFresh: boolean;
let mockUserSized: boolean;
let mockMaximized: boolean;
const mockUseV86 = jest.fn<UseV86Module.V86Controls, [{ url: string }]>(() => ({
  actualSize: mockActualSize,
  askFresh: mockAskFresh,
  askingFresh: mockAskingFresh,
  cancelFresh: mockCancelFresh,
  showLibrary: mockShowLibrary,
  sizeWindow: mockSizeWindow,
  startFresh: mockStartFresh,
  userSized: mockUserSized,
}));
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>();
const mockDownloadFromAutonomi = jest.fn<
  Promise<Uint8Array>,
  [string, AutonomiSource.AutonomiDownloadOptions | undefined]
>();
let mockUrl: string;
let mockLibraryItem: LibraryRequest | undefined;
let mockLibraryCatalog: LibraryCatalogRequest | undefined;
let mockLibraryLinkedItem: LibraryRequest | undefined;

const fsActions = {
  deletePath: (path: string) => Promise.resolve(mockFiles.delete(path)),
  exists: (path: string) => Promise.resolve(mockFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readdir: (folder: string) =>
    Promise.resolve(
      [...mockFiles.keys()]
        .filter(
          (path) =>
            path.startsWith(`${folder}/`) &&
            !path.slice(folder.length + 1).includes("/")
        )
        .map((path) => path.slice(folder.length + 1))
    ),
  readFile: (path: string) => {
    const text = mockFiles.get(path);

    return text === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(text));
  },
  stat: (path: string) =>
    Promise.resolve({ mtimeMs: 1000, size: mockFiles.get(path)?.length ?? 0 }),
  updateFolder: () => Promise.resolve(),
  writeFile: (path: string, data: Buffer | string) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
};

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({
      defaultSize: LIBRARY_SIZE,
      libraryCatalog: mockLibraryCatalog,
      libraryItem: mockLibraryItem,
      libraryLinkedItem: mockLibraryLinkedItem,
      maximized: mockMaximized,
      url: mockUrl,
    }) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      argument: mockArgument,
      open: mockOpen,
      title: mockSetTitle,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    fsActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof UseV86Module>>("components/apps/V86/useV86", () => ({
  __esModule: true,
  default: (props: { url: string }) => mockUseV86(props),
}));
jest.mock<Partial<typeof UseFileDropModule>>(
  "components/system/Files/FileManager/useFileDrop",
  () => ({
    __esModule: true,
    default: () =>
      ({}) as unknown as ReturnType<typeof UseFileDropModule.default>,
  })
);
jest.mock<Partial<typeof FilePickerHook>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({ __esModule: true, default: () => mockPickFile })
);
jest.mock<Partial<typeof UploadFlowModule>>(
  "hooks/useAutonomiUploadFlow",
  () => ({
    __esModule: true,
    default: () =>
      ({
        busy: false,
        start: jest.fn(() => Promise.resolve()),
        status: { state: "idle" },
      }) as unknown as UploadFlowModule.AutonomiUploadFlow,
  })
);
jest.mock<Partial<typeof AddressModule>>(
  "components/system/Library/address",
  () => ({
    addressOfBytes: () => Promise.resolve(ADDRESS),
    existsOnAutonomi: () => Promise.resolve(false),
  })
);
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: AutonomiSource.AutonomiDownloadOptions
  ) => {
    if (typeof file !== "string") throw new TypeError("Not an address");

    return mockDownloadFromAutonomi(file, options);
  },
}));

jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  readPointerState: () => Promise.resolve(undefined),
}));

let container: HTMLDivElement;
let root: Root;
let removeFetch: () => void;

const setUpWindow = (): void => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
};

const flush = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 30);
      })
  );
};

const mount = async (): Promise<void> => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <V86 id={ID} />
      </ThemeProvider>
    );
  });
  await flush();
};

const press = async (label: string): Promise<void> => {
  const button = [...container.querySelectorAll("button")].find(
    ({ textContent, title }) => textContent?.trim() === label || title === label
  );

  if (!button) throw new Error(`No ${label} button`);

  act(() => button.click());
  await flush();
};

const headings = (): string[] =>
  [...container.querySelectorAll("section h2")].map(
    ({ textContent }) => textContent ?? ""
  );

const badges = (): (null | string)[] =>
  [...container.querySelectorAll(".tile .system")].map(
    ({ textContent }) => textContent
  );

const marks = (): (null | string)[] =>
  [...container.querySelectorAll(".tile .kept")].map(
    ({ textContent }) => textContent
  );

const question = (): string | undefined =>
  container.querySelector("[role=alertdialog] p")?.textContent ?? undefined;

const answer = async (label: string): Promise<void> => {
  const button = [
    ...container.querySelectorAll("[role=alertdialog] button"),
  ].find(({ textContent }) => textContent === label);

  if (!button) throw new Error(`No ${label} answer`);

  act(() => (button as HTMLButtonElement).click());
  await flush();
};

const actualSizeButton = (): HTMLButtonElement | undefined =>
  [...container.querySelectorAll<HTMLButtonElement>(".playbar button")].find(
    ({ textContent }) => textContent === ACTUAL_SIZE_LABEL
  );

const message = (): string | undefined =>
  container.querySelector("footer .message")?.textContent ?? undefined;

const holdLinux = async (): Promise<void> => {
  mockFiles.set(LINUX_PATH, "kernel");
  await recordUploaded({
    address: LINUX_ADDRESS,
    blake3: "ab".repeat(32),
    contentType: "application/octet-stream",
    mtimeMs: 1000,
    name: "Linux.bin",
    path: LINUX_PATH,
    size: "kernel".length,
    uploadedAt: 1000,
  });
};

const shareButton = (): HTMLButtonElement | null =>
  container.querySelector(".playbar button.share");

const onNetwork = (path: string, address: string): Promise<boolean> => {
  mockFiles.set(path, "image");

  return recordUploaded({
    address,
    blake3: "ab".repeat(32),
    contentType: "application/octet-stream",
    mtimeMs: 1000,
    name: path.slice(path.lastIndexOf("/") + 1),
    path,
    size: "image".length,
    uploadedAt: 1000,
  });
};

describe("the Virtual x86 library", () => {
  beforeEach(() => {
    setUpWindow();
    mockAskingFresh = false;
    mockMaximized = false;
    mockUserSized = false;
    mockFiles.clear();
    mockUrl = "";
    mockLibraryItem = undefined;
    resetSyncRecords();
    clearRecent(RECENT_KEY);
    resetSettings();
    loadSettings({});
    localStorage.removeItem(HIDDEN_CATALOGS_KEY);
    resetDefaultCatalogs();
    serveCatalogs([
      {
        app: "BoxedWine",
        id: "open-source-programs",
        kind: "programs",
        text: serializeCatalog(
          sampleCatalog("programs", "Open-source programs")
        ),
        title: "Open-source programs",
      },
      {
        app: "V86",
        id: "open-systems",
        kind: "systems",
        text: OPEN_SYSTEMS,
        title: "Open systems",
      },
    ]);
    removeFetch = installServedFetch();
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("ISO"))
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    removeFetch();
    mockLibraryCatalog = undefined;
    mockLibraryLinkedItem = undefined;
  });

  it("shows Open systems when opened with no disk image, before its folder is chosen, KolibriOS (on Autonomi, a disk image) its first tile and Linux its second; boots nothing until one is chosen", async () => {
    await mount();

    expect(container.querySelector(".setup")?.textContent).toContain(
      "Choose a folder for your disk images"
    );
    expect([
      headings(),
      [...container.querySelectorAll(".tile")].map((tile) =>
        tile.getAttribute("title")
      ),
      badges(),
      container.querySelector(`[title='${HIDE_LABEL} Open systems']`) !== null,
    ]).toStrictEqual([
      ["Open systems (2)"],
      ["Boot KolibriOS", "Boot Linux"],
      ["Disk image", "Linux kernel"],
      true,
    ]);
    expect(mockUseV86).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "" })
    );
    expect(mockArgument).not.toHaveBeenCalled();
  });

  it("boots Linux from its tile: a folder is asked for first; once one is chosen, not pressed again, Linux is downloaded from Autonomi into it as Linux.bin (its format names a Linux kernel), recorded as the network's, booted, and listed under Recently used", async () => {
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("kernel"))
    );
    await mount();
    await press("Boot Linux");

    expect([
      container.querySelector(".setup .message")?.textContent,
      mockDownloadFromAutonomi.mock.calls.length,
      mockArgument.mock.calls.length,
    ]).toStrictEqual([texts.chooseFolderFirst, 0, 0]);

    await press(texts.defaultFolderLabel);
    await flush();

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
      LINUX_ADDRESS,
      expect.objectContaining({ maxBytes: MAX_IMAGE_BYTES })
    );
    expect([
      mockFiles.get(LINUX_PATH),
      syncRecordOf(LINUX_PATH)?.address,
      message(),
      mockArgument.mock.calls,
    ]).toStrictEqual([
      "kernel",
      LINUX_ADDRESS,
      "Saved Linux.bin to your folder.",
      [[ID, "url", LINUX_PATH]],
    ]);
    expect(readRecent(RECENT_KEY)).toMatchObject([
      { source: { path: LINUX_PATH }, system: "Linux kernel", title: "Linux" },
    ]);
    expect(headings()).toStrictEqual([
      texts.recentTitle,
      "Open systems (2)",
      "Your disk images (1)",
    ]);
  });

  it("boots KolibriOS, the first tile, the same way: downloaded from Autonomi into the folder as KolibriOS.img (its format names a disk image, which boots as a floppy by its size), recorded as the network's, booted, and listed under Recently used", async () => {
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("floppy"))
    );
    setSetting("v86Folder", FOLDER);
    await mount();
    await press("Boot KolibriOS");
    await flush();

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
      KOLIBRIOS_ADDRESS,
      expect.objectContaining({ maxBytes: MAX_IMAGE_BYTES })
    );
    expect([
      mockFiles.get(KOLIBRIOS_PATH),
      syncRecordOf(KOLIBRIOS_PATH)?.address,
      message(),
      mockArgument.mock.calls,
    ]).toStrictEqual([
      "floppy",
      KOLIBRIOS_ADDRESS,
      "Saved KolibriOS.img to your folder.",
      [[ID, "url", KOLIBRIOS_PATH]],
    ]);
    expect(readRecent(RECENT_KEY)).toMatchObject([
      {
        source: { path: KOLIBRIOS_PATH },
        system: "Disk image",
        title: "KolibriOS",
      },
    ]);
    expect(headings()).toStrictEqual([
      texts.recentTitle,
      "Open systems (2)",
      "Your disk images (1)",
    ]);
  });

  it("boots the copy of Linux the folder holds the next time, downloading nothing: known by the OS's record of its address, and listed among the folder's disk images too", async () => {
    setSetting("v86Folder", FOLDER);
    await holdLinux();
    await mount();

    expect([headings(), badges()]).toStrictEqual([
      ["Open systems (2)", "Your disk images (1)"],
      ["Disk image", "Linux kernel", "Linux kernel"],
    ]);

    await press("Boot Linux");

    expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    expect(mockArgument).toHaveBeenCalledWith(ID, "url", LINUX_PATH);
  });

  it("boots the item the window was opened for (the Terminal's linux command: the process's libraryItem) once the library lists it, as its tile would, and takes the request off the process", async () => {
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("kernel"))
    );
    setSetting("v86Folder", FOLDER);
    mockLibraryItem = LINUX_ITEM;
    await mount();
    await flush();

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
      LINUX_ADDRESS,
      expect.objectContaining({ maxBytes: MAX_IMAGE_BYTES })
    );
    expect(mockArgument.mock.calls).toStrictEqual([
      [ID, "libraryItem", undefined],
      [ID, "url", LINUX_PATH],
    ]);
    expect(readRecent(RECENT_KEY)).toMatchObject([
      { source: { path: LINUX_PATH }, system: "Linux kernel", title: "Linux" },
    ]);
  });

  it("shows an operating systems catalog a link names first, read from the network, and boots none of its systems by itself", async () => {
    setSetting("v86Folder", FOLDER);
    mockLibraryCatalog = { address: ADDRESS, title: "Jane's systems" };
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(
        Buffer.from(
          serializeCatalog(sampleCatalog("systems", "Jane's systems"))
        )
      )
    );
    await mount();
    await flush();

    expect([
      headings()[0],
      container.querySelector("section.linked .note")?.textContent,
    ]).toStrictEqual(["Jane's systems (1)", LINKED_TEXT]);
    expect(mockArgument.mock.calls).toStrictEqual([
      [ID, "libraryCatalog", undefined],
    ]);
    expect(mockUseV86).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "" })
    );
  });

  it("shows a system a link names first, as Open systems names it, ready to boot on a click of its tile, downloading nothing before; the click boots it", async () => {
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("floppy"))
    );
    setSetting("v86Folder", FOLDER);
    mockLibraryLinkedItem = { address: KOLIBRIOS_ADDRESS, title: "A system" };
    await mount();

    expect([
      headings(),
      container.querySelector("section.linked-item .note")?.textContent,
      mockDownloadFromAutonomi.mock.calls.length,
      mockArgument.mock.calls,
    ]).toStrictEqual([
      ["KolibriOS", "Open systems (2)"],
      "Opened from a link: press it to boot.",
      0,
      [[ID, "libraryLinkedItem", undefined]],
    ]);

    await press("Boot KolibriOS");

    expect(mockFiles.get(KOLIBRIOS_PATH)).toBe("floppy");
    expect(mockArgument).toHaveBeenLastCalledWith(ID, "url", KOLIBRIOS_PATH);
  });

  it("saves a system a link names, that no catalog lists, as the kind the link says: a CD", async () => {
    setSetting("v86Folder", FOLDER);
    mockLibraryLinkedItem = {
      address: ADDRESS,
      system: "cdrom",
      title: "FreeDOS",
    };
    await mount();

    expect(
      container.querySelector("section.linked-item .tile .system")?.textContent
    ).toBe("CD image");

    await press("Boot FreeDOS");

    expect(mockArgument).toHaveBeenLastCalledWith(
      ID,
      "url",
      `${FOLDER}/FreeDOS.iso`
    );
  });

  it("boots the folder's copy for the item asked for, downloading nothing", async () => {
    setSetting("v86Folder", FOLDER);
    await holdLinux();
    mockLibraryItem = LINUX_ITEM;
    await mount();

    expect(mockDownloadFromAutonomi).not.toHaveBeenCalled();
    expect(mockArgument.mock.calls).toStrictEqual([
      [ID, "libraryItem", undefined],
      [ID, "url", LINUX_PATH],
    ]);
  });

  it("boots the item asked for under the request's own title and format when no catalog lists it (Open systems unreachable)", async () => {
    serveCatalogs([]);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("kernel"))
    );
    setSetting("v86Folder", FOLDER);
    mockLibraryItem = LINUX_ITEM;
    await mount();
    await flush();

    expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(1);
    expect(mockFiles.get(LINUX_PATH)).toBe("kernel");
    expect(mockArgument).toHaveBeenLastCalledWith(ID, "url", LINUX_PATH);
    expect(readRecent(RECENT_KEY)).toMatchObject([
      { system: "Linux kernel", title: "Linux" },
    ]);
  });

  it("lists an operating systems catalog and the folder's disk images by their kinds, and what runs", async () => {
    setSetting("v86Folder", FOLDER);
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Mine.json",
      serializeCatalog(sampleCatalog("systems", "Mine"))
    );
    mockFiles.set(`${FOLDER}/FreeDOS.iso`, "CD001");
    mockFiles.set(`${FOLDER}/MS-DOS.img`, "floppy");
    mockFiles.set(`${FOLDER}/Tiny.bin`, "kernel");
    mockFiles.set(`${FOLDER}/readme.txt`, "text");
    await mount();

    expect(headings()).toStrictEqual([
      "Open systems (2)",
      "Mine (1)",
      "Your disk images (3)",
    ]);
    expect(badges()).toStrictEqual([
      "Disk image",
      "Linux kernel",
      "CD image",
      "CD image",
      "Disk image",
      "Linux kernel",
    ]);

    await press(texts.systemsLabel);

    expect(
      [...container.querySelectorAll("tbody tr")].map((row) =>
        [...row.querySelectorAll("td")].map(({ textContent }) => textContent)
      )
    ).toStrictEqual([
      ["CD image", ".iso", "cdrom"],
      ["Disk image", ".img, .dsk", "fda or hda, by its size"],
      ["Linux kernel", ".bin", "bzimage"],
    ]);
  });

  it("lists the catalogs in Catalogs, in the bar, with Virtual x86's words: Open systems (the OS's, two systems, with Hide), then Mine (the user's, with Edit, which opens it in the Catalog Crafter, and Remove)", async () => {
    const mine = "/Users/Public/Documents/Catalogs/Mine.json";

    setSetting("v86Folder", FOLDER);
    mockFiles.set(mine, serializeCatalog(sampleCatalog("systems", "Mine")));
    await mount();
    await press(CATALOGS_LABEL);

    expect(headings()).toStrictEqual(["Systems catalogs (2)"]);
    expect(
      [...container.querySelectorAll("section.catalogs li")].map((row) => [
        row.querySelector(".name")?.textContent,
        row.querySelector(".where")?.textContent,
        [...row.querySelectorAll("button")].map(({ title }) => title),
      ])
    ).toStrictEqual([
      [
        "Open systems",
        `open-systems.json · ${WITH_THE_OS_TEXT} · 2 systems · ${getFormattedSize(Buffer.byteLength(OPEN_SYSTEMS))}`,
        [`${HIDE_LABEL} Open systems`],
      ],
      [
        "Mine",
        `Mine.json · /Users/Public/Documents/Catalogs · 1 system · ${getFormattedSize(mockFiles.get(mine)?.length)}`,
        [`${EDIT_LABEL} Mine`, `${REMOVE_LABEL} Mine`],
      ],
    ]);
    expect(texts.noCatalogs).toBe(
      "No systems catalogs yet. Import one, or make one in the Catalog Crafter."
    );

    await press(`${EDIT_LABEL} Mine`);

    expect(mockOpen).toHaveBeenCalledWith("CatalogCrafter", { url: mine });
  });

  it("downloads a disk image from an address, at most 512 MB, into the folder, named as chosen, and boots it", async () => {
    setSetting("v86Folder", FOLDER);
    mockPickFile.mockResolvedValue([`${FOLDER}/FreeDOS.iso`]);
    await mount();
    await press(texts.downloadLabel);

    const field = container.querySelector(
      "[aria-label='Autonomi address to download']"
    ) as HTMLInputElement;

    expect(field.placeholder).toBe("Autonomi Address");

    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(field, ADDRESS);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Download");

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
      ADDRESS,
      expect.objectContaining({ maxBytes: MAX_IMAGE_BYTES })
    );
    expect(MAX_IMAGE_BYTES).toBe(512 * 1024 ** 2);
    expect(mockFiles.get(`${FOLDER}/FreeDOS.iso`)).toBe("ISO");
    expect(mockArgument).toHaveBeenCalledWith(
      ID,
      "url",
      `${FOLDER}/FreeDOS.iso`
    );
  });

  it("marks no tile, and offers no Start fresh, while no system has a saved state", async () => {
    await mount();

    expect(marks()).toStrictEqual([]);
    expect(
      container.querySelector(`[title='${FRESH_LABEL} Linux']`)
    ).toBeNull();
  });

  it("marks a system with a saved state Resumes, where it is listed and under Recently used, and offers Start fresh: it asks first, then discards the save and its picture, and says so", async () => {
    mockFiles.set(LINUX_SAVE, "state");
    mockFiles.set(LINUX_SAVE_ICON, "png");
    setSetting("v86Folder", FOLDER);
    await holdLinux();
    await mount();
    await press("Boot Linux");

    expect([
      headings(),
      marks(),
      container.querySelectorAll(`[title='${FRESH_LABEL} Linux']`).length,
      question(),
    ]).toStrictEqual([
      [texts.recentTitle, "Open systems (2)", "Your disk images (1)"],
      ["Resumes", "Resumes", "Resumes"],
      3,
      undefined,
    ]);

    await press(`${FRESH_LABEL} Linux`);

    expect(question()).toBe(
      "Start Linux fresh? Its saved state is lost: it boots from scratch next time."
    );

    await answer(CANCEL_LABEL);

    expect([question(), mockFiles.has(LINUX_SAVE), marks()]).toStrictEqual([
      undefined,
      true,
      ["Resumes", "Resumes", "Resumes"],
    ]);

    await press(`${FRESH_LABEL} Linux`);
    await answer(FRESH_LABEL);

    expect([
      question(),
      mockFiles.has(LINUX_SAVE),
      mockFiles.has(LINUX_SAVE_ICON),
      marks(),
      message(),
    ]).toStrictEqual([
      undefined,
      false,
      false,
      [],
      "Linux boots from scratch next time: its saved state is gone.",
    ]);
    expect(mockArgument).toHaveBeenCalledTimes(1);
  });
});

describe("the Virtual x86 window", () => {
  beforeEach(() => {
    setUpWindow();
    mockAskingFresh = false;
    mockMaximized = false;
    mockUserSized = false;
    mockLibraryItem = undefined;
    mockFiles.clear();
    resetSettings();
    loadSettings({});
    resetDefaultCatalogs();
    serveCatalogs([]);
    removeFetch = installServedFetch();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    removeFetch();
  });

  it("boots its disk image under a bar with the image's name and the way back to the library, which leaves the machine", async () => {
    mockUrl = LINUX_PATH;
    await mount();

    expect(mockUseV86).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: LINUX_PATH })
    );
    expect([
      container.querySelector(".playbar span")?.textContent,
      container.querySelector("[aria-label='Text screen']") !== null,
      container.querySelector(".setup") !== null,
    ]).toStrictEqual(["Linux.bin", true, false]);

    await press(BACK_LABEL);

    expect(mockShowLibrary).toHaveBeenCalledTimes(1);
  });

  it("offers Start fresh on the bar, which asks the machine first; the question, under the bar, names the image, and its answers start fresh or cancel", async () => {
    mockUrl = LINUX_PATH;
    await mount();

    expect(question()).toBeUndefined();

    await press(FRESH_LABEL);

    expect([
      mockAskFresh.mock.calls.length,
      mockStartFresh.mock.calls.length,
    ]).toStrictEqual([1, 0]);

    mockAskingFresh = true;
    await mount();

    const bar = [...container.querySelectorAll(".playbar button")].find(
      ({ textContent }) => textContent === FRESH_LABEL
    ) as HTMLButtonElement;

    expect([
      question(),
      bar.disabled,
      container
        .querySelector(".top > [role=alertdialog]")
        ?.getAttribute("aria-label"),
    ]).toStrictEqual([
      "Start Linux.bin fresh? The machine's state now and its saved state are lost: it boots again from scratch.",
      true,
      FRESH_LABEL,
    ]);

    await answer(CANCEL_LABEL);

    expect(mockCancelFresh).toHaveBeenCalledTimes(1);

    await answer(FRESH_LABEL);

    expect([
      mockStartFresh.mock.calls.length,
      mockShowLibrary.mock.calls.length,
    ]).toStrictEqual([1, 0]);
  });

  it("gives the window the library's size each time the library shows, whatever size a machine's screen or the user left it in; a machine's screen sizes it meanwhile", async () => {
    mockUrl = "";
    await mount();
    await mount();

    expect(mockSizeWindow.mock.calls).toStrictEqual([
      [LIBRARY_SIZE.height, LIBRARY_SIZE.width],
    ]);

    mockUrl = LINUX_PATH;
    await mount();

    expect(mockSizeWindow).toHaveBeenCalledTimes(1);

    mockUrl = "";
    await mount();

    expect(mockSizeWindow).toHaveBeenCalledTimes(2);
  });

  it("keeps a maximized window maximized as the library shows: it gives it no size, nor once it is restored", async () => {
    mockMaximized = true;
    mockUrl = "";
    await mount();
    mockMaximized = false;
    await mount();

    expect(mockSizeWindow).not.toHaveBeenCalled();

    mockUrl = LINUX_PATH;
    await mount();
    mockUrl = "";
    await mount();

    expect(mockSizeWindow.mock.calls).toStrictEqual([
      [LIBRARY_SIZE.height, LIBRARY_SIZE.width],
    ]);
  });

  it("offers Actual size on the bar while the window has the user's size, which gives the window the size of the machine's screen again", async () => {
    mockUrl = LINUX_PATH;
    await mount();

    expect(actualSizeButton()?.disabled).toBe(true);

    mockUserSized = true;
    await mount();
    await press(ACTUAL_SIZE_LABEL);

    expect([
      actualSizeButton()?.disabled,
      mockActualSize.mock.calls.length,
    ]).toStrictEqual([false, 1]);
  });

  describe("and the bar's Copy share link", () => {
    const writeText = jest.fn<Promise<void>, [string]>();

    beforeEach(() => {
      resetSyncRecords();
      clearRecent(RECENT_KEY);
      writeText.mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: (text: string) => writeText(text) },
      });
    });

    afterEach(() => {
      delete (navigator as { clipboard?: unknown }).clipboard;
    });

    it("comes after Actual size, off while the OS knows of no public copy of the disk image, its tooltip saying why", async () => {
      mockUrl = LINUX_PATH;
      await mount();

      expect(
        [...container.querySelectorAll(".playbar button")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([
        BACK_LABEL,
        FRESH_LABEL,
        ACTUAL_SIZE_LABEL,
        COPY_SHARE_LINK_LABEL,
      ]);
      expect([shareButton()?.disabled, shareButton()?.title]).toStrictEqual([
        true,
        "No share link: the OS knows of no public copy of this disk image on the Autonomi network. Boot it from its catalog, or upload it.",
      ]);
    });

    it("copies the link that opens Virtual x86 at the disk image, under the name the library booted it by, else its file's, with the kind it boots as: a Linux kernel's bzimage, a CD's cdrom, a floppy's img", async () => {
      await holdLinux();
      noteRecent(RECENT_KEY, {
        source: { path: LINUX_PATH },
        system: "Linux kernel",
        title: "Linux",
      });
      mockUrl = LINUX_PATH;
      await mount();
      await press(COPY_SHARE_LINK_LABEL);

      expect(shareButton()?.textContent).toBe(LINK_COPIED_TEXT);

      await onNetwork(`${FOLDER}/FreeDOS.iso`, ADDRESS);
      mockUrl = `${FOLDER}/FreeDOS.iso`;
      await mount();
      await press(COPY_SHARE_LINK_LABEL);
      await onNetwork(`${FOLDER}/MS-DOS.img`, KOLIBRIOS_ADDRESS);
      mockUrl = `${FOLDER}/MS-DOS.img`;
      await mount();
      await press(COPY_SHARE_LINK_LABEL);

      expect(writeText.mock.calls).toStrictEqual([
        [
          `${PUBLIC_OS_URL}?app=v86&address=${LINUX_ADDRESS}&system=bzimage&title=Linux`,
        ],
        [
          `${PUBLIC_OS_URL}?app=v86&address=${ADDRESS}&system=cdrom&title=FreeDOS`,
        ],
        [
          `${PUBLIC_OS_URL}?app=v86&address=${KOLIBRIOS_ADDRESS}&system=img&title=MS-DOS`,
        ],
      ]);
    });
  });

  it("shows its library for a catalog handed to it as its file (the Catalog Crafter's Open in Virtual x86), boots nothing, and lists the catalog under the folder question and once the folder is chosen", async () => {
    clearRecent(RECENT_KEY);
    mockUrl = "/Users/Public/Documents/Catalogs/My systems.json";
    mockFiles.set(mockUrl, serializeCatalog(sampleCatalog("systems")));
    await mount();

    expect(mockUseV86).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "" })
    );
    expect([
      Boolean(container.querySelector(".playbar")),
      Boolean(container.querySelector(".setup")),
      headings(),
    ]).toStrictEqual([false, true, ["My systems (1)"]]);

    await press(texts.defaultFolderLabel);

    expect(headings()).toStrictEqual(["My systems (1)"]);
  });
});

describe("the Virtual x86 library as data", () => {
  it("boots a CD's .iso, a floppy's or a hard disk's .img or .dsk, and a Linux kernel's .bin, named by their kinds", () => {
    expect(
      ["FreeDOS.ISO", "dos.img", "old.dsk", "linux.bin", "readme.txt"].map(
        (name) => systemOfFile(V86_LIBRARY, name)
      )
    ).toStrictEqual([
      "CD image",
      "Disk image",
      "Disk image",
      "Linux kernel",
      undefined,
    ]);
  });

  it("saves a system from a catalog under its title, with the extension its format says (a format bin, BIN or bzimage, or the kind's name, a Linux kernel: .bin, which boots as a bzimage), else its type's, else as a disk image", () => {
    const source = { address: ADDRESS };

    expect([
      itemFileName(V86_LIBRARY, { source, system: "iso", title: "FreeDOS" }),
      itemFileName(V86_LIBRARY, { source, system: "bin", title: "Tiny" }),
      itemFileName(V86_LIBRARY, { source, system: "BIN", title: "Tiny" }),
      itemFileName(V86_LIBRARY, { source, system: "bzimage", title: "Tiny" }),
      itemFileName(V86_LIBRARY, {
        source,
        system: "Linux kernel",
        title: "Tiny",
      }),
      itemFileName(V86_LIBRARY, { source, system: "img", title: "MS-DOS" }),
      itemFileName(V86_LIBRARY, {
        contentType: "application/x-iso9660-image",
        source,
        title: "ReactOS",
      }),
      itemFileName(V86_LIBRARY, { source, title: "MS-DOS 6.22" }),
      itemFileName(V86_LIBRARY, {
        source,
        system: LINUX_ITEM.system,
        title: LINUX_ITEM.title,
      }),
      itemFileName(V86_LIBRARY, { source, system: "img", title: "KolibriOS" }),
    ]).toStrictEqual([
      "FreeDOS.iso",
      "Tiny.bin",
      "Tiny.bin",
      "Tiny.bin",
      "Tiny.bin",
      "MS-DOS.img",
      "ReactOS.iso",
      "MS-DOS 6.22.img",
      "Linux.bin",
      "KolibriOS.img",
    ]);
  });

  it("gives a title that ends in the extension already no second one", () => {
    const source = { address: ADDRESS };

    expect([
      itemFileName(V86_LIBRARY, { source, system: "bin", title: "linux.bin" }),
      itemFileName(V86_LIBRARY, {
        source,
        system: "iso",
        title: "FreeDOS.ISO",
      }),
      itemFileName(V86_LIBRARY, { source, title: "dos.img" }),
    ]).toStrictEqual(["linux.bin", "FreeDOS.ISO", "dos.img"]);
  });

  it("knows the folder's copy of what is at an address by the OS's record of it, not by its name", async () => {
    resetSyncRecords();

    const fs = { readdir: () => Promise.resolve(["Linux.bin", "Other.bin"]) };

    await expect(
      heldCopyOf(fs, FOLDER, LINUX_ADDRESS)
    ).resolves.toBeUndefined();

    await recordUploaded({
      address: LINUX_ADDRESS,
      blake3: "ab".repeat(32),
      contentType: "application/octet-stream",
      mtimeMs: 1000,
      name: "Other.bin",
      path: `${FOLDER}/Other.bin`,
      size: 6,
      uploadedAt: 1000,
    });

    await expect(
      Promise.all([
        heldCopyOf(fs, FOLDER, LINUX_ADDRESS),
        heldCopyOf(fs, "", LINUX_ADDRESS),
        heldCopyOf(
          { readdir: () => Promise.reject(new Error("ENOENT")) },
          FOLDER,
          LINUX_ADDRESS
        ),
      ])
    ).resolves.toStrictEqual([`${FOLDER}/Other.bin`, undefined, undefined]);
  });
});
