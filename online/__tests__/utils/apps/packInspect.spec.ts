import {
  createHash,
  generateKeyPairSync,
  type KeyObject,
  sign,
  webcrypto,
} from "crypto";
import { strToU8, type Zippable, zipSync } from "fflate";
import { parseCatalog } from "components/apps/AppStore/functions";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import { MANIFEST_FILE_NAME, validateManifest } from "utils/apps/manifest";
import {
  inspectPack,
  installPackFromAutonomi,
  installPackFromBytes,
} from "utils/apps/packStore";
import { setBuiltInApps } from "utils/apps/registryState";
import {
  canonicalJson,
  keyFingerprint,
  PACK_SIGNATURE_ERROR_NAME,
  PUBLISHER_MISMATCH_ERROR_NAME,
  SIGNATURE_FILE_NAME,
} from "utils/apps/signature";
import { PACK_ERROR_NAME } from "utils/apps/zip";


type DownloadOptions = AutonomiSource.AutonomiDownloadOptions;

const mockDownload = jest.fn<Promise<Uint8Array>, [string, DownloadOptions]>();

jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: DownloadOptions
  ) => {
    if (typeof file !== "string") throw new TypeError("Not an address");

    return mockDownload(file, options ?? {});
  },
}));

const ADDRESS =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";
const NO_INDEXEDDB = /IndexedDB is not available/;
const RAW_MANIFEST = {
  entry: "index.html",
  icon: "icon.png",
  id: "demo-app",
  name: "Demo App",
  permissions: [{ key: "storage", required: true }, { key: "pointerLock" }],
  publisher: "Tests",
  sdk: 1,
  version: "2.0.0",
};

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

const packContents = (
  manifest: object = RAW_MANIFEST
): Record<string, Uint8Array> => ({
  "icon.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  "index.html": strToU8("<!doctype html>"),
  [MANIFEST_FILE_NAME]: strToU8(JSON.stringify(manifest)),
});

const signatureRefusal = (message: RegExp): Record<string, unknown> => ({
  message: expect.stringMatching(message) as unknown,
  name: PACK_SIGNATURE_ERROR_NAME,
});

const packRefusal = (message: RegExp): Record<string, unknown> => ({
  message: expect.stringMatching(message) as unknown,
  name: PACK_ERROR_NAME,
});

const shipMonaco = (publicKey: string): void => {
  const [entry] = parseCatalog([
    {
      file: "/packs/monaco.zip",
      id: "monaco",
      name: "Monaco Editor",
      permissions: [],
      publicKey,
      publisher: "Autonomi OS",
      sha256: "d".repeat(64),
      size: 1,
      version: "1.0.0",
    },
  ]);

  if (!entry) throw new Error("catalog entry refused");

  setBuiltInApps([{ entry }]);
};

const shippedRefusal = (name: string): Record<string, unknown> => ({
  message: `${name} comes with the OS, and this pack is signed by another publisher`,
  name: PUBLISHER_MISMATCH_ERROR_NAME,
});

describe("packs read before they are stored", () => {
  const publisher = makeSigningKey();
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

  beforeEach(() => {
    mockDownload.mockReset();
  });

  afterAll(() => {
    if (subtleDescriptor) {
      Object.defineProperty(globalThis.crypto, "subtle", subtleDescriptor);
    } else {
      delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
  });

  describe("inspectPack", () => {
    it("reads a signed pack's manifest and publisher without a database", async () => {
      const validation = validateManifest(RAW_MANIFEST);

      await expect(inspectPack(validPack)).resolves.toStrictEqual({
        fingerprint: keyFingerprint(publisher.publicKey),
        manifest: validation.ok ? validation.manifest : undefined,
        packHash: sha256(validPack),
        publisherKey: publisher.publicKey,
        size: validPack.length,
      });
    });

    it("refuses an unsigned pack", async () => {
      await expect(
        inspectPack(zipSync(packContents() as Zippable))
      ).rejects.toMatchObject(signatureRefusal(/the pack is not signed/));
    });

    it("refuses a pack changed after signing", async () => {
      const contents = packContents();
      const tampered = zipSync({
        ...(contents as Zippable),
        "index.html": strToU8("<!doctype html><script>steal()</script>"),
        [SIGNATURE_FILE_NAME]: signatureFile(contents, publisher),
      });

      await expect(inspectPack(tampered)).rejects.toMatchObject(
        signatureRefusal(/"index\.html" was changed after the pack was signed/)
      );
    });

    it("refuses a signed pack whose manifest names a missing file", async () => {
      const contents = packContents({ ...RAW_MANIFEST, adapter: "adapter.js" });

      await expect(
        inspectPack(signedZip(contents, publisher))
      ).rejects.toMatchObject(packRefusal(/not in the pack/));
    });

    it.each([
      ["no bytes", new Uint8Array(0), /pack is empty/],
      ["something that is not bytes", "PK" as unknown as Uint8Array, /empty/],
      ["a file that is not a zip", strToU8("ÿØÿ jpeg"), /zip/],
    ])("refuses %s", async (_label, bytes, message) => {
      await expect(inspectPack(bytes)).rejects.toMatchObject(
        packRefusal(message)
      );
    });
  });

  describe("installPackFromAutonomi", () => {
    it("downloads the address and stores nothing before the pack verifies", async () => {
      const onProgress = jest.fn();
      const { signal } = new AbortController();

      mockDownload.mockResolvedValue(validPack);

      await expect(
        installPackFromAutonomi(`0x${ADDRESS.toUpperCase()}`, {
          onProgress,
          signal,
          timeoutMs: 5000,
        })
      ).rejects.toThrow(NO_INDEXEDDB);
      expect(mockDownload).toHaveBeenCalledWith(`0x${ADDRESS.toUpperCase()}`, {
        onProgress,
        signal,
        timeoutMs: 5000,
      });
    });

    it("refuses a pack that holds another app than the one listed", async () => {
      mockDownload.mockResolvedValue(validPack);

      await expect(
        installPackFromAutonomi(ADDRESS, { expectedIdentity: "other-app" })
      ).rejects.toThrow(/it holds a different app than the one listed/);
      await expect(
        installPackFromAutonomi(ADDRESS, { expectedIdentity: "demo-app" })
      ).rejects.toThrow(NO_INDEXEDDB);
    });

    it("refuses a downloaded pack that does not verify", async () => {
      mockDownload.mockResolvedValue(zipSync(packContents()));

      await expect(installPackFromAutonomi(ADDRESS)).rejects.toMatchObject(
        signatureRefusal(/the pack is not signed/)
      );
    });

    it("refuses a pack signed by another key than the one shown", async () => {
      mockDownload.mockResolvedValue(validPack);

      await expect(
        installPackFromAutonomi(ADDRESS, {
          expectedPublisherKey: makeSigningKey().publicKey,
        })
      ).rejects.toMatchObject(signatureRefusal(/different publisher key/));
    });

    it("passes a failed download on as it is", async () => {
      const failure = Object.assign(
        new Error("Not found on the Autonomi network"),
        { name: "AutonomiDownloadError", reason: "not-found" }
      );

      mockDownload.mockRejectedValue(failure);

      await expect(installPackFromAutonomi(ADDRESS)).rejects.toBe(failure);
    });

    it("installs nothing when cancelled as the download ends", async () => {
      const controller = new AbortController();

      mockDownload.mockImplementation(() => {
        controller.abort();

        return Promise.resolve(validPack);
      });

      await expect(
        installPackFromAutonomi(ADDRESS, { signal: controller.signal })
      ).rejects.toMatchObject({
        message: "The download was cancelled",
        name: "AbortError",
      });
    });
  });

  describe("the id of an app the OS ships", () => {
    const official = makeSigningKey();
    const takeover = signedZip(
      packContents({
        ...RAW_MANIFEST,
        id: "monaco",
        name: "Monaco Editor",
        permissions: [{ key: "internet.any" }],
        publisher: "Autonomi OS",
      }),
      publisher
    );
    afterEach(() => setBuiltInApps([]));

    it("refuses another publisher's pack before the install screen", async () => {
      shipMonaco(official.publicKey);

      await expect(inspectPack(takeover)).rejects.toMatchObject(
        shippedRefusal("Monaco Editor")
      );
    });

    it("refuses it from an address before anything is stored", async () => {
      shipMonaco(official.publicKey);
      mockDownload.mockResolvedValue(takeover);

      await expect(installPackFromAutonomi(ADDRESS)).rejects.toMatchObject(
        shippedRefusal("Monaco Editor")
      );
    });

    it("refuses it when the catalog could not be read", async () => {
      setBuiltInApps([]);

      await expect(
        installPackFromBytes(takeover, { source: "url" })
      ).rejects.toMatchObject(shippedRefusal("monaco"));
    });

    it("takes the pack signed with the catalog's key", async () => {
      shipMonaco(publisher.publicKey);
      mockDownload.mockResolvedValue(takeover);

      await expect(inspectPack(takeover)).resolves.toMatchObject({
        manifest: { id: "monaco" },
      });
      await expect(installPackFromAutonomi(ADDRESS)).rejects.toThrow(
        NO_INDEXEDDB
      );
    });

    it("takes the OS's own pack from its /packs/ folder", async () => {
      shipMonaco(official.publicKey);

      await expect(
        installPackFromBytes(takeover, { source: "bundled" })
      ).rejects.toThrow(NO_INDEXEDDB);
    });

    it("leaves other ids alone", async () => {
      shipMonaco(official.publicKey);

      await expect(inspectPack(validPack)).resolves.toMatchObject({
        manifest: { id: "demo-app" },
      });
    });
  });
});
