import { encodeDataMap, encodeManifest } from "utils/apps/antManifest";
import type * as AppSnapshot from "utils/apps/appSnapshot";
import { type SavedApp, type SavedCatalog } from "utils/apps/appSnapshot";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  answerListBackup,
  askedElsewhereText,
  backedUpText,
  type BackupAsk,
  backUpList,
  BUSY_TEXT,
  cancelListBackup,
  LIST_BACKUPS_KEY,
  LIST_UNREADABLE_TEXT,
  listBackupSnapshot,
  noteStoredStates,
  NOTHING_TO_BACK_UP_TEXT,
  NOTICE_PLACE,
  PRICE_ASKED_TEXT,
  readBackedUpList,
  READING_LIST_TEXT,
  resetListBackup,
  startListBackup,
  subscribeListBackup,
  unseenText,
  UP_TO_DATE_TEXT,
  watchListBackup,
} from "utils/apps/backUpList";
import type * as FileSync from "utils/apps/fileSync";
import { MAX_SYNC_RECORDS, type SyncRecord } from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import type * as ListBackup from "utils/apps/listBackup";
import { MAX_LIST_PAYLOAD_BYTES } from "utils/apps/listBackup";
import type * as ListKey from "utils/apps/listKey";
import { type ListKeys } from "utils/apps/listKey";
import type * as ListPointer from "utils/apps/listPointer";
import {
  type BackupQuestion,
  type BackupStep,
  KEPT_NOT_STORED_TEXT,
  type KeptPointerState,
  type PublishCallbacks,
  type PublishOutcome,
  STORING_KEPT_TEXT,
} from "utils/apps/listPointer";
import type * as PrivateAntFiles from "utils/apps/privateAntFiles";
import { type KeptAntFile } from "utils/apps/privateAntFiles";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";
import type * as Wallet from "utils/wallet";


const WALLET = `0x${"ab".repeat(20)}`;
const POINTER = "c".repeat(64);
const LIST = "d".repeat(64);
const NEW_LIST = "e".repeat(64);

const hex64 = (value: number): string => value.toString(16).padStart(64, "0");

type PublicRecord = Extract<SyncRecord, { address: string }>;
type PrivateRecord = Extract<SyncRecord, { dataMap: string }>;
type RecordChanges = Partial<Omit<SyncRecord, "address" | "dataMap">>;

const fileOf = (
  path: string,
  number: number
): Omit<PublicRecord, "address" | "dataMap"> => ({
  blake3: hex64(number + 0x1000),
  contentType: "text/plain",
  mtimeMs: 1_750_000_000_000 + number,
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  size: 100 + number,
  uploadedAt: 1_755_000_000_000 + number,
});

const record = (
  path: string,
  number: number,
  changes: RecordChanges = {}
): PublicRecord => ({
  address: hex64(number),
  ...fileOf(path, number),
  ...changes,
});

const dataMapOf = (number: number): string =>
  Buffer.from(
    encodeDataMap({ chunks: new Uint8Array(68).fill(number), kind: "embedded" })
  ).toString("base64");

const privateRecord = (
  path: string,
  number: number,
  changes: RecordChanges = {}
): PrivateRecord => ({
  dataMap: dataMapOf(number),
  ...fileOf(path, number),
  ...changes,
});

const privateAnt = (number: number): Uint8Array =>
  encodeManifest({
    entries: [
      {
        path: "secret.pdf",
        size: 100 + number,
        source: { chunks: new Uint8Array(68).fill(number), kind: "embedded" },
      },
    ],
  });

const antFile = (path: string, number: number): KeptAntFile => ({
  bytes: privateAnt(number),
  path,
});

const copyOf = ({ bytes, path }: KeptAntFile): KeptAntFile => ({
  bytes: Uint8Array.from(bytes),
  path,
});

const KEY_A = antFile("/Users/Public/Desktop/secret.pdf.ant", 1);
const KEY_B = antFile("/Users/Public/Documents/notes.txt.ant", 2);
const KEY_C = antFile("/Users/Public/Music/song.mp3.ant", 3);

const KEYS = {
  listKey: { key: "list" } as unknown as CryptoKey,
  ownerSeed: new Uint8Array(32).fill(5),
  pointerAddress: POINTER,
  wallet: WALLET,
} as ListKeys;

const mockState = {
  antFiles: [] as KeptAntFile[],
  apps: [] as SavedApp[] | undefined,
  backedUp: undefined as SyncRecord[] | undefined,
  backedUpAnts: undefined as KeptAntFile[] | undefined,
  backedUpApps: undefined as SavedApp[] | undefined,
  backedUpCatalogs: undefined as SavedCatalog[] | undefined,
  catalogs: [] as SavedCatalog[],
  kept: [] as { lists: SyncRecord[]; state: KeptPointerState }[],
  pointerTarget: undefined as string | undefined,
  pointerUnseen: false,
  storeFails: false,
  user: WALLET,
};
const mockRecords = new Map<string, SyncRecord>();
const mockCalls: string[] = [];
const mockReads: { antFilesAt?: number; recordsAt?: number } = {};
const mockConnectWallet = jest.fn(() => {
  mockCalls.push("connectWallet");
  mockState.user = WALLET;

  return Promise.resolve(WALLET);
});
const mockDeriveListKeys = jest.fn(
  (options?: { onStatus?: (text: string) => void }) => {
    mockCalls.push("deriveListKeys");
    options?.onStatus?.("Sign the message in your wallet…");

    return Promise.resolve(KEYS);
  }
);
const mockStoreKept = jest.fn((pointer: string) => {
  mockCalls.push("storeKeptStatesOf");

  if (mockState.storeFails) {
    return Promise.reject(new Error("the nodes did not answer"));
  }

  const stored = mockState.kept.filter(
    ({ state }) => state.pointer === pointer
  );

  stored.forEach(({ lists }) => {
    mockState.backedUp = lists;
  });
  mockState.kept = mockState.kept.filter(
    ({ state }) => state.pointer !== pointer
  );

  return Promise.resolve(stored.map(({ state }) => state));
});
const mockReadListAddress = jest.fn((): Promise<null | string> =>
  // eslint-disable-next-line unicorn/no-null -- the pointer module's answer for none
  Promise.resolve(mockState.pointerTarget ?? (mockState.backedUp ? LIST : null))
);
const mockDownload = jest.fn(
  (
    _file: AutonomiSource.AutonomiFileRef,
    _options?: AutonomiSource.AutonomiDownloadOptions
  ) => Promise.resolve(Uint8Array.from(Buffer.from("sealed list")))
);
const mockOpen = jest.fn((_bytes: Uint8Array, _key: CryptoKey) =>
  Promise.resolve({
    ...(mockState.backedUpApps && { apps: mockState.backedUpApps }),
    ...(mockState.backedUpAnts && { autonomiFiles: mockState.backedUpAnts }),
    ...(mockState.backedUpCatalogs && {
      catalogs: mockState.backedUpCatalogs,
    }),
    manifest: { entries: [] },
    records: mockState.backedUp ?? [],
    savedAt: 1,
    wallet: WALLET,
  })
);
const mockBuild = jest.fn(
  (
    records: Iterable<SyncRecord>,
    _antFiles?: readonly KeptAntFile[],
    _saved?: ListBackup.ListApps
  ) =>
    Promise.resolve(
      Uint8Array.from(
        Buffer.from(
          JSON.stringify(
            [...records].sort((a, b) => (a.path < b.path ? -1 : 1))
          )
        )
      )
    )
);
const mockPrivateAntFiles = jest.fn(() => {
  mockReads.antFilesAt = Date.now();

  return Promise.resolve(mockState.antFiles);
});
const mockPublishHold: { until?: Promise<void> } = {};
const mockPublish = jest.fn(
  async (
    _bytes: Uint8Array,
    _keys: ListKeys,
    { confirm }: PublishCallbacks,
    _options?: { files?: number; recordsHash?: string }
  ): Promise<PublishOutcome> => {
    const question: BackupQuestion = {
      kind: "backup",
      list: { atto: "4", text: "4 attos" },
      pointer: { atto: "1", text: "1 atto" },
      total: { atto: "5", text: "5 attos" },
    };

    if (!(await confirm(question))) {
      return {
        paid: false,
        status: "cancelled",
        text: "Saving the OS snapshot was cancelled. Nothing was paid.",
      };
    }

    await mockPublishHold.until;
    if (!mockState.pointerUnseen) mockState.pointerTarget = NEW_LIST;

    return { counter: "3", listAddress: NEW_LIST, status: "published" };
  }
);

jest.mock<Partial<typeof Wallet>>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
  getCurrentUser: () => mockState.user,
}));
jest.mock<Partial<typeof FileSync>>("utils/apps/fileSync", () => ({
  ...jest.requireActual<typeof FileSync>("utils/apps/fileSync"),
  loadSyncRecords: () => {
    mockCalls.push("loadSyncRecords");

    return Promise.resolve();
  },
  syncSnapshot: () => {
    mockReads.recordsAt = Date.now();

    return { loaded: true, records: mockRecords };
  },
}));
jest.mock<Partial<typeof ListKey>>("utils/apps/listKey", () => ({
  ...jest.requireActual<typeof ListKey>("utils/apps/listKey"),
  deriveListKeys: (options) => mockDeriveListKeys(options),
}));
jest.mock<Partial<typeof ListPointer>>("utils/apps/listPointer", () => ({
  ...jest.requireActual<typeof ListPointer>("utils/apps/listPointer"),
  keptPointerStates: (pointer?: string) =>
    mockState.kept
      .map(({ state }) => state)
      .filter((state) => pointer === undefined || state.pointer === pointer),
  publishList: (bytes, keys, callbacks, options) =>
    mockPublish(bytes, keys, callbacks, options),
  readListAddress: () => {
    mockCalls.push("readListAddress");

    return mockReadListAddress();
  },
  storeKeptStatesOf: (pointer) => mockStoreKept(pointer),
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (file, options) => mockDownload(file, options),
}));
jest.mock<Partial<typeof ListBackup>>("utils/apps/listBackup", () => ({
  ...jest.requireActual<typeof ListBackup>("utils/apps/listBackup"),
  buildListPayload: (records, _keys, _savedAt, antFiles, saved) =>
    mockBuild(records, antFiles, saved),
  openListPayload: (bytes, key) => mockOpen(bytes, key),
}));
jest.mock<Partial<typeof AppSnapshot>>("utils/apps/appSnapshot", () => ({
  ...jest.requireActual<typeof AppSnapshot>("utils/apps/appSnapshot"),
  savedAppsHere: () =>
    mockState.apps
      ? Promise.resolve(mockState.apps)
      : Promise.reject(new Error("no database")),
  savedCatalogsHere: () => mockState.catalogs,
}));
jest.mock<Partial<typeof PrivateAntFiles>>(
  "utils/apps/privateAntFiles",
  () => ({
    ...jest.requireActual<typeof PrivateAntFiles>("utils/apps/privateAntFiles"),
    privateAntFiles: () => mockPrivateAntFiles(),
  })
);

const pay: BackupAsk = () => Promise.resolve(true);

const notFound = (): Error =>
  Object.assign(new Error("Not found on the Autonomi network"), {
    name: "AutonomiDownloadError",
    reason: "not-found",
  });

const built = (): SyncRecord[] => [...(mockBuild.mock.calls.at(-1)?.[0] ?? [])];

const builtAnts = (): readonly KeptAntFile[] =>
  mockBuild.mock.calls.at(-1)?.[1] ?? [];

const builtApps = (): ListBackup.ListApps =>
  mockBuild.mock.calls.at(-1)?.[2] ?? {};

const builtPaths = (): string[] =>
  built()
    .map(({ path }) => path)
    .sort();

const paidFor = (lists: SyncRecord[]): void => {
  mockState.kept.push({
    lists,
    state: {
      counter: "1",
      files: lists.length,
      paidAt: 1_760_000_000_000,
      pointer: POINTER,
      proof: "AQID",
      record: "AQID",
      target: NEW_LIST,
      wallet: WALLET,
    },
  });
};

const until = async (done: () => boolean): Promise<void> => {
  for (let round = 0; !done(); round += 1) {
    if (round > 100) throw new Error("Never came");
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
};
const publishSignal = (): AbortSignal | undefined =>
  mockPublish.mock.calls[0]?.[2].signal;

const hashGiven = (call: number): string | undefined =>
  mockPublish.mock.calls[call]?.[3]?.recordsHash;

describe("the file list's backup", () => {
  beforeEach(() => {
    resetListBackup();
    localStorage.clear();
    mockRecords.clear();
    mockCalls.length = 0;
    mockState.antFiles = [];
    mockState.apps = [];
    mockState.backedUp = undefined;
    mockState.backedUpAnts = undefined;
    mockState.backedUpApps = undefined;
    mockState.backedUpCatalogs = undefined;
    mockState.catalogs = [];
    mockState.kept = [];
    mockReads.antFilesAt = undefined;
    mockReads.recordsAt = undefined;
    mockState.pointerTarget = undefined;
    mockState.pointerUnseen = false;
    mockState.storeFails = false;
    mockState.user = WALLET;
    mockPublishHold.until = undefined;
    [
      mockConnectWallet,
      mockDeriveListKeys,
      mockReadListAddress,
      mockDownload,
      mockOpen,
      mockBuild,
      mockPublish,
      mockStoreKept,
      mockPrivateAntFiles,
    ].forEach((mock) => mock.mockClear());
    mockRecords.set("/a.txt", record("/a.txt", 1));
  });

  describe("before the list", () => {
    it("connects a wallet first when none is, then reads the records and makes the keys", async () => {
      mockState.user = "";

      await backUpList(pay);

      expect(mockCalls).toStrictEqual([
        "connectWallet",
        "loadSyncRecords",
        "deriveListKeys",
        "readListAddress",
        "readListAddress",
      ]);
    });

    it("asks nothing of the wallet or the network under Connections set to none, saying why", async () => {
      mockState.user = "";
      loadSettings({ connections: "none" });

      try {
        await expect(backUpList(pay)).resolves.toStrictEqual({
          status: "failed",
          text: AUTONOMI_OFF_TEXT,
        });
        expect(mockConnectWallet).not.toHaveBeenCalled();
        expect(mockDeriveListKeys).not.toHaveBeenCalled();
      } finally {
        resetSettings();
      }
    });

    it("says why when no wallet connects, and goes no further", async () => {
      mockState.user = "";
      mockConnectWallet.mockRejectedValueOnce(
        Object.assign(new Error("rejected"), { code: 4001 })
      );

      const end = await backUpList(pay);

      expect(end).toStrictEqual({
        status: "failed",
        text: "Connect a wallet to save the OS snapshot.",
      });
      expect(mockDeriveListKeys).not.toHaveBeenCalled();
    });

    it("says the keys' own sentence when they cannot be made", async () => {
      mockDeriveListKeys.mockRejectedValueOnce(
        Object.assign(
          new Error(
            "The wallet did not sign, so the OS snapshot's key was not made."
          ),
          {
            name: "ListKeyError",
          }
        )
      );

      const end = await backUpList(pay);

      expect(end).toStrictEqual({
        status: "failed",
        text: "The wallet did not sign, so the OS snapshot's key was not made.",
      });
      expect(mockPublish).not.toHaveBeenCalled();
    });
  });

  describe("the list it backs up", () => {
    it("is the records here merged with the list backed up: by path, the later upload kept", async () => {
      mockRecords.set("/b.txt", record("/b.txt", 2, { uploadedAt: 10 }));
      mockState.backedUp = [
        record("/b.txt", 9, { uploadedAt: 20 }),
        record("/c.txt", 3),
      ];

      await backUpList(pay);

      expect(builtPaths()).toStrictEqual(["/a.txt", "/b.txt", "/c.txt"]);
      expect(built().find(({ path }) => path === "/b.txt")?.address).toBe(
        hex64(9)
      );
    });

    it("tells a private upload from another by its DataMap, as public ones by their addresses", async () => {
      const here = privateRecord("/p.txt", 2);
      const elsewhere = privateRecord("/p.txt", 3, {
        blake3: here.blake3,
        size: here.size,
        uploadedAt: here.uploadedAt,
      });

      mockRecords.clear();
      mockRecords.set(here.path, here);
      mockState.backedUp = [elsewhere, privateRecord("/s.pdf", 4)];

      const end = await backUpList(pay);

      expect(end.status).toBe("published");
      expect(built().map(({ dataMap, path }) => [path, dataMap])).toStrictEqual(
        [
          ["/s.pdf", dataMapOf(4)],
          ["/p.txt", dataMapOf(2)],
        ]
      );
    });

    it("is the MAX_SYNC_RECORDS uploaded last, counted as such", async () => {
      Array.from({ length: MAX_SYNC_RECORDS }, (_, index) =>
        record(`/many/${index}.txt`, index + 10, { uploadedAt: 2 + index })
      ).forEach((many) => mockRecords.set(many.path, many));

      await backUpList(pay);

      expect(built()).toHaveLength(MAX_SYNC_RECORDS);
      expect(builtPaths()).not.toContain("/many/0.txt");
      expect(listBackupSnapshot().backups[WALLET]?.files).toBe(
        MAX_SYNC_RECORDS
      );
    });

    it("is not paid for when the network has the same uploads, the times files changed aside", async () => {
      mockState.backedUp = [record("/a.txt", 1, { mtimeMs: 5 })];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "unchanged", text: UP_TO_DATE_TEXT });
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("is not made of nothing", async () => {
      mockRecords.clear();

      const end = await backUpList(pay);

      expect(end).toStrictEqual({
        status: "unchanged",
        text: NOTHING_TO_BACK_UP_TEXT,
      });
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("is not made over a list that cannot be read", async () => {
      mockState.backedUp = [record("/c.txt", 3)];
      mockDownload.mockRejectedValueOnce(
        Object.assign(new Error("Could not reach the Autonomi network"), {
          name: "AutonomiDownloadError",
          reason: "unreachable",
        })
      );

      const end = await backUpList(pay);

      expect(end).toStrictEqual({
        status: "failed",
        text: `${LIST_UNREADABLE_TEXT} Could not reach the Autonomi network.`,
      });
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("replaces a list the network does not find", async () => {
      mockState.backedUp = [record("/c.txt", 3)];
      mockDownload.mockRejectedValueOnce(
        Object.assign(new Error("Not found on the Autonomi network"), {
          name: "AutonomiDownloadError",
          reason: "not-found",
        })
      );

      const end = await backUpList(pay);

      expect(end.status).toBe("published");
      expect(builtPaths()).toStrictEqual(["/a.txt"]);
    });
  });

  describe("the third-party apps and the App Store's catalogs", () => {
    const savedApp = (id: string, zoom = "1"): SavedApp => ({
      address: hex64(0xa0),
      files: [
        {
          bytes: Uint8Array.from(Buffer.from(`${id} notes`)),
          mtimeMs: 1,
          path: "notes.txt",
        },
      ],
      grants: { storage: true },
      id,
      name: `App ${id}`,
      packHash: hex64(0xa1),
      publisher: "Sky Maps",
      source: "autonomi",
      storage: { zoom },
      version: "1.0.0",
    });
    const GAMES: SavedCatalog = { address: hex64(0xc0), title: "Games" };

    it("go into the list with the files, this browser's apps first and the list's others kept, its hash another for other apps", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpApps = [
        savedApp("star-chart", "1"),
        savedApp("sky-maps"),
      ];
      mockState.apps = [savedApp("star-chart", "2")];
      mockState.catalogs = [GAMES];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({
        status: "published",
        text: backedUpText(1, 2),
      });
      expect(
        builtApps().apps?.map(({ id, storage }) => [id, storage?.zoom])
      ).toStrictEqual([
        ["sky-maps", "1"],
        ["star-chart", "2"],
      ]);
      expect(builtApps().catalogs).toStrictEqual([GAMES]);
      const firstHash = hashGiven(0);

      mockState.apps = [savedApp("star-chart", "5")];
      resetListBackup();
      await backUpList(pay);

      expect(hashGiven(1)).toStrictEqual(expect.any(String));
      expect(hashGiven(1)).not.toBe(firstHash);
    });

    it("the same here as in the list, with the same records: nothing is paid", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpApps = [savedApp("star-chart")];
      mockState.backedUpCatalogs = [GAMES];
      mockState.apps = [savedApp("star-chart")];
      mockState.catalogs = [GAMES];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "unchanged", text: UP_TO_DATE_TEXT });
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("changed here (an app's own data): another list, paid for", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpApps = [savedApp("star-chart", "1")];
      mockState.apps = [savedApp("star-chart", "3")];

      const end = await backUpList(pay);

      expect(end.status).toBe("published");
      expect(builtApps().apps?.[0].storage).toStrictEqual({ zoom: "3" });
    });

    it("are saved when no file is: a snapshot of an app alone", async () => {
      mockRecords.clear();
      mockState.apps = [savedApp("star-chart")];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({
        status: "published",
        text: "The OS snapshot is saved: 1 app.",
      });
      expect(built()).toStrictEqual([]);
    });

    it("that cannot be read here leave the list's as they were", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpApps = [savedApp("star-chart")];
      mockState.apps = undefined;

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "unchanged", text: UP_TO_DATE_TEXT });
      expect(mockPublish).not.toHaveBeenCalled();
    });
  });

  describe("the Autonomi files that hold a private file's key", () => {
    it("found here and not in the list backed up make another list: published with them, each counted as a file", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.antFiles = [KEY_A];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "published", text: backedUpText(2) });
      expect(builtAnts()).toStrictEqual([KEY_A]);
      expect(mockPublish.mock.calls[0]?.[3]?.files).toBe(2);
      expect(listBackupSnapshot().backups[WALLET]?.files).toBe(2);
    });

    it("the same here as in the list backed up, with the same records: nothing is paid", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpAnts = [KEY_A, KEY_B];
      mockState.antFiles = [copyOf(KEY_B), copyOf(KEY_A)];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "unchanged", text: UP_TO_DATE_TEXT });
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("of the list backed up, none here and the same records: nothing is paid", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpAnts = [KEY_A];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "unchanged", text: UP_TO_DATE_TEXT });
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("of the list backed up stay in it, from a browser that has none of them", async () => {
      mockRecords.set("/b.txt", record("/b.txt", 2));
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpAnts = [KEY_A, KEY_B];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "published", text: backedUpText(4) });
      expect(builtAnts()).toStrictEqual([KEY_A, KEY_B]);
    });

    it("of the list backed up are kept with this browser's own, by path", async () => {
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpAnts = [KEY_C, KEY_A];
      mockState.antFiles = [KEY_B];

      await backUpList(pay);

      expect(builtAnts()).toStrictEqual([KEY_A, KEY_B, KEY_C]);
    });

    it("at a path the list backed up has another of: this browser's goes in, and the list is made again", async () => {
      const changed = antFile(KEY_A.path, 4);

      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpAnts = [KEY_A];
      mockState.antFiles = [changed];

      const end = await backUpList(pay);

      expect(end.status).toBe("published");
      expect(builtAnts()).toStrictEqual([changed]);
    });

    it("alone are something to save: a list of them and no record is made", async () => {
      mockRecords.clear();
      mockState.antFiles = [KEY_A];

      const end = await backUpList(pay);

      expect(end).toStrictEqual({ status: "published", text: backedUpText(1) });
      expect([built(), builtAnts()]).toStrictEqual([[], [KEY_A]]);
    });

    it("are not looked for by a backup that stops at a list it cannot read", async () => {
      mockState.backedUp = [record("/c.txt", 3)];
      mockDownload.mockRejectedValueOnce(
        Object.assign(new Error("Could not reach the Autonomi network"), {
          name: "AutonomiDownloadError",
          reason: "unreachable",
        })
      );

      const end = await backUpList(pay);

      expect(end.status).toBe("failed");
      expect(mockPrivateAntFiles).not.toHaveBeenCalled();
    });
  });

  describe("its publication", () => {
    it("puts the price to `ask` and, published, notes the backup for the wallet", async () => {
      const asked: BackupQuestion[] = [];
      const end = await backUpList((question) => {
        asked.push(question);

        return Promise.resolve(true);
      });

      expect(asked).toHaveLength(1);
      expect(end).toStrictEqual({ status: "published", text: backedUpText(1) });
      expect(listBackupSnapshot().backups[WALLET]).toMatchObject({
        files: 1,
        listAddress: NEW_LIST,
        pointerAddress: POINTER,
      });
      expect(
        JSON.parse(localStorage.getItem(LIST_BACKUPS_KEY) ?? "{}")
      ).toStrictEqual(listBackupSnapshot().backups);
    });

    it("reads the wallet's pointer back once saved, as a new browser would, and says the snapshot's own address when it does not lead there yet", async () => {
      const found = await backUpList(pay);

      resetListBackup();
      mockState.pointerTarget = undefined;
      mockState.pointerUnseen = true;

      const unseen = await backUpList(pay);

      expect([found, unseen]).toStrictEqual([
        { status: "published", text: backedUpText(1) },
        { status: "published", text: unseenText(1, NEW_LIST) },
      ]);
      expect(unseenText(1, NEW_LIST)).toContain(NEW_LIST);
    });

    it("notes nothing when it is not published, and says how it ended", async () => {
      const end = await backUpList(() => Promise.resolve(false));

      expect(end).toStrictEqual({
        status: "cancelled",
        text: "Saving the OS snapshot was cancelled. Nothing was paid.",
      });
      expect(listBackupSnapshot().backups).toStrictEqual({});
      expect(listBackupSnapshot().text).toBe(end.text);
    });

    it("is one at a time", async () => {
      const asked: ((pay: boolean) => void)[] = [];
      const first = backUpList(
        () =>
          new Promise((resolve) => {
            asked.push(resolve);
          })
      );

      await expect(backUpList(pay)).resolves.toStrictEqual({
        status: "busy",
        text: BUSY_TEXT,
      });

      while (asked.length === 0) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }

      asked[0](true);
      await first;

      expect(mockPublish).toHaveBeenCalledTimes(1);
    });

    it("says each step while it runs, and runs until it ends", async () => {
      const seen: [boolean, string | undefined][] = [];
      const unsubscribe = subscribeListBackup(() => {
        const { running, text } = listBackupSnapshot();

        seen.push([running, text]);
      });

      await backUpList(pay);
      unsubscribe();

      expect(seen[0]).toStrictEqual([true, undefined]);
      expect(seen.map(([, text]) => text)).toContain(READING_LIST_TEXT);
      expect(seen.map(([, text]) => text)).toContain(
        "Sign the message in your wallet…"
      );
      expect(seen.at(-1)).toStrictEqual([false, backedUpText(1)]);
    });

    it("names the step it is at: connect first, pay while the price is on show (and where it is answered), none once it ended, and how it ended", async () => {
      const asked: ((pay: boolean) => void)[] = [];
      const running = backUpList(
        () =>
          new Promise((resolve) => {
            asked.push(resolve);
          }),
        undefined,
        "Settings",
        "the Settings window"
      );

      expect(listBackupSnapshot()).toMatchObject({
        ended: undefined,
        running: true,
        step: "connect",
      });

      while (asked.length === 0) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }

      expect(listBackupSnapshot()).toMatchObject({
        askedIn: "the Settings window",
        step: "pay",
        text: PRICE_ASKED_TEXT,
      });

      asked[0](true);
      await running;

      expect(listBackupSnapshot()).toMatchObject({
        askedIn: undefined,
        ended: "published",
        running: false,
        step: undefined,
      });
    });

    it("takes the step from the publication's sentences, and keeps a failed end as such", async () => {
      mockPublish.mockImplementationOnce(
        (_bytes, _keys, { onStatus }): Promise<PublishOutcome> => {
          onStatus("Uploading…", "upload");

          return Promise.resolve({
            paid: false,
            status: "failed",
            text: "No price came.",
          });
        }
      );

      const steps: (BackupStep | undefined)[] = [];
      const unsubscribe = subscribeListBackup(() => {
        steps.push(listBackupSnapshot().step);
      });
      const end = await backUpList(pay);

      unsubscribe();

      expect(steps).toContain("upload");
      expect(end).toStrictEqual({ status: "failed", text: "No price came." });
      expect(listBackupSnapshot()).toMatchObject({
        ended: "failed",
        running: false,
      });
      expect(listBackupSnapshot().step).toBeUndefined();
    });
  });

  describe("started from a window", () => {
    it("goes on once Pay is answered though its window closes, and finishes: Cancel then stops nothing", async () => {
      const askAlone = jest.fn(() => jest.fn());
      const held: { finish?: () => void } = {};

      mockPublishHold.until = new Promise((resolve) => {
        held.finish = resolve;
      });

      const closeWindow = watchListBackup("Settings");

      startListBackup("Settings", askAlone);
      await until(() => listBackupSnapshot().question !== undefined);
      answerListBackup(true);
      await until(() => listBackupSnapshot().agreed);
      closeWindow();
      cancelListBackup();
      held.finish?.();
      await until(() => !listBackupSnapshot().running);

      expect(publishSignal()?.aborted).toBe(false);
      expect(listBackupSnapshot().text).toBe(backedUpText(1));
      expect(askAlone).toHaveBeenCalledTimes(1);
      expect(askAlone.mock.results[0]?.value).toHaveBeenCalledTimes(1);
    });

    it("puts its price in a notice too at once, its window open or not, which no window covers; the notice's no ends the backup", async () => {
      const alone: { answer?: (pay: boolean) => void } = {};
      const askAlone = jest.fn(
        (_question: BackupQuestion, answer: (pay: boolean) => void) => {
          alone.answer = answer;

          return jest.fn();
        }
      );

      watchListBackup("Settings");
      startListBackup("Settings", askAlone, "the Settings window");
      await until(() => listBackupSnapshot().question !== undefined);

      const asked = [
        askAlone.mock.calls.length,
        listBackupSnapshot().askedIn,
        listBackupSnapshot().text,
      ];

      alone.answer?.(false);
      await until(() => !listBackupSnapshot().running);

      expect(asked).toStrictEqual([1, NOTICE_PLACE, PRICE_ASKED_TEXT]);
      expect(askAlone.mock.calls[0]?.[0]).toMatchObject({ kind: "backup" });
      expect(listBackupSnapshot().text).toBe(
        "Saving the OS snapshot was cancelled. Nothing was paid."
      );
    });

    it("says of a backup no window started that its price is in the notice", async () => {
      const asked: ((pay: boolean) => void)[] = [];
      const running = backUpList(
        () =>
          new Promise((resolve) => {
            asked.push(resolve);
          }),
        undefined,
        undefined,
        NOTICE_PLACE
      );

      while (asked.length === 0) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }

      expect(listBackupSnapshot().text).toBe(askedElsewhereText(NOTICE_PLACE));

      asked[0](false);
      await running;
    });

    it("asks alone at once with no window of its name open, and takes that back once a window answers", async () => {
      const withdraw = jest.fn();
      const askAlone = jest.fn(() => withdraw);

      startListBackup("FilesToUpdate", askAlone);
      await until(() => listBackupSnapshot().question !== undefined);
      watchListBackup("FilesToUpdate");
      answerListBackup(true);
      await until(() => !listBackupSnapshot().running);

      expect(askAlone).toHaveBeenCalledTimes(1);
      expect(withdraw).toHaveBeenCalledTimes(1);
      expect(listBackupSnapshot().text).toBe(backedUpText(1));
    });

    it("before Pay, Cancel answers no and stops what is under way", async () => {
      watchListBackup("Settings");
      startListBackup("Settings");
      await until(() => listBackupSnapshot().question !== undefined);
      cancelListBackup();
      await until(() => !listBackupSnapshot().running);

      expect(publishSignal()?.aborted).toBe(true);
      expect(listBackupSnapshot().question).toBeUndefined();
      expect(listBackupSnapshot().text).toBe(
        "Saving the OS snapshot was cancelled. Nothing was paid."
      );
    });

    it("names the window it was started from, until another backup starts", async () => {
      watchListBackup("Settings");
      startListBackup("Settings");
      await until(() => listBackupSnapshot().question !== undefined);
      answerListBackup(true);
      await until(() => !listBackupSnapshot().running);

      const afterOwn = listBackupSnapshot().startedBy;

      await backUpList(pay);

      expect(afterOwn).toBe("Settings");
      expect(listBackupSnapshot().startedBy).toBeUndefined();
    });
  });

  describe("the hash of the records it publishes", () => {
    it("is the same for the same uploads, the times files changed aside, and another for other uploads", async () => {
      await backUpList(pay);
      mockRecords.set("/a.txt", record("/a.txt", 1, { mtimeMs: 5 }));
      await backUpList(pay);
      mockRecords.set("/a.txt", record("/a.txt", 1, { blake3: hex64(9) }));
      await backUpList(pay);

      expect(hashGiven(0)).toMatch(/^[\da-f]{64}$/);
      expect(hashGiven(1)).toBe(hashGiven(0));
      expect(hashGiven(2)).not.toBe(hashGiven(0));
    });

    it("is, with no Autonomi files, the hash of the records alone, as it was before a list kept them", async () => {
      mockRecords.set("/b.txt", record("/b.txt", 2));
      await backUpList(pay);

      expect(hashGiven(0)).toBe(
        await blake3Hex(
          Buffer.from(
            JSON.stringify(
              [record("/a.txt", 1), record("/b.txt", 2)],
              [
                "path",
                "address",
                "blake3",
                "size",
                "uploadedAt",
                "contentType",
                "name",
              ]
            )
          )
        )
      );
    });

    it("is another with Autonomi files: the same for the same ones, another for other bytes or another path", async () => {
      await backUpList(pay);
      mockState.antFiles = [KEY_A];
      await backUpList(pay);
      mockState.antFiles = [copyOf(KEY_A)];
      await backUpList(pay);
      mockState.antFiles = [antFile(KEY_A.path, 4)];
      await backUpList(pay);
      mockState.antFiles = [{ ...KEY_A, path: KEY_B.path }];
      await backUpList(pay);

      const [alone, withKey, again, otherBytes, otherPath] = [
        0, 1, 2, 3, 4,
      ].map(hashGiven);

      expect(mockPublish).toHaveBeenCalledTimes(5);
      expect([
        withKey === alone,
        again === withKey,
        otherBytes === withKey,
        otherPath === withKey,
      ]).toStrictEqual([false, true, false, false]);
    });
  });

  describe("the backup it notes", () => {
    it("tells what the snapshot holds of this browser's once it is saved or found up to date, and nothing while it is not saved", async () => {
      mockState.antFiles = [KEY_A];
      await backUpList(() => Promise.resolve(false));

      const cancelled = listBackupSnapshot().included;

      await backUpList(pay);

      const published = listBackupSnapshot().included;

      resetListBackup();
      mockState.backedUp = [record("/a.txt", 1)];
      mockState.backedUpAnts = [KEY_A];

      const end = await backUpList(pay);

      expect(cancelled).toBeUndefined();
      expect([published?.antPaths, published?.wallet]).toStrictEqual([
        new Set([KEY_A.path]),
        WALLET,
      ]);
      expect(published?.readAt).toBe(
        (
          JSON.parse(localStorage.getItem(LIST_BACKUPS_KEY) ?? "{}") as Record<
            string,
            { readAt?: number }
          >
        )[WALLET]?.readAt
      );
      expect([
        end.status,
        listBackupSnapshot().included?.antPaths,
      ]).toStrictEqual(["unchanged", new Set([KEY_A.path])]);
    });

    it("says when it read what it backed up: before the records and the Autonomi files here were read, after it started", async () => {
      let now = 1_770_000_000_000;
      const clock = jest.spyOn(Date, "now").mockImplementation(() => {
        now += 1000;

        return now;
      });

      try {
        mockState.antFiles = [KEY_A];

        const startedAt = Date.now();

        await backUpList(pay);

        const { at = 0, readAt = 0 } =
          listBackupSnapshot().backups[WALLET] ?? {};
        const { antFilesAt = 0, recordsAt = 0 } = mockReads;

        expect([
          startedAt < readAt,
          readAt < recordsAt,
          readAt < antFilesAt,
          readAt < at,
        ]).toStrictEqual([true, true, true, true]);
        expect(
          (
            JSON.parse(
              localStorage.getItem(LIST_BACKUPS_KEY) ?? "{}"
            ) as Record<string, { readAt?: number }>
          )[WALLET]?.readAt
        ).toBe(readAt);
      } finally {
        clock.mockRestore();
      }
    });

    it("is read back with when it read what it backed up, or without it, as one noted before that was kept: nothing else", () => {
      const noted = {
        at: 1,
        files: 1,
        listAddress: LIST,
        pointerAddress: POINTER,
      };
      const [walletA, walletB, walletC, walletD] = ["1", "2", "3", "4"].map(
        (digit) => `0x${digit.repeat(40)}`
      );

      localStorage.setItem(
        LIST_BACKUPS_KEY,
        JSON.stringify({
          [walletA]: { ...noted, readAt: 5 },
          [walletB]: noted,
          [walletC]: { ...noted, readAt: "5" },
          // eslint-disable-next-line unicorn/no-null -- what JSON makes of a time that is not finite
          [walletD]: { ...noted, readAt: null },
        })
      );

      expect(listBackupSnapshot().backups).toStrictEqual({
        [walletA]: { ...noted, readAt: 5 },
        [walletB]: noted,
      });
    });
  });

  describe("a pointer state paid for and not stored", () => {
    it("is stored first, before the list is read: nothing is paid when the list it names holds what is here", async () => {
      mockRecords.set("/b.txt", record("/b.txt", 2));
      mockState.backedUp = [record("/a.txt", 1)];
      paidFor([...mockRecords.values()]);

      const end = await backUpList(pay);

      expect(mockCalls.indexOf("storeKeptStatesOf")).toBeLessThan(
        mockCalls.indexOf("readListAddress")
      );
      expect(end).toStrictEqual({ status: "unchanged", text: UP_TO_DATE_TEXT });
      expect(mockPublish).not.toHaveBeenCalled();
      expect(listBackupSnapshot().backups[WALLET]).toMatchObject({
        files: 2,
        listAddress: NEW_LIST,
      });
    });

    it("that cannot be stored stops the backup before the list is read or anything is paid", async () => {
      mockState.storeFails = true;
      paidFor([...mockRecords.values()]);

      const seen: (string | undefined)[] = [];
      const unsubscribe = subscribeListBackup(() => {
        seen.push(listBackupSnapshot().text);
      });
      const end = await backUpList(pay);

      unsubscribe();

      expect(end).toStrictEqual({
        status: "failed",
        text: KEPT_NOT_STORED_TEXT,
      });
      expect(seen).toContain(STORING_KEPT_TEXT);
      expect(mockCalls).not.toContain("readListAddress");
      expect(mockPublish).not.toHaveBeenCalled();
    });

    it("is not asked of the network when none is kept", async () => {
      await backUpList(pay);

      expect(mockStoreKept).not.toHaveBeenCalled();
      expect(mockPublish).toHaveBeenCalledTimes(1);
    });
  });

  describe("the list backed up, read", () => {
    it("is none where there is no pointer", async () => {
      await expect(readBackedUpList(KEYS)).resolves.toBeNull();
      expect(mockDownload).not.toHaveBeenCalled();
    });

    it("is none where the network does not find it, unless asked to fail then", async () => {
      mockState.backedUp = [record("/c.txt", 3)];

      mockDownload.mockRejectedValueOnce(notFound());

      await expect(readBackedUpList(KEYS)).resolves.toBeNull();

      mockDownload.mockRejectedValueOnce(notFound());

      await expect(
        readBackedUpList(KEYS, { notFound: "fail" })
      ).rejects.toThrow("Not found on the Autonomi network");
    });

    it("is downloaded, 16 MB at most, and opened with the wallet's key", async () => {
      mockState.backedUp = [record("/c.txt", 3)];

      const read = await readBackedUpList(KEYS);

      expect(read?.listAddress).toBe(LIST);
      expect(mockDownload).toHaveBeenCalledWith(LIST, {
        maxBytes: MAX_LIST_PAYLOAD_BYTES,
        signal: undefined,
      });
      expect(mockOpen.mock.calls[0][1]).toBe(KEYS.listKey);
    });
  });

  it("notes a pointer state stored at start as a backup", () => {
    noteStoredStates([
      {
        counter: "4",
        files: 7,
        paidAt: 123,
        pointer: POINTER,
        proof: "AQID",
        record: "AQID",
        target: LIST,
        wallet: WALLET,
      },
    ]);

    expect(listBackupSnapshot().backups[WALLET]).toStrictEqual({
      at: 123,
      files: 7,
      listAddress: LIST,
      pointerAddress: POINTER,
    });
  });
});
