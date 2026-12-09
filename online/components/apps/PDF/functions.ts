import type * as PdfjsLib from "pdfjs-dist";
import {
  type DocumentInitParameters,
  type PDFDocumentLoadingTask,
  type PDFPageProxy,
  type TextContent,
  type TextItem,
} from "pdfjs-dist/types/src/display/api";
import { withBasePath } from "utils/basePath";
import { importModule } from "utils/functions";

export type PdfJs = typeof PdfjsLib;

const PDFJS_FOLDER = "/Program Files/PDF.js";

export const PDFJS_MODULE = `${PDFJS_FOLDER}/pdf.min.mjs`;
export const PDFJS_WORKER = `${PDFJS_FOLDER}/pdf.worker.min.mjs`;
export const PDFJS_WASM = `${PDFJS_FOLDER}/wasm/`;

export const PDF_DOCUMENT_OPTIONS = {
  enableScripting: false,
  isEvalSupported: false,
} as const;

const pdfJsUrl = (path: string): string => withBasePath(encodeURI(path));

export const pdfDocumentParams = (
  data: Uint8Array
): DocumentInitParameters & typeof PDF_DOCUMENT_OPTIONS => ({
  ...PDF_DOCUMENT_OPTIONS,
  data,
  wasmUrl: pdfJsUrl(PDFJS_WASM),
});

let pdfJs: Promise<PdfJs> | undefined;

export const loadPdfJs = (): Promise<PdfJs> => {
  pdfJs ??= importModule<Partial<PdfJs> | undefined>(pdfJsUrl(PDFJS_MODULE))
    .then((pdfjsLib) => {
      if (
        typeof pdfjsLib?.getDocument !== "function" ||
        !pdfjsLib.GlobalWorkerOptions
      ) {
        throw new TypeError("PDF.js did not load");
      }

      const { GlobalWorkerOptions } = pdfjsLib;

      GlobalWorkerOptions.workerSrc = pdfJsUrl(PDFJS_WORKER);

      return pdfjsLib as PdfJs;
    })
    .catch((error: unknown) => {
      pdfJs = undefined;

      throw error;
    });

  return pdfJs;
};

const readPageWords = async (
  page: PDFPageProxy,
  words: string[]
): Promise<void> => {
  const reader = (
    page.streamTextContent() as ReadableStream<TextContent>
  ).getReader();
  let chunk = await reader.read();

  while (!chunk.done) {
    chunk.value.items.forEach((item) => {
      const { str } = item as TextItem;

      if (str) words.push(str);
    });

    // eslint-disable-next-line no-await-in-loop
    chunk = await reader.read();
  }
};

export const readPdfText = async (pdfDoc: Buffer): Promise<string> => {
  let loadingTask: PDFDocumentLoadingTask | undefined;
  const words: string[] = [];

  try {
    const { getDocument } = await loadPdfJs();

    loadingTask = getDocument(pdfDocumentParams(pdfDoc));

    const doc = await loadingTask.promise;

    for (let p = 0; p < doc.numPages; p += 1) {
      // eslint-disable-next-line no-await-in-loop
      await readPageWords(await doc.getPage(p + 1), words);
    }
  } catch {
    // empty
  }

  loadingTask?.destroy().catch(() => {
    // empty
  });

  return words.join(" ");
};
