import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  sign,
  webcrypto,
} from "crypto";
import { strToU8, type Zippable, zipSync } from "fflate";
import { parseCatalogEntry } from "components/apps/AppStore/functions";
import {
  type AppManifest,
  type Grants,
  MANIFEST_FILE_NAME,
  validateManifest,
} from "utils/apps/manifest";
import {
  abortTransaction,
  APPS_CHANGED_EVENT,
  catalogOwnerKey,
  clearAppData,
  filesToBlobs,
  getInstalledApp,
  getPackFile,
  getPackFiles,
  type InstalledApp,
  installPackFromBytes,
  installPackFromUrl,
  isIdentity,
  isPackHash,
  listInstalledApps,
  mergeGrantsForUpdate,
  missingRequiredGrants,
  NOT_FOUND_ERROR_NAME,
  NOT_INSTALLED_ERROR_NAME,
  openAppsDb,
  PACK_DEFAULT_MIME_TYPE,
  packMimeType,
  type PackSource,
  pinPublisherKey,
  publisherMismatchError,
  readPackManifest,
  resolveGrants,
  setGrants,
  toInstalledApp,
  uninstallApp,
} from "utils/apps/packStore";
import { setBuiltInApps, setCatalogOwnerKeys } from "utils/apps/registryState";
import {
  base64UrlEncode,
  canonicalJson,
  PACK_SIGNATURE_ERROR_NAME,
  PUBLISHER_MISMATCH_ERROR_NAME,
  SIGNATURE_FILE_NAME,
} from "utils/apps/signature";
import { PACK_ERROR_NAME } from "utils/apps/zip";

const RAW_MANIFEST = {
  adapter: "adapter.js",
  entry: "index.html",
  icon: "icon.png",
  id: "demo-app",
  name: "Demo App",
  permissions: [
    { key: "storage", quota: 1024, required: true },
    { key: "pointerLock" },
  ],
  publisher: "Tests",
  sdk: 1,
  version: "2.0.0",
};

const PACK_HASH = "a".repeat(64);

const manifestOf = (value: unknown): AppManifest => {
  const result = validateManifest(value);

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const MANIFEST = manifestOf(RAW_MANIFEST);

const packFiles = (...paths: string[]): Map<string, Uint8Array> =>
  new Map(paths.map((path) => [path, strToU8(path)]));

const KEY_A = base64UrlEncode(new Uint8Array(32).fill(7));
const KEY_B = base64UrlEncode(new Uint8Array(32).fill(9));
const KEY_C = base64UrlEncode(new Uint8Array(32).fill(11));

const RECORD: InstalledApp = {
  grants: { pointerLock: false, storage: true },
  identity: "demo-app",
  installedAt: 1_700_000_000_000,
  manifest: MANIFEST,
  packHash: PACK_HASH,
  publisherKey: KEY_A,
  source: "bundled",
  sourceRef: "/packs/demo-app.zip",
  updatedAt: 1_700_000_001_000,
  version: "2.0.0",
};

const NO_INDEXEDDB = /IndexedDB is not available/;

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

const signatureFile = (
  files: Record<string, Uint8Array>,
  key: SigningKey
): Uint8Array => {
  const signed = {
    files: Object.fromEntries(
      Object.entries(files).map(([path, bytes]) => [path, sha256(bytes)])
    ),
    manifest: sha256(files[MANIFEST_FILE_NAME] ?? new Uint8Array(0)),
  };

  return strToU8(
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
  );
};

const signedZip = (
  files: Record<string, Uint8Array>,
  key: SigningKey
): Uint8Array =>
  zipSync({
    ...(files as Zippable),
    [SIGNATURE_FILE_NAME]: signatureFile(files, key),
  });

describe("packMimeType", () => {
  it.each([
    ["index.html", "text/html"],
    ["pages/help.HTM", "text/html"],
    ["lib/app.JS", "text/javascript"],
    ["lib/app.mjs", "text/javascript"],
    ["game.wasm", "application/wasm"],
    ["fonts/a.woff2", "font/woff2"],
    ["data.json", "application/json"],
    ["icon.svg", "image/svg+xml"],
    ["data.bin", PACK_DEFAULT_MIME_TYPE],
    ["README", PACK_DEFAULT_MIME_TYPE],
    [".htaccess", PACK_DEFAULT_MIME_TYPE],
    ["dir.v2/file", PACK_DEFAULT_MIME_TYPE],
    ["archive.tar.gz", PACK_DEFAULT_MIME_TYPE],
    ["x.constructor", PACK_DEFAULT_MIME_TYPE],
    ["x.__proto__", PACK_DEFAULT_MIME_TYPE],
  ])("packMimeType(%p) -> %p", (path, expected) => {
    expect(packMimeType(path)).toBe(expected);
  });
});

describe("filesToBlobs", () => {
  it("makes typed Blobs and counts the bytes", () => {
    const { files, size } = filesToBlobs(
      new Map([
        ["index.html", strToU8("<p>hi</p>")],
        ["lib/app.js", new Uint8Array(1000)],
      ])
    );

    expect(size).toBe(1009);
    expect(Object.keys(files)).toStrictEqual(["index.html", "lib/app.js"]);
    expect(
      Object.values(files).map((blob) => [blob.type, blob.size])
    ).toStrictEqual([
      ["text/html", 9],
      ["text/javascript", 1000],
    ]);
  });
});

const thrownBy = (call: () => unknown): unknown => {
  try {
    call();
  } catch (error) {
    return error;
  }

  return undefined;
};

const packError = (message: RegExp): Record<string, unknown> => ({
  message: expect.stringMatching(message) as string,
  name: PACK_ERROR_NAME,
});

const signatureRefusal = (message: RegExp): Record<string, unknown> => ({
  message: expect.stringMatching(message) as string,
  name: PACK_SIGNATURE_ERROR_NAME,
});

describe("readPackManifest", () => {
  const files = packFiles("index.html", "icon.png", "adapter.js");

  it("returns the validated manifest when the files it names exist", () => {
    expect(
      readPackManifest({ files, manifestText: JSON.stringify(RAW_MANIFEST) })
    ).toStrictEqual(MANIFEST);
  });

  it.each([
    ["is missing", undefined, /is missing/],
    ["is not JSON", "{ not json", /not valid JSON/],
    [
      "is invalid",
      JSON.stringify({ ...RAW_MANIFEST, id: "../x" }),
      /manifest\.json: id must be/,
    ],
    [
      "is an array",
      JSON.stringify([RAW_MANIFEST]),
      /manifest\.json: manifest is not an object/,
    ],
  ])("throws a PackError when the manifest %s", (_label, text, message) => {
    expect(
      thrownBy(() => readPackManifest({ files, manifestText: text }))
    ).toMatchObject(packError(message));
  });

  it("throws when the entry, icon or adapter is not in the pack", () => {
    expect(() =>
      readPackManifest({
        files: packFiles("index.html"),
        manifestText: JSON.stringify(RAW_MANIFEST),
      })
    ).toThrow(/not in the pack: "icon.png", "adapter.js"/);
  });

  it("throws when a default catalog the manifest lists is not in the pack", () => {
    const manifestText = JSON.stringify({
      ...RAW_MANIFEST,
      catalogs: [
        {
          id: "classics",
          kind: "music",
          path: "catalogs/classics.json",
          title: "Classics",
        },
      ],
    });

    expect(() => readPackManifest({ files, manifestText })).toThrow(
      /not in the pack: "catalogs\/classics.json"/
    );
    expect(
      readPackManifest({
        files: packFiles(
          "index.html",
          "icon.png",
          "adapter.js",
          "catalogs/classics.json"
        ),
        manifestText,
      }).catalogs
    ).toHaveLength(1);
  });
});

describe("grants on install and update", () => {
  it("keeps the previous decision and switches new permissions on", () => {
    const next = manifestOf({
      ...RAW_MANIFEST,
      permissions: [
        { key: "storage" },
        { key: "pointerLock" },
        { key: "wallpaper" },
      ],
    });

    expect(
      mergeGrantsForUpdate(next, {
        downloads: true,
        pointerLock: true,
        storage: false,
      })
    ).toStrictEqual({ pointerLock: true, storage: false, wallpaper: true });
  });

  it("lists required permissions that are off", () => {
    expect(
      missingRequiredGrants(MANIFEST, { pointerLock: true })
    ).toStrictEqual(["storage"]);
    expect(missingRequiredGrants(MANIFEST, { storage: true })).toStrictEqual(
      []
    );
  });

  it("resolves to the defaults, the previous decision or the request", () => {
    expect(resolveGrants(MANIFEST)).toStrictEqual({
      pointerLock: true,
      storage: true,
    });
    expect(
      resolveGrants(MANIFEST, undefined, { pointerLock: false, storage: true })
    ).toStrictEqual({ pointerLock: false, storage: true });
    expect(
      resolveGrants(
        MANIFEST,
        { downloads: true, storage: true },
        { pointerLock: true }
      )
    ).toStrictEqual({ storage: true });
  });

  it("refuses a request that leaves a required permission off", () => {
    expect(
      thrownBy(() => resolveGrants(MANIFEST, { pointerLock: true }))
    ).toMatchObject(packError(/required permission.*storage/));
  });
});

describe("toInstalledApp", () => {
  it("returns a clean copy of a well-formed record", () => {
    expect(toInstalledApp(RECORD)).toStrictEqual(RECORD);
  });

  it("drops fields and grants the manifest does not know", () => {
    const cleaned = toInstalledApp({
      ...RECORD,
      extra: "field",
      grants: { ...RECORD.grants, "internet.any": true },
      manifest: { ...RAW_MANIFEST, unknown: true },
    });

    expect(cleaned).toStrictEqual(RECORD);
    expect(cleaned && "extra" in cleaned).toBe(false);
  });

  it("leaves the source reference out when it is not text", () => {
    const { sourceRef, ...rest } = RECORD;

    expect(toInstalledApp({ ...rest, sourceRef: false })).toStrictEqual(rest);
    expect(sourceRef).toBe("/packs/demo-app.zip");
  });

  it("keeps a record from before pack signing, without a publisher key", () => {
    const { publisherKey, ...legacy } = RECORD;

    expect(toInstalledApp(legacy)).toStrictEqual(legacy);
    expect(publisherKey).toBe(KEY_A);
  });

  it("keeps the OS's questions the user turned off, in one order, and drops any that is not one", () => {
    expect(
      toInstalledApp({
        ...RECORD,
        autoAccept: ["links", "files", "downloads", "links"],
      })?.autoAccept
    ).toStrictEqual(["downloads", "links"]);
    expect(toInstalledApp({ ...RECORD, autoAccept: "links" })).toStrictEqual(
      RECORD
    );
  });

  it("keeps the storage limit the user set", () => {
    const limited = { ...RECORD, storageLimitBytes: 200 * 1024 * 1024 };

    expect(toInstalledApp(limited)).toStrictEqual(limited);
  });

  it("keeps the folders the user granted, and drops any no app may be given", () => {
    const videos = { at: 1, folder: "/Users/Public/Videos" };

    expect(toInstalledApp({ ...RECORD, folders: [videos] })).toStrictEqual({
      ...RECORD,
      folders: [videos],
    });
    expect(
      toInstalledApp({
        ...RECORD,
        folders: [videos, { at: 2, folder: "/AppData/demo-app" }],
      })?.folders
    ).toStrictEqual([videos]);
    expect(
      toInstalledApp({ ...RECORD, folders: "/Users/Public/Videos" })
    ).toStrictEqual(RECORD);
  });

  it.each([
    ["below 10 MB", 1024],
    ["above 1 GB", 2 * 1024 * 1024 * 1024],
    ["text", "209715200"],
    ["not whole", 20 * 1024 * 1024 + 0.5],
  ])(
    "drops a storage limit %s, so the manifest's quota counts",
    (_label, storageLimitBytes) => {
      expect(toInstalledApp({ ...RECORD, storageLimitBytes })).toStrictEqual(
        RECORD
      );
    }
  );

  it.each([
    ["not an object", "record"],
    ["an array", [RECORD]],
    ["a broken manifest", { ...RECORD, manifest: { ...RAW_MANIFEST, sdk: 2 } }],
    ["a short pack hash", { ...RECORD, packHash: "abc" }],
    ["an upper-case pack hash", { ...RECORD, packHash: "A".repeat(64) }],
    ["an unknown source", { ...RECORD, source: "ftp" }],
    ["grants that are not an object", { ...RECORD, grants: "all" }],
    ["an empty identity", { ...RECORD, identity: "" }],
    ["an over-long identity", { ...RECORD, identity: "x".repeat(257) }],
    ["a text timestamp", { ...RECORD, installedAt: "yesterday" }],
    ["a missing version", { ...RECORD, version: undefined }],
    ["a publisher key that is not text", { ...RECORD, publisherKey: 42 }],
    ["a malformed publisher key", { ...RECORD, publisherKey: "pk_test" }],
    ["a padded publisher key", { ...RECORD, publisherKey: `${KEY_A}=` }],
  ])("rejects %s", (_label, value) => {
    expect(toInstalledApp(value)).toBeUndefined();
  });
});

describe("the publisher key an install pins", () => {
  const pinned = { manifest: MANIFEST, publisherKey: KEY_A };

  it("pins the pack's key on a first install", () => {
    expect(pinPublisherKey(KEY_B, "url")).toBe(KEY_B);
    expect(pinPublisherKey(KEY_B, "autonomi", undefined)).toBe(KEY_B);
  });

  it("keeps the pinned key when an update carries it", () => {
    expect(pinPublisherKey(KEY_A, "autonomi", pinned)).toBe(KEY_A);
    expect(pinPublisherKey(KEY_A, "url", pinned)).toBe(KEY_A);
    expect(pinPublisherKey(KEY_A, "bundled", pinned)).toBe(KEY_A);
  });

  it.each(["autonomi", "url"] as const)(
    "refuses another key from source %p",
    (source) => {
      expect(() => pinPublisherKey(KEY_B, source, pinned)).toThrow(
        expect.objectContaining({
          message: "Demo App is already installed from a different publisher",
          name: PUBLISHER_MISMATCH_ERROR_NAME,
        }) as Error
      );
    }
  );

  it("lets a bundled pack (the OS's own server) replace the key", () => {
    expect(pinPublisherKey(KEY_B, "bundled", pinned)).toBe(KEY_B);
  });

  it("lets a record from before pack signing adopt the key of its next update", () => {
    expect(pinPublisherKey(KEY_B, "url", { manifest: MANIFEST })).toBe(KEY_B);
    expect(pinPublisherKey(KEY_B, "autonomi", { manifest: MANIFEST })).toBe(
      KEY_B
    );
  });

  it("moves the pin onto the catalog's owner key for the owner's upload from the network", () => {
    expect(pinPublisherKey(KEY_B, "autonomi", pinned, KEY_B)).toBe(KEY_B);
  });

  it.each([
    [
      "no owner key (not the catalog's owner entry)",
      KEY_B,
      "autonomi",
      undefined,
    ],
    [
      "a pack signed with another key than the owner's",
      KEY_B,
      "autonomi",
      KEY_C,
    ],
    ["the owner's key from a URL", KEY_B, "url", KEY_B],
  ] as const)("refuses %s", (_label, packKey, source, ownerKey) => {
    expect(() => pinPublisherKey(packKey, source, pinned, ownerKey)).toThrow(
      expect.objectContaining({
        message: "Demo App is already installed from a different publisher",
        name: PUBLISHER_MISMATCH_ERROR_NAME,
      }) as Error
    );
  });

  it("names the installed app in the refusal", () => {
    expect(publisherMismatchError("Paint")).toMatchObject({
      message: "Paint is already installed from a different publisher",
      name: PUBLISHER_MISMATCH_ERROR_NAME,
    });
  });
});

describe("catalogOwnerKey", () => {
  afterEach(() => setBuiltInApps([]));

  it("is the key of the catalog's owner entry for the id, and nothing else", () => {
    const owner = parseCatalogEntry({
      autonomi: "ab".repeat(32),
      id: "quake3",
      name: "Quake III Arena",
      owner: true,
      permissions: [],
      publicKey: KEY_B,
      publisher: "Id Software",
      version: "1.0.0",
    });
    const ours = parseCatalogEntry({
      file: "vim.zip",
      id: "vim",
      name: "Vim",
      permissions: [],
      publicKey: KEY_A,
      publisher: "Autonomi OS",
      sha256: "a".repeat(64),
      size: 1,
      version: "1.0.0",
    });

    if (!owner || !ours) throw new Error("entry refused");

    expect(catalogOwnerKey("quake3")).toBeUndefined();

    setBuiltInApps([{ entry: owner }, { entry: ours }]);

    expect(catalogOwnerKey("quake3")).toBe(KEY_B);
    expect(catalogOwnerKey("vim")).toBeUndefined();
    expect(catalogOwnerKey("paint")).toBeUndefined();
  });

  it("is also the key of an owner entry of an app the OS does not ship", () => {
    setCatalogOwnerKeys(new Map([["pinball", KEY_B]]));

    try {
      expect(catalogOwnerKey("pinball")).toBe(KEY_B);
      expect(catalogOwnerKey("quake3")).toBeUndefined();
    } finally {
      setCatalogOwnerKeys(new Map());
    }
  });
});

describe("abortTransaction", () => {
  it("handles the rejection that aborting gives the transaction's done promise", async () => {
    let rejectDone: ((reason: unknown) => void) | undefined;
    const done = new Promise<void>((_resolve, reject) => {
      rejectDone = reject;
    });
    const unhandled = jest.fn();

    process.on("unhandledRejection", unhandled);

    try {
      abortTransaction({
        abort: () => rejectDone?.(new DOMException("aborted", "AbortError")),
        done,
      });
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    } finally {
      process.off("unhandledRejection", unhandled);
    }

    expect(unhandled).not.toHaveBeenCalled();
  });

  it("ignores a transaction that has already finished", () => {
    expect(() =>
      abortTransaction({
        abort: () => {
          throw new DOMException("finished", "InvalidStateError");
        },
        done: Promise.resolve(),
      })
    ).not.toThrow();
  });
});

describe("isPackHash and isIdentity", () => {
  it.each([
    [PACK_HASH, true],
    ["0123456789abcdef".repeat(4), true],
    ["0123456789ABCDEF".repeat(4), false],
    ["a".repeat(63), false],
    ["a".repeat(65), false],
    ["", false],
    [42, false],
  ])("isPackHash(%p) -> %p", (value, expected) => {
    expect(isPackHash(value)).toBe(expected);
  });

  it.each([
    ["demo-app", true],
    ["x".repeat(256), true],
    ["x".repeat(257), false],
    ["", false],
    [undefined, false],
  ])("isIdentity(%p) -> %p", (value, expected) => {
    expect(isIdentity(value)).toBe(expected);
  });
});

describe("validation before the database is touched", () => {
  const publisher = makeSigningKey();
  const otherPublisher = makeSigningKey();
  const packContents = (): Record<string, Uint8Array> => ({
    "adapter.js": strToU8("// adapter"),
    "icon.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    "index.html": strToU8("<!doctype html>"),
    [MANIFEST_FILE_NAME]: strToU8(JSON.stringify(RAW_MANIFEST)),
  });
  const validPack = signedZip(packContents(), publisher);
  const subtleDescriptor = Object.getOwnPropertyDescriptor(
    globalThis.crypto,
    "subtle"
  );

  beforeAll(() => {
    Object.defineProperty(globalThis.crypto, "subtle", {
      configurable: true,
      value: webcrypto.subtle,
    });
  });

  afterAll(() => {
    if (subtleDescriptor) {
      Object.defineProperty(globalThis.crypto, "subtle", subtleDescriptor);
    } else {
      delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
  });

  it("names the change event", () => {
    expect(APPS_CHANGED_EVENT).toBe("autonomi-apps-change");
  });

  it("has no IndexedDB under jsdom, so the store fails closed", async () => {
    await expect(openAppsDb()).rejects.toThrow(NO_INDEXEDDB);
    await expect(listInstalledApps()).rejects.toThrow(NO_INDEXEDDB);
  });

  it("accepts a valid signed pack and only then needs the database", async () => {
    await expect(
      installPackFromBytes(validPack, { source: "bundled" })
    ).rejects.toThrow(NO_INDEXEDDB);
    await expect(
      installPackFromBytes(validPack, {
        expectedPublisherKey: publisher.publicKey,
        source: "url",
      })
    ).rejects.toThrow(NO_INDEXEDDB);
  });

  it("refuses an unsigned pack before the database", async () => {
    await expect(
      installPackFromBytes(zipSync(packContents()), { source: "bundled" })
    ).rejects.toMatchObject(signatureRefusal(/the pack is not signed/));
  });

  it("refuses a pack changed after signing before the database", async () => {
    const contents = packContents();
    const tampered = zipSync({
      ...(contents as Zippable),
      "index.html": strToU8("<!doctype html><script>steal()</script>"),
      [SIGNATURE_FILE_NAME]: signatureFile(contents, publisher),
    });

    await expect(
      installPackFromBytes(tampered, { source: "bundled" })
    ).rejects.toMatchObject(
      signatureRefusal(/"index\.html" was changed after the pack was signed/)
    );
  });

  it("refuses a pack signed with another key than the one shown", async () => {
    await expect(
      installPackFromBytes(signedZip(packContents(), otherPublisher), {
        expectedPublisherKey: publisher.publicKey,
        source: "bundled",
      })
    ).rejects.toMatchObject(signatureRefusal(/different publisher key/));
  });

  it("refuses a pack that holds another app than the one listed, before the database", async () => {
    await expect(
      installPackFromBytes(validPack, {
        expectedIdentity: "other-app",
        source: "bundled",
      })
    ).rejects.toMatchObject(
      packError(/it holds a different app than the one listed/)
    );
    await expect(
      installPackFromBytes(validPack, {
        expectedIdentity: RAW_MANIFEST.id,
        source: "bundled",
      })
    ).rejects.toThrow(NO_INDEXEDDB);
  });

  it("refuses an expected publisher key that is not a key", async () => {
    await expect(
      installPackFromBytes(validPack, {
        expectedPublisherKey: "pk_test",
        source: "bundled",
      })
    ).rejects.toMatchObject(packError(/invalid expected publisher key/));
  });

  it("refuses a pack whose signature has no manifest to cover", async () => {
    await expect(
      installPackFromBytes(
        signedZip({ "index.html": strToU8("<p>") }, publisher),
        { source: "bundled" }
      )
    ).rejects.toMatchObject(
      signatureRefusal(/manifest\.json does not match the pack's signature/)
    );
  });

  it.each([
    ["empty bytes", new Uint8Array(0), { source: "bundled" }, /pack is empty/],
    [
      "an unknown source",
      validPack,
      { source: "ftp" as PackSource },
      /unknown pack source/,
    ],
    [
      "a source reference that is not text",
      validPack,
      { source: "url", sourceRef: 7 as unknown as string },
      /invalid source reference/,
    ],
    [
      "grants that are not an object",
      validPack,
      { grants: "all" as unknown as Grants, source: "url" },
      /grants must be an object/,
    ],
    [
      "a catalogOwner flag that is not true or false",
      validPack,
      { catalogOwner: "yes" as unknown as boolean, source: "autonomi" },
      /catalogOwner must be true or false/,
    ],
    [
      "an ifNotInstalled flag that is not true or false",
      validPack,
      { ifNotInstalled: "yes" as unknown as boolean, source: "bundled" },
      /ifNotInstalled must be true or false/,
    ],
    [
      "a newerThanInstalled flag that is not true or false",
      validPack,
      { newerThanInstalled: "yes" as unknown as boolean, source: "autonomi" },
      /newerThanInstalled must be true or false/,
    ],
    [
      "a pack whose manifest is not JSON",
      signedZip(
        {
          "index.html": strToU8("<p>"),
          [MANIFEST_FILE_NAME]: strToU8("{ not json"),
        },
        publisher
      ),
      { source: "bundled" },
      /manifest\.json is not valid JSON/,
    ],
    [
      "a pack whose manifest names a missing file",
      signedZip(
        {
          "index.html": strToU8("<p>"),
          [MANIFEST_FILE_NAME]: strToU8(JSON.stringify(RAW_MANIFEST)),
        },
        publisher
      ),
      { source: "bundled" },
      /not in the pack/,
    ],
    [
      "a required permission switched off",
      validPack,
      { grants: { pointerLock: true, storage: false }, source: "bundled" },
      /required permission/,
    ],
  ] as const)(
    "installPackFromBytes rejects %s",
    async (_label, bytes, options, message) => {
      await expect(installPackFromBytes(bytes, options)).rejects.toMatchObject(
        packError(message)
      );
    }
  );

  it.each([
    ["an empty URL", "", /invalid pack URL/],
    ["an over-long URL", `/packs/${"a".repeat(2048)}.zip`, /invalid pack URL/],
    ["another origin", "https://evil.example/pack.zip", /OS origin/],
    ["a protocol-relative URL", "//evil.example/pack.zip", /OS origin/],
    ["another scheme", "ftp://localhost/pack.zip", /OS origin/],
    ["a blob URL of the OS origin", "blob:http://localhost/abc", /OS origin/],
    ["a data URL", "data:application/zip;base64,UEsFBg==", /OS origin/],
  ])("installPackFromUrl refuses %s", async (_label, url, message) => {
    await expect(installPackFromUrl(url)).rejects.toMatchObject(
      packError(message)
    );
  });

  it("answers a bad identity without a database", async () => {
    await expect(getInstalledApp("")).resolves.toBeUndefined();
    await expect(uninstallApp("")).resolves.toBe(false);
    await expect(clearAppData("")).resolves.toBeUndefined();
    await expect(setGrants("", {})).rejects.toMatchObject({
      name: NOT_INSTALLED_ERROR_NAME,
    });
    await expect(
      setGrants("demo-app", "all" as unknown as Grants)
    ).rejects.toMatchObject({ name: PACK_ERROR_NAME });
  });

  it("answers a bad hash or path without a database", async () => {
    await expect(
      getPackFile("not-a-hash", "index.html")
    ).resolves.toBeUndefined();
    await expect(
      getPackFile(PACK_HASH, "../index.html")
    ).resolves.toBeUndefined();
    await expect(getPackFiles("not-a-hash")).rejects.toMatchObject({
      name: NOT_FOUND_ERROR_NAME,
    });
  });
});
