import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as PdfFunctions from "components/apps/PDF/functions";
import {
  PDF_DOCUMENT_OPTIONS,
  pdfDocumentParams,
  type PdfJs,
  readPdfText,
} from "components/apps/PDF/functions";
import { PDF_LIBRARY } from "components/apps/PDF/library/config";
import usePDF, {
  MAX_CANVAS_PIXELS,
  type PdfPages,
} from "components/apps/PDF/usePDF";
import { clearRecent, noteRecent } from "components/system/Library/recent";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as Functions from "utils/functions";


const INVOICE = "/Users/Public/Desktop/Invoice.pdf";
const HOSTILE_PDF = Buffer.from(
  "%PDF-1.7\n/FontMatrix [1 0 0 1 0 (0\\); fetch\\('https://example.com'\\)//)]"
);
const DOCUMENT_PARAMS = {
  data: HOSTILE_PDF,
  enableScripting: false,
  isEvalSupported: false,
  wasmUrl: "/Program%20Files/PDF.js/wasm/",
};

type TextChunk = { items: ({ str: string } | { type: string })[] };

const PAGE_TEXT: TextChunk[][] = [
  [
    {
      items: [
        { str: "Total" },
        { str: "" },
        { type: "beginMarkedContent" },
        { str: "due" },
      ],
    },
    { items: [{ str: "40 EUR" }] },
  ],
  [{ items: [{ str: "Thanks" }] }],
];

const mockReadFile = jest.fn(() => Promise.resolve(HOSTILE_PDF));
const mockProcess = { url: INVOICE };
const mockActions = { argument: jest.fn(), url: jest.fn() };
const mockTitle = { prependFileToTitle: jest.fn() };
const mockImportModule = jest.fn<Promise<unknown>, [string]>();
const mockLoadPdfJs = jest.fn<Promise<PdfJs>, []>();

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({ readFile: mockReadFile }) as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    mockProcess as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    mockActions as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));

jest.mock<Partial<typeof UseTitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: (() => mockTitle) as unknown as typeof UseTitleModule.default,
  })
);

jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  importModule: (url: string) => mockImportModule(url) as Promise<never>,
}));

jest.mock<Partial<typeof PdfFunctions>>(
  "components/apps/PDF/functions",
  () => ({
    ...jest.requireActual<typeof PdfFunctions>("components/apps/PDF/functions"),
    loadPdfJs: () => mockLoadPdfJs(),
  })
);

type RenderParams = {
  canvas: HTMLCanvasElement;
  canvasContext: CanvasRenderingContext2D;
  transform?: number[];
  viewport: { height: number; width: number };
};
type RenderTask = { cancel: () => void; promise: Promise<void> };

const CANVAS_CONTEXT = {} as unknown as CanvasRenderingContext2D;

const cancelRender = jest.fn();
const renderPage = jest.fn<RenderTask, [RenderParams]>(() => ({
  cancel: cancelRender,
  promise: Promise.resolve(),
}));
const cleanupPage = jest.fn(() => true);
const destroyWorker = jest.fn();
const destroyTask = jest.fn(() => Promise.resolve());

const textStream = (
  chunks: TextChunk[]
): { getReader: () => { read: () => Promise<unknown> } } => ({
  getReader: () => {
    const queue = [...chunks];

    return {
      read: () =>
        Promise.resolve(
          queue.length > 0
            ? { done: false, value: queue.shift() }
            : { done: true, value: undefined }
        ),
    };
  },
});

const fakePage = (
  pageText: TextChunk[],
  [width, height] = [612, 792]
): Record<string, unknown> => ({
  cleanup: cleanupPage,
  getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({
    height: height * scale,
    viewBox: [0, 0, width, height],
    width: width * scale,
  }),
  render: renderPage,
  streamTextContent: () => textStream(pageText),
});
let secondPageSize: [number, number] | undefined;

const getDocument = jest.fn((params: Record<string, unknown>) => ({
  _worker: { destroy: destroyWorker },
  destroy: destroyTask,
  params,
  promise: Promise.resolve({
    getMetadata: () => Promise.resolve({ info: { Title: "March invoice" } }),
    getPage: (pageNumber: number) =>
      Promise.resolve(
        fakePage(
          PAGE_TEXT[pageNumber - 1],
          pageNumber === 2 ? secondPageSize : undefined
        )
      ),
    numPages: PAGE_TEXT.length,
  }),
}));

const FAKE_PDFJS = {
  getDocument,
  GlobalWorkerOptions: { workerSrc: "" },
} as unknown as PdfJs;

let pages: PdfPages | undefined;
let windowWidth: number;

const Viewer: FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const shown = usePDF("PDF", containerRef);

  useEffect(() => {
    pages = shown;
  });

  return (
    <div
      ref={(element) => {
        if (element) {
          Object.defineProperty(element, "clientWidth", {
            configurable: true,
            value: windowWidth,
          });
          containerRef.current = element;
        }
      }}
    />
  );
};

const drawn = async (
  page: number,
  scale: number,
  signal = new AbortController().signal
): Promise<HTMLCanvasElement | undefined> => {
  let canvas: HTMLCanvasElement | undefined;

  await act(async () => {
    canvas = await pages?.draw(page, scale, signal);
  });

  return canvas;
};

const setPixelRatio = (ratio: number): void => {
  Object.defineProperty(window, "devicePixelRatio", {
    configurable: true,
    value: ratio,
  });
};

const settle = (): Promise<void> =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );

const renderViewer = async (): Promise<Root> => {
  const root = createRoot(document.createElement("div"));

  await act(() => {
    root.render(<Viewer />);

    return Promise.resolve();
  });
  await settle();

  return root;
};

describe("pdf documents", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    jest
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(
        CANVAS_CONTEXT as unknown as ReturnType<HTMLCanvasElement["getContext"]>
      );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockProcess.url = INVOICE;
    mockImportModule.mockResolvedValue(FAKE_PDFJS);
    mockLoadPdfJs.mockResolvedValue(FAKE_PDFJS);
    pages = undefined;
    secondPageSize = undefined;
    windowWidth = 0;
    setPixelRatio(1);
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it("asks pdf.js for no eval and no document scripts", () => {
    expect(PDF_DOCUMENT_OPTIONS).toStrictEqual({
      enableScripting: false,
      isEvalSupported: false,
    });
    expect(pdfDocumentParams(HOSTILE_PDF)).toStrictEqual(DOCUMENT_PARAMS);
  });

  it("opens a file in the PDF window with those options", async () => {
    const root = await renderViewer();

    expect(mockReadFile).toHaveBeenCalledWith(INVOICE);
    expect(getDocument).toHaveBeenCalledTimes(1);
    expect(getDocument).toHaveBeenCalledWith(DOCUMENT_PARAMS);
    expect(mockActions.url).not.toHaveBeenCalled();

    act(() => root.unmount());
  });

  it("shows the page count, and names the document by its file, not by the title inside it", async () => {
    clearRecent(PDF_LIBRARY.recentKey);

    const root = await renderViewer();

    expect(mockActions.argument).toHaveBeenCalledWith("PDF", "count", 2);
    expect(mockActions.argument).toHaveBeenCalledWith(
      "PDF",
      "subTitle",
      "Invoice.pdf"
    );
    expect(mockTitle.prependFileToTitle).toHaveBeenCalledWith("Invoice.pdf");

    act(() => root.unmount());
  });

  it("names a document the library opened from a catalog by the catalog's title for it", async () => {
    clearRecent(PDF_LIBRARY.recentKey);
    noteRecent(PDF_LIBRARY.recentKey, {
      source: { path: INVOICE },
      title: "Invoices of 2026",
    });

    const root = await renderViewer();

    expect(mockActions.argument).toHaveBeenCalledWith(
      "PDF",
      "subTitle",
      "Invoices of 2026"
    );
    expect(mockTitle.prependFileToTitle).toHaveBeenCalledWith(
      "Invoices of 2026"
    );

    act(() => root.unmount());
    clearRecent(PDF_LIBRARY.recentKey);
  });

  it("names a document by its own title only when its file is named by an address's digits", async () => {
    clearRecent(PDF_LIBRARY.recentKey);
    mockProcess.url = "/Users/Public/Documents/PDFs/41852ea4bc68.pdf";

    const root = await renderViewer();

    expect(mockTitle.prependFileToTitle).toHaveBeenCalledWith("March invoice");

    act(() => root.unmount());
  });

  it("lays every page out at its size and draws none until the window asks", async () => {
    const root = await renderViewer();

    expect(pages?.sizes).toStrictEqual([
      { height: 792, width: 612 },
      { height: 792, width: 612 },
    ]);
    expect(renderPage).not.toHaveBeenCalled();
    expect(mockActions.argument).toHaveBeenCalledWith("PDF", "scale", 1);

    act(() => root.unmount());
  });

  it("starts at the zoom step that fits the page in the window's width", async () => {
    windowWidth = 500;

    const root = await renderViewer();

    expect(mockActions.argument).toHaveBeenCalledWith("PDF", "scale", 0.8);

    act(() => root.unmount());
  });

  it("lays out a page of another size as it is", async () => {
    secondPageSize = [792, 612];

    const root = await renderViewer();

    expect(pages?.sizes).toStrictEqual([
      { height: 792, width: 612 },
      { height: 612, width: 792 },
    ]);

    act(() => root.unmount());
  });

  it("draws a page when asked, at the zoom asked, as sharp as the screen", async () => {
    setPixelRatio(2);

    const root = await renderViewer();
    const canvas = await drawn(2, 1.5);
    const [[params]] = renderPage.mock.calls;

    expect(renderPage).toHaveBeenCalledTimes(1);
    expect(params).toMatchObject({
      canvasContext: CANVAS_CONTEXT,
      transform: [2, 0, 0, 2, 0, 0],
      viewport: { height: 1188, width: 918 },
    });
    expect(params.canvas).toBe(canvas);
    expect(canvas).toMatchObject({ height: 2376, width: 1836 });
    expect(canvas?.getAttribute("aria-label")).toBe("Page 2");

    act(() => root.unmount());
  });

  it("draws a page shown big with no more than 4096 by 4096 pixels", async () => {
    setPixelRatio(2);

    const root = await renderViewer();
    const canvas = await drawn(1, 5);

    expect(canvas).toBeDefined();
    expect((canvas?.width ?? 0) * (canvas?.height ?? 0)).toBeLessThanOrEqual(
      MAX_CANVAS_PIXELS
    );
    expect(canvas?.width).toBeGreaterThan(612 * 5);

    act(() => root.unmount());
  });

  it("stops drawing a page asked for no longer, and draws nothing of it", async () => {
    renderPage.mockImplementationOnce(() => {
      const { promise, reject } = Promise.withResolvers<void>();

      return {
        cancel: () => reject(new Error("Rendering cancelled, page 1")),
        promise,
      };
    });

    const root = await renderViewer();
    const controller = new AbortController();
    const canvas = pages?.draw(1, 1, controller.signal);

    await settle();
    controller.abort();

    await expect(canvas).resolves.toBeUndefined();
    expect(renderPage).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
  });

  it("lets pdf.js give back what it keeps of a page out of the way", async () => {
    const root = await renderViewer();

    await act(async () => {
      pages?.forget(1);
      await Promise.resolve();
    });
    await settle();

    expect(cleanupPage).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
  });

  it("ends the document and its worker when the window closes, and draws no more", async () => {
    const root = await renderViewer();
    const { draw } = pages ?? {};

    expect(destroyTask).not.toHaveBeenCalled();

    act(() => root.unmount());

    expect(destroyTask).toHaveBeenCalledTimes(1);
    await expect(
      draw?.(1, 1, new AbortController().signal)
    ).resolves.toBeUndefined();
    expect(renderPage).not.toHaveBeenCalled();
  });

  it("shows no file when pdf.js does not load", async () => {
    mockLoadPdfJs.mockRejectedValueOnce(new TypeError("PDF.js did not load"));

    const root = await renderViewer();

    expect(getDocument).not.toHaveBeenCalled();
    expect(mockActions.url).toHaveBeenCalledWith("PDF", "");

    act(() => root.unmount());
  });

  it("reads a file's text for the AI with the same options, then ends its worker", async () => {
    await expect(readPdfText(HOSTILE_PDF)).resolves.toBe(
      "Total due 40 EUR Thanks"
    );
    expect(mockImportModule).toHaveBeenCalledWith(
      "/Program%20Files/PDF.js/pdf.min.mjs"
    );
    expect(getDocument).toHaveBeenCalledTimes(1);
    expect(getDocument).toHaveBeenCalledWith(DOCUMENT_PARAMS);
    expect(destroyTask).toHaveBeenCalledTimes(1);
  });

  it("gives the AI no text from a file pdf.js cannot open", async () => {
    getDocument.mockImplementationOnce((params: Record<string, unknown>) => ({
      _worker: { destroy: destroyWorker },
      destroy: destroyTask,
      params,
      promise: Promise.reject(new Error("Invalid PDF structure.")),
    }));

    await expect(readPdfText(HOSTILE_PDF)).resolves.toBe("");
    expect(getDocument).toHaveBeenCalledWith(DOCUMENT_PARAMS);
    expect(destroyTask).toHaveBeenCalledTimes(1);
  });
});
