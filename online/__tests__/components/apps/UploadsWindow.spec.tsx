import { readFileSync } from "fs";
import { join } from "path";
import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import ini from "ini";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Uploads, {
  CLEAR_QUESTION,
  EMPTY_TEXT,
  START_NEW_LIST,
  UPLOADS_PAGE,
} from "components/apps/Uploads";
import {
  filesCountText,
  LINK_REFUSED_TEXT,
  UNREAD_TEXTS,
  uploadedFromText,
} from "components/apps/Uploads/MyFileRow";
import {
  FIND_LABEL,
  LINK_NOTE,
  LOOK_AGAIN_MS,
  LOOKING_TEXT,
  MY_FILES_EMPTY_TEXT,
  MY_FILES_PAGE,
  MY_FILES_TITLE,
  noMatchText,
  NONE_SHOWN_TEXTS,
  REFRESH_TEXT,
} from "components/apps/Uploads/MyFiles";
import useOpenUploads from "components/apps/Uploads/useOpenUploads";
import {
  PRIVATE_TEXT,
  uploadDateText,
} from "components/system/Uploads/UploadRow";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import defaultTheme from "styles/defaultTheme";
import {
  CHUNK_RECORD_LENGTH,
  decodeManifest,
  encodeDataMap,
  encodeManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import {
  manifestBytesOf,
  manifestLinkOf,
  privateLinkOf,
  shortAddress,
} from "utils/apps/autonomiLinks";
import type * as AutonomiUpload from "utils/apps/autonomiUpload";
import {
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
} from "utils/apps/fileSync";
import type * as PrivateAntFiles from "utils/apps/privateAntFiles";
import { type ListedAntFile } from "utils/apps/privateAntFiles";
import {
  privateUploadOf,
  type UploadedFile,
  uploadedFileManifest,
  uploadedFileOfSource,
} from "utils/apps/uploadedFile";
import {
  AUTONOMI_UPLOADS_HISTORY,
  finishUpload,
  loadUploadsHistory,
  resetUploads,
  restoreLeftUpload,
  setUploadsStorage,
  startTrackedUpload,
  updateUpload,
  UPLOADS_HISTORY_BROKEN_TEXT,
  UPLOADS_INTERRUPTED_KEY,
  UPLOADS_INTERRUPTED_TEXT,
  UPLOADS_UNDER_WAY_KEY,
  type UploadsStorage,
} from "utils/apps/uploads";


type Observed = {
  callback: IntersectionObserverCallback;
  disconnected: boolean;
  options?: IntersectionObserverInit;
  targets: Element[];
};

const ADDRESS = "52af8a18".repeat(8);
const DATA_MAP = privateUploadOf(
  encodeDataMap({
    chunks: new Uint8Array(CHUNK_RECORD_LENGTH),
    kind: "embedded",
  })
).dataMap;
const T0 = Date.UTC(2026, 9, 11, 12, 0, 0);

const mockOpen = jest.fn();
const mockMinimize = jest.fn();
const mockSetForegroundId = jest.fn();
const mockProcessesRef: { current: Record<string, Record<string, unknown>> } = {
  current: {},
};
const mockWriteText = jest.fn((_text: string) => Promise.resolve());

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcessesRef.current as unknown as ReturnType<
      typeof ProcessContext.getProcesses
    >,
  useProcessesActions: () =>
    ({
      minimize: mockMinimize,
      open: mockOpen,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
const mockResumeLeftUpload = jest.fn<
  ReturnType<typeof AutonomiUpload.resumeLeftUpload>,
  Parameters<typeof AutonomiUpload.resumeLeftUpload>
>();
const mockOsFiles = new Map<string, Buffer>();

jest.mock<Partial<typeof AutonomiUpload>>("utils/apps/autonomiUpload", () => ({
  ...jest.requireActual<typeof AutonomiUpload>("utils/apps/autonomiUpload"),
  resumeLeftUpload: (
    ...args: Parameters<typeof AutonomiUpload.resumeLeftUpload>
  ) => mockResumeLeftUpload(...args),
}));
const mockListAntFiles = jest.fn<
  ReturnType<typeof PrivateAntFiles.listAntFiles>,
  Parameters<typeof PrivateAntFiles.listAntFiles>
>();

jest.mock<Partial<typeof PrivateAntFiles>>(
  "utils/apps/privateAntFiles",
  () => ({
    ...jest.requireActual<typeof PrivateAntFiles>("utils/apps/privateAntFiles"),
    listAntFiles: (...args: Parameters<typeof PrivateAntFiles.listAntFiles>) =>
      mockListAntFiles(...args),
  })
);
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: (path: string) =>
        Promise.resolve(mockOsFiles.get(path) ?? Buffer.from("")),
      stat: (path: string) =>
        Promise.resolve({
          isDirectory: () => false,
          isFile: () => mockOsFiles.has(path),
          mtimeMs: 1_700_000_000_000,
          size: mockOsFiles.get(path)?.length ?? -1,
        }),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setForegroundId: mockSetForegroundId }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));

const observers: Observed[] = [];
const mockView = { endInView: false };

class FakeIntersectionObserver {
  private readonly observed: Observed;

  public constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    this.observed = { callback, disconnected: false, options, targets: [] };
    observers.push(this.observed);
  }

  public disconnect(): void {
    this.observed.disconnected = true;
  }

  public observe(target: Element): void {
    this.observed.targets.push(target);

    if (mockView.endInView) {
      setTimeout(
        () =>
          this.observed.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver
          ),
        0
      );
    }
  }
}

let container: HTMLDivElement;
let root: Root;

const render = (): void => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Uploads id="Uploads" />
      </ThemeProvider>
    );
  });
};

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const section = (title: string): HTMLElement | undefined =>
  [...container.querySelectorAll("section")].find(
    (element) => element.querySelector("h3")?.textContent === title
  );

const rows = (title: string): HTMLElement[] => [
  ...(section(title)?.querySelectorAll<HTMLElement>("li.upload") ?? []),
];

const names = (title: string): string[] =>
  rows(title).map((row) => row.querySelector(".name")?.textContent ?? "");

const findButton = (
  label: string,
  within: ParentNode = container
): HTMLButtonElement | undefined =>
  [...within.querySelectorAll("button")].find(
    (element) =>
      element.textContent === label ||
      element.getAttribute("aria-label") === label
  );

const button = (
  label: string,
  within: ParentNode = container
): HTMLButtonElement => {
  const match = findButton(label, within);

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const start = (
  name: string,
  resume?: (id: string) => void
): { id: string; signal: AbortSignal } => {
  let started = { id: "", signal: new AbortController().signal };

  act(() => {
    started = startTrackedUpload(
      { name, size: 2048, source: "Paint" },
      { resume }
    );
  });

  return started;
};

const UPLOADED: Parameters<typeof finishUpload>[1] = {
  address: ADDRESS,
  status: "uploaded",
};

const finished = async (
  name: string,
  outcome?: Parameters<typeof finishUpload>[1]
): Promise<string> => {
  const { id } = start(name);

  await act(() => finishUpload(id, outcome ?? UPLOADED));

  return id;
};

const waiting = async (
  name: string,
  resume?: (id: string) => void
): Promise<{ discard: jest.Mock; id: string }> => {
  const discard = jest.fn(() => Promise.resolve());
  const { id } = start(name, resume);

  await act(() =>
    finishUpload(id, {
      retained: { discard } as unknown as AntSdk.UploadRecovery,
      status: "cancelled",
    })
  );

  return { discard, id };
};

const mockFiles = new Map<string, string>();

const historyOf = (count: number): string =>
  JSON.stringify(
    Array.from({ length: count }, (_, index) => ({
      address: ADDRESS,
      finishedAt: T0 - 100_000 + index,
      id: `h${index}`,
      name: `${index}.png`,
      size: 10,
      source: "Paint",
      startedAt: T0 - 200_000,
      state: "uploaded",
      statusText: "Uploaded.",
    }))
  );

const distinctHistoryOf = (count: number): string =>
  JSON.stringify(
    Array.from({ length: count }, (_, index) => ({
      address: index.toString(16).padStart(64, "0"),
      finishedAt: T0 - 100_000 + index,
      id: `d${index}`,
      name: `${index}.png`,
      size: 10,
      source: "Paint",
      startedAt: T0 - 200_000,
      state: "uploaded",
      statusText: "Uploaded.",
    }))
  );

const memoryStorage = (): UploadsStorage => ({
  exists: (path) => Promise.resolve(mockFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readFile: (path) => Promise.resolve(Buffer.from(mockFiles.get(path) ?? "")),
  updateFolder: () => Promise.resolve(),
  writeFile: (path, data) => {
    mockFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
});

const giveStorage = (): void => {
  const storage = memoryStorage();

  setUploadsStorage(storage);
  setSyncStorage(storage);
};

const keptHistory = async (
  count: number,
  text = historyOf(count)
): Promise<void> => {
  mockFiles.set(AUTONOMI_UPLOADS_HISTORY, text);
  giveStorage();
  await act(() => loadUploadsHistory());
};

const scrollNearEnd = async (): Promise<void> => {
  const live = [...observers]
    .reverse()
    .find(({ disconnected }) => !disconnected);

  if (!live) throw new Error("Nothing watches the end of the list");

  act(() =>
    live.callback(
      [
        {
          isIntersecting: true,
          target: live.targets[0],
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver
    )
  );
  await settle();
};

const leave = (path?: string): void => {
  act(() => {
    restoreLeftUpload({
      id: "left-1",
      name: "holiday.mov",
      ...(path && { path }),
      size: 5,
      source: "AutoTube",
      startedAt: T0,
      statusText:
        "The page closed during this upload, after its payment went out.",
    });
  });
};
const fileInput = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>("input[type=file]");

  if (!input) throw new Error("No file input");

  return input;
};
const choose = async (file: File): Promise<void> => {
  const input = fileInput();

  Object.defineProperty(input, "files", {
    configurable: true,
    value: [file],
  });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
};

const PHOTO = "/Users/Public/Pictures/photo.jpg";
const SECRET = "/Users/Public/Documents/secret.pdf";
const PHOTO_ANT = "/Users/Public/Desktop/photo.jpg.ant";
const NOTES_ANT = "/Users/Public/Desktop/notes.txt.ant";
const ALBUM_ANT = "/Users/Public/Music/album.ant";
const HUGE_ANT = "/Users/Public/Downloads/huge.ant";
const OTHER_ADDRESS = "0be1a7e5".repeat(8);
const NOTES_DATA_MAP = privateUploadOf(
  encodeDataMap({
    chunks: new Uint8Array(CHUNK_RECORD_LENGTH).fill(7),
    kind: "embedded",
  })
).dataMap;
const PHOTO_ANT_BYTES = encodeManifest(
  uploadedFileManifest("photo.jpg", 2048, { address: ADDRESS })
);
const NOTES_ANT_BYTES = encodeManifest(
  uploadedFileManifest("notes.txt", 30, { dataMap: NOTES_DATA_MAP })
);
const ALBUM_ANT_BYTES = encodeManifest({
  entries: [
    {
      path: "one.mp3",
      size: 1,
      source: { address: "1".repeat(64), kind: "public" },
    },
    {
      path: "two.mp3",
      size: 2,
      source: { address: "2".repeat(64), kind: "public" },
    },
  ],
  name: "Album",
});
const ANT_FILES: ListedAntFile[] = [
  { bytes: ALBUM_ANT_BYTES, path: ALBUM_ANT, size: ALBUM_ANT_BYTES.length },
  { bytes: NOTES_ANT_BYTES, path: NOTES_ANT, size: NOTES_ANT_BYTES.length },
  { bytes: PHOTO_ANT_BYTES, path: PHOTO_ANT, size: PHOTO_ANT_BYTES.length },
  { path: HUGE_ANT, size: 2 * 1024 * 1024 },
];

const recordOf = (
  path: string,
  name: string,
  size: number,
  uploaded: UploadedFile
): SyncRecord => ({
  ...uploaded,
  blake3: "ab".repeat(32),
  contentType: "application/octet-stream",
  mtimeMs: T0 - 2000,
  name,
  path,
  size,
  uploadedAt: T0 - 1000,
});

const keepFiles = async (): Promise<void> => {
  giveStorage();
  await act(() =>
    recordUploaded(recordOf(PHOTO, "photo.jpg", 2048, { address: ADDRESS }))
  );
  await act(() =>
    recordUploaded(recordOf(SECRET, "secret.pdf", 100, { dataMap: DATA_MAP }))
  );
};

const uploadedFrom = async (
  name: string,
  address: string,
  path?: string
): Promise<void> => {
  let id = "";

  act(() => {
    ({ id } = startTrackedUpload(
      { name, ...(path && { path }), size: 10, source: "Paint" },
      {}
    ));
  });
  await act(() => finishUpload(id, { address, status: "uploaded" }));
};

const tabs = (): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>('[role="tab"]'),
];

const tabNamed = (name: string): HTMLElement => {
  const found = tabs().find((tab) => tab.textContent === name);

  if (!found) throw new Error(`No tab "${name}"`);

  return found;
};

const panel = (): HTMLElement => {
  const found = container.querySelector<HTMLElement>('[role="tabpanel"]');

  if (!found) throw new Error("No tab panel");

  return found;
};

const press = (element: Element, key: string): void => {
  act(() => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
  });
};

const openMyFiles = async (): Promise<void> => {
  render();
  await click(tabNamed(MY_FILES_TITLE));
};

const fileRows = (): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>("li.my-file"),
];

const fileNames = (): string[] =>
  fileRows().map((row) => row.querySelector(".name")?.textContent ?? "");

const fileRow = (name: string): HTMLElement => {
  const found = fileRows().find(
    (row) => row.querySelector(".name")?.textContent === name
  );

  if (!found) throw new Error(`No row "${name}"`);

  return found;
};

const placesOf = (row: HTMLElement): string[] =>
  [...row.querySelectorAll(".places .where")].map(
    (place) => place.textContent ?? ""
  );

const pill = (name: string): HTMLButtonElement => {
  const found = [
    ...container.querySelectorAll<HTMLButtonElement>(".kinds button"),
  ].find((element) => element.firstChild?.textContent === name);

  if (!found) throw new Error(`No pill "${name}"`);

  return found;
};

const pills = (): string[][] =>
  [...container.querySelectorAll<HTMLButtonElement>(".kinds button")].map(
    (element) => [
      element.firstChild?.textContent ?? "",
      element.querySelector(".count")?.textContent ?? "",
    ]
  );

const pressedPills = (): string[] =>
  [...container.querySelectorAll<HTMLButtonElement>(".kinds button")]
    .filter((element) => element.getAttribute("aria-pressed") === "true")
    .map((element) => element.firstChild?.textContent ?? "");

const tabState = (): {
  focused?: null | string;
  panelOf?: null | string;
  selected: (null | string)[];
} => ({
  focused: tabs().find((tab) => tab === document.activeElement)?.textContent,
  panelOf: tabs().find(
    (tab) => tab.id === panel().getAttribute("aria-labelledby")
  )?.textContent,
  selected: tabs()
    .filter((tab) => tab.getAttribute("aria-selected") === "true")
    .map((tab) => tab.textContent),
});

const lookState = (): {
  empty?: null | string;
  looking?: null | string;
  refreshOff: boolean;
} => ({
  empty: container.querySelector(".empty")?.textContent,
  looking: container.querySelector(".looking")?.textContent,
  refreshOff: button(REFRESH_TEXT).disabled,
});

const typeInto = (input: HTMLInputElement, text: string): void => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("the Uploads window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(T0);
    Object.defineProperty(window, "IntersectionObserver", {
      configurable: true,
      value: FakeIntersectionObserver,
      writable: true,
    });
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
    observers.length = 0;
    mockFiles.clear();
    mockView.endInView = false;
    delete (window as Partial<typeof window>).IntersectionObserver;
    localStorage.clear();
    sessionStorage.clear();
    resetUploads();
    resetSyncRecords();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe("its list", () => {
    it("says how uploads come to it when there are none", () => {
      render();

      expect(container.querySelector(".empty")?.textContent).toBe(EMPTY_TEXT);
      expect(container.querySelectorAll("section")).toHaveLength(0);
    });

    it("has the uploads under way and waiting under Uploading now, the finished under Earlier, the newest first", async () => {
      await finished("a.png");
      await finished("b.png");
      start("c.png");
      await waiting("d.png");
      render();

      expect(names("Uploading now")).toStrictEqual(["d.png", "c.png"]);
      expect(names("Earlier")).toStrictEqual(["b.png", "a.png"]);
      expect(container.querySelector(".empty")).toBeNull();
    });

    it("follows the store: an upload shows as it starts and moves on as it ends", async () => {
      render();

      const { id } = start("new.png");

      expect(names("Uploading now")).toStrictEqual(["new.png"]);
      expect(container.querySelector(".empty")).toBeNull();

      await act(() =>
        finishUpload(id, { address: ADDRESS, status: "uploaded" })
      );

      expect(section("Uploading now")).toBeUndefined();
      expect(names("Earlier")).toStrictEqual(["new.png"]);
    });

    it("draws an upload's progress: the records stored of the total, or that it is under way", () => {
      const { id } = start("counted.png");

      start("starting.png");
      act(() =>
        updateUpload(id, {
          progress: { done: 1, total: 4 },
          state: "uploading",
          statusText: "Uploading: 1 of 4 records stored…",
        })
      );
      render();

      const [starting, counted] = rows("Uploading now").map((row) =>
        row.querySelector("progress")
      );

      expect([counted?.value, counted?.max]).toStrictEqual([1, 4]);
      expect(starting?.hasAttribute("value")).toBe(false);
      expect(
        rows("Uploading now")[1].querySelector(".status")?.textContent
      ).toBe("Uploading: 1 of 4 records stored…");
    });

    it("lists the files of a batch as one row under Uploading now: their count and names, the size of all of them, the price once", () => {
      act(() => {
        ["a.png", "b.png"].forEach((name, index) => {
          const { id } = startTrackedUpload({
            batch: { count: 2, id: "batch-1", index },
            name,
            size: 2048,
            source: "Add files to Autonomi",
          });

          updateUpload(id, {
            cost: { atto: "300000000000000", text: "0.0003 ANT" },
          });
        });
      });
      render();

      const [row] = rows("Uploading now");

      expect(names("Uploading now")).toStrictEqual(["2 files"]);
      expect(row.querySelector(".where")?.textContent).toBe("a.png, b.png");
      expect(
        [...row.querySelectorAll(".details span")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([
        "Add files to Autonomi",
        uploadDateText(T0),
        "4.00 KB",
        "0.0003 ANT",
      ]);
    });

    it("gives each upload's app, date, size and the price paid", async () => {
      const { id } = start("priced.png");

      act(() =>
        updateUpload(id, {
          cost: { atto: "300000000000000", text: "0.0003 ANT" },
        })
      );
      await act(() =>
        finishUpload(id, { address: ADDRESS, status: "uploaded" })
      );
      render();

      const details = [
        ...(rows("Earlier")[0].querySelectorAll(".details span") ?? []),
      ];

      expect(details.map(({ textContent }) => textContent)).toStrictEqual([
        "Paint",
        uploadDateText(T0),
        "2.00 KB",
        "0.0003 ANT",
      ]);
      expect(details[3].getAttribute("title")).toBe("300000000000000 attos");
    });

    it("says where a file of the OS is, which stays there once uploaded, and nothing for another", () => {
      act(() => {
        startTrackedUpload({
          name: "notes.txt",
          path: "/Users/Public/Desktop/notes.txt",
          size: 8,
          source: "Files to update",
        });
      });
      start("picture.png");
      render();

      const [picture, notes] = rows("Uploading now");

      expect(notes.querySelector(".where")?.textContent).toBe(
        "/Users/Public/Desktop/notes.txt"
      );
      expect(notes.querySelector(".where")?.getAttribute("title")).toBe(
        "/Users/Public/Desktop/notes.txt"
      );
      expect(picture.querySelector(".where")).toBeNull();
    });

    it("says where a file of the OS is under Earlier too, once its upload has ended", async () => {
      let id = "";

      act(() => {
        ({ id } = startTrackedUpload({
          name: "notes.txt",
          path: "/Users/Public/Desktop/notes.txt",
          size: 8,
          source: "Files to update",
        }));
      });
      await act(() =>
        finishUpload(id, { address: ADDRESS, status: "uploaded" })
      );
      render();

      const [notes] = rows("Earlier");

      expect(rows("Uploading now")).toStrictEqual([]);
      expect(notes.querySelector(".where")?.textContent).toBe(
        "/Users/Public/Desktop/notes.txt"
      );
      expect(notes.querySelector(".where")?.getAttribute("title")).toBe(
        "/Users/Public/Desktop/notes.txt"
      );
    });

    it("writes no date for a time no date can hold, rather than fail", () => {
      expect(uploadDateText(1e20)).toBe("");
      expect(uploadDateText(T0)).not.toBe("");
    });

    it("says why an upload failed, and that one was cancelled", async () => {
      await finished("failed.png", {
        status: "failed",
        text: "The upload failed: no peers.",
      });
      await finished("cancelled.png", { status: "cancelled" });
      render();

      expect(
        rows("Earlier").map((row) => row.querySelector(".status")?.textContent)
      ).toStrictEqual(["Cancelled. Nothing was paid.", "Failed: no peers."]);
    });
  });

  describe("its rows' buttons", () => {
    it("stop an upload under way with Cancel", async () => {
      const { signal } = start("running.png");

      render();
      await click(button("Cancel the upload of running.png"));

      expect(signal.aborted).toBe(true);
      expect(findButton("Cancel the upload of running.png")).toBeUndefined();
    });

    describe("of a paid upload a closed page left", () => {
      afterEach(() => {
        mockOsFiles.clear();
      });

      it("offer Resume, which takes the same file again, and Discard", async () => {
        const clicked = jest
          .spyOn(HTMLInputElement.prototype, "click")
          .mockReturnValue(undefined);

        mockResumeLeftUpload.mockReturnValue({
          id: "left-1",
          outcome: new Promise(() => {
            // empty
          }),
        });
        leave();
        render();

        expect(
          rows("Uploading now")[0].querySelector(".status")?.textContent
        ).toBe(
          "The page closed during this upload, after its payment went out."
        );

        await click(button("Resume"));

        expect(clicked).toHaveBeenCalledTimes(1);

        const file = new File(["video"], "holiday.mov");

        await choose(file);

        expect(mockResumeLeftUpload).toHaveBeenCalledWith(
          "left-1",
          file,
          expect.objectContaining({ askedIn: "the OS's own window" })
        );
        clicked.mockRestore();
      });

      it("say why a file chosen again is refused, as not the upload's", async () => {
        mockResumeLeftUpload.mockReturnValue({
          refused: "That is not the file of this upload.",
        });
        leave();
        render();
        await choose(new File(["another"], "other.mov"));

        expect(container.querySelector("[role=alert]")?.textContent).toBe(
          "That is not the file of this upload."
        );
      });

      it("read a file of the OS again at its place for Resume", async () => {
        mockOsFiles.set(
          "/Users/Public/Videos/holiday.mov",
          Buffer.from("video")
        );
        mockResumeLeftUpload.mockReturnValue({
          id: "left-1",
          outcome: new Promise(() => {
            // empty
          }),
        });
        leave("/Users/Public/Videos/holiday.mov");
        render();
        await click(button("Resume"));

        const [id, input, callbacks] = mockResumeLeftUpload.mock.calls[0];

        expect(id).toBe("left-1");
        expect(input.size).toBe(5);
        expect(callbacks.onUploaded).toStrictEqual(expect.any(Function));
      });

      it("discard it, which then says so under Earlier", async () => {
        leave();
        render();
        await click(button("Discard"));

        expect(section("Uploading now")).toBeUndefined();
        expect(rows("Earlier")[0].querySelector(".status")?.textContent).toBe(
          "Discarded; a payment that went out for it is not refunded."
        );
      });
    });

    it("resume a paid upload waiting, through the store", async () => {
      const resume = jest.fn();
      const { id } = await waiting("kept.png", resume);

      render();
      await click(button("Resume"));

      expect(resume).toHaveBeenCalledWith(id);
    });

    it("discard a paid upload waiting, which then says so under Earlier", async () => {
      const { discard } = await waiting("kept.png");

      render();
      await click(button("Discard"));

      expect(discard).toHaveBeenCalledTimes(1);
      expect(section("Uploading now")).toBeUndefined();
      expect(rows("Earlier")[0].querySelector(".status")?.textContent).toBe(
        "Discarded after the payment went out; the payment is not refunded."
      );
    });

    it("give an uploaded file's short address, which Copy copies whole", async () => {
      await finished("done.png");
      render();

      const short = container.querySelector(".address .short");

      expect(short?.textContent).toBe(shortAddress(ADDRESS));
      expect(short?.getAttribute("title")).toBe(ADDRESS);

      await click(button("Copy the address of done.png"));

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(button("Copy the address of done.png").textContent).toBe("Copied");
    });

    it("show the whole address to copy by hand when copying is refused", async () => {
      mockWriteText.mockRejectedValueOnce(new Error("NotAllowedError"));
      await finished("done.png");
      render();
      await click(button("Copy the address of done.png"));

      expect(container.querySelector(".refused .full")?.textContent).toBe(
        ADDRESS
      );
    });

    it("open an uploaded file in the Autonomi Browser", async () => {
      await finished("done.png");
      render();
      await click(button("Open"));

      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
        url: ADDRESS,
      });
    });

    it("say Private for a private file, with no address to copy or open: its key is shown nowhere", async () => {
      await finished("secret.png", { dataMap: DATA_MAP, status: "uploaded" });
      render();

      expect(container.querySelector(".address .private")?.textContent).toBe(
        PRIVATE_TEXT
      );
      expect(container.querySelector(".address .short")).toBeNull();
      expect(findButton("Copy the address of secret.png")).toBeUndefined();
      expect(findButton("Open")).toBeUndefined();
      expect(container.textContent).not.toContain(DATA_MAP);
    });
  });

  describe("its earlier uploads", () => {
    it(`are drawn ${UPLOADS_PAGE} at a time, the next as the end of the list comes near`, async () => {
      await keptHistory(120);
      render();

      expect(rows("Earlier")).toHaveLength(UPLOADS_PAGE);
      expect(observers[0]?.options?.root).toBe(
        container.querySelector(".list")
      );
      expect(observers[0]?.targets).toStrictEqual([
        container.querySelector("li.more"),
      ]);

      await scrollNearEnd();

      expect(rows("Earlier")).toHaveLength(2 * UPLOADS_PAGE);

      await scrollNearEnd();

      expect(rows("Earlier")).toHaveLength(120);
    });

    it("keep coming while the end of the list stays in view", async () => {
      mockView.endInView = true;
      await keptHistory(120);
      render();

      for (let round = 0; round < 4; round += 1) {
        // eslint-disable-next-line no-await-in-loop
        await settle();
      }

      expect(rows("Earlier")).toHaveLength(120);
    });

    it("stop being watched once all are drawn", async () => {
      await keptHistory(60);
      render();
      await scrollNearEnd();

      expect(container.querySelector("li.more")).toBeNull();
      expect(observers.every(({ disconnected }) => disconnected)).toBe(true);
    });

    it("come with Show more where the browser has no IntersectionObserver", async () => {
      delete (window as Partial<typeof window>).IntersectionObserver;
      await keptHistory(120);
      render();
      await click(button("Show more (70 left)"));

      expect(rows("Earlier")).toHaveLength(2 * UPLOADS_PAGE);
      expect(findButton("Show more (20 left)")).toBeDefined();
    });

    it("are cleared only once Clear is confirmed, a paid upload waiting kept", async () => {
      await finished("old.png");

      const { discard } = await waiting("kept.png");

      render();
      await click(button("Clear list"));

      expect(container.querySelector(".confirm p")?.textContent).toBe(
        CLEAR_QUESTION
      );

      await click(button("Cancel"));

      expect(names("Earlier")).toStrictEqual(["old.png"]);

      await click(button("Clear list"));
      await click(button("Clear"));

      expect(section("Earlier")).toBeUndefined();
      expect(names("Uploading now")).toStrictEqual(["kept.png"]);
      expect(discard).not.toHaveBeenCalled();
    });
  });

  describe("the history file", () => {
    it("is read again as the window opens, for what another tab wrote", async () => {
      await keptHistory(1);
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, historyOf(3));
      render();
      await settle();

      expect(names("Earlier")).toStrictEqual(["2.png", "1.png", "0.png"]);
    });

    it("is said not to be a list of uploads when it is not, and Start a new list replaces it", async () => {
      await keptHistory(0, "{ not json");
      render();
      await settle();

      expect(container.querySelector(".notice")?.textContent).toContain(
        UPLOADS_HISTORY_BROKEN_TEXT
      );

      await click(button(START_NEW_LIST));

      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe("[]\n");
      expect(mockFiles.get(`${AUTONOMI_UPLOADS_HISTORY}.bad`)).toBe(
        "{ not json"
      );
      expect(container.querySelector(".notice")).toBeNull();
    });
  });

  describe("the note of uploads cut off", () => {
    it("says a reload cut uploads off, until it is dismissed", async () => {
      sessionStorage.setItem(UPLOADS_UNDER_WAY_KEY, "true");
      await keptHistory(0);
      render();

      expect(container.querySelector(".notice")?.textContent).toContain(
        UPLOADS_INTERRUPTED_TEXT
      );

      await click(button("Dismiss"));

      expect(container.querySelector(".notice")).toBeNull();
      expect(sessionStorage.getItem(UPLOADS_INTERRUPTED_KEY)).toBeNull();
    });

    it("says nothing after a page that left no upload under way", async () => {
      await keptHistory(0);
      render();

      expect(container.querySelector(".notice")).toBeNull();
    });
  });

  describe("its tab My files on Autonomi", () => {
    beforeEach(() => {
      mockListAntFiles.mockResolvedValue([]);
    });

    it("is the second tab, after Uploads, which the window opens on; the arrow keys move between them", async () => {
      render();

      const [uploads, files] = tabs();

      expect(tabs().map((tab) => tab.textContent)).toStrictEqual([
        "Uploads",
        MY_FILES_TITLE,
      ]);
      expect({
        ...tabState(),
        empty: container.querySelector(".empty")?.textContent,
      }).toStrictEqual({
        empty: EMPTY_TEXT,
        focused: undefined,
        panelOf: "Uploads",
        selected: ["Uploads"],
      });

      await click(files);

      expect({
        ...tabState(),
        bar: container.querySelector(".files-bar") !== null,
      }).toStrictEqual({
        bar: true,
        focused: undefined,
        panelOf: MY_FILES_TITLE,
        selected: [MY_FILES_TITLE],
      });

      press(files, "ArrowLeft");

      expect(tabState()).toStrictEqual({
        focused: "Uploads",
        panelOf: "Uploads",
        selected: ["Uploads"],
      });

      press(uploads, "End");
      await settle();

      expect(tabState()).toStrictEqual({
        focused: MY_FILES_TITLE,
        panelOf: MY_FILES_TITLE,
        selected: [MY_FILES_TITLE],
      });
    });

    it("lists each file on the network once, by name, from the OS's records, its uploads and the Autonomi files of the user's folders", async () => {
      await keepFiles();
      await uploadedFrom("photo.jpg", ADDRESS, PHOTO);
      await uploadedFrom("old.png", OTHER_ADDRESS);
      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await openMyFiles();

      expect(fileNames()).toStrictEqual([
        "Album",
        "huge",
        "notes.txt",
        "old.png",
        "photo.jpg",
        "secret.pdf",
      ]);
      expect({
        notes: placesOf(fileRow("notes.txt")),
        photo: placesOf(fileRow("photo.jpg")),
        secret: placesOf(fileRow("secret.pdf")),
      }).toStrictEqual({
        notes: [NOTES_ANT],
        photo: [PHOTO, PHOTO_ANT],
        secret: [SECRET],
      });
      expect(fileRow("photo.jpg").querySelector("p.where")).toBeNull();
      expect(
        fileRow("photo.jpg").querySelector(".details")?.textContent
      ).toContain("Paint");
    });

    it("has a public file's address with Copy and Open, and Open folder for each place that is it", async () => {
      await keepFiles();
      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await openMyFiles();

      const photo = fileRow("photo.jpg");

      expect({
        privateTag: photo.querySelector(".private") !== null,
        short: photo.querySelector(".short")?.textContent,
      }).toStrictEqual({ privateTag: false, short: shortAddress(ADDRESS) });

      await click(button("Copy the address of photo.jpg", photo));

      expect(mockWriteText).toHaveBeenCalledWith(ADDRESS);
      expect(button("Copy the address of photo.jpg", photo).textContent).toBe(
        "Copied"
      );

      await click(button("Open photo.jpg", photo));

      expect(mockOpen).toHaveBeenLastCalledWith("AutonomiBrowser", {
        url: ADDRESS,
      });

      await click(button(`Open the folder of ${PHOTO}`, photo));
      await click(button(`Open the folder of ${PHOTO_ANT}`, photo));

      expect(mockOpen.mock.calls.slice(-2)).toStrictEqual([
        ["FileExplorer", { url: "/Users/Public/Pictures" }],
        ["FileExplorer", { url: "/Users/Public/Desktop" }],
      ]);
    });

    it("has a private file's Copy link, the link of the Autonomi file Save Autonomi file writes, and shows its key nowhere", async () => {
      await keepFiles();
      await openMyFiles();

      const secret = fileRow("secret.pdf");
      const link = privateLinkOf("secret.pdf", 100, { dataMap: DATA_MAP });

      expect({
        copyAddress: findButton("Copy the address of secret.pdf"),
        kind: secret.dataset.kind,
        note: container.querySelector(".note")?.textContent,
        privateTag: secret.querySelector(".private")?.textContent,
        rowClass: secret.className,
        short: secret.querySelector(".short") !== null,
      }).toStrictEqual({
        copyAddress: undefined,
        kind: "private",
        note: LINK_NOTE,
        privateTag: PRIVATE_TEXT,
        rowClass: "upload my-file",
        short: false,
      });

      await click(button("Copy the link of secret.pdf", secret));

      expect(mockWriteText).toHaveBeenCalledWith(link);

      const bytes = manifestBytesOf(link);
      const source = bytes && singleSourceOf(decodeManifest(bytes));

      expect(source && uploadedFileOfSource(source)).toStrictEqual({
        dataMap: DATA_MAP,
      });
      expect(
        [DATA_MAP, link].filter((text) => container.innerHTML.includes(text))
      ).toStrictEqual([]);

      await click(button("Open secret.pdf", secret));

      expect(mockOpen).toHaveBeenLastCalledWith("AutonomiBrowser", {
        url: link,
      });
    });

    it("copies an Autonomi file's own bytes as the link of the private file it alone holds the key of, and opens that file", async () => {
      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await openMyFiles();

      const notes = fileRow("notes.txt");

      expect(notes.querySelector(".private")?.textContent).toBe(PRIVATE_TEXT);

      await click(button("Copy the link of notes.txt", notes));

      expect(mockWriteText).toHaveBeenCalledWith(
        manifestLinkOf(NOTES_ANT_BYTES)
      );

      await click(button("Open notes.txt", notes));

      expect(mockOpen).toHaveBeenLastCalledWith("AutonomiBrowser", {
        url: NOTES_ANT,
      });
    });

    it("says how many files an Autonomi file of several lists, and that Open reads one too large to read here", async () => {
      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await openMyFiles();

      const album = fileRow("Album");

      expect({
        count: album.querySelector(".head .count")?.textContent,
        short: album.querySelector(".short") !== null,
      }).toStrictEqual({ count: filesCountText(2), short: false });

      await click(button("Copy the link of Album", album));

      expect(mockWriteText).toHaveBeenCalledWith(
        manifestLinkOf(ALBUM_ANT_BYTES)
      );

      const huge = fileRow("huge");

      expect({
        copyLink: findButton("Copy the link of huge"),
        unread: huge.querySelector(".unread")?.textContent,
      }).toStrictEqual({ copyLink: undefined, unread: UNREAD_TEXTS.large });

      await click(button("Open huge", huge));

      expect(mockOpen).toHaveBeenLastCalledWith("AutonomiBrowser", {
        url: HUGE_ANT,
      });
    });

    it("says where a public file was uploaded from when no file of the OS is it now", async () => {
      giveStorage();
      await uploadedFrom(
        "old.png",
        OTHER_ADDRESS,
        "/Users/Public/Pictures/old.png"
      );
      await openMyFiles();

      const old = fileRow("old.png");

      expect(old.querySelector("p.where")?.textContent).toBe(
        uploadedFromText("/Users/Public/Pictures/old.png")
      );
      expect(old.querySelector(".places")).toBeNull();
      expect(old.querySelector(".details")?.textContent).toContain("Paint");
    });

    it("shows all the files, the public ones, the private ones, or those an Autonomi file stands for, each pill with its count", async () => {
      await keepFiles();
      await uploadedFrom("old.png", OTHER_ADDRESS);
      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await openMyFiles();

      expect({ pills: pills(), pressed: pressedPills() }).toStrictEqual({
        pills: [
          ["All", "6"],
          ["Public", "3"],
          ["Private", "2"],
          ["Autonomi files (.ant)", "4"],
        ],
        pressed: ["All"],
      });

      await click(pill("Private"));

      expect({ names: fileNames(), pressed: pressedPills() }).toStrictEqual({
        names: ["notes.txt", "secret.pdf"],
        pressed: ["Private"],
      });

      await click(pill("Autonomi files (.ant)"));

      expect(fileNames()).toStrictEqual([
        "Album",
        "huge",
        "notes.txt",
        "photo.jpg",
      ]);

      await click(pill("Public"));

      expect(fileNames()).toStrictEqual(["Album", "old.png", "photo.jpg"]);
    });

    it("has a Find box from more than ten files, which keeps those whose name or place holds what is typed", async () => {
      await keptHistory(10, distinctHistoryOf(10));
      await openMyFiles();

      expect(container.querySelector(".find")).toBeNull();

      await click(pill("Private"));

      expect(container.querySelector(".empty")?.textContent).toBe(
        NONE_SHOWN_TEXTS.private
      );

      await click(pill("All"));
      await uploadedFrom("extra.png", "e".repeat(64));

      const find = container.querySelector<HTMLInputElement>("input.find");

      if (!find) throw new Error("No Find box");

      expect(find.getAttribute("aria-label")).toBe(FIND_LABEL);

      typeInto(find, "EXTRA");

      expect(fileNames()).toStrictEqual(["extra.png"]);

      typeInto(find, "zzz");

      expect({
        empty: container.querySelector(".empty")?.textContent,
        names: fileNames(),
      }).toStrictEqual({ empty: noMatchText("zzz"), names: [] });
    });

    it("says it looks for Autonomi files while it does, then how files come to it when there are none", async () => {
      let found: ((files: ListedAntFile[]) => void) | undefined;

      mockListAntFiles.mockReturnValue(
        new Promise((resolve) => {
          found = resolve;
        })
      );
      await openMyFiles();

      expect(lookState()).toStrictEqual({
        empty: undefined,
        looking: LOOKING_TEXT,
        refreshOff: true,
      });

      act(() => found?.([]));
      await settle();

      expect(lookState()).toStrictEqual({
        empty: MY_FILES_EMPTY_TEXT,
        looking: undefined,
        refreshOff: false,
      });
    });

    it("looks for the Autonomi files again on Refresh, and a moment after an upload ends", async () => {
      giveStorage();
      await openMyFiles();

      expect(mockListAntFiles).toHaveBeenCalledTimes(1);

      await click(button(REFRESH_TEXT));

      expect(mockListAntFiles).toHaveBeenCalledTimes(2);

      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await uploadedFrom("notes.txt", OTHER_ADDRESS);

      expect(mockListAntFiles).toHaveBeenCalledTimes(2);

      await act(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, LOOK_AGAIN_MS + 100);
          })
      );
      await settle();

      expect(mockListAntFiles).toHaveBeenCalledTimes(3);
      expect(fileNames()).toContain("Album");
    });

    it(`draws ${MY_FILES_PAGE} files at a time, the next as the end of the list comes near`, async () => {
      await keptHistory(120, distinctHistoryOf(120));
      await openMyFiles();

      expect(fileRows()).toHaveLength(MY_FILES_PAGE);
      expect(
        [...observers].reverse().find(({ disconnected }) => !disconnected)
          ?.options?.root
      ).toBe(panel().querySelector(".list"));

      await scrollNearEnd();

      expect(fileRows()).toHaveLength(2 * MY_FILES_PAGE);

      await scrollNearEnd();

      expect(fileRows()).toHaveLength(120);
    });

    it("shows the link to copy by hand where copying is refused", async () => {
      mockListAntFiles.mockResolvedValue(ANT_FILES);
      await openMyFiles();
      mockWriteText.mockRejectedValueOnce(new Error("Refused"));

      const notes = fileRow("notes.txt");

      await click(button("Copy the link of notes.txt", notes));

      expect(notes.querySelector(".refused")?.textContent).toBe(
        `${LINK_REFUSED_TEXT} ${manifestLinkOf(NOTES_ANT_BYTES)}`
      );
      expect(notes.querySelector(".refused .full")?.textContent).toBe(
        manifestLinkOf(NOTES_ANT_BYTES)
      );
    });
  });
});

const Opener = ({
  onReady,
}: {
  onReady: (open: () => void) => void;
}): React.ReactElement => {
  onReady(useOpenUploads());

  return <span />;
};

describe("opening the Uploads window", () => {
  let openUploads: () => void;
  let openerRoot: Root;
  let openerContainer: HTMLDivElement;

  beforeEach(() => {
    jest.useFakeTimers();
    openerContainer = document.createElement("div");
    document.body.append(openerContainer);
    openerRoot = createRoot(openerContainer);
    act(() =>
      openerRoot.render(
        <Opener
          onReady={(open) => {
            openUploads = open;
          }}
        />
      )
    );
  });

  afterEach(() => {
    act(() => openerRoot.unmount());
    openerContainer.remove();
    mockProcessesRef.current = {};
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("opens it when none is open", () => {
    openUploads();

    expect(mockOpen).toHaveBeenCalledWith("Uploads");
    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("brings a running one back from the taskbar and to the front, once the click is over", () => {
    mockProcessesRef.current = { Uploads: { minimized: true } };
    openUploads();

    expect(mockSetForegroundId).not.toHaveBeenCalled();

    act(() => jest.runAllTimers());

    expect(mockMinimize).toHaveBeenCalledWith("Uploads");
    expect(mockSetForegroundId).toHaveBeenCalledWith("Uploads");
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("opens a new one for a window that is closing", () => {
    mockProcessesRef.current = { Uploads: { closing: true } };
    openUploads();

    expect(mockOpen).toHaveBeenCalledWith("Uploads");
  });
});

describe("the Uploads app", () => {
  it("is a single window of 480 by 560, titled Uploads, with its own icon", () => {
    expect(processDirectory.Uploads).toMatchObject({
      defaultSize: { height: 560, width: 480 },
      icon: "/System/Icons/uploads.webp",
      singleton: true,
      title: "Uploads",
    });
  });

  it("is in the Start Menu, which opens it", () => {
    const { InternetShortcut } = ini.parse(
      readFileSync(
        join(process.cwd(), "public/Users/Public/Start Menu/Uploads.url"),
        "utf8"
      )
    ) as { InternetShortcut?: Record<string, string> };

    expect({ ...InternetShortcut }).toStrictEqual({
      BaseURL: "Uploads",
      Comment: "Your uploads to the Autonomi network, and all your files on it",
      IconFile: "/System/Icons/uploads.webp",
    });
  });
});
