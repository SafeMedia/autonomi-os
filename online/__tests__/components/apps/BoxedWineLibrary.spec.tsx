import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  installServedFetch,
  serveCatalogs,
} from "__tests__/utils/apps/servedCatalogs";
import BoxedWine from "components/apps/BoxedWine";
import { BOXEDWINE_LIBRARY } from "components/apps/BoxedWine/library";
import type * as UseBoxedWineModule from "components/apps/BoxedWine/useBoxedWine";
import { serializeCatalog } from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as AddressModule from "components/system/Library/address";
import { COPY_SHARE_LINK_LABEL } from "components/system/Library/CopyShareLink";
import {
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
import type * as FileSyncModule from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import type * as ListPointer from "utils/apps/listPointer";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import { getFormattedSize } from "utils/functions";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const { texts } = BOXEDWINE_LIBRARY;
const RECENT_KEY = BOXEDWINE_LIBRARY.recentKey;
const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const ID = "BoxedWine";
const FOLDER = "/Users/Public/Documents/Programs";

const mockFiles = new Map<string, string>();
const mockArgument = jest.fn();
const mockUseBoxedWine = jest.fn<void, [{ url: string }]>();
const mockSetTitle = jest.fn<void, [string, string]>();
const mockOpen = jest.fn<void, [string, { url: string }?]>();
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>();
const mockStart = jest.fn<
  Promise<void>,
  [Blob, { contentType: string; name: string; path?: string }, string, unknown?]
>(() => Promise.resolve());
const mockDownloadFromAutonomi = jest.fn<Promise<Uint8Array>, [string]>();
const mockAddressOfBytes = jest.fn<Promise<string>, [Uint8Array]>(() =>
  Promise.resolve(ADDRESS)
);
const mockExistsOnAutonomi = jest.fn<Promise<boolean>, [string]>(() =>
  Promise.resolve(false)
);
const mockRecordUploaded = jest.fn(() => Promise.resolve(true));
let mockUrl: string;
let mockLibraryCatalog: LibraryCatalogRequest | undefined;
let mockLibraryLinkedItem: LibraryRequest | undefined;

const fsActions = {
  deletePath: (path: string) => {
    mockFiles.delete(path);

    return Promise.resolve(true);
  },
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
      libraryCatalog: mockLibraryCatalog,
      libraryLinkedItem: mockLibraryLinkedItem,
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
jest.mock<Partial<typeof UseBoxedWineModule>>(
  "components/apps/BoxedWine/useBoxedWine",
  () => ({
    __esModule: true,
    default: (props: { url: string }) => mockUseBoxedWine(props),
  })
);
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
        cancel: jest.fn(),
        copyAddress: jest.fn(),
        decline: jest.fn(),
        discard: jest.fn(),
        held: false,
        openInBrowser: jest.fn(),
        pay: jest.fn(),
        reset: jest.fn(),
        resume: jest.fn(),
        start: mockStart,
        status: { state: "idle" },
      }) as unknown as UploadFlowModule.AutonomiUploadFlow,
  })
);
jest.mock<Partial<typeof AddressModule>>(
  "components/system/Library/address",
  () => ({
    addressOfBytes: (bytes: Uint8Array) => mockAddressOfBytes(bytes),
    existsOnAutonomi: (address: string) => mockExistsOnAutonomi(address),
  })
);
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (file: AutonomiSource.AutonomiFileRef) => {
    if (typeof file !== "string") throw new TypeError("Not an address");

    return mockDownloadFromAutonomi(file);
  },
}));
jest.mock<Partial<typeof FileSyncState>>("utils/apps/fileSyncState", () => ({
  ...jest.requireActual<typeof FileSyncState>("utils/apps/fileSyncState"),
  refreshSyncRecord: () => Promise.resolve(),
  removeSyncRecord: () => Promise.resolve(),
}));
jest.mock<Partial<typeof FileSyncModule>>("utils/apps/fileSync", () => ({
  ...jest.requireActual<typeof FileSyncModule>("utils/apps/fileSync"),
  recordUploaded: () => mockRecordUploaded(),
}));

jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  readPointerState: () => Promise.resolve(undefined),
}));

let container: HTMLDivElement;
let root: Root;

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
        <BoxedWine id={ID} />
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

const message = (): string =>
  container.querySelector(".message")?.textContent ?? "";

describe("the BoxedWine library", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockUrl = "";
    clearRecent(RECENT_KEY);
    resetSettings();
    loadSettings({});
    mockPickFile.mockResolvedValue([`${FOLDER}/Notepad.exe`]);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("ZIP"))
    );
    mockExistsOnAutonomi.mockResolvedValue(false);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    mockLibraryCatalog = undefined;
    mockLibraryLinkedItem = undefined;
  });

  it("asks for the programs folder first; Use Documents/Programs sets it, and the library comes", async () => {
    await mount();

    expect(container.querySelector(".setup")?.textContent).toContain(
      "Choose a folder for your programs"
    );

    await press(texts.defaultFolderLabel);

    expect(container.querySelector(".setup")).toBeNull();
    expect(headings()).toStrictEqual(["Your programs (0)"]);
    expect(container.textContent).toContain(texts.noItems);
  });

  it("shows a programs catalog a link names first, read from the network, and runs none of its programs by itself", async () => {
    setSetting("boxedWineFolder", FOLDER);
    mockLibraryCatalog = { address: ADDRESS, title: "Jane's tools" };
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(
        Buffer.from(serializeCatalog(sampleCatalog("programs", "Tools")))
      )
    );
    await mount();

    expect([
      headings(),
      container.querySelector("section.linked .note")?.textContent,
    ]).toStrictEqual([["Tools (1)", "Your programs (0)"], LINKED_TEXT]);
    expect(mockArgument.mock.calls).toStrictEqual([
      [ID, "libraryCatalog", undefined],
    ]);
    expect(mockUseBoxedWine).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "" })
    );
  });

  it("shows a program a link names first, ready to run on a click of its tile, downloading nothing before; the click runs it, saved as the kind the link says", async () => {
    setSetting("boxedWineFolder", FOLDER);
    mockLibraryLinkedItem = {
      address: ADDRESS,
      system: "wine",
      title: "Notepad++",
    };
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("MZ"))
    );
    await mount();

    expect([
      headings(),
      container.querySelector("section.linked-item .note")?.textContent,
      container.querySelector("section.linked-item .tile .system")?.textContent,
      mockDownloadFromAutonomi.mock.calls.length,
      mockArgument.mock.calls,
    ]).toStrictEqual([
      ["Notepad++", "Your programs (0)"],
      "Opened from a link: press it to run.",
      "Windows program",
      0,
      [[ID, "libraryLinkedItem", undefined]],
    ]);

    await press("Run Notepad++");

    expect(mockFiles.get(`${FOLDER}/Notepad++.exe`)).toBe("MZ");
    expect(mockArgument).toHaveBeenLastCalledWith(
      ID,
      "url",
      `${FOLDER}/Notepad++.exe`
    );
  });

  it("lists each programs catalog and the folder's programs as tiles, with their kinds, and runs one on a click", async () => {
    setSetting("boxedWineFolder", FOLDER);
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Office.json",
      serializeCatalog(sampleCatalog("programs", "Office"))
    );
    mockFiles.set(`${FOLDER}/Notepad.exe`, "MZ");
    mockFiles.set(`${FOLDER}/Paint.zip`, "PK");
    await mount();

    expect(headings()).toStrictEqual(["Office (1)", "Your programs (2)"]);
    expect(
      [...container.querySelectorAll(".tile .system")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual(["win32", "Windows program", "Zipped program"]);

    await press("Run Notepad");

    expect(mockArgument).toHaveBeenCalledWith(
      ID,
      "url",
      `${FOLDER}/Notepad.exe`
    );
    expect(readRecent(RECENT_KEY).map(({ title }) => title)).toStrictEqual([
      "Notepad",
    ]);
  });

  it("shows the programs used before first, what runs, and the way back to the library while a program runs", async () => {
    setSetting("boxedWineFolder", FOLDER);
    mockFiles.set(`${FOLDER}/Notepad.exe`, "MZ");
    await mount();
    await press("Run Notepad");

    expect(headings()[0]).toBe(texts.recentTitle);

    await press(texts.systemsLabel);
    expect(
      [...container.querySelectorAll("tbody tr")].map((row) =>
        [...row.querySelectorAll("td")].map(({ textContent }) => textContent)
      )
    ).toContainEqual(["Windows program", ".exe", "wine"]);

    mockUrl = `${FOLDER}/Notepad.exe`;
    await mount();
    await press(BACK_LABEL);

    expect(mockArgument).toHaveBeenLastCalledWith(ID, "url", "");
  });

  it("uploads a program through the OS's flow, from BoxedWine, when the network lacks it; says so and records it when it has it", async () => {
    setSetting("boxedWineFolder", FOLDER);
    mockFiles.set(`${FOLDER}/Notepad.exe`, "MZ");
    await mount();
    await press(texts.uploadLabel);

    expect(mockExistsOnAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockStart.mock.calls[0].slice(1, 3)).toStrictEqual([
      {
        contentType: "application/octet-stream",
        name: "Notepad.exe",
        path: `${FOLDER}/Notepad.exe`,
      },
      BOXEDWINE_LIBRARY.sourceName,
    ]);

    mockExistsOnAutonomi.mockResolvedValue(true);
    await press(texts.uploadLabel);

    expect(message()).toBe(texts.alreadyOnAutonomi(ADDRESS));
    expect(mockRecordUploaded).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it("downloads a program from an address into the folder, named as chosen, and runs it", async () => {
    setSetting("boxedWineFolder", FOLDER);
    mockPickFile.mockResolvedValue([`${FOLDER}/Paint.zip`]);
    await mount();
    await press(texts.downloadLabel);

    const field = container.querySelector(
      "[aria-label='Autonomi address to download']"
    ) as HTMLInputElement;

    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(field, ADDRESS);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Download");

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockPickFile.mock.calls[0][0]).toMatchObject({
      directory: FOLDER,
      mode: "save",
    });
    expect(mockFiles.get(`${FOLDER}/Paint.zip`)).toBe("ZIP");
    expect(mockArgument).toHaveBeenCalledWith(ID, "url", `${FOLDER}/Paint.zip`);
  });
});

const shareButton = (): HTMLButtonElement | null =>
  container.querySelector(".playbar button.share");

describe("the bar of BoxedWine while a program runs", () => {
  const { recordUploaded: recordOnNetwork, resetSyncRecords } =
    jest.requireActual<typeof FileSyncModule>("utils/apps/fileSync");
  const writeText = jest.fn<Promise<void>, [string]>();
  const onNetwork = (path: string, address: string): Promise<boolean> => {
    mockFiles.set(path, "program");

    return recordOnNetwork({
      address,
      blake3: "ab".repeat(32),
      contentType: "application/octet-stream",
      mtimeMs: 1000,
      name: path.slice(path.lastIndexOf("/") + 1),
      path,
      size: "program".length,
      uploadedAt: 1000,
    });
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockUrl = `${FOLDER}/Notepad.exe`;
    clearRecent(RECENT_KEY);
    resetSettings();
    loadSettings({});
    resetSyncRecords();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => writeText(text) },
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  it("has Copy share link beside the way back to the library, off while the OS knows of no public copy of the program, its tooltip saying why", async () => {
    await mount();

    expect(
      [...container.querySelectorAll(".playbar button")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual([BACK_LABEL, COPY_SHARE_LINK_LABEL]);
    expect([shareButton()?.disabled, shareButton()?.title]).toStrictEqual([
      true,
      "No share link: the OS knows of no public copy of this program on the Autonomi network. Run it from its catalog, or upload it.",
    ]);
  });

  it("copies the link that opens BoxedWine at the program, under the name the library ran it by, else its file's, with its kind: wine for one .exe, zip for a program's folder", async () => {
    await onNetwork(`${FOLDER}/Notepad.exe`, ADDRESS);
    noteRecent(RECENT_KEY, {
      source: { path: `${FOLDER}/Notepad.exe` },
      system: "Windows program",
      title: "Notepad",
    });
    await mount();
    await press(COPY_SHARE_LINK_LABEL);

    expect(shareButton()?.textContent).toBe(LINK_COPIED_TEXT);

    await onNetwork(`${FOLDER}/paint-2.zip`, "b".repeat(64));
    mockUrl = `${FOLDER}/paint-2.zip`;
    await mount();
    await press(COPY_SHARE_LINK_LABEL);

    expect(writeText.mock.calls).toStrictEqual([
      [
        `${PUBLIC_OS_URL}?app=boxedwine&address=${ADDRESS}&system=wine&title=Notepad`,
      ],
      [
        `${PUBLIC_OS_URL}?app=boxedwine&address=${"b".repeat(64)}&system=zip&title=paint-2`,
      ],
    ]);
  });
});

describe("the BoxedWine library with the OS's default catalogs", () => {
  let removeFetch: () => void;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockUrl = "";
    clearRecent(RECENT_KEY);
    resetSettings();
    loadSettings({});
    localStorage.removeItem(HIDDEN_CATALOGS_KEY);
    resetDefaultCatalogs();
    serveCatalogs([
      {
        app: "Emulator",
        id: "homebrew-games",
        kind: "games",
        text: serializeCatalog(sampleCatalog("games", "Homebrew games")),
        title: "Homebrew games",
      },
      {
        app: "BoxedWine",
        id: "open-source-programs",
        kind: "programs",
        text: serializeCatalog(
          sampleCatalog("programs", "Open-source programs")
        ),
        title: "Open-source programs",
      },
    ]);
    removeFetch = installServedFetch();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    removeFetch();
  });

  it("shows those of its own kind alone, with Hide, before the folder is chosen and first after", async () => {
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Office.json",
      serializeCatalog(sampleCatalog("programs", "Office"))
    );
    await mount();

    expect(headings()).toStrictEqual(["Open-source programs (1)"]);

    await press(texts.defaultFolderLabel);

    expect(headings()).toStrictEqual([
      "Open-source programs (1)",
      "Office (1)",
    ]);
    expect(
      container.querySelector(`[title='${HIDE_LABEL} Open-source programs']`)
    ).not.toBeNull();
  });

  it("shows a catalog handed to it as its file (the Catalog Crafter's Open in BoxedWine) first under the folder question, runs nothing, and lists it first once the folder is chosen", async () => {
    mockUrl = "/Users/Public/Documents/Catalogs/My programs.json";
    mockFiles.set(mockUrl, serializeCatalog(sampleCatalog("programs")));
    await mount();

    expect(mockUseBoxedWine).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "" })
    );
    expect([
      Boolean(container.querySelector(".setup")),
      Boolean(container.querySelector(".playbar")),
      headings(),
    ]).toStrictEqual([
      true,
      false,
      ["My programs (1)", "Open-source programs (1)"],
    ]);

    await press(texts.defaultFolderLabel);

    expect(headings()).toStrictEqual([
      "My programs (1)",
      "Open-source programs (1)",
    ]);
  });

  it("says why a games catalog handed to it lists nothing, and which app shows it", async () => {
    mockUrl = "/Users/Public/Documents/Catalogs/My games.json";
    mockFiles.set(mockUrl, serializeCatalog(sampleCatalog("games")));
    await mount();

    expect(
      container.querySelector("section[aria-label='My games.json'] .empty")
        ?.textContent
    ).toBe(
      "That is a games catalog, not a programs catalog: Emulator shows those."
    );
  });

  it("lists the catalogs in Catalogs, in the bar, with BoxedWine's words: Open-source programs (the OS's, with Hide), then Office (the user's, with Edit, which opens it in the Catalog Crafter, and Remove)", async () => {
    const office = "/Users/Public/Documents/Catalogs/Office.json";

    setSetting("boxedWineFolder", FOLDER);
    mockFiles.set(
      office,
      serializeCatalog(sampleCatalog("programs", "Office"))
    );
    await mount();
    await press(CATALOGS_LABEL);

    expect(headings()).toStrictEqual(["Program catalogs (2)"]);
    expect(
      [...container.querySelectorAll("section.catalogs li")].map((row) => [
        row.querySelector(".name")?.textContent,
        row.querySelector(".where")?.textContent,
        [...row.querySelectorAll("button")].map(({ title }) => title),
      ])
    ).toStrictEqual([
      [
        "Open-source programs",
        expect.stringContaining(
          `open-source-programs.json · ${WITH_THE_OS_TEXT} · 1 program · `
        ),
        [`${HIDE_LABEL} Open-source programs`],
      ],
      [
        "Office",
        `Office.json · /Users/Public/Documents/Catalogs · 1 program · ${getFormattedSize(mockFiles.get(office)?.length)}`,
        [`${EDIT_LABEL} Office`, `${REMOVE_LABEL} Office`],
      ],
    ]);
    expect(texts.noCatalogs).toBe(
      "No program catalogs yet. Import one, or make one in the Catalog Crafter."
    );

    await press(`${EDIT_LABEL} Office`);

    expect(mockOpen).toHaveBeenCalledWith("CatalogCrafter", { url: office });
  });
});
