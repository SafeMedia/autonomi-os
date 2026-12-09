import { encodeDataMap } from "utils/apps/antManifest";
import type * as FileSyncModule from "utils/apps/fileSync";
import {
  AUTONOMI_SYNC_RECORDS,
  AUTONOMI_SYNC_RECORDS_ASIDE,
  clearSyncRecords,
  copySyncRecord,
  forgetSyncRecord,
  heldBytesOf,
  loadSyncRecords,
  MAX_SYNC_RECORDS,
  moveSyncRecord,
  recordUploaded,
  refreshSyncRecord,
  removeSyncRecord,
  resetSyncRecords,
  seenWithBytes,
  setSyncStorage,
  subscribeSync,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
  toSyncRecord,
} from "utils/apps/fileSync";


const DOCUMENTS = "/Users/Public/Documents";
const DESKTOP = "/Users/Public/Desktop";
const ADDRESS = "ab".repeat(32);
const OTHER_ADDRESS = "cd".repeat(32);
const HASH = "12".repeat(32);
const OTHER_HASH = "34".repeat(32);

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

type PublicRecord = Extract<SyncRecord, { address: string }>;
type PrivateRecord = Extract<SyncRecord, { dataMap: string }>;
type RecordFields = Partial<Omit<SyncRecord, "address" | "dataMap">>;

const dataMapOf = (byte: number): string =>
  Buffer.from(
    encodeDataMap({ chunks: new Uint8Array(68).fill(byte), kind: "embedded" })
  ).toString("base64");
const DATA_MAP = dataMapOf(0x22);
const OTHER_DATA_MAP = dataMapOf(0x33);

const fileFields = (
  path: string
): Omit<PublicRecord, "address" | "dataMap"> => ({
  blake3: HASH,
  contentType: "text/plain",
  mtimeMs: 1000,
  name: path.split("/").pop() ?? "",
  path,
  size: 10,
  uploadedAt: 2000,
});

const recordOf = (
  path: string,
  fields: RecordFields & { address?: string } = {}
): PublicRecord => ({
  address: ADDRESS,
  ...fileFields(path),
  ...fields,
});

const privateRecordOf = (
  path: string,
  fields: RecordFields & { dataMap?: string } = {}
): PrivateRecord => ({
  dataMap: DATA_MAP,
  ...fileFields(path),
  ...fields,
});

const keepFile = (records: unknown[]): void => {
  mockFiles.set(AUTONOMI_SYNC_RECORDS, JSON.stringify(records));
};

const fileRecords = (): SyncRecord[] =>
  JSON.parse(mockFiles.get(AUTONOMI_SYNC_RECORDS) ?? "null") as SyncRecord[];

const filePaths = (): string[] => fileRecords().map(({ path }) => path);

const shownPaths = (): string[] => [...syncSnapshot().records.keys()].sort();

const statAs =
  (size: number, mtimeMs: number, isDirectory = false) =>
  () =>
    Promise.resolve({ isDirectory: () => isDirectory, mtimeMs, size });

const ready = async (): Promise<void> => {
  setSyncStorage(fs);
  await loadSyncRecords();
};

const otherTab = async (): Promise<typeof FileSyncModule> => {
  let tab: typeof FileSyncModule | undefined;

  await jest.isolateModulesAsync(async () => {
    tab = await import("utils/apps/fileSync");
  });

  if (!tab) throw new Error("No other tab");

  tab.setSyncStorage(fs);
  await tab.loadSyncRecords();

  return tab;
};

describe("the sync records", () => {
  beforeEach(() => {
    mockFolders.add(DOCUMENTS);
  });

  afterEach(() => {
    resetSyncRecords();
    mockFiles.clear();
    mockFolders.clear();
    jest.clearAllMocks();
  });

  describe("read from Autonomi sync.json", () => {
    it("are shown by path once the file is read, and not before", async () => {
      keepFile([recordOf(`${DESKTOP}/notes.txt`)]);

      expect(syncSnapshot().loaded).toBe(false);

      await ready();

      expect(syncSnapshot().loaded).toBe(true);
      expect(syncRecordOf(`${DESKTOP}/notes.txt`)).toStrictEqual(
        recordOf(`${DESKTOP}/notes.txt`)
      );
      expect(syncRecordOf(`${DESKTOP}/notes.txt/`)?.address).toBe(ADDRESS);
    });

    it("keep a private file's record, read by its DataMap in place of an address", async () => {
      keepFile([
        privateRecordOf(`${DESKTOP}/secret.txt`),
        recordOf(`${DESKTOP}/notes.txt`),
      ]);
      await ready();

      expect(syncRecordOf(`${DESKTOP}/secret.txt`)).toStrictEqual(
        privateRecordOf(`${DESKTOP}/secret.txt`)
      );
      expect(syncRecordOf(`${DESKTOP}/secret.txt`)).not.toHaveProperty(
        "address"
      );
      expect(syncRecordOf(`${DESKTOP}/notes.txt`)).not.toHaveProperty(
        "dataMap"
      );
    });

    it("are none, and loaded, when there is no file yet; nothing is written", async () => {
      await ready();

      expect(syncSnapshot()).toMatchObject({ loaded: true });
      expect(shownPaths()).toStrictEqual([]);
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it("keep the last upload of a path the file holds twice", async () => {
      keepFile([
        recordOf(`${DESKTOP}/a.txt`, { address: OTHER_ADDRESS, uploadedAt: 3 }),
        recordOf(`${DESKTOP}/a.txt`, { uploadedAt: 9 }),
        recordOf(`${DESKTOP}/a.txt`, { address: OTHER_ADDRESS, uploadedAt: 5 }),
      ]);
      await ready();

      expect(syncRecordOf(`${DESKTOP}/a.txt`)?.address).toBe(ADDRESS);
    });

    it("keep the same object for a record that did not change, when the file is read again", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`), recordOf(`${DESKTOP}/b.txt`)]);
      await ready();

      const shownA = syncRecordOf(`${DESKTOP}/a.txt`);
      const shownB = syncRecordOf(`${DESKTOP}/b.txt`);

      await recordUploaded(
        recordOf(`${DESKTOP}/b.txt`, { address: OTHER_ADDRESS })
      );
      await loadSyncRecords();

      expect(syncRecordOf(`${DESKTOP}/a.txt`)).toBe(shownA);
      expect(syncRecordOf(`${DESKTOP}/b.txt`)).not.toBe(shownB);
      expect(syncRecordOf(`${DESKTOP}/b.txt`)?.address).toBe(OTHER_ADDRESS);
    });

    it("tell their listeners of each change, the same snapshot until then", async () => {
      const listener = jest.fn();
      const unsubscribe = subscribeSync(listener);

      await ready();

      const loaded = syncSnapshot();

      expect(syncSnapshot()).toBe(loaded);

      await recordUploaded(recordOf(`${DESKTOP}/a.txt`));
      unsubscribe();
      await recordUploaded(recordOf(`${DESKTOP}/b.txt`));

      expect(syncSnapshot()).not.toBe(loaded);
      expect(listener).toHaveBeenCalledTimes(3);
    });
  });

  describe("an upload recorded", () => {
    it("is shown at once and written to the file, a record a line, by path", async () => {
      await ready();

      const written = recordUploaded(recordOf(`${DESKTOP}/b.txt`));

      expect(syncRecordOf(`${DESKTOP}/b.txt`)?.address).toBe(ADDRESS);

      await expect(written).resolves.toBe(true);
      await recordUploaded(recordOf(`${DESKTOP}/a.txt`));

      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)?.split("\n")).toStrictEqual([
        "[",
        `${JSON.stringify(recordOf(`${DESKTOP}/a.txt`), [
          "path",
          "address",
          "blake3",
          "size",
          "mtimeMs",
          "uploadedAt",
          "contentType",
          "name",
        ])},`,
        expect.stringMatching(/^\{"path":"\/Users\/Public\/Desktop\/b\.txt",/),
        "]",
        "",
      ]);
    });

    it("writes a private file's DataMap where a public file's address goes, and reads it back", async () => {
      await ready();
      await recordUploaded(privateRecordOf(`${DESKTOP}/secret.txt`));

      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)?.split("\n")[1]).toBe(
        JSON.stringify(privateRecordOf(`${DESKTOP}/secret.txt`), [
          "path",
          "dataMap",
          "blake3",
          "size",
          "mtimeMs",
          "uploadedAt",
          "contentType",
          "name",
        ])
      );

      const tab = await otherTab();

      expect(tab.syncRecordOf(`${DESKTOP}/secret.txt`)).toStrictEqual(
        privateRecordOf(`${DESKTOP}/secret.txt`)
      );
    });

    it("replaces the record the file had: the latest address is kept", async () => {
      await ready();
      await recordUploaded(recordOf(`${DESKTOP}/a.txt`));
      await recordUploaded(
        recordOf(`${DESKTOP}/a.txt`, {
          address: OTHER_ADDRESS,
          blake3: OTHER_HASH,
        })
      );

      expect(fileRecords()).toStrictEqual([
        recordOf(`${DESKTOP}/a.txt`, {
          address: OTHER_ADDRESS,
          blake3: OTHER_HASH,
        }),
      ]);
    });

    it("is refused when it is not a record: a bad address or hash, a relative path", async () => {
      await ready();

      const refused = await Promise.all([
        recordUploaded(recordOf(`${DESKTOP}/a.txt`, { address: "ab" })),
        recordUploaded(
          recordOf(`${DESKTOP}/a.txt`, { blake3: "XY".repeat(32) })
        ),
        recordUploaded(recordOf("notes.txt")),
        recordUploaded(recordOf(`${DESKTOP}/a.txt`, { size: -1 })),
      ]);

      expect(refused).toStrictEqual([false, false, false, false]);
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it("is a record with an address or a DataMap, one of them: not both, not neither, not a DataMap that is not one", () => {
      const secret = privateRecordOf(`${DESKTOP}/secret.txt`);

      expect(toSyncRecord(secret)).toStrictEqual(secret);
      expect(toSyncRecord({ ...secret, address: ADDRESS })).toBeUndefined();
      expect(toSyncRecord({ ...secret, dataMap: undefined })).toBeUndefined();
      expect(
        toSyncRecord({ ...secret, dataMap: "not a DataMap" })
      ).toBeUndefined();
      expect(
        toSyncRecord({ ...secret, dataMap: `${DATA_MAP}\n` })
      ).toBeUndefined();
    });

    it("made in Documents with no Documents folder makes the folder, and tells it of the new file", async () => {
      mockFolders.clear();
      await ready();
      await recordUploaded(recordOf(`${DESKTOP}/a.txt`));

      expect(fs.mkdirRecursive).toHaveBeenCalledWith(DOCUMENTS);
      expect(fs.updateFolder).toHaveBeenCalledWith(
        DOCUMENTS,
        "Autonomi sync.json"
      );
    });

    it("before the file is read waits for it, and is made on what it holds", async () => {
      keepFile([recordOf(`${DESKTOP}/kept.txt`)]);

      const early = recordUploaded(recordOf(`${DESKTOP}/new.txt`));

      await expect(early).resolves.toBe(false);

      await ready();

      expect(filePaths()).toStrictEqual([
        `${DESKTOP}/kept.txt`,
        `${DESKTOP}/new.txt`,
      ]);
      expect(shownPaths()).toStrictEqual(filePaths());
    });
  });

  describe("a rename or a move", () => {
    it("takes a file's record to its new path", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/a.txt`, `${DOCUMENTS}/b.txt`);

      expect(syncRecordOf(`${DESKTOP}/a.txt`)).toBeUndefined();
      expect(syncRecordOf(`${DOCUMENTS}/b.txt`)).toStrictEqual(
        recordOf(`${DESKTOP}/a.txt`, { path: `${DOCUMENTS}/b.txt` })
      );
      expect(filePaths()).toStrictEqual([`${DOCUMENTS}/b.txt`]);
    });

    it("takes a private file's record along, its DataMap with it", async () => {
      keepFile([privateRecordOf(`${DESKTOP}/secret.txt`)]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/secret.txt`, `${DOCUMENTS}/secret.txt`);

      expect(fileRecords()).toStrictEqual([
        privateRecordOf(`${DESKTOP}/secret.txt`, {
          path: `${DOCUMENTS}/secret.txt`,
        }),
      ]);
    });

    it("of a folder takes every record under it, and none of a folder whose name only starts the same", async () => {
      keepFile([
        recordOf(`${DESKTOP}/Work/a.txt`),
        recordOf(`${DESKTOP}/Work/deep/b.txt`),
        recordOf(`${DESKTOP}/Workshop/c.txt`),
      ]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/Work`, `${DOCUMENTS}/Done`);

      expect(filePaths()).toStrictEqual([
        `${DESKTOP}/Workshop/c.txt`,
        `${DOCUMENTS}/Done/a.txt`,
        `${DOCUMENTS}/Done/deep/b.txt`,
      ]);
    });

    it("onto a file that had a record leaves the record of the file moved there", async () => {
      keepFile([
        recordOf(`${DESKTOP}/a.txt`),
        recordOf(`${DESKTOP}/b.txt`, { address: OTHER_ADDRESS }),
      ]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/a.txt`, `${DESKTOP}/b.txt`);

      expect(fileRecords()).toStrictEqual([
        recordOf(`${DESKTOP}/a.txt`, { path: `${DESKTOP}/b.txt` }),
      ]);
    });

    it("of a file without a record, onto none, writes nothing", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/other.txt`, `${DESKTOP}/else.txt`);
      await removeSyncRecord(`${DESKTOP}/gone.txt`);

      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it("gives a file's record the time the file was seen at after the move, with its bytes", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/a.txt`, `${DOCUMENTS}/b.txt`, {
        blake3: HASH,
        mtimeMs: 5000,
        size: 10,
      });

      expect(fileRecords()).toStrictEqual([
        recordOf(`${DESKTOP}/a.txt`, {
          mtimeMs: 5000,
          path: `${DOCUMENTS}/b.txt`,
        }),
      ]);
    });

    it.each([
      [
        "of other bytes (a later upload)",
        { blake3: OTHER_HASH, mtimeMs: 5000, size: 10 },
      ],
      ["of another size", { blake3: HASH, mtimeMs: 5000, size: 11 }],
      ["at no time", { blake3: HASH, mtimeMs: Number.NaN, size: 10 }],
    ])(
      "keeps the record's time where what was seen is %s",
      async (_label, seen) => {
        keepFile([recordOf(`${DESKTOP}/a.txt`)]);
        await ready();
        await moveSyncRecord(`${DESKTOP}/a.txt`, `${DOCUMENTS}/b.txt`, seen);

        expect(syncRecordOf(`${DOCUMENTS}/b.txt`)?.mtimeMs).toBe(1000);
      }
    );

    it("keeps the times of a folder's records: the folder's own move leaves its files' times", async () => {
      keepFile([recordOf(`${DESKTOP}/Work/a.txt`)]);
      await ready();
      await moveSyncRecord(`${DESKTOP}/Work`, `${DOCUMENTS}/Done`, {
        blake3: HASH,
        mtimeMs: 5000,
        size: 10,
      });

      expect(syncRecordOf(`${DOCUMENTS}/Done/a.txt`)?.mtimeMs).toBe(1000);
    });
  });

  describe("a copy of a file's very bytes", () => {
    it("gets the file's record under its own path, at the time it was seen at", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();

      await expect(
        copySyncRecord(`${DESKTOP}/a.txt`, `${DOCUMENTS}/a.txt`, {
          blake3: HASH,
          mtimeMs: 5000,
          size: 10,
        })
      ).resolves.toBe(true);
      expect(fileRecords()).toStrictEqual([
        recordOf(`${DESKTOP}/a.txt`),
        recordOf(`${DESKTOP}/a.txt`, {
          mtimeMs: 5000,
          path: `${DOCUMENTS}/a.txt`,
        }),
      ]);
    });

    it.each([
      ["not seen with the record's bytes", undefined],
      [
        "seen with other bytes (a later upload)",
        { blake3: OTHER_HASH, mtimeMs: 5000, size: 10 },
      ],
      ["seen at another size", { blake3: HASH, mtimeMs: 5000, size: 11 }],
      ["seen at no time", { blake3: HASH, mtimeMs: -1, size: 10 }],
    ])("gets no record when it was %s", async (_label, seen) => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();

      await expect(
        copySyncRecord(`${DESKTOP}/a.txt`, `${DOCUMENTS}/a.txt`, seen)
      ).resolves.toBe(false);
      expect(syncRecordOf(`${DOCUMENTS}/a.txt`)).toBeUndefined();
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it("of a file with no record gets none", async () => {
      await ready();

      await expect(
        copySyncRecord(`${DESKTOP}/a.txt`, `${DOCUMENTS}/a.txt`, {
          blake3: HASH,
          mtimeMs: 5000,
          size: 10,
        })
      ).resolves.toBe(false);
      expect(syncRecordOf(`${DOCUMENTS}/a.txt`)).toBeUndefined();
    });
  });

  describe("what a move or a copy learns of a file", () => {
    it("before it: the record's bytes, where the record holds the file as it is", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();

      await expect(
        heldBytesOf(`${DESKTOP}/a.txt`, statAs(10, 1000))
      ).resolves.toStrictEqual({ blake3: HASH, size: 10 });
    });

    it.each([
      ["changed since (another time)", statAs(10, 3000)],
      ["changed since (another size)", statAs(12, 1000)],
      ["a folder", statAs(10, 1000, true)],
      ["gone", () => Promise.reject(new Error("ENOENT"))],
    ])("before it: nothing, for a file %s", async (_label, stat) => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();

      await expect(
        heldBytesOf(`${DESKTOP}/a.txt`, stat)
      ).resolves.toBeUndefined();
    });

    it("before it: nothing, and no stat, for a path with no record", async () => {
      const stat = jest.fn(statAs(10, 1000));

      await ready();

      await expect(
        heldBytesOf(`${DESKTOP}/a.txt`, stat)
      ).resolves.toBeUndefined();
      expect(stat).not.toHaveBeenCalled();
    });

    it("after it: the file's new time, where it has the size it had", async () => {
      const held = { blake3: HASH, size: 10 };

      await expect(
        seenWithBytes(held, `${DOCUMENTS}/b.txt`, statAs(10, 5000))
      ).resolves.toStrictEqual({ blake3: HASH, mtimeMs: 5000, size: 10 });
      await expect(
        seenWithBytes(held, `${DOCUMENTS}/b.txt`, statAs(11, 5000))
      ).resolves.toBeUndefined();
      await expect(
        seenWithBytes(undefined, `${DOCUMENTS}/b.txt`, statAs(10, 5000))
      ).resolves.toBeUndefined();
    });
  });

  describe("a delete", () => {
    it("drops a file's record", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`), recordOf(`${DESKTOP}/b.txt`)]);
      await ready();
      await removeSyncRecord(`${DESKTOP}/a.txt`);

      expect(syncRecordOf(`${DESKTOP}/a.txt`)).toBeUndefined();
      expect(filePaths()).toStrictEqual([`${DESKTOP}/b.txt`]);
    });

    it("of a folder drops every record under it, and none of a folder whose name only starts the same", async () => {
      keepFile([
        recordOf(`${DESKTOP}/Work/a.txt`),
        recordOf(`${DESKTOP}/Work/deep/b.txt`),
        recordOf(`${DESKTOP}/Work.txt`),
      ]);
      await ready();
      await removeSyncRecord(`${DESKTOP}/Work`);

      expect(filePaths()).toStrictEqual([`${DESKTOP}/Work.txt`]);
    });
  });

  describe("a record taken back (a file not written after all)", () => {
    it("goes while it is that upload's; the records under its path stay", async () => {
      keepFile([
        recordOf(`${DESKTOP}/Work`),
        recordOf(`${DESKTOP}/Work/a.txt`),
      ]);
      await ready();
      await forgetSyncRecord(`${DESKTOP}/Work`, { address: ADDRESS });

      expect(syncRecordOf(`${DESKTOP}/Work`)).toBeUndefined();
      expect(filePaths()).toStrictEqual([`${DESKTOP}/Work/a.txt`]);
    });

    it("stays when another upload has replaced it: nothing is written", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`, { address: OTHER_ADDRESS })]);
      await ready();
      await forgetSyncRecord(`${DESKTOP}/a.txt`, { address: ADDRESS });

      expect(syncRecordOf(`${DESKTOP}/a.txt`)?.address).toBe(OTHER_ADDRESS);
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it("leaves the record another tab wrote at its path meanwhile", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();

      const tab = await otherTab();

      await tab.recordUploaded(
        recordOf(`${DESKTOP}/a.txt`, { address: OTHER_ADDRESS })
      );
      await forgetSyncRecord(`${DESKTOP}/a.txt`, { address: ADDRESS });

      expect(fileRecords()).toStrictEqual([
        recordOf(`${DESKTOP}/a.txt`, { address: OTHER_ADDRESS }),
      ]);
      expect(syncRecordOf(`${DESKTOP}/a.txt`)?.address).toBe(OTHER_ADDRESS);
    });

    it("goes by its DataMap for a private file, while the record is that upload's", async () => {
      keepFile([
        privateRecordOf(`${DESKTOP}/a.txt`),
        privateRecordOf(`${DESKTOP}/b.txt`, { dataMap: OTHER_DATA_MAP }),
      ]);
      await ready();
      await forgetSyncRecord(`${DESKTOP}/a.txt`, { dataMap: DATA_MAP });
      await forgetSyncRecord(`${DESKTOP}/b.txt`, { dataMap: DATA_MAP });

      expect(syncRecordOf(`${DESKTOP}/a.txt`)).toBeUndefined();
      expect(syncRecordOf(`${DESKTOP}/b.txt`)?.dataMap).toBe(OTHER_DATA_MAP);
      expect(filePaths()).toStrictEqual([`${DESKTOP}/b.txt`]);
      expect(fs.writeFile).toHaveBeenCalledTimes(1);
    });

    it("tells a public record from a private one: neither goes by the other kind, nor by what is no upload", async () => {
      keepFile([
        recordOf(`${DESKTOP}/a.txt`),
        privateRecordOf(`${DESKTOP}/b.txt`),
      ]);
      await ready();
      await forgetSyncRecord(`${DESKTOP}/a.txt`, { dataMap: DATA_MAP });
      await forgetSyncRecord(`${DESKTOP}/b.txt`, { address: ADDRESS });

      await expect(
        forgetSyncRecord(`${DESKTOP}/b.txt`, { dataMap: "not a DataMap" })
      ).resolves.toBe(false);
      expect(shownPaths()).toStrictEqual([
        `${DESKTOP}/a.txt`,
        `${DESKTOP}/b.txt`,
      ]);
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    it("takes the record itself for the upload, as a record says where it is read from", async () => {
      keepFile([
        recordOf(`${DESKTOP}/a.txt`),
        recordOf(`${DESKTOP}/b.txt`, { address: OTHER_ADDRESS }),
        privateRecordOf(`${DESKTOP}/c.txt`),
      ]);
      await ready();
      await forgetSyncRecord(`${DESKTOP}/a.txt`, recordOf(`${DESKTOP}/a.txt`));
      await forgetSyncRecord(`${DESKTOP}/b.txt`, recordOf(`${DESKTOP}/b.txt`));
      await forgetSyncRecord(
        `${DESKTOP}/c.txt`,
        privateRecordOf(`${DESKTOP}/c.txt`)
      );

      expect(shownPaths()).toStrictEqual([`${DESKTOP}/b.txt`]);
    });
  });

  describe("a file found holding the bytes of its record again", () => {
    it("gives the record its time and size, so the next look needs no hash", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();
      await refreshSyncRecord(`${DESKTOP}/a.txt`, {
        blake3: HASH,
        mtimeMs: 5000,
        size: 10,
      });

      expect(fileRecords()).toStrictEqual([
        recordOf(`${DESKTOP}/a.txt`, { mtimeMs: 5000 }),
      ]);
    });

    it("changes nothing of a record a later upload replaced", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`, { blake3: OTHER_HASH })]);
      await ready();
      await refreshSyncRecord(`${DESKTOP}/a.txt`, {
        blake3: HASH,
        mtimeMs: 5000,
        size: 10,
      });

      expect(syncRecordOf(`${DESKTOP}/a.txt`)?.mtimeMs).toBe(1000);
      expect(fs.writeFile).not.toHaveBeenCalled();
    });
  });

  describe("the file", () => {
    it(`keeps the ${MAX_SYNC_RECORDS} records uploaded last, the first ones dropped`, async () => {
      keepFile(
        Array.from({ length: MAX_SYNC_RECORDS }, (_, index) =>
          recordOf(`${DESKTOP}/f${index}.txt`, { uploadedAt: 10 + index })
        )
      );
      await ready();
      await recordUploaded(
        recordOf(`${DESKTOP}/newest.txt`, { uploadedAt: 99_999 })
      );

      const paths = filePaths();

      expect(paths).toHaveLength(MAX_SYNC_RECORDS);
      expect(paths).toContain(`${DESKTOP}/newest.txt`);
      expect(paths).not.toContain(`${DESKTOP}/f0.txt`);
      expect(paths).toContain(`${DESKTOP}/f1.txt`);
    });

    it("is emptied by clear", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();
      await clearSyncRecords();

      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)).toBe("[]\n");
      expect(shownPaths()).toStrictEqual([]);
    });

    it("is kept aside when it is not a list of records, then replaced", async () => {
      mockFiles.set(AUTONOMI_SYNC_RECORDS, "{ not a list");
      await ready();

      expect(syncSnapshot().loaded).toBe(true);
      expect(fs.writeFile).not.toHaveBeenCalled();

      await recordUploaded(recordOf(`${DESKTOP}/a.txt`));

      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS_ASIDE)).toBe("{ not a list");
      expect(filePaths()).toStrictEqual([`${DESKTOP}/a.txt`]);
    });

    it("is kept aside, its records kept, when it holds one that cannot be read", async () => {
      const text = JSON.stringify([
        recordOf(`${DESKTOP}/a.txt`),
        { path: `${DESKTOP}/b.txt` },
      ]);

      mockFiles.set(AUTONOMI_SYNC_RECORDS, text);
      await ready();

      expect(shownPaths()).toStrictEqual([`${DESKTOP}/a.txt`]);

      await recordUploaded(recordOf(`${DESKTOP}/c.txt`));

      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS_ASIDE)).toBe(text);
      expect(filePaths()).toStrictEqual([
        `${DESKTOP}/a.txt`,
        `${DESKTOP}/c.txt`,
      ]);
    });

    it("is never replaced when its copy could not be kept aside", async () => {
      mockFiles.set(AUTONOMI_SYNC_RECORDS, "garbage");
      await ready();
      fs.writeFile.mockRejectedValueOnce(new Error("The storage is full"));

      await expect(recordUploaded(recordOf(`${DESKTOP}/a.txt`))).resolves.toBe(
        false
      );
      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS)).toBe("garbage");
      expect(syncRecordOf(`${DESKTOP}/a.txt`)).toBeDefined();
    });

    it("keeps another copy aside rather than replace one", async () => {
      mockFiles.set(AUTONOMI_SYNC_RECORDS_ASIDE, "an earlier copy");
      mockFiles.set(AUTONOMI_SYNC_RECORDS, "garbage");
      await ready();
      await recordUploaded(recordOf(`${DESKTOP}/a.txt`));

      expect(mockFiles.get(AUTONOMI_SYNC_RECORDS_ASIDE)).toBe(
        "an earlier copy"
      );
      expect(mockFiles.get(`${AUTONOMI_SYNC_RECORDS}.2.bad`)).toBe("garbage");
    });

    it("is not written after a read that failed; the change waits for the next read that works", async () => {
      keepFile([recordOf(`${DESKTOP}/kept.txt`)]);
      await ready();
      fs.readFile.mockRejectedValueOnce(
        Object.assign(new Error("EIO"), { code: "EIO" })
      );

      await expect(recordUploaded(recordOf(`${DESKTOP}/a.txt`))).resolves.toBe(
        false
      );
      expect(filePaths()).toStrictEqual([`${DESKTOP}/kept.txt`]);

      await recordUploaded(recordOf(`${DESKTOP}/b.txt`));

      expect(filePaths()).toStrictEqual([
        `${DESKTOP}/a.txt`,
        `${DESKTOP}/b.txt`,
        `${DESKTOP}/kept.txt`,
      ]);
    });

    it("is read again before each write, so what another tab wrote meanwhile stays", async () => {
      keepFile([recordOf(`${DESKTOP}/a.txt`)]);
      await ready();

      const tab = await otherTab();

      await tab.recordUploaded(recordOf(`${DESKTOP}/b.txt`));
      await removeSyncRecord(`${DESKTOP}/a.txt`);

      expect(filePaths()).toStrictEqual([`${DESKTOP}/b.txt`]);
      expect(shownPaths()).toStrictEqual([`${DESKTOP}/b.txt`]);
    });

    it("takes its Web Lock for each write, where the browser has one", async () => {
      const request = jest.fn((_name: string, task: () => Promise<unknown>) =>
        task()
      );

      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: { request },
      });

      try {
        await ready();
        await recordUploaded(recordOf(`${DESKTOP}/a.txt`));
      } finally {
        Reflect.deleteProperty(navigator, "locks");
      }

      expect(request).toHaveBeenCalledWith(
        "autonomi-os-sync-records",
        expect.any(Function)
      );
      expect(filePaths()).toStrictEqual([`${DESKTOP}/a.txt`]);
    });

    it("is written once for changes made together", async () => {
      keepFile([
        recordOf(`${DESKTOP}/a.txt`),
        recordOf(`${DESKTOP}/b.txt`),
        recordOf(`${DESKTOP}/c.txt`),
      ]);
      await ready();
      await Promise.all([
        removeSyncRecord(`${DESKTOP}/a.txt`),
        removeSyncRecord(`${DESKTOP}/b.txt`),
        moveSyncRecord(`${DESKTOP}/c.txt`, `${DESKTOP}/d.txt`),
      ]);

      expect(fs.writeFile).toHaveBeenCalledTimes(1);
      expect(filePaths()).toStrictEqual([`${DESKTOP}/d.txt`]);
    });
  });
});
