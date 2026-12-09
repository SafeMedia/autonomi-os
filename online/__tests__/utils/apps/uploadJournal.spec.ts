import {
  forgetLeftUpload,
  type JournalEntry,
  type JournalStore,
  journalUpload,
  leftUploads,
  setJournalStore,
  UPLOAD_LOCK_PREFIX,
} from "utils/apps/uploadJournal";


const COST = { atto: "300000000000000", text: "0.0003 ANT" };

const structuredCloneOf = (entry: JournalEntry): JournalEntry =>
  // eslint-disable-next-line unicorn/prefer-structured-clone
  JSON.parse(JSON.stringify(entry)) as JournalEntry;

const entries = new Map<string, JournalEntry>();
const memory: JournalStore = {
  delete: (id) => {
    entries.delete(id);

    return Promise.resolve();
  },
  entries: () => Promise.resolve([...entries.values()]),
  put: (entry) => {
    entries.set(entry.id, structuredCloneOf(entry));

    return Promise.resolve();
  },
};

const upload = (id = "up-1"): Omit<JournalEntry, "payment"> => ({
  contentType: "video/mp4",
  id,
  name: "holiday.mov",
  size: 300_000_000,
  source: "AutoTube",
  startedAt: 1_700_000_000_000,
});

const held = new Set<string>();
const released: string[] = [];
const fakeLocks = {
  query: jest.fn(() =>
    Promise.resolve({ held: [...held].map((name) => ({ name })) })
  ),
  request: jest.fn(
    async (name: string, callback: () => Promise<void>): Promise<void> => {
      held.add(name);
      await callback();
      held.delete(name);
      released.push(name);
    }
  ),
};

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("the OS's journal of its uploads", () => {
  beforeEach(() => {
    setJournalStore(memory);
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: fakeLocks,
    });
  });

  afterEach(() => {
    entries.clear();
    held.clear();
    released.length = 0;
    setJournalStore();
    jest.clearAllMocks();
  });

  it("writes nothing before the SDK's first checkpoint, then each step as it comes", async () => {
    const journal = journalUpload(upload());

    await journal.agreed(COST);

    expect(entries.size).toBe(0);

    await journal.checkpoint("checkpoint-1");

    expect(entries.get("up-1")).toMatchObject({
      checkpoint: "checkpoint-1",
      cost: COST,
      name: "holiday.mov",
      payment: "agreed",
      source: "AutoTube",
    });
    expect(entries.get("up-1")?.agreedAt).toStrictEqual(expect.any(Number));

    await journal.sent();
    await journal.checkpoint("checkpoint-2");

    expect(entries.get("up-1")).toMatchObject({
      checkpoint: "checkpoint-2",
      payment: "sent",
    });
    expect(journal.current().payment).toBe("sent");
  });

  it("holds the upload's lock while it runs, and lets go of it with the entry once forgotten", async () => {
    const journal = journalUpload(upload());

    await journal.checkpoint("checkpoint-1");

    expect(held).toStrictEqual(new Set([`${UPLOAD_LOCK_PREFIX}up-1`]));

    await journal.forget();
    await settle();

    expect(entries.size).toBe(0);
    expect(released).toStrictEqual([`${UPLOAD_LOCK_PREFIX}up-1`]);

    await journal.checkpoint("checkpoint-2");

    expect(entries.size).toBe(0);
  });

  it("keeps one let go of as it is, and writes nothing more of it", async () => {
    const journal = journalUpload(upload());

    await journal.checkpoint("checkpoint-1");
    await journal.agreed(COST);
    journal.release();
    await settle();
    await journal.sent();

    expect(entries.get("up-1")?.payment).toBe("agreed");
    expect(released).toStrictEqual([`${UPLOAD_LOCK_PREFIX}up-1`]);
  });

  it("offers a new start the uploads a closed page left paid, or maybe paid, the newest first", async () => {
    entries.set("paid", {
      ...upload("paid"),
      checkpoint: "c",
      payment: "sent",
      startedAt: 1,
    });
    entries.set("agreed", {
      ...upload("agreed"),
      checkpoint: "c",
      payment: "agreed",
      startedAt: 2,
    });
    entries.set("unpaid", {
      ...upload("unpaid"),
      checkpoint: "c",
      payment: "unpaid",
    });
    entries.set("no-checkpoint", {
      ...upload("no-checkpoint"),
      payment: "sent",
    });
    entries.set("elsewhere", {
      ...upload("elsewhere"),
      checkpoint: "c",
      payment: "sent",
    });
    held.add(`${UPLOAD_LOCK_PREFIX}elsewhere`);

    expect((await leftUploads()).map(({ id }) => id)).toStrictEqual([
      "agreed",
      "paid",
    ]);
    await settle();

    expect([...entries.keys()].sort()).toStrictEqual([
      "agreed",
      "elsewhere",
      "paid",
    ]);

    await forgetLeftUpload("paid");

    expect(entries.has("paid")).toBe(false);
  });

  it("lets the upload go on when the store cannot keep it, saying so in the console", async () => {
    const said = jest.spyOn(console, "error").mockImplementation(() => {
      // empty
    });

    setJournalStore({
      ...memory,
      put: () => Promise.reject(new Error("QuotaExceededError")),
    });

    const journal = journalUpload(upload());

    await expect(journal.checkpoint("checkpoint-1")).resolves.toBeUndefined();
    await expect(journal.agreed(COST)).resolves.toBeUndefined();
    expect(said).toHaveBeenCalledWith(
      "The upload journal did not keep holiday.mov",
      expect.any(Error)
    );
    said.mockRestore();
  });

  it("offers nothing when the journal cannot be read", async () => {
    setJournalStore({
      ...memory,
      entries: () => Promise.reject(new Error("no IndexedDB")),
    });

    await expect(leftUploads()).resolves.toStrictEqual([]);
  });
});
