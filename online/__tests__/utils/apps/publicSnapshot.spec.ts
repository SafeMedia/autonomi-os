import { encodeDataMap } from "utils/apps/antManifest";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import type * as ListPointerModule from "utils/apps/listPointer";
import {
  loadedText,
  loadPublicSnapshot,
  NOT_A_SNAPSHOT_TEXT,
  NOT_ADDRESS_TEXT,
  NOT_FOUND_TEXT,
  parsePublicSnapshot,
  PRIVATE_TEXT,
  publicRecordsOf,
  publicSnapshotText,
} from "utils/apps/publicSnapshot";
import { resetRestore, restoreSnapshot } from "utils/apps/restoreList";


const FILE = "a".repeat(64);
const POINTER = "b".repeat(64);
const LIST = "c".repeat(64);
const RECORD = {
  address: "d".repeat(64),
  blake3: "e".repeat(64),
  contentType: "image/png",
  mtimeMs: 5,
  name: "photo.png",
  path: "/Users/Public/Pictures/photo.png",
  size: 10,
  uploadedAt: 6,
};
const PRIVATE = {
  blake3: "f".repeat(64),
  contentType: "application/pdf",
  dataMap: Buffer.from(
    encodeDataMap({ chunks: new Uint8Array(68).fill(9), kind: "embedded" })
  ).toString("base64"),
  mtimeMs: 8,
  name: "secret.pdf",
  path: "/Users/Public/Documents/secret.pdf",
  size: 12,
  uploadedAt: 9,
};

const mockNetwork = new Map<string, Uint8Array>();
const mockPointers = new Map<string, string>();

jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => {
  const actual = jest.requireActual<typeof AutonomiSource>(
    "utils/apps/autonomiSource"
  );

  return {
    ...actual,
    downloadFromAutonomi: (file: AutonomiSource.AutonomiFileRef) => {
      const bytes =
        typeof file === "string" ? mockNetwork.get(file) : undefined;

      if (bytes) return Promise.resolve(bytes);

      const error = Object.assign(new Error("Not found"), {
        name: "AutonomiDownloadError",
        reason: "not-found",
      });

      return Promise.reject(error);
    },
  };
});
jest.mock<Partial<typeof ListPointerModule>>("utils/apps/listPointer", () => ({
  readListAddress: (address: string) =>
    Promise.resolve(mockPointers.get(address)) as Promise<null | string>,
}));

const bytesOf = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text));

describe("a public OS snapshot", () => {
  beforeEach(() => {
    mockNetwork.clear();
    mockPointers.clear();
  });

  it("is the files' records as JSON, which read back as a list for the Restore files window", () => {
    const text = publicSnapshotText([RECORD], "Mine", 7);
    const list = parsePublicSnapshot(text, FILE);

    expect(list).toStrictEqual({
      listAddress: FILE,
      records: [RECORD],
      savedAt: 7,
      title: "Mine",
      wallet: "",
    });
  });

  it("leaves private files out, their DataMaps nowhere in it", () => {
    const text = publicSnapshotText([PRIVATE, RECORD], "Mine", 7);

    expect(publicRecordsOf([PRIVATE, RECORD])).toStrictEqual([RECORD]);
    expect(text).not.toContain(PRIVATE.dataMap);
    expect(text).not.toContain(PRIVATE.path);
    expect(parsePublicSnapshot(text, FILE)).toMatchObject({
      records: [RECORD],
    });
  });

  it("refuses what is not one, or a file in it the OS cannot read", () => {
    expect([
      parsePublicSnapshot("not json", FILE),
      parsePublicSnapshot('{"files": []}', FILE),
      parsePublicSnapshot(
        JSON.stringify({ autonomiOsSnapshot: 1, files: [{ path: "x" }] }),
        FILE
      ),
    ]).toStrictEqual([
      NOT_A_SNAPSHOT_TEXT,
      NOT_A_SNAPSHOT_TEXT,
      `${NOT_A_SNAPSHOT_TEXT} One of its files is not one the OS can read.`,
    ]);
  });

  it("loads by its file's address, or a pointer's, and hands the list to the Restore files window", async () => {
    mockNetwork.set(LIST, bytesOf(publicSnapshotText([RECORD], "Shared", 7)));
    mockPointers.set(POINTER, LIST);

    await expect(
      loadPublicSnapshot(`autonomi://${LIST}`)
    ).resolves.toMatchObject({
      status: "loaded",
      text: loadedText(1),
    });
    await expect(loadPublicSnapshot(POINTER)).resolves.toMatchObject({
      status: "loaded",
    });
    expect(restoreSnapshot().list?.title).toBe("Shared");
  });

  it("says what is wrong: no address, nothing there, or a wallet's private snapshot", async () => {
    mockNetwork.set(FILE, Uint8Array.from([0x41, 0x4f, 0x53, 0x4c, 1, 2, 3]));

    await expect(
      Promise.all(
        ["nope", POINTER, FILE].map(
          async (text) => (await loadPublicSnapshot(text)).text
        )
      )
    ).resolves.toStrictEqual([NOT_ADDRESS_TEXT, NOT_FOUND_TEXT, PRIVATE_TEXT]);
  });

  it("hands a wallet's private snapshot back with its file's address and bytes, through a pointer too, for that wallet to open", async () => {
    const sealed = Uint8Array.from([0x41, 0x4f, 0x53, 0x4c, 1, 2, 3]);

    resetRestore();
    mockNetwork.set(LIST, sealed);
    mockPointers.set(POINTER, LIST);

    await expect(
      Promise.all([loadPublicSnapshot(LIST), loadPublicSnapshot(POINTER)])
    ).resolves.toStrictEqual([
      { address: LIST, bytes: sealed, status: "private", text: PRIVATE_TEXT },
      { address: LIST, bytes: sealed, status: "private", text: PRIVATE_TEXT },
    ]);
    expect(restoreSnapshot().list).toBeUndefined();
  });
});
