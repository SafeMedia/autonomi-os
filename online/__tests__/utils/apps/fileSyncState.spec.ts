/**
 * @jest-environment node
 */
import { blake3 } from "@noble/hashes/blake3";
import { bytesToHex } from "@noble/hashes/utils";
import InMemory from "browserfs/dist/node/backend/InMemory";
import MountableFileSystem from "browserfs/dist/node/backend/MountableFileSystem";
import OverlayFS from "browserfs/dist/node/backend/OverlayFS";
import {
  type BFSCallback,
  type FileSystem,
} from "browserfs/dist/node/core/file_system";
import FS from "browserfs/dist/node/core/FS";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
  syncRecordOf,
  syncSnapshot,
} from "utils/apps/fileSync";
import {
  blake3Hex,
  isShippedFile,
  isUserFile,
  resetSyncHashes,
  syncBadgeOf,
  type SyncFileStats,
  syncStateOf,
} from "utils/apps/fileSyncState";
import { SYNC_CHANGED_ICON, SYNC_PENDING_ICON } from "utils/constants";


type Mountable = RootFileSystem & {
  mount: (path: string, fs: FileSystem) => void;
};

const DOCS = "/Users/Public/Documents";
const DESKTOP = "/Users/Public/Desktop";
const SHIPPED = `${DOCS}/welcome.txt`;
const NOTES = `${DESKTOP}/notes.txt`;
const ADDRESS = "ab".repeat(32);

const create = <T>(make: (done: BFSCallback<T>) => void): Promise<T> =>
  new Promise((resolve, reject) => {
    make((error, made) =>
      error || !made ? reject(error ?? new Error("Not made")) : resolve(made)
    );
  });

const done =
  (resolve: () => void, reject: (error: Error) => void) =>
  (error?: Error | null): void =>
    error ? reject(error) : resolve();

const startOs = async (): Promise<{ fs: FS; rootFs: Mountable }> => {
  const readable = await create<InMemory>((made) => InMemory.Create({}, made));
  const shipped = new FS();

  shipped.initialize(readable);
  for (const folder of ["/Users", "/Users/Public", DOCS, DESKTOP]) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve, reject) => {
      shipped.mkdir(folder, done(resolve, reject));
    });
  }
  await new Promise<void>((resolve, reject) => {
    shipped.writeFile(SHIPPED, "Welcome to the OS.", done(resolve, reject));
  });

  const writable = await create<InMemory>((made) => InMemory.Create({}, made));
  const overlay = await create<OverlayFS>((made) =>
    OverlayFS.Create({ readable, writable }, made)
  );
  const rootFs = (await create<MountableFileSystem>((made) =>
    MountableFileSystem.Create({ "/": overlay }, made)
  )) as unknown as Mountable;
  const fs = new FS();

  fs.initialize(rootFs);

  return { fs, rootFs };
};

let os: { fs: FS; rootFs: Mountable };

const write = (path: string, data: string): Promise<void> =>
  new Promise((resolve, reject) => {
    os.fs.writeFile(path, data, done(resolve, reject));
  });

const mkdir = (path: string): Promise<void> =>
  new Promise((resolve, reject) => {
    os.fs.mkdir(path, done(resolve, reject));
  });

const statOf = (path: string): Promise<SyncFileStats> =>
  new Promise((resolve, reject) => {
    os.fs.stat(path, (error, stats) =>
      error || !stats ? reject(error ?? new Error(path)) : resolve(stats)
    );
  });

const readFile = jest.fn(
  (path: string): Promise<Buffer> =>
    new Promise((resolve, reject) => {
      os.fs.readFile(path, (error, data) =>
        error || !data ? reject(error ?? new Error(path)) : resolve(data)
      );
    })
);

const recordFiles = new Map<string, string>();
const recordStorage = {
  exists: (path: string) => Promise.resolve(recordFiles.has(path)),
  mkdirRecursive: () => Promise.resolve(),
  readFile: (path: string) =>
    recordFiles.has(path)
      ? Promise.resolve(Buffer.from(recordFiles.get(path) ?? ""))
      : Promise.reject(new Error("ENOENT")),
  updateFolder: () => Promise.resolve(),
  writeFile: (path: string, data: Buffer | string) => {
    recordFiles.set(path, data.toString());

    return Promise.resolve(true);
  },
};

const upload = async (path: string): Promise<SyncRecord> => {
  const [bytes, { mtimeMs, size }] = await Promise.all([
    readFile(path),
    statOf(path),
  ]);
  const record: SyncRecord = {
    address: ADDRESS,
    blake3: await blake3Hex(bytes),
    contentType: "text/plain",
    mtimeMs,
    name: path.split("/").pop() ?? "",
    path,
    size,
    uploadedAt: Date.now(),
  };

  await recordUploaded(record);
  readFile.mockClear();

  return record;
};

const later = (): void => {
  jest.setSystemTime(Date.now() + 60_000);
};

const stateOf = async (path: string): Promise<string | undefined> =>
  syncStateOf(path, await statOf(path), syncSnapshot().records, {
    readFile,
    rootFs: os.rootFs,
  });

describe("the sync state of a file", () => {
  beforeEach(async () => {
    jest.useFakeTimers({
      doNotFake: ["nextTick", "setImmediate", "setTimeout"],
    });
    jest.setSystemTime(Date.UTC(2026, 9, 19, 12));
    os = await startOs();
    setSyncStorage(recordStorage);
    await loadSyncRecords();
  });

  afterEach(() => {
    resetSyncRecords();
    resetSyncHashes();
    recordFiles.clear();
    readFile.mockClear();
    jest.useRealTimers();
  });

  describe("of a file the OS shipped", () => {
    it("is none: it is in the read-only layer alone", async () => {
      await expect(stateOf(SHIPPED)).resolves.toBeUndefined();
      await expect(
        isUserFile(SHIPPED, await statOf(SHIPPED), os.rootFs)
      ).resolves.toBe(false);
    });

    it("is one the OS shipped, as shipped, until the user changes it", async () => {
      const before = await isShippedFile(SHIPPED, os.rootFs);

      later();
      await write(SHIPPED, "Welcome, edited.");

      expect(before).toBe(true);
      await expect(isShippedFile(SHIPPED, os.rootFs)).resolves.toBe(false);
    });

    it("is not uploaded once the user changed it: it is theirs then", async () => {
      later();
      await write(SHIPPED, "Welcome, edited.");

      await expect(stateOf(SHIPPED)).resolves.toBe("notUploaded");
    });

    it("is uploaded once the user uploaded it: with a record, it is tracked though the read-only layer alone has it", async () => {
      await upload(SHIPPED);

      await expect(stateOf(SHIPPED)).resolves.toBe("uploaded");
      await expect(
        isUserFile(
          SHIPPED,
          await statOf(SHIPPED),
          os.rootFs,
          syncSnapshot().records
        )
      ).resolves.toBe(true);
    });

    it("has changed when the OS ships it with other bytes than its record's", async () => {
      const record = await upload(SHIPPED);

      await recordUploaded({
        ...record,
        blake3: "cd".repeat(32),
        mtimeMs: record.mtimeMs - 1,
      });

      await expect(stateOf(SHIPPED)).resolves.toBe("changed");
      expect(readFile).toHaveBeenCalledWith(SHIPPED);
    });
  });

  describe("of a file the user wrote", () => {
    it("is not one the OS shipped, nor is a folder, nor a file of a root that is no OverlayFS", async () => {
      await write(NOTES, "my notes");

      await expect(isShippedFile(NOTES, os.rootFs)).resolves.toBe(false);
      await expect(isShippedFile(DOCS, os.rootFs)).resolves.toBe(false);
      await expect(
        isShippedFile(SHIPPED, {} as unknown as typeof os.rootFs)
      ).resolves.toBe(false);
    });

    it("is not uploaded, with no record", async () => {
      await write(NOTES, "my notes");

      await expect(stateOf(NOTES)).resolves.toBe("notUploaded");
    });

    it("is uploaded once it has a record of its size and time, without reading it", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);

      await expect(stateOf(NOTES)).resolves.toBe("uploaded");
      expect(readFile).not.toHaveBeenCalled();
    });

    it("has changed once edited to another size, which needs no hash", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      later();
      await write(NOTES, "my notes, and more");

      await expect(stateOf(NOTES)).resolves.toBe("changed");
      expect(readFile).not.toHaveBeenCalled();
    });

    it("has changed once edited at the same size: its hash tells", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      later();
      await write(NOTES, "MY NOTES");

      await expect(stateOf(NOTES)).resolves.toBe("changed");
      expect(readFile).toHaveBeenCalledWith(NOTES);
    });

    it("stays uploaded when saved again with the same bytes, its record taking the new time", async () => {
      await write(NOTES, "my notes");

      const record = await upload(NOTES);

      later();
      await write(NOTES, "my notes");

      const { mtimeMs } = await statOf(NOTES);

      expect(mtimeMs).toBeGreaterThan(record.mtimeMs);
      await expect(stateOf(NOTES)).resolves.toBe("uploaded");
      expect(syncRecordOf(NOTES)).toStrictEqual({ ...record, mtimeMs });

      await loadSyncRecords();

      expect(recordFiles.get(`${DOCS}/Autonomi sync.json`)).toContain(
        `"mtimeMs":${mtimeMs}`
      );
    });

    it("is hashed once for a path, size and time, however often it is looked at", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      later();
      await write(NOTES, "MY NOTES");
      await stateOf(NOTES);
      await stateOf(NOTES);

      expect(readFile).toHaveBeenCalledTimes(1);
    });
  });

  describe("is none for what is not the user's file", () => {
    it.each([
      ["a shortcut", `${DESKTOP}/Notes.url`],
      [
        "an app's entry in the Start Menu's Other Apps",
        "/Users/Public/Start Menu/Other Apps/Star Chart.url",
      ],
      ["an Autonomi file", `${DESKTOP}/photo.jpg.ant`],
      ["the OS's session", "/session.json"],
      ["folder settings", `${DESKTOP}/desktop.ini`],
      ["the uploads history", `${DOCS}/Autonomi uploads.json`],
      ["the uploads record", `${DOCS}/Autonomi uploads.md`],
      ["the sync records", `${DOCS}/Autonomi sync.json`],
      ["a copy of them kept aside", `${DOCS}/Autonomi sync.json.2.bad`],
      ["the search index", "/.index/search.lunr.json"],
      ["an icon the OS drew", "/Users/Public/Icons/Cache/notes.txt.cache"],
      ["an app's own data", "/AppData/notes/data.json"],
      [
        "Ant's index of the user's files",
        "/Users/Public/AppData/Ant/index.sqlite",
      ],
      [
        "where AutoTube's videos were stopped",
        "/Users/Public/Videos/.autotube/state.json",
      ],
      [
        "a thumbnail AutoTube downloaded",
        `/Users/Public/Videos/.autotube/thumbnails/${"ab".repeat(32)}`,
      ],
    ])("%s, even in the writable layer", async (_label, path) => {
      const folders = path.split("/").slice(1, -1);

      for (let depth = 1; depth <= folders.length; depth += 1) {
        const folder = `/${folders.slice(0, depth).join("/")}`;

        // eslint-disable-next-line no-await-in-loop
        await mkdir(folder).catch(() => {
          // empty
        });
      }
      await write(path, "the OS's own");

      await expect(stateOf(path)).resolves.toBeUndefined();
    });

    describe("a file AutoTube keeps for itself", () => {
      const VIDEOS = "/Users/Public/Videos";
      const CATALOG = JSON.stringify({
        title: "My videos",
        version: 1,
        videos: [{ source: { address: ADDRESS }, title: "LEGO" }],
      });

      beforeEach(async () => {
        await mkdir(VIDEOS);
      });

      it("a catalog in Videos, and the copy of it AutoTube keeps beside it, even in the writable layer", async () => {
        await write(`${VIDEOS}/AutoTube.json`, CATALOG);
        await write(`${VIDEOS}/AutoTube.json.bak`, CATALOG);

        await expect(
          Promise.all([
            stateOf(`${VIDEOS}/AutoTube.json`),
            stateOf(`${VIDEOS}/AutoTube.json.bak`),
          ])
        ).resolves.toStrictEqual([undefined, undefined]);
      });

      it("a catalog in Videos with a record, once AutoTube wrote to it: not changed, none", async () => {
        await write(`${VIDEOS}/AutoTube-41852ea4.json`, CATALOG);
        await upload(`${VIDEOS}/AutoTube-41852ea4.json`);
        later();
        await write(
          `${VIDEOS}/AutoTube-41852ea4.json`,
          CATALOG.replace('"LEGO"', '"LEGO","duration":231.34')
        );

        await expect(
          stateOf(`${VIDEOS}/AutoTube-41852ea4.json`)
        ).resolves.toBeUndefined();
      });

      it("a catalog AutoTube keeps in another folder it is given, and its copy", async () => {
        await write(`${DOCS}/talks.json`, CATALOG);
        await write(`${DOCS}/talks.json.bak`, CATALOG);

        await expect(
          Promise.all([
            stateOf(`${DOCS}/talks.json`),
            stateOf(`${DOCS}/talks.json.bak`),
          ])
        ).resolves.toStrictEqual([undefined, undefined]);
      });

      it("but not a JSON file that is no catalog, or a .bak that is no copy of one: the user's", async () => {
        await write(`${VIDEOS}/notes.json`, '{"todo":["film the trip"]}');
        await write(`${DOCS}/notes.json`, '{"todo":["write the talk"]}');
        await write(`${DESKTOP}/notes.json.bak`, "my notes");

        await expect(
          Promise.all(
            [
              `${VIDEOS}/notes.json`,
              `${DOCS}/notes.json`,
              `${DESKTOP}/notes.json.bak`,
            ].map(stateOf)
          )
        ).resolves.toStrictEqual(["notUploaded", "notUploaded", "notUploaded"]);
      });

      it("but not one larger than a catalog may be, which is not read: the user's", async () => {
        const padded = JSON.stringify({ pad: "", version: 1, videos: [] });
        const over = 16 * 1024 ** 2 + 1 - padded.length;

        await write(
          `${VIDEOS}/huge.json`,
          padded.replace('"pad":""', `"pad":"${"x".repeat(over)}"`)
        );
        readFile.mockClear();

        await expect(stateOf(`${VIDEOS}/huge.json`)).resolves.toBe(
          "notUploaded"
        );
        expect(readFile).not.toHaveBeenCalled();
      });

      it("is read once for a path, size and time, however often it is looked at", async () => {
        await write(`${VIDEOS}/AutoTube.json`, CATALOG);
        readFile.mockClear();
        await stateOf(`${VIDEOS}/AutoTube.json`);
        await stateOf(`${VIDEOS}/AutoTube.json`);

        expect(readFile).toHaveBeenCalledTimes(1);
      });
    });

    it("a folder", async () => {
      await mkdir(`${DESKTOP}/Work`);

      await expect(stateOf(`${DESKTOP}/Work`)).resolves.toBeUndefined();
    });

    it("a file of a folder mounted over its path (a mapped folder, an archive)", async () => {
      await mkdir(`${DESKTOP}/Mapped`);
      await write(`${DESKTOP}/Mapped/notes.txt`, "my notes");

      const stats = await statOf(`${DESKTOP}/Mapped/notes.txt`);

      os.rootFs.mount(
        `${DESKTOP}/Mapped`,
        await create<InMemory>((made) => InMemory.Create({}, made))
      );

      await expect(
        isUserFile(`${DESKTOP}/Mapped/notes.txt`, stats, os.rootFs)
      ).resolves.toBe(false);
      await expect(
        isUserFile(`${DESKTOP}/Mapped.txt`, stats, os.rootFs)
      ).resolves.toBe(false);
    });

    it("a file of a .zip opened as a folder", async () => {
      await write(NOTES, "my notes");

      await expect(
        isUserFile(
          `${DOCS}/photos.zip/notes.txt`,
          await statOf(NOTES),
          os.rootFs
        )
      ).resolves.toBe(false);
      await expect(
        isUserFile(NOTES, await statOf(NOTES), os.rootFs)
      ).resolves.toBe(true);
    });

    it("any file, where the file system has no writable layer to tell", async () => {
      await write(NOTES, "my notes");

      const stats = await statOf(NOTES);

      await expect(
        isUserFile(NOTES, stats, {
          mntMap: {},
          mountList: [],
        } as unknown as RootFileSystem)
      ).resolves.toBe(false);
      await expect(isUserFile(NOTES, stats)).resolves.toBe(false);
    });
  });
});

describe("the badge of a file's state", () => {
  it("says of a file only in this OS that the OS snapshot uploads it, of a changed file that the network has not got the change, and nothing of an uploaded one", () => {
    expect(syncBadgeOf("notUploaded")).toStrictEqual({
      icon: SYNC_PENDING_ICON,
      text: "The OS has no record of this file on the Autonomi network. Saving an OS snapshot keeps its address if the network has it already, for free, or uploads it after showing the price. AutoScan can check it now.",
    });
    expect(syncBadgeOf("changed")).toStrictEqual({
      icon: SYNC_CHANGED_ICON,
      text: "This file has changed and has not been updated on the network.",
    });
    expect(syncBadgeOf("uploaded")).toBeUndefined();
    expect(syncBadgeOf()).toBeUndefined();
  });
});

describe("the BLAKE3 of bytes", () => {
  it("is BLAKE3's, as 64 hex digits", async () => {
    await expect(blake3Hex(new Uint8Array())).resolves.toBe(
      "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"
    );
    await expect(blake3Hex(Buffer.from("abc"))).resolves.toBe(
      "6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85"
    );
  });

  it("is the same hashed a mebibyte at a time as at once", async () => {
    const bytes = Buffer.alloc(9 * 1024 * 1024 + 7);

    bytes.forEach((_byte, index) => {
      bytes[index] = (index * 31) % 251;
    });

    await expect(blake3Hex(bytes)).resolves.toBe(bytesToHex(blake3(bytes)));
  });

  it("lets the page go on between mebibytes: 4 MiB in four slices, three yields", async () => {
    const yields = jest.spyOn(globalThis, "setTimeout");
    const bytes = new Uint8Array(4 * 1024 * 1024).fill(7);

    try {
      await expect(blake3Hex(bytes)).resolves.toBe(bytesToHex(blake3(bytes)));
      expect(yields).toHaveBeenCalledTimes(3);
      expect(yields.mock.calls.every(([, delay]) => delay === 0)).toBe(true);
    } finally {
      yields.mockRestore();
    }
  });
});
