import {
  type AntDataMap,
  CHUNK_RECORD_LENGTH,
  encodeDataMap,
} from "utils/apps/antManifest";
import {
  antSourceOf,
  dataMapBytesOf,
  isPrivateUpload,
  MAX_DATA_MAP_TEXT_LENGTH,
  privateUploadOf,
  toUploadedFile,
  type UploadedFile,
  uploadedFileOf,
  uploadedFileOfSource,
  uploadKeyOf,
} from "utils/apps/uploadedFile";


const ADDRESS = "ab".repeat(32);
const fromHex = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text, "hex"));
const base64 = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString("base64");

const CHUNKS = fromHex(`${"22".repeat(32)}${"33".repeat(32)}00000102`);
const DATA_MAP: AntDataMap = { chunks: CHUNKS, kind: "embedded" };
const DATA_MAP_BYTES = encodeDataMap(DATA_MAP);
const DATA_MAP_TEXT = base64(DATA_MAP_BYTES);
const SHRUNK: AntDataMap = { child: 1, chunks: CHUNKS, kind: "embedded" };
const SHRUNK_TEXT = base64(encodeDataMap(SHRUNK));
const PUBLIC: UploadedFile = { address: ADDRESS };
const PRIVATE: UploadedFile = { dataMap: DATA_MAP_TEXT };

const recordsOf = (count: number): Uint8Array =>
  encodeDataMap({
    chunks: new Uint8Array(CHUNK_RECORD_LENGTH * count),
    kind: "embedded",
  });

describe("where an upload is read from", () => {
  describe("a public file, by its address, and a private one, by its DataMap", () => {
    it("are told apart by the DataMap, and compared by the address or the DataMap", () => {
      expect(isPrivateUpload(PUBLIC)).toBe(false);
      expect(isPrivateUpload(PRIVATE)).toBe(true);
      expect(uploadKeyOf(PUBLIC)).toBe(ADDRESS);
      expect(uploadKeyOf(PRIVATE)).toBe(DATA_MAP_TEXT);
    });

    it("are all that is taken of a record or an outcome that says more", () => {
      const publicOutcome: UploadedFile & { status: string } = {
        ...PUBLIC,
        status: "uploaded",
      };
      const privateOutcome: UploadedFile & { status: string } = {
        ...PRIVATE,
        status: "uploaded",
      };

      expect(uploadedFileOf(publicOutcome)).toStrictEqual(PUBLIC);
      expect(uploadedFileOf(privateOutcome)).toStrictEqual(PRIVATE);
    });
  });

  describe("a DataMap in base64", () => {
    it("is the SDK's bytes in one form, which gives the bytes back", () => {
      expect(privateUploadOf(DATA_MAP_BYTES)).toStrictEqual(PRIVATE);
      expect(dataMapBytesOf(DATA_MAP_TEXT)).toStrictEqual(DATA_MAP_BYTES);
      expect(SHRUNK_TEXT.endsWith("==")).toBe(true);
      expect(dataMapBytesOf(SHRUNK_TEXT)).toStrictEqual(encodeDataMap(SHRUNK));
    });

    it("is refused empty, or as text that is not base64; what the bytes hold is not read, as a key is kept whatever it holds", () => {
      expect(dataMapBytesOf("")).toBeUndefined();
      expect(dataMapBytesOf("a-b_")).toBeUndefined();
      expect(
        dataMapBytesOf(base64(Buffer.from("a text, not a DataMap")))
      ).toStrictEqual(Uint8Array.from(Buffer.from("a text, not a DataMap")));
      expect(
        dataMapBytesOf(base64(Uint8Array.from([...DATA_MAP_BYTES, 0xc0])))
      ).toStrictEqual(Uint8Array.from([...DATA_MAP_BYTES, 0xc0]));
    });

    it("is refused in any other base64 of the same bytes: whitespace in it, padding missing, trailing bits set", () => {
      const wrapped = `${SHRUNK_TEXT.slice(0, 76)}\r\n${SHRUNK_TEXT.slice(76)}`;
      const unpadded = SHRUNK_TEXT.slice(0, -2);
      const bitsSet = `${SHRUNK_TEXT.slice(0, -3)}R==`;
      const bytes = Buffer.from(SHRUNK_TEXT, "base64");

      expect(
        [wrapped, unpadded, bitsSet].map((text) =>
          Buffer.from(text, "base64").equals(bytes)
        )
      ).toStrictEqual([true, true, true]);
      expect(dataMapBytesOf(wrapped)).toBeUndefined();
      expect(dataMapBytesOf(unpadded)).toBeUndefined();
      expect(dataMapBytesOf(bitsSet)).toBeUndefined();
    });

    it(`is kept up to ${MAX_DATA_MAP_TEXT_LENGTH} characters, and refused past that, a DataMap all the same`, () => {
      let count = 9500;

      while (base64(recordsOf(count + 1)).length <= MAX_DATA_MAP_TEXT_LENGTH) {
        count += 1;
      }

      const within = base64(recordsOf(count));
      const over = base64(recordsOf(count + 1));

      expect(within.length).toBeLessThanOrEqual(MAX_DATA_MAP_TEXT_LENGTH);
      expect(over.length).toBeGreaterThan(MAX_DATA_MAP_TEXT_LENGTH);
      expect(dataMapBytesOf(within)?.length).toBe(recordsOf(count).length);
      expect(dataMapBytesOf(over)).toBeUndefined();
    });
  });

  describe("what a record or an outcome holds", () => {
    it("is an address of 64 lower-case hex digits alone, or a DataMap alone", () => {
      expect(toUploadedFile({ address: ADDRESS })).toStrictEqual(PUBLIC);
      expect(
        toUploadedFile({ address: ADDRESS, dataMap: undefined })
      ).toStrictEqual(PUBLIC);
      expect(toUploadedFile({ dataMap: DATA_MAP_TEXT })).toStrictEqual(PRIVATE);
      expect(
        toUploadedFile({ address: undefined, dataMap: DATA_MAP_TEXT })
      ).toStrictEqual(PRIVATE);
    });

    it("is nothing with both, with neither, with an upper-case address or one of 63 digits", () => {
      expect(
        toUploadedFile({ address: ADDRESS, dataMap: DATA_MAP_TEXT })
      ).toBeUndefined();
      expect(toUploadedFile({})).toBeUndefined();
      expect(
        toUploadedFile({ address: ADDRESS.toUpperCase() })
      ).toBeUndefined();
      expect(toUploadedFile({ address: ADDRESS.slice(1) })).toBeUndefined();
    });

    it("is nothing with a DataMap in another base64 than its own, or an address or a DataMap that is not text", () => {
      expect(toUploadedFile({ dataMap: ` ${DATA_MAP_TEXT}` })).toBeUndefined();
      expect(toUploadedFile({ address: 7 })).toBeUndefined();
      expect(toUploadedFile({ dataMap: DATA_MAP_BYTES })).toBeUndefined();
    });
  });

  describe("an upload as an Autonomi file's entry", () => {
    it("is a Public entry's address, or an Embedded entry's DataMap, and back", () => {
      expect(antSourceOf(PUBLIC)).toStrictEqual({
        address: ADDRESS,
        kind: "public",
      });
      expect(antSourceOf(PRIVATE)).toStrictEqual(DATA_MAP);
      expect(antSourceOf({ dataMap: SHRUNK_TEXT })).toStrictEqual(SHRUNK);
      expect(
        uploadedFileOfSource({ address: ADDRESS, kind: "public" })
      ).toStrictEqual(PUBLIC);
      expect(uploadedFileOfSource(SHRUNK)).toStrictEqual({
        dataMap: SHRUNK_TEXT,
      });
    });

    it("cannot be named by a DataMap that is not base64 (a TypeError), nor by bytes this OS cannot read as one (the manifest's error)", () => {
      expect(() => antSourceOf({ dataMap: "not base64!" })).toThrow(TypeError);
      expect(() => antSourceOf({ dataMap: "AAAA" })).toThrow(
        expect.objectContaining({ name: "AntManifestError" }) as Error
      );
    });
  });
});
