/**
 * @jest-environment node
 */
import InMemory from "browserfs/dist/node/backend/InMemory";
import MountableFileSystem from "browserfs/dist/node/backend/MountableFileSystem";
import OverlayFS from "browserfs/dist/node/backend/OverlayFS";
import {
  type BFSCallback,
  type FileSystem,
} from "browserfs/dist/node/core/file_system";
import FS from "browserfs/dist/node/core/FS";
import {
  ASK_TITLE,
  changedTitle,
  PUBLIC_FILE_TITLE,
  startAskingToUpload,
} from "components/apps/FilesToUpdate/askToUpload";
import { endNotice, getNotices } from "components/system/Notices/functions";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import { APP_DATA_ROOT } from "utils/apps/fileHandles";
import {
  AUTONOMI_SYNC_RECORDS,
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
} from "utils/apps/fileSync";
import { blake3Hex, resetSyncHashes } from "utils/apps/fileSyncState";
import {
  changedFilesOf,
  notePathChanged,
  pendingFileOf,
  pendingSettled,
  pendingSnapshot,
  resetPendingSync,
  setPendingStorage,
} from "utils/apps/pendingSync";
import {
  AUTONOMI_UPLOADS_HISTORY,
  AUTONOMI_UPLOADS_RECORD,
  finishUpload,
  resetUploads,
  startTrackedUpload,
} from "utils/apps/uploads";
import { loadSettings, resetSettings, storedSettings } from "utils/settings";


type Mountable = RootFileSystem & {
  mount: (path: string, fs: FileSystem) => void;
};

const PUBLIC = "/Users/Public";
const DOCS = `${PUBLIC}/Documents`;
const DESKTOP = `${PUBLIC}/Desktop`;
const NOTES = `${DESKTOP}/notes.txt`;
const TODO = `${DOCS}/todo.md`;

const create = <T>(make: (done: BFSCallback<T>) => void): Promise<T> =>
  new Promise((resolve, reject) => {
    make((error, made) =>
      error || !made ? reject(error ?? new Error("Not made")) : resolve(made)
    );
  });

let fs: FS;

const call = (
  run: (finished: (error?: Error | null) => void) => void
): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    run((error) => (error ? reject(error) : resolve()));
  });

const readFile = (path: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    fs.readFile(path, (error, data) =>
      error || !data ? reject(error ?? new Error(path)) : resolve(data)
    );
  });

const startOs = async (): Promise<Mountable> => {
  const readable = await create<InMemory>((made) => InMemory.Create({}, made));
  const shipped = new FS();

  shipped.initialize(readable);
  for (const folder of ["/Users", PUBLIC, DOCS, DESKTOP]) {
    // eslint-disable-next-line no-await-in-loop
    await call((finished) => shipped.mkdir(folder, finished));
  }

  const writable = await create<InMemory>((made) => InMemory.Create({}, made));
  const overlay = await create<OverlayFS>((made) =>
    OverlayFS.Create({ readable, writable }, made)
  );
  const rootFs = (await create<MountableFileSystem>((made) =>
    MountableFileSystem.Create({ "/": overlay }, made)
  )) as unknown as Mountable;

  fs = new FS();
  fs.initialize(rootFs);

  return rootFs;
};

const osWrites = async (path: string, data: string): Promise<void> => {
  await call((finished) => fs.writeFile(path, data, finished));
  notePathChanged(path);
  await pendingSettled();
};

const mkdir = (path: string): Promise<void> =>
  call((finished) => fs.mkdir(path, finished));

const statOf = (path: string): Promise<{ mtimeMs: number; size: number }> =>
  new Promise((resolve, reject) => {
    fs.stat(path, (error, stats) =>
      error || !stats ? reject(error ?? new Error(path)) : resolve(stats)
    );
  });

const upload = async (
  path: string,
  visibility: "private" | "public" = "public"
): Promise<void> => {
  const [bytes, { mtimeMs, size }] = await Promise.all([
    readFile(path),
    statOf(path),
  ]);

  await recordUploaded({
    ...(visibility === "public"
      ? { address: "ab".repeat(32) }
      : { dataMap: "AQID" }),
    blake3: await blake3Hex(bytes),
    contentType: "text/plain",
    mtimeMs,
    name: path.split("/").pop() ?? "",
    path,
    size,
    uploadedAt: Date.now(),
  });
  await pendingSettled();
};

const recordFiles = new Map<string, string>();

const titles = (): string[] => getNotices().map(({ title }) => title);

describe("asking to upload a file as it changes, from end to end", () => {
  let stopAsking: () => void;

  beforeEach(async () => {
    const rootFs = await startOs();

    setSyncStorage({
      exists: (path) => Promise.resolve(recordFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        recordFiles.has(path)
          ? Promise.resolve(Buffer.from(recordFiles.get(path) ?? ""))
          : Promise.reject(new Error("ENOENT")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        recordFiles.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
    setPendingStorage({ readFile, rootFs });
    await pendingSettled();
    loadSettings({ publicFileNewVersions: "public" });
    stopAsking = startAskingToUpload(jest.fn());
  });

  afterEach(() => {
    stopAsking();
    getNotices().forEach(({ id }) => endNotice(id, "replaced"));
    resetPendingSync();
    resetSyncRecords();
    resetSyncHashes();
    resetSettings();
    resetUploads();
    recordFiles.clear();
  });

  it("asks nothing for a file only in this OS, however often it is written: it keeps its place for the OS snapshot's save, not on the list to update", async () => {
    await osWrites(NOTES, "my notes");
    await osWrites(NOTES, "my notes, again");
    await osWrites(TODO, "- [ ] upload");

    expect(titles()).toStrictEqual([]);
    expect(pendingFileOf(NOTES)?.state).toBe("notUploaded");
    expect(pendingSnapshot().files.map(({ path }) => path)).toStrictEqual([
      TODO,
      NOTES,
    ]);
    expect(changedFilesOf(pendingSnapshot())).toStrictEqual([]);
  });

  it("asks nothing of what the OS writes for itself, and asks once on the user's first change to an uploaded file", async () => {
    await mkdir(`${PUBLIC}/Icons`);
    await mkdir(`${PUBLIC}/Icons/Cache`);
    await mkdir(APP_DATA_ROOT);
    await mkdir(`${APP_DATA_ROOT}/paint`);
    for (const path of [
      "/session.json",
      `${DESKTOP}/desktop.ini`,
      AUTONOMI_UPLOADS_HISTORY,
      AUTONOMI_UPLOADS_RECORD,
      AUTONOMI_SYNC_RECORDS,
      `${PUBLIC}/Icons/Cache/notes.txt.cache`,
      `${APP_DATA_ROOT}/paint/settings.json`,
      `${DESKTOP}/Site.url`,
      `${DESKTOP}/photo.jpg.ant`,
    ]) {
      // eslint-disable-next-line no-await-in-loop
      await osWrites(path, "written by the OS for itself");
    }

    await osWrites(NOTES, "my notes");
    await upload(NOTES);

    const forItself = titles();

    await osWrites(NOTES, "my notes, again");
    await osWrites(TODO, "- [ ] upload");
    await osWrites(NOTES, "my notes, once more");

    expect(forItself).toStrictEqual([]);
    expect(titles()).toStrictEqual([ASK_TITLE]);
  });

  it("never asks again once answered, not after a reload either", async () => {
    await osWrites(NOTES, "my notes");
    await upload(NOTES);
    await osWrites(TODO, "- [ ] upload");
    await upload(TODO);
    await osWrites(NOTES, "my notes, again");

    const [question] = getNotices();

    endNotice(question.id, "action");
    question.secondAction?.onClick();
    await osWrites(NOTES, "my notes, once more");

    const afterTheAnswer = titles();
    const kept = storedSettings();

    resetSettings();
    loadSettings(kept);
    await osWrites(TODO, "- [x] upload, done");

    expect(afterTheAnswer).toStrictEqual([]);
    expect(titles()).toStrictEqual([]);
  });

  it("asks nothing of a file while an upload of it is under way, and asks once it has ended", async () => {
    loadSettings({
      askToUploadAfterChange: true,
      askToUploadAsked: true,
      publicFileNewVersions: "public",
    });
    await osWrites(NOTES, "my notes");
    await upload(NOTES);

    const { id } = startTrackedUpload({
      name: "notes.txt",
      path: NOTES,
      size: 8,
      source: "Files to update",
    });

    await osWrites(NOTES, "my notes, again");

    const whileUploading = titles();

    await finishUpload(id, { status: "cancelled" });
    await osWrites(NOTES, "my notes, once more");

    expect(whileUploading).toStrictEqual([]);
    expect(titles()).toStrictEqual([changedTitle("notes.txt")]);
  });

  it("asks how a public file's new version should go up, the first time one changes while nothing was chosen, before whether to be asked after each change", async () => {
    loadSettings({});
    await osWrites(NOTES, "my notes");
    await upload(NOTES);
    await osWrites(NOTES, "my notes, again");

    expect(titles()).toStrictEqual([PUBLIC_FILE_TITLE, ASK_TITLE]);
  });

  it("asks nothing of the kind for a private file, which stays private", async () => {
    loadSettings({});
    await osWrites(NOTES, "my notes");
    await upload(NOTES, "private");
    await osWrites(NOTES, "my notes, again");

    expect(titles()).toStrictEqual([ASK_TITLE]);
  });

  it("has one notice per file, however often it is saved: the last saved last", async () => {
    loadSettings({
      askToUploadAfterChange: true,
      askToUploadAsked: true,
      publicFileNewVersions: "public",
    });
    await osWrites(NOTES, "my notes");
    await upload(NOTES);
    await osWrites(TODO, "- [ ] upload");
    await upload(TODO);
    await osWrites(NOTES, "my notes, again");
    await osWrites(NOTES, "my notes, once more");
    await osWrites(TODO, "- [x] upload, done");
    await osWrites(NOTES, "my notes, and more");

    expect(titles()).toStrictEqual([
      changedTitle("todo.md"),
      changedTitle("notes.txt"),
    ]);
  });
});
