/**
 * @jest-environment node
 */
import { basename } from "path";
import {
  decodeManifest,
  encodeDataMap,
  encodeManifest,
  singleFileManifest,
} from "utils/apps/antManifest";
import {
  type SavedApp,
  savedAppFields,
  type SavedCatalog,
} from "utils/apps/appSnapshot";
import { MAX_SYNC_RECORDS, type SyncRecord } from "utils/apps/fileSync";
import {
  buildListPayload,
  isListPayloadError,
  LIST_FORMAT_VERSION,
  LIST_HEADER_LENGTH,
  LIST_MAGIC,
  LIST_NONCE_LENGTH,
  MAX_LIST_PAYLOAD_BYTES,
  openListPayload,
} from "utils/apps/listBackup";
import {
  type KeptAntFile,
  MAX_ANT_FILE_BYTES,
  MAX_ANT_FILES,
  MAX_ANT_FILES_BYTES,
} from "utils/apps/privateAntFiles";


const WALLET = `0x${"ab".repeat(20)}`;
const SAVED_AT = 1_760_000_000_000;
const DESKTOP = "/Users/Public/Desktop";
const DOCS = "/Users/Public/Documents";
const TAG_LENGTH = 16;
const SEALED_HEADER = Uint8Array.from([...LIST_MAGIC, LIST_FORMAT_VERSION]);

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
  name: basename(path),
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

const RECORDS = [
  record(`${DOCS}/report.pdf`, 2, { contentType: "application/pdf" }),
  record(`${DESKTOP}/photo.jpg`, 1, { contentType: "image/jpeg" }),
];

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

const publicAnt = (number: number): Uint8Array =>
  encodeManifest(singleFileManifest("photo.jpg", 3, hex64(number)));

const pathOfLength = (length: number): string => {
  const folders = Math.floor((length - 1) / 200);

  return `${`${"x".repeat(199)}/`.repeat(folders)}${"x".repeat(length - 200 * folders)}`;
};

const sizedAnt = (chunks: number, pathLength: number): Uint8Array =>
  encodeManifest({
    entries: [
      {
        path: pathOfLength(pathLength),
        size: 1,
        source: { chunks: new Uint8Array(68 * chunks), kind: "embedded" },
      },
    ],
  });

const privateAntOfSize = (size: number): Uint8Array => {
  const base = sizedAnt(1000, 256).length - 68 * 1000 - 256;
  const chunks = Math.floor((size - base - 256) / 68);
  const bytes = sizedAnt(chunks, size - base - 68 * chunks);

  if (bytes.length !== size) {
    throw new Error(`An Autonomi file of ${bytes.length} bytes, not ${size}`);
  }

  return bytes;
};

const antFile = (path: string, bytes: Uint8Array): KeptAntFile => ({
  bytes,
  path,
});

const entryOf = ({
  bytes,
  path,
}: KeptAntFile): { ant: string; path: string } => ({
  ant: Buffer.from(bytes).toString("base64"),
  path,
});

const KEY_A = antFile(`${DESKTOP}/secret.pdf.ant`, privateAnt(1));
const KEY_B = antFile(`${DOCS}/Projects/notes.txt.ant`, privateAnt(2));
const ENTRY_A = entryOf(KEY_A);
const MIB = 1024 * 1024;

const invalids = (count: number): string[] =>
  Array.from({ length: count }, () => "invalid");

const manyAntFiles = (count: number): KeptAntFile[] => {
  const bytes = privateAnt(3);

  return Array.from({ length: count }, (_, index) =>
    antFile(`${DOCS}/many/${String(index).padStart(4, "0")}.ant`, bytes)
  );
};

const FULL_BUT_ONE = MAX_ANT_FILES_BYTES / MIB - 1;

const fullPathOf = (index: number): string =>
  `${DOCS}/a${String(index).padStart(2, "0")}.ant`;

const filledAntFiles = (): KeptAntFile[] => {
  const small = privateAnt(4);
  const full = privateAntOfSize(MIB);

  return [
    ...Array.from({ length: FULL_BUT_ONE }, (_, index) =>
      antFile(fullPathOf(index + 1), full)
    ),
    antFile(fullPathOf(FULL_BUT_ONE + 1), privateAntOfSize(MIB - small.length)),
    antFile(fullPathOf(FULL_BUT_ONE + 2), full),
    antFile(`${DOCS}/b.ant`, small),
    antFile(`${DOCS}/c.ant`, small),
  ];
};

const importKey = (fill: number): Promise<CryptoKey> =>
  crypto.subtle.importKey(
    "raw",
    new Uint8Array(32).fill(fill),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"]
  );

const keysOf = async (
  fill: number
): Promise<{ listKey: CryptoKey; wallet: string }> => ({
  listKey: await importKey(fill),
  wallet: WALLET,
});

const plaintextOf = async (
  bytes: Uint8Array,
  key: CryptoKey
): Promise<string> =>
  Buffer.from(
    await crypto.subtle.decrypt(
      {
        additionalData: bytes.slice(0, SEALED_HEADER.length),
        iv: bytes.slice(SEALED_HEADER.length, LIST_HEADER_LENGTH),
        name: "AES-GCM",
      },
      key,
      bytes.slice(LIST_HEADER_LENGTH)
    )
  ).toString("utf8");

const seal = async (
  plaintext: string | Uint8Array,
  key: CryptoKey,
  additionalData: Uint8Array<ArrayBuffer> = SEALED_HEADER
): Promise<Uint8Array> => {
  const nonce = new Uint8Array(LIST_NONCE_LENGTH).fill(3);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { additionalData, iv: nonce, name: "AES-GCM" },
      key,
      typeof plaintext === "string"
        ? Uint8Array.from(Buffer.from(plaintext, "utf8"))
        : Uint8Array.from(plaintext)
    )
  );

  return Uint8Array.from([...SEALED_HEADER, ...nonce, ...sealed]);
};

const reasonOf = async (bytes: Uint8Array, key: CryptoKey): Promise<string> => {
  try {
    await openListPayload(bytes, key);
  } catch (error) {
    return isListPayloadError(error) ? error.reason : String(error);
  }

  return "opened";
};

const plaintextWith = async (
  changes: Record<string, unknown>
): Promise<string> => {
  const key = await importKey(7);
  const text = await plaintextOf(
    await buildListPayload(RECORDS, { listKey: key, wallet: WALLET }, SAVED_AT),
    key
  );

  return JSON.stringify({
    ...(JSON.parse(text) as Record<string, unknown>),
    ...changes,
  });
};

const reasonsWith = async (values: readonly unknown[]): Promise<string[]> => {
  const key = await importKey(7);
  const reasons: string[] = [];

  for (const value of values) {
    reasons.push(
      // eslint-disable-next-line no-await-in-loop
      await reasonOf(
        // eslint-disable-next-line no-await-in-loop
        await seal(await plaintextWith({ autonomiFiles: value }), key),
        key
      )
    );
  }

  return reasons;
};

const keptPaths = async (files: readonly KeptAntFile[]): Promise<string[]> => {
  const keys = await keysOf(7);
  const { autonomiFiles = [] } = await openListPayload(
    await buildListPayload(RECORDS, keys, SAVED_AT, files),
    keys.listKey
  );

  return autonomiFiles.map(({ path }) => path);
};

describe("the file list's bytes", () => {
  it("open as they were made: the records by path, the wallet, the time", async () => {
    const keys = await keysOf(7);
    const payload = await openListPayload(
      await buildListPayload(RECORDS, keys, SAVED_AT),
      keys.listKey
    );

    expect(payload.records).toStrictEqual([RECORDS[1], RECORDS[0]]);
    expect(payload.wallet).toBe(WALLET);
    expect(payload.savedAt).toBe(SAVED_AT);
  });

  it("begin with AOSL and the version, then a nonce of 12 bytes, fresh each time", async () => {
    const keys = await keysOf(7);
    const first = await buildListPayload(RECORDS, keys, SAVED_AT);
    const second = await buildListPayload(RECORDS, keys, SAVED_AT);
    const plaintext = await plaintextOf(first, keys.listKey);

    expect(Buffer.from(first.subarray(0, 5)).toString("latin1")).toBe(
      "AOSL\u0001"
    );
    expect(first).toHaveLength(
      LIST_HEADER_LENGTH + Buffer.byteLength(plaintext) + TAG_LENGTH
    );
    expect(
      Buffer.from(first.subarray(5, 17)).equals(
        Buffer.from(second.subarray(5, 17))
      )
    ).toBe(false);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
  });

  it("hold JSON with its fields in order, the records' too", async () => {
    const keys = await keysOf(7);
    const text = await plaintextOf(
      await buildListPayload(RECORDS, keys, SAVED_AT),
      keys.listKey
    );
    const { records } = JSON.parse(text) as {
      records: Record<string, unknown>[];
    };

    expect(text.startsWith(`{"version":1,"savedAt":${SAVED_AT},`)).toBe(true);
    expect(Object.keys(JSON.parse(text) as object)).toStrictEqual([
      "version",
      "savedAt",
      "wallet",
      "records",
      "manifest",
    ]);
    expect(Object.keys(records[0])).toStrictEqual([
      "path",
      "address",
      "blake3",
      "size",
      "mtimeMs",
      "uploadedAt",
      "contentType",
      "name",
    ]);
  });

  it("hold a private record with its DataMap where a public one's address goes, and no address", async () => {
    const keys = await keysOf(7);
    const secret = privateRecord(`${DOCS}/secret.pdf`, 8);
    const text = await plaintextOf(
      await buildListPayload([secret], keys, SAVED_AT),
      keys.listKey
    );
    const { records } = JSON.parse(text) as {
      records: Record<string, unknown>[];
    };

    expect(Object.keys(records[0])).toStrictEqual([
      "path",
      "dataMap",
      "blake3",
      "size",
      "mtimeMs",
      "uploadedAt",
      "contentType",
      "name",
    ]);
    expect(records[0].dataMap).toBe(secret.dataMap);
  });

  describe("the manifest in them", () => {
    it("is an Autonomi file of the same files: paths without the leading slash, sizes, public addresses", async () => {
      const keys = await keysOf(7);
      const { manifest } = await openListPayload(
        await buildListPayload(RECORDS, keys, SAVED_AT),
        keys.listKey
      );
      const text = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT),
        keys.listKey
      );
      const written = decodeManifest(
        Buffer.from(
          (JSON.parse(text) as { manifest: string }).manifest,
          "base64"
        )
      );

      expect(manifest).toStrictEqual(written);
      expect(manifest.entries).toStrictEqual([
        {
          path: "Users/Public/Desktop/photo.jpg",
          size: 101,
          source: { address: hex64(1), kind: "public" },
        },
        {
          path: "Users/Public/Documents/report.pdf",
          size: 102,
          source: { address: hex64(2), kind: "public" },
        },
      ]);
    });

    it("repairs a name the portable rules refuse, which the records keep as it is", async () => {
      const keys = await keysOf(7);
      const odd = record(`${DOCS}/what?.txt`, 3);
      const { manifest, records } = await openListPayload(
        await buildListPayload([odd], keys, SAVED_AT),
        keys.listKey
      );

      expect(manifest.entries[0].path).toBe("Users/Public/Documents/what_.txt");
      expect(records[0].path).toBe(`${DOCS}/what?.txt`);
    });

    it("names the files by their addresses alone, once each, where names clash", async () => {
      const keys = await keysOf(7);
      const { manifest, records } = await openListPayload(
        await buildListPayload(
          [
            record(`${DOCS}/Notes.txt`, 4),
            record(`${DOCS}/notes.txt`, 4),
            record(`${DOCS}/other.txt`, 5),
          ],
          keys,
          SAVED_AT
        ),
        keys.listKey
      );

      expect(manifest.entries).toStrictEqual([
        { size: 104, source: { address: hex64(4), kind: "public" } },
        { size: 105, source: { address: hex64(5), kind: "public" } },
      ]);
      expect(records).toHaveLength(3);
    });

    it("lists a private file as an Embedded entry named by its path, holding the DataMap its record keeps", async () => {
      const keys = await keysOf(7);
      const secret = privateRecord(`${DOCS}/secret.pdf`, 8, {
        contentType: "application/pdf",
      });
      const { manifest, records } = await openListPayload(
        await buildListPayload([...RECORDS, secret], keys, SAVED_AT),
        keys.listKey
      );

      expect(records).toStrictEqual([RECORDS[1], RECORDS[0], secret]);
      expect(manifest.entries[2]).toStrictEqual({
        path: "Users/Public/Documents/secret.pdf",
        size: 108,
        source: { chunks: new Uint8Array(68).fill(8), kind: "embedded" },
      });
    });

    it("keeps in the records alone a private file whose path is left without a usable name, the others named still", async () => {
      const keys = await keysOf(7);
      const unnamed = privateRecord(`${DOCS}/...`, 9);
      const { manifest, records } = await openListPayload(
        await buildListPayload([RECORDS[0], unnamed], keys, SAVED_AT),
        keys.listKey
      );

      expect(manifest.entries.map(({ path }) => path)).toStrictEqual([
        "Users/Public/Documents/report.pdf",
      ]);
      expect(records).toStrictEqual([unnamed, RECORDS[0]]);
    });

    it("leaves a private file out of the manifest where names clash, the records keeping it", async () => {
      const keys = await keysOf(7);
      const { manifest, records } = await openListPayload(
        await buildListPayload(
          [
            record(`${DOCS}/Notes.txt`, 4),
            record(`${DOCS}/notes.txt`, 4),
            privateRecord(`${DOCS}/secret.pdf`, 8),
          ],
          keys,
          SAVED_AT
        ),
        keys.listKey
      );

      expect(manifest.entries).toStrictEqual([
        { size: 104, source: { address: hex64(4), kind: "public" } },
      ]);
      expect(records.map(({ path }) => path)).toStrictEqual([
        `${DOCS}/Notes.txt`,
        `${DOCS}/notes.txt`,
        `${DOCS}/secret.pdf`,
      ]);
    });
  });

  describe("what is refused", () => {
    it("another wallet's key", async () => {
      const keys = await keysOf(7);
      const bytes = await buildListPayload(RECORDS, keys, SAVED_AT);

      await expect(reasonOf(bytes, await importKey(8))).resolves.toBe("key");
    });

    it("a byte changed anywhere: the header, the nonce, the ciphertext, the tag", async () => {
      const keys = await keysOf(7);
      const bytes = await buildListPayload(RECORDS, keys, SAVED_AT);
      const reasons: string[] = [];

      for (const at of [0, 4, 5, 16, 17, bytes.length - 1]) {
        const changed = Uint8Array.from(bytes);

        changed[at] ^= 0x01; // eslint-disable-line no-bitwise
        // eslint-disable-next-line no-await-in-loop
        reasons.push(await reasonOf(changed, keys.listKey));
      }

      expect(reasons).toStrictEqual([
        "not-a-list",
        "version",
        "key",
        "key",
        "key",
        "key",
      ]);
    });

    it("a header the cipher was not given: the magic and version are authenticated", async () => {
      const key = await importKey(7);
      const unbound = await seal(
        await plaintextWith({}),
        key,
        new Uint8Array(0)
      );

      await expect(
        reasonOf(await seal(await plaintextWith({}), key), key)
      ).resolves.toBe("opened");
      await expect(reasonOf(unbound, key)).resolves.toBe("key");
    });

    it("more than 16 MB, before anything is decrypted", async () => {
      const keys = await keysOf(7);
      const decrypt = jest.spyOn(crypto.subtle, "decrypt");
      const large = new Uint8Array(MAX_LIST_PAYLOAD_BYTES + 1);

      large.set(await buildListPayload(RECORDS, keys, SAVED_AT));

      await expect(reasonOf(large, keys.listKey)).resolves.toBe("too-large");
      expect(decrypt).not.toHaveBeenCalled();

      decrypt.mockRestore();
    });

    it("too few bytes for a nonce and a tag", async () => {
      const keys = await keysOf(7);

      await expect(
        reasonOf(
          Uint8Array.from([...SEALED_HEADER, ...new Uint8Array(20)]),
          keys.listKey
        )
      ).resolves.toBe("invalid");
    });

    it("a plaintext that is not a list of the OS's", async () => {
      const key = await importKey(7);
      const [validRecord] = RECORDS;
      const { manifest } = JSON.parse(await plaintextWith({})) as {
        manifest: string;
      };
      const plaintexts = [
        "not JSON",
        "[]",
        await plaintextWith({ version: 2 }),
        await plaintextWith({ savedAt: "today" }),
        await plaintextWith({ wallet: "0xABC" }),
        await plaintextWith({ records: [{ ...validRecord, address: "no" }] }),
        await plaintextWith({ records: [validRecord, validRecord] }),
        await plaintextWith({ manifest: "not base64!" }),
        await plaintextWith({
          manifest: `${manifest.slice(0, 4)} ${manifest.slice(4)}`,
        }),
        await plaintextWith({
          manifest: Buffer.from("AOSL").toString("base64"),
        }),
      ];
      const reasons: string[] = [];

      for (const plaintext of plaintexts) {
        // eslint-disable-next-line no-await-in-loop
        reasons.push(await reasonOf(await seal(plaintext, key), key));
      }

      expect(reasons).toStrictEqual([
        "invalid",
        "invalid",
        "version",
        "invalid",
        "invalid",
        "invalid",
        "invalid",
        "invalid",
        "invalid",
        "invalid",
      ]);
    });
  });

  describe("what else is refused", () => {
    it("text that is not UTF-8, even where JSON would read it", async () => {
      const key = await importKey(7);
      const text = await plaintextWith({
        records: [record(`${DOCS}/\u00FF.txt`, 7)],
      });
      const bytes = Buffer.from(text, "utf8");
      const at = bytes.indexOf(Buffer.from("\u00FF", "utf8"));

      const broken = Buffer.concat([
        bytes.subarray(0, at),
        Buffer.from([0xff]),
        bytes.subarray(at + 2),
      ]);

      await expect(reasonOf(await seal(text, key), key)).resolves.toBe(
        "opened"
      );
      await expect(reasonOf(await seal(broken, key), key)).resolves.toBe(
        "invalid"
      );
    });

    it("more records than the OS keeps", async () => {
      const key = await importKey(7);
      const many = Array.from({ length: MAX_SYNC_RECORDS + 1 }, (_, index) =>
        record(`${DOCS}/file ${index}.txt`, index)
      );

      await expect(
        reasonOf(await seal(await plaintextWith({ records: many }), key), key)
      ).resolves.toBe("invalid");
    });
  });

  describe("the records it is made of", () => {
    it("are a wallet's, its address in lower case", async () => {
      const keys = await keysOf(7);
      const { wallet } = await openListPayload(
        await buildListPayload(
          RECORDS,
          { ...keys, wallet: WALLET.toUpperCase().replace("0X", "0x") },
          SAVED_AT
        ),
        keys.listKey
      );

      expect(wallet).toBe(WALLET);
    });

    it("leave out what is not a record, and keep a path's latest upload", async () => {
      const keys = await keysOf(7);
      const later = record(`${DESKTOP}/photo.jpg`, 9);
      const { records } = await openListPayload(
        await buildListPayload(
          [
            ...RECORDS,
            later,
            { ...record(`${DOCS}/bad.txt`, 6), blake3: "not a hash" },
          ],
          keys,
          SAVED_AT
        ),
        keys.listKey
      );

      expect(records).toStrictEqual([later, RECORDS[0]]);
    });

    it("are the MAX_SYNC_RECORDS uploaded last, at most", async () => {
      const keys = await keysOf(7);
      const many = Array.from({ length: MAX_SYNC_RECORDS + 1 }, (_, index) =>
        record(`${DOCS}/file ${index}.txt`, index)
      );
      const { records } = await openListPayload(
        await buildListPayload(many, keys, SAVED_AT),
        keys.listKey
      );

      expect(records).toHaveLength(MAX_SYNC_RECORDS);
      expect(records.some(({ path }) => path === `${DOCS}/file 0.txt`)).toBe(
        false
      );
    });

    it("never make a list over 16 MB", async () => {
      const keys = await keysOf(7);
      const long = "x".repeat(4000);
      const many = Array.from({ length: 2200 }, (_, index) =>
        record(`${DOCS}/${long}${index}`, index, { name: long })
      );
      let reason = "made";

      try {
        await buildListPayload(many, keys, SAVED_AT);
      } catch (error) {
        reason = isListPayloadError(error) ? error.reason : String(error);
      }

      expect(reason).toBe("too-large");
    });
  });

  describe("the Autonomi files in them", () => {
    it("open as they were given, by path, each with its bytes", async () => {
      const keys = await keysOf(7);
      const { autonomiFiles } = await openListPayload(
        await buildListPayload(RECORDS, keys, SAVED_AT, [KEY_B, KEY_A]),
        keys.listKey
      );

      expect(autonomiFiles).toStrictEqual([KEY_A, KEY_B]);
    });

    it("come last, each its bytes in base64, then its path", async () => {
      const keys = await keysOf(7);
      const text = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT, [KEY_A]),
        keys.listKey
      );
      const value = JSON.parse(text) as {
        autonomiFiles: Record<string, unknown>[];
      };

      expect(Object.keys(value)).toStrictEqual([
        "version",
        "savedAt",
        "wallet",
        "records",
        "manifest",
        "autonomiFiles",
      ]);
      expect(Object.keys(value.autonomiFiles[0])).toStrictEqual([
        "ant",
        "path",
      ]);
      expect(value.autonomiFiles).toStrictEqual([ENTRY_A]);
    });

    it("are not written when there are none: the list is the one made without them, and reads as none", async () => {
      const keys = await keysOf(7);
      const without = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT),
        keys.listKey
      );
      const none = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT, []),
        keys.listKey
      );
      const publicOnly = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT, [
          antFile(`${DESKTOP}/photo.jpg.ant`, publicAnt(1)),
        ]),
        keys.listKey
      );
      const { autonomiFiles } = await openListPayload(
        await buildListPayload(RECORDS, keys, SAVED_AT),
        keys.listKey
      );

      expect([none, publicOnly]).toStrictEqual([without, without]);
      expect(without).not.toContain("autonomiFiles");
      expect(autonomiFiles).toStrictEqual([]);
    });

    it("leave out a public Autonomi file, bytes that are no Autonomi file, and a path that is not an Autonomi file's own", async () => {
      await expect(
        keptPaths([
          antFile(`${DESKTOP}/photo.jpg.ant`, publicAnt(1)),
          antFile(
            `${DESKTOP}/garbled.ant`,
            Uint8Array.from(Buffer.from("garbled"))
          ),
          antFile(`${DESKTOP}/empty.ant`, new Uint8Array(0)),
          antFile("Users/Public/Desktop/relative.ant", privateAnt(3)),
          antFile(`${DESKTOP}/../Desktop/dotted.ant`, privateAnt(3)),
          antFile(`${DESKTOP}/slashed.ant/`, privateAnt(3)),
          antFile(`${DESKTOP}/secret.pdf`, privateAnt(3)),
          KEY_A,
        ])
      ).resolves.toStrictEqual([KEY_A.path]);
    });

    it("keep one at a path given twice: the first that holds a key", async () => {
      const keys = await keysOf(7);
      const other = antFile(KEY_A.path, privateAnt(3));
      const openWith = async (
        files: KeptAntFile[]
      ): Promise<KeptAntFile[] | undefined> =>
        (
          await openListPayload(
            await buildListPayload(RECORDS, keys, SAVED_AT, files),
            keys.listKey
          )
        ).autonomiFiles;

      await expect(openWith([KEY_A, other])).resolves.toStrictEqual([KEY_A]);
      await expect(
        openWith([antFile(KEY_A.path, publicAnt(1)), other])
      ).resolves.toStrictEqual([other]);
    });

    it("are MAX_ANT_FILE_BYTES each at most", async () => {
      await expect(
        keptPaths([
          antFile(
            `${DOCS}/bigger.ant`,
            privateAntOfSize(MAX_ANT_FILE_BYTES + 1)
          ),
          antFile(`${DOCS}/big.ant`, privateAntOfSize(MAX_ANT_FILE_BYTES)),
        ])
      ).resolves.toStrictEqual([`${DOCS}/big.ant`]);
    });

    it("are MAX_ANT_FILES at most: the first by path", async () => {
      const many = manyAntFiles(MAX_ANT_FILES + 1);
      const paths = await keptPaths([...many].reverse());

      expect(paths).toHaveLength(MAX_ANT_FILES);
      expect(paths).toStrictEqual(
        many.slice(0, MAX_ANT_FILES).map(({ path }) => path)
      );
    });

    it("are MAX_ANT_FILES_BYTES together at most, by path: a smaller one after one left out is kept", async () => {
      const keys = await keysOf(7);
      const { autonomiFiles = [] } = await openListPayload(
        await buildListPayload(RECORDS, keys, SAVED_AT, filledAntFiles()),
        keys.listKey
      );

      expect(autonomiFiles.map(({ path }) => path)).toStrictEqual([
        ...Array.from({ length: FULL_BUT_ONE + 1 }, (_, index) =>
          fullPathOf(index + 1)
        ),
        `${DOCS}/b.ant`,
      ]);
      expect(
        autonomiFiles.reduce((total, { bytes }) => total + bytes.length, 0)
      ).toBe(MAX_ANT_FILES_BYTES);
    });

    describe("read strictly", () => {
      it("refuse a field that is not a list of them, or an entry that is not one", async () => {
        await expect(
          reasonsWith([
            {},
            "x",
            // eslint-disable-next-line unicorn/no-null -- JSON's null
            null,
            1,
            [ENTRY_A, "x"],
            // eslint-disable-next-line unicorn/no-null -- JSON's null
            [ENTRY_A, null],
            [[ENTRY_A.ant, ENTRY_A.path]],
          ])
        ).resolves.toStrictEqual(invalids(7));
      });

      it("refuse a path that is not an Autonomi file's own, as the OS writes one", async () => {
        await expect(
          reasonsWith(
            [
              undefined,
              5,
              "Users/Public/Desktop/secret.pdf.ant",
              `${DESKTOP}/./secret.pdf.ant`,
              `${DESKTOP}//secret.pdf.ant`,
              `${DESKTOP}/secret.pdf.ant/`,
              `${DESKTOP}/../Desktop/secret.pdf.ant`,
              `${DESKTOP}/secret.pdf`,
              `${DESKTOP}/secret\u0000.ant`,
            ].map((path) => [{ ant: ENTRY_A.ant, path }])
          )
        ).resolves.toStrictEqual(invalids(9));
      });

      it("refuse bytes not written as the OS writes them: base64, exactly", async () => {
        await expect(
          reasonsWith(
            [
              undefined,
              5,
              "not base64!",
              `${ENTRY_A.ant.slice(0, 4)} ${ENTRY_A.ant.slice(4)}`,
              `${ENTRY_A.ant}=`,
              `${ENTRY_A.ant}\n`,
            ].map((ant) => [{ ant, path: ENTRY_A.path }])
          )
        ).resolves.toStrictEqual(invalids(6));
      });

      it("refuse bytes that hold no private file's key, or more than MAX_ANT_FILE_BYTES of them", async () => {
        await expect(
          reasonsWith(
            [
              new Uint8Array(0),
              publicAnt(1),
              Uint8Array.from(Buffer.from("garbled")),
              privateAntOfSize(MAX_ANT_FILE_BYTES + 1),
              privateAntOfSize(MAX_ANT_FILE_BYTES),
            ].map((bytes) => [entryOf(antFile(ENTRY_A.path, bytes))])
          )
        ).resolves.toStrictEqual([...invalids(4), "opened"]);
      });

      it("refuse a path twice, more than MAX_ANT_FILES, or more than MAX_ANT_FILES_BYTES together", async () => {
        const full = privateAntOfSize(MIB);
        const fullAt = (count: number): { ant: string; path: string }[] =>
          Array.from({ length: count }, (_, index) =>
            entryOf(antFile(`${DOCS}/full ${index}.ant`, full))
          );

        await expect(
          reasonsWith([
            [ENTRY_A, entryOf(antFile(KEY_A.path, privateAnt(3)))],
            manyAntFiles(MAX_ANT_FILES + 1).map(entryOf),
            fullAt(MAX_ANT_FILES_BYTES / MIB + 1),
            manyAntFiles(MAX_ANT_FILES).map(entryOf),
            fullAt(MAX_ANT_FILES_BYTES / MIB),
          ])
        ).resolves.toStrictEqual([...invalids(3), "opened", "opened"]);
      });

      it("read a list of none, or without the field, as none", async () => {
        const key = await importKey(7);
        const opened = await Promise.all(
          [[], undefined].map(async (autonomiFiles) =>
            openListPayload(
              await seal(await plaintextWith({ autonomiFiles }), key),
              key
            )
          )
        );

        expect(opened.map(({ autonomiFiles }) => autonomiFiles)).toStrictEqual([
          [],
          [],
        ]);
      });
    });
  });

  describe("the apps and the catalogs in them", () => {
    const APP: SavedApp = {
      address: hex64(0xa1),
      autoAccept: ["links"],
      files: [
        {
          bytes: Uint8Array.from(Buffer.from('{"stars":3}')),
          mtimeMs: 1_700_000_000_000,
          path: "catalogs/stars.json",
        },
      ],
      grants: { links: true, storage: true },
      id: "star-chart",
      name: "Star Chart",
      packHash: hex64(0xa2),
      publisher: "Sky Maps",
      publisherKey: Buffer.alloc(32, 2).toString("base64url"),
      source: "autonomi",
      storage: { zoom: "2" },
      version: "1.2.0",
    };
    const CATALOG: SavedCatalog = {
      address: hex64(0xc1),
      lasting: true,
      title: "Games",
    };

    it("come after the Autonomi files and open as they were given: the apps with their data, the catalogs", async () => {
      const keys = await keysOf(7);
      const bytes = await buildListPayload(RECORDS, keys, SAVED_AT, [KEY_A], {
        apps: [APP],
        catalogs: [CATALOG],
      });
      const value = JSON.parse(await plaintextOf(bytes, keys.listKey)) as {
        apps: Record<string, unknown>[];
      };
      const payload = await openListPayload(bytes, keys.listKey);

      expect(Object.keys(value)).toStrictEqual([
        "version",
        "savedAt",
        "wallet",
        "records",
        "manifest",
        "autonomiFiles",
        "apps",
        "catalogs",
      ]);
      expect(value.apps[0].files).toStrictEqual([
        {
          data: Buffer.from('{"stars":3}').toString("base64"),
          mtimeMs: 1_700_000_000_000,
          path: "catalogs/stars.json",
        },
      ]);
      expect([payload.apps, payload.catalogs]).toStrictEqual([
        [APP],
        [CATALOG],
      ]);
      expect(payload.records).toStrictEqual([RECORDS[1], RECORDS[0]]);
    });

    it("are not written when there are none, and a list made before them reads as none", async () => {
      const keys = await keysOf(7);
      const without = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT),
        keys.listKey
      );
      const none = await plaintextOf(
        await buildListPayload(RECORDS, keys, SAVED_AT, [], {
          apps: [],
          catalogs: [],
        }),
        keys.listKey
      );
      const { apps, catalogs } = await openListPayload(
        await buildListPayload(RECORDS, keys, SAVED_AT),
        keys.listKey
      );

      expect(none).toBe(without);
      expect(without).not.toMatch(/"apps"|"catalogs"/);
      expect([apps, catalogs]).toStrictEqual([[], []]);
    });

    it("pass by an app or a catalog this OS does not read, the list's files coming back all the same", async () => {
      const key = await importKey(7);
      const payload = await openListPayload(
        await seal(
          await plaintextWith({
            apps: [{ id: "broken" }, savedAppFields(APP)],
            catalogs: "none",
          }),
          key
        ),
        key
      );

      expect([payload.apps, payload.catalogs]).toStrictEqual([[APP], []]);
      expect(payload.records).toHaveLength(RECORDS.length);
    });

    it("are kept without the apps' data where it would take the list over 16 MB, which names it as left out", async () => {
      const keys = await keysOf(7);
      const long = "x".repeat(4000);
      const many = Array.from({ length: 1500 }, (_, index) =>
        record(`${DOCS}/${long}${index}`, index, { name: long })
      );
      const heavy: SavedApp = {
        ...APP,
        files: Array.from({ length: 20 }, (_, index) => ({
          bytes: new Uint8Array(256 * 1024).fill(index),
          mtimeMs: 1,
          path: `data/${index}.bin`,
        })),
      };
      const payload = await openListPayload(
        await buildListPayload(many, keys, SAVED_AT, [], { apps: [heavy] }),
        keys.listKey
      );

      expect(payload.records).toHaveLength(1500);
      expect(payload.apps).toStrictEqual([
        {
          ...(({ files: _files, storage: _storage, ...rest }) => rest)(heavy),
          files: [],
          leftOut: {
            files: 20,
            paths: Array.from(
              { length: 20 },
              (_, index) => `data/${index}.bin`
            ),
            settings: true,
          },
        },
      ]);
    });
  });
});
