import { ReadableStream } from "node:stream/web";
import { type SearchEntry } from "components/apps/AutonomiBrowser/search";
import {
  chunksText,
  failureText,
  type Fingerprint,
  knownEntryOf,
  knownText,
  MAX_SCAN_BYTES,
  MAX_SCAN_BYTES_TOUCH,
  privateDataMapOf,
  progressOf,
  progressText,
  readBlob,
  recordFactsOf,
  recordText,
  type ScanItem,
  sizeProblemOf,
  TOO_LARGE_TEXT,
  TOO_SMALL_TEXT,
} from "components/apps/AutoScan/functions";
import { decodeDataMap } from "utils/apps/antManifest";
import { type SyncRecord } from "utils/apps/fileSync";

const CORE_CASES = [
  {
    address: "60958d86687f641d6fbe4a49c1666269bda4ac131febf7ef52ee05c13e88769f",
    chunks: [
      {
        address:
          "f0aa6062be79c9bcd47097eb6355ca565d174bdc35129f4a764e8c19115fcd42",
        index: 0,
        size: 1666,
        source:
          "e7ee1015f73d2f8c89660e9d6a458d0b744024186434dbf11d16e8d2a1f69fae",
      },
      {
        address:
          "caa731f2b65d03cac0f0c207161629d5be43c1f002ea19f874afa5a2aafa51f2",
        index: 1,
        size: 1666,
        source:
          "e6bb3223ceda11258fe1f4a4146f6c4c182f24ef7a928f5ad2bb05a5f9664098",
      },
      {
        address:
          "3948352b82f7d40cc4139162c392640e389658c2c8449de19451526f292e6498",
        index: 2,
        size: 1668,
        source:
          "b3fe1a1404f582d11d6721833b4f581707a422a58c2cd3bbd14d2898dea2da89",
      },
    ],
    dataMap:
      "9301939400dc0020ccf0ccaa6062ccbe79ccc9ccbcccd470cc97cceb6355ccca565d174bccdc3512cc9f4a764ecc8c19115fcccd42dc0020cce7ccee1015ccf73d2fcc8ccc89660ecc9d6a45cc8d0b744024186434ccdbccf11d16cce8ccd2cca1ccf6cc9fccaecd06829401dc0020cccacca731ccf2ccb65d03cccaccc0ccf0ccc207161629ccd5ccbe43ccc1ccf002ccea19ccf874ccafcca5cca2ccaaccfa51ccf2dc0020cce6ccbb3223ccceccda1125cc8fcce1ccf4cca4146f6c4c182f24ccef7acc92cc8f5accd2ccbb05cca5ccf96640cc98cd06829402dc00203948352bcc82ccf7ccd40cccc413cc9162ccc3cc92640e38cc9658ccc2ccc844cc9dcce1cc9451526f292e64cc98dc0020ccb3ccfe1a1404ccf5cc82ccd11d6721cc833b4f581707cca422cca5cc8c2cccd3ccbbccd14d28cc98ccdecca2ccdacc89cd0684c0",
    dataMapSize: 324,
  },
  {
    address: "dd5033b6156fa4d4e4330a227ad6eb5b4625a872f512a3edbdbe9d93ccd097ef",
    chunks: [
      {
        address:
          "ecc33ac43c932c9b8fb93849c436f8785625e8732004a836d96174c3ff045605",
        index: 0,
        size: 1048581,
        source:
          "7a53fdb719f2e642b74b08f4929047a0ff94533609504f05d8678ebd7c9c3ad0",
      },
      {
        address:
          "8b846cff1116b5fe6a8eb5721ff74613f850dba154162f29ca305f0c96322f61",
        index: 1,
        size: 1048581,
        source:
          "80a970208d5a4fac5dd6dd7ad20068762a98590e265e1369804a7391073a0ef7",
      },
      {
        address:
          "347032f8f884ac58fb563659e69545d90a5e7bea67ae370b0d5f45388ff8cc51",
        index: 2,
        size: 1048583,
        source:
          "0b81260f4a4961bf3717d691393159f8a6e996f584de18ad2c923f9193a02012",
      },
    ],
    dataMap:
      "9301939400dc0020ccecccc33accc43ccc932ccc9bcc8fccb93849ccc436ccf8785625cce8732004cca836ccd96174ccc3ccff045605dc00207a53ccfdccb719ccf2cce642ccb74b08ccf4cc92cc9047cca0ccffcc94533609504f05ccd867cc8eccbd7ccc9c3accd0ce001000059401dc0020cc8bcc846cccff1116ccb5ccfe6acc8eccb5721fccf74613ccf850ccdbcca154162f29ccca305f0ccc96322f61dc0020cc80cca97020cc8d5a4fccac5dccd6ccdd7accd20068762acc98590e265e1369cc804a73cc91073a0eccf7ce001000059402dc0020347032ccf8ccf8cc84ccac58ccfb563659cce6cc9545ccd90a5e7bccea67ccae370b0d5f4538cc8fccf8cccc51dc00200bcc81260f4a4961ccbf3717ccd6cc91393159ccf8cca6cce9cc96ccf5cc84ccde18ccad2ccc923fcc91cc93cca02012ce00100007c0",
    dataMapSize: 318,
  },
];

const streamed = (parts: string[], size: number): Blob =>
  ({
    size,
    stream: () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          parts.forEach((part) => controller.enqueue(Buffer.from(part)));
          controller.close();
        },
      }),
  }) as unknown as Blob;

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

const fingerprint = (address: string, blake3: string): Fingerprint => ({
  address,
  blake3,
  chunks: CORE_CASES[0].chunks,
  dataMapSize: CORE_CASES[0].dataMapSize,
  sha256: "ef".repeat(32),
});

const record = (
  path: string,
  fields: { address: string } | { dataMap: string },
  blake3 = "ab".repeat(32)
): SyncRecord => ({
  ...fields,
  blake3,
  contentType: "text/plain",
  mtimeMs: 1,
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  size: 5000,
  uploadedAt: 2,
});

describe("the functions of AutoScan", () => {
  it("make the DataMap a private upload of the bytes has, the very bytes the SDK's core writes for them", () => {
    expect(
      CORE_CASES.map(({ chunks }) => hex(privateDataMapOf(chunks)))
    ).toStrictEqual(CORE_CASES.map(({ dataMap }) => dataMap));
    expect(
      CORE_CASES.map(({ chunks }) => privateDataMapOf(chunks).length)
    ).toStrictEqual(CORE_CASES.map(({ dataMapSize }) => dataMapSize));
  });

  it("put the chunks in their order, whatever order they come in", () => {
    const { chunks, dataMap } = CORE_CASES[0];

    expect(hex(privateDataMapOf([...chunks].reverse()))).toBe(dataMap);
  });

  it("make a DataMap the OS's own reader takes, each chunk's record its hash once encrypted, its hash before and its size", () => {
    const { chunks } = CORE_CASES[1];
    const read = decodeDataMap(privateDataMapOf(chunks));
    const records = Array.from({ length: chunks.length }, (_, at) =>
      read.chunks.subarray(at * 68, at * 68 + 68)
    );

    expect(read.child).toBeUndefined();
    expect(
      records.map((bytes) => [
        hex(bytes.subarray(0, 32)),
        hex(bytes.subarray(32, 64)),
        new DataView(bytes.buffer, bytes.byteOffset + 64, 4).getUint32(0),
      ])
    ).toStrictEqual(
      chunks.map(({ address, size, source }) => [address, source, size])
    );
  });

  it("leave out a file the network cannot hold, and one larger than this device reads", () => {
    expect([
      sizeProblemOf(0),
      sizeProblemOf(2),
      sizeProblemOf(3),
      sizeProblemOf(MAX_SCAN_BYTES),
      sizeProblemOf(MAX_SCAN_BYTES + 1),
      sizeProblemOf(MAX_SCAN_BYTES_TOUCH + 1, MAX_SCAN_BYTES_TOUCH),
    ]).toStrictEqual([
      TOO_SMALL_TEXT,
      TOO_SMALL_TEXT,
      undefined,
      undefined,
      TOO_LARGE_TEXT(MAX_SCAN_BYTES),
      TOO_LARGE_TEXT(MAX_SCAN_BYTES_TOUCH),
    ]);
    expect(TOO_LARGE_TEXT(MAX_SCAN_BYTES)).toBe(
      "AutoScan reads files of up to 256 MB here; this one is larger."
    );
  });

  it("say a file's chunks and its DataMap", () => {
    expect(chunksText(fingerprint("12".repeat(32), "ab".repeat(32)))).toBe(
      "3 chunks and a DataMap of 324 bytes"
    );
  });

  it("find the OS's records of the file: at its public address, or of its bytes, private ones too", () => {
    const address = "12".repeat(32);
    const records = [
      record("/Users/Public/Documents/b.txt", { address }, "cd".repeat(32)),
      record("/Users/Public/Documents/a.txt", { dataMap: "AAAA" }),
      record(
        "/Users/Public/Documents/c.txt",
        { address: "34".repeat(32) },
        "cd".repeat(32)
      ),
    ];
    const facts = recordFactsOf(records, fingerprint(address, "ab".repeat(32)));

    expect(facts).toStrictEqual([
      { path: "/Users/Public/Documents/a.txt", private: true, uploadedAt: 2 },
      { path: "/Users/Public/Documents/b.txt", private: false, uploadedAt: 2 },
    ]);
    expect(facts.map(recordText)).toStrictEqual([
      "/Users/Public/Documents/a.txt: uploaded private from this OS, which keeps its key",
      "/Users/Public/Documents/b.txt: recorded at this address",
    ]);
  });

  it("find what an address catalog says of the address, whatever its case", () => {
    const entry: SearchEntry = {
      address: "ab".repeat(32),
      author: "Ada",
      catalog: { key: "known", title: "Known addresses" },
      description: "A page of the example website",
      tags: [],
      title: "Lighthouse",
      website: "Lighthouse",
    };

    expect(knownEntryOf([entry], "AB".repeat(32))).toBe(entry);
    expect(knownEntryOf([entry], "cd".repeat(32))).toBeUndefined();
    expect(knownText(entry)).toBe(
      "Lighthouse · A page of the example website · Website: Lighthouse · By Ada · In Known addresses"
    );
  });

  it("tell how far a file of this computer has been read, and how long the network has been asked; the rest only moves", () => {
    const at = 1_000_000;
    const item = (fields: Partial<ScanItem>): ScanItem => ({
      key: "1:a",
      name: "a.bin",
      size: 50 * 1024 ** 2,
      stepAt: at,
      ...fields,
    });
    const file = new File(["x"], "a.bin");

    expect([
      progressOf(item({ file, readFraction: 0.4, step: "reading" })),
      progressOf(item({ path: "/a.bin", step: "reading" })),
      progressOf(item({ step: "addressing" })),
      progressOf(item({ step: "public" })),
      progressOf(item({ step: "private" })),
      progressOf(item({})),
    ]).toStrictEqual([
      0.4,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect([
      progressText(item({ file, readFraction: 0.456, step: "reading" }), at),
      progressText(item({ path: "/a.bin", step: "reading" }), at),
      progressText(item({ step: "addressing" }), at + 5000),
      progressText(item({ step: "public" }), at + 18_400),
      progressText(item({ step: "private" }), at + 95_000),
    ]).toStrictEqual(["45%", undefined, undefined, "18 s", "95 s"]);
  });

  it("read a file of this computer part by part into one buffer, telling how far it came, and refuse one that grew while read", async () => {
    const told: number[] = [];
    const bytes = await readBlob(
      streamed(["abcd", "ef", "ghij"], 10),
      (fraction) => told.push(fraction)
    );

    expect(Buffer.from(bytes).toString()).toBe("abcdefghij");
    expect(told).toStrictEqual([0.4, 0.6, 1]);
    await expect(
      readBlob(streamed(["abcd", "efgh"], 6), jest.fn())
    ).rejects.toThrow("The file could not be read.");
  });

  it("word a failure as its error says it, with its full stop, and any other as the network not asked", () => {
    expect([
      failureText(new Error("Could not reach the Autonomi network")),
      failureText(new Error("Busy.")),
      failureText("no"),
    ]).toStrictEqual([
      "Could not reach the Autonomi network.",
      "Busy.",
      "The network could not be asked.",
    ]);
  });
});
