import type * as ReactModule from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import PdfApp from "components/apps/PDF";
import {
  COPY_SHARE_LINK_LABEL,
  NO_SHARE_LINK_TITLE,
} from "components/apps/PDF/Controls";
import type * as PdfFunctions from "components/apps/PDF/functions";
import { PAGE_GAP_PX } from "components/apps/PDF/layout";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as LibraryModule from "components/system/Library/Library";
import type * as LinkedModule from "components/system/Library/linked";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
} from "components/system/Library/texts";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import defaultTheme from "styles/defaultTheme";
import { recordUploaded, resetSyncRecords } from "utils/apps/fileSync";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";


const BOOK = "/Users/Public/Documents/PDFs/Book.pdf";
const PAGES = 300;
const VIEW = { height: 1000, width: 800 };
const SLOT = 792 + PAGE_GAP_PX;

type RenderParams = {
  canvas: HTMLCanvasElement;
  viewport: { height: number; width: number };
};
type RenderTask = { cancel: () => void; promise: Promise<void> };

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
const mockActions = {
  argument: mockArgument,
  url: (id: string, url: string) => mockArgument(id, "url", url),
};
const mockReadFile = jest.fn(() => Promise.resolve(Buffer.from("%PDF-1.7")));
const mockTitle = { prependFileToTitle: jest.fn() };
const cancelRender = jest.fn();
const cleanupPage = jest.fn(() => true);
const drawAtOnce = (): RenderTask => ({
  cancel: cancelRender,
  promise: Promise.resolve(),
});
const renderPage = jest.fn<RenderTask, [RenderParams]>(drawAtOnce);
const mockLibrary = jest.fn<React.JSX.Element, [Record<string, unknown>]>(
  () => <i />
);
const mockReadLinkedCatalog = jest.fn<
  ReturnType<typeof LinkedModule.readLinkedCatalog>,
  []
>(() => Promise.resolve({ problem: "Not read here.", state: "failed" }));
const mockWriteText = jest.fn<Promise<void>, [string]>(() => Promise.resolve());

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => {
  const { useSyncExternalStore } =
    jest.requireActual<typeof ReactModule>("react");

  return {
    useProcess: () =>
      useSyncExternalStore(mockSubscribe, () => mockProcess) as ReturnType<
        typeof ProcessContext.useProcess
      >,
    useProcessesActions: () =>
      mockActions as unknown as ReturnType<
        typeof ProcessContext.useProcessesActions
      >,
  };
});

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({ readFile: mockReadFile }) as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));

jest.mock<Partial<typeof UseTitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: (() => mockTitle) as unknown as typeof UseTitleModule.default,
  })
);

jest.mock<Partial<typeof UseFileDropModule>>(
  "components/system/Files/FileManager/useFileDrop",
  () => ({
    __esModule: true,
    default: (() => ({})) as unknown as typeof UseFileDropModule.default,
  })
);

jest.mock<Partial<typeof LibraryModule>>(
  "components/system/Library/Library",
  () => ({
    __esModule: true,
    default: (props: Record<string, unknown>) => mockLibrary(props),
  })
);

jest.mock<Partial<typeof LinkedModule>>(
  "components/system/Library/linked",
  () => ({
    ...jest.requireActual<typeof LinkedModule>(
      "components/system/Library/linked"
    ),
    readLinkedCatalog: () => mockReadLinkedCatalog(),
  })
);

jest.mock<Partial<typeof PdfFunctions>>(
  "components/apps/PDF/functions",
  () => ({
    ...jest.requireActual<typeof PdfFunctions>("components/apps/PDF/functions"),
    loadPdfJs: () =>
      Promise.resolve({
        getDocument: () => ({
          destroy: () => Promise.resolve(),
          promise: Promise.resolve({
            getMetadata: () => Promise.resolve({ info: { Title: "Book" } }),
            getPage: () =>
              Promise.resolve({
                cleanup: cleanupPage,
                getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
                  height: 792 * scale,
                  width: 612 * scale,
                }),
                render: renderPage,
              }),
            numPages: PAGES,
          }),
        }),
        GlobalWorkerOptions: { workerSrc: "" },
      } as unknown as PdfFunctions.PdfJs),
  })
);

const scrolled = new WeakMap<Element, { left: number; top: number }>();
const isPages = (element: Element): boolean =>
  element.getAttribute("aria-label") === "Pages";
const LAID_OUT = {
  clientHeight: {
    configurable: true,
    get(this: Element) {
      return isPages(this) ? VIEW.height : 0;
    },
  },
  clientWidth: {
    configurable: true,
    get(this: Element) {
      return isPages(this) ? VIEW.width : 0;
    },
  },
  scrollLeft: {
    configurable: true,
    get(this: Element) {
      return scrolled.get(this)?.left ?? 0;
    },
    set(this: Element, left: number) {
      scrolled.set(this, { left, top: scrolled.get(this)?.top ?? 0 });
    },
  },
  scrollTop: {
    configurable: true,
    get(this: Element) {
      return scrolled.get(this)?.top ?? 0;
    },
    set(this: Element, top: number) {
      scrolled.set(this, { left: scrolled.get(this)?.left ?? 0, top });
    },
  },
} satisfies Record<string, PropertyDescriptor>;

let container: HTMLDivElement;
let root: Root;

const settle = (ms = 60): Promise<void> =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      })
  );

const region = (): HTMLElement =>
  container.querySelector("[aria-label=Pages]") as HTMLElement;

const drawnPages = (): number[] => {
  const pages = renderPage.mock.calls.map(([{ canvas }]) =>
    Number(canvas.getAttribute("aria-label")?.replace("Page ", ""))
  );

  renderPage.mockClear();

  return pages;
};

const pagesWithCanvas = (): number[] =>
  [...container.querySelectorAll("ol.pages > li")]
    .map((li, index) => (li.querySelector("canvas") ? index + 1 : 0))
    .filter(Boolean);

const scrollTo = async (top: number): Promise<void> => {
  region().scrollTop = top;
  act(() => {
    region().dispatchEvent(new Event("scroll"));
  });
  await settle();
};

const zoomButton = (name: "Zoom in" | "Zoom out"): HTMLButtonElement =>
  container.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;

const shareButton = (): HTMLButtonElement =>
  container.querySelector("button.share") as HTMLButtonElement;

const share = async (): Promise<void> => {
  act(() => shareButton().click());
  await settle();
};

const said = (): (string | undefined)[] => [
  shareButton().getAttribute("aria-label") ?? undefined,
  shareButton().title,
  container.querySelector("[role=status]")?.textContent ?? undefined,
];

describe("the PDF viewer with a long book", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    jest
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(
        {} as unknown as ReturnType<HTMLCanvasElement["getContext"]>
      );
    Object.defineProperties(HTMLElement.prototype, LAID_OUT);
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    mockProcess = { url: BOOK };
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <PdfApp id="PDF" />
        </ThemeProvider>
      )
    );
    await settle();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  afterAll(() => {
    for (const name of Object.keys(LAID_OUT)) {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)[
        name
      ];
    }
    jest.restoreAllMocks();
  });

  it("lays every page out at once, and draws only those within a window's height of the view", () => {
    expect(mockProcess).toMatchObject({ count: PAGES, page: 1, scale: 1 });
    expect(container.querySelectorAll("ol.pages > li")).toHaveLength(PAGES);
    expect(
      (container.querySelector(".sheet") as HTMLElement).style
    ).toMatchObject({ height: "792px", width: "612px" });
    expect(drawnPages()).toStrictEqual([1, 2, 3]);
    expect(pagesWithCanvas()).toStrictEqual([1, 2, 3]);
  });

  it("makes the page number's box as wide as the last page's number", () => {
    expect(
      (
        container.querySelector(
          "input[aria-label='Page number']"
        ) as HTMLElement
      ).style.width
    ).toBe("4ch");
  });

  it("draws the pages scrolling comes to, and gives back those it leaves", async () => {
    drawnPages();
    await scrollTo(SLOT * 99);

    expect(drawnPages()).toStrictEqual([98, 99, 100, 101, 102]);
    expect(pagesWithCanvas()).toStrictEqual([98, 99, 100, 101, 102]);
    expect(cleanupPage).toHaveBeenCalledTimes(3);
    expect(mockProcess.page).toBe(100);
  });

  it("keeps the place at a zoom: the middle of the view stays on the same spot of its page", async () => {
    await scrollTo(SLOT * 99);
    act(() => zoomButton("Zoom in").click());
    await settle();

    const pageTop = 99 * (PAGE_GAP_PX + 871) + PAGE_GAP_PX;
    const middle = region().scrollTop + VIEW.height / 2;

    expect(mockProcess.scale).toBe(1.1);
    expect((middle - pageTop) / 871).toBeCloseTo((500 - PAGE_GAP_PX) / 792, 2);
    expect(mockProcess.page).toBe(100);
  });

  it("zooms while pages are still being drawn, the draws at the old zoom stopped", async () => {
    act(() => root.unmount());
    renderPage.mockImplementation(() => {
      const { promise, reject } = Promise.withResolvers<void>();

      return {
        cancel: () => {
          cancelRender();
          reject(new Error("Rendering cancelled"));
        },
        promise,
      };
    });
    jest.clearAllMocks();
    mockProcess = { url: BOOK };
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <PdfApp id="PDF" />
        </ThemeProvider>
      )
    );
    await settle();

    expect(renderPage).toHaveBeenCalledTimes(2);
    expect(zoomButton("Zoom in").disabled).toBe(false);

    act(() => zoomButton("Zoom in").click());
    await settle();

    expect(mockProcess.scale).toBe(1.1);
    expect(cancelRender).toHaveBeenCalledTimes(2);
    expect(renderPage.mock.calls.at(-1)?.[0].viewport).toStrictEqual({
      height: 792 * 1.1,
      width: 612 * 1.1,
    });
    renderPage.mockImplementation(drawAtOnce);
  });
});

describe("the PDF window handed a catalog as its file", () => {
  it("shows its library, which lists the catalog, and opens nothing in the viewer", async () => {
    const catalog = "/Users/Public/Documents/Catalogs/My documents.json";
    const host = document.createElement("div");
    const catalogRoot = createRoot(host);

    jest.clearAllMocks();
    mockProcess = { url: catalog };
    document.body.append(host);
    act(() =>
      catalogRoot.render(
        <ThemeProvider theme={defaultTheme}>
          <PdfApp id="PDF" />
        </ThemeProvider>
      )
    );
    await settle();

    expect(mockLibrary.mock.lastCall?.[0]).toMatchObject({
      catalog,
      id: "PDF",
    });
    expect([
      mockReadFile.mock.calls.length,
      Boolean(host.querySelector("[aria-label=Pages]")),
    ]).toStrictEqual([0, false]);

    act(() => catalogRoot.unmount());
    host.remove();
  });
});

describe("the PDF viewer's Copy share link", () => {
  const ADDRESS =
    "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
  const RECORD = {
    blake3: "ab".repeat(32),
    contentType: "application/pdf",
    mtimeMs: 1000,
    name: "Book.pdf",
    path: BOOK,
    size: 8,
    uploadedAt: 1000,
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    jest
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(
        {} as unknown as ReturnType<HTMLCanvasElement["getContext"]>
      );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => mockWriteText(text) },
    });
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    resetSyncRecords();
    mockProcess = { url: BOOK };
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <PdfApp id="PDF" />
        </ThemeProvider>
      )
    );
    await settle();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  afterAll(() => {
    delete (navigator as { clipboard?: unknown }).clipboard;
    jest.restoreAllMocks();
  });

  it("sits left of Download, and is off while the OS knows of no public address of the PDF: a file of this computer alone, or a private one", async () => {
    expect(
      [...container.querySelectorAll(".side-menu:last-child button")].map(
        (button) => button.getAttribute("aria-label")
      )
    ).toStrictEqual([COPY_SHARE_LINK_LABEL, "Download", "Print"]);
    expect([shareButton().disabled, shareButton().title]).toStrictEqual([
      true,
      NO_SHARE_LINK_TITLE,
    ]);

    await act(() => recordUploaded({ ...RECORD, dataMap: "AAAA" }));

    expect(shareButton().disabled).toBe(true);
  });

  it("copies the link that opens the PDF in the viewer, under the name the bar gives it, and says so for a moment, a tick in place of the link", async () => {
    await act(() => recordUploaded({ ...RECORD, address: ADDRESS }));

    expect([shareButton().disabled, said()]).toStrictEqual([
      false,
      [COPY_SHARE_LINK_LABEL, COPY_SHARE_LINK_LABEL, ""],
    ]);

    const icon = shareButton().innerHTML;

    await share();

    expect(mockWriteText.mock.calls).toStrictEqual([
      [`${PUBLIC_OS_URL}?app=pdf&address=${ADDRESS}&title=Book.pdf`],
    ]);
    expect(said()).toStrictEqual([
      LINK_COPIED_TEXT,
      LINK_COPIED_TEXT,
      LINK_COPIED_TEXT,
    ]);
    expect(shareButton().innerHTML).not.toBe(icon);

    await settle(2100);

    expect([said(), shareButton().innerHTML]).toStrictEqual([
      [COPY_SHARE_LINK_LABEL, COPY_SHARE_LINK_LABEL, ""],
      icon,
    ]);
  });

  it("says so when the browser refuses the clipboard", async () => {
    mockWriteText.mockRejectedValueOnce(new Error("Not allowed"));
    await act(() => recordUploaded({ ...RECORD, address: ADDRESS }));
    await share();

    expect(said()).toStrictEqual([
      LINK_NOT_COPIED_TEXT,
      LINK_NOT_COPIED_TEXT,
      LINK_NOT_COPIED_TEXT,
    ]);
  });
});

describe("the PDF window a link opened", () => {
  const ITEM = { address: "a".repeat(64), title: "Linear Algebra" };
  const CATALOG = { address: "b".repeat(64), title: "Open library" };

  it("hands its library the PDF the link names and the catalog it names, the catalog read and taken off the process", async () => {
    const host = document.createElement("div");
    const linkRoot = createRoot(host);

    jest.clearAllMocks();
    mockProcess = { libraryCatalog: CATALOG, libraryItem: ITEM };
    document.body.append(host);
    act(() =>
      linkRoot.render(
        <ThemeProvider theme={defaultTheme}>
          <PdfApp id="PDF" />
        </ThemeProvider>
      )
    );
    await settle();

    expect(mockLibrary.mock.lastCall?.[0]).toMatchObject({
      id: "PDF",
      link: {
        read: { problem: "Not read here.", state: "failed" },
        request: CATALOG,
      },
      request: ITEM,
    });
    expect([
      mockReadLinkedCatalog.mock.calls.length,
      mockProcess.libraryCatalog,
    ]).toStrictEqual([1, undefined]);

    act(() => linkRoot.unmount());
    host.remove();
  });
});
