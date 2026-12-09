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
import { CHUNK_RECORD_LENGTH, encodeDataMap } from "utils/apps/antManifest";
import { shortAddress } from "utils/apps/autonomiLinks";
import type * as AutonomiUpload from "utils/apps/autonomiUpload";
import { privateUploadOf } from "utils/apps/uploadedFile";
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

const keptHistory = async (
  count: number,
  text = historyOf(count)
): Promise<void> => {
  const storage: UploadsStorage = {
    exists: (path) => Promise.resolve(mockFiles.has(path)),
    mkdirRecursive: () => Promise.resolve(),
    readFile: (path) => Promise.resolve(Buffer.from(mockFiles.get(path) ?? "")),
    updateFolder: () => Promise.resolve(),
    writeFile: (path, data) => {
      mockFiles.set(path, data.toString());

      return Promise.resolve(true);
    },
  };

  mockFiles.set(AUTONOMI_UPLOADS_HISTORY, text);
  setUploadsStorage(storage);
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
      expect(observers[0]?.options).toMatchObject({
        root: container.querySelector(".list"),
      });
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
      Comment: "Your uploads to the Autonomi network, under way and earlier",
      IconFile: "/System/Icons/uploads.webp",
    });
  });
});
