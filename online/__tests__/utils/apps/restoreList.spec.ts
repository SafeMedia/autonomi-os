import { dirname } from "path";
import { blake3 } from "@noble/hashes/blake3";
import { bytesToHex } from "@noble/hashes/utils";
import {
  decodeManifest,
  encodeDataMap,
  encodeManifest,
  publicAddressOf,
  singleFileManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import type * as BackUpList from "utils/apps/backUpList";
import {
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  subscribeSync,
  type SyncRecord,
  syncRecordOf,
} from "utils/apps/fileSync";
import type * as ListBackup from "utils/apps/listBackup";
import {
  LIST_PAYLOAD_ERROR_NAME,
  type ListPayload,
} from "utils/apps/listBackup";
import type * as ListKey from "utils/apps/listKey";
import { type ListKeys } from "utils/apps/listKey";
import { type KeptAntFile } from "utils/apps/privateAntFiles";
import {
  ACTIVE_NAME_TEXT,
  antFileProblem,
  BUSY_TEXT,
  downloadRecord,
  FILE_FOR_FOLDER_TEXT,
  findBackedUpList,
  MAX_NEW_FOLDERS,
  MOUNTED_FOLDER_TEXT,
  newFolderBudget,
  NO_LIST_TEXT,
  NOT_SAVED_TEXT,
  NOT_THE_SAME_TEXT,
  NOT_THIS_WALLET_TEXT,
  NOT_WRITTEN_TEXT,
  NOT_YOUR_FOLDER_TEXT,
  notDownloadedText,
  OPENING_PRIVATE_TEXT,
  openPrivateSnapshot,
  OTHER_FILE_NOW_TEXT,
  OTHER_FILE_TEXT,
  OTHER_WALLET_TEXT,
  resetRestore,
  restoreAntFile,
  restoreEntries,
  restoreFile,
  type RestoreFileSystem,
  restoreRecord,
  restoreSnapshot,
  TOO_MANY_FOLDERS_TEXT,
} from "utils/apps/restoreList";
import {
  antSourceOf,
  type UploadedFile,
  uploadedFileOfSource,
} from "utils/apps/uploadedFile";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";


const WALLET = `0x${"ab".repeat(20)}`;
const LIST = "d".repeat(64);
const DESKTOP = "/Users/Public/Desktop";
const PROJECTS = "/Users/Public/Documents/Projects";
const PHOTO_BYTES = Buffer.from("the photo's bytes");
const KEYS = {
  listKey: {} as CryptoKey,
  ownerSeed: new Uint8Array(32),
  pointerAddress: "c".repeat(64),
  wallet: WALLET,
} as ListKeys;

const hashOf = (bytes: Buffer): string =>
  bytesToHex(blake3(new Uint8Array(bytes)));

type PublicRecord = Extract<SyncRecord, { address: string }>;
type PrivateRecord = Extract<SyncRecord, { dataMap: string }>;
type RecordChanges = Partial<Omit<SyncRecord, "address" | "dataMap">>;

const fileOf = (
  path: string,
  bytes: Buffer
): Omit<PublicRecord, "address" | "dataMap"> => ({
  blake3: hashOf(bytes),
  contentType: "image/jpeg",
  mtimeMs: 1_750_000_000_000,
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  size: bytes.length,
  uploadedAt: 1_755_000_000_000,
});

const recordOf = (
  path: string,
  bytes: Buffer,
  changes: RecordChanges = {}
): PublicRecord => ({
  address: hashOf(Buffer.concat([Buffer.from("address of "), bytes])),
  ...fileOf(path, bytes),
  ...changes,
});

const dataMapOf = (bytes: Buffer): string =>
  Buffer.from(
    encodeDataMap({
      chunks: Uint8Array.from([
        ...blake3(
          new Uint8Array(Buffer.concat([Buffer.from("sealed "), bytes]))
        ),
        ...blake3(new Uint8Array(bytes)),
        ...new Uint8Array(4),
      ]),
      kind: "embedded",
    })
  ).toString("base64");

const privateRecordOf = (
  path: string,
  bytes: Buffer,
  changes: RecordChanges = {}
): PrivateRecord => ({
  dataMap: dataMapOf(bytes),
  ...fileOf(path, bytes),
  ...changes,
});

const PHOTO = recordOf(`${DESKTOP}/photo.jpg`, PHOTO_BYTES);
const SECRET_BYTES = Buffer.from("the secret's bytes");
const SECRET = privateRecordOf(`${DESKTOP}/secret.pdf`, SECRET_BYTES, {
  contentType: "application/pdf",
});

const KEY_BYTES = Buffer.from(
  encodeManifest({
    entries: [
      { path: "notes.txt", size: SECRET.size, source: antSourceOf(SECRET) },
    ],
  })
);
const KEY: KeptAntFile = {
  bytes: Uint8Array.from(KEY_BYTES),
  path: `${DESKTOP}/notes.txt.ant`,
};
const OTHER_KEY: KeptAntFile = {
  bytes: encodeManifest({
    entries: [
      {
        path: "other.pdf",
        size: 3,
        source: { chunks: new Uint8Array(68).fill(5), kind: "embedded" },
      },
    ],
  }),
  path: `${DESKTOP}/other.pdf.ant`,
};

const mockState = {
  backedUp: undefined as BackUpList.BackedUpList | null | undefined,
  user: WALLET,
};
const mockFiles = new Map<string, { bytes: Buffer; mtimeMs: number }>();
const mockFolders = new Set<string>();
const mockClock = { now: 1_760_000_000_000 };
const mockEvents: string[] = [];
const mockConnectWallet = jest.fn(() => {
  mockState.user = WALLET;

  return Promise.resolve(WALLET);
});
const mockDerive = jest.fn(() => Promise.resolve(KEYS));
const mockRead = jest.fn(
  (_keys: unknown, _options?: { notFound?: string; signal?: AbortSignal }) =>
    mockState.backedUp === undefined
      ? Promise.reject(new Error("Not found on the Autonomi network"))
      : Promise.resolve(mockState.backedUp)
);
const mockUpdateFolder = jest.fn(
  (_folder: string, _newFile?: string, _oldFile?: string) => Promise.resolve()
);
const mockDownload = jest.fn(
  (
    _file: AutonomiSource.AutonomiFileRef,
    _options?: AutonomiSource.AutonomiDownloadOptions
  ) => Promise.resolve(Uint8Array.from(PHOTO_BYTES))
);

jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
  getCurrentUser: () => mockState.user,
}));
jest.mock<Partial<typeof ListKey>>("utils/apps/listKey", () => ({
  ...jest.requireActual<typeof ListKey>("utils/apps/listKey"),
  deriveListKeys: () => mockDerive(),
}));
const mockOpenPayload = jest.fn(
  (_bytes: Uint8Array, _key: CryptoKey): Promise<ListPayload> =>
    Promise.reject(new Error("not set"))
);

jest.mock<Partial<typeof ListBackup>>("utils/apps/listBackup", () => ({
  ...jest.requireActual<typeof ListBackup>("utils/apps/listBackup"),
  openListPayload: (bytes, key) => mockOpenPayload(bytes, key),
}));
jest.mock<Partial<typeof BackUpList>>("utils/apps/backUpList", () => ({
  ...jest.requireActual<typeof BackUpList>("utils/apps/backUpList"),
  readBackedUpList: (keys, options) => mockRead(keys, options),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (file, options) => mockDownload(file, options),
}));

const fs: RestoreFileSystem = {
  deletePath: (path) => {
    mockEvents.push(`delete ${path}`);

    return Promise.resolve(mockFiles.delete(path));
  },
  exists: (path) =>
    Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
  mkdirRecursive: (path) => {
    for (let folder = path; folder !== "/"; folder = dirname(folder)) {
      mockFolders.add(folder);
    }

    mockEvents.push(`mkdir ${path}`);

    return Promise.resolve();
  },
  readFile: (path) =>
    mockFiles.has(path)
      ? Promise.resolve(mockFiles.get(path)?.bytes ?? Buffer.from(""))
      : Promise.reject(new Error("ENOENT")),
  stat: (path) => {
    const file = mockFiles.get(path);
    const folder = mockFolders.has(path);

    return Promise.resolve({
      isFile: () => Boolean(file),
      mtimeMs: file?.mtimeMs ?? 0,
      size: file ? file.bytes.length : folder ? 0 : -1,
    });
  },
  updateFolder: (folder, newFile, oldFile) =>
    mockUpdateFolder(folder, newFile, oldFile),
  writeFile: (path, data, overwrite) => {
    if (mockFiles.has(dirname(path))) {
      return Promise.reject(new Error("ENOTDIR: not a directory"));
    }
    if (mockFiles.has(path) && !overwrite) return Promise.resolve(false);

    mockClock.now += 1000;
    mockEvents.push(
      `write ${path} (record: ${syncRecordOf(path) ? "yes" : "no"})`
    );
    mockFiles.set(path, {
      bytes: Buffer.from(data),
      mtimeMs: mockClock.now,
    });

    return Promise.resolve(true);
  },
};

const putFile = (path: string, bytes: Buffer): void => {
  mockClock.now += 1000;
  mockFiles.set(path, { bytes, mtimeMs: mockClock.now });
  mockFolders.add(dirname(path));
};

const ANOTHER = Buffer.from("another photo");

const fileComesMeanwhile = (bytes: Buffer): void => {
  mockDownload.mockImplementationOnce(() => {
    putFile(PHOTO.path, bytes);

    return Promise.resolve(Uint8Array.from(PHOTO_BYTES));
  });
};

const beatenTo = (bytes: Buffer): RestoreFileSystem => ({
  ...fs,
  writeFile: (path, data, overwrite) => {
    if (path !== PHOTO.path || mockFiles.has(path)) {
      return fs.writeFile(path, data, overwrite);
    }

    putFile(path, bytes);

    return Promise.reject(new Error("EEXIST: file already exists"));
  },
});

const noting = (overwrites: boolean[]): RestoreFileSystem => ({
  ...fs,
  writeFile: (path, data, overwrite) => {
    overwrites.push(Boolean(overwrite));

    return fs.writeFile(path, data, overwrite);
  },
});

const antDiskFull: RestoreFileSystem = {
  ...fs,
  writeFile: (path, data, overwrite) =>
    path.endsWith(".ant")
      ? Promise.reject(new Error("Quota exceeded"))
      : fs.writeFile(path, data, overwrite),
};

const fullDisk: RestoreFileSystem = {
  ...fs,
  writeFile: (path, data, overwrite) =>
    path === PHOTO.path
      ? Promise.reject(new Error("Quota exceeded"))
      : fs.writeFile(path, data, overwrite),
};

const haveFolders = (): void => {
  ["/Users", "/Users/Public", "/Users/Public/Documents"].forEach((folder) =>
    mockFolders.add(folder)
  );
};

const antAddress = (path: string): string | undefined => {
  const file = mockFiles.get(path);

  return file ? publicAddressOf(decodeManifest(file.bytes)) : undefined;
};

const antUploadOf = (path: string): undefined | UploadedFile => {
  const file = mockFiles.get(path);
  const source = file ? singleSourceOf(decodeManifest(file.bytes)) : undefined;

  return source ? uploadedFileOfSource(source) : undefined;
};

const SEALED_LIST = Uint8Array.from([0x41, 0x4f, 0x53, 0x4c, 1, 2, 3]);

const payloadOf = (wallet: string): ListPayload => ({
  autonomiFiles: [KEY],
  manifest: { entries: [] },
  records: [PHOTO],
  savedAt: 1_758_000_000_000,
  wallet,
});

describe("bringing the file list back", () => {
  beforeEach(() => {
    resetRestore();
    resetSyncRecords();
    mockFiles.clear();
    mockFolders.clear();
    mockEvents.length = 0;
    mockState.backedUp = {
      listAddress: LIST,
      payload: {
        manifest: { entries: [] },
        records: [PHOTO],
        savedAt: 1_758_000_000_000,
        wallet: WALLET,
      },
    };
    mockState.user = WALLET;
    [
      mockConnectWallet,
      mockDerive,
      mockRead,
      mockDownload,
      mockUpdateFolder,
    ].forEach((mock) => mock.mockClear());

    const records = new Map<string, string>();

    setSyncStorage({
      exists: (path) => Promise.resolve(records.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        records.has(path)
          ? Promise.resolve(Buffer.from(records.get(path) ?? ""))
          : Promise.reject(new Error("ENOENT")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        records.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    mockFolders.add(DESKTOP);
  });

  describe("opening a private snapshot loaded by its address", () => {
    const SEALED = Uint8Array.from([0x41, 0x4f, 0x53, 0x4c, 1, 2, 3]);
    const GIVEN = "9".repeat(64);

    beforeEach(() => mockOpenPayload.mockClear());

    it("opens it with the wallet's key, a wallet connected first, the list at the address given", async () => {
      const said: string[] = [];

      mockState.user = "";
      mockOpenPayload.mockResolvedValueOnce(payloadOf(WALLET));

      await expect(
        openPrivateSnapshot(GIVEN, SEALED, (text) => said.push(text))
      ).resolves.toStrictEqual({
        list: {
          autonomiFiles: [KEY],
          listAddress: GIVEN,
          records: [PHOTO],
          savedAt: 1_758_000_000_000,
          wallet: WALLET,
        },
        status: "found",
      });
      expect([
        mockConnectWallet.mock.calls.length,
        mockDerive.mock.calls.length,
        mockOpenPayload.mock.calls[0][0],
        said[0],
      ]).toStrictEqual([1, 1, SEALED, OPENING_PRIVATE_TEXT]);
    });

    it("says one the wallet's key does not open was saved with another wallet", async () => {
      mockOpenPayload.mockRejectedValueOnce(
        Object.assign(new Error("another key"), {
          name: LIST_PAYLOAD_ERROR_NAME,
          reason: "key",
        })
      );

      await expect(openPrivateSnapshot(GIVEN, SEALED)).resolves.toStrictEqual({
        status: "failed",
        text: NOT_THIS_WALLET_TEXT,
      });
    });

    it("refuses one whose own wallet is another's, and asks nothing under Connections set to none", async () => {
      mockOpenPayload.mockResolvedValueOnce(payloadOf(`0x${"cd".repeat(20)}`));

      const other = await openPrivateSnapshot(GIVEN, SEALED);

      loadSettings({ connections: "none" });

      try {
        const off = await openPrivateSnapshot(GIVEN, SEALED);

        expect([other, off]).toStrictEqual([
          { status: "failed", text: OTHER_WALLET_TEXT },
          { status: "failed", text: AUTONOMI_OFF_TEXT },
        ]);
        expect(mockOpenPayload).toHaveBeenCalledTimes(1);
      } finally {
        resetSettings();
      }
    });
  });

  describe("finding the list", () => {
    it("connects a wallet first when none is, makes the keys, and reads the list, a missing one an error", async () => {
      mockState.user = "";

      await findBackedUpList();

      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
      expect(mockDerive).toHaveBeenCalledTimes(1);
      expect(mockRead.mock.calls[0][1]).toMatchObject({ notFound: "fail" });
    });

    it("asks nothing of the wallet or the network under Connections set to none, saying why", async () => {
      mockState.user = "";
      loadSettings({ connections: "none" });

      try {
        await expect(findBackedUpList()).resolves.toStrictEqual({
          status: "failed",
          text: AUTONOMI_OFF_TEXT,
        });
        expect(mockConnectWallet).not.toHaveBeenCalled();
        expect(mockDerive).not.toHaveBeenCalled();
        expect(mockRead).not.toHaveBeenCalled();
      } finally {
        resetSettings();
      }
    });

    it("keeps the list found for the window", async () => {
      const end = await findBackedUpList();

      expect(end.status).toBe("found");
      expect(restoreSnapshot().list).toStrictEqual({
        listAddress: LIST,
        records: [PHOTO],
        savedAt: 1_758_000_000_000,
        wallet: WALLET,
      });
    });

    it("says there is none when the wallet has no pointer", async () => {
      // eslint-disable-next-line unicorn/no-null -- the read's answer for no pointer
      mockState.backedUp = null;

      await expect(findBackedUpList()).resolves.toStrictEqual({
        status: "none",
        text: NO_LIST_TEXT,
      });
      expect(restoreSnapshot().list).toBeUndefined();
    });

    it("says why the list could not be read, and refuses another wallet's", async () => {
      mockState.backedUp = undefined;

      const unread = await findBackedUpList();

      mockState.backedUp = {
        listAddress: LIST,
        payload: {
          manifest: { entries: [] },
          records: [],
          savedAt: 1,
          wallet: `0x${"cd".repeat(20)}`,
        },
      };

      const other = await findBackedUpList();

      expect(unread).toStrictEqual({
        status: "failed",
        text: "The list backed up with this wallet could not be read: Not found on the Autonomi network.",
      });
      expect(other).toStrictEqual({
        status: "failed",
        text: OTHER_WALLET_TEXT,
      });
      expect(restoreSnapshot().list).toBeUndefined();
    });

    it("keeps the snapshot's Autonomi files with the list found, only when it has some", async () => {
      const found = {
        listAddress: LIST,
        payload: {
          autonomiFiles: [KEY],
          manifest: { entries: [] },
          records: [PHOTO],
          savedAt: 1_758_000_000_000,
          wallet: WALLET,
        },
      };

      mockState.backedUp = found;
      await findBackedUpList();

      const withKeys = restoreSnapshot().list;

      mockState.backedUp = {
        ...found,
        payload: { ...found.payload, autonomiFiles: [] },
      };
      await findBackedUpList();

      expect(withKeys?.autonomiFiles).toStrictEqual([KEY]);
      expect(restoreSnapshot().list).toStrictEqual({
        listAddress: LIST,
        records: [PHOTO],
        savedAt: 1_758_000_000_000,
        wallet: WALLET,
      });
    });

    it("keeps the snapshot's apps and catalogs with the list found, and with one opened by its address, only when it has some", async () => {
      const app = {
        files: [],
        grants: { storage: true },
        id: "star-chart",
        name: "Star Chart",
        packHash: "a".repeat(64),
        publisher: "Sky Maps",
        source: "file" as const,
        storage: {},
        version: "1.0.0",
      };
      const catalog = { address: "c".repeat(64), title: "Games" };

      mockState.backedUp = {
        listAddress: LIST,
        payload: {
          apps: [app],
          catalogs: [catalog],
          manifest: { entries: [] },
          records: [PHOTO],
          savedAt: 1_758_000_000_000,
          wallet: WALLET,
        },
      };
      await findBackedUpList();

      expect(restoreSnapshot().list).toMatchObject({
        apps: [app],
        catalogs: [catalog],
      });

      mockOpenPayload.mockResolvedValueOnce({
        ...payloadOf(WALLET),
        apps: [],
        catalogs: [catalog],
      });

      const opened = await openPrivateSnapshot("9".repeat(64), SEALED_LIST);

      expect(opened.status === "found" && opened.list).toStrictEqual({
        autonomiFiles: [KEY],
        catalogs: [catalog],
        listAddress: "9".repeat(64),
        records: [PHOTO],
        savedAt: 1_758_000_000_000,
        wallet: WALLET,
      });
    });

    it("is one look at a time", async () => {
      const first = findBackedUpList();

      await expect(findBackedUpList()).resolves.toStrictEqual({
        status: "busy",
        text: BUSY_TEXT,
      });
      await first;
      expect(mockDerive).toHaveBeenCalledTimes(1);
    });
  });

  describe("restoring an entry", () => {
    it("with nothing at its path: its record, and its Autonomi file in its folder", async () => {
      const entry = await restoreRecord(PHOTO, fs);

      expect(entry).toStrictEqual({
        antPath: `${DESKTOP}/photo.jpg.ant`,
        state: "restored",
      });
      expect(syncRecordOf(PHOTO.path)).toStrictEqual(PHOTO);
      expect(antAddress(`${DESKTOP}/photo.jpg.ant`)).toBe(PHOTO.address);
      expect(mockFiles.has(PHOTO.path)).toBe(false);
    });

    it("makes its folder when it is not there", async () => {
      const report = recordOf(`${PROJECTS}/report.pdf`, Buffer.from("report"));

      await restoreRecord(report, fs);

      expect(mockEvents).toContain(`mkdir ${PROJECTS}`);
      expect(antAddress(`${PROJECTS}/report.pdf.ant`)).toBe(report.address);
    });

    it("tells the folder above each folder it makes of the new one, from the top", async () => {
      haveFolders();

      const deep = recordOf(`${PROJECTS}/2025/q4/report.pdf`, PHOTO_BYTES);

      await restoreRecord(deep, fs);

      expect(mockUpdateFolder.mock.calls).toStrictEqual([
        ["/Users/Public/Documents", "Projects", undefined],
        [PROJECTS, "2025", undefined],
        [`${PROJECTS}/2025`, "q4", undefined],
        [`${PROJECTS}/2025/q4`, "report.pdf.ant", undefined],
      ]);
    });

    it("tells of no folder the OS did not make", async () => {
      haveFolders();

      const report = recordOf(`${PROJECTS}/report.pdf`, PHOTO_BYTES);

      await restoreRecord(report, {
        ...fs,
        mkdirRecursive: () => Promise.resolve(),
      });

      expect(mockUpdateFolder.mock.calls).toStrictEqual([
        [PROJECTS, "report.pdf.ant", undefined],
      ]);
    });

    it("with the same file at its path: its record, with the file's time", async () => {
      putFile(PHOTO.path, PHOTO_BYTES);

      const entry = await restoreRecord(PHOTO, fs);

      expect(entry).toStrictEqual({ state: "here" });
      expect(syncRecordOf(PHOTO.path)).toStrictEqual({
        ...PHOTO,
        mtimeMs: mockFiles.get(PHOTO.path)?.mtimeMs,
      });
      expect(mockFiles.has(`${DESKTOP}/photo.jpg.ant`)).toBe(false);
    });

    it("with another file at its path: its Autonomi file beside it, no record, the file untouched", async () => {
      const other = Buffer.from("another photo");

      putFile(PHOTO.path, other);

      const entry = await restoreRecord(PHOTO, fs);

      expect(entry).toStrictEqual({
        antPath: `${DESKTOP}/photo.jpg.ant`,
        state: "beside",
      });
      expect(syncRecordOf(PHOTO.path)).toBeUndefined();
      expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(other);
    });

    it("tells another file of the same size by its bytes", async () => {
      putFile(PHOTO.path, Buffer.alloc(PHOTO_BYTES.length, 0x61));

      const entry = await restoreRecord(PHOTO, fs);

      expect(entry.state).toBe("beside");
      expect(syncRecordOf(PHOTO.path)).toBeUndefined();
    });

    it("with a file named as its folder: says so, makes nothing, and keeps no record", async () => {
      const notes = recordOf(`${DESKTOP}/notes/todo.txt`, Buffer.from("to do"));

      putFile(`${DESKTOP}/notes`, Buffer.from("a file named notes"));

      const entry = await restoreRecord(notes, fs);

      expect(entry).toStrictEqual({
        state: "failed",
        text: FILE_FOR_FOLDER_TEXT(`${DESKTOP}/notes`),
      });
      expect(syncRecordOf(notes.path)).toBeUndefined();
      expect(mockEvents).toStrictEqual([]);
    });

    it("whose Autonomi file cannot be saved (a full disk): no record, and says so", async () => {
      const entry = await restoreRecord(PHOTO, antDiskFull);

      expect(entry).toStrictEqual({ state: "failed", text: NOT_SAVED_TEXT });
      expect(syncRecordOf(PHOTO.path)).toBeUndefined();
      expect(mockFiles.has(`${DESKTOP}/photo.jpg.ant`)).toBe(false);
    });

    it("restored already, keeps its record when another Autonomi file of it cannot be saved", async () => {
      await restoreRecord(PHOTO, fs);

      const entry = await restoreRecord(PHOTO, antDiskFull);

      expect(entry).toStrictEqual({ state: "failed", text: NOT_SAVED_TEXT });
      expect(syncRecordOf(PHOTO.path)).toStrictEqual(PHOTO);
    });

    it("restores a private file as an Autonomi file holding its DataMap: one Embedded entry, named by the file's name", async () => {
      const antPath = `${DESKTOP}/secret.pdf.ant`;
      const entry = await restoreRecord(SECRET, fs);
      const manifest = decodeManifest(
        mockFiles.get(antPath)?.bytes ?? Buffer.alloc(0)
      );

      expect(entry).toStrictEqual({ antPath, state: "restored" });
      expect(syncRecordOf(SECRET.path)).toStrictEqual(SECRET);
      expect(
        manifest.entries.map(({ path, size, source }) => [
          path,
          size,
          source.kind,
        ])
      ).toStrictEqual([["secret.pdf", SECRET.size, "embedded"]]);
      expect(antUploadOf(antPath)).toStrictEqual({ dataMap: SECRET.dataMap });
    });

    it("keeps no record of a private file whose Autonomi file cannot be saved", async () => {
      const entry = await restoreRecord(SECRET, antDiskFull);

      expect(entry).toStrictEqual({ state: "failed", text: NOT_SAVED_TEXT });
      expect(syncRecordOf(SECRET.path)).toBeUndefined();
    });

    it("takes back the record of a private file uploaded again, which the record of its earlier upload does not hold", async () => {
      const earlier = privateRecordOf(
        SECRET.path,
        Buffer.from("the earlier secret")
      );

      await restoreRecord(earlier, fs);

      const entry = await restoreRecord(SECRET, antDiskFull);

      expect(entry).toStrictEqual({ state: "failed", text: NOT_SAVED_TEXT });
      expect(syncRecordOf(SECRET.path)).toBeUndefined();
    });

    it("never over an Autonomi file there: under a numbered name", async () => {
      const there = Buffer.from(
        encodeManifest(singleFileManifest("photo.jpg", 3, "e".repeat(64)))
      );

      putFile(`${DESKTOP}/photo.jpg.ant`, there);

      const entry = await restoreRecord(PHOTO, fs);

      expect(entry).toStrictEqual({
        antPath: `${DESKTOP}/photo (1).jpg.ant`,
        state: "restored",
      });
      expect(mockFiles.get(`${DESKTOP}/photo.jpg.ant`)?.bytes).toStrictEqual(
        there
      );
    });
  });

  describe("the places an entry may go", () => {
    it.each([
      [
        "the Start Menu",
        "/Users/Public/Start Menu/Bank.url",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "an entry of the Start Menu's Other Apps",
        "/Users/Public/Start Menu/Other Apps/Bank.url",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "a file in the Start Menu's Other Apps",
        "/Users/Public/Start Menu/Other Apps/notes.txt",
        NOT_YOUR_FOLDER_TEXT,
      ],
      ["folder settings", `${DESKTOP}/desktop.ini`, NOT_YOUR_FOLDER_TEXT],
      ["an app's own data", "/AppData/notes/data.json", NOT_YOUR_FOLDER_TEXT],
      [
        "the OS's uploads history",
        "/Users/Public/Documents/Autonomi uploads.json",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the OS's sync records",
        "/Users/Public/Documents/Autonomi sync.json",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the OS's icons",
        "/Users/Public/Icons/Cache/a.txt.cache",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the session, outside the user's folders",
        "/session.json",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "a place outside the user's folders",
        "/System/Icons/new.webp",
        NOT_YOUR_FOLDER_TEXT,
      ],
      ["a shortcut", `${DESKTOP}/Bank.url`, ACTIVE_NAME_TEXT],
      ["a launcher", `${DESKTOP}/run.desktop`, ACTIVE_NAME_TEXT],
      ["an Autonomi file", `${DESKTOP}/other.jpg.ant`, ACTIVE_NAME_TEXT],
      [
        "a file of an archive opened as a folder",
        `${DESKTOP}/photos.zip/a.jpg`,
        MOUNTED_FOLDER_TEXT,
      ],
    ])(
      "is not %s: nothing written, no folder made, no record",
      async (_label, path, why) => {
        const entry = await restoreRecord(recordOf(path, PHOTO_BYTES), fs);

        expect(entry).toStrictEqual({ state: "failed", text: why });
        expect(mockEvents).toStrictEqual([]);
        expect(syncRecordOf(path)).toBeUndefined();
      }
    );

    it("is not a folder mapped in from the computer", async () => {
      const mapped = `${DESKTOP}/Mapped/notes.txt`;
      const entry = await restoreRecord(recordOf(mapped, PHOTO_BYTES), {
        ...fs,
        rootFs: {
          mntMap: { [`${DESKTOP}/Mapped`]: {} },
        } as unknown as RestoreFileSystem["rootFs"],
      });

      expect(entry).toStrictEqual({
        state: "failed",
        text: MOUNTED_FOLDER_TEXT,
      });
      expect(mockEvents).toStrictEqual([]);
    });

    it("is downloaded to no such place either, nothing asked of the network", async () => {
      const entry = await downloadRecord(
        recordOf("/Users/Public/Start Menu/Bank.url", PHOTO_BYTES),
        fs
      );

      expect(entry).toStrictEqual({
        state: "failed",
        text: NOT_YOUR_FOLDER_TEXT,
      });
      expect(mockDownload).not.toHaveBeenCalled();
      expect(mockEvents).toStrictEqual([]);
    });

    it("takes no more new folders than the restore has left: none made, no record", async () => {
      haveFolders();

      const deep = recordOf(`${PROJECTS}/2025/q4/report.pdf`, PHOTO_BYTES);
      const budget = newFolderBudget(2);
      const entry = await restoreRecord(deep, fs, { budget });

      expect(entry).toStrictEqual({
        state: "failed",
        text: TOO_MANY_FOLDERS_TEXT,
      });
      expect(mockEvents).toStrictEqual([]);
      expect(syncRecordOf(deep.path)).toBeUndefined();
      expect(budget.left()).toBe(2);
    });

    it("counts the folders it makes against the restore's", async () => {
      haveFolders();

      const deep = recordOf(`${PROJECTS}/2025/q4/report.pdf`, PHOTO_BYTES);
      const budget = newFolderBudget(3);
      const entry = await restoreRecord(deep, fs, { budget });

      expect(entry).toMatchObject({ state: "restored" });
      expect(budget.left()).toBe(0);
    });
  });

  describe("restoring an Autonomi file the snapshot keeps", () => {
    it("with nothing at its path: written there as it was, its folder told, never over anything, and no record", async () => {
      const overwrites: boolean[] = [];
      const entry = await restoreAntFile(KEY, noting(overwrites));

      expect(entry).toStrictEqual({ antPath: KEY.path, state: "restored" });
      expect(mockFiles.get(KEY.path)?.bytes).toStrictEqual(KEY_BYTES);
      expect(overwrites).toStrictEqual([false]);
      expect(mockUpdateFolder.mock.calls).toStrictEqual([
        [DESKTOP, "notes.txt.ant", undefined],
      ]);
      expect(mockEvents).toStrictEqual([`write ${KEY.path} (record: no)`]);
    });

    it("makes its folder when it is not there, out of the restore's new folders", async () => {
      haveFolders();

      const deep = { ...KEY, path: `${PROJECTS}/2025/notes.txt.ant` };
      const budget = newFolderBudget(2);
      const entry = await restoreAntFile(deep, fs, { budget });

      expect(entry).toStrictEqual({ antPath: deep.path, state: "restored" });
      expect(mockEvents).toStrictEqual([
        `mkdir ${PROJECTS}/2025`,
        `write ${deep.path} (record: no)`,
      ]);
      expect(budget.left()).toBe(0);
    });

    it("takes no more new folders than the restore has left: nothing made or written", async () => {
      haveFolders();

      const budget = newFolderBudget(1);
      const entry = await restoreAntFile(
        { ...KEY, path: `${PROJECTS}/2025/notes.txt.ant` },
        fs,
        { budget }
      );

      expect(entry).toStrictEqual({
        state: "failed",
        text: TOO_MANY_FOLDERS_TEXT,
      });
      expect(mockEvents).toStrictEqual([]);
      expect(budget.left()).toBe(1);
    });

    it("with a file named as its folder: says so, and writes nothing", async () => {
      putFile(`${DESKTOP}/notes`, Buffer.from("a file named notes"));

      const entry = await restoreAntFile(
        { ...KEY, path: `${DESKTOP}/notes/notes.txt.ant` },
        fs
      );

      expect(entry).toStrictEqual({
        state: "failed",
        text: FILE_FOR_FOLDER_TEXT(`${DESKTOP}/notes`),
      });
      expect(mockEvents).toStrictEqual([]);
    });

    it("with the same bytes at its path: here already, nothing written", async () => {
      putFile(KEY.path, KEY_BYTES);

      const entry = await restoreAntFile(KEY, fs);

      expect(entry).toStrictEqual({ state: "here" });
      expect(mockEvents).toStrictEqual([]);
      expect(mockUpdateFolder).not.toHaveBeenCalled();
    });

    it("with another file at its path: saved beside it under the next free name, as the OS numbers a copy, nothing written over", async () => {
      const other = Buffer.from("another file");
      const overwrites: boolean[] = [];

      putFile(KEY.path, other);
      putFile(`${DESKTOP}/notes (1).txt.ant`, other);

      const entry = await restoreAntFile(KEY, noting(overwrites));

      expect(entry).toStrictEqual({
        antPath: `${DESKTOP}/notes (2).txt.ant`,
        state: "beside",
      });
      expect(
        mockFiles.get(`${DESKTOP}/notes (2).txt.ant`)?.bytes
      ).toStrictEqual(KEY_BYTES);
      expect([
        mockFiles.get(KEY.path)?.bytes,
        mockFiles.get(`${DESKTOP}/notes (1).txt.ant`)?.bytes,
      ]).toStrictEqual([other, other]);
      expect(overwrites).toStrictEqual([false]);
      expect(mockUpdateFolder.mock.calls).toStrictEqual([
        [DESKTOP, "notes (2).txt.ant", undefined],
      ]);
    });

    it("with a folder at its path: saved beside it", async () => {
      mockFolders.add(KEY.path);

      const entry = await restoreAntFile(KEY, fs);

      expect(entry).toStrictEqual({
        antPath: `${DESKTOP}/notes (1).txt.ant`,
        state: "beside",
      });
      expect(
        mockFiles.get(`${DESKTOP}/notes (1).txt.ant`)?.bytes
      ).toStrictEqual(KEY_BYTES);
    });

    it("named .ANT, with another file at its path: saved beside it numbered as the OS numbers a copy of it", async () => {
      const upper = { ...KEY, path: `${DESKTOP}/KEY.ANT` };

      putFile(upper.path, Buffer.from("another file"));

      await expect(restoreAntFile(upper, fs)).resolves.toStrictEqual({
        antPath: `${DESKTOP}/KEY (1).ANT`,
        state: "beside",
      });
    });

    it("says so when the OS writes nothing, there or beside another file, and tells no folder", async () => {
      const unwritten: RestoreFileSystem = {
        ...fs,
        writeFile: () => Promise.resolve(false),
      };
      const there = await restoreAntFile(KEY, unwritten);

      putFile(KEY.path, Buffer.from("another file"));

      const beside = await restoreAntFile(KEY, unwritten);

      expect([there, beside]).toStrictEqual([
        { state: "failed", text: NOT_WRITTEN_TEXT },
        { state: "failed", text: NOT_WRITTEN_TEXT },
      ]);
      expect(mockUpdateFolder).not.toHaveBeenCalled();
    });

    it("says why when the write fails", async () => {
      await expect(
        restoreAntFile(KEY, {
          ...fs,
          writeFile: () => Promise.reject(new Error("Quota exceeded")),
        })
      ).resolves.toStrictEqual({ state: "failed", text: "Quota exceeded." });
    });
  });

  describe("the places an Autonomi file the snapshot keeps may go", () => {
    it.each([
      ["a folder of the user's", `${DESKTOP}/notes.txt.ant`, undefined],
      [
        "one deep in them, named in capitals",
        `${PROJECTS}/a/b/KEY.ANT`,
        undefined,
      ],
      ["outside the user's folders", "/notes.ant", NOT_YOUR_FOLDER_TEXT],
      ["among the OS's files", "/System/notes.ant", NOT_YOUR_FOLDER_TEXT],
      ["beside the user's folders", "/Users/Public.ant", NOT_YOUR_FOLDER_TEXT],
      [
        "out of them by ..",
        `${DESKTOP}/../../../System/notes.ant`,
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "a path that is not the OS's",
        "Users/Public/Desktop/notes.ant",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "a file that is not an Autonomi file",
        `${DESKTOP}/notes.txt`,
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the Start Menu",
        "/Users/Public/Start Menu/notes.ant",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the OS's data in the user's folders",
        "/Users/Public/AppData/Ant/notes.ant",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the icons the OS draws",
        "/Users/Public/Icons/Cache/notes.ant",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "the search index",
        "/Users/Public/Documents/.index/notes.ant",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "AutoTube's own data",
        "/Users/Public/Videos/.autotube/notes.ant",
        NOT_YOUR_FOLDER_TEXT,
      ],
      [
        "an archive opened as a folder",
        `${DESKTOP}/photos.zip/notes.ant`,
        MOUNTED_FOLDER_TEXT,
      ],
    ])("may be %s (%s)", (_label, path, why) => {
      expect(antFileProblem(path)).toBe(why);
    });

    it("is not a folder mapped in from the computer", () => {
      expect(
        antFileProblem(`${DESKTOP}/Mapped/notes.ant`, {
          mntMap: { [`${DESKTOP}/Mapped`]: {} },
        } as unknown as RestoreFileSystem["rootFs"])
      ).toBe(MOUNTED_FOLDER_TEXT);
    });

    it("is the only place one is restored to: elsewhere nothing is written, no folder made", async () => {
      const entries = await Promise.all(
        [
          "/Users/Public/Start Menu/notes.ant",
          `${DESKTOP}/photos.zip/notes.ant`,
          `${DESKTOP}/notes.txt`,
        ].map((path) => restoreAntFile({ ...KEY, path }, fs))
      );

      expect(entries).toStrictEqual([
        { state: "failed", text: NOT_YOUR_FOLDER_TEXT },
        { state: "failed", text: MOUNTED_FOLDER_TEXT },
        { state: "failed", text: NOT_YOUR_FOLDER_TEXT },
      ]);
      expect(mockEvents).toStrictEqual([]);
      expect(mockUpdateFolder).not.toHaveBeenCalled();
    });
  });

  describe("restoring the entries chosen", () => {
    it("restores them one after another, saying each, and stops between them once called off", async () => {
      const controller = new AbortController();
      const report = recordOf(`${DESKTOP}/report.pdf`, Buffer.from("report"));
      const rows: [string, string][] = [];
      const done = await restoreEntries([PHOTO, report], fs, {
        onRow: (path, row) => {
          rows.push([path, row.state]);
          if (row.state !== "restoring") controller.abort();
        },
        signal: controller.signal,
      });

      expect(done).toHaveLength(1);
      expect(rows).toStrictEqual([
        [PHOTO.path, "restoring"],
        [PHOTO.path, "restored"],
      ]);
      expect(syncRecordOf(report.path)).toBeUndefined();
    });

    it("restores the Autonomi files chosen after the files, saying each", async () => {
      const rows: [string, string][] = [];
      const done = await restoreEntries([PHOTO], fs, {
        antFiles: [KEY, OTHER_KEY],
        onRow: (path, row) => {
          rows.push([path, row.state]);
        },
      });

      expect(done).toStrictEqual([
        { state: "restored" },
        { antPath: KEY.path, state: "restored" },
        { antPath: OTHER_KEY.path, state: "restored" },
      ]);
      expect(rows).toStrictEqual([
        [PHOTO.path, "restoring"],
        [PHOTO.path, "restored"],
        [KEY.path, "restoring"],
        [KEY.path, "restored"],
        [OTHER_KEY.path, "restoring"],
        [OTHER_KEY.path, "restored"],
      ]);
      expect(mockFiles.get(KEY.path)?.bytes).toStrictEqual(KEY_BYTES);
    });

    it("tells of the Autonomi files apart where it is asked to: a file and an Autonomi file may be at one path", async () => {
      const rows: string[] = [];
      const antRows: string[] = [];

      await restoreEntries([PHOTO], fs, {
        antFiles: [KEY],
        onAntRow: (path, row) => {
          antRows.push(`${path} ${row.state}`);
        },
        onRow: (path, row) => {
          rows.push(`${path} ${row.state}`);
        },
      });

      expect([rows, antRows]).toStrictEqual([
        [`${PHOTO.path} restoring`, `${PHOTO.path} restored`],
        [`${KEY.path} restoring`, `${KEY.path} restored`],
      ]);
    });

    it("stops before the Autonomi files too once called off", async () => {
      const controller = new AbortController();
      const done = await restoreEntries([PHOTO], fs, {
        antFiles: [KEY],
        onRow: (_path, row) => {
          if (row.state !== "restoring") controller.abort();
        },
        signal: controller.signal,
      });

      expect(done).toHaveLength(1);
      expect(mockFiles.has(KEY.path)).toBe(false);
    });

    it("makes the Autonomi files' folders out of the same restore's new folders as the files'", async () => {
      haveFolders();

      const deepest = recordOf(
        `/Users/Public/Documents/${"d/".repeat(MAX_NEW_FOLDERS)}deep.txt`,
        PHOTO_BYTES
      );
      const done = await restoreEntries([deepest], fs, {
        antFiles: [{ ...KEY, path: `${PROJECTS}/notes.txt.ant` }],
      });

      expect(done).toStrictEqual([
        { state: "restored" },
        { state: "failed", text: TOO_MANY_FOLDERS_TEXT },
      ]);
      expect(mockFiles.has(`${PROJECTS}/notes.txt.ant`)).toBe(false);
    });
  });

  describe("restoring an entry with its file, as Restore selected does", () => {
    it("downloads the file itself where nothing is at its path, saying the download's progress, its record written", async () => {
      const progress: unknown[] = [];

      mockDownload.mockImplementationOnce((_file, options) => {
        options?.onProgress?.({ loaded: 8, phase: "downloading", total: 17 });

        return Promise.resolve(Uint8Array.from(PHOTO_BYTES));
      });

      const entry = await restoreFile(PHOTO, fs, {
        onProgress: (step) => progress.push(step),
      });

      expect(entry).toStrictEqual({ state: "restored" });
      expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(PHOTO_BYTES);
      expect(mockFiles.has(`${PHOTO.path}.ant`)).toBe(false);
      expect(syncRecordOf(PHOTO.path)).toMatchObject({
        address: PHOTO.address,
      });
      expect(progress).toStrictEqual([
        { loaded: 8, phase: "downloading", total: 17 },
      ]);
    });

    it("brings a file it cannot download back as an Autonomi file, saying why", async () => {
      mockDownload.mockRejectedValueOnce(
        new Error("Could not reach the Autonomi network")
      );

      const entry = await restoreFile(PHOTO, fs);

      expect(entry).toStrictEqual({
        antPath: `${PHOTO.path}.ant`,
        state: "restored",
        text: notDownloadedText("Could not reach the Autonomi network."),
      });
      expect(mockFiles.has(PHOTO.path)).toBe(false);
      expect(mockFiles.has(`${PHOTO.path}.ant`)).toBe(true);
    });

    it("does not stand in an Autonomi file for a download called off", async () => {
      const controller = new AbortController();

      controller.abort();
      mockDownload.mockRejectedValueOnce(
        Object.assign(new Error("cancelled"), { name: "AbortError" })
      );

      const entry = await restoreFile(PHOTO, fs, {
        signal: controller.signal,
      });

      expect(entry.state).toBe("failed");
      expect(mockFiles.has(`${PHOTO.path}.ant`)).toBe(false);
    });

    it("writes the record of the same file at its path, and puts its Autonomi file beside another file there, downloading nothing", async () => {
      mockFiles.set(PHOTO.path, { bytes: PHOTO_BYTES, mtimeMs: 5 });

      const same = await restoreFile(PHOTO, fs);

      mockFiles.set(PHOTO.path, {
        bytes: Buffer.from("another photo"),
        mtimeMs: 6,
      });

      const other = await restoreFile(PHOTO, fs);

      expect([same.state, other.state]).toStrictEqual(["here", "beside"]);
      expect(mockDownload).not.toHaveBeenCalled();
    });
  });

  describe("downloading an entry", () => {
    it("fetches its bytes to its path, its record written first, its Autonomi file deleted after", async () => {
      await restoreRecord(PHOTO, fs);
      mockEvents.length = 0;

      const entry = await downloadRecord(PHOTO, fs, {
        antPath: `${DESKTOP}/photo.jpg.ant`,
      });

      expect(entry).toStrictEqual({ state: "restored" });
      expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(PHOTO_BYTES);
      expect(mockEvents).toStrictEqual([
        `write ${PHOTO.path} (record: yes)`,
        `delete ${DESKTOP}/photo.jpg.ant`,
      ]);
      expect(syncRecordOf(PHOTO.path)?.mtimeMs).toBe(
        mockFiles.get(PHOTO.path)?.mtimeMs
      );
    });

    it("tells the folder of the file written, and of its Autonomi file gone", async () => {
      await restoreRecord(PHOTO, fs);
      mockUpdateFolder.mockClear();

      await downloadRecord(PHOTO, fs, {
        antPath: `${DESKTOP}/photo.jpg.ant`,
      });

      expect(mockUpdateFolder.mock.calls).toStrictEqual([
        [DESKTOP, "photo.jpg", undefined],
        [DESKTOP, undefined, "photo.jpg.ant"],
      ]);
    });

    it("with the same file there, downloads nothing and writes its record", async () => {
      putFile(PHOTO.path, PHOTO_BYTES);

      const entry = await downloadRecord(PHOTO, fs);

      expect(entry).toStrictEqual({ state: "restored" });
      expect(mockDownload).not.toHaveBeenCalled();
      expect(syncRecordOf(PHOTO.path)?.mtimeMs).toBe(
        mockFiles.get(PHOTO.path)?.mtimeMs
      );
    });

    it("takes the bytes from a copy already in the OS, at another path, and downloads nothing", async () => {
      const copy = { ...PHOTO, path: "/Users/Public/Pictures/photo.jpg" };

      putFile(copy.path, PHOTO_BYTES);
      await recordUploaded(copy);

      const entry = await downloadRecord(PHOTO, fs);

      expect(entry).toStrictEqual({ state: "restored" });
      expect(mockDownload).not.toHaveBeenCalled();
      expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(PHOTO_BYTES);
    });

    it("downloads when the copy the records name has changed since", async () => {
      const copy = { ...PHOTO, path: "/Users/Public/Pictures/photo.jpg" };

      putFile(copy.path, Buffer.from("something else entirely"));
      await recordUploaded(copy);
      await downloadRecord(PHOTO, fs);

      expect(mockDownload).toHaveBeenCalledTimes(1);
    });

    it("asks the network for no more than the file's size", async () => {
      await downloadRecord(PHOTO, fs);

      expect(mockDownload.mock.calls[0][0]).toBe(PHOTO.address);
      expect(mockDownload.mock.calls[0][1]?.maxBytes).toBe(PHOTO.size);
      expect(mockEvents).toStrictEqual([`write ${PHOTO.path} (record: yes)`]);
    });

    it("keeps an Autonomi file beside it of another address", async () => {
      const other = Buffer.from(
        encodeManifest(singleFileManifest("photo.jpg", 3, "e".repeat(64)))
      );

      putFile(`${DESKTOP}/photo.jpg.ant`, other);

      await downloadRecord(PHOTO, fs);

      expect(mockFiles.get(`${DESKTOP}/photo.jpg.ant`)?.bytes).toStrictEqual(
        other
      );
      expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(PHOTO_BYTES);
    });

    it("downloads a private file by its DataMap, and deletes its Autonomi file after", async () => {
      await restoreRecord(SECRET, fs);
      mockDownload.mockResolvedValueOnce(Uint8Array.from(SECRET_BYTES));

      const entry = await downloadRecord(SECRET, fs, {
        antPath: `${DESKTOP}/secret.pdf.ant`,
      });

      expect(entry).toStrictEqual({ state: "restored" });
      expect(mockDownload.mock.calls[0][0]).toStrictEqual({
        dataMap: Uint8Array.from(Buffer.from(SECRET.dataMap, "base64")),
      });
      expect(mockFiles.get(SECRET.path)?.bytes).toStrictEqual(SECRET_BYTES);
      expect(mockFiles.has(`${DESKTOP}/secret.pdf.ant`)).toBe(false);
    });

    it("keeps an Autonomi file beside it of another private file", async () => {
      const other = privateRecordOf(SECRET.path, Buffer.from("another secret"));
      const ant = Buffer.from(
        encodeManifest({
          entries: [
            {
              path: "secret.pdf",
              size: other.size,
              source: antSourceOf(other),
            },
          ],
        })
      );

      putFile(`${DESKTOP}/secret.pdf.ant`, ant);
      mockDownload.mockResolvedValueOnce(Uint8Array.from(SECRET_BYTES));

      await downloadRecord(SECRET, fs);

      expect(mockFiles.get(`${DESKTOP}/secret.pdf.ant`)?.bytes).toStrictEqual(
        ant
      );
      expect(mockFiles.get(SECRET.path)?.bytes).toStrictEqual(SECRET_BYTES);
    });

    it("downloads a private file whose only copy in the OS is another upload of its bytes, read by another DataMap", async () => {
      const copy = privateRecordOf(
        "/Users/Public/Pictures/secret.pdf",
        Buffer.from("another map"),
        { blake3: SECRET.blake3, size: SECRET.size }
      );

      putFile(copy.path, SECRET_BYTES);
      await recordUploaded(copy);
      mockDownload.mockResolvedValueOnce(Uint8Array.from(SECRET_BYTES));

      const entry = await downloadRecord(SECRET, fs);

      expect(entry).toStrictEqual({ state: "restored" });
      expect(mockDownload).toHaveBeenCalledTimes(1);
    });

    it("saves no bytes that are not the ones uploaded", async () => {
      mockDownload.mockResolvedValueOnce(Uint8Array.from(Buffer.from("other")));

      const entry = await downloadRecord(PHOTO, fs);

      expect(entry).toStrictEqual({ state: "failed", text: NOT_THE_SAME_TEXT });
      expect(mockFiles.has(PHOTO.path)).toBe(false);
      expect(syncRecordOf(PHOTO.path)).toBeUndefined();
    });

    it("says when a file named as its folder stands in the way, and keeps no record", async () => {
      const notes = recordOf(`${DESKTOP}/notes/photo.jpg`, PHOTO_BYTES);

      putFile(`${DESKTOP}/notes`, Buffer.from("a file named notes"));

      const entry = await downloadRecord(notes, fs);

      expect(entry).toStrictEqual({
        state: "failed",
        text: FILE_FOR_FOLDER_TEXT(`${DESKTOP}/notes`),
      });
      expect(syncRecordOf(notes.path)).toBeUndefined();
    });

    it("writes nothing over another file", async () => {
      putFile(PHOTO.path, Buffer.from("another photo"));

      const entry = await downloadRecord(PHOTO, fs);

      expect(entry).toStrictEqual({ state: "failed", text: OTHER_FILE_TEXT });
      expect(mockDownload).not.toHaveBeenCalled();
      expect(mockFiles.get(PHOTO.path)?.bytes.toString()).toBe("another photo");
    });

    describe("when the file is not written after all", () => {
      it("leaves a file that came to its path meanwhile as it is, never with the entry's record, and says so", async () => {
        const shown: (string | undefined)[] = [];
        const stop = subscribeSync(() =>
          shown.push(syncRecordOf(PHOTO.path)?.address)
        );

        fileComesMeanwhile(ANOTHER);

        const entry = await downloadRecord(PHOTO, fs);

        stop();
        expect(entry).toStrictEqual({
          state: "failed",
          text: OTHER_FILE_NOW_TEXT,
        });
        expect(syncRecordOf(PHOTO.path)).toBeUndefined();
        expect(shown).not.toContain(PHOTO.address);
        expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(ANOTHER);
      });

      it("takes the record of an entry restored before off a file that came to its path; its Autonomi file stays", async () => {
        await restoreRecord(PHOTO, fs);
        fileComesMeanwhile(ANOTHER);

        const entry = await downloadRecord(PHOTO, fs, {
          antPath: `${DESKTOP}/photo.jpg.ant`,
        });

        expect(entry).toStrictEqual({
          state: "failed",
          text: OTHER_FILE_NOW_TEXT,
        });
        expect(syncRecordOf(PHOTO.path)).toBeUndefined();
        expect(antAddress(`${DESKTOP}/photo.jpg.ant`)).toBe(PHOTO.address);
      });

      it("leaves the record another upload put at its path meanwhile", async () => {
        const moved = recordOf(PHOTO.path, ANOTHER);

        mockDownload.mockImplementationOnce(async () => {
          putFile(PHOTO.path, ANOTHER);
          await recordUploaded(moved);

          return Uint8Array.from(PHOTO_BYTES);
        });

        const entry = await downloadRecord(PHOTO, fs);

        expect(entry.state).toBe("failed");
        expect(syncRecordOf(PHOTO.path)).toStrictEqual(moved);
      });

      it("keeps it when the same file came to its path meanwhile", async () => {
        fileComesMeanwhile(PHOTO_BYTES);

        const entry = await downloadRecord(PHOTO, fs);

        expect(entry).toStrictEqual({ state: "restored" });
        expect(syncRecordOf(PHOTO.path)?.mtimeMs).toBe(
          mockFiles.get(PHOTO.path)?.mtimeMs
        );
      });

      it("says another file is there when one comes between its look and its write, and leaves it no record", async () => {
        const entry = await downloadRecord(PHOTO, beatenTo(ANOTHER));

        expect(entry).toStrictEqual({
          state: "failed",
          text: OTHER_FILE_NOW_TEXT,
        });
        expect(syncRecordOf(PHOTO.path)).toBeUndefined();
        expect(mockFiles.get(PHOTO.path)?.bytes).toStrictEqual(ANOTHER);
      });

      it("keeps its record when the same file comes between its look and its write", async () => {
        const entry = await downloadRecord(PHOTO, beatenTo(PHOTO_BYTES));

        expect(entry).toStrictEqual({ state: "restored" });
        expect(syncRecordOf(PHOTO.path)?.mtimeMs).toBe(
          mockFiles.get(PHOTO.path)?.mtimeMs
        );
      });

      it("takes back its record when the write fails, and says why", async () => {
        const entry = await downloadRecord(PHOTO, fullDisk);

        expect(entry).toStrictEqual({
          state: "failed",
          text: "Quota exceeded.",
        });
        expect(syncRecordOf(PHOTO.path)).toBeUndefined();
        expect(mockFiles.has(PHOTO.path)).toBe(false);
      });

      it("leaves an entry restored as an Autonomi file as it was: its record and its Autonomi file", async () => {
        await restoreRecord(PHOTO, fs);

        const entry = await downloadRecord(PHOTO, fullDisk, {
          antPath: `${DESKTOP}/photo.jpg.ant`,
        });

        expect(entry.state).toBe("failed");
        expect(syncRecordOf(PHOTO.path)).toStrictEqual(PHOTO);
        expect(antAddress(`${DESKTOP}/photo.jpg.ant`)).toBe(PHOTO.address);
      });
    });
  });
});
