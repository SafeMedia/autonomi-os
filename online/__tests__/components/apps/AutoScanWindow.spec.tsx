import { ReadableStream } from "node:stream/web";
import { MessageChannel } from "node:worker_threads";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as SearchCatalogsModule from "components/apps/AutonomiBrowser/useSearchCatalogs";
import AutoScan from "components/apps/AutoScan";
import type * as FingerprintModule from "components/apps/AutoScan/fingerprint";
import {
  ABSENT_TEXT,
  BYTES_UNTOLD_TEXT,
  CHOOSE_IN_OS_TEXT,
  CLEAR_TEXT,
  COPIED_TEXT,
  COPY_LINK_TEXT,
  COPY_TEXT,
  type Fingerprint,
  FOLDERS_TEXT,
  FOUND_TEXT,
  knownText,
  LINK_COPIED_TEXT,
  NOT_ADDRESSED_TEXT,
  OPEN_TEXT,
  PRIVATE_TEXT,
  privateDataMapOf,
  recordText,
  STEP_TEXTS,
  STOP_TEXT,
  STOPPED_TEXT,
  TOO_SMALL_TEXT,
  TRY_AGAIN_TEXT,
  UPLOAD_TEXT,
  WOULD_BE_TEXT,
} from "components/apps/AutoScan/functions";
import { type CatalogItem } from "components/apps/CatalogCrafter/kinds";
import type * as FilePickerModule from "components/system/Dialogs/FilePicker/useFilePicker";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import defaultTheme from "styles/defaultTheme";
import { decodeDataMap } from "utils/apps/antManifest";
import type * as AutonomiMedia from "utils/apps/autonomiMedia";
import {
  autonomiDownloadError,
  type AutonomiFileRef,
} from "utils/apps/autonomiSource";
import type * as FileSync from "utils/apps/fileSync";
import { type SyncRecord } from "utils/apps/fileSync";
import { shareBaseFor, shareUrlFor } from "utils/apps/shareLinks";


const DOCS = "/Users/Public/Documents";
const MTIME = 1_700_000_000_000;
const NOTES = `${DOCS}/notes.txt`;

const addressOf = (text: string): string =>
  Buffer.from(text).toString("hex").padEnd(64, "a").slice(0, 64);
const chunkOf = (text: string): string =>
  Buffer.from(text).toString("hex").padEnd(64, "c").slice(0, 64);

const fingerprintOf = (text: string): Fingerprint => ({
  address: addressOf(text),
  blake3: Buffer.from(text).toString("hex").padEnd(64, "b").slice(0, 64),
  chunks: [
    {
      address: chunkOf(text),
      index: 0,
      size: Buffer.byteLength(text),
      source: "d".repeat(64),
    },
  ],
  dataMapSize: 320,
  sha256: Buffer.from(text).toString("hex").padEnd(64, "e").slice(0, 64),
});

type Network = {
  failing: Map<string, Error>;
  hanging: Set<string>;
  privateChunks: Set<string>;
  public: Map<string, number>;
};

let mockNetwork: Network;
let mockOsFiles: Map<string, Buffer>;
let mockFolders: Set<string>;
let mockProcess: { url?: string };
let mockSnapshot: FileSync.SyncSnapshot;
let mockCatalogItems: CatalogItem[];
let mockPicked: string[];
let mockFingerprintFails: boolean;
let mockChangingOnRead: Set<string>;
let mockMtimes: Map<string, number>;
const mockRecordUploaded = jest.fn((_record: SyncRecord) =>
  Promise.resolve(true)
);
const mockOpen = jest.fn();
const mockClose = jest.fn();
const mockWriteText = jest.fn((_text: string) => Promise.resolve());

const mockRun = jest.fn((bytes: Uint8Array): Promise<Fingerprint> =>
  mockFingerprintFails
    ? Promise.reject(new Error("no glue"))
    : Promise.resolve(fingerprintOf(Buffer.from(bytes).toString()))
);

class MockFingerprinter {
  public close(): void {
    mockClose();
  }

  public run(bytes: Uint8Array): Promise<Fingerprint> {
    const fingerprint = mockRun(bytes);

    if (
      bytes.byteOffset === 0 &&
      bytes.byteLength === bytes.buffer.byteLength
    ) {
      const { port1, port2 } = new MessageChannel();

      port1.postMessage(undefined, [bytes.buffer as ArrayBuffer]);
      port1.close();
      port2.close();
    }

    return fingerprint;
  }
}

const keyOf = (file: AutonomiFileRef): string =>
  typeof file === "string"
    ? file
    : `chunk:${Buffer.from(decodeDataMap(file.dataMap).chunks.subarray(0, 32)).toString("hex")}`;

const mockRead = jest.fn(
  (
    file: AutonomiFileRef,
    { signal }: { signal?: AbortSignal } = {}
  ): Promise<AutonomiMedia.AutonomiHead> => {
    const key = keyOf(file);

    if (mockNetwork.hanging.has(key)) {
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      });
    }

    const failure = mockNetwork.failing.get(key);

    if (failure) return Promise.reject(failure);

    const size =
      typeof file === "string"
        ? mockNetwork.public.get(file)
        : mockNetwork.privateChunks.has(key.slice("chunk:".length))
          ? 1
          : undefined;

    return size === undefined
      ? Promise.reject(autonomiDownloadError("not-found"))
      : Promise.resolve({ head: new Uint8Array(), size });
  }
);

jest.mock<Partial<typeof FingerprintModule>>(
  "components/apps/AutoScan/fingerprint",
  () => ({
    Fingerprinter: jest.fn(
      () => new MockFingerprinter()
    ) as unknown as typeof FingerprintModule.Fingerprinter,
  })
);
jest.mock<Partial<typeof AutonomiMedia>>("utils/apps/autonomiMedia", () => ({
  readAutonomiHead: (
    file: AutonomiFileRef,
    options?: { signal?: AbortSignal }
  ) => mockRead(file, options),
}));
jest.mock<Partial<typeof SearchCatalogsModule>>(
  "components/apps/AutonomiBrowser/useSearchCatalogs",
  () => ({
    __esModule: true,
    default: () => ({
      catalogs: [
        {
          items: mockCatalogItems,
          key: "known",
          name: "known-addresses.json",
          path: "/catalogs/known-addresses.json",
          size: 1,
          title: "Known addresses",
        },
      ],
      entries: [],
      hidden: [],
      ready: true,
      refresh: () => Promise.resolve(),
    }),
  })
);
jest.mock<Partial<typeof FileSync>>("utils/apps/fileSync", () => ({
  recordUploaded: (record: SyncRecord) => mockRecordUploaded(record),
  serverSyncSnapshot: () => mockSnapshot,
  subscribeSync: () => jest.fn(),
  syncRecordOf: (path: string) => mockSnapshot.records.get(path),
  syncSnapshot: () => mockSnapshot,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: (path: string) => {
        const bytes = mockOsFiles.get(path);

        if (bytes && mockChangingOnRead.has(path)) {
          mockMtimes.set(path, (mockMtimes.get(path) ?? MTIME) + 1);
        }

        return bytes
          ? Promise.resolve(Buffer.from(Uint8Array.from(bytes).buffer))
          : Promise.reject(new Error(path));
      },
      stat: (path: string) => {
        if (!mockOsFiles.has(path) && !mockFolders.has(path)) {
          return Promise.reject(new Error(path));
        }

        return Promise.resolve({
          isDirectory: () => mockFolders.has(path),
          mtimeMs: mockMtimes.get(path) ?? MTIME,
          size: mockOsFiles.get(path)?.length ?? 0,
        });
      },
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    mockProcess as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof FilePickerModule>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: () => () => Promise.resolve(mockPicked),
  })
);

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        })
    );
  }
};

const render = async (process: { url?: string } = {}): Promise<void> => {
  mockProcess = process;
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AutoScan id="AutoScan" />
      </ThemeProvider>
    )
  );
  await settle();
};

const cards = (): HTMLLIElement[] => [
  ...container.querySelectorAll<HTMLLIElement>("li.scan"),
];

const cardText = (at = 0): string => cards()[at]?.textContent ?? "";

const button = (
  text: string,
  within: ParentNode = container
): HTMLButtonElement => {
  const found = [...within.querySelectorAll("button")].find(
    (element) => element.textContent === text
  );

  if (!found) throw new Error(`No button "${text}"`);

  return found;
};

const hasButton = (text: string, within: ParentNode = container): boolean =>
  [...within.querySelectorAll("button")].some(
    (element) => element.textContent === text
  );

const click = async (element: HTMLElement): Promise<void> => {
  act(() => element.click());
  await settle();
};

const chooseOnComputer = async (files: File[]): Promise<void> => {
  const input = container.querySelector<HTMLInputElement>("input[type=file]");

  if (!input) throw new Error("No file input");

  Object.defineProperty(input, "files", { configurable: true, value: files });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const detail = (term: string, at = 0): string => {
  const terms = [...(cards()[at]?.querySelectorAll("dt") ?? [])];
  const found = terms.find((element) => element.textContent === term);

  return found?.nextElementSibling?.textContent ?? "";
};

const putFile = (path: string, text: string): void => {
  mockOsFiles.set(path, Buffer.from(text));
};

describe("the AutoScan window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;

    if (!("arrayBuffer" in Blob.prototype)) {
      Object.defineProperty(Blob.prototype, "arrayBuffer", {
        configurable: true,
        value(this: Blob): Promise<ArrayBuffer> {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.addEventListener("load", () =>
              resolve(reader.result as ArrayBuffer)
            );
            reader.addEventListener("error", () =>
              reject(reader.error ?? new Error("The file could not be read"))
            );
            // eslint-disable-next-line unicorn/prefer-blob-reading-methods -- Blob#arrayBuffer itself, which this DOM lacks
            reader.readAsArrayBuffer(this);
          });
        },
      });
    }
    if (!("stream" in Blob.prototype)) {
      Object.defineProperty(Blob.prototype, "stream", {
        configurable: true,
        value(this: Blob): ReadableStream<Uint8Array> {
          return new ReadableStream<Uint8Array>({
            start: async (controller) => {
              const bytes = new Uint8Array(await this.arrayBuffer());
              const half = Math.ceil(bytes.length / 2);

              controller.enqueue(bytes.subarray(0, half));
              if (half < bytes.length) controller.enqueue(bytes.subarray(half));
              controller.close();
            },
          });
        },
      });
    }
  });

  beforeEach(() => {
    mockNetwork = {
      failing: new Map(),
      hanging: new Set(),
      privateChunks: new Set(),
      public: new Map(),
    };
    mockOsFiles = new Map();
    mockFolders = new Set();
    mockProcess = {};
    mockSnapshot = { loaded: true, records: new Map() };
    mockCatalogItems = [];
    mockPicked = [];
    mockFingerprintFails = false;
    mockChangingOnRead = new Set();
    mockMtimes = new Map();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: mockWriteText },
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  it("is a window of 520 by 620, titled AutoScan, with its own icon", () => {
    expect(processDirectory.AutoScan).toMatchObject({
      defaultSize: { height: 620, width: 520 },
      icon: "/System/Icons/autoscan.webp",
      title: "AutoScan",
    });
  });

  it("scans the file it was opened with: found at its public address, it says so, with the address and its details", async () => {
    putFile(NOTES, "my notes");
    mockNetwork.public.set(addressOf("my notes"), 8);
    await render({ url: NOTES });

    expect(cardText()).toContain(FOUND_TEXT);
    expect(
      cards()[0].querySelector<HTMLInputElement>("input.address")?.value
    ).toBe(addressOf("my notes"));
    expect([
      detail("Size"),
      detail("Chunks"),
      detail("SHA-256"),
      detail("BLAKE3"),
    ]).toStrictEqual([
      "8 bytes (8 bytes)",
      "1 chunk and a DataMap of 320 bytes",
      fingerprintOf("my notes").sha256,
      fingerprintOf("my notes").blake3,
    ]);
    expect(mockRead.mock.calls.map(([file]) => file)).toStrictEqual([
      addressOf("my notes"),
    ]);
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it("copies the address, and a share link that opens the file under its name", async () => {
    putFile(NOTES, "my notes");
    mockNetwork.public.set(addressOf("my notes"), 8);
    await render({ url: NOTES });
    await click(button(COPY_TEXT));

    const copiedAddress = hasButton(COPIED_TEXT);

    await click(button(COPY_LINK_TEXT));

    expect(copiedAddress).toBe(true);
    expect(mockWriteText.mock.calls.map(([text]) => text)).toStrictEqual([
      addressOf("my notes"),
      shareUrlFor(
        { address: addressOf("my notes"), rename: "notes.txt" },
        undefined,
        shareBaseFor(window.location)
      ),
    ]);
    expect(hasButton(LINK_COPIED_TEXT)).toBe(true);
  });

  it("scans in React's strict mode too, whose effects run, end and run again", async () => {
    putFile(NOTES, "my notes");
    mockNetwork.public.set(addressOf("my notes"), 8);
    mockProcess = { url: NOTES };
    act(() =>
      root.render(
        <StrictMode>
          <ThemeProvider theme={defaultTheme}>
            <AutoScan id="AutoScan" />
          </ThemeProvider>
        </StrictMode>
      )
    );
    await settle();

    expect(cardText()).toContain(FOUND_TEXT);
    expect(cardText()).not.toContain(STOPPED_TEXT);
    expect(cards()).toHaveLength(1);
  });

  it("shows a moving bar under the step while the network is asked, with how long it has been", async () => {
    putFile(NOTES, "my notes");
    mockNetwork.hanging.add(addressOf("my notes"));
    await render({ url: NOTES });

    const bar = cards()[0].querySelector(".working");

    expect([
      bar?.getAttribute("role"),
      bar?.getAttribute("aria-label"),
      cards()[0].querySelectorAll("progress").length,
    ]).toStrictEqual(["progressbar", STEP_TEXTS.public, 0]);
    expect(cards()[0].querySelector(".elapsed")?.textContent).toMatch(
      /^\d+ s$/
    );

    await click(button(STOP_TEXT));

    expect(cards()[0].querySelector(".meter")).toBeNull();
  });

  it("opens the address in the Autonomi Browser", async () => {
    putFile(NOTES, "my notes");
    mockNetwork.public.set(addressOf("my notes"), 8);
    await render({ url: NOTES });
    await click(button(OPEN_TEXT));

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
      url: addressOf("my notes"),
    });
  });

  it("says of bytes found only through their DataMap that they were uploaded private, with the address they would have", async () => {
    mockNetwork.privateChunks.add(chunkOf("secret"));
    await render();
    await chooseOnComputer([new File(["secret"], "secret.txt")]);

    expect(cardText()).toContain(PRIVATE_TEXT);
    expect(cardText()).toContain(WOULD_BE_TEXT);
    expect(hasButton(OPEN_TEXT)).toBe(false);
    expect(mockRead.mock.calls.map(([file]) => file)).toStrictEqual([
      addressOf("secret"),
      { dataMap: privateDataMapOf(fingerprintOf("secret").chunks) },
    ]);
  });

  it("says a file is not on the network, with Upload… for a file of the OS alone", async () => {
    putFile(NOTES, "new notes");
    await render({ url: NOTES });
    await chooseOnComputer([new File(["other"], "other.txt")]);

    expect(
      [cardText(0), cardText(1)].map((text) => text.includes(ABSENT_TEXT))
    ).toStrictEqual([true, true]);
    expect([
      hasButton(UPLOAD_TEXT, cards()[0]),
      hasButton(UPLOAD_TEXT, cards()[1]),
    ]).toStrictEqual([true, false]);

    await click(button(UPLOAD_TEXT));

    expect(mockOpen).toHaveBeenCalledWith("AutonomiAddFile", { url: NOTES });
  });

  it("says a file is not there as a public file, its bytes untold, when the network does not answer for them, with Try again", async () => {
    mockNetwork.failing.set(
      `chunk:${chunkOf("slow")}`,
      autonomiDownloadError("timeout")
    );
    await render();
    await chooseOnComputer([new File(["slow"], "slow.txt")]);

    const untold = cardText();

    mockNetwork.failing.clear();
    await click(button(TRY_AGAIN_TEXT));

    expect(untold).toContain(BYTES_UNTOLD_TEXT);
    expect(untold).not.toContain(ABSENT_TEXT);
    expect(cardText()).toContain(ABSENT_TEXT);
  });

  it("says what an address catalog says of the address, and the OS's records of the file", async () => {
    const address = addressOf("my notes");
    const record: SyncRecord = {
      address,
      blake3: "0".repeat(64),
      contentType: "text/plain",
      mtimeMs: 1,
      name: "notes.txt",
      path: NOTES,
      size: 8,
      uploadedAt: 2,
    };

    mockSnapshot = { loaded: true, records: new Map([[NOTES, record]]) };
    mockCatalogItems = [
      {
        extra: {},
        fields: { author: "Ada" },
        id: "w-notes",
        source: { address },
        tags: [],
        title: "Ada's notes",
      },
    ];
    putFile(NOTES, "my notes");
    mockNetwork.public.set(address, 8);
    await render({ url: NOTES });

    expect(detail("Known as")).toBe(
      knownText({
        address,
        author: "Ada",
        catalog: { key: "known", title: "Known addresses" },
        tags: [],
        title: "Ada's notes",
        website: undefined,
      })
    );
    expect(detail("In this OS")).toBe(
      recordText({ path: NOTES, private: false, uploadedAt: 2 })
    );
  });

  it("leaves out a file too small for the network, unscanned, and the folders chosen", async () => {
    putFile(`${DOCS}/tiny.txt`, "ab");
    mockFolders.add(`${DOCS}/Folder`);
    mockPicked = [`${DOCS}/tiny.txt`, `${DOCS}/Folder`];
    await render();
    await click(button(CHOOSE_IN_OS_TEXT));

    expect(cardText()).toContain(TOO_SMALL_TEXT);
    expect(cards()).toHaveLength(1);
    expect(container.querySelector("[role=alert]")?.textContent).toBe(
      FOLDERS_TEXT(1)
    );
    expect(mockRun).not.toHaveBeenCalled();
  });

  it("says when the network could not be asked, and Try again scans the file again", async () => {
    putFile(NOTES, "my notes");
    mockNetwork.failing.set(
      addressOf("my notes"),
      autonomiDownloadError("unreachable")
    );
    await render({ url: NOTES });

    const failed = cardText();

    mockNetwork.failing.clear();
    mockNetwork.public.set(addressOf("my notes"), 8);
    await click(button(TRY_AGAIN_TEXT));

    expect(failed).toContain("Could not reach the Autonomi network.");
    expect(cardText()).toContain(FOUND_TEXT);
    expect(mockRun).toHaveBeenCalledTimes(2);
  });

  it("says when the address could not be worked out in this browser", async () => {
    mockFingerprintFails = true;
    putFile(NOTES, "my notes");
    await render({ url: NOTES });

    expect(cardText()).toContain(NOT_ADDRESSED_TEXT);
    expect(mockRead).not.toHaveBeenCalled();
  });

  it("scans one file at a time, in order: Stop ends the one under way and those waiting, and Clear the list empties it", async () => {
    mockNetwork.hanging.add(addressOf("first"));
    await render();
    await chooseOnComputer([
      new File(["first"], "first.txt"),
      new File(["second"], "second.txt"),
    ]);

    const during = [cardText(0), cardText(1), hasButton(STOP_TEXT)];

    await click(button(STOP_TEXT));

    expect(during).toStrictEqual([
      expect.stringContaining(STEP_TEXTS.public),
      expect.not.stringContaining(STEP_TEXTS.public),
      true,
    ]);
    expect(
      [cardText(0), cardText(1)].map((text) => text.includes(STOPPED_TEXT))
    ).toStrictEqual([true, true]);
    expect(mockRun).toHaveBeenCalledTimes(1);

    await click(button(CLEAR_TEXT));

    expect(cards()).toHaveLength(0);
  });

  describe("a file of the OS found as a public file", () => {
    it("is recorded at its address when the OS had no record of it, as a download is: its badge goes", async () => {
      jest.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
      putFile(NOTES, "my notes");
      mockNetwork.public.set(addressOf("my notes"), 8);
      await render({ url: NOTES });

      expect(cardText()).toContain(FOUND_TEXT);
      expect(mockRecordUploaded.mock.calls).toStrictEqual([
        [
          {
            address: addressOf("my notes"),
            blake3: fingerprintOf("my notes").blake3,
            contentType: "text/plain",
            mtimeMs: MTIME,
            name: "notes.txt",
            path: NOTES,
            size: 8,
            uploadedAt: 1_800_000_000_000,
          },
        ],
      ]);
    });

    it("leaves a file the OS has a record of as it is: a private upload's key stays", async () => {
      const record: SyncRecord = {
        blake3: "0".repeat(64),
        contentType: "text/plain",
        dataMap: "AAAA",
        mtimeMs: 1,
        name: "notes.txt",
        path: NOTES,
        size: 8,
        uploadedAt: 2,
      };

      mockSnapshot = { loaded: true, records: new Map([[NOTES, record]]) };
      putFile(NOTES, "my notes");
      mockNetwork.public.set(addressOf("my notes"), 8);
      await render({ url: NOTES });

      expect(cardText()).toContain(FOUND_TEXT);
      expect(mockRecordUploaded).not.toHaveBeenCalled();
    });

    it("records no file of this computer, none changed while it was read, none of the OS's own data and none not found", async () => {
      const changed = `${DOCS}/changed.txt`;
      const appData = "/AppData/app-notes/notes.txt";
      const absent = `${DOCS}/absent.txt`;

      putFile(changed, "changed notes");
      mockChangingOnRead.add(changed);
      putFile(appData, "app notes");
      putFile(absent, "nowhere notes");
      for (const text of ["my notes", "changed notes", "app notes"]) {
        mockNetwork.public.set(addressOf(text), Buffer.byteLength(text));
      }
      mockPicked = [changed, appData, absent];
      await render();
      await chooseOnComputer([new File(["my notes"], "notes.txt")]);
      await click(button(CHOOSE_IN_OS_TEXT));
      await settle();

      expect(
        cards().map((card) => card.textContent?.includes(FOUND_TEXT))
      ).toStrictEqual([true, true, true, false]);
      expect(mockRecordUploaded).not.toHaveBeenCalled();
    });
  });
});
