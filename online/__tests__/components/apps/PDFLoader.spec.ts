import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import type * as PdfFunctions from "components/apps/PDF/functions";
import {
  PDFJS_MODULE,
  PDFJS_WASM,
  PDFJS_WORKER,
} from "components/apps/PDF/functions";
import processDirectory from "contexts/process/directory";
import type * as Functions from "utils/functions";
import { preloadLibs } from "utils/functions";


const mockImportModule = jest.fn<Promise<unknown>, [string]>();

jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  importModule: (url: string) => mockImportModule(url) as Promise<never>,
}));

type PdfFunctionsModule = typeof PdfFunctions;

const loadWithBasePath = async (
  basePath: string
): Promise<PdfFunctionsModule> => {
  let pdfFunctions: PdfFunctionsModule | undefined;

  process.env.BASE_PATH = basePath;

  await jest.isolateModulesAsync(async () => {
    pdfFunctions = await import("components/apps/PDF/functions");
  });

  return pdfFunctions as PdfFunctionsModule;
};

const fakePdfJs = (): {
  getDocument: jest.Mock;
  GlobalWorkerOptions: { workerSrc: string };
} => ({
  getDocument: jest.fn(),
  GlobalWorkerOptions: { workerSrc: "" },
});

const PDFJS_FOLDER = join(process.cwd(), "public", "Program Files", "PDF.js");

const listFiles = (folder: string, prefix = ""): string[] =>
  readdirSync(folder)
    .flatMap((entry) =>
      statSync(join(folder, entry)).isDirectory()
        ? listFiles(join(folder, entry), `${prefix}${entry}/`)
        : [`${prefix}${entry}`]
    )
    .sort();

const readVendored = (file: string): string =>
  readFileSync(join(PDFJS_FOLDER, file), "utf8");

const runtimeFunctions = (code: string): string[] =>
  [...code.matchAll(/(?<![\w$.])(?:new\s+)?Function\(.{0,30}/g)].map(
    ([match]) => match
  );

describe("pdf.js loader", () => {
  afterEach(() => {
    mockImportModule.mockReset();
  });

  afterAll(() => {
    delete process.env.BASE_PATH;
  });

  it.each([
    ["at the root", "", "/Program%20Files/PDF.js"],
    ["under a sub-path", "/autonomi-os", "/autonomi-os/Program%20Files/PDF.js"],
  ])(
    "imports the vendored module and points it at the vendored worker when hosted %s",
    async (_where, basePath, folder) => {
      const pdfJs = fakePdfJs();

      mockImportModule.mockResolvedValue(pdfJs);

      const { loadPdfJs, pdfDocumentParams } = await loadWithBasePath(basePath);

      await expect(loadPdfJs()).resolves.toBe(pdfJs);
      expect(mockImportModule).toHaveBeenCalledTimes(1);
      expect(mockImportModule).toHaveBeenCalledWith(`${folder}/pdf.min.mjs`);
      expect(pdfJs.GlobalWorkerOptions.workerSrc).toBe(
        `${folder}/pdf.worker.min.mjs`
      );
      expect(pdfDocumentParams(new Uint8Array(1)).wasmUrl).toBe(
        `${folder}/wasm/`
      );
    }
  );

  it("imports pdf.js once for every window and summary", async () => {
    const pdfJs = fakePdfJs();

    mockImportModule.mockResolvedValue(pdfJs);

    const { loadPdfJs } = await loadWithBasePath("");

    await expect(loadPdfJs()).resolves.toBe(pdfJs);
    await expect(loadPdfJs()).resolves.toBe(pdfJs);
    expect(mockImportModule).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed import", async () => {
    const pdfJs = fakePdfJs();

    mockImportModule
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(pdfJs);

    const { loadPdfJs } = await loadWithBasePath("");

    await expect(loadPdfJs()).rejects.toThrow("Failed to fetch");
    await expect(loadPdfJs()).resolves.toBe(pdfJs);
    expect(mockImportModule).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an empty module", {}],
    ["no module", undefined],
    ["a module without a worker setting", { getDocument: jest.fn() }],
    ["a module whose getDocument is not a function", { getDocument: "x" }],
  ])("refuses %s", async (_what, module) => {
    mockImportModule.mockResolvedValue(module);

    const { loadPdfJs } = await loadWithBasePath("");

    await expect(loadPdfJs()).rejects.toThrow("PDF.js did not load");
  });

  it("gives the AI no text when pdf.js does not load", async () => {
    mockImportModule.mockRejectedValue(new TypeError("Failed to fetch"));

    const { readPdfText } = await loadWithBasePath("");

    await expect(readPdfText(Buffer.from("%PDF-1.7"))).resolves.toBe("");
  });
});

describe("module imports", () => {
  const { importModule } =
    jest.requireActual<typeof Functions>("utils/functions");

  it.each([
    "https://example.com/pdf.min.mjs",
    "//example.com/pdf.min.mjs",
    String.raw`/\example.com/pdf.min.mjs`,
    "http://localhost:3000/pdf.min.mjs",
    "data:text/javascript,export default 1",
    // eslint-disable-next-line no-script-url
    "javascript:void 0",
  ])("refuses %p, which is not on the OS's own origin", async (url) => {
    await expect(importModule(url)).rejects.toThrow(
      "Modules are only imported from the OS's own origin"
    );
  });
});

describe("vendored pdf.js", () => {
  it("is the legacy build with its image decoders and licences, and nothing of 3.11.174", () => {
    expect(listFiles(PDFJS_FOLDER)).toStrictEqual([
      "LICENSE",
      "SOURCE.txt",
      "pdf.min.mjs",
      "pdf.worker.min.mjs",
      "wasm/LICENSE_JBIG2",
      "wasm/LICENSE_OPENJPEG",
      "wasm/LICENSE_PDFJS_JBIG2",
      "wasm/LICENSE_PDFJS_OPENJPEG",
      "wasm/jbig2.wasm",
      "wasm/jbig2_nowasm_fallback.js",
      "wasm/openjpeg.wasm",
      "wasm/openjpeg_nowasm_fallback.js",
    ]);
  });

  it("is the version SOURCE.txt names, the main module and the worker from one build", () => {
    const [, version] = /^PDF\.js (\d+\.\d+\.\d+) /.exec(
      readVendored("SOURCE.txt")
    ) || [""];
    const builds = ["pdf.min.mjs", "pdf.worker.min.mjs"].map((file) => {
      const code = readVendored(file);

      return [
        /pdfjsVersion = (\S+)/.exec(code)?.[1],
        /pdfjsBuild = (\S+)/.exec(code)?.[1],
      ];
    });

    expect(version).toBe("5.7.284");
    expect(builds[0][0]).toBe(version);
    expect(builds[1]).toStrictEqual(builds[0]);
  });

  it("carries the polyfills of the legacy build for the browsers the OS supports", () => {
    ["pdf.min.mjs", "pdf.worker.min.mjs"].forEach((file) =>
      expect(readVendored(file)).toContain("github.com/zloirock/core-js")
    );
  });

  it("never turns a string into code, apart from core-js's fixed global lookups", () => {
    [
      "pdf.min.mjs",
      "pdf.worker.min.mjs",
      "wasm/jbig2_nowasm_fallback.js",
      "wasm/openjpeg_nowasm_fallback.js",
    ].forEach((file) => {
      const code = readVendored(file);

      expect(code).not.toMatch(/(?<![\w$.])eval\(/);
      expect(code).not.toMatch(/new\s+Function\(/);
      runtimeFunctions(code).forEach((use) =>
        expect(
          use.startsWith('Function("return this")()') ||
            use.startsWith(`Function('return require("'+`)
        ).toBe(true)
      );
    });
  });

  it("holds the files the loader asks for", () => {
    [PDFJS_MODULE, PDFJS_WORKER].forEach((file) =>
      expect(statSync(join(process.cwd(), "public", file)).isFile()).toBe(true)
    );
    ["openjpeg.wasm", "jbig2.wasm"].forEach((file) =>
      expect(
        statSync(join(process.cwd(), "public", PDFJS_WASM, file)).isFile()
      ).toBe(true)
    );
  });

  it("is what the PDF window preloads, as a module", () => {
    const { libs = [] } = processDirectory.PDF;

    expect(libs).toStrictEqual([PDFJS_MODULE]);

    jest.spyOn(DOMTokenList.prototype, "supports").mockReturnValue(true);
    preloadLibs(libs);

    expect(
      document.head
        .querySelector("link[rel=modulepreload]")
        ?.getAttribute("href")
    ).toBe("/Program%20Files/PDF.js/pdf.min.mjs");
  });
});

describe("pdf.js in the Paint pack", () => {
  it("opens PDFs with eval off", () => {
    const paint = readFileSync(
      join(process.cwd(), "apps", "jspaint", "src", "functions.js"),
      "utf8"
    );
    const calls = [...paint.matchAll(/pdfjs\.getDocument\(\{([^}]*)\}\)/g)];

    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatch(/\bisEvalSupported: false,/);
  });
});
