import { dirname } from "path";
import { encodeDataMap } from "utils/apps/antManifest";
import { clearFiles, planClear } from "utils/apps/clearForSnapshot";
import type * as FileSyncModule from "utils/apps/fileSync";
import { type SyncRecord } from "utils/apps/fileSync";
import type * as FileSyncStateModule from "utils/apps/fileSyncState";
import { type UploadedFile } from "utils/apps/uploadedFile";


const USER_FILES = new Set([
  "/Users/Public/Documents/notes.txt",
  "/Users/Public/Documents/Trips/beach.png",
  "/Users/Public/Pictures/cat.png",
  "/Users/Public/Desktop/song.mp3.ant",
  "/Users/Public/Documents/secret.pdf",
]);

const mockFiles = new Map<string, { mtimeMs: number; size: number }>([
  ["/Users/Public/Documents/notes.txt", { mtimeMs: 10, size: 5 }],
  ["/Users/Public/Documents/Trips/beach.png", { mtimeMs: 20, size: 7 }],
  ["/Users/Public/Pictures/cat.png", { mtimeMs: 30, size: 9 }],
  ["/Users/Public/Desktop/song.mp3.ant", { mtimeMs: 40, size: 3 }],
  ["/Users/Public/Documents/secret.pdf", { mtimeMs: 50, size: 11 }],
  ["/Users/Public/Videos/AutoTube.json", { mtimeMs: 1, size: 100 }],
  ["/Users/Public/Start Menu/Paint.url", { mtimeMs: 1, size: 50 }],
]);
const mockForget = jest.fn((_path: string, _upload: UploadedFile) =>
  Promise.resolve(true)
);

jest.mock<Partial<typeof FileSyncStateModule>>(
  "utils/apps/fileSyncState",
  () => ({
    ...jest.requireActual<typeof FileSyncStateModule>(
      "utils/apps/fileSyncState"
    ),
    inWritableLayer: (path: string) => Promise.resolve(USER_FILES.has(path)),
    isUserFile: (path: string) =>
      Promise.resolve(USER_FILES.has(path) && !path.endsWith(".ant")),
  })
);
jest.mock<Partial<typeof FileSyncModule>>("utils/apps/fileSync", () => ({
  ...jest.requireActual<typeof FileSyncModule>("utils/apps/fileSync"),
  forgetSyncRecord: (path, upload) => mockForget(path, upload),
}));

const childrenOf = (folder: string): string[] => {
  const names = new Set<string>();

  for (const path of mockFiles.keys()) {
    if (path.startsWith(`${folder}/`)) {
      names.add(path.slice(folder.length + 1).split("/")[0]);
    }
  }

  return [...names];
};

const fs = {
  deletePath: jest.fn((path: string) =>
    Promise.resolve(mockFiles.delete(path))
  ),
  readdir: (folder: string) => Promise.resolve(childrenOf(folder)),
  stat: (path: string) => {
    const file = mockFiles.get(path);
    const isFolder = !file && childrenOf(path).length > 0;

    return file || isFolder
      ? Promise.resolve({
          isDirectory: () => isFolder,
          isFile: () => Boolean(file),
          mtimeMs: file?.mtimeMs ?? 0,
          size: file?.size ?? 0,
        })
      : Promise.reject(new Error("ENOENT"));
  },
  updateFolder: jest.fn(),
};

const record = (path: string, mtimeMs: number, size: number): SyncRecord => ({
  address: "a".repeat(64),
  blake3: "b".repeat(64),
  contentType: "image/png",
  mtimeMs,
  name: path.split("/").pop() ?? path,
  path,
  size,
  uploadedAt: 1,
});

const SECRET_DATA_MAP = Buffer.from(
  encodeDataMap({ chunks: new Uint8Array(68).fill(7), kind: "embedded" })
).toString("base64");

const privateRecord = (
  path: string,
  mtimeMs: number,
  size: number
): SyncRecord => ({
  blake3: "c".repeat(64),
  contentType: "application/pdf",
  dataMap: SECRET_DATA_MAP,
  mtimeMs,
  name: path.split("/").pop() ?? path,
  path,
  size,
  uploadedAt: 2,
});

const RECORDS = new Map([
  [
    "/Users/Public/Pictures/cat.png",
    record("/Users/Public/Pictures/cat.png", 30, 9),
  ],
  [
    "/Users/Public/Documents/Trips/beach.png",
    record("/Users/Public/Documents/Trips/beach.png", 15, 7),
  ],
  [
    "/Users/Public/Documents/secret.pdf",
    privateRecord("/Users/Public/Documents/secret.pdf", 50, 11),
  ],
]);

describe("clearing the user's files for a snapshot", () => {
  it("lists the user's own files, and Autonomi files restored before, never what the OS shipped or keeps", async () => {
    const plan = await planClear(fs, {} as never, RECORDS);

    expect([...plan.files].sort()).toStrictEqual([...USER_FILES].sort());
    expect(plan.truncated).toBe(false);
  });

  it("counts as only in this browser what was never uploaded or changed since, not what is on Autonomi as it is", async () => {
    const { localOnly } = await planClear(fs, {} as never, RECORDS);

    expect([...localOnly].sort()).toStrictEqual([
      "/Users/Public/Documents/Trips/beach.png",
      "/Users/Public/Documents/notes.txt",
    ]);
  });

  it("leaves the Start Menu's Other Apps alone: third-party apps stay installed, and so do their entries", async () => {
    const entry = "/Users/Public/Start Menu/Other Apps/Star Chart.url";

    mockFiles.set(entry, { mtimeMs: 60, size: 40 });
    USER_FILES.add(entry);

    try {
      const plan = await planClear(fs, {} as never, RECORDS);

      expect(plan.files).toHaveLength(USER_FILES.size - 1);
      expect(plan.files).not.toContain(entry);
    } finally {
      mockFiles.delete(entry);
      USER_FILES.delete(entry);
    }
  });

  it("deletes the planned files, forgets their records (a private file's by its DataMap), and tells their folders", async () => {
    const plan = await planClear(fs, {} as never, RECORDS);
    const { deleted, failed } = await clearFiles(fs, plan, RECORDS);

    expect([deleted, failed]).toStrictEqual([5, 0]);
    expect(
      Object.fromEntries(
        mockForget.mock.calls.map(([path, upload]) => [
          path,
          upload.dataMap ?? upload.address,
        ])
      )
    ).toStrictEqual({
      "/Users/Public/Documents/secret.pdf": SECRET_DATA_MAP,
      "/Users/Public/Documents/Trips/beach.png": "a".repeat(64),
      "/Users/Public/Pictures/cat.png": "a".repeat(64),
    });
    expect(fs.updateFolder).toHaveBeenCalledWith(
      dirname("/Users/Public/Pictures/cat.png"),
      undefined,
      "cat.png"
    );
    expect([...mockFiles.keys()].sort()).toStrictEqual([
      "/Users/Public/Start Menu/Paint.url",
      "/Users/Public/Videos/AutoTube.json",
    ]);
  });
});
