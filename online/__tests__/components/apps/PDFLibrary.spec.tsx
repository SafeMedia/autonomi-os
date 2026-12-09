import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  emptyCatalog,
  KINDS,
  newItem,
  parseCatalogText,
  serializeCatalog,
} from "components/apps/CatalogCrafter/kinds";
import {
  documentName,
  DOWNLOADS_CATALOG,
  PDF_LIBRARY,
  titleOfPdf,
} from "components/apps/PDF/library/config";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as AddressModule from "components/system/Library/address";
import Library, {
  CATALOGS_LABEL,
  EDIT_LABEL,
  REMOVE_LABEL,
} from "components/system/Library/Library";
import { clearRecent } from "components/system/Library/recent";
import { type LibraryConfig } from "components/system/Library/types";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as UploadFlowModule from "hooks/useAutonomiUploadFlow";
import defaultTheme from "styles/defaultTheme";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import type * as FileSyncModule from "utils/apps/fileSync";
import type * as FileSyncState from "utils/apps/fileSyncState";
import { getFormattedSize } from "utils/functions";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const mockCover = jest.fn((name: string) =>
  Promise.resolve(`data:image/jpeg;base64,${name.length}`)
);
const mockTitle = jest.fn(() => Promise.resolve("A Book: Second Edition"));
const CONFIG: LibraryConfig = {
  ...PDF_LIBRARY,
  coverOf: (name) => mockCover(name),
  titleOf: () => mockTitle(),
};
const { texts } = CONFIG;
const RECENT_KEY = CONFIG.recentKey;
const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const ID = "PDF";
const FOLDER = "/Users/Public/Documents/PDFs";
const CATALOG = `/Users/Public/Documents/Catalogs/${DOWNLOADS_CATALOG.fileName}`;

const mockFiles = new Map<string, string>();
const mockArgument = jest.fn();
const mockSetTitle = jest.fn<void, [string, string]>();
const mockOpen = jest.fn<void, [string, { url: string }?]>();
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>();
const mockStart = jest.fn<
  Promise<void>,
  [Blob, { contentType: string; name: string; path?: string }, string, unknown?]
>(() => Promise.resolve());
const mockDownloadFromAutonomi = jest.fn<
  Promise<Uint8Array>,
  [string, AutonomiSource.AutonomiDownloadOptions?]
>();
const mockAddressOfBytes = jest.fn<Promise<string>, [Uint8Array]>(() =>
  Promise.resolve(ADDRESS)
);
const mockExistsOnAutonomi = jest.fn<Promise<boolean>, [string]>(() =>
  Promise.resolve(false)
);
const mockRecordUploaded = jest.fn(() => Promise.resolve(true));
let mockUrl: string;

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
    ({ url: mockUrl }) as unknown as ReturnType<
      typeof ProcessContext.useProcess
    >,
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
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: AutonomiSource.AutonomiDownloadOptions
  ) => {
    if (typeof file !== "string") throw new TypeError("Not an address");

    return mockDownloadFromAutonomi(file, options);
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
        <Library config={CONFIG} id={ID} />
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

const message = (): string =>
  container.querySelector("footer .message")?.textContent ?? "";

const BOOK = "Dracula";
const MB = 1024 ** 2;

const keepBookCatalog = (): void => {
  const catalog = emptyCatalog(KINDS.documents, "Classics");

  catalog.items.push(newItem(KINDS.documents, BOOK, { address: ADDRESS }));
  mockFiles.set(
    "/Users/Public/Documents/Catalogs/Classics.json",
    serializeCatalog(catalog)
  );
};

const holdDownload = (): PromiseWithResolvers<Uint8Array> => {
  const held = Promise.withResolvers<Uint8Array>();

  mockDownloadFromAutonomi.mockReturnValueOnce(held.promise);

  return held;
};

const report = (progress: AutonomiSource.AutonomiProgress): void => {
  act(() => mockDownloadFromAutonomi.mock.calls[0][1]?.onProgress?.(progress));
};

const downloadShown = ():
  { amount?: string; max?: string; value?: string } | undefined => {
  const bar = container.querySelector(
    "footer .status progress[aria-label='Download progress']"
  );

  return bar
    ? {
        amount:
          container.querySelector("footer .status .amount")?.textContent ??
          undefined,
        max: bar.getAttribute("max") ?? undefined,
        value: bar.getAttribute("value") ?? undefined,
      }
    : undefined;
};

const NO_SIZE = { amount: undefined, max: undefined, value: undefined };

describe("the PDF library", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFiles.clear();
    mockUrl = "";
    clearRecent(RECENT_KEY);
    resetSettings();
    loadSettings({});
    setSetting("pdfFolder", FOLDER);
    mockDownloadFromAutonomi.mockResolvedValue(
      Uint8Array.from(Buffer.from("%PDF-1.7"))
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it("shows each PDF of the folder as a tile of its first page, opens one on a click, and has no systems screen", async () => {
    mockFiles.set(`${FOLDER}/Guide.pdf`, "%PDF-1.4");
    await mount();

    expect(container.querySelector(".tile img")?.getAttribute("src")).toMatch(
      /^data:image\/jpeg/
    );
    expect(mockCover).toHaveBeenCalledWith(`${FOLDER}/Guide.pdf`);
    expect(container.textContent).not.toContain(texts.systemsLabel);

    await press("Open Guide");

    expect(mockArgument).toHaveBeenCalledWith(ID, "url", `${FOLDER}/Guide.pdf`);
  });

  it("downloads a PDF by its address without asking for a name: saved under its own title, added to the Downloaded PDFs catalog, and opened", async () => {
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

    const saved = `${FOLDER}/A Book Second Edition.pdf`;
    const parsed = parseCatalogText(mockFiles.get(CATALOG) ?? "");

    expect(mockPickFile).not.toHaveBeenCalled();
    expect(mockFiles.get(saved)).toBe("%PDF-1.7");
    expect(
      "catalog" in parsed &&
        parsed.catalog.items.map(({ source, title }) => [title, source])
    ).toStrictEqual([["A Book Second Edition", { address: ADDRESS }]]);
    expect(mockArgument).toHaveBeenCalledWith(ID, "url", saved);
  });

  it("shows a catalog's picture file as an item's cover, and reads no picture from a file too large for it, its size unknown", async () => {
    const picture = "/Users/Public/Pictures/manual.png";
    const big = "/Users/Public/Documents/Big.pdf";
    const catalog = emptyCatalog(KINDS.documents, "Manuals");

    catalog.items.push(
      {
        ...newItem(KINDS.documents, "Manual", {
          path: "/Users/Public/Documents/Manual.pdf",
        }),
        image: { path: picture },
      },
      newItem(KINDS.documents, "Big", { path: big })
    );
    mockFiles.set(picture, "PNG");
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Manuals.json",
      serializeCatalog(catalog)
    );
    mockFiles.set(big, "%PDF-1.4");
    jest.spyOn(fsActions, "stat").mockImplementation((path) =>
      Promise.resolve({
        mtimeMs: 1000,
        size: path === big ? 1024 ** 3 : (mockFiles.get(path)?.length ?? 0),
      })
    );
    await mount();

    expect(
      container.querySelector("[title='Open Manual'] img")?.getAttribute("src")
    ).toBe(`data:image/png;base64,${Buffer.from("PNG").toString("base64")}`);
    expect(mockCover).not.toHaveBeenCalledWith(big);
  });

  it("names a downloaded PDF by its own title in the viewer's own configuration, not only in this test's", () => {
    expect(PDF_LIBRARY.titleOf).toBe(titleOfPdf);
  });

  it("opens a PDF of a catalog under the catalog's title, which the viewer names it by, over the title inside the file", async () => {
    const title = "Best Practices: Scientific Computing";
    const catalog = emptyCatalog(KINDS.documents, "Open library");

    catalog.items.push(newItem(KINDS.documents, title, { address: ADDRESS }));
    mockFiles.set(
      "/Users/Public/Documents/Catalogs/Open library.json",
      serializeCatalog(catalog)
    );
    await mount();
    await press(`Open ${title}`);

    const saved = `${FOLDER}/Best Practices Scientific Computing.pdf`;

    expect(mockArgument).toHaveBeenCalledWith(ID, "url", saved);
    expect(documentName(saved, "pbio.1001745 1..7")).toBe(title);
  });

  it("gives the window the PDF viewer's own title as its library shows", async () => {
    await mount();

    expect(mockSetTitle).toHaveBeenLastCalledWith(ID, "PDF");
  });

  it("lists the documents catalogs in Catalogs, in the bar, with the viewer's words, Edit opening one in the Catalog Crafter", async () => {
    const classics = "/Users/Public/Documents/Catalogs/Classics.json";

    keepBookCatalog();
    await mount();
    await press(CATALOGS_LABEL);

    expect(container.querySelector("section.catalogs h2")?.textContent).toBe(
      "PDF catalogs (1)"
    );
    expect(
      [...container.querySelectorAll("section.catalogs li")].map((row) => [
        row.querySelector(".name")?.textContent,
        row.querySelector(".where")?.textContent,
        [...row.querySelectorAll("button")].map(({ title }) => title),
      ])
    ).toStrictEqual([
      [
        "Classics",
        `Classics.json · /Users/Public/Documents/Catalogs · 1 document · ${getFormattedSize(mockFiles.get(classics)?.length)}`,
        [`${EDIT_LABEL} Classics`, `${REMOVE_LABEL} Classics`],
      ],
    ]);

    await press(`${EDIT_LABEL} Classics`);

    expect(mockOpen).toHaveBeenCalledWith("CatalogCrafter", { url: classics });
  });

  it("says in Catalogs that there are no PDF catalogs yet when none is listed", async () => {
    await mount();
    await press(CATALOGS_LABEL);

    expect(texts.noCatalogs).toBe(
      "No PDF catalogs yet. Import one, or make one in the Catalog Crafter."
    );
    expect(
      container.querySelector("section.catalogs .empty")?.textContent
    ).toBe(texts.noCatalogs);
  });

  describe("while a PDF downloads", () => {
    beforeEach(keepBookCatalog);

    it("shows an empty bar at the right of the message until the PDF is found and its size known", async () => {
      holdDownload();
      await mount();
      await press(`Open ${BOOK}`);

      expect(message()).toBe(texts.downloading);
      expect(
        [...(container.querySelector("footer .status")?.children ?? [])].map(
          ({ className }) => className
        )
      ).toStrictEqual(["message", "download"]);
      expect(downloadShown()).toStrictEqual(NO_SIZE);

      report({ phase: "locating" });

      expect(downloadShown()).toStrictEqual(NO_SIZE);
    });

    it("fills the bar as the PDF comes, with how much of how much beside it, and takes it away once the PDF is saved and opened", async () => {
      const download = holdDownload();

      await mount();
      await press(`Open ${BOOK}`);

      expect(mockDownloadFromAutonomi).toHaveBeenCalledWith(
        ADDRESS,
        expect.objectContaining({ maxBytes: PDF_LIBRARY.maxBytes })
      );

      report({
        loaded: Math.round(12.4 * MB),
        phase: "downloading",
        total: 31 * MB,
      });

      expect(downloadShown()).toStrictEqual({
        amount: "12.4 of 31.0 MB",
        max: String(31 * MB),
        value: String(Math.round(12.4 * MB)),
      });

      download.resolve(Uint8Array.from(Buffer.from("%PDF-1.7")));
      await flush();

      expect(downloadShown()).toBeUndefined();
      expect(mockArgument).toHaveBeenCalledWith(
        ID,
        "url",
        expect.stringContaining(`${FOLDER}/${BOOK}`)
      );

      report({ loaded: 31 * MB, phase: "downloading", total: 31 * MB });

      expect(downloadShown()).toBeUndefined();
    });

    it("saves a PDF of a catalog as its title with .pdf, and opens it from there", async () => {
      const download = holdDownload();

      await mount();
      await press(`Open ${BOOK}`);
      download.resolve(Uint8Array.from(Buffer.from("%PDF-1.7")));
      await flush();

      const saved = `${FOLDER}/${BOOK}.pdf`;

      expect(mockFiles.get(saved)).toBe("%PDF-1.7");
      expect(mockArgument).toHaveBeenCalledWith(ID, "url", saved);
    });

    it("keeps the bar full while the PDF is saved into the folder", async () => {
      const download = holdDownload();
      const write = Promise.withResolvers<boolean>();

      jest.spyOn(fsActions, "writeFile").mockReturnValueOnce(write.promise);
      await mount();
      await press(`Open ${BOOK}`);
      download.resolve(Uint8Array.from(Buffer.from("%PDF-1.7")));
      await flush();

      expect(downloadShown()).toStrictEqual({
        amount: "8 of 8 bytes",
        max: "8",
        value: "8",
      });
      expect(message()).toBe(texts.downloading);

      write.resolve(true);
      await flush();

      expect(downloadShown()).toBeUndefined();
      expect(message()).toContain(`Saved ${BOOK}`);
    });

    it("takes the bar away when the download fails, and says so", async () => {
      const download = holdDownload();

      await mount();
      await press(`Open ${BOOK}`);
      report({ loaded: 512 * 1024, phase: "downloading", total: 31 * MB });

      expect(downloadShown()?.amount).toBe("512 KB of 31.0 MB");

      download.reject(new Error("The network went away"));
      await flush();

      expect(downloadShown()).toBeUndefined();
      expect(message()).toBe(texts.notDownloaded);
      expect(mockArgument).not.toHaveBeenCalled();
    });
  });
});
