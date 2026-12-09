import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  sign,
  webcrypto,
} from "crypto";
import { strToU8, type Zippable, zipSync } from "fflate";
import type * as Idb from "idb";
import { ownerInstallOptions } from "components/apps/AppStore/catalogSource";
import {
  type CatalogEntry,
  parseCatalogEntry,
} from "components/apps/AppStore/functions";
import {
  getAppStorage,
  getAppStorageSize,
  QUOTA_EXCEEDED_ERROR_NAME,
  removeAppStorageItem,
  setAppStorageItem,
  STORAGE_CHANGED_ERROR_NAME,
} from "utils/apps/appStorage";
import { FOLDER_GRANT_LIMIT_ERROR_NAME } from "utils/apps/folderGrants";
import { type AutoAcceptKey, MANIFEST_FILE_NAME } from "utils/apps/manifest";
import {
  ackUploadOutcome,
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
  forgetFolder,
  getInstalledApp,
  grantFolder,
  type InstalledApp,
  type InstallOptions,
  installPackFromBytes,
  MAX_UPLOAD_OUTCOMES,
  NOT_INSTALLED_ERROR_NAME,
  recordUploadOutcome,
  replaceFolder,
  setAutoAccept,
  setGrants,
  setStorageLimit,
  uploadOutcomesOf,
  UPLOADS_CHANGE_DELAY_MS,
} from "utils/apps/packStore";
import { setBuiltInApps } from "utils/apps/registryState";
import {
  canonicalJson,
  PUBLISHER_MISMATCH_ERROR_NAME,
  SIGNATURE_FILE_NAME,
} from "utils/apps/signature";


type Table = Map<string, unknown>;

const mockTables = new Map<string, Table>([
  ["installed", new Map()],
  ["packs", new Map()],
  ["storage", new Map()],
]);
const KEY_PATHS: Record<string, string | undefined> = {
  installed: "identity",
  packs: "packHash",
  storage: undefined,
};

const copyOf = (store: string, value: unknown): unknown =>
  store === "packs" || value === undefined
    ? value
    :
      // eslint-disable-next-line unicorn/prefer-structured-clone
      JSON.parse(JSON.stringify(value));

const tableOf = (store: string): Table => {
  const table = mockTables.get(store);

  if (!table) throw new Error(`no store ${store}`);

  return table;
};

const fakeStore = (store: string): Record<string, unknown> => {
  const table = tableOf(store);
  const keyPath = KEY_PATHS[store];

  return {
    delete: (key: string) => {
      table.delete(key);

      return Promise.resolve();
    },
    get: (key: string) => Promise.resolve(copyOf(store, table.get(key))),
    getAll: () =>
      Promise.resolve([...table.values()].map((value) => copyOf(store, value))),
    index: () => ({
      getAllKeys: (packHash: string) =>
        Promise.resolve(
          [...table]
            .filter(
              ([, value]) =>
                (value as { packHash?: string }).packHash === packHash
            )
            .map(([key]) => key)
        ),
    }),
    put: (value: Record<string, string>, key?: string) => {
      const storedKey = keyPath ? value[keyPath] : key;

      if (typeof storedKey !== "string") throw new Error("no key");

      table.set(storedKey, copyOf(store, value));

      return Promise.resolve(storedKey);
    },
  };
};

const fakeTransaction = (names: string | string[]): Record<string, unknown> => {
  const stores = Array.isArray(names) ? names : [names];
  const saved = new Map(
    stores.map((store) => [store, new Map(tableOf(store))])
  );
  const state: { aborted: boolean; fail?: (reason: Error) => void } = {
    aborted: false,
  };
  const done = new Promise<void>((resolve, reject) => {
    state.fail = reject;
    setTimeout(() => {
      if (!state.aborted) resolve();
    }, 0);
  });

  return {
    abort: () => {
      if (state.aborted) return;

      state.aborted = true;
      saved.forEach((entries, store) => {
        const table = tableOf(store);

        table.clear();
        entries.forEach((value, key) => table.set(key, value));
      });
      state.fail?.(new DOMException("aborted", "AbortError"));
    },
    done,
    objectStore: fakeStore,
    store: fakeStore(stores[0]),
  };
};

const mockDb = {
  close: jest.fn(),
  delete: (store: string, key: string) =>
    (fakeStore(store).delete as (key: string) => Promise<void>)(key),
  get: (store: string, key: string) =>
    (fakeStore(store).get as (key: string) => Promise<unknown>)(key),
  getAll: (store: string) =>
    (fakeStore(store).getAll as () => Promise<unknown[]>)(),
  transaction: fakeTransaction,
};

jest.mock<Partial<typeof Idb>>("idb", () => ({
  openDB: (() => Promise.resolve(mockDb)) as unknown as typeof Idb.openDB,
}));

type SigningKey = { privateKey: KeyObject; publicKey: string };

const makeSigningKey = (): SigningKey => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");

  return {
    privateKey,
    publicKey: publicKey.export({ format: "jwk" }).x as string,
  };
};

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const signedZip = (
  files: Record<string, Uint8Array>,
  key: SigningKey
): Uint8Array => {
  const signed = {
    files: Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [path, sha256(bytes)])
    ),
    manifest: sha256(files[MANIFEST_FILE_NAME]),
  };

  return zipSync({
    ...(files as Zippable),
    [SIGNATURE_FILE_NAME]: strToU8(
      JSON.stringify({
        algorithm: "ed25519",
        publicKey: key.publicKey,
        signature: sign(
          undefined,
          strToU8(canonicalJson(signed)),
          key.privateKey
        ).toString("base64url"),
        signed,
      })
    ),
  });
};

const ID = "demo-game";
const ADDRESS = "cd".repeat(32);
const LIMIT = 1000;
const PERMISSIONS = [{ key: "storage", quota: LIMIT }, { key: "audio" }];

const packOf = (
  key: SigningKey,
  publisher: string,
  version = "1.0.0"
): Uint8Array =>
  signedZip(
    {
      "index.html": strToU8("<!doctype html>"),
      [MANIFEST_FILE_NAME]: strToU8(
        JSON.stringify({
          entry: "index.html",
          id: ID,
          name: "Demo Game",
          permissions: PERMISSIONS,
          publisher,
          sdk: 1,
          version,
        })
      ),
    },
    key
  );

const DEV = makeSigningKey();
const OWNER = makeSigningKey();
const OTHER = makeSigningKey();

const entryOf = (fields: Record<string, unknown>): CatalogEntry => {
  const entry = parseCatalogEntry({
    id: ID,
    name: "Demo Game",
    permissions: PERMISSIONS,
    version: "1.0.0",
    ...fields,
  });

  if (!entry) throw new Error("catalog entry refused");

  return entry;
};

const OWNER_ENTRY = entryOf({
  autonomi: ADDRESS,
  owner: true,
  publicKey: OWNER.publicKey,
  publisher: "Demo Games Ltd",
});

const subtleDescriptor = Object.getOwnPropertyDescriptor(
  globalThis.crypto,
  "subtle"
);

const changesDuring = async (
  run: () => Promise<unknown>
): Promise<AppsChangeDetail[]> => {
  const changes: AppsChangeDetail[] = [];
  const listener = (event: Event): void => {
    changes.push((event as CustomEvent<AppsChangeDetail>).detail);
  };

  window.addEventListener(APPS_CHANGED_EVENT, listener);

  try {
    await run();
  } finally {
    window.removeEventListener(APPS_CHANGED_EVENT, listener);
  }

  return changes;
};

const outcome = (
  requestId: string,
  ending: Record<string, unknown>,
  at = Date.now()
): Parameters<typeof recordUploadOutcome>[1] => ({
  at,
  name: "film.mp4",
  requestId,
  size: 9,
  ...ending,
});

const foldersOf = async (): Promise<unknown> =>
  (await getInstalledApp(ID))?.folders;

const installBundled = (): Promise<InstalledApp> =>
  installPackFromBytes(packOf(DEV, "Autonomi OS"), {
    source: "bundled",
    sourceRef: `/packs/${ID}.zip`,
  });

describe("the pack and settings stores on a stand-in database", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis.crypto, "subtle", {
      configurable: true,
      value: webcrypto.subtle,
    });
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {},
    });
  });

  beforeEach(() => {
    mockTables.forEach((table) => table.clear());
    setBuiltInApps([{ entry: OWNER_ENTRY }]);
  });

  afterEach(() => setBuiltInApps([]));

  afterAll(() => {
    if (subtleDescriptor) {
      Object.defineProperty(globalThis.crypto, "subtle", subtleDescriptor);
    } else {
      delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
  });

  describe("settings under the app's one limit", () => {
    it("stores items and says how many bytes the settings then take", async () => {
      await installBundled();

      await expect(setAppStorageItem(ID, "k", "v", 0)).resolves.toBe(4);
      await expect(setAppStorageItem(ID, "k2", "vv", 0)).resolves.toBe(12);
      await expect(getAppStorageSize(ID)).resolves.toBe(12);
    });

    it("writes an item only while it holds what it was read holding: another window's write meanwhile is refused nothing", async () => {
      await installBundled();
      await setAppStorageItem(ID, "k", "mine", 0);
      await setAppStorageItem(ID, "k", "theirs", 0);

      await expect(
        setAppStorageItem(ID, "k", "carried", 0, { ifStill: { value: "mine" } })
      ).rejects.toMatchObject({ name: STORAGE_CHANGED_ERROR_NAME });
      await expect(getAppStorage(ID)).resolves.toStrictEqual({ k: "theirs" });
      await expect(
        setAppStorageItem(ID, "new", "v", 0, { ifStill: {} })
      ).resolves.toBe(22);
      await expect(
        setAppStorageItem(ID, "k", "theirs", 0, { ifStill: { value: "mine" } })
      ).resolves.toBe(22);
    });

    it("says how many bytes the settings take after a removal", async () => {
      await installBundled();
      await setAppStorageItem(ID, "k", "v", 0);
      await setAppStorageItem(ID, "k2", "vv", 0);

      await expect(removeAppStorageItem(ID, "k")).resolves.toBe(8);
      await expect(removeAppStorageItem(ID, "missing")).resolves.toBe(8);
      await expect(getAppStorage(ID)).resolves.toStrictEqual({ k2: "vv" });
    });

    it("refuses an item that would take the settings and the files past the limit, and writes nothing", async () => {
      await installBundled();
      await setAppStorageItem(ID, "k", "v", 0);

      await expect(
        setAppStorageItem(ID, "big", "x".repeat(397), 196)
      ).resolves.toBe(804);
      await expect(
        setAppStorageItem(ID, "more", "y", 197)
      ).rejects.toMatchObject({ name: QUOTA_EXCEEDED_ERROR_NAME });
      await expect(getAppStorage(ID)).resolves.toStrictEqual({
        big: "x".repeat(397),
        k: "v",
      });
    });

    it("lets a smaller value through when the files are not known, and nothing larger", async () => {
      await installBundled();
      await setAppStorageItem(ID, "k", "vvvv", 0);

      await expect(
        setAppStorageItem(ID, "k", "v", Number.POSITIVE_INFINITY)
      ).resolves.toBe(4);
      await expect(
        setAppStorageItem(ID, "k", "vv", Number.POSITIVE_INFINITY)
      ).rejects.toMatchObject({ name: QUOTA_EXCEEDED_ERROR_NAME });
    });

    it("refuses an app that is not installed", async () => {
      await expect(setAppStorageItem(ID, "k", "v", 0)).rejects.toMatchObject({
        name: NOT_INSTALLED_ERROR_NAME,
      });
      await expect(getAppStorage(ID)).resolves.toStrictEqual({});
    });
  });

  describe("the OS's questions the user turns off for an app", () => {
    it("keeps each with the installed record, in one order, said as a change of its grants, and drops the field once none is left", async () => {
      await installBundled();

      const changes = await changesDuring(() =>
        setAutoAccept(ID, "links", true)
      );

      await setAutoAccept(ID, "downloads", true);
      await expect(getInstalledApp(ID)).resolves.toMatchObject({
        autoAccept: ["downloads", "links"],
      });
      await setAutoAccept(ID, "links", false);
      await expect(getInstalledApp(ID)).resolves.toMatchObject({
        autoAccept: ["downloads"],
      });
      await setAutoAccept(ID, "downloads", false);

      const app = await getInstalledApp(ID);

      expect(changes).toStrictEqual([{ change: "grants", identity: ID }]);
      expect(app && "autoAccept" in app).toBe(false);
    });

    it("keeps them through an update, as the switches they belong to", async () => {
      await installBundled();
      await setAutoAccept(ID, "links", true);
      await installPackFromBytes(packOf(DEV, "Autonomi OS", "1.1.0"), {
        source: "bundled",
      });

      await expect(getInstalledApp(ID)).resolves.toMatchObject({
        autoAccept: ["links"],
        version: "1.1.0",
      });
    });

    it("refuses a question the user may not turn off, and an app that is not installed", async () => {
      await installBundled();

      await expect(
        setAutoAccept(ID, "files" as AutoAcceptKey, true)
      ).rejects.toThrow("not a question the user may turn off");
      await expect(
        setAutoAccept("not-installed", "links", true)
      ).rejects.toMatchObject({ name: NOT_INSTALLED_ERROR_NAME });
    });
  });

  describe("the storage limit the user sets", () => {
    const MB = 1024 * 1024;
    const LARGE = "x".repeat(9999);

    it("is kept with the installed record, said as a change, and counts for the next setting at once", async () => {
      await installBundled();
      await expect(setAppStorageItem(ID, "k", LARGE, 0)).rejects.toMatchObject({
        name: QUOTA_EXCEEDED_ERROR_NAME,
      });

      const changes = await changesDuring(() => setStorageLimit(ID, 10 * MB));

      expect(changes).toStrictEqual([{ change: "storage", identity: ID }]);
      await expect(getInstalledApp(ID)).resolves.toMatchObject({
        storageLimitBytes: 10 * MB,
      });
      await expect(setAppStorageItem(ID, "k", LARGE, 0)).resolves.toBe(20_000);
      await expect(
        setAppStorageItem(ID, "k2", "y", 10 * MB - 20_000)
      ).rejects.toMatchObject({ name: QUOTA_EXCEEDED_ERROR_NAME });
    });

    it("goes back to the manifest's quota when taken away", async () => {
      await installBundled();
      await setStorageLimit(ID, 10 * MB);

      const changes = await changesDuring(() => setStorageLimit(ID, undefined));
      const app = await getInstalledApp(ID);

      expect(changes).toStrictEqual([{ change: "storage", identity: ID }]);
      expect(app && "storageLimitBytes" in app).toBe(false);
      await expect(setAppStorageItem(ID, "k", LARGE, 0)).rejects.toMatchObject({
        name: QUOTA_EXCEEDED_ERROR_NAME,
      });
    });

    it.each([
      ["below 10 MB", 10 * MB - 1, undefined],
      ["above 1 GB", 1024 * MB + 1, undefined],
      ["not a whole number of bytes", 20 * MB + 0.5, undefined],
      ["below what the app keeps", 20 * MB, { max: 1024 * MB, min: 30 * MB }],
      ["above the browser's room", 140 * MB, { max: 130 * MB, min: 10 * MB }],
    ])(
      "refuses a limit %s and leaves the record as it was",
      async (_case, limit, bounds) => {
        const installed = await installBundled();
        const changes = await changesDuring(async () => {
          await expect(setStorageLimit(ID, limit, bounds)).rejects.toThrow(
            RangeError
          );
        });

        expect(changes).toStrictEqual([]);
        await expect(getInstalledApp(ID)).resolves.toStrictEqual(installed);
      }
    );

    it("takes a limit within the bounds it is given", async () => {
      await installBundled();

      await expect(
        setStorageLimit(ID, 130 * MB, { max: 130 * MB, min: 30 * MB })
      ).resolves.toMatchObject({ storageLimitBytes: 130 * MB });
    });

    it("refuses an app that is not installed", async () => {
      await expect(setStorageLimit(ID, 10 * MB)).rejects.toMatchObject({
        name: NOT_INSTALLED_ERROR_NAME,
      });
      await expect(setStorageLimit("", 10 * MB)).rejects.toMatchObject({
        name: NOT_INSTALLED_ERROR_NAME,
      });
    });

    it("outlasts an update and the move to the owner's upload", async () => {
      await installBundled();
      await setStorageLimit(ID, 200 * MB);

      await expect(
        installPackFromBytes(packOf(DEV, "Autonomi OS", "1.1.0"), {
          source: "bundled",
          sourceRef: `/packs/${ID}.zip`,
        })
      ).resolves.toMatchObject({
        storageLimitBytes: 200 * MB,
        version: "1.1.0",
      });
      await expect(
        installPackFromBytes(
          packOf(OWNER, "Demo Games Ltd", "1.2.0"),
          ownerInstallOptions(OWNER_ENTRY, ADDRESS)
        )
      ).resolves.toMatchObject({
        publisherKey: OWNER.publicKey,
        storageLimitBytes: 200 * MB,
      });
    });
  });

  describe("an install that may update only an older version (an app catalog's pack)", () => {
    it("is refused in the transaction when the app installed then is as new or newer, which stays", async () => {
      await installPackFromBytes(packOf(DEV, "Autonomi OS", "1.1.0"), {
        source: "bundled",
      });

      await expect(
        installPackFromBytes(packOf(DEV, "Autonomi OS", "1.0.0"), {
          newerThanInstalled: true,
          source: "bundled",
        })
      ).rejects.toThrow(
        "the app is installed at version 1.1.0 now, which version 1.0.0 does not update"
      );
      await expect(
        installPackFromBytes(packOf(DEV, "Autonomi OS", "1.1.0"), {
          newerThanInstalled: true,
          source: "bundled",
        })
      ).rejects.toThrow("which version 1.1.0 does not update");
      await expect(getInstalledApp(ID)).resolves.toMatchObject({
        version: "1.1.0",
      });
    });

    it("updates an older version, or installs an app not installed, as any install does", async () => {
      await expect(
        installPackFromBytes(packOf(DEV, "Autonomi OS", "1.0.0"), {
          newerThanInstalled: true,
          source: "bundled",
        })
      ).resolves.toMatchObject({ version: "1.0.0" });
      await expect(
        installPackFromBytes(packOf(DEV, "Autonomi OS", "1.0.10"), {
          newerThanInstalled: true,
          source: "bundled",
        })
      ).resolves.toMatchObject({ version: "1.0.10" });
      await expect(
        installPackFromBytes(packOf(DEV, "Autonomi OS", "1.0.2"), {
          source: "bundled",
        })
      ).resolves.toMatchObject({ version: "1.0.2" });
    });
  });

  describe("the folders the user grants (files.folder)", () => {
    const VIDEOS = "/Users/Public/Videos";
    const MUSIC = "/Users/Public/Music";

    it("keeps a folder granted, once, and says so as a change", async () => {
      await installBundled();

      const changes = await changesDuring(async () => {
        await grantFolder(ID, VIDEOS, 5);
        await grantFolder(ID, VIDEOS, 6);
      });

      await expect(foldersOf()).resolves.toStrictEqual([
        { at: 5, folder: VIDEOS },
      ]);
      expect(changes).toStrictEqual([{ change: "folders", identity: ID }]);
    });

    it("refuses a fifth folder, and one no app may be given, writing nothing", async () => {
      await installBundled();
      await grantFolder(ID, VIDEOS, 1);
      await grantFolder(ID, MUSIC, 2);
      await grantFolder(ID, "/Users/Public/Pictures", 3);
      await grantFolder(ID, "/Users/Public/Documents", 4);

      await expect(
        grantFolder(ID, "/Users/Public/Desktop")
      ).rejects.toMatchObject({ name: FOLDER_GRANT_LIMIT_ERROR_NAME });
      await expect(forgetFolder(ID, MUSIC)).resolves.toBeDefined();
      await expect(grantFolder(ID, "/AppData/demo-game")).rejects.toThrow(
        TypeError
      );
      await expect(foldersOf()).resolves.toHaveLength(3);
    });

    it("forgets a folder, and puts another in one's place", async () => {
      await installBundled();
      await grantFolder(ID, VIDEOS, 1);
      await replaceFolder(ID, VIDEOS, MUSIC, 2);

      await expect(foldersOf()).resolves.toStrictEqual([
        { at: 2, folder: MUSIC },
      ]);

      await forgetFolder(ID, MUSIC);

      await expect(foldersOf()).resolves.toBeUndefined();
    });

    it("puts a folder changed in the place of the one it replaces: the first stays first", async () => {
      await installBundled();
      await grantFolder(ID, VIDEOS, 1);
      await grantFolder(ID, "/Users/Public/Pictures", 2);
      await replaceFolder(ID, VIDEOS, MUSIC, 3);

      await expect(foldersOf()).resolves.toStrictEqual([
        { at: 3, folder: MUSIC },
        { at: 2, folder: "/Users/Public/Pictures" },
      ]);
    });

    it("outlasts an update, a change of permissions and a new storage limit", async () => {
      await installBundled();
      await grantFolder(ID, VIDEOS, 1);
      await installPackFromBytes(packOf(DEV, "Autonomi OS", "1.1.0"), {
        source: "bundled",
        sourceRef: `/packs/${ID}.zip`,
      });
      await setGrants(ID, { audio: false, storage: true });
      await setStorageLimit(ID, 200 * 1024 * 1024);

      await expect(foldersOf()).resolves.toStrictEqual([
        { at: 1, folder: VIDEOS },
      ]);
    });

    it("refuses an app that is not installed", async () => {
      await expect(grantFolder(ID, VIDEOS)).rejects.toMatchObject({
        name: NOT_INSTALLED_ERROR_NAME,
      });
    });
  });

  describe("how the app's uploads ended", () => {
    const DAY = 24 * 60 * 60 * 1000;
    const retained = {
      failure: { code: "retained", message: "Resume it." },
    };

    it("keeps an outcome once per requestId, the last, until the app acknowledges it", async () => {
      await installBundled();
      await recordUploadOutcome(ID, outcome("up-1", retained));
      await recordUploadOutcome(ID, outcome("up-1", { address: ADDRESS }));

      await expect(uploadOutcomesOf(ID)).resolves.toStrictEqual([
        expect.objectContaining({ address: ADDRESS, requestId: "up-1" }),
      ]);
      await expect(ackUploadOutcome(ID, "up-1")).resolves.toBe(true);
      await expect(uploadOutcomesOf(ID)).resolves.toStrictEqual([]);
      await expect(ackUploadOutcome(ID, "up-1")).resolves.toBe(false);
    });

    it("keeps outcomes for a week", async () => {
      await installBundled();
      await recordUploadOutcome(
        ID,
        outcome("old", { address: ADDRESS }, Date.now() - 8 * DAY)
      );
      await recordUploadOutcome(
        ID,
        outcome("recent", { address: ADDRESS }, Date.now() - 6 * DAY)
      );

      await expect(uploadOutcomesOf(ID)).resolves.toStrictEqual([
        expect.objectContaining({ requestId: "recent" }),
      ]);
    });

    it("keeps the last ones only", async () => {
      await installBundled();

      for (let index = 0; index <= MAX_UPLOAD_OUTCOMES; index += 1) {
        // eslint-disable-next-line no-await-in-loop
        await recordUploadOutcome(ID, outcome(`up-${index}`, retained));
      }

      const kept = await uploadOutcomesOf(ID);

      expect(kept).toHaveLength(MAX_UPLOAD_OUTCOMES);
      expect(kept[0].requestId).toBe("up-1");
    });

    it("tells of a burst of outcomes once, not once each (uploads failing at once)", async () => {
      await installBundled();

      const changes = await changesDuring(async () => {
        await Promise.all(
          Array.from({ length: 200 }, (_, index) =>
            recordUploadOutcome(
              ID,
              outcome(`up-${index}`, {
                failure: { code: "not-found", message: "gone" },
              })
            )
          )
        );
        await new Promise((resolve) => {
          setTimeout(resolve, UPLOADS_CHANGE_DELAY_MS + 50);
        });
      });

      expect(changes).toStrictEqual([{ change: "uploads", identity: ID }]);
    });

    it("keeps none that is not an outcome, nor any for an app not installed", async () => {
      await installBundled();

      await expect(
        recordUploadOutcome(ID, outcome("up-1", { address: "nope" }))
      ).resolves.toBe(false);
      await expect(
        recordUploadOutcome(ID, outcome("up 2", { address: ADDRESS }))
      ).resolves.toBe(false);
      await expect(
        recordUploadOutcome("other-app", outcome("up-3", { address: ADDRESS }))
      ).resolves.toBe(false);
      await expect(uploadOutcomesOf(ID)).resolves.toStrictEqual([]);
    });

    it("outlasts an update", async () => {
      await installBundled();
      await recordUploadOutcome(ID, outcome("up-1", { address: ADDRESS }));
      await installPackFromBytes(packOf(DEV, "Autonomi OS", "1.1.0"), {
        source: "bundled",
        sourceRef: `/packs/${ID}.zip`,
      });

      await expect(uploadOutcomesOf(ID)).resolves.toHaveLength(1);
    });
  });

  describe("moving from the copy the OS bundled to the owner's upload", () => {
    const ownerPack = packOf(OWNER, "Demo Games Ltd");
    const refusal = {
      message: "Demo Game is already installed from a different publisher",
      name: PUBLISHER_MISMATCH_ERROR_NAME,
    };

    it("moves the pin onto the owner's key and keeps the app's data, from the catalog's owner entry", async () => {
      const bundled = await installBundled();

      await setAppStorageItem(ID, "highscore", "9000", 0);
      expect(bundled.publisherKey).toBe(DEV.publicKey);

      const moved = await installPackFromBytes(ownerPack, {
        ...ownerInstallOptions(OWNER_ENTRY, ADDRESS),
        grants: { audio: false, storage: true },
      });

      expect(moved).toMatchObject({
        grants: { audio: false, storage: true },
        identity: ID,
        installedAt: bundled.installedAt,
        manifest: { publisher: "Demo Games Ltd" },
        publisherKey: OWNER.publicKey,
        source: "autonomi",
        sourceRef: ADDRESS,
      });
      await expect(getInstalledApp(ID)).resolves.toStrictEqual(moved);
      await expect(getAppStorage(ID)).resolves.toStrictEqual({
        highscore: "9000",
      });
    });

    it("takes the owner's later updates by address as usual, and no other key", async () => {
      await installBundled();
      await installPackFromBytes(
        ownerPack,
        ownerInstallOptions(OWNER_ENTRY, ADDRESS)
      );

      await expect(
        installPackFromBytes(packOf(OWNER, "Demo Games Ltd", "1.0.1"), {
          expectedPublisherKey: OWNER.publicKey,
          source: "autonomi",
          sourceRef: ADDRESS,
        })
      ).resolves.toMatchObject({
        publisherKey: OWNER.publicKey,
        version: "1.0.1",
      });
      setBuiltInApps([]);
      await expect(
        installPackFromBytes(packOf(OTHER, "Someone Else", "1.0.2"), {
          catalogOwner: true,
          source: "autonomi",
          sourceRef: ADDRESS,
        })
      ).rejects.toMatchObject(refusal);
    });

    it.each<[string, (() => void) | undefined, Partial<InstallOptions>]>([
      [
        "the owner's pack by address, outside the catalog",
        undefined,
        {
          expectedPublisherKey: OWNER.publicKey,
          source: "autonomi",
          sourceRef: ADDRESS,
        },
      ],
      [
        "the owner's pack from a URL, even marked as the catalog's",
        undefined,
        { catalogOwner: true, source: "url", sourceRef: "/packs/x.zip" },
      ],
      [
        "the owner's pack while the catalog lists that key on an entry of the OS's own",
        () =>
          setBuiltInApps([
            {
              entry: entryOf({
                file: `${ID}.zip`,
                publicKey: OWNER.publicKey,
                publisher: "Autonomi OS",
                sha256: "a".repeat(64),
                size: 1,
              }),
            },
          ]),
        { catalogOwner: true, source: "autonomi", sourceRef: ADDRESS },
      ],
      [
        "the owner's pack once the catalog has no entry for the app",
        () => setBuiltInApps([]),
        { catalogOwner: true, source: "autonomi", sourceRef: ADDRESS },
      ],
    ])(
      "refuses %s, and leaves the app as it was",
      async (_label, arrange, options) => {
        const bundled = await installBundled();

        await setAppStorageItem(ID, "highscore", "9000", 0);
        arrange?.();

        await expect(
          installPackFromBytes(ownerPack, options as InstallOptions)
        ).rejects.toMatchObject(refusal);
        await expect(getInstalledApp(ID)).resolves.toStrictEqual(bundled);
        await expect(getAppStorage(ID)).resolves.toStrictEqual({
          highscore: "9000",
        });
      }
    );

    it("refuses a pack signed with any other key, even from the catalog's owner entry", async () => {
      const bundled = await installBundled();

      await expect(
        installPackFromBytes(packOf(OTHER, "Someone Else"), {
          catalogOwner: true,
          source: "autonomi",
          sourceRef: ADDRESS,
        })
      ).rejects.toMatchObject({
        message:
          "Demo Game comes with the OS, and this pack is signed by another publisher",
        name: PUBLISHER_MISMATCH_ERROR_NAME,
      });
      await expect(
        installPackFromBytes(packOf(OTHER, "Someone Else"), {
          ...ownerInstallOptions(OWNER_ENTRY, ADDRESS),
        })
      ).rejects.toMatchObject({ name: "PackSignatureError" });
      await expect(getInstalledApp(ID)).resolves.toStrictEqual(bundled);
    });
  });
});
