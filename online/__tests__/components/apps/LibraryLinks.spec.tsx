import type * as ReactModule from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  installServedFetch,
  serveCatalogs,
} from "__tests__/utils/apps/servedCatalogs";
import {
  type Catalog,
  emptyCatalog,
  KINDS,
  MAX_CATALOG_BYTES,
  newItem,
  parseCatalogText,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog } from "components/apps/CatalogCrafter/samples";
import { EMULATOR_LIBRARY } from "components/apps/Emulator/library/config";
import { PDF_LIBRARY } from "components/apps/PDF/library/config";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as AddressModule from "components/system/Library/address";
import Library, {
  CATALOGS_LABEL,
  EDIT_LABEL,
  HIDE_LABEL,
  IMPORT_LABEL,
  REMOVE_LABEL,
  SHARE_LABEL,
  TRY_AGAIN_LABEL,
} from "components/system/Library/Library";
import { clearRecent, readRecent } from "components/system/Library/recent";
import {
  FROM_LINK_TEXT,
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  LINKED_TEXT,
} from "components/system/Library/texts";
import { type LibraryConfig } from "components/system/Library/types";
import useLibraryLink from "components/system/Library/useLibraryLink";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import { useProcess } from "contexts/process";
import type * as UploadFlowModule from "hooks/useAutonomiUploadFlow";
import defaultTheme from "styles/defaultTheme";
import { shortAddress } from "utils/apps/autonomiLinks";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { autonomiDownloadError } from "utils/apps/autonomiSource";
import {
  CATALOG_IMPORTING_TEXT,
  importedText,
  otherKindText,
} from "utils/apps/catalogImport";
import { withLasting } from "utils/apps/catalogLasting";
import {
  HIDDEN_CATALOGS_KEY,
  resetDefaultCatalogs,
} from "utils/apps/defaultCatalogs";
import {
  recordUploaded,
  resetSyncRecords,
  syncSnapshot,
} from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import {
  FOLLOWED_CATALOGS_KEY,
  followedCatalogs,
  resetFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import type * as ListPointer from "utils/apps/listPointer";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import { getFormattedSize } from "utils/functions";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const mockCover = jest.fn((name: string) =>
  Promise.resolve(`data:image/jpeg;base64,${name.length}`)
);
const CONFIG: LibraryConfig = {
  ...PDF_LIBRARY,
  coverOf: (name) => mockCover(name),
  titleOf: () => Promise.resolve(undefined),
};
const { texts } = CONFIG;
const ID = "PDF";
const FOLDER = "/Users/Public/Documents/PDFs";
const CATALOGS = "/Users/Public/Documents/Catalogs";
const LINKED =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const BOOK = "a".repeat(64);
const SECOND_BOOK = "b".repeat(64);
const PDF = "%PDF-1.7";

const SHARED: Catalog = (() => {
  const catalog = emptyCatalog(KINDS.documents, "Open library");

  catalog.items.push(
    newItem(KINDS.documents, "Linear Algebra", { address: BOOK }),
    newItem(KINDS.documents, "Dracula", { address: SECOND_BOOK })
  );

  return catalog;
})();
const SHARED_TEXT = serializeCatalog(SHARED);

let mockProcess: Record<string, unknown>;
const mockListeners = new Set<() => void>();
const mockSubscribe = (listener: () => void): (() => void) => {
  mockListeners.add(listener);

  return () => mockListeners.delete(listener);
};
const mockArgument = jest.fn((_id: string, key: string, value: unknown) => {
  mockProcess = { ...mockProcess, [key]: value };
  mockListeners.forEach((listener) => listener());
});
const mockSetTitle = jest.fn<void, [string, string]>();
const mockOpen = jest.fn<void, [string, { url: string }?]>();
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>();
const mockFiles = new Map<string, string>();
const mockNetwork = new Map<string, string>();
const mockDownloadFromAutonomi = jest.fn<
  Promise<Uint8Array>,
  [string, AutonomiSource.AutonomiDownloadOptions?]
>();
const mockReadPointerState = jest.fn<
  Promise<ListPointer.PointerState | undefined>,
  [string]
>();
const mockWriteText = jest.fn<Promise<void>, [string]>();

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

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => {
  const { useSyncExternalStore } =
    jest.requireActual<typeof ReactModule>("react");

  return {
    useProcess: () =>
      useSyncExternalStore(mockSubscribe, () => mockProcess) as ReturnType<
        typeof ProcessContext.useProcess
      >,
    useProcessesActions: () =>
      ({
        argument: mockArgument,
        open: mockOpen,
        title: mockSetTitle,
      }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
  };
});
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    fsActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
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
        status: { state: "idle" },
      }) as unknown as UploadFlowModule.AutonomiUploadFlow,
  })
);
jest.mock<Partial<typeof AddressModule>>(
  "components/system/Library/address",
  () => ({
    addressOfBytes: () => Promise.resolve(BOOK),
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
  readPointerState: (address: string) => mockReadPointerState(address),
}));
jest.mock<Partial<typeof FileSyncState>>("utils/apps/fileSyncState", () => ({
  ...jest.requireActual<typeof FileSyncState>("utils/apps/fileSyncState"),
  refreshSyncRecord: () => Promise.resolve(),
  removeSyncRecord: () => Promise.resolve(),
}));

const Window = (): React.JSX.Element => {
  const { libraryItem, url } = useProcess(ID);
  const link = useLibraryLink(ID, CONFIG);

  return url ? (
    <p className="viewer">{url}</p>
  ) : (
    <Library config={CONFIG} id={ID} link={link} request={libraryItem} />
  );
};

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
        <Window />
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

const linkedShown = ():
  { buttons: string[]; heading: string; said: string[] } | undefined => {
  const section = container.querySelector("section.linked");

  return section
    ? {
        buttons: [...section.querySelectorAll("button")].map(
          ({ textContent, title }) => title || (textContent ?? "")
        ),
        heading: section.querySelector("h2")?.textContent ?? "",
        said: [...section.querySelectorAll("p")].map(
          ({ textContent }) => textContent ?? ""
        ),
      }
    : undefined;
};

const catalogRows = (): { buttons: string[]; title: string; where: string }[] =>
  [...container.querySelectorAll("section.catalogs:not(.hidden-rows) li")].map(
    (row) => ({
      buttons: [...row.querySelectorAll("button")].map(({ title }) => title),
      title: row.querySelector(".name")?.textContent ?? "",
      where: row.querySelector(".where")?.textContent ?? "",
    })
  );

const holdDownload = (): PromiseWithResolvers<Uint8Array> => {
  const held = Promise.withResolvers<Uint8Array>();

  mockDownloadFromAutonomi.mockReturnValueOnce(held.promise);

  return held;
};

const bytesOf = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text));

const recordOnNetwork = (path: string, address: string): Promise<boolean> =>
  recordUploaded({
    address,
    blake3: "ab".repeat(32),
    contentType: "application/json",
    mtimeMs: 1000,
    name: path.slice(path.lastIndexOf("/") + 1),
    path,
    size: mockFiles.get(path)?.length ?? 0,
    uploadedAt: 1000,
  });

const keepCatalog = (title: string, catalog?: Catalog): string => {
  const path = `${CATALOGS}/${title}.json`;

  mockFiles.set(
    path,
    serializeCatalog(catalog ?? sampleCatalog("documents", title))
  );

  return path;
};

const LINK_TO_SHARED = { address: LINKED, title: "Shared books" };

const GAMES_ID = "Emulator";
const GAMES_FOLDER = "/Users/Public/Documents/Games";
const GAMES_TEXTS = EMULATOR_LIBRARY.texts;
const PONG = "1".repeat(64);
const SONIC = "2".repeat(64);
const ADVANCE_WARS = "3".repeat(64);
const ROM = "ROM";
const COVER = "data:image/png;base64,iVBORw0KGgo=";

const gamesCatalog = (
  title: string,
  games: readonly {
    address: string;
    cover?: string;
    system?: string;
    title: string;
  }[]
): string => {
  const catalog = emptyCatalog(KINDS.games, title);

  catalog.items.push(
    ...games.map(({ address, cover, system, title: name }) => ({
      ...newItem(KINDS.games, name, { address }),
      fields: system ? { system } : {},
      ...(cover && { image: cover }),
    }))
  );

  return serializeCatalog(catalog);
};

const JANES_GAMES = gamesCatalog("Jane's games", [
  { address: PONG, system: "nes", title: "Pong" },
  { address: SONIC, system: "segaMD", title: "Sonic" },
]);

const GamesWindow = (): React.JSX.Element => {
  const { libraryItem, url } = useProcess(GAMES_ID);
  const link = useLibraryLink(GAMES_ID, EMULATOR_LIBRARY);

  return url ? (
    <p className="viewer">{url}</p>
  ) : (
    <Library
      config={EMULATOR_LIBRARY}
      id={GAMES_ID}
      link={link}
      request={libraryItem}
    />
  );
};

const tilesOf = (
  section: Element | null
): {
  cover?: string;
  from: string;
  system?: string;
  title: string;
}[] =>
  [...(section?.querySelectorAll(".tile") ?? [])].map((tile) => ({
    cover: tile.querySelector("img")?.getAttribute("src") ?? undefined,
    from: tile.querySelector(".from")?.textContent ?? "",
    system: tile.querySelector(".system")?.textContent ?? undefined,
    title: tile.getAttribute("title") ?? "",
  }));

const mountGames = async (): Promise<void> => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <GamesWindow />
      </ThemeProvider>
    );
  });
  await flush();
};

const remount = async (): Promise<void> => {
  act(() => root.unmount());
  root = createRoot(container);
  await mountGames();
};

const linkedItemShown = ():
  | { heading: string; said: string[]; tiles: ReturnType<typeof tilesOf> }
  | undefined => {
  const section = container.querySelector("section.linked-item");

  return section
    ? {
        heading: section.querySelector("h2")?.textContent ?? "",
        said: [...section.querySelectorAll("p")].map(
          ({ textContent }) => textContent ?? ""
        ),
        tiles: tilesOf(section),
      }
    : undefined;
};

describe("the PDF viewer's library opened by links", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => mockWriteText(text) },
    });
  });

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockProcess = {};
    mockFiles.clear();
    mockNetwork.clear();
    mockNetwork.set(LINKED, SHARED_TEXT);
    mockNetwork.set(BOOK, PDF);
    mockNetwork.set(SECOND_BOOK, PDF);
    mockDownloadFromAutonomi.mockImplementation((address) => {
      const text = mockNetwork.get(address);

      return text === undefined
        ? Promise.reject(autonomiDownloadError("not-found"))
        : Promise.resolve(bytesOf(text));
    });
    mockReadPointerState.mockResolvedValue(undefined);
    mockWriteText.mockResolvedValue(undefined);
    clearRecent(CONFIG.recentKey);
    resetSyncRecords();
    localStorage.removeItem(FOLLOWED_CATALOGS_KEY);
    resetFollowedCatalogs();
    resetSettings();
    loadSettings({});
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  afterAll(() => {
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  describe("a documents catalog a link opened the PDF viewer to show", () => {
    beforeEach(() => {
      setSetting("pdfFolder", FOLDER);
      mockProcess = { libraryCatalog: LINK_TO_SHARED };
    });

    it("is, at the copy of one of the OS's own on the network, that catalog where it is: nothing read from the network, no Import, shown again if the user hid it, and the link let go", async () => {
      const removeFetch = installServedFetch();

      resetDefaultCatalogs();
      serveCatalogs([
        {
          app: "PDF",
          autonomi: LINKED,
          id: "open-library",
          kind: "documents",
          text: serializeCatalog(sampleCatalog("documents", "Open library")),
          title: "Open library",
        },
      ]);
      localStorage.setItem(
        HIDDEN_CATALOGS_KEY,
        JSON.stringify({ "PDF:open-library": true })
      );
      await mount();

      expect([
        linkedShown(),
        mockDownloadFromAutonomi.mock.calls.length,
        localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? undefined,
        headings().filter((heading) => heading.startsWith("Open library")),
      ]).toStrictEqual([undefined, 0, undefined, ["Open library (1)"]]);

      removeFetch();
      resetDefaultCatalogs();
    });

    it("is read from the network at its address as the window opens, the size capped as a catalog's, and shown first, from a link and not one of the user's catalogs, with Import; nothing is written, and the argument is taken off the process", async () => {
      keepCatalog("Classics");

      const files = new Map(mockFiles);

      await mount();

      expect(mockReadPointerState).toHaveBeenCalledWith(LINKED);
      expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
        LINKED,
        expect.objectContaining({ maxBytes: MAX_CATALOG_BYTES })
      );
      expect([headings(), linkedShown()]).toStrictEqual([
        ["Open library (2)", "Classics (1)"],
        {
          buttons: [
            `${IMPORT_LABEL} Open library`,
            "Open Linear Algebra",
            "Open Dracula",
          ],
          heading: "Open library (2)",
          said: ["Opened from a link: not in your catalogs."],
        },
      ]);
      expect([
        mockArgument.mock.calls,
        mockProcess.libraryCatalog,
      ]).toStrictEqual([[[ID, "libraryCatalog", undefined]], undefined]);
      expect([
        mockFiles,
        syncSnapshot().records.size,
        followedCatalogs(),
      ]).toStrictEqual([files, 0, []]);
    });

    it("says what is being done while it is read, under the name the link gives it, else its address, short", async () => {
      const download = holdDownload();

      await mount();

      expect(linkedShown()).toStrictEqual({
        buttons: [],
        heading: "Shared books",
        said: [LINKED_TEXT, CATALOG_IMPORTING_TEXT],
      });

      download.resolve(bytesOf(SHARED_TEXT));
      await flush();

      expect(linkedShown()?.heading).toBe("Open library (2)");

      act(() => root.unmount());
      root = createRoot(container);
      holdDownload();
      mockProcess = { libraryCatalog: { address: LINKED } };
      await mount();

      expect(linkedShown()?.heading).toBe(shortAddress(LINKED));
    });

    it("is read at the version a lasting address leads to now", async () => {
      const version = "c".repeat(64);

      mockReadPointerState.mockResolvedValue({ counter: "3", target: version });
      mockNetwork.set(version, SHARED_TEXT);
      mockNetwork.delete(LINKED);
      await mount();

      expect(
        mockDownloadFromAutonomi.mock.calls.map(([address]) => address)
      ).toStrictEqual([version]);
      expect(linkedShown()?.heading).toBe("Open library (2)");
    });

    it("is imported by Import, as the import row imports a catalog by its address, into Documents/Catalogs, and then listed with the user's catalogs, no more as the link's", async () => {
      const path = `${CATALOGS}/Open library.json`;
      const { catalog } = parseCatalogText(SHARED_TEXT) as { catalog: Catalog };

      await mount();

      expect([mockFiles.size, syncSnapshot().records.size]).toStrictEqual([
        0, 0,
      ]);

      await press(`${IMPORT_LABEL} Open library`);

      expect(mockFiles.get(path)).toBe(SHARED_TEXT);
      expect(message()).toBe(
        importedText({ catalog, followed: false, path, state: "imported" })
      );
      expect([linkedShown(), headings()]).toStrictEqual([
        undefined,
        ["Open library (2)"],
      ]);

      await press(CATALOGS_LABEL);

      expect(catalogRows()).toStrictEqual([
        {
          buttons: [
            `${EDIT_LABEL} Open library`,
            `${SHARE_LABEL} Open library`,
            `${REMOVE_LABEL} Open library`,
          ],
          title: "Open library",
          where: `Open library.json · ${CATALOGS} · 2 documents · ${getFormattedSize(SHARED_TEXT.length)}`,
        },
      ]);
    });

    it("says why it cannot be shown when it is no documents catalog, with Try again, which reads it afresh", async () => {
      mockNetwork.set(
        LINKED,
        serializeCatalog(sampleCatalog("games", "Arcade"))
      );
      await mount();

      expect(linkedShown()).toStrictEqual({
        buttons: [TRY_AGAIN_LABEL],
        heading: "Shared books",
        said: [LINKED_TEXT, otherKindText("games", "documents")],
      });

      mockNetwork.set(LINKED, SHARED_TEXT);
      await press(TRY_AGAIN_LABEL);

      expect(mockDownloadFromAutonomi).toHaveBeenCalledTimes(2);
      expect(linkedShown()?.heading).toBe("Open library (2)");
    });

    it("says in the network's words why it cannot be read, with Try again", async () => {
      mockNetwork.delete(LINKED);
      await mount();

      expect(linkedShown()).toStrictEqual({
        buttons: [TRY_AGAIN_LABEL],
        heading: "Shared books",
        said: [LINKED_TEXT, "Not found on the Autonomi network."],
      });
    });

    it("is not read while connections to the Autonomi network are off, and says so", async () => {
      setSetting("connections", "none");
      await mount();

      expect([
        linkedShown()?.said,
        mockReadPointerState.mock.calls.length,
        mockDownloadFromAutonomi.mock.calls.length,
      ]).toStrictEqual([
        [
          LINKED_TEXT,
          "Connections to the Autonomi network are off in Settings › Network.",
        ],
        0,
        0,
      ]);
    });

    it("is shown under the folder question too, before a folder is chosen, and imported from there", async () => {
      setSetting("pdfFolder", "");
      await mount();

      expect([
        Boolean(container.querySelector(".setup")),
        headings(),
      ]).toStrictEqual([true, ["Open library (2)"]]);

      await press(`${IMPORT_LABEL} Open library`);

      expect(mockFiles.has(`${CATALOGS}/Open library.json`)).toBe(true);
    });

    it("stays listed first when the library shows again after one of its PDFs opened, read once", async () => {
      await mount();
      await press("Open Linear Algebra");

      expect(container.querySelector(".viewer")?.textContent).toBe(
        `${FOLDER}/Linear Algebra.pdf`
      );

      act(() => mockArgument(ID, "url", ""));
      await flush();

      expect(headings()[0]).toBe("Open library (2)");
      expect(
        mockDownloadFromAutonomi.mock.calls.filter(
          ([address]) => address === LINKED
        )
      ).toHaveLength(1);
    });

    it("leads the Catalogs view, from a link, with Import and Share", async () => {
      keepCatalog("Classics");
      await mount();
      await press(CATALOGS_LABEL);

      expect(catalogRows()).toStrictEqual([
        {
          buttons: [
            `${IMPORT_LABEL} Open library`,
            `${SHARE_LABEL} Open library`,
          ],
          title: "Open library",
          where: `${shortAddress(LINKED)} · ${FROM_LINK_TEXT} · 2 documents · ${getFormattedSize(SHARED_TEXT.length)}`,
        },
        {
          buttons: [`${EDIT_LABEL} Classics`, `${REMOVE_LABEL} Classics`],
          title: "Classics",
          where: `Classics.json · ${CATALOGS} · 1 document · ${getFormattedSize(mockFiles.get(`${CATALOGS}/Classics.json`)?.length)}`,
        },
      ]);

      await press(`${SHARE_LABEL} Open library`);

      expect(mockWriteText).toHaveBeenCalledWith(
        `${PUBLIC_OS_URL}?app=pdf&catalog=${LINKED}&title=Open+library`
      );
    });
  });

  describe("the Catalogs view's Share", () => {
    const CLASSICS = "f".repeat(64);
    const POINTER = "d".repeat(64);
    const LASTING = "e".repeat(64);

    beforeEach(() => {
      setSetting("pdfFolder", FOLDER);
    });

    it("copies, for a catalog imported by its address, the link that opens the PDF viewer at it under its title, from the click, and says so", async () => {
      await recordOnNetwork(keepCatalog("Classics"), CLASSICS);
      await mount();
      await press(CATALOGS_LABEL);

      expect(catalogRows().map(({ buttons }) => buttons)).toStrictEqual([
        [
          `${EDIT_LABEL} Classics`,
          `${SHARE_LABEL} Classics`,
          `${REMOVE_LABEL} Classics`,
        ],
      ]);

      await press(`${SHARE_LABEL} Classics`);

      expect(mockWriteText.mock.calls).toStrictEqual([
        [`${PUBLIC_OS_URL}?app=pdf&catalog=${CLASSICS}&title=Classics`],
      ]);
      expect(message()).toBe(LINK_COPIED_TEXT);
    });

    it("shares a catalog followed at its lasting address at that address, and one published from the Catalog Crafter at the lasting address its file names", async () => {
      const followed = keepCatalog("Followed");
      const published = keepCatalog(
        "Mine",
        withLasting(sampleCatalog("documents", "Mine"), { address: LASTING })
      );

      await recordOnNetwork(followed, CLASSICS);
      await recordOnNetwork(published, "9".repeat(64));
      localStorage.setItem(
        FOLLOWED_CATALOGS_KEY,
        JSON.stringify([
          {
            address: CLASSICS,
            changes: [],
            counter: "1",
            mode: "follow",
            newIds: [],
            path: followed,
            pointer: POINTER,
            versions: [],
            written: "2".repeat(64),
          },
        ])
      );
      resetFollowedCatalogs();
      await mount();
      await press(CATALOGS_LABEL);
      await press(`${SHARE_LABEL} Followed`);
      await press(`${SHARE_LABEL} Mine`);

      expect(mockWriteText.mock.calls).toStrictEqual([
        [`${PUBLIC_OS_URL}?app=pdf&catalog=${POINTER}&title=Followed`],
        [`${PUBLIC_OS_URL}?app=pdf&catalog=${LASTING}&title=Mine`],
      ]);
    });

    it("shares one of the OS's default catalogs at the copy of it the OS names on the network, Share before Hide", async () => {
      const removeFetch = installServedFetch();
      const UPLOADED = "c".repeat(64);

      localStorage.removeItem(HIDDEN_CATALOGS_KEY);
      resetDefaultCatalogs();
      serveCatalogs([
        {
          app: "PDF",
          autonomi: UPLOADED,
          id: "open-library",
          kind: "documents",
          text: serializeCatalog(sampleCatalog("documents", "Open library")),
          title: "Open library",
        },
      ]);
      await mount();
      await press(CATALOGS_LABEL);

      expect(catalogRows().map(({ buttons }) => buttons)).toStrictEqual([
        [`${SHARE_LABEL} Open library`, `${HIDE_LABEL} Open library`],
      ]);

      await press(`${SHARE_LABEL} Open library`);

      expect(mockWriteText.mock.calls).toStrictEqual([
        [`${PUBLIC_OS_URL}?app=pdf&catalog=${UPLOADED}&title=Open+library`],
      ]);

      removeFetch();
      resetDefaultCatalogs();
    });

    it("has no Share for a default catalog the OS names no copy of on the network, nor for a catalog that is only a file of this computer, nor for a private one", async () => {
      const removeFetch = installServedFetch();

      localStorage.removeItem(HIDDEN_CATALOGS_KEY);
      resetDefaultCatalogs();
      serveCatalogs([
        {
          app: "PDF",
          id: "open-library",
          kind: "documents",
          text: serializeCatalog(sampleCatalog("documents", "Open library")),
          title: "Open library",
        },
      ]);
      keepCatalog("Local");
      await recordUploaded({
        blake3: "ab".repeat(32),
        contentType: "application/json",
        dataMap: "AAAA",
        mtimeMs: 1000,
        name: "Private.json",
        path: keepCatalog("Private"),
        size: 1,
        uploadedAt: 1000,
      });
      await mount();
      await press(CATALOGS_LABEL);

      expect(
        catalogRows().map(({ buttons, title }) => [title, buttons])
      ).toStrictEqual([
        ["Open library", [`${HIDE_LABEL} Open library`]],
        ["Local", [`${EDIT_LABEL} Local`, `${REMOVE_LABEL} Local`]],
        ["Private", [`${EDIT_LABEL} Private`, `${REMOVE_LABEL} Private`]],
      ]);

      removeFetch();
      resetDefaultCatalogs();
    });

    it("says so when the browser refuses the clipboard", async () => {
      mockWriteText.mockRejectedValue(new Error("Not allowed"));
      await recordOnNetwork(keepCatalog("Classics"), CLASSICS);
      await mount();
      await press(CATALOGS_LABEL);
      await press(`${SHARE_LABEL} Classics`);

      expect(message()).toBe(LINK_NOT_COPIED_TEXT);
    });
  });

  describe("a PDF a link opened the PDF viewer at", () => {
    const LINEAR_ALGEBRA = { address: BOOK, title: "Linear Algebra" };

    it("is downloaded into the folder under the link's name as soon as the library lists, then opened, the request taken off the process", async () => {
      setSetting("pdfFolder", FOLDER);
      mockProcess = { libraryItem: LINEAR_ALGEBRA };
      await mount();

      expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
        BOOK,
        expect.objectContaining({ maxBytes: PDF_LIBRARY.maxBytes })
      );
      expect(mockFiles.get(`${FOLDER}/Linear Algebra.pdf`)).toBe(PDF);
      expect(mockArgument.mock.calls).toStrictEqual([
        [ID, "libraryItem", undefined],
        [ID, "url", `${FOLDER}/Linear Algebra.pdf`],
      ]);
      expect(container.querySelector(".viewer")?.textContent).toBe(
        `${FOLDER}/Linear Algebra.pdf`
      );
    });

    it("waits for a folder when there is none yet, saying so under the folder question, and is opened once one is chosen", async () => {
      mockProcess = { libraryItem: LINEAR_ALGEBRA };
      await mount();

      expect([
        container.querySelector(".setup .message")?.textContent,
        mockDownloadFromAutonomi.mock.calls.length,
        mockArgument.mock.calls.length,
      ]).toStrictEqual([texts.chooseFolderFirst, 0, 0]);

      await press(texts.defaultFolderLabel);
      await flush();

      expect(mockArgument.mock.calls).toStrictEqual([
        [ID, "libraryItem", undefined],
        [ID, "url", `${FOLDER}/Linear Algebra.pdf`],
      ]);
    });
  });
});

describe("the emulator's library opened by a link to a game", () => {
  const LINKED_SONIC = { address: SONIC, system: "segamd", title: "Sonic" };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockProcess = {};
    mockFiles.clear();
    mockNetwork.clear();
    mockNetwork.set(LINKED, JANES_GAMES);
    [PONG, SONIC, ADVANCE_WARS].forEach((game) => mockNetwork.set(game, ROM));
    mockDownloadFromAutonomi.mockImplementation((address) => {
      const text = mockNetwork.get(address);

      return text === undefined
        ? Promise.reject(autonomiDownloadError("not-found"))
        : Promise.resolve(bytesOf(text));
    });
    mockReadPointerState.mockResolvedValue(undefined);
    clearRecent(EMULATOR_LIBRARY.recentKey);
    resetSyncRecords();
    resetSettings();
    loadSettings({});
    setSetting("emulatorFolder", GAMES_FOLDER);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  it("is shown first, under its name, from a link, its tile ready to play, with the system the link says: nothing is downloaded or written, and the argument is taken off the process", async () => {
    mockProcess = { libraryLinkedItem: LINKED_SONIC };
    await mountGames();

    expect([headings(), linkedItemShown()]).toStrictEqual([
      ["Sonic", "Your ROMs (0)"],
      {
        heading: "Sonic",
        said: ["Opened from a link: press it to play."],
        tiles: [
          {
            cover: undefined,
            from: shortAddress(SONIC),
            system: "Sega Genesis / Mega Drive",
            title: "Play Sonic",
          },
        ],
      },
    ]);
    expect([
      mockDownloadFromAutonomi.mock.calls.length,
      mockFiles.size,
      mockArgument.mock.calls,
      mockProcess.libraryLinkedItem,
    ]).toStrictEqual([
      0,
      0,
      [[GAMES_ID, "libraryLinkedItem", undefined]],
      undefined,
    ]);
  });

  it("is named and pictured as a catalog the library lists names it: one of the OS's default catalogs, one the user hid too, else one of the user's", async () => {
    const removeFetch = installServedFetch();

    resetDefaultCatalogs();
    serveCatalogs([
      {
        app: "Emulator",
        id: "homebrew-games",
        kind: "games",
        text: gamesCatalog("Homebrew games", [
          { address: PONG, cover: COVER, system: "nes", title: "Pong Deluxe" },
        ]),
        title: "Homebrew games",
      },
    ]);
    localStorage.setItem(
      HIDDEN_CATALOGS_KEY,
      JSON.stringify({ "Emulator:homebrew-games": true })
    );
    mockFiles.set(
      `${CATALOGS}/Arcade.json`,
      gamesCatalog("Arcade", [
        { address: SONIC, system: "segaMD", title: "Sonic the Hedgehog" },
      ])
    );
    mockProcess = {
      libraryLinkedItem: { address: PONG, system: "gba", title: "A game" },
    };
    await mountGames();

    expect([headings(), linkedItemShown()?.tiles]).toStrictEqual([
      ["Pong Deluxe", "Arcade (1)"],
      [
        {
          cover: COVER,
          from: "Homebrew games",
          system: "Nintendo Entertainment System",
          title: "Play Pong Deluxe",
        },
      ],
    ]);

    mockProcess = { libraryLinkedItem: { address: SONIC, title: "A game" } };
    await remount();

    expect(linkedItemShown()?.tiles).toStrictEqual([
      {
        cover: undefined,
        from: "Arcade",
        system: "Sega Genesis / Mega Drive",
        title: "Play Sonic the Hedgehog",
      },
    ]);

    removeFetch();
    resetDefaultCatalogs();
    localStorage.removeItem(HIDDEN_CATALOGS_KEY);
  });

  it("is played by a click of its tile as any tile is: downloaded into the folder under its name, with the extension of the system the link says, then played; first again when the library shows again, it plays the folder's copy", async () => {
    const path = `${GAMES_FOLDER}/Sonic.gen`;

    mockProcess = { libraryLinkedItem: LINKED_SONIC };
    await mountGames();
    await press("Play Sonic");

    expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
      SONIC,
      expect.objectContaining({ maxBytes: EMULATOR_LIBRARY.maxBytes })
    );
    expect([
      mockFiles.get(path),
      container.querySelector(".viewer")?.textContent,
    ]).toStrictEqual([ROM, path]);
    expect(readRecent(EMULATOR_LIBRARY.recentKey)).toMatchObject([
      { source: { path }, system: "Sega Genesis / Mega Drive", title: "Sonic" },
    ]);

    act(() => mockArgument(GAMES_ID, "url", ""));
    await flush();

    expect(headings()[0]).toBe("Sonic");

    await press("Play Sonic");

    expect([
      mockDownloadFromAutonomi.mock.calls.length,
      container.querySelector(".viewer")?.textContent,
    ]).toStrictEqual([1, path]);
  });

  it("is shown under the folder question too where there is no folder yet: its tile says to choose one first and downloads nothing; once one is chosen, it plays, not pressed again", async () => {
    setSetting("emulatorFolder", "");
    mockProcess = { libraryLinkedItem: LINKED_SONIC };
    await mountGames();

    expect([
      Boolean(container.querySelector(".setup")),
      linkedItemShown()?.heading,
    ]).toStrictEqual([true, "Sonic"]);

    await press("Play Sonic");

    expect([
      container.querySelector(".setup .message")?.textContent,
      mockDownloadFromAutonomi.mock.calls.length,
    ]).toStrictEqual([GAMES_TEXTS.chooseFolderFirst, 0]);

    await press(GAMES_TEXTS.defaultFolderLabel);

    expect([
      mockDownloadFromAutonomi.mock.calls.length,
      container.querySelector(".viewer")?.textContent,
    ]).toStrictEqual([1, `${GAMES_FOLDER}/Sonic.gen`]);
  });

  it("comes first among the tiles of the catalog the same link names where it lists it, said under its heading, with no section of its own; after it, in one of its own, where it does not", async () => {
    mockProcess = {
      libraryCatalog: { address: LINKED },
      libraryLinkedItem: { address: SONIC, title: "A game" },
    };
    await mountGames();

    expect([linkedShown(), linkedItemShown()]).toStrictEqual([
      {
        buttons: [`${IMPORT_LABEL} Jane's games`, "Play Sonic", "Play Pong"],
        heading: "Jane's games (2)",
        said: [
          LINKED_TEXT,
          "The ROM the link names comes first: press it to play.",
        ],
      },
      undefined,
    ]);

    mockProcess = {
      libraryCatalog: { address: LINKED },
      libraryLinkedItem: {
        address: ADVANCE_WARS,
        system: "gba",
        title: "Advance Wars",
      },
    };
    await remount();

    expect([
      headings().slice(0, 2),
      linkedShown()?.said,
      linkedItemShown()?.tiles,
    ]).toStrictEqual([
      ["Jane's games (2)", "Advance Wars"],
      [LINKED_TEXT],
      [
        {
          cover: undefined,
          from: shortAddress(ADVANCE_WARS),
          system: "Nintendo Game Boy Advance",
          title: "Play Advance Wars",
        },
      ],
    ]);
  });

  it("waits while the catalog the same link names is read, and has its own section once that cannot be read", async () => {
    const download = holdDownload();

    mockProcess = {
      libraryCatalog: { address: LINKED, title: "Jane's games" },
      libraryLinkedItem: LINKED_SONIC,
    };
    await mountGames();

    expect([linkedShown()?.said, linkedItemShown()]).toStrictEqual([
      [LINKED_TEXT, CATALOG_IMPORTING_TEXT],
      undefined,
    ]);

    download.reject(autonomiDownloadError("not-found"));
    await flush();

    expect([linkedShown()?.buttons, linkedItemShown()?.heading]).toStrictEqual([
      [TRY_AGAIN_LABEL],
      "Sonic",
    ]);
  });

  it("has its own section, as that catalog names it, where the catalog the same link names is one of the OS's own, shown where it is", async () => {
    const removeFetch = installServedFetch();

    resetDefaultCatalogs();
    serveCatalogs([
      {
        app: "Emulator",
        autonomi: LINKED,
        id: "janes-games",
        kind: "games",
        text: JANES_GAMES,
        title: "Jane's games",
      },
    ]);
    mockProcess = {
      libraryCatalog: { address: LINKED },
      libraryLinkedItem: { address: PONG, title: "A game" },
    };
    await mountGames();

    expect([
      linkedShown(),
      headings(),
      linkedItemShown()?.tiles.map(({ from, title }) => [title, from]),
    ]).toStrictEqual([
      undefined,
      ["Pong", "Jane's games (2)"],
      [["Play Pong", "Jane's games"]],
    ]);

    removeFetch();
    resetDefaultCatalogs();
  });

  it("gives way to a later link's game, or catalog, as a window open already is handed them: all of the earlier link's goes", async () => {
    mockProcess = { libraryLinkedItem: LINKED_SONIC };
    await mountGames();

    act(() =>
      mockArgument(GAMES_ID, "libraryLinkedItem", {
        address: ADVANCE_WARS,
        system: "gba",
        title: "Advance Wars",
      })
    );
    await flush();

    expect([
      linkedItemShown()?.heading,
      mockProcess.libraryLinkedItem,
    ]).toStrictEqual(["Advance Wars", undefined]);

    act(() => mockArgument(GAMES_ID, "libraryCatalog", { address: LINKED }));
    await flush();

    expect([linkedShown()?.heading, linkedItemShown()]).toStrictEqual([
      "Jane's games (2)",
      undefined,
    ]);
  });
});
