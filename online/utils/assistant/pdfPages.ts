
type PdfTextItem = { hasEOL?: boolean; str?: string };

export type PdfReader = (parameters: { data: Uint8Array }) => {
  destroy: () => Promise<void>;
  promise: Promise<{
    getPage: (number: number) => Promise<{
      getTextContent: () => Promise<{ items: readonly unknown[] }>;
    }>;
    numPages: number;
  }>;
};

const pageText = (items: readonly unknown[]): string =>
  items
    .map((item) => {
      const { hasEOL, str } = item as PdfTextItem;

      return `${typeof str === "string" ? str : ""}${hasEOL ? "\n" : ""}`;
    })
    .join("");

export const readPdfPages = async (
  getDocument: PdfReader,
  data: Uint8Array,
  maxPages: number
): Promise<string[]> => {
  const task = getDocument({ data });

  try {
    const document = await task.promise;
    const pages: string[] = [];
    const count = Math.min(document.numPages, maxPages);

    for (let number = 1; number <= count; number += 1) {
      // eslint-disable-next-line no-await-in-loop
      const page = await document.getPage(number);
      // eslint-disable-next-line no-await-in-loop
      const { items } = await page.getTextContent();

      pages.push(pageText(items));
    }

    return pages;
  } finally {
    task.destroy().catch(() => {
      // empty
    });
  }
};
