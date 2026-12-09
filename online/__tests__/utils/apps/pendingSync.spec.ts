/**
 * @jest-environment node
 */
import { join } from "path";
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
  clearSyncRecords,
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
} from "utils/apps/fileSync";
import { blake3Hex, resetSyncHashes } from "utils/apps/fileSyncState";
import {
  changedFilesOf,
  isRemovedFromPending,
  lookAgainAt,
  notePathChanged,
  notePathMoved,
  notePathRemoved,
  type PendingFile,
  pendingFileOf,
  pendingSettled,
  pendingSnapshot,
  REMOVED_KEY,
  removeFromPending,
  resetPendingSync,
  restorePending,
  scanPendingFiles,
  setPendingStorage,
  subscribePending,
  subscribePendingChanges,
} from "utils/apps/pendingSync";


type Mountable = RootFileSystem & {
  mount: (path: string, fs: FileSystem) => void;
};

const DOCS = "/Users/Public/Documents";
const DESKTOP = "/Users/Public/Desktop";
const SHIPPED = `${DOCS}/welcome.txt`;
const NOTES = `${DESKTOP}/notes.txt`;
const TODO = `${DOCS}/todo.md`;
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

const call = (
  run: (finished: (error?: Error | null) => void) => void
): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    run(done(resolve, reject));
  });

const write = (path: string, data: string): Promise<void> =>
  call((finished) => os.fs.writeFile(path, data, finished));

const mkdir = (path: string): Promise<void> =>
  call((finished) => os.fs.mkdir(path, finished));

const unlink = (path: string): Promise<void> =>
  call((finished) => os.fs.unlink(path, finished));

const rename = (from: string, to: string): Promise<void> =>
  call((finished) => os.fs.rename(from, to, finished));

const readFile = (path: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    os.fs.readFile(path, (error, data) =>
      error || !data ? reject(error ?? new Error(path)) : resolve(data)
    );
  });

const statOf = (path: string): Promise<{ mtimeMs: number; size: number }> =>
  new Promise((resolve, reject) => {
    os.fs.stat(path, (error, stats) =>
      error || !stats ? reject(error ?? new Error(path)) : resolve(stats)
    );
  });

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

const upload = async (path: string): Promise<void> => {
  const [bytes, { mtimeMs, size }] = await Promise.all([
    readFile(path),
    statOf(path),
  ]);

  await recordUploaded({
    address: ADDRESS,
    blake3: await blake3Hex(bytes),
    contentType: "text/plain",
    mtimeMs,
    name: path.split("/").pop() ?? "",
    path,
    size,
    uploadedAt: Date.now(),
  });
};

const otherBytesAt = (path: string): SyncRecord => ({
  address: ADDRESS,
  blake3: "cd".repeat(32),
  contentType: "text/plain",
  mtimeMs: 1,
  name: path.split("/").pop() ?? "",
  path,
  size: 5,
  uploadedAt: Date.now(),
});

const later = (): void => {
  jest.setSystemTime(Date.now() + 60_000);
};

const start = async (): Promise<void> => {
  setPendingStorage({ readFile, rootFs: os.rootFs });
  await pendingSettled();
};

const listed = (): string[] => pendingSnapshot().files.map(({ path }) => path);

describe("the user's files not on the network as they are", () => {
  beforeEach(async () => {
    jest.useFakeTimers({
      doNotFake: ["nextTick", "setImmediate", "setTimeout"],
    });
    jest.setSystemTime(Date.UTC(2026, 9, 20, 12));
    os = await startOs();
    setSyncStorage(recordStorage);
    await loadSyncRecords();
  });

  afterEach(() => {
    resetPendingSync();
    resetSyncRecords();
    resetSyncHashes();
    recordFiles.clear();
    jest.useRealTimers();
  });

  describe("found by the scan of the writable layer", () => {
    it("are the files the user made or changed, the newest first, with their state, size and time", async () => {
      await write(NOTES, "my notes");
      later();
      await write(TODO, "- [ ] upload");
      later();
      await write(SHIPPED, "Welcome, edited.");
      await start();

      const { mtimeMs } = await statOf(TODO);

      expect(listed()).toStrictEqual([SHIPPED, TODO, NOTES]);
      expect(pendingFileOf(TODO)).toStrictEqual({
        mtimeMs,
        path: TODO,
        size: 12,
        state: "notUploaded",
      });
      expect(pendingSnapshot()).toMatchObject({
        partial: false,
        scanned: true,
        scanning: false,
      });
    });

    it("are none of what the OS ships with or keeps for itself, nor shortcuts and Autonomi files", async () => {
      await write("/session.json", "{}");
      await write(`${DESKTOP}/desktop.ini`, "[x]");
      await write(`${DESKTOP}/Site.url`, "[InternetShortcut]");
      await write(`${DESKTOP}/photo.jpg.ant`, "manifest");
      await mkdir("/Users/Public/Icons");
      await mkdir("/Users/Public/Icons/Cache");
      await write("/Users/Public/Icons/Cache/notes.txt.cache", "icon");
      await write(NOTES, "my notes");
      await start();

      expect(listed()).toStrictEqual([NOTES]);
    });

    it("are none of the data the OS keeps for itself (AppData: an app's own, Ant's index of the user's files)", async () => {
      await mkdir("/AppData");
      await mkdir("/AppData/demo-app");
      await write("/AppData/demo-app/notes.json", "{}");
      await mkdir("/Users/Public/AppData");
      await mkdir("/Users/Public/AppData/Ant");
      await write("/Users/Public/AppData/Ant/index.sqlite", "SQLite format 3");
      await write(NOTES, "my notes");
      await start();

      expect(listed()).toStrictEqual([NOTES]);
    });

    it("are none of a disk image Virtual x86's library downloaded from Autonomi by its address (the Linux of Open systems): recorded as the network's as it was saved, it is on the network as it is; a disk image put in the folder by hand is one", async () => {
      const folder = `${DOCS}/Disk images`;
      const linux = `${folder}/Linux.bin`;
      const mine = `${folder}/FreeDOS.img`;

      await mkdir(folder);
      await write(linux, "kernel");
      await write(mine, "floppy");
      await upload(linux);
      await start();

      expect(listed()).toStrictEqual([mine]);
    });

    it("are none of an emulator's saved states, written each time Virtual x86 or the emulator closes", async () => {
      await mkdir("/Users/Public/Snapshots");
      await write("/Users/Public/Snapshots/linux.bin.bin.save", "state");
      await write("/Users/Public/Snapshots/game.nes.save", "state");
      await write(NOTES, "my notes");
      await start();

      expect(listed()).toStrictEqual([NOTES]);
    });

    it("are none of AutoTube's catalog in Videos and its .bak, which AutoTube writes as it learns a length: a JSON file of the user's in Videos is listed", async () => {
      const catalog = JSON.stringify({
        version: 1,
        videos: [{ source: { address: "ab".repeat(32) }, title: "LEGO" }],
      });

      await mkdir("/Users/Public/Videos");
      await write("/Users/Public/Videos/AutoTube.json", catalog);
      await write("/Users/Public/Videos/AutoTube.json.bak", catalog);
      await write("/Users/Public/Videos/notes.json", '{"todo":[]}');
      await start();

      expect(listed()).toStrictEqual(["/Users/Public/Videos/notes.json"]);
    });

    it("picks the files changed since their upload for the list to update, and keeps a file only in this OS for the OS snapshot's save alone", async () => {
      await write(TODO, "- [ ] upload");
      await upload(TODO);
      later();
      await write(TODO, "- [x] upload, done");
      later();
      await write(NOTES, "my notes");
      await start();

      const picked = changedFilesOf(pendingSnapshot());

      expect(listed()).toStrictEqual([NOTES, TODO]);
      expect(picked.map(({ path }) => path)).toStrictEqual([TODO]);
      expect(changedFilesOf(pendingSnapshot())).toBe(picked);

      later();
      await write(NOTES, "my notes, more");
      notePathChanged(NOTES);
      await pendingSettled();

      expect(changedFilesOf(pendingSnapshot())).toBe(picked);
      expect(pendingFileOf(NOTES)?.state).toBe("notUploaded");
    });

    it("leaves out a file uploaded as it is, and lists one changed since as changed", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      await write(TODO, "- [ ] upload");
      await upload(TODO);
      later();
      await write(TODO, "- [x] upload");
      await start();

      expect(listed()).toStrictEqual([TODO]);
      expect(pendingFileOf(TODO)?.state).toBe("changed");
    });

    it("waits for the sync records, and so does each look: without them every file would look not uploaded", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      resetSyncRecords();
      setSyncStorage(recordStorage);
      await start();
      notePathChanged(NOTES);
      await pendingSettled();

      expect(pendingSnapshot().scanned).toBe(false);
      expect(listed()).toStrictEqual([]);

      await loadSyncRecords();
      await pendingSettled();

      expect(pendingSnapshot().scanned).toBe(true);
      expect(listed()).toStrictEqual([]);
    });

    it("looks at no more entries than its bound and says it stopped short; a full scan finds the rest", async () => {
      await write(NOTES, "my notes");
      await write(TODO, "- [ ] upload");
      await start();
      await scanPendingFiles(3);

      expect(pendingSnapshot().partial).toBe(true);
      expect(listed()).toHaveLength(2);

      await scanPendingFiles();

      expect(pendingSnapshot().partial).toBe(false);
      expect(listed()).toStrictEqual([NOTES, TODO].sort());
    });

    it("lists as changed a file the OS shipped that the user uploaded, once the OS ships it with other bytes", async () => {
      await recordUploaded(otherBytesAt(SHIPPED));
      await start();

      expect(listed()).toStrictEqual([SHIPPED]);
      expect(pendingFileOf(SHIPPED)?.state).toBe("changed");
    });

    it("leaves out a file the OS shipped that the user uploaded as it is, and a record of nothing, which it asks nothing of", async () => {
      await upload(SHIPPED);
      await recordUploaded(otherBytesAt(`${DOCS}/gone.txt`));

      const stat = jest.spyOn(os.rootFs, "stat");

      await start();

      const asked = stat.mock.calls.map(([path]) => path);

      expect(listed()).toStrictEqual([]);
      expect(asked).toContain(SHIPPED);
      expect(asked).not.toContain(`${DOCS}/gone.txt`);
    });

    it("asks no more of a file the OS shipped that the user changed, and uploaded: its walk saw it", async () => {
      later();
      await write(SHIPPED, "Welcome, edited.");
      await upload(SHIPPED);

      const stat = jest.spyOn(os.rootFs, "stat");

      await start();

      expect(listed()).toStrictEqual([]);
      expect(stat.mock.calls.map(([path]) => path)).not.toContain(SHIPPED);
    });

    it("takes off the list, at the next scan, a file the OS shipped that the user deleted, whatever its record says", async () => {
      await recordUploaded(otherBytesAt(SHIPPED));
      await start();

      expect(listed()).toStrictEqual([SHIPPED]);

      await unlink(SHIPPED);
      await scanPendingFiles();

      expect(listed()).toStrictEqual([]);
    });

    it("keeps listed a file the OS shipped, with a record of other bytes, when its folder is looked at again", async () => {
      await write(TODO, "- [ ] upload");
      await recordUploaded(otherBytesAt(SHIPPED));
      await start();
      lookAgainAt(DOCS);
      await pendingSettled();

      expect(listed()).toStrictEqual([TODO, SHIPPED].sort());
    });

    it("takes off the list, at the next scan, a file gone without a word to it", async () => {
      await write(NOTES, "my notes");
      await write(TODO, "- [ ] upload");
      await start();
      await unlink(TODO);

      expect(listed()).toContain(TODO);

      await scanPendingFiles();

      expect(listed()).toStrictEqual([NOTES]);
    });
  });

  describe("removed from the list by the user", () => {
    const stored = new Map<string, string>();

    beforeAll(() => {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem: (key: string) => stored.get(key),
          removeItem: (key: string) => stored.delete(key),
          setItem: (key: string, value: string) => stored.set(key, value),
        },
      });
    });

    beforeEach(() => stored.clear());

    afterAll(() => {
      Reflect.deleteProperty(globalThis, "localStorage");
    });

    it("lists no empty file, nor one too small for the network to take", async () => {
      await write(NOTES, "");
      await write(TODO, "ab");
      await start();

      expect(listed()).toStrictEqual([]);
    });

    it("leaves a file removed off the list, past a scan and a new page", async () => {
      await write(NOTES, "my notes");
      await write(TODO, "- [ ] upload");
      await start();

      expect(removeFromPending([NOTES])).toStrictEqual([NOTES]);
      expect(pendingSnapshot()).toMatchObject({ removed: [NOTES] });
      expect(listed()).toStrictEqual([TODO]);

      resetPendingSync();
      await start();

      expect(listed()).toStrictEqual([TODO]);
      expect(isRemovedFromPending(NOTES)).toBe(true);
    });

    it("takes a file only in this OS off the list too: the OS snapshot's save leaves it then", async () => {
      await write(NOTES, "my notes");
      await write(TODO, "- [ ] upload");
      await upload(TODO);
      later();
      await write(TODO, "- [x] upload, done");
      await start();

      expect(removeFromPending([NOTES, TODO])).toStrictEqual([NOTES, TODO]);
      expect(listed()).toStrictEqual([]);
      expect(changedFilesOf(pendingSnapshot())).toStrictEqual([]);
      expect([NOTES, TODO].map(isRemovedFromPending)).toStrictEqual([
        true,
        true,
      ]);
    });

    it("keeps what was last seen of a file removed (its state and size) for the OS snapshot's save, found again by a scan, until it is put back", async () => {
      await write(NOTES, "my notes");
      await start();
      removeFromPending([NOTES]);

      const { mtimeMs } = await statOf(NOTES);
      const seen = { mtimeMs, path: NOTES, size: 8, state: "notUploaded" };

      expect(pendingSnapshot().leftOut).toStrictEqual([seen]);

      resetPendingSync();
      await start();

      expect(pendingSnapshot().leftOut).toStrictEqual([seen]);

      restorePending([NOTES]);
      await pendingSettled();

      expect(pendingSnapshot().leftOut).toStrictEqual([]);
      expect(listed()).toStrictEqual([NOTES]);
    });

    it("forgets a removal once the file is uploaded as it is (the OS snapshot's save, or an upload elsewhere): nothing is left out", async () => {
      await write(NOTES, "my notes");
      await start();
      removeFromPending([NOTES]);
      await upload(NOTES);
      await pendingSettled();

      expect(isRemovedFromPending(NOTES)).toBe(false);
      expect(pendingSnapshot()).toMatchObject({ leftOut: [], removed: [] });
      expect(listed()).toStrictEqual([]);
    });

    it("publishes no removed file once it is put back", async () => {
      await write(NOTES, "my notes");
      await start();
      removeFromPending([NOTES]);
      restorePending([NOTES]);

      expect(pendingSnapshot().removed).toStrictEqual([]);
    });

    it("lists a file removed again once it changes", async () => {
      await write(NOTES, "my notes");
      await write(TODO, "- [ ] upload");
      await start();
      removeFromPending([NOTES]);
      later();
      await write(NOTES, "my notes, more");
      notePathChanged(NOTES);
      await pendingSettled();

      expect([...listed()].sort()).toStrictEqual([NOTES, TODO].sort());
      expect(isRemovedFromPending(NOTES)).toBe(false);
    });

    it("lists a file removed again once it is asked for by name, or the removal undone", async () => {
      await write(NOTES, "my notes");
      await start();
      removeFromPending([NOTES]);
      restorePending([NOTES]);
      await pendingSettled();

      expect(listed()).toStrictEqual([NOTES]);
      expect(localStorage.getItem(REMOVED_KEY)).toBeUndefined();
    });

    it("keeps a file removed off the list where it is moved, and forgets it once deleted", async () => {
      await write(NOTES, "my notes");
      await start();
      removeFromPending([NOTES]);
      await rename(NOTES, `${DESKTOP}/renamed.txt`);
      notePathMoved(NOTES, `${DESKTOP}/renamed.txt`);
      await pendingSettled();

      expect(listed()).toStrictEqual([]);
      expect(isRemovedFromPending(`${DESKTOP}/renamed.txt`)).toBe(true);

      await unlink(`${DESKTOP}/renamed.txt`);
      notePathRemoved(`${DESKTOP}/renamed.txt`);

      expect(isRemovedFromPending(`${DESKTOP}/renamed.txt`)).toBe(false);
    });
  });

  describe("following the OS's changes", () => {
    it("lists a file the OS notes it wrote, once looked at", async () => {
      await start();
      await write(NOTES, "my notes");
      notePathChanged(NOTES);

      expect(listed()).toStrictEqual([]);

      await pendingSettled();

      expect(listed()).toStrictEqual([NOTES]);
    });

    it("lists as changed an uploaded file the OS notes it wrote again", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      await start();
      later();
      await write(NOTES, "MY NOTES");
      notePathChanged(NOTES);
      await pendingSettled();

      expect(pendingFileOf(NOTES)?.state).toBe("changed");
    });

    it("takes a file off the list at once when the OS notes it deleted it", async () => {
      await write(NOTES, "my notes");
      await start();
      await unlink(NOTES);
      notePathRemoved(NOTES);

      expect(listed()).toStrictEqual([]);
    });

    it("moves a file with a rename, and every file of a folder moved", async () => {
      await mkdir(`${DOCS}/Work`);
      await write(`${DOCS}/Work/a.txt`, "aaa");
      await write(`${DOCS}/Work/b.txt`, "bbb");
      await write(NOTES, "my notes");
      await start();
      await rename(`${DOCS}/Work`, `${DESKTOP}/Done`);
      notePathMoved(`${DOCS}/Work`, `${DESKTOP}/Done`);
      await rename(NOTES, `${DESKTOP}/renamed.txt`);
      notePathMoved(NOTES, `${DESKTOP}/renamed.txt`);
      await pendingSettled();

      expect([...listed()].sort()).toStrictEqual([
        `${DESKTOP}/Done/a.txt`,
        `${DESKTOP}/Done/b.txt`,
        `${DESKTOP}/renamed.txt`,
      ]);
    });

    it("lists a file the OS shipped once a record of other bytes comes for it, and drops it once uploaded as it is", async () => {
      await start();
      await recordUploaded(otherBytesAt(SHIPPED));
      await pendingSettled();

      expect(listed()).toStrictEqual([SHIPPED]);

      await upload(SHIPPED);
      await pendingSettled();

      expect(listed()).toStrictEqual([]);
    });

    it("drops a file once its upload is recorded, and lists it again when the records are cleared", async () => {
      await write(NOTES, "my notes");
      await start();
      await upload(NOTES);
      await pendingSettled();

      expect(listed()).toStrictEqual([]);

      await clearSyncRecords();
      await pendingSettled();

      expect(listed()).toStrictEqual([NOTES]);
    });

    it("tells its watchers of each change, with the same snapshot while nothing changes", async () => {
      await start();

      const listener = jest.fn();
      const unsubscribe = subscribePending(listener);
      const before = pendingSnapshot();

      expect(pendingSnapshot()).toBe(before);

      await write(join(DESKTOP, "new.txt"), "new");
      notePathChanged(join(DESKTOP, "new.txt"));
      await pendingSettled();
      unsubscribe();

      expect(listener).toHaveBeenCalledWith();
      expect(pendingSnapshot()).not.toBe(before);
    });
  });

  describe("telling of the files the OS wrote", () => {
    let told: string[][];
    let stopHearing: () => void;

    const hear = (files: readonly PendingFile[]): void => {
      told.push(files.map(({ path, state }) => `${path} ${state}`));
    };

    beforeEach(() => {
      told = [];
      stopHearing = subscribePendingChanges(hear);
    });

    afterEach(() => {
      stopHearing();
    });

    it("tells of an uploaded file of the user's the OS wrote again, once it has been looked at, and of no other", async () => {
      await write(TODO, "- [ ] upload");
      await write(NOTES, "my notes");
      await upload(NOTES);
      await start();
      later();
      await write(NOTES, "my notes, more");
      notePathChanged(NOTES);

      const beforeTheLook = told.length;

      await pendingSettled();

      expect(beforeTheLook).toBe(0);
      expect(told).toStrictEqual([[`${NOTES} changed`]]);
    });

    it("tells of nothing for a file only in this OS (made, dropped in or extracted here), however often it is written: it is not one to update, and the OS snapshot's save uploads it", async () => {
      await start();
      await write(NOTES, "my notes");
      notePathChanged(NOTES);
      await pendingSettled();
      later();
      await write(NOTES, "my notes, more");
      notePathChanged(NOTES);
      await pendingSettled();

      expect(told).toStrictEqual([]);
      expect(pendingFileOf(NOTES)?.state).toBe("notUploaded");
      expect(listed()).toStrictEqual([NOTES]);
    });

    it("tells of an uploaded file written again as changed, and of nothing for one saved again the same", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      await start();
      later();
      await write(NOTES, "my notes");
      notePathChanged(NOTES);
      await pendingSettled();

      const savedTheSame = [...told];

      later();
      await write(NOTES, "MY NOTES");
      notePathChanged(NOTES);
      await pendingSettled();

      expect(savedTheSame).toStrictEqual([]);
      expect(told).toStrictEqual([[`${NOTES} changed`]]);
    });

    it("tells of nothing the OS keeps for itself, nor of a scan, a move, a delete, a record cleared or a look asked for", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      await write(TODO, "- [ ] upload");
      await start();
      await write("/session.json", "{}");
      notePathChanged("/session.json");
      await rename(TODO, `${DESKTOP}/todo.md`);
      notePathMoved(TODO, `${DESKTOP}/todo.md`);
      await clearSyncRecords();
      await write(`${DOCS}/unheard.txt`, "written unheard of");
      lookAgainAt(`${DOCS}/unheard.txt`);
      await unlink(`${DESKTOP}/todo.md`);
      notePathRemoved(`${DESKTOP}/todo.md`);
      await scanPendingFiles();
      await pendingSettled();

      expect(told).toStrictEqual([]);
      expect([...listed()].sort()).toStrictEqual(
        [NOTES, `${DOCS}/unheard.txt`].sort()
      );
    });

    it("tells of nothing the OS wrote into AppData, its index rewritten or an app's data, and lists none of it", async () => {
      await start();
      await mkdir("/Users/Public/AppData");
      await mkdir("/Users/Public/AppData/Ant");
      await mkdir("/AppData");
      await mkdir("/AppData/demo-app");

      for (const round of [1, 2]) {
        // eslint-disable-next-line no-await-in-loop
        await write("/Users/Public/AppData/Ant/index.sqlite", `index ${round}`);
        notePathChanged("/Users/Public/AppData/Ant/index.sqlite");
        // eslint-disable-next-line no-await-in-loop
        await write("/AppData/demo-app/notes.json", `{"round": ${round}}`);
        notePathChanged("/AppData/demo-app/notes.json");
        // eslint-disable-next-line no-await-in-loop
        await pendingSettled();
      }

      expect(told).toStrictEqual([]);
      expect(listed()).toStrictEqual([]);
    });

    it("tells of no emulator's saved state as it is written again, and lists none", async () => {
      await start();
      await mkdir("/Users/Public/Snapshots");

      for (const round of [1, 2]) {
        // eslint-disable-next-line no-await-in-loop
        await write(
          "/Users/Public/Snapshots/linux.bin.bin.save",
          `state ${round}`
        );
        notePathChanged("/Users/Public/Snapshots/linux.bin.bin.save");
        // eslint-disable-next-line no-await-in-loop
        await pendingSettled();
      }

      expect(told).toStrictEqual([]);
      expect(listed()).toStrictEqual([]);
    });

    it("tells of every changed file under a folder the OS wrote, the newest first, and of none there only in this OS", async () => {
      await mkdir(`${DESKTOP}/Copy`);
      await write(`${DESKTOP}/Copy/a.txt`, "aaa");
      await write(`${DESKTOP}/Copy/b.txt`, "bbb");
      await upload(`${DESKTOP}/Copy/a.txt`);
      await upload(`${DESKTOP}/Copy/b.txt`);
      await start();
      later();
      await write(`${DESKTOP}/Copy/a.txt`, "aaa, more");
      later();
      await write(`${DESKTOP}/Copy/b.txt`, "bbb, more");
      await write(`${DESKTOP}/Copy/c.txt`, "ccc");
      notePathChanged(`${DESKTOP}/Copy`);
      await pendingSettled();

      expect(told).toStrictEqual([
        [`${DESKTOP}/Copy/b.txt changed`, `${DESKTOP}/Copy/a.txt changed`],
      ]);
      expect(listed()).toContain(`${DESKTOP}/Copy/c.txt`);
    });

    it("tells again of a file written again while it was being looked at", async () => {
      await write(NOTES, "my notes");
      await upload(NOTES);
      await start();

      let wroteAgain = false;
      const stopWatching = subscribePending(() => {
        if (!wroteAgain && pendingFileOf(NOTES)) {
          wroteAgain = true;
          notePathChanged(NOTES);
        }
      });

      later();
      await write(NOTES, "my notes, more");
      notePathChanged(NOTES);
      await pendingSettled();
      stopWatching();

      expect(told).toStrictEqual([[`${NOTES} changed`], [`${NOTES} changed`]]);
    });

    it("goes on telling the others when a listener fails, and says so", async () => {
      const error = jest.spyOn(console, "error").mockImplementation(() => {
        // empty
      });
      const stopFailing = subscribePendingChanges(() => {
        throw new Error("failed");
      });

      try {
        await write(NOTES, "my notes");
        await upload(NOTES);
        await start();
        later();
        await write(NOTES, "my notes, more");
        notePathChanged(NOTES);
        await pendingSettled();

        expect(told).toStrictEqual([[`${NOTES} changed`]]);
        expect(error).toHaveBeenCalledWith(
          "A listener of the files changed failed",
          expect.any(Error)
        );
      } finally {
        stopFailing();
        error.mockRestore();
      }
    });
  });
});
