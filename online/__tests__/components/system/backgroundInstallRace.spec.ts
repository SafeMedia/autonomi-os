import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  sign,
  webcrypto,
} from "crypto";
import { strToU8, type Zippable, zipSync } from "fflate";
import type * as Idb from "idb";
import { parseCatalogEntry } from "components/apps/AppStore/functions";
import {
  BACKGROUND_DONE_KEY,
  resetBackgroundInstalls,
  startBackgroundInstalls,
} from "components/system/Apps/SandboxedApp/backgroundInstalls";
import {
  installBuiltInApp,
  type LazyInstallServices,
} from "components/system/Apps/SandboxedApp/lazyInstall";
import { MANIFEST_FILE_NAME } from "utils/apps/manifest";
import {
  ALREADY_INSTALLED_ERROR_NAME,
  alreadyInstalledApp,
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
  getInstalledApp,
  type InstalledApp,
  installPackFromBytes,
  uninstallApp,
} from "utils/apps/packStore";
import { type BuiltInApp, setBuiltInApps } from "utils/apps/registryState";
import { canonicalJson, SIGNATURE_FILE_NAME } from "utils/apps/signature";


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

const ID = "tube-demo";
const KEY = makeSigningKey();
const PERMISSIONS = [{ key: "storage" }, { key: "downloads" }];
const CURRENT_ADDRESS = "ba".repeat(32);
const OLD_ADDRESS = "6d".repeat(32);

const packOf = (version: string): Uint8Array =>
  signedZip(
    {
      "index.html": strToU8("<!doctype html>"),
      [MANIFEST_FILE_NAME]: strToU8(
        JSON.stringify({
          entry: "index.html",
          id: ID,
          name: "Tube Demo",
          permissions: PERMISSIONS,
          publisher: "Autonomi OS",
          sdk: 1,
          version,
        })
      ),
    },
    KEY
  );

const CURRENT_PACK = packOf("1.0.3");

const shippedApp = (): BuiltInApp => {
  const entry = parseCatalogEntry({
    autonomi: CURRENT_ADDRESS,
    file: `${ID}.zip`,
    id: ID,
    name: "Tube Demo",
    permissions: PERMISSIONS,
    publicKey: KEY.publicKey,
    publisher: "Autonomi OS",
    sha256: sha256(CURRENT_PACK),
    size: CURRENT_PACK.length,
    version: "1.0.3",
  });

  if (!entry) throw new Error("catalog entry refused");

  return { entry };
};

const SHIPPED = shippedApp();

const onTheWay = (): {
  arrive: () => void;
  services: LazyInstallServices & { fetchPack: jest.Mock };
} => {
  const resolvers: ((bytes: Uint8Array) => void)[] = [];

  return {
    arrive: () => resolvers.forEach((resolve) => resolve(CURRENT_PACK)),
    services: {
      download: () => Promise.reject(new Error("not used")),
      fetchPack: jest.fn(
        () =>
          new Promise<Uint8Array>((resolve) => {
            resolvers.push(resolve);
          })
      ),
      getBuiltInApp: (identity) => (identity === ID ? SHIPPED : undefined),
      install: installPackFromBytes,
      log: jest.fn(),
    },
  };
};

const startQueue = (services: LazyInstallServices): Promise<void> =>
  startBackgroundInstalls([SHIPPED], new Set(), {
    install: (identity, onProgress) =>
      installBuiltInApp(identity, services, onProgress),
  });

const installFromAddress = (
  version: string,
  address: string
): Promise<InstalledApp> =>
  installPackFromBytes(packOf(version), {
    expectedPublisherKey: KEY.publicKey,
    grants: { downloads: false, storage: true },
    source: "autonomi",
    sourceRef: address,
  });

const changes: AppsChangeDetail[] = [];
const heard = (event: Event): void => {
  changes.push((event as CustomEvent<AppsChangeDetail>).detail);
};

const doneIds = (): unknown =>
  JSON.parse(localStorage.getItem(BACKGROUND_DONE_KEY) ?? "[]");

const subtleDescriptor = Object.getOwnPropertyDescriptor(
  globalThis.crypto,
  "subtle"
);

describe("the background install of a shipped app against an install from its address", () => {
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
    localStorage.clear();
    resetBackgroundInstalls();
    setBuiltInApps([SHIPPED]);
    changes.length = 0;
    window.addEventListener(APPS_CHANGED_EVENT, heard);
  });

  afterEach(() => {
    window.removeEventListener(APPS_CHANGED_EVENT, heard);
    setBuiltInApps([]);
  });

  afterAll(() => {
    if (subtleDescriptor) {
      Object.defineProperty(globalThis.crypto, "subtle", subtleDescriptor);
    } else {
      delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
  });

  it("keeps the older version the user installed meanwhile: its version, its address and its permissions, with no update said", async () => {
    const { arrive, services } = onTheWay();
    const queue = startQueue(services);
    const mine = await installFromAddress("1.0.2", OLD_ADDRESS);

    arrive();
    await queue;

    expect(services.fetchPack).toHaveBeenCalledTimes(1);
    await expect(getInstalledApp(ID)).resolves.toStrictEqual(mine);
    expect(mine).toMatchObject({
      grants: { downloads: false, storage: true },
      sourceRef: OLD_ADDRESS,
      version: "1.0.2",
    });
    expect(changes).toStrictEqual([{ change: "installed", identity: ID }]);
    expect(doneIds()).toStrictEqual([ID]);
  });

  it("never takes a newer build the user installed meanwhile back to the OS's copy", async () => {
    const { arrive, services } = onTheWay();
    const queue = startQueue(services);
    const mine = await installFromAddress("1.0.4", OLD_ADDRESS);

    arrive();
    await queue;

    await expect(getInstalledApp(ID)).resolves.toMatchObject({
      packHash: mine.packHash,
      version: "1.0.4",
    });
    expect([...tableOf("packs").keys()]).toStrictEqual([mine.packHash]);
  });

  it("starts the user's version in a window opened while the install was on its way", async () => {
    const { arrive, services } = onTheWay();
    const queue = startQueue(services);
    const opened = installBuiltInApp(ID);
    const mine = await installFromAddress("1.0.2", OLD_ADDRESS);

    arrive();

    await expect(opened).resolves.toStrictEqual(mine);
    await expect(queue).resolves.toBeUndefined();
  });

  it("brings back no app the user installed and uninstalled meanwhile", async () => {
    const { arrive, services } = onTheWay();
    const queue = startQueue(services);

    await installFromAddress("1.0.2", OLD_ADDRESS);
    await uninstallApp(ID);
    arrive();
    await queue;

    await expect(getInstalledApp(ID)).resolves.toBeUndefined();
    expect(changes.map(({ change }) => change)).toStrictEqual([
      "installed",
      "uninstalled",
    ]);
    expect(doneIds()).toStrictEqual([ID]);
  });

  it("installs the OS's copy, every permission on, when nothing was installed meanwhile", async () => {
    const { arrive, services } = onTheWay();
    const queue = startQueue(services);

    arrive();
    await queue;

    await expect(getInstalledApp(ID)).resolves.toMatchObject({
      grants: { downloads: true, storage: true },
      source: "bundled",
      sourceRef: `/packs/${ID}.zip`,
      version: "1.0.3",
    });
    expect(changes).toStrictEqual([{ change: "installed", identity: ID }]);
  });

  it("refuses an install that may only come first in its own transaction, storing nothing and saying nothing", async () => {
    const mine = await installFromAddress("1.0.2", OLD_ADDRESS);

    changes.length = 0;

    const refusal: unknown = await installPackFromBytes(CURRENT_PACK, {
      ifNotInstalled: true,
      source: "bundled",
      sourceRef: `/packs/${ID}.zip`,
    }).catch((error: unknown) => error);

    expect(refusal).toMatchObject({ name: ALREADY_INSTALLED_ERROR_NAME });
    expect(alreadyInstalledApp(refusal)).toStrictEqual(mine);
    await expect(getInstalledApp(ID)).resolves.toStrictEqual(mine);
    expect([...tableOf("packs").keys()]).toStrictEqual([mine.packHash]);
    expect(changes).toStrictEqual([]);
  });

  it("finds no app installed meanwhile in any other error", () => {
    expect(alreadyInstalledApp(new Error("the pack is empty"))).toBeUndefined();
  });
});
