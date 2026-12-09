import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { encodeDataMap } from "utils/apps/antManifest";
import type * as UploadsModule from "utils/apps/uploads";
import {
  answerUpload,
  askUploadPrice,
  AUTONOMI_UPLOADS_HISTORY,
  AUTONOMI_UPLOADS_HISTORY_ASIDE,
  AUTONOMI_UPLOADS_RECORD,
  cancelUpload,
  clearUploadsHistory,
  discardUpload,
  dismissUploadsInterrupted,
  finishUpload,
  groupUploads,
  loadUploadsHistory,
  MAX_UPLOADS_HISTORY,
  nextWidgetChange,
  paidOnRow,
  PRIVATE_UPLOAD_WORD,
  removeUpload,
  resetUploads,
  restartUpload,
  resumeUpload,
  setUploadOwner,
  setUploadsStorage,
  startNewUploadsHistory,
  startTrackedUpload,
  subscribeUploads,
  updateUpload,
  UPLOAD_CANCELLED_TEXT,
  UPLOAD_DISCARDED_TEXT,
  UPLOAD_RESUME_PAID_TEXT,
  UPLOAD_RESUMING_TEXT,
  UPLOAD_STOPPED_PAID_TEXT,
  type UploadItem,
  type UploadOutcome,
  uploadRecordText,
  UPLOADS_INTERRUPTED_KEY,
  UPLOADS_UNDER_WAY_KEY,
  uploadsSnapshot,
  widgetSelection,
} from "utils/apps/uploads";


type FakeRecovery = { discard: jest.Mock<Promise<void>, []> };

const DOCUMENTS = "/Users/Public/Documents";
const ADDRESS = "ab".repeat(32);
const OTHER_ADDRESS = "cd".repeat(32);
const DATA_MAP = Buffer.from(
  encodeDataMap({ chunks: new Uint8Array(68), kind: "embedded" })
).toString("base64");
const T0 = Date.UTC(2026, 9, 11, 12, 0, 0);

const mockFiles = new Map<string, string>();
const mockFolders = new Set<string>();
const fs = {
  exists: jest.fn<Promise<boolean>, [string]>((path) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path))
  ),
  mkdirRecursive: jest.fn<Promise<void>, [string]>((path) => {
    mockFolders.add(path);

    return Promise.resolve();
  }),
  readFile: jest.fn<Promise<Buffer>, [string]>((path) => {
    const text = mockFiles.get(path);

    return text === undefined
      ? Promise.reject(new Error("ENOENT"))
      : Promise.resolve(Buffer.from(text));
  }),
  updateFolder: jest.fn<Promise<void>, [string, string?]>(() =>
    Promise.resolve()
  ),
  writeFile: jest.fn<Promise<boolean>, [string, Buffer | string, boolean?]>(
    (path, data) => {
      mockFiles.set(path, data.toString());

      return Promise.resolve(true);
    }
  ),
};

let now: number;

const fakeRecovery = (): FakeRecovery => ({
  discard: jest.fn(() => Promise.resolve()),
});

const asRecovery = (recovery: FakeRecovery): AntSdk.UploadRecovery =>
  recovery as unknown as AntSdk.UploadRecovery;

const start = (
  name = "picture.png",
  resume?: (id: string) => void
): { id: string; signal: AbortSignal } =>
  startTrackedUpload({ name, size: 2048, source: "Paint" }, { resume });

const ready = async (): Promise<void> => {
  setUploadsStorage(fs);
  await loadUploadsHistory();
};

const current = (): readonly UploadItem[] => uploadsSnapshot().current;
const earlier = (): readonly UploadItem[] => uploadsSnapshot().earlier;

const historyFile = (): UploadItem[] =>
  JSON.parse(mockFiles.get(AUTONOMI_UPLOADS_HISTORY) ?? "null") as UploadItem[];

const entry = (
  id: string,
  finishedAt: number,
  fields: Partial<UploadItem> = {}
): Partial<UploadItem> => ({
  address: ADDRESS,
  finishedAt,
  id,
  name: `${id}.png`,
  size: 10,
  source: "Paint",
  startedAt: finishedAt - 1000,
  state: "uploaded",
  statusText: "Uploaded.",
  ...fields,
});

const keepHistory = (entries: unknown[]): void => {
  mockFiles.set(AUTONOMI_UPLOADS_HISTORY, JSON.stringify(entries));
};

const widgetNames = (at: number): string[] =>
  widgetSelection(uploadsSnapshot(), at).rows.map(({ item: { name } }) => name);

const otherTab = async (): Promise<typeof UploadsModule> => {
  let tab: typeof UploadsModule | undefined;

  await jest.isolateModulesAsync(async () => {
    tab = await import("utils/apps/uploads");
  });

  if (!tab) throw new Error("No other tab");

  tab.setUploadsStorage(fs);
  await tab.loadUploadsHistory();

  return tab;
};

const finishIn = async (
  tab: typeof UploadsModule,
  name: string
): Promise<void> => {
  const { id } = tab.startTrackedUpload({ name, size: 1, source: "Paint" });

  await tab.finishUpload(id, { address: ADDRESS, status: "uploaded" });
};

const historyIds = (): string[] => historyFile().map(({ id }) => id);

const uploaded = (address = ADDRESS): UploadOutcome => ({
  address,
  status: "uploaded",
});

const uploadedPrivate = (): UploadOutcome => ({
  dataMap: DATA_MAP,
  status: "uploaded",
});

const retained = async (
  outcome: "cancelled" | "failed" = "cancelled",
  resume?: (id: string) => void
): Promise<{ id: string; recovery: FakeRecovery }> => {
  const recovery = fakeRecovery();
  const { id } = start("kept.png", resume);

  await finishUpload(
    id,
    outcome === "failed"
      ? {
          retained: asRecovery(recovery),
          status: "failed",
          text: "The upload failed: no peers.",
        }
      : { retained: asRecovery(recovery), status: "cancelled" }
  );

  return { id, recovery };
};

const awaiting = (name = "picture.png"): string => {
  const { id } = start(name);

  updateUpload(id, {
    state: "awaitingConfirmation",
    statusText: "Uploading costs 0.0003 ANT.",
  });

  return id;
};
const windowQuestion = (): {
  answer: (pay: boolean) => void;
  ask: (answered: AbortSignal) => Promise<boolean>;
  signals: AbortSignal[];
} => {
  const signals: AbortSignal[] = [];
  const answers: ((pay: boolean) => void)[] = [];

  return {
    answer: (pay) => answers.forEach((resolve) => resolve(pay)),
    ask: (answered) => {
      signals.push(answered);

      return new Promise<boolean>((resolve) => {
        answers.push(resolve);
      });
    },
    signals,
  };
};

describe("the uploads store", () => {
  beforeEach(() => {
    now = T0;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    mockFolders.add(DOCUMENTS);
  });

  afterEach(() => {
    resetUploads();
    localStorage.clear();
    sessionStorage.clear();
    mockFiles.clear();
    mockFolders.clear();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe("an upload under way", () => {
    it("is listed as it starts: preparing, cancellable, the newest first", () => {
      start("first.png");
      now += 10;
      start("second.png");

      expect(current().map(({ name }) => name)).toStrictEqual([
        "second.png",
        "first.png",
      ]);
      expect(current()[1]).toMatchObject({
        cancellable: true,
        size: 2048,
        source: "Paint",
        startedAt: T0,
        state: "preparing",
      });
    });

    it("takes what its upload says, a new snapshot each time", () => {
      const { id } = start();
      const before = uploadsSnapshot();

      updateUpload(id, {
        progress: { done: 1, total: 2 },
        state: "uploading",
        statusText: "Uploading: 1 of 2 records stored…",
      });
      updateUpload("someone-else", { statusText: "Not mine" });

      expect(uploadsSnapshot()).not.toBe(before);
      expect(current()[0]).toMatchObject({
        progress: { done: 1, total: 2 },
        state: "uploading",
        statusText: "Uploading: 1 of 2 records stored…",
      });
    });

    it("is stopped by Cancel, which aborts its signal once", () => {
      const { id, signal } = start();
      const aborted = jest.fn();

      signal.addEventListener("abort", aborted);
      cancelUpload(id);
      cancelUpload(id);

      expect(signal.aborted).toBe(true);
      expect(aborted).toHaveBeenCalledTimes(1);
      expect(current()[0].cancellable).toBe(false);
    });

    it("has no Cancel once its upload says it cannot be stopped", () => {
      const { id, signal } = start();

      updateUpload(id, { cancellable: false });
      cancelUpload(id);
      cancelUpload("not-there");

      expect(signal.aborted).toBe(false);
    });

    it("tells its listeners of each change, until they unsubscribe", () => {
      const listener = jest.fn();
      const unsubscribe = subscribeUploads(listener);
      const { id } = start();

      updateUpload(id, { statusText: "Uploading…" });
      unsubscribe();
      updateUpload(id, { statusText: "Verifying the upload…" });

      expect(listener).toHaveBeenCalledTimes(2);
    });
  });

  describe("a price answered on the upload's row", () => {
    it("is offered on the rows while it waits, and taken back once the window's own question is answered", async () => {
      const id = awaiting();
      const question = windowQuestion();
      const asked = askUploadPrice([id], question.ask);
      const offered = current()[0].answerable;

      question.answer(true);

      await expect(asked).resolves.toBe(true);
      expect([offered, current()[0].answerable]).toStrictEqual([
        true,
        undefined,
      ]);
    });

    it("counts a row's Pay for all the uploads it was asked for, and takes the window's question down with it", async () => {
      const ids = [awaiting("a.png"), awaiting("b.png")];
      const question = windowQuestion();
      const asked = askUploadPrice(ids, question.ask);

      answerUpload(ids[1], true);

      await expect(asked).resolves.toBe(true);
      expect([
        question.signals[0].aborted,
        paidOnRow(question.signals[0]),
        current().map(({ answerable }) => answerable),
      ]).toStrictEqual([true, true, [undefined, undefined]]);
    });

    it("counts a row's Cancel as no, even where the window's question rejects as it is taken down", async () => {
      const id = awaiting();
      const asked = askUploadPrice(
        [id],
        (answered) =>
          new Promise<boolean>((_resolve, reject) => {
            answered.addEventListener("abort", () =>
              reject(new Error("taken down"))
            );
          })
      );

      answerUpload(id, false);

      await expect(asked).resolves.toBe(false);
    });

    it("counts a row's Pay where the window's question said no as it was taken down", async () => {
      const id = awaiting();
      const asked = askUploadPrice(
        [id],
        (answered) =>
          new Promise<boolean>((resolve) => {
            answered.addEventListener("abort", () => resolve(false));
          })
      );

      answerUpload(id, true);

      await expect(asked).resolves.toBe(true);
    });

    it("is not answered on a row that offers nothing, nor once the upload no longer waits for its price", async () => {
      const id = awaiting();
      const question = windowQuestion();

      answerUpload(id, true);

      const asked = askUploadPrice([id], question.ask);

      updateUpload(id, { state: "paying", statusText: "Paying…" });
      answerUpload(id, true);
      question.answer(false);

      await expect(asked).resolves.toBe(false);
      expect(question.signals[0].aborted).toBe(false);
    });

    it("is not kept by an upload that ends while it is offered", async () => {
      const id = awaiting();
      const question = windowQuestion();
      const asked = askUploadPrice([id], question.ask);

      await finishUpload(id, { status: "cancelled" });
      question.answer(false);
      await asked;

      expect(earlier()[0].answerable).toBeUndefined();
    });
  });

  describe("a finished upload", () => {
    it("goes to the history with its address, once its line is in the record", async () => {
      await ready();

      const { id } = start();

      now += 5000;

      await expect(finishUpload(id, uploaded())).resolves.toBe(true);
      expect(current()).toStrictEqual([]);
      expect(earlier()[0]).toMatchObject({
        address: ADDRESS,
        cancellable: false,
        finishedAt: T0 + 5000,
        state: "uploaded",
        statusText: "Uploaded.",
      });
    });

    it("adds its line to a new Autonomi uploads.md: UTC date, address, name", async () => {
      await ready();
      await finishUpload(start().id, uploaded());

      expect(AUTONOMI_UPLOADS_RECORD).toBe(`${DOCUMENTS}/Autonomi uploads.md`);
      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)).toBe(
        `# Autonomi uploads\n\n- 2026-10-11T12:00:00Z ${ADDRESS} picture\\.png\n`
      );
      expect(fs.updateFolder).toHaveBeenCalledWith(
        DOCUMENTS,
        "Autonomi uploads.md"
      );
    });

    it("goes to the history as private, with no address, when it is read by its DataMap, which the store keeps nowhere", async () => {
      await ready();

      await expect(
        finishUpload(start("secret.png").id, uploadedPrivate())
      ).resolves.toBe(true);
      expect(earlier()[0]).toMatchObject({
        private: true,
        state: "uploaded",
        statusText: "Uploaded.",
      });
      expect(earlier()[0]).not.toHaveProperty("address");
      expect(Object.keys(historyFile()[0]).sort()).toStrictEqual([
        "finishedAt",
        "id",
        "name",
        "private",
        "size",
        "source",
        "startedAt",
        "state",
        "statusText",
      ]);
      expect([...mockFiles.values()].join("\n")).not.toContain(DATA_MAP);
    });

    it("adds a private file's line to Autonomi uploads.md with the word private in the address's place", async () => {
      await ready();
      await finishUpload(start("secret.png").id, uploadedPrivate());

      expect(PRIVATE_UPLOAD_WORD).toBe("private");
      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)).toBe(
        `# Autonomi uploads\n\n- 2026-10-11T12:00:00Z private secret\\.png\n`
      );
      expect(
        uploadRecordText("", new Date(T0), PRIVATE_UPLOAD_WORD, "secret.png")
      ).toBe(mockFiles.get(AUTONOMI_UPLOADS_RECORD));
    });

    it("is written to Autonomi uploads.json, the newest last, an upload a line", async () => {
      await ready();
      await finishUpload(start("first.png").id, uploaded());
      await finishUpload(start("second.png").id, uploaded(OTHER_ADDRESS));

      const text = mockFiles.get(AUTONOMI_UPLOADS_HISTORY) ?? "";

      expect(AUTONOMI_UPLOADS_HISTORY).toBe(
        `${DOCUMENTS}/Autonomi uploads.json`
      );
      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "first.png",
        "second.png",
      ]);
      expect(text.split("\n")).toHaveLength(5);
      expect(Object.keys(historyFile()[0]).sort()).toStrictEqual([
        "address",
        "finishedAt",
        "id",
        "name",
        "size",
        "source",
        "startedAt",
        "state",
        "statusText",
      ]);
    });

    it("keeps why it failed, or that it was cancelled, and is not recorded", async () => {
      await ready();

      await expect(
        finishUpload(start("failed.png").id, {
          status: "failed",
          text: "Could not reach the Autonomi network.",
        })
      ).resolves.toBe(false);
      await finishUpload(start("cancelled.png").id, { status: "cancelled" });

      expect(
        earlier().map(({ state, statusText }) => [state, statusText])
      ).toStrictEqual([
        ["cancelled", UPLOAD_CANCELLED_TEXT],
        ["failed", "Could not reach the Autonomi network."],
      ]);
      expect(earlier()[1].failure).toBe(
        "Could not reach the Autonomi network."
      );
      expect(mockFiles.has(AUTONOMI_UPLOADS_RECORD)).toBe(false);
    });

    it("keeps the price agreed to once uploaded, and forgets one that was never paid", async () => {
      const cost = { atto: "300000000000000", text: "0.0003 ANT" };
      const paid = start("paid.png");
      const refused = start("refused.png");

      updateUpload(paid.id, { cost });
      updateUpload(refused.id, { cost });
      await finishUpload(paid.id, uploaded());
      await finishUpload(refused.id, {
        status: "failed",
        text: "The wallet refused the payment.",
      });

      expect(earlier().map((item) => [item.name, item.cost])).toStrictEqual([
        ["refused.png", undefined],
        ["paid.png", cost],
      ]);
    });

    it("resolves false when its line cannot be added to the record, the history written all the same", async () => {
      await ready();
      fs.writeFile.mockRejectedValueOnce(new Error("The storage is full"));

      await expect(finishUpload(start().id, uploaded())).resolves.toBe(false);
      expect(historyFile()).toHaveLength(1);
    });

    it("adds one line after the other when uploads end together", async () => {
      await ready();

      const first = start("first.png");
      const second = start("second.png");

      await Promise.all([
        finishUpload(first.id, uploaded()),
        finishUpload(second.id, uploaded(OTHER_ADDRESS)),
      ]);

      expect(mockFiles.get(AUTONOMI_UPLOADS_RECORD)?.split("\n")).toStrictEqual(
        [
          "# Autonomi uploads",
          "",
          String.raw`- 2026-10-11T12:00:00Z ${ADDRESS} first\.png`,
          String.raw`- 2026-10-11T12:00:00Z ${OTHER_ADDRESS} second\.png`,
          "",
        ]
      );
    });
  });

  describe("a paid upload that stopped", () => {
    it("waits for Resume or Discard, in memory only", async () => {
      await ready();

      const { id } = await retained();

      expect(current()[0]).toMatchObject({
        cancellable: false,
        id,
        state: "retained",
        statusText: UPLOAD_STOPPED_PAID_TEXT,
      });
      expect(earlier()).toStrictEqual([]);
      expect(mockFiles.has(AUTONOMI_UPLOADS_HISTORY)).toBe(false);
    });

    it("says why it failed, and that Resume tries again with the payment", async () => {
      await retained("failed");

      expect(current()[0]).toMatchObject({
        failure: "The upload failed: no peers.",
        state: "retained",
        statusText: `The upload failed: no peers. ${UPLOAD_RESUME_PAID_TEXT}`,
      });
    });

    it("resumes in the app that holds it", async () => {
      const resumeHere = jest.fn();
      const owner = { resume: jest.fn() };
      const { id } = await retained("cancelled", resumeHere);

      setUploadOwner(id, owner);
      resumeUpload(id);

      expect(owner.resume).toHaveBeenCalledTimes(1);
      expect(resumeHere).not.toHaveBeenCalled();
    });

    it("resumes here once no app holds it", async () => {
      const resumeHere = jest.fn();
      const owner = { resume: jest.fn() };
      const { id } = await retained("cancelled", resumeHere);

      setUploadOwner(id, owner);
      setUploadOwner(id);
      resumeUpload(id);

      expect(resumeHere).toHaveBeenCalledWith(id);
      expect(owner.resume).not.toHaveBeenCalled();
    });

    it("is set going again with its kept input and a new signal, once", async () => {
      const { id, recovery } = await retained("failed");
      const restarted = restartUpload(id);

      expect(restarted?.recovery).toBe(recovery);
      expect(restarted?.signal.aborted).toBe(false);
      expect(current()[0]).toMatchObject({
        cancellable: true,
        state: "preparing",
        statusText: UPLOAD_RESUMING_TEXT,
      });
      expect(current()[0].failure).toBeUndefined();
      expect(restartUpload(id)).toBeUndefined();
    });

    it("is set going again with no records counted from the run before", async () => {
      const recovery = fakeRecovery();
      const { id } = start("kept.png");

      updateUpload(id, { progress: { done: 1, total: 2 }, state: "uploading" });
      await finishUpload(id, {
        retained: asRecovery(recovery),
        status: "cancelled",
      });
      restartUpload(id);

      expect(current()[0].state).toBe("preparing");
      expect(current()[0].progress).toBeUndefined();
    });

    it("is let go by Discard: its input discarded, the history says so, its app told", async () => {
      await ready();

      const owner = { onDiscard: jest.fn(), resume: jest.fn() };
      const { id, recovery } = await retained();

      setUploadOwner(id, owner);
      discardUpload(id);

      expect(recovery.discard).toHaveBeenCalledTimes(1);
      expect(current()).toStrictEqual([]);
      expect(earlier()[0]).toMatchObject({
        id,
        state: "cancelled",
        statusText: UPLOAD_DISCARDED_TEXT,
      });
      expect(owner.onDiscard).toHaveBeenCalledTimes(1);
    });

    it("is the only upload Resume, Discard and a restart act on", () => {
      const resumeHere = jest.fn();
      const { id, signal } = start("running.png", resumeHere);

      resumeUpload(id);
      discardUpload(id);

      expect(restartUpload(id)).toBeUndefined();
      expect(resumeHere).not.toHaveBeenCalled();
      expect(signal.aborted).toBe(false);
      expect(current()[0].state).toBe("preparing");
    });
  });

  describe("the history", () => {
    it("is read from Autonomi uploads.json, the newest first", async () => {
      keepHistory([entry("old", T0 - 2000), entry("new", T0 - 1000)]);
      await ready();

      expect(earlier().map(({ id }) => id)).toStrictEqual(["new", "old"]);
      expect(earlier()[0]).toMatchObject({
        address: ADDRESS,
        cancellable: false,
        name: "new.png",
        state: "uploaded",
      });
    });

    it("leaves out what is not a finished upload, and what it does not know of one", async () => {
      keepHistory([
        entry("good", T0 - 1000, { extra: "<script>" } as Partial<UploadItem>),
        entry("bad-address", T0, { address: "nope" }),
        entry("no-address", T0, { address: undefined }),
        entry("running", T0, { state: "uploading" }),
        entry("bad-cost", T0, { cost: { atto: "1.5", text: "x" } }),
        { ...entry("no-size", T0), size: "big" },
        entry("far-future", T0, { finishedAt: 8.64e15 + 1 }),
        entry("far-start", T0, { startedAt: 1e20 }),
        "not an upload",
      ]);
      await ready();

      expect(earlier().map(({ id }) => id)).toStrictEqual(["good"]);
      expect(earlier()[0]).not.toHaveProperty("extra");
    });

    it("reads a private upload back, with no address, and leaves out an uploaded one that is neither public nor private", async () => {
      keepHistory([
        entry("secret", T0 - 1000, { address: undefined, private: true }),
        entry("public", T0 - 2000, { private: false }),
        entry("neither", T0, { address: undefined }),
        { ...entry("odd", T0), private: "yes" },
      ]);
      await ready();

      expect(earlier().map(({ id }) => id)).toStrictEqual(["secret", "public"]);
      expect(earlier()[0]).toMatchObject({ private: true });
      expect(earlier()[0]).not.toHaveProperty("address");
      expect(earlier()[1]).not.toHaveProperty("private");
    });

    it("keeps where an uploaded file of the OS is, and leaves out an upload whose path is not one", async () => {
      keepHistory([
        entry("os", T0 - 2000, { path: `${DOCUMENTS}/report.pdf` }),
        entry("computer", T0 - 1000),
        entry("relative", T0, { path: "report.pdf" }),
        { ...entry("number", T0), path: 7 },
      ]);
      await ready();

      expect(earlier().map(({ id, path }) => [id, path])).toStrictEqual([
        ["computer", undefined],
        ["os", `${DOCUMENTS}/report.pdf`],
      ]);
      expect(earlier()[0]).not.toHaveProperty("path");
    });

    it("writes where an uploaded file of the OS is, given as it started", async () => {
      await ready();

      const { id } = startTrackedUpload({
        name: "report.pdf",
        path: `${DOCUMENTS}/report.pdf`,
        size: 10,
        source: "Add files to Autonomi",
      });

      expect(current()[0].path).toBe(`${DOCUMENTS}/report.pdf`);

      await finishUpload(id, uploaded());

      expect(historyFile()[0]).toMatchObject({
        id,
        path: `${DOCUMENTS}/report.pdf`,
      });
    });

    it("is kept aside when the file is not a history, and never written over", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "{ not json");
      await ready();
      await finishUpload(start("new.png").id, uploaded());

      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe("{ not json");
      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY_ASIDE)).toBe("{ not json");
      expect(uploadsSnapshot().historyBroken).toBe(true);
      expect(earlier().map(({ name }) => name)).toStrictEqual(["new.png"]);
    });

    it("starts a new file with Clear once the one that is not a history is kept aside", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "[1, 2");
      await ready();
      await clearUploadsHistory();
      await finishUpload(start("after.png").id, uploaded());

      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY_ASIDE)).toBe("[1, 2");
      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "after.png",
      ]);
      expect(uploadsSnapshot().historyBroken).toBe(false);
    });

    it("is not replaced when its copy could not be kept aside", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "{ not json");
      fs.writeFile
        .mockRejectedValueOnce(new Error("The storage is full"))
        .mockRejectedValueOnce(new Error("The storage is full"));
      await ready();
      await clearUploadsHistory();

      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe("{ not json");
      expect(uploadsSnapshot().historyBroken).toBe(true);
    });

    it("starts a new file with this page's uploads in place of one that is not a history", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "{ not json");
      await ready();
      await finishUpload(start("kept.png").id, uploaded());
      await startNewUploadsHistory();

      expect(historyFile().map(({ name }) => name)).toStrictEqual(["kept.png"]);
      expect(uploadsSnapshot().historyBroken).toBe(false);
    });

    it("leaves a file that is a history by then as it is when a new one is asked for", async () => {
      keepHistory([entry("a", T0 - 1000)]);
      await ready();
      await startNewUploadsHistory();

      expect(historyIds()).toStrictEqual(["a"]);
    });

    it("keeps one copy aside of the same file, however often it is found", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "{ not json");
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY_ASIDE, "{ not json");
      await ready();
      await finishUpload(start().id, uploaded());

      expect(mockFiles.has(`${AUTONOMI_UPLOADS_HISTORY}.2.bad`)).toBe(false);
      expect(uploadsSnapshot().historyBroken).toBe(true);
    });

    it("keeps another copy aside rather than replace one", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY_ASIDE, "older");
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "newer");
      await ready();
      await clearUploadsHistory();

      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY_ASIDE)).toBe("older");
      expect(mockFiles.get(`${AUTONOMI_UPLOADS_HISTORY}.2.bad`)).toBe("newer");
      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe("[]\n");
    });

    it("takes an empty read of a file that is there for one that is not a history", async () => {
      mockFiles.set(AUTONOMI_UPLOADS_HISTORY, "");
      await ready();
      await finishUpload(start().id, uploaded());

      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe("");
      expect(uploadsSnapshot().historyBroken).toBe(true);
    });

    it("keeps what the file holds when an upload finishes before it was shown", async () => {
      keepHistory([entry("kept", T0 - 1000)]);
      setUploadsStorage(fs);
      await finishUpload(start("early.png").id, uploaded());

      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "kept.png",
        "early.png",
      ]);
      expect(earlier().map(({ name }) => name)).toStrictEqual([
        "early.png",
        "kept.png",
      ]);
    });

    it(`keeps the newest ${MAX_UPLOADS_HISTORY}, the oldest dropped`, async () => {
      keepHistory(
        Array.from({ length: MAX_UPLOADS_HISTORY + 1 }, (_, index) =>
          entry(`h${index}`, T0 - 100_000 + index)
        )
      );
      await ready();

      expect(earlier()).toHaveLength(MAX_UPLOADS_HISTORY);
      expect(earlier().at(-1)?.id).toBe("h1");

      await finishUpload(start("newest.png").id, uploaded());

      expect(historyFile()).toHaveLength(MAX_UPLOADS_HISTORY);
      expect(historyFile()[0].id).toBe("h2");
    });

    it("is emptied by Clear, which never touches a paid upload waiting", async () => {
      keepHistory([entry("old", T0 - 1000)]);
      await ready();

      const { recovery } = await retained();

      await clearUploadsHistory();

      expect(earlier()).toStrictEqual([]);
      expect(mockFiles.get(AUTONOMI_UPLOADS_HISTORY)).toBe("[]\n");
      expect(current()[0].state).toBe("retained");
      expect(recovery.discard).not.toHaveBeenCalled();
    });

    it("loses an upload with remove", async () => {
      keepHistory([entry("a", T0 - 2000), entry("b", T0 - 1000)]);
      await ready();
      await removeUpload("a");

      expect(earlier().map(({ id }) => id)).toStrictEqual(["b"]);
      expect(historyFile().map(({ id }) => id)).toStrictEqual(["b"]);
    });

    it("is read again each time it is shown, and not without the file system", async () => {
      await loadUploadsHistory();

      expect(fs.exists).not.toHaveBeenCalled();

      keepHistory([entry("a", T0 - 2000)]);
      await ready();
      keepHistory([entry("a", T0 - 2000), entry("b", T0 - 1000)]);
      await loadUploadsHistory();

      expect(earlier().map(({ id }) => id)).toStrictEqual(["b", "a"]);
    });

    it("is read again before each write, so what another tab wrote meanwhile stays", async () => {
      keepHistory([entry("a", T0 - 2000)]);
      await ready();
      keepHistory([entry("a", T0 - 2000), entry("b", T0 - 1000)]);
      await finishUpload(start("c.png").id, uploaded());

      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "a.png",
        "b.png",
        "c.png",
      ]);
      expect(earlier().map(({ name }) => name)).toStrictEqual([
        "c.png",
        "b.png",
        "a.png",
      ]);
    });

    it("is not written after a read that failed; the change waits for the next read that works", async () => {
      const failed: UploadOutcome = {
        status: "failed",
        text: "Could not reach the Autonomi network.",
      };

      keepHistory([entry("a", T0 - 1000)]);
      await ready();
      fs.exists.mockRejectedValueOnce(
        Object.assign(new Error("EIO"), { code: "EIO" })
      );
      await finishUpload(start("first.png").id, failed);

      expect(historyIds()).toStrictEqual(["a"]);

      fs.readFile.mockRejectedValueOnce(new Error("EIO"));
      await finishUpload(start("second.png").id, failed);

      expect(historyIds()).toStrictEqual(["a"]);

      await finishUpload(start("third.png").id, failed);

      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "a.png",
        "first.png",
        "second.png",
        "third.png",
      ]);
    });

    it("takes the files' Web Lock for each write, where the browser has one", async () => {
      const request = jest.fn((_name: string, task: () => Promise<unknown>) =>
        task()
      );

      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: { request },
      });

      try {
        await ready();
        await finishUpload(start().id, uploaded());
      } finally {
        Reflect.deleteProperty(navigator, "locks");
      }

      expect(request).toHaveBeenCalledWith(
        "autonomi-os-uploads-files",
        expect.any(Function)
      );
      expect(historyFile()).toHaveLength(1);
    });
  });

  describe("the history shared by two tabs of the OS", () => {
    it("keeps the uploads each tab finished", async () => {
      await ready();

      const other = await otherTab();

      await finishUpload(start("here.png").id, uploaded());
      await finishIn(other, "there.png");
      await finishUpload(start("here again.png").id, uploaded());

      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "here.png",
        "there.png",
        "here again.png",
      ]);
    });

    it("keeps a Clear in one tab when the other finishes an upload after it", async () => {
      keepHistory([entry("old", T0 - 1000)]);
      await ready();

      const other = await otherTab();

      await other.clearUploadsHistory();
      await finishUpload(start("after.png").id, uploaded());

      expect(historyFile().map(({ name }) => name)).toStrictEqual([
        "after.png",
      ]);
      expect(earlier().map(({ name }) => name)).toStrictEqual(["after.png"]);
    });

    it("does not bring back an upload the other tab removed", async () => {
      keepHistory([entry("a", T0 - 2000), entry("b", T0 - 1000)]);
      await ready();

      const other = await otherTab();

      await other.removeUpload("a");
      await finishUpload(start("c.png").id, uploaded());

      expect(historyIds()).toStrictEqual(["b", expect.any(String)]);
      expect(historyFile()[1].name).toBe("c.png");
    });
  });

  describe("a tab reloaded with uploads under way", () => {
    it("is noted in the tab while uploads are under way or waiting, and no longer once none are", async () => {
      const { id } = start();

      expect(sessionStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBe("true");

      await finishUpload(id, uploaded());

      expect(sessionStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBeNull();

      const kept = await retained();

      expect(sessionStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBe("true");

      discardUpload(kept.id);

      expect(sessionStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBeNull();
      expect(localStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBeNull();
    });

    it("is told as the tab starts again, until the note is dismissed", async () => {
      sessionStorage.setItem(UPLOADS_UNDER_WAY_KEY, "true");
      await ready();

      expect(uploadsSnapshot().interrupted).toBe(true);
      expect(sessionStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBeNull();

      resetUploads();
      await ready();

      expect(uploadsSnapshot().interrupted).toBe(true);

      dismissUploadsInterrupted();

      expect(uploadsSnapshot().interrupted).toBe(false);
      expect(sessionStorage.getItem(UPLOADS_INTERRUPTED_KEY)).toBeNull();
    });

    it("is not told for another tab's uploads, nor does it clear that tab's flag", async () => {
      localStorage.setItem(UPLOADS_UNDER_WAY_KEY, "true");
      await ready();

      expect(uploadsSnapshot().interrupted).toBe(false);
      expect(localStorage.getItem(UPLOADS_UNDER_WAY_KEY)).toBe("true");
    });

    it("is not this page's own upload, started before the history is read", async () => {
      start();
      await ready();

      expect(uploadsSnapshot().interrupted).toBe(false);
      expect(sessionStorage.getItem(UPLOADS_INTERRUPTED_KEY)).toBeNull();
    });
  });

  describe("the widget's rows", () => {
    it("are the uploads under way and waiting, the most recent first", async () => {
      const kept = await retained();

      now += 10;
      start("newer.png");

      expect(
        widgetSelection(uploadsSnapshot(), now).rows.map(
          ({ item: { id } }) => id
        )
      ).toStrictEqual([current()[0].id, kept.id]);
      expect(widgetSelection(uploadsSnapshot(), now).more).toBe(0);
    });

    it("gather the files of a batch into one, in their order, the first standing for it", () => {
      const batch = { count: 3, id: "batch-1" };
      const ids = [2, 0, 1].map(
        (index) =>
          startTrackedUpload({
            batch: { ...batch, index },
            name: `${index}.png`,
            size: 10,
            source: "Add files to Autonomi",
          }).id
      );

      start("own.png");

      const { more, rows, total } = widgetSelection(uploadsSnapshot(), now);

      expect(
        rows.map(({ item: { name }, items }) => [
          name,
          items.map(({ id }) => id),
        ])
      ).toStrictEqual([
        ["own.png", [current()[0].id]],
        ["0.png", [ids[1], ids[2], ids[0]]],
      ]);
      expect([more, total]).toStrictEqual([0, 2]);
    });

    it("let a file of a batch go on its own once its upload ends, the rest still together", async () => {
      const batch = { count: 3, id: "batch-1" };
      const [first, second, third] = [0, 1, 2].map(
        (index) =>
          startTrackedUpload({
            batch: { ...batch, index },
            name: `${index}.png`,
            size: 10,
            source: "Add files to Autonomi",
          }).id
      );

      await finishUpload(first, uploaded());

      expect(
        groupUploads([...current(), ...earlier()]).map(({ items }) =>
          items.map(({ id }) => id)
        )
      ).toStrictEqual([[second, third], [first]]);
      expect(earlier()[0].batch).toBeUndefined();
    });

    it("are at most five, with how many more there are", () => {
      for (let index = 0; index < 8; index += 1) {
        start(`${index}.png`);
        now += 1;
      }

      const { more, rows } = widgetSelection(uploadsSnapshot(), now);

      expect(rows.map(({ item: { name } }) => name)).toStrictEqual([
        "7.png",
        "6.png",
        "5.png",
        "4.png",
        "3.png",
      ]);
      expect(more).toBe(3);
    });

    it("keep a finished upload for 8 seconds, among the others by when it started", async () => {
      start("waiting.png");
      now += 100;

      const { id } = start("done.png");

      await finishUpload(id, uploaded());

      expect(widgetNames(now + 7999)).toStrictEqual([
        "done.png",
        "waiting.png",
      ]);
      expect(widgetNames(now + 8000)).toStrictEqual(["waiting.png"]);
      expect(nextWidgetChange(uploadsSnapshot(), now)).toBe(now + 8000);
      expect(nextWidgetChange(uploadsSnapshot(), now + 8000)).toBeUndefined();
    });

    it("keep the uploads that finished before the widget was held, and those since", async () => {
      const { id: first } = start("first.png");
      const { id: second } = start("second.png");

      await finishUpload(first, uploaded());

      const heldSince = now + 1000;

      now += 5000;
      await finishUpload(second, uploaded());

      expect(
        widgetSelection(uploadsSnapshot(), now + 60_000, heldSince).rows.map(
          ({ item: { name } }) => name
        )
      ).toStrictEqual(["second.png", "first.png"]);
      expect(
        widgetSelection(uploadsSnapshot(), now + 60_000).rows
      ).toStrictEqual([]);
    });

    it("count all the uploads it shows, beyond its rows", () => {
      for (let index = 0; index < 7; index += 1) start(`${index}.png`);

      expect(widgetSelection(uploadsSnapshot(), now).total).toBe(7);
    });

    it("leave out the history of earlier pages, and an upload dated later than now", async () => {
      keepHistory([entry("old", T0 - 60_000), entry("ahead", T0 + 60_000)]);
      await ready();

      expect(widgetSelection(uploadsSnapshot(), now)).toStrictEqual({
        more: 0,
        rows: [],
        total: 0,
      });
    });
  });
});
