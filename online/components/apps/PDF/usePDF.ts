import {
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist/types/src/display/api";
import { type RefObject, useEffect, useRef, useState } from "react";
import { loadPdfJs, pdfDocumentParams } from "components/apps/PDF/functions";
import { PAGE_GAP_PX, type PageSize } from "components/apps/PDF/layout";
import { documentName } from "components/apps/PDF/library/config";
import { type MetadataInfo } from "components/apps/PDF/types";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import { BASE_2D_CONTEXT_OPTIONS } from "utils/constants";


export const scales = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4,
  5,
];

export const MAX_CANVAS_PIXELS = 4096 * 4096;
const DRAWS_AT_ONCE = 2;
const SIZES_AT_ONCE = 100;

export const fitScale = (viewWidth = 0, pageWidth = 0): number => {
  const room = viewWidth - PAGE_GAP_PX * 2;

  if (room <= 0 || pageWidth <= 0 || pageWidth <= room) return 1;

  return scales.findLast((scale) => scale * pageWidth <= room) ?? scales[0];
};

export const sharpness = (width: number, height: number): number =>
  Math.min(
    Math.max(1, window.devicePixelRatio || 1),
    Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, width * height))
  );

export const releaseCanvas = (canvas: HTMLCanvasElement): void => {
  canvas.remove();
  Object.assign(canvas, { height: 0, width: 0 });
};

const sizeOf = (page: PDFPageProxy): PageSize => {
  const { height, width } = page.getViewport({ scale: 1 });

  return { height, width };
};

const drawPage = async (
  doc: PDFDocumentProxy,
  page: number,
  scale: number,
  signal: AbortSignal,
  stale: () => boolean
): Promise<HTMLCanvasElement | undefined> => {
  if (stale()) return undefined;

  let pdfPage: PDFPageProxy;

  try {
    pdfPage = await doc.getPage(page);
  } catch {
    return undefined;
  }

  const viewport = pdfPage.getViewport({ scale });
  const pixels = sharpness(viewport.width, viewport.height);
  const canvas = document.createElement("canvas");
  const canvasContext = canvas.getContext("2d", BASE_2D_CONTEXT_OPTIONS);

  if (!canvasContext || stale()) return undefined;

  canvas.width = Math.floor(viewport.width * pixels);
  canvas.height = Math.floor(viewport.height * pixels);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Page ${page}`);

  const rendering = pdfPage.render({
    canvas,
    canvasContext,
    viewport,
    ...(pixels !== 1 && { transform: [pixels, 0, 0, pixels, 0, 0] }),
  });
  const stop = (): void => rendering.cancel();

  signal.addEventListener("abort", stop, { once: true });

  try {
    await rendering.promise;
  } catch {
    releaseCanvas(canvas);

    return undefined;
  } finally {
    signal.removeEventListener("abort", stop);
  }

  if (stale()) {
    releaseCanvas(canvas);

    return undefined;
  }

  return canvas;
};

class Turns {
  private free = DRAWS_AT_ONCE;

  private readonly waiting: (() => void)[] = [];

  public take(): Promise<void> {
    if (this.free > 0) {
      this.free -= 1;

      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.waiting.push(resolve);
    });
  }

  public give(): void {
    const next = this.waiting.shift();

    if (next) next();
    else this.free += 1;
  }
}

type Opened = { doc: PDFDocumentProxy; turns: Turns };

export type PdfPages = {
  draw: (
    page: number,
    scale: number,
    signal: AbortSignal
  ) => Promise<HTMLCanvasElement | undefined>;
  forget: (page: number) => void;
  sizes: PageSize[];
};

const usePDF = (
  id: string,
  containerRef: RefObject<HTMLDivElement | null>
): PdfPages => {
  const { readFile } = useFileSystemActions();
  const { argument, url: setUrl } = useProcessesActions();
  const { url = "" } = useProcess(id);
  const { prependFileToTitle } = useTitle(id);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const openedRef = useRef<Opened>(undefined);

  useEffect(() => {
    let closed = false;
    let task: PDFDocumentLoadingTask | undefined;

    const open = async (): Promise<void> => {
      const { getDocument } = await loadPdfJs();
      const fileData = await readFile(url);

      if (fileData.length === 0) throw new Error("File is empty");
      if (closed) return;

      task = getDocument(pdfDocumentParams(fileData));

      const doc = await task.promise;
      const { info } = await doc.getMetadata();
      const { Title } = info as MetadataInfo;
      const first = sizeOf(await doc.getPage(1));

      if (closed) return;

      const name = documentName(url, Title);

      openedRef.current = { doc, turns: new Turns() };
      argument(id, "subTitle", name);
      argument(id, "count", doc.numPages);
      argument(
        id,
        "scale",
        fitScale(containerRef.current?.clientWidth, first.width)
      );
      prependFileToTitle(name);
      setSizes(Array.from({ length: doc.numPages }, () => first));

      let read: PageSize[] = [];

      for (let page = 2; page <= doc.numPages; page += 1) {
        if (closed) break;

        // eslint-disable-next-line no-await-in-loop
        const size = await doc.getPage(page).then(sizeOf, () => first);

        if (size.height !== first.height || size.width !== first.width) {
          read[page - 1] = size;
        }

        if (
          read.length > 0 &&
          (page % SIZES_AT_ONCE === 0 || page === doc.numPages) &&
          !closed
        ) {
          const known = read;

          setSizes((now) => now.map((was, index) => known[index] ?? was));
          read = [];
        }
      }
    };

    open().catch(() => {
      if (!closed) setUrl(id, "");
    });

    return () => {
      closed = true;
      openedRef.current = undefined;
      task?.destroy().catch(() => {
        // empty
      });
    };
  }, [argument, containerRef, id, prependFileToTitle, readFile, setUrl, url]);

  const draw = async (
    page: number,
    scale: number,
    signal: AbortSignal
  ): Promise<HTMLCanvasElement | undefined> => {
    const opened = openedRef.current;

    if (!opened || signal.aborted) return undefined;

    await opened.turns.take();

    return drawPage(
      opened.doc,
      page,
      scale,
      signal,
      () => signal.aborted || openedRef.current !== opened
    ).finally(() => opened.turns.give());
  };

  const forget: PdfPages["forget"] = (page) => {
    openedRef.current?.doc
      .getPage(page)
      .then((pdfPage) => pdfPage.cleanup())
      .catch(() => {
        // empty
      });
  };

  return { draw, forget, sizes };
};

export default usePDF;
