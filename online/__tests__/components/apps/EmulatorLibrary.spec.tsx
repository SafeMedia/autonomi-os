import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  installServedFetch,
  serveCatalogs,
  type ServedCatalog,
} from "__tests__/utils/apps/servedCatalogs";
import { serializeCatalog } from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import Emulator from "components/apps/Emulator";
import { EMULATOR_LIBRARY } from "components/apps/Emulator/library/config";
import type * as UseEmulatorModule from "components/apps/Emulator/useEmulator";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as AddressModule from "components/system/Library/address";
import { COPY_SHARE_LINK_LABEL } from "components/system/Library/CopyShareLink";
import {
  CANCEL_LABEL,
  CATALOGS_LABEL,
  CHOOSE_FILE_LABEL,
  EDIT_LABEL,
  FOLLOWED_MARK,
  HIDDEN_CATALOGS_LABEL,
  HIDE_LABEL,
  IMPORT_LABEL,
  REMOVE_LABEL,
  SHARE_LABEL,
  SHOW_HIDDEN_LABEL,
  SHOW_LABEL,
} from "components/system/Library/Library";
import {
  clearRecent,
  noteRecent,
  readRecent,
} from "components/system/Library/recent";
import { BACK_LABEL } from "components/system/Library/StyledShell";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  LINKED_TEXT,
  removedText,
  removeQuestion,
  WITH_THE_OS_TEXT,
} from "components/system/Library/texts";
import {
  type LibraryCatalogRequest,
  type LibraryRequest,
} from "components/system/Library/types";
import { CHANGES_SETTLE_MS } from "components/system/Library/useLibrary";
import type * as FileSystemContext from "contexts/fileSystem";
import { noteFileChange } from "contexts/fileSystem/fileChanges";
import type * as ProcessContext from "contexts/process";
import type * as UploadFlowModule from "hooks/useAutonomiUploadFlow";
import defaultTheme from "styles/defaultTheme";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  importedText,
  listedText,
  otherKindText,
} from "utils/apps/catalogImport";
import {
  HIDDEN_CATALOGS_KEY,
  resetDefaultCatalogs,
} from "utils/apps/defaultCatalogs";
import type * as FileSyncModule from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import {
  FOLLOWED_CATALOGS_KEY,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import { getFormattedSize } from "utils/functions";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const { texts } = EMULATOR_LIBRARY;
const RECENT_KEY = EMULATOR_LIBRARY.recentKey;

const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const ID = "Emulator";
const FOLDER = "/Users/Public/Documents/Games";
const MINE = "/Users/Public/Documents/Catalogs/My games.json";

const mockFiles = new Map<string, string>();
const mockArgument = jest.fn();
const mockUseEmulator = jest.fn<void, [{ url: string }]>();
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
const mockRecordUploaded = jest.fn<
  Promise<boolean>,
  [Parameters<typeof FileSyncModule.recordUploaded>[0]]
>(() => Promise.resolve(true));
let mockUrl: string;
let mockLibraryCatalog: LibraryCatalogRequest | undefined;
let mockLibraryItem: LibraryRequest | undefined;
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
      libraryItem: mockLibraryItem,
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
jest.mock<Partial<typeof UseEmulatorModule>>(
  "components/apps/Emulator/useEmulator",
  () => ({
    __esModule: true,
    default: (props: { url: string }) => mockUseEmulator(props),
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
  () => ({
    __esModule: true,
    default: () => mockPickFile,
  })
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
  recordUploaded: (
    record: Parameters<typeof FileSyncModule.recordUploaded>[0]
  ) => mockRecordUploaded(record),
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
        <Emulator id={ID} />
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

const typeInto = (selector: string, text: string): void => {
  const field = container.querySelector(selector) as HTMLInputElement;

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const openRows = (): string[] =>
  [
    ["download", "Autonomi address to download"],
    ["import", "Autonomi address of a catalog"],
  ]
    .filter(
      ([, label]) => container.querySelector(`[aria-label='${label}']`) !== null
    )
    .map(([row]) => row);

const headings = (): string[] =>
  [...container.querySelectorAll("section h2")].map(
    ({ textContent }) => textContent ?? ""
  );

const message = (): string =>
  container.querySelector(".message")?.textContent ?? "";

const catalogRows = (
  group = ""
): { buttons: string[]; mark?: string; title: string; where: string }[] =>
  [
    ...container.querySelectorAll(
      group === "hidden"
        ? "section.catalogs.hidden-rows li"
        : "section.catalogs:not(.hidden-rows) li"
    ),
  ].map((row) => ({
    buttons: [...row.querySelectorAll("button")].map(({ title }) => title),
    mark: row.querySelector(".followed")?.textContent ?? undefined,
    title: row.querySelector(".name")?.textContent ?? "",
    where: row.querySelector(".where")?.textContent ?? "",
  }));

const question = (): string | undefined =>
  container.querySelector("[role=alertdialog] p")?.textContent ?? undefined;

const answer = async (label: string): Promise<void> => {
  const button = [
    ...container.querySelectorAll<HTMLButtonElement>(
      "[role=alertdialog] button"
    ),
  ].find(({ textContent }) => textContent === label);

  if (!button) throw new Error(`No ${label} answer`);

  act(() => button.click());
  await flush();
};

const shareButton = (): HTMLButtonElement | null =>
  container.querySelector(".playbar button.share");

const said = (): (null | string | undefined)[] => [
  shareButton()?.textContent,
  shareButton()?.title,
  container.querySelector(".playbar [role=status]")?.textContent,
];

const settle = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, CHANGES_SETTLE_MS + 20);
      })
  );
  await flush();
};

describe("the emulator's library", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockUrl = "";
    clearRecent(RECENT_KEY);
    resetSettings();
    loadSettings({});
    mockPickFile.mockResolvedValue([`${FOLDER}/Pong.nes`]);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("ROM"))
    );
    mockExistsOnAutonomi.mockResolvedValue(false);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    mockLibraryCatalog = undefined;
    mockLibraryItem = undefined;
    mockLibraryLinkedItem = undefined;
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  it("asks for the ROM folder first; Use Documents/Games sets it, and the library comes", async () => {
    await mount();

    expect(container.querySelector(".setup")?.textContent).toContain(
      "Choose a folder for your ROMs"
    );

    await press(texts.defaultFolderLabel);

    expect(container.querySelector(".setup")).toBeNull();
    expect(headings()).toStrictEqual(["Your ROMs (0)"]);
    expect(container.textContent).toContain(texts.noItems);
  });

  it("lists each games catalog and the folder's ROMs as tiles, with their systems, and plays one on a click", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Arcade.json",
      serializeCatalog(sampleCatalog("games", "Arcade"))
    );
    mockFiles.set(`${FOLDER}/Pong.nes`, "NES");
    await mount();

    expect(headings()).toStrictEqual(["Arcade (1)", "Your ROMs (1)"]);
    expect(
      [...container.querySelectorAll(".tile .system")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual([
      "Nintendo Entertainment System",
      "Nintendo Entertainment System",
    ]);

    await press("Play Pong");

    expect(mockArgument).toHaveBeenCalledWith(ID, "url", `${FOLDER}/Pong.nes`);
    expect(readRecent(RECENT_KEY).map(({ title }) => title)).toStrictEqual([
      "Pong",
    ]);
  });

  it("says where a catalog's game should be when its file is not in the OS, and plays nothing", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Arcade.json",
      serializeCatalog(sampleCatalog("games", "Arcade"))
    );
    await mount();
    await press("Play Your first game");

    expect(message()).toBe(texts.notFound("/Users/Public/Downloads/game.nes"));
    expect(mockArgument).not.toHaveBeenCalled();
  });

  it("shows the games played before first, and the way back to the library while a game plays", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(`${FOLDER}/Pong.nes`, "NES");
    await mount();
    await press("Play Pong");

    expect(headings()[0]).toBe(texts.recentTitle);

    mockUrl = `${FOLDER}/Pong.nes`;
    await mount();
    await press(BACK_LABEL);

    expect(mockArgument).toHaveBeenLastCalledWith(ID, "url", "");
  });

  it("lists the supported systems with their ROM files and cores", async () => {
    setSetting("emulatorFolder", FOLDER);
    await mount();
    await press(texts.systemsLabel);

    const rows = [...container.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll("td")].map(({ textContent }) => textContent)
    );

    expect(rows.length).toBeGreaterThan(15);
    expect(rows).toContainEqual([
      "Nintendo Entertainment System",
      ".nes",
      "nes",
    ]);
    expect(rows).toContainEqual(["Nintendo Game Boy Advance", ".gba", "gba"]);
  });

  it("uploads a ROM of the OS through the OS's flow, from the emulator, when the network lacks it", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(`${FOLDER}/Pong.nes`, "NES");
    await mount();
    await press(texts.uploadLabel);

    expect(mockAddressOfBytes).toHaveBeenCalledTimes(1);
    expect(mockExistsOnAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockStart.mock.calls[0].slice(1, 3)).toStrictEqual([
      {
        contentType: "application/octet-stream",
        name: "Pong.nes",
        path: `${FOLDER}/Pong.nes`,
      },
      EMULATOR_LIBRARY.sourceName,
    ]);
  });

  it("says that a ROM is on Autonomi already, records it, and uploads nothing", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(`${FOLDER}/Pong.nes`, "NES");
    mockExistsOnAutonomi.mockResolvedValue(true);
    await mount();
    await press(texts.uploadLabel);

    expect(message()).toBe(texts.alreadyOnAutonomi(ADDRESS));
    expect(mockRecordUploaded).toHaveBeenCalledTimes(1);
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("downloads a ROM from an address into the folder, named as chosen, and plays it", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockPickFile.mockResolvedValue([`${FOLDER}/Tetris.gb`]);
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
    expect(mockFiles.get(`${FOLDER}/Tetris.gb`)).toBe("ROM");
    expect(mockArgument).toHaveBeenCalledWith(ID, "url", `${FOLDER}/Tetris.gb`);
  });

  it("downloads a ROM into the folder chosen in Save As, not the library's", async () => {
    const desktop = "/Users/Public/Desktop";

    setSetting("emulatorFolder", FOLDER);
    mockPickFile.mockResolvedValue([`${desktop}/Tetris.gb`]);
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

    expect(mockFiles.get(`${desktop}/Tetris.gb`)).toBe("ROM");
    expect(mockFiles.has(`${FOLDER}/Tetris.gb`)).toBe(false);
    expect(mockArgument).toHaveBeenCalledWith(
      ID,
      "url",
      `${desktop}/Tetris.gb`
    );
  });

  it("names its buttons Upload ROM to Autonomi, Download ROM and Import ROM catalog, and opens one footer row at a time", async () => {
    setSetting("emulatorFolder", FOLDER);
    await mount();

    expect([
      texts.uploadLabel,
      texts.downloadLabel,
      texts.importLabel,
    ]).toStrictEqual([
      "Upload ROM to Autonomi",
      "Download ROM",
      "Import ROM catalog",
    ]);
    expect(openRows()).toStrictEqual([]);

    await press(texts.importLabel);

    expect(openRows()).toStrictEqual(["import"]);

    await press(texts.downloadLabel);

    expect(openRows()).toStrictEqual(["download"]);

    await press(texts.downloadLabel);

    expect(openRows()).toStrictEqual([]);
  });

  it("imports a games catalog from an address into Documents/Catalogs, with its sync record, and lists it", async () => {
    const catalog = sampleCatalog("games", "Jane's games");
    const path = "/Users/Public/Documents/Catalogs/Jane's games.json";

    setSetting("emulatorFolder", FOLDER);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from(serializeCatalog(catalog)))
    );
    await mount();
    await press(texts.importLabel);
    typeInto("[aria-label='Autonomi address of a catalog']", ADDRESS);
    await press(IMPORT_LABEL);

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockFiles.get(path)).toBe(serializeCatalog(catalog));
    expect(mockRecordUploaded).toHaveBeenCalledTimes(1);
    expect(message()).toBe(
      importedText({ catalog, followed: false, path, state: "imported" })
    );
    expect(headings()).toStrictEqual(["Jane's games (1)"]);
  });

  it("refuses a catalog of another kind from an address, and saves nothing", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(
        Buffer.from(serializeCatalog(sampleCatalog("programs", "Tools")))
      )
    );
    await mount();
    await press(texts.importLabel);
    typeInto("[aria-label='Autonomi address of a catalog']", ADDRESS);
    await press(IMPORT_LABEL);

    expect(message()).toBe(otherKindText("programs", "games"));
    expect(
      [...mockFiles.keys()].some((file) =>
        file.startsWith("/Users/Public/Documents/Catalogs/")
      )
    ).toBe(false);
    expect(headings()).toStrictEqual(["Your ROMs (0)"]);
  });

  it("imports a catalog that is a file of the OS by copying it into Documents/Catalogs, and says so of one listed already", async () => {
    const catalog = sampleCatalog("games", "Arcade");
    const copy = "/Users/Public/Documents/Catalogs/Arcade.json";

    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(
      "/Users/Public/Documents/Old/Arcade.json",
      serializeCatalog(catalog)
    );
    mockPickFile.mockResolvedValue(["/Users/Public/Documents/Old/Arcade.json"]);
    await mount();
    await press(texts.importLabel);
    await press(CHOOSE_FILE_LABEL);

    expect(mockPickFile.mock.calls[0][0]).toMatchObject({
      mode: "open",
      title: texts.importTitle,
      types: [".json"],
    });
    expect([
      mockFiles.get(copy),
      mockRecordUploaded.mock.calls.length,
    ]).toStrictEqual([serializeCatalog(catalog), 0]);
    expect(headings()).toStrictEqual(["Arcade (1)"]);

    mockPickFile.mockResolvedValue([copy]);
    await press(CHOOSE_FILE_LABEL);

    expect([
      message(),
      mockFiles.has("/Users/Public/Documents/Catalogs/Arcade (1).json"),
    ]).toStrictEqual([listedText(copy), false]);
  });

  it("says in Catalogs, in the bar, that there are no ROM catalogs yet, with the import row open under it; Library comes back to the tiles", async () => {
    setSetting("emulatorFolder", FOLDER);
    await mount();

    expect(openRows()).toStrictEqual([]);

    await press(CATALOGS_LABEL);

    expect([
      texts.noCatalogs,
      container.querySelector("section.catalogs .empty")?.textContent,
    ]).toStrictEqual([
      "No ROM catalogs yet. Import one, or make one in the Catalog Crafter.",
      texts.noCatalogs,
    ]);
    expect(headings()).toStrictEqual(["ROM catalogs (0)"]);
    expect([
      openRows(),
      [...container.querySelectorAll(".bar [aria-pressed='true']")].map(
        ({ textContent }) => textContent
      ),
    ]).toStrictEqual([["import"], [CATALOGS_LABEL, texts.importLabel]]);

    await press("Library");

    expect(headings()).toStrictEqual(["Your ROMs (0)"]);
  });

  it("imports a games catalog from the Catalogs view, which lists it at once, with Edit and Remove", async () => {
    const catalog = serializeCatalog(sampleCatalog("games", "Jane's games"));

    setSetting("emulatorFolder", FOLDER);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from(catalog))
    );
    await mount();
    await press(CATALOGS_LABEL);
    typeInto("[aria-label='Autonomi address of a catalog']", ADDRESS);
    await press(IMPORT_LABEL);

    expect(catalogRows()).toStrictEqual([
      {
        buttons: [`${EDIT_LABEL} Jane's games`, `${REMOVE_LABEL} Jane's games`],
        mark: undefined,
        title: "Jane's games",
        where: `Jane's games.json · /Users/Public/Documents/Catalogs · 1 game · ${getFormattedSize(catalog.length)}`,
      },
    ]);
  });

  it("shows a games catalog a link names first, read from the network and kept nowhere, with Import, and Share in Catalogs, the link to the emulator", async () => {
    const catalog = serializeCatalog(sampleCatalog("games", "Jane's games"));
    const writeText = jest.fn(() => Promise.resolve());

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    setSetting("emulatorFolder", FOLDER);
    mockLibraryCatalog = { address: ADDRESS, title: "Homebrew" };
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from(catalog))
    );
    await mount();

    expect([
      headings(),
      container.querySelector("section.linked .note")?.textContent,
      [...mockFiles.keys()],
    ]).toStrictEqual([["Jane's games (1)", "Your ROMs (0)"], LINKED_TEXT, []]);
    expect(mockArgument).toHaveBeenCalledWith(ID, "libraryCatalog", undefined);

    await press(CATALOGS_LABEL);

    expect(catalogRows()[0].buttons).toStrictEqual([
      `${IMPORT_LABEL} Jane's games`,
      `${SHARE_LABEL} Jane's games`,
    ]);

    await press(`${SHARE_LABEL} Jane's games`);

    expect(writeText).toHaveBeenCalledWith(
      `${PUBLIC_OS_URL}?app=emulator&catalog=${ADDRESS}&title=Jane%27s+games`
    );
  });

  it("shows a game a link names first, ready to play on a click of its tile, downloading nothing before; the click plays it, saved as the system the link says", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockLibraryLinkedItem = {
      address: ADDRESS,
      system: "snes",
      title: "Mario",
    };
    await mount();

    expect([
      headings(),
      container.querySelector("section.linked-item .note")?.textContent,
      container.querySelector("section.linked-item .tile .system")?.textContent,
      mockDownloadFromAutonomi.mock.calls.length,
      mockArgument.mock.calls,
    ]).toStrictEqual([
      ["Mario", "Your ROMs (0)"],
      "Opened from a link: press it to play.",
      "Super Nintendo Entertainment System",
      0,
      [[ID, "libraryLinkedItem", undefined]],
    ]);

    await press("Play Mario");

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockFiles.get(`${FOLDER}/Mario.sfc`)).toBe("ROM");
    expect(mockArgument).toHaveBeenLastCalledWith(
      ID,
      "url",
      `${FOLDER}/Mario.sfc`
    );
  });

  it("plays the item the window was opened for (the process's libraryItem) as soon as the library lists it, and takes it off the process", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockLibraryItem = { address: ADDRESS, system: "nes", title: "Pong" };
    await mount();

    expect(mockArgument.mock.calls).toStrictEqual([
      [ID, "libraryItem", undefined],
      [ID, "url", `${FOLDER}/Pong.nes`],
    ]);
  });
});

describe("the emulator's bar while a game plays", () => {
  const ROM = `${FOLDER}/pong-v2.nes`;
  const { recordUploaded: recordOnNetwork, resetSyncRecords } =
    jest.requireActual<typeof FileSyncModule>("utils/apps/fileSync");
  const RECORD = {
    blake3: "ab".repeat(32),
    contentType: "application/octet-stream",
    mtimeMs: 1000,
    name: "pong-v2.nes",
    path: ROM,
    size: 3,
    uploadedAt: 1000,
  };
  const writeText = jest.fn<Promise<void>, [string]>();

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockFiles.set(ROM, "ROM");
    mockUrl = ROM;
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

  it("sits beside the way back to the library, off while the OS knows of no public copy of the ROM, its tooltip saying why: a file of this computer alone, or a private one", async () => {
    await mount();

    expect(
      [...container.querySelectorAll(".playbar button")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual([BACK_LABEL, COPY_SHARE_LINK_LABEL]);
    expect([shareButton()?.disabled, shareButton()?.title]).toStrictEqual([
      true,
      "No share link: the OS knows of no public copy of this ROM on the Autonomi network. Play it from its catalog, or upload it.",
    ]);

    await act(() => recordOnNetwork({ ...RECORD, dataMap: "AAAA" }));

    expect(shareButton()?.disabled).toBe(true);
  });

  it("copies the link that opens the emulator at the ROM, under the name the library played it by and with its system's core, and says so for a moment", async () => {
    noteRecent(RECENT_KEY, {
      source: { path: ROM },
      system: "Nintendo Entertainment System",
      title: "Pong Deluxe",
    });
    await mount();
    await act(() => recordOnNetwork({ ...RECORD, address: ADDRESS }));

    expect([shareButton()?.disabled, said()]).toStrictEqual([
      false,
      [COPY_SHARE_LINK_LABEL, "", ""],
    ]);

    await press(COPY_SHARE_LINK_LABEL);

    expect(writeText.mock.calls).toStrictEqual([
      [
        `${PUBLIC_OS_URL}?app=emulator&address=${ADDRESS}&system=nes&title=Pong+Deluxe`,
      ],
    ]);
    expect(said()).toStrictEqual([LINK_COPIED_TEXT, "", LINK_COPIED_TEXT]);

    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 2100);
        })
    );

    expect(said()).toStrictEqual([COPY_SHARE_LINK_LABEL, "", ""]);
  });

  it("looks for a ROM the OS keeps no address for on the network by its bytes a moment after it starts, and found, turns on with the record the ROM then has", async () => {
    mockExistsOnAutonomi.mockResolvedValueOnce(true);
    mockRecordUploaded.mockImplementationOnce((record) =>
      recordOnNetwork(record)
    );
    await mount();

    expect([
      shareButton()?.disabled,
      mockAddressOfBytes.mock.calls.length,
    ]).toStrictEqual([true, 0]);

    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 2300);
        })
    );

    expect([
      shareButton()?.disabled,
      mockAddressOfBytes.mock.calls.length,
      mockExistsOnAutonomi.mock.calls,
    ]).toStrictEqual([false, 1, [[ADDRESS]]]);
  });

  it("names a ROM the library did not play by its file's name, and a system whose core names another first by its extension, as the library knows it again: a Game Boy Color game's gbc", async () => {
    const color = `${FOLDER}/Tetris DX.gbc`;

    mockUrl = color;
    await act(() =>
      recordOnNetwork({
        ...RECORD,
        address: ADDRESS,
        name: "Tetris DX.gbc",
        path: color,
      })
    );
    await mount();
    await press(COPY_SHARE_LINK_LABEL);

    expect(writeText.mock.calls).toStrictEqual([
      [
        `${PUBLIC_OS_URL}?app=emulator&address=${ADDRESS}&system=gbc&title=Tetris+DX`,
      ],
    ]);
  });

  it("says so when the browser refuses the clipboard", async () => {
    writeText.mockRejectedValueOnce(new Error("Not allowed"));
    await act(() => recordOnNetwork({ ...RECORD, address: ADDRESS }));
    await mount();
    await press(COPY_SHARE_LINK_LABEL);

    expect(said()).toStrictEqual([
      LINK_NOT_COPIED_TEXT,
      "",
      LINK_NOT_COPIED_TEXT,
    ]);
  });
});

describe("the emulator's library with the OS's default games catalogs", () => {
  const GAME = "Pong Deluxe";
  const HOMEBREW: ServedCatalog = {
    app: "Emulator",
    id: "homebrew-games",
    kind: "games",
    text: (() => {
      const catalog = sampleCatalog("games", "Homebrew games");

      return serializeCatalog({
        ...catalog,
        items: [
          {
            ...catalog.items[0],
            id: "g-homebrewgame01",
            size: 3,
            source: { address: ADDRESS },
            title: GAME,
          },
        ],
      });
    })(),
    title: "Homebrew games",
  };
  const PROGRAMS: ServedCatalog = {
    app: "BoxedWine",
    id: "open-source-programs",
    kind: "programs",
    text: serializeCatalog(sampleCatalog("programs", "Open-source programs")),
    title: "Open-source programs",
  };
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
    serveCatalogs([PROGRAMS, HOMEBREW]);
    removeFetch = installServedFetch();
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("ROM"))
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    removeFetch();
  });

  it("shows them before a folder is chosen, under the question, asks for the folder before a game is played, and plays the game pressed once the folder is chosen, not pressed again", async () => {
    await mount();

    expect(container.querySelector(".setup")?.textContent).toContain(
      "Choose a folder for your ROMs"
    );
    expect(headings()).toStrictEqual(["Homebrew games (1)"]);

    await press(`Play ${GAME}`);

    expect([
      message(),
      mockDownloadFromAutonomi.mock.calls.length,
    ]).toStrictEqual([texts.chooseFolderFirst, 0]);

    await press(texts.defaultFolderLabel);

    expect(
      mockDownloadFromAutonomi.mock.calls.map(([address]) => address)
    ).toStrictEqual([ADDRESS]);
    expect(mockArgument).toHaveBeenLastCalledWith(
      ID,
      "url",
      expect.stringMatching(new RegExp(`^${FOLDER}/${GAME}\\.`))
    );
  });

  it("lists them first, each with Hide, then the user's catalogs and the folder's ROMs", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Arcade.json",
      serializeCatalog(sampleCatalog("games", "Arcade"))
    );
    mockFiles.set(`${FOLDER}/Pong.nes`, "NES");
    await mount();

    expect(headings()).toStrictEqual([
      "Homebrew games (1)",
      "Arcade (1)",
      "Your ROMs (1)",
    ]);
    expect(
      [
        ...container.querySelectorAll<HTMLButtonElement>(
          "section button.small"
        ),
      ].map(({ title }) => title)
    ).toStrictEqual([`${HIDE_LABEL} Homebrew games`]);
  });

  it("gives an empty folder no section beside them, as beside a catalog of the user's", async () => {
    setSetting("emulatorFolder", FOLDER);
    await mount();

    expect(headings()).toStrictEqual(["Homebrew games (1)"]);
  });

  it("hides one under Show hidden catalogs, kept in this browser, and Show brings it back; nothing is deleted", async () => {
    setSetting("emulatorFolder", FOLDER);
    await mount();
    await press(`${HIDE_LABEL} Homebrew games`);

    expect(headings()).toStrictEqual(["Your ROMs (0)"]);
    expect(
      JSON.parse(localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? "{}")
    ).toStrictEqual({
      "Emulator:homebrew-games": true,
    });

    await press(SHOW_HIDDEN_LABEL);
    await press(`${SHOW_LABEL} Homebrew games`);

    expect(headings()).toStrictEqual(["Homebrew games (1)"]);
    expect(container.textContent).not.toContain(SHOW_HIDDEN_LABEL);
  });

  it("plays a game of one from the network, kept in the folder", async () => {
    setSetting("emulatorFolder", FOLDER);
    await mount();
    await press(`Play ${GAME}`);

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(ADDRESS);
    expect(mockFiles.get(`${FOLDER}/${GAME}.nes`)).toBe("ROM");
    expect(mockArgument).toHaveBeenCalledWith(
      ID,
      "url",
      `${FOLDER}/${GAME}.nes`
    );
  });

  it("leaves out one whose file is not the one the index lists", async () => {
    serveCatalogs([{ ...HOMEBREW, sha256: "0".repeat(64) }]);
    setSetting("emulatorFolder", FOLDER);
    await mount();

    expect(headings()).toStrictEqual(["Your ROMs (0)"]);
  });

  it("shows a catalog handed to it as its file (the Catalog Crafter's Open in Emulator) first under the folder question, plays nothing, and lists it first once the folder is chosen", async () => {
    mockUrl = MINE;
    mockFiles.set(MINE, serializeCatalog(sampleCatalog("games")));
    await mount();

    expect(mockUseEmulator).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: "" })
    );
    expect([
      Boolean(container.querySelector(".setup")),
      Boolean(container.querySelector(".playbar")),
      headings(),
    ]).toStrictEqual([true, false, ["My games (1)", "Homebrew games (1)"]]);

    await press(texts.defaultFolderLabel);

    expect(headings()).toStrictEqual(["My games (1)", "Homebrew games (1)"]);
  });

  it("keeps the catalog it was handed, from anywhere in the OS, listed first when it shows again after one of its games", async () => {
    const elsewhere = "/Users/Public/Documents/Old/Mine.json";

    setSetting("emulatorFolder", FOLDER);
    mockFiles.set(elsewhere, serializeCatalog(sampleCatalog("games", "Mine")));
    mockFiles.set("/Users/Public/Downloads/game.nes", "NES");
    mockUrl = elsewhere;
    await mount();
    await press("Play Your first game");

    expect(mockArgument).toHaveBeenLastCalledWith(
      ID,
      "url",
      "/Users/Public/Downloads/game.nes"
    );

    mockUrl = "/Users/Public/Downloads/game.nes";
    await mount();
    mockUrl = "";
    await mount();

    expect(headings()).toStrictEqual([
      "Mine (1)",
      texts.recentTitle,
      "Homebrew games (1)",
    ]);
  });

  it("says in its section why a file handed to it lists nothing, with no tiles", async () => {
    mockUrl = "/Users/Public/Desktop/notes.json";
    mockFiles.set(mockUrl, "not JSON");
    await mount();

    expect(headings()).toStrictEqual(["notes.json", "Homebrew games (1)"]);
    expect(
      container.querySelector("section[aria-label='notes.json']")?.textContent
    ).toBe("notes.jsonThat file is not a catalog: it is not a JSON file.");
  });

  it("lists a catalog saved while it shows once the changes stop, and one removed no more; it reads nothing again for a change elsewhere", async () => {
    const arcade = "/Users/Public/Documents/Catalogs/Arcade.json";

    setSetting("emulatorFolder", FOLDER);
    await mount();
    mockFiles.set(arcade, serializeCatalog(sampleCatalog("games", "Arcade")));
    noteFileChange({ path: arcade, type: "changed" });
    noteFileChange({
      folder: "/Users/Public/Documents/Catalogs",
      newFile: "Arcade.json",
      type: "folder",
    });
    await settle();

    expect(headings()).toStrictEqual(["Homebrew games (1)", "Arcade (1)"]);

    const reads = jest.spyOn(fsActions, "readdir");

    noteFileChange({
      path: "/Users/Public/Documents/notes.txt",
      type: "changed",
    });
    await settle();

    expect(reads).not.toHaveBeenCalled();

    mockFiles.delete(arcade);
    noteFileChange({ path: arcade, type: "removed" });
    await settle();
    reads.mockRestore();

    expect(headings()).toStrictEqual(["Homebrew games (1)"]);
  });

  it("gives the window the emulator's own title as its library shows", async () => {
    setSetting("emulatorFolder", FOLDER);
    mockUrl = `${FOLDER}/Pong.nes`;
    await mount();
    mockSetTitle.mockClear();
    mockUrl = "";
    await mount();

    expect(mockSetTitle).toHaveBeenLastCalledWith(ID, "Emulator");
  });

  describe("in its Catalogs view", () => {
    const CATALOGS = "/Users/Public/Documents/Catalogs";
    const ARCADE = `${CATALOGS}/Arcade.json`;

    beforeEach(() => {
      setSetting("emulatorFolder", FOLDER);
      mockFiles.set(ARCADE, serializeCatalog(sampleCatalog("games", "Arcade")));
    });

    it("lists one row per catalog: Homebrew games (the OS's, with Hide), then Arcade (the user's, with Edit and Remove), each with the kind's icon, its file, where it is, its games and its size; the folder's ROMs are no catalog", async () => {
      mockFiles.set(`${FOLDER}/Pong.nes`, "NES");
      await mount();
      await press(CATALOGS_LABEL);

      expect(headings()).toStrictEqual(["ROM catalogs (2)"]);
      expect(catalogRows()).toStrictEqual([
        {
          buttons: [`${HIDE_LABEL} Homebrew games`],
          mark: undefined,
          title: "Homebrew games",
          where: `homebrew-games.json · ${WITH_THE_OS_TEXT} · 1 game · ${getFormattedSize(Buffer.byteLength(HOMEBREW.text))}`,
        },
        {
          buttons: [`${EDIT_LABEL} Arcade`, `${REMOVE_LABEL} Arcade`],
          mark: undefined,
          title: "Arcade",
          where: `Arcade.json · ${CATALOGS} · 1 game · ${getFormattedSize(mockFiles.get(ARCADE)?.length)}`,
        },
      ]);
      expect(
        [...container.querySelectorAll("section.catalogs li img")].map((img) =>
          img.getAttribute("src")
        )
      ).toStrictEqual([
        expect.stringContaining("emulator"),
        expect.stringContaining("emulator"),
      ]);
      expect(container.querySelector(".tiles")).toBeNull();
    });

    it("hides a default catalog from its row into Hidden catalogs, where Show brings it back; nothing is deleted", async () => {
      await mount();
      await press(CATALOGS_LABEL);
      await press(`${HIDE_LABEL} Homebrew games`);

      expect([
        headings(),
        catalogRows().map(({ title }) => title),
      ]).toStrictEqual([
        ["ROM catalogs (1)", `${HIDDEN_CATALOGS_LABEL} (1)`],
        ["Arcade"],
      ]);
      expect(
        catalogRows("hidden").map(({ buttons, title, where }) => [
          title,
          where.split(" · ")[0],
          buttons,
        ])
      ).toStrictEqual([
        [
          "Homebrew games",
          "homebrew-games.json",
          [`${SHOW_LABEL} Homebrew games`],
        ],
      ]);
      expect(
        JSON.parse(localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? "{}")
      ).toStrictEqual({ "Emulator:homebrew-games": true });
      expect(
        [
          ...(container.querySelector(
            `section[aria-label='${HIDDEN_CATALOGS_LABEL}']`
          )?.classList ?? []),
        ].filter((name) => ["collapse", "hidden", "invisible"].includes(name))
      ).toStrictEqual([]);

      await press(`${SHOW_LABEL} Homebrew games`);

      expect([
        catalogRows().map(({ title }) => title),
        catalogRows("hidden"),
      ]).toStrictEqual([["Homebrew games", "Arcade"], []]);
    });

    it("says that there are no ROM catalogs yet once the last one is hidden, the hidden group still under it", async () => {
      mockFiles.delete(ARCADE);
      await mount();
      await press(CATALOGS_LABEL);
      await press(`${HIDE_LABEL} Homebrew games`);

      expect(
        container.querySelector("section.catalogs .empty")?.textContent
      ).toBe(texts.noCatalogs);
      expect(catalogRows("hidden").map(({ title }) => title)).toStrictEqual([
        "Homebrew games",
      ]);
    });

    it("opens a catalog of the user's in the Catalog Crafter from its Edit, at its file", async () => {
      await mount();
      await press(CATALOGS_LABEL);
      await press(`${EDIT_LABEL} Arcade`);

      expect(mockOpen).toHaveBeenCalledWith("CatalogCrafter", { url: ARCADE });
      expect(mockFiles.has(ARCADE)).toBe(true);
    });

    it("asks, along the bottom, before a catalog of the user's is removed, naming its file and folder; Cancel keeps the file", async () => {
      const deletes = jest.spyOn(fsActions, "deletePath");

      await mount();
      await press(CATALOGS_LABEL);

      expect(question()).toBeUndefined();

      await press(`${REMOVE_LABEL} Arcade`);

      expect([
        question(),
        removeQuestion("Arcade", "Arcade.json", CATALOGS),
      ]).toStrictEqual([
        `Remove Arcade? Its file, Arcade.json, is deleted from ${CATALOGS}.`,
        `Remove Arcade? Its file, Arcade.json, is deleted from ${CATALOGS}.`,
      ]);

      await answer(CANCEL_LABEL);

      expect([
        question(),
        mockFiles.has(ARCADE),
        deletes.mock.calls.length,
      ]).toStrictEqual([undefined, true, 0]);
      expect(catalogRows().map(({ title }) => title)).toStrictEqual([
        "Homebrew games",
        "Arcade",
      ]);
      deletes.mockRestore();
    });

    it("removes a catalog of the user's once the question is answered Remove: its file is deleted, its folder told, the catalog listed no more, and it says so", async () => {
      const deletes = jest.spyOn(fsActions, "deletePath");
      const updates = jest.spyOn(fsActions, "updateFolder");

      await mount();
      await press(CATALOGS_LABEL);
      await press(`${REMOVE_LABEL} Arcade`);
      await answer(REMOVE_LABEL);

      expect(deletes).toHaveBeenCalledWith(ARCADE);
      expect(updates).toHaveBeenCalledWith(CATALOGS, undefined, "Arcade.json");
      expect([question(), mockFiles.has(ARCADE)]).toStrictEqual([
        undefined,
        false,
      ]);
      expect(catalogRows().map(({ title }) => title)).toStrictEqual([
        "Homebrew games",
      ]);
      expect(message()).toBe(removedText("Arcade"));
      deletes.mockRestore();
      updates.mockRestore();
    });

    it("says so when the catalog's file could not be deleted, and keeps it listed", async () => {
      const deletes = jest
        .spyOn(fsActions, "deletePath")
        .mockResolvedValue(false);

      await mount();
      await press(CATALOGS_LABEL);
      await press(`${REMOVE_LABEL} Arcade`);
      await answer(REMOVE_LABEL);

      expect(message()).toBe("The catalog's file could not be deleted.");
      expect(catalogRows().map(({ title }) => title)).toStrictEqual([
        "Homebrew games",
        "Arcade",
      ]);
      deletes.mockRestore();
    });

    it("lists the catalog handed to it first, with Edit alone: a file of the OS, but not one to remove from here", async () => {
      mockUrl = MINE;
      mockFiles.set(MINE, serializeCatalog(sampleCatalog("games")));
      await mount();
      await press(CATALOGS_LABEL);

      expect(
        catalogRows().map(({ buttons, title }) => [title, buttons])
      ).toStrictEqual([
        ["My games", [`${EDIT_LABEL} My games`]],
        ["Homebrew games", [`${HIDE_LABEL} Homebrew games`]],
        ["Arcade", [`${EDIT_LABEL} Arcade`, `${REMOVE_LABEL} Arcade`]],
      ]);

      await press(`${EDIT_LABEL} My games`);

      expect(mockOpen).toHaveBeenCalledWith("CatalogCrafter", { url: MINE });
    });

    it("marks a catalog followed at its lasting address Followed", async () => {
      localStorage.setItem(
        FOLLOWED_CATALOGS_KEY,
        JSON.stringify([
          {
            address: ADDRESS,
            changes: [],
            counter: "1",
            mode: "follow",
            newIds: [],
            path: ARCADE,
            pointer: "1".repeat(64),
            versions: [],
            written: "2".repeat(64),
          },
        ])
      );
      resetFollowedCatalogs();
      await mount();
      await press(CATALOGS_LABEL);

      expect(
        catalogRows().map(({ mark, title }) => [title, mark])
      ).toStrictEqual([
        ["Homebrew games", undefined],
        ["Arcade", FOLLOWED_MARK],
      ]);

      localStorage.removeItem(FOLLOWED_CATALOGS_KEY);
      resetFollowedCatalogs();
    });
  });
});
