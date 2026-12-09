import { basename, extname } from "path";
import { loadPdfJs, pdfDocumentParams } from "components/apps/PDF/functions";
import { recentTitleOf } from "components/system/Library/recent";
import { libraryTexts } from "components/system/Library/texts";
import { type LibraryConfig } from "components/system/Library/types";


export const DEFAULT_FOLDER = "/Users/Public/Documents/PDFs";
export const MAX_PDF_BYTES = 256 * 1024 ** 2;
const MAX_COVER_READ_BYTES = 64 * 1024 ** 2;
const COVER_WIDTH = 240;
export const DOWNLOADS_CATALOG = {
  fileName: "Downloaded PDFs.json",
  title: "Downloaded PDFs",
};

export const firstPageOf = async (
  bytes: Uint8Array
): Promise<string | undefined> => {
  const { getDocument } = await loadPdfJs();
  const task = getDocument(pdfDocumentParams(Uint8Array.from(bytes)));

  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const { width } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: COVER_WIDTH / width });
    const canvas = document.createElement("canvas");
    const canvasContext = canvas.getContext("2d");

    if (!canvasContext) return undefined;

    canvas.width = Math.round(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvasContext.fillStyle = "#fff";
    canvasContext.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext, viewport }).promise;

    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    await task.destroy();
  }
};

export const titleOfPdf = async (
  bytes: Uint8Array
): Promise<string | undefined> => {
  const { getDocument } = await loadPdfJs();
  const task = getDocument(pdfDocumentParams(Uint8Array.from(bytes)));

  try {
    const { info } = await (await task.promise).getMetadata();
    const title = (info as { Title?: unknown }).Title;

    return typeof title === "string" ? title : undefined;
  } finally {
    await task.destroy();
  }
};

const ADDRESS_NAME = /^[\da-f]{8,64}$/i;

export const PDF_LIBRARY: LibraryConfig = {
  catalogKind: "documents",
  coverMaxBytes: MAX_COVER_READ_BYTES,
  coverOf: (_name, bytes) => firstPageOf(bytes),
  coversFrom: (name) => name.toLowerCase().endsWith(".pdf"),
  defaultExtension: ".pdf",
  defaultFolder: DEFAULT_FOLDER,
  downloadsCatalog: DOWNLOADS_CATALOG,
  folderName: "PDFs",
  folderSetting: "pdfFolder",
  hideSystems: true,
  maxBytes: MAX_PDF_BYTES,
  recentKey: "pdf-recent",
  sourceName: "PDF",
  systems: [{ core: "pdf.js", extensions: [".pdf"], name: "PDF" }],
  systemsHeadings: ["Kind", "Files", "Opened with"],
  texts: libraryTexts({
    app: "the PDF viewer",
    defaultFolderLabel: "Use Documents/PDFs",
    item: "PDF",
    items: "PDFs",
    noItemsHint: "make a documents catalog in the Catalog Crafter",
    recentTitle: "Recently opened",
    systemsLabel: "What opens",
    verb: "Open",
    verbs: "opens",
  }),
  title: "PDF",
  titleOf: titleOfPdf,
};

export const documentName = (path: string, ownTitle?: string): string => {
  const name = recentTitleOf(PDF_LIBRARY.recentKey, path) ?? basename(path);
  const own = typeof ownTitle === "string" ? ownTitle.trim() : undefined;

  return own && ADDRESS_NAME.test(basename(name, extname(name))) ? own : name;
};
