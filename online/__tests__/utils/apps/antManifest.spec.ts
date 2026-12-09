import {
  ANT_EXTENSION,
  ANT_MAGIC,
  antComponentProblem,
  type AntDataMap,
  antDisplayName,
  antInnerExtension,
  type AntManifest,
  antPathProblem,
  decodeDataMap,
  decodeManifest,
  encodeDataMap,
  encodeManifest,
  isAntFile,
  isAntManifestError,
  keepsAntPathRules,
  MAX_MANIFEST_BYTES,
  MAX_MANIFEST_ENTRIES,
  portableAntName,
  publicAddressOf,
  readAntManifest,
  singleFileManifest,
  singleSourceOf,
} from "utils/apps/antManifest";


type Packed = number[];

const str = (text: string): Packed => {
  const bytes = [...Buffer.from(text, "utf8")];

  return bytes.length < 32
    ? [0xa0 + bytes.length, ...bytes]
    : [0xd9, bytes.length, ...bytes];
};
const bin = (bytes: Packed): Packed => [0xc4, bytes.length, ...bytes];
const map = (...pairs: [string, Packed][]): Packed => [
  0x80 + pairs.length,
  ...pairs.flatMap(([key, value]) => [...str(key), ...value]),
];
const list = (...items: Packed[]): Packed => [
  0x90 + items.length,
  ...items.flat(),
];
const NIL: Packed = [0xc0];
const repeat = (byte: number, count: number): Packed =>
  Array.from({ length: count }, () => byte);
const manifestOf = (body: Packed, version = 1): Uint8Array =>
  Uint8Array.from([...ANT_MAGIC, version, ...body]);
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const fromHex = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text, "hex"));

const ADDRESS = "11".repeat(32);
const OTHER_ADDRESS = "ab".repeat(32);
const publicSource = (address: Packed = repeat(0x11, 32)): Packed =>
  map(["Public", map(["address", bin(address)])]);
const publicEntry = (path?: string): Packed =>
  map(...(path ? [["path", str(path)] as [string, Packed]] : []), [
    "source",
    publicSource(),
  ]);
const withEntries = (...entries: Packed[]): Uint8Array =>
  manifestOf(map(["entries", list(...entries)]));

const privateEntry = (length: number): Packed =>
  map(
    ["path", str("p")],
    [
      "source",
      map([
        "Embedded",
        map([
          "data_map",
          map(["chunks", [0xc4, length, ...repeat(1, length)]]),
        ]),
      ]),
    ]
  );

const refusal = (
  bytes: Uint8Array,
  decode: (input: Uint8Array) => unknown = decodeManifest
): string => {
  try {
    decode(bytes);
  } catch (error) {
    return isAntManifestError(error) ? error.reason : `other: ${String(error)}`;
  }

  return "";
};

const reasonText = (bytes: Uint8Array): string => {
  try {
    decodeManifest(bytes);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return "";
};

const marker16 = (marker: number, value: number): Buffer => {
  const head = Buffer.alloc(3);

  head[0] = marker;
  head.writeUInt16BE(value, 1);

  return head;
};

const packedText = (text: string): Buffer => {
  const bytes = Buffer.from(text, "utf8");
  const head =
    bytes.length < 32
      ? Buffer.of(0xa0 + bytes.length)
      : bytes.length < 256
        ? Buffer.of(0xd9, bytes.length)
        : marker16(0xda, bytes.length);

  return Buffer.concat([head, bytes]);
};

const craftedDeepManifest = (last?: string): Buffer => {
  const count = 60_000;
  const source = Buffer.concat([
    packedText("source"),
    Buffer.of(0x81),
    packedText("Public"),
    Buffer.of(0x81),
    packedText("address"),
    Buffer.of(0xc4, 0x20),
    Buffer.alloc(32, 0x11),
  ]);
  const folders = "a/".repeat(509);
  const entries = Array.from({ length: count }, (_, index) =>
    Buffer.concat([
      Buffer.of(0x82),
      packedText("path"),
      packedText(
        index === count - 1 && last !== undefined
          ? last
          : `${folders}${String(index).padStart(5, "0")}`
      ),
      source,
    ])
  );

  return Buffer.concat([
    Buffer.from(ANT_MAGIC),
    Buffer.of(1, 0x81),
    packedText("entries"),
    marker16(0xdc, count),
    ...entries,
  ]);
};

const timed = (run: () => unknown): number => {
  const started = performance.now();

  run();

  return performance.now() - started;
};

const GOLDEN = [
  "c1414e5401",
  "82a46e616d65a172a7656e747269657392",
  "81a6736f7572636581a8456d62656464656481a8646174615f6d617081a66368756e6b73c444",
  "22".repeat(32),
  "33".repeat(32),
  "00000102",
  "83a470617468a161a473697a6505a6736f7572636581a65075626c696381a761646472657373c420",
  "11".repeat(32),
].join("");

const PUBLIC_ONLY = [
  "c1414e5401",
  "81a7656e7472696573",
  "91",
  "83a470617468a161a473697a6505a6736f7572636581a65075626c696381a761646472657373c420",
  "11".repeat(32),
].join("");

const CHUNKS = fromHex(`${"22".repeat(32)}${"33".repeat(32)}00000102`);
const DATA_MAP: AntDataMap = { child: 1, chunks: CHUNKS, kind: "embedded" };
const DATA_MAP_HEX = [
  "82a66368756e6b73c444",
  hex(CHUNKS),
  "a56368696c6401",
].join("");

const nativeOf = (dataMap: AntDataMap): string => hex(encodeDataMap(dataMap));
const withLevel = (...level: number[]): Uint8Array =>
  Uint8Array.from([...encodeDataMap(DATA_MAP).slice(0, -1), ...level]);
const hash = (byte: string): string => `dc0020${byte.repeat(32)}`;

describe("the .ant codec", () => {
  describe("against ant-client's bytes", () => {
    it("decodes the golden fixture to its manifest", () => {
      const manifest = decodeManifest(fromHex(GOLDEN));

      expect(manifest.name).toBe("r");
      expect(manifest.entries).toHaveLength(2);
      expect(manifest.entries[1]).toStrictEqual({
        path: "a",
        size: 5,
        source: { address: ADDRESS, kind: "public" },
      });
    });

    it("decodes the golden fixture's embedded entry: one chunk record, no path, no size", () => {
      const [embedded] = decodeManifest(fromHex(GOLDEN)).entries;

      expect(embedded).toStrictEqual({
        source: {
          chunks: fromHex(`${"22".repeat(32)}${"33".repeat(32)}00000102`),
          kind: "embedded",
        },
      });
    });

    it("writes a public entry alone as ant-client does", () => {
      const manifest: AntManifest = {
        entries: [
          { path: "a", size: 5, source: { address: ADDRESS, kind: "public" } },
        ],
      };

      expect(hex(encodeManifest(manifest))).toBe(PUBLIC_ONLY);
    });

    it("writes the header, then a map of the entries, never nil for what is absent", () => {
      const bytes = encodeManifest({
        entries: [{ source: { address: ADDRESS, kind: "public" } }],
      });

      expect([...bytes.subarray(0, 5)]).toStrictEqual([
        0xc1, 0x41, 0x4e, 0x54, 0x01,
      ]);
      expect(bytes[5]).toBe(0x81);
      expect([...bytes.subarray(5)]).not.toContain(0xc0);
    });

    it("writes an embedded entry with a path in the format's own DataMap layout", () => {
      const chunks = fromHex(`${"22".repeat(32)}${"33".repeat(32)}00000102`);
      const bytes = encodeManifest({
        entries: [
          { path: "p", source: { child: 1, chunks, kind: "embedded" } },
        ],
      });

      expect(hex(bytes)).toBe(
        [
          "c1414e540181a7656e74726965739182a470617468a170",
          "a6736f7572636581a8456d62656464656481a8646174615f6d617082a66368756e6b73c444",
          hex(chunks),
          "a56368696c6401",
        ].join("")
      );
    });
  });

  describe("writing", () => {
    it("sorts entries by name, so the same manifest gives the same bytes", () => {
      const a = {
        path: "a.txt",
        source: { address: ADDRESS, kind: "public" },
      } as const;
      const b = {
        path: "b.txt",
        source: { address: OTHER_ADDRESS, kind: "public" },
      } as const;

      expect(encodeManifest({ entries: [b, a] })).toStrictEqual(
        encodeManifest({ entries: [a, b] })
      );
      expect(
        decodeManifest(encodeManifest({ entries: [b, a] })).entries
      ).toStrictEqual([a, b]);
    });

    it("sorts by the names' UTF-8 bytes, as ant-client does, not by UTF-16", () => {
      const halfwidth = {
        path: "\uFF61",
        source: { address: ADDRESS, kind: "public" },
      } as const;
      const emoji = {
        path: "\u{1F600}",
        source: { address: OTHER_ADDRESS, kind: "public" },
      } as const;
      const { entries } = decodeManifest(
        encodeManifest({ entries: [emoji, halfwidth] })
      );

      expect(entries.map(({ path }) => path)).toStrictEqual([
        "\uFF61",
        "\u{1F600}",
      ]);
    });

    it("sorts an unnamed public entry by its address", () => {
      const unnamed = {
        source: { address: OTHER_ADDRESS, kind: "public" },
      } as const;
      const named = {
        path: "zz",
        source: { address: ADDRESS, kind: "public" },
      } as const;
      const { entries } = decodeManifest(
        encodeManifest({ entries: [named, unnamed] })
      );

      expect(entries).toStrictEqual([unnamed, named]);
    });

    it("round-trips a name, a torrent reference, sizes past 2^53 and a shrunk DataMap", () => {
      const manifest: AntManifest = {
        entries: [
          {
            path: "big",
            size: 2n ** 60n,
            source: {
              child: 2,
              chunks: new Uint8Array(68 * 3),
              kind: "embedded",
            },
          },
          {
            path: "small",
            size: 0,
            source: { address: ADDRESS, kind: "public" },
          },
        ],
        name: "album",
        torrent: { infoHashV1: new Uint8Array(20).fill(0xaa) },
      };

      expect(decodeManifest(encodeManifest(manifest))).toStrictEqual(manifest);
    });

    it("refuses what the format does not allow", () => {
      const source = { address: ADDRESS, kind: "public" } as const;

      expect(() =>
        encodeManifest({ entries: [{ path: "../x", source }] })
      ).toThrow("portable");
      expect(() =>
        encodeManifest({ entries: [{ source }], name: "a/b" })
      ).toThrow("portable");
      expect(() =>
        encodeManifest({
          entries: [{ source: { address: "xyz", kind: "public" } }],
        })
      ).toThrow("64 hex");
      expect(() =>
        encodeManifest({
          entries: [
            { path: "A", source },
            { path: "a", source },
          ],
        })
      ).toThrow("two entries");
      expect(() => encodeManifest({ entries: [{ size: -1, source }] })).toThrow(
        "whole number"
      );
    });

    it("refuses an unnamed private entry, whose place in the order needs self-encryption", () => {
      expect(() =>
        encodeManifest({
          entries: [
            { source: { chunks: new Uint8Array(68), kind: "embedded" } },
          ],
        })
      ).toThrow("needs a path");
    });
  });

  describe("reading", () => {
    it("ignores fields it does not know, whatever they hold, at every level", () => {
      const future: Packed = [
        0x95,
        0xc3,
        0xcb,
        ...repeat(0, 8),
        0xff,
        0xd0,
        0x80,
        0xd4,
        1,
        2,
      ];
      const bytes = manifestOf(
        map(
          ["future", future],
          [
            "entries",
            list(
              map(
                ["later", map(["x", list([0x01])])],
                [
                  "source",
                  map([
                    "Public",
                    map(
                      ["address", bin(repeat(0x11, 32))],
                      ["extra", str("y")]
                    ),
                  ]),
                ]
              )
            ),
          ]
        )
      );

      expect(decodeManifest(bytes)).toStrictEqual({
        entries: [{ source: { address: ADDRESS, kind: "public" } }],
      });
    });

    it("takes nil for an absent optional field", () => {
      const bytes = manifestOf(
        map(
          ["name", NIL],
          ["torrent", NIL],
          [
            "entries",
            list(map(["path", NIL], ["size", NIL], ["source", publicSource()])),
          ]
        )
      );

      expect(decodeManifest(bytes)).toStrictEqual({
        entries: [{ source: { address: ADDRESS, kind: "public" } }],
      });
    });

    it("refuses bytes that do not start with the whole header", () => {
      expect(refusal(fromHex(GOLDEN).subarray(1))).toBe("header");
      expect(refusal(Uint8Array.from(ANT_MAGIC))).toBe("header");
      expect(refusal(Uint8Array.from([0x92, 0x01, 0x02]))).toBe("header");
    });

    it("refuses a format version it does not read", () => {
      expect(refusal(manifestOf(map(["entries", list()]), 2))).toBe("version");
      expect(refusal(manifestOf(map(["entries", list()]), 0))).toBe("version");
    });

    it("refuses input over 64 MiB before reading it", () => {
      const huge = Object.defineProperty(fromHex(GOLDEN), "length", {
        value: MAX_MANIFEST_BYTES + 1,
      });

      expect(refusal(huge)).toBe("too-large");
    });

    it("refuses more than 100,000 entries from the list's header alone", () => {
      const count = [
        ...Buffer.from(
          (MAX_MANIFEST_ENTRIES + 1).toString(16).padStart(8, "0"),
          "hex"
        ),
      ];

      expect(count).toStrictEqual([0x00, 0x01, 0x86, 0xa1]);
      expect(
        refusal(manifestOf([0x81, ...str("entries"), 0xdd, ...count]))
      ).toBe("too-many-entries");
    });

    it("refuses a positional (array) body, entry or kind of content", () => {
      const asList = "is written as a list; it must be a map";

      expect(reasonText(manifestOf(list(NIL, NIL, list())))).toBe(
        `the manifest ${asList}`
      );
      expect(reasonText(withEntries(list(NIL, NIL, publicSource())))).toBe(
        `an entry ${asList}`
      );
      expect(
        reasonText(
          withEntries(
            map(["source", map(["Public", list(bin(repeat(0x11, 32)))])])
          )
        )
      ).toBe(`a public source ${asList}`);
      expect(refusal(withEntries(map(["source", list(publicSource())])))).toBe(
        "invalid"
      );
    });

    it("refuses an unknown kind of content, and a source with two", () => {
      const inline = map(["source", map(["Inline", map(["bytes", str("x")])])]);
      const both = map([
        "source",
        map(
          ["Public", map(["address", bin(repeat(0x11, 32))])],
          ["Embedded", map()]
        ),
      ]);

      expect(refusal(withEntries(inline))).toBe("invalid");
      expect(refusal(withEntries(both))).toBe("invalid");
    });

    it("refuses nil where a map is required, and a kind of content without its payload", () => {
      expect(refusal(manifestOf(NIL))).toBe("invalid");
      expect(refusal(withEntries(map(["source", NIL])))).toBe("invalid");
      expect(refusal(withEntries(map(["source", map(["Public", NIL])])))).toBe(
        "invalid"
      );
      expect(
        refusal(withEntries(map(["source", map(["Public", map()])])))
      ).toBe("invalid");
      expect(refusal(manifestOf(map(["name", str("x")])))).toBe("invalid");
    });

    it("refuses the marker 0xc1 anywhere in the body", () => {
      expect(
        refusal(manifestOf(map(["future", [0xc1]], ["entries", list()])))
      ).toBe("invalid");
      expect(
        refusal(withEntries(map(["size", [0xc1]], ["source", publicSource()])))
      ).toBe("invalid");
    });

    it("refuses bytes after the body, and a body that ends early", () => {
      const golden = fromHex(GOLDEN);

      expect(refusal(Uint8Array.from([...golden, 0xc0]))).toBe("invalid");
      expect(refusal(golden.subarray(0, -1))).toBe("invalid");
    });

    it("refuses nesting deeper than 16, in a field it does not know too", () => {
      const deep = [...repeat(0x91, 20), 0xc0];

      expect(
        refusal(manifestOf(map(["future", deep], ["entries", list()])))
      ).toBe("invalid");
      expect(
        refusal(
          manifestOf(
            map(["future", [...repeat(0x91, 10), 0xc0]], ["entries", list()])
          )
        )
      ).toBe("");
    });

    it("refuses a known field of the wrong type", () => {
      const signedSize = map(
        ["size", [0xd0, 0x05]],
        ["source", publicSource()]
      );

      expect(refusal(withEntries(signedSize))).toBe("invalid");
      expect(
        refusal(
          withEntries(map(["path", bin([0x61])], ["source", publicSource()]))
        )
      ).toBe("invalid");
      expect(
        refusal(withEntries(map(["source", publicSource(repeat(0x11, 31))])))
      ).toBe("invalid");
      expect(
        refusal(manifestOf(map(["name", [0x01]], ["entries", list()])))
      ).toBe("invalid");
    });

    it("refuses a field given twice, and text that is not UTF-8", () => {
      expect(
        refusal(manifestOf(map(["entries", list()], ["entries", list()])))
      ).toBe("invalid");
      expect(
        refusal(
          withEntries(
            map(["path", [0xa2, 0xc3, 0x28]], ["source", publicSource()])
          )
        )
      ).toBe("invalid");
    });

    it("refuses a DataMap whose chunks are not whole 68-byte records", () => {
      expect(refusal(withEntries(privateEntry(67)))).toBe("invalid");
      expect(refusal(withEntries(privateEntry(0)))).toBe("invalid");
      expect(refusal(withEntries(privateEntry(68)))).toBe("");
    });

    it("refuses paths and names that break the portable rules", () => {
      expect(refusal(withEntries(publicEntry("../outside")))).toBe("invalid");
      expect(refusal(withEntries(publicEntry("C:/x")))).toBe("invalid");
      expect(refusal(withEntries(publicEntry("dir/CON.txt")))).toBe("invalid");
      expect(
        refusal(manifestOf(map(["name", str("a/b")], ["entries", list()])))
      ).toBe("invalid");
    });

    it("refuses entries whose names collide, case and composition aside", () => {
      expect(
        refusal(withEntries(publicEntry("Readme"), publicEntry("readme")))
      ).toBe("invalid");
      expect(
        refusal(
          withEntries(publicEntry("caf\u00E9"), publicEntry("cafe\u0301"))
        )
      ).toBe("invalid");
      expect(refusal(withEntries(publicEntry("a"), publicEntry("A/b")))).toBe(
        "invalid"
      );
      expect(
        refusal(
          withEntries(publicEntry("a"), publicEntry("a-b"), publicEntry("ab/c"))
        )
      ).toBe("");
    });
  });

  describe("a DataMap on its own, as the SDK hands it back and takes it", () => {
    const SMALL_HEX =
      "9301939400dc00202eccb1104f36054dccc956cc88ccb0cc9d020b440ccc972cccc5cc8c133c21cce35969cceb77201accb141dc0020ccf6ccb2331124cce9ccb50fcc8bcc87cc89ccd710ccb809ccf4270302ccaacc9f0cccdaccabccfd0135ccfe1bccab5b3acd03e89401dc0020ccbb3d2dccd673ccf7cca3637122ccd6cc9333704c27cca8cc852dcc854e2bcc936eccaf3bccac4dcca0cce7ccdccccedc00207dccb870ccf428ccdccca2ccda08ccdacce5ccddcc9a4dccc23c7fcca9ccb10e19392f76701e3dccd96a06cceeccaecd03e89402dc00203644cc907accb626cc8836ccc8ccba0ecccaccd962cccbccb3172e00ccd4cca7cccbccc66722cccc2252ccde58cc8e70dc0020cca349cca80c5dccf4ccc142cc93ccc330ccbb62cce2ccd4502bccdc79ccd21731ccf45b6a2d035604ccd21cccadcd03e8c0";
    const MID_HEX =
      "9301939400dc0020ccdb7ecc86cc885cccb47accbecc887f05ccaaccfdcca27bcc9b76cc9909cc986ccc86cca4ccf0ccf0ccc2cce61558cc8fcce7cceddc0020cceaccb0ccd8ccfe6902ccfccc8f54cce5cce7ccd5cce5cc8466cca00701ccf9cc9c08ccff0fccc564cc8cccf56acc8744ccfe73ce001aaaaa9401dc0020ccca31045355cc952c663ecc860602ccdd28ccf3cce03365ccf52c270b12cc9368cce04f31cce30c0b16dc0020ccfe790bccd3290fccd27d043bcc8037cc83cc8c3741ccbe3702cc8accfe57cca1cc89ccc75cccf7ccf5cc846a16ccbece001aaaaa9402dc0020ccba0ccce26cccac51ccf9cc80cc87cc93042843374fcc9eccbeccb4ccbaccb4ccdb0eccc6ccbe5bccb8ccc46eccc163cce755dc00202f6e4b5fccdeccbf71ccbf1d7279cce2cceaccd5cc9accf63a75ccc2131b4b69cc94055d7a445accc4ccd478ce001aaaacc0";
    const CREATED_ANT_HEX =
      "c1414e540181a7656e74726965739182a470617468a5612e62696ea6736f7572636581a8456d62656464656481a8646174615f6d617081a66368756e6b73c4cc2eb1104f36054dc95688b09d020b440c972cc58c133c21e35969eb77201ab141f6b2331124e9b50f8b8789d710b809f4270302aa9f0cdaabfd0135fe1bab5b3a000003e8bb3d2dd673f7a3637122d69333704c27a8852d854e2b936eaf3bac4da0e7dcce7db870f428dca2da08dae5dd9a4dc23c7fa9b10e19392f76701e3dd96a06eeae000003e83644907ab6268836c8ba0ecad962cbb3172e00d4a7cbc66722cc2252de588e70a349a80c5df4c14293c330bb62e2d4502bdc79d21731f45b6a2d035604d21cad000003e8";

    it("reads the core's own bytes, for a 3 KB and a 5 MB file, and writes them again byte for byte", () => {
      const small = decodeDataMap(fromHex(SMALL_HEX));
      const mid = decodeDataMap(fromHex(MID_HEX));

      expect([small.chunks.length, small.child]).toStrictEqual([
        3 * 68,
        undefined,
      ]);
      expect(mid.chunks).toHaveLength(3 * 68);
      expect(hex(encodeDataMap(small))).toBe(SMALL_HEX);
      expect(hex(encodeDataMap(mid))).toBe(MID_HEX);
    });

    it("writes the core's own Autonomi file for the DataMap it handed back, whose entry gives the bytes back", () => {
      const small = decodeDataMap(fromHex(SMALL_HEX));
      const [entry] = decodeManifest(fromHex(CREATED_ANT_HEX)).entries;

      expect(
        hex(encodeManifest({ entries: [{ path: "a.bin", source: small }] }))
      ).toBe(CREATED_ANT_HEX);
      expect(entry.source.kind).toBe("embedded");
      expect(
        entry.source.kind === "embedded" && hex(encodeDataMap(entry.source))
      ).toBe(SMALL_HEX);
    });

    it("is laid out as self-encryption writes it: the version, the chunks (each its index, its two hashes as 32 numbers, its size), the level or nil", () => {
      expect(nativeOf({ chunks: CHUNKS, kind: "embedded" })).toBe(
        `9301919400${hash("22")}${hash("33")}cd0102c0`
      );
      expect(nativeOf(DATA_MAP)).toBe(
        `9301919400${hash("22")}${hash("33")}cd010201`
      );
    });

    it("reads back as written, a level of more than a byte and many chunks too", () => {
      const deep: AntDataMap = {
        child: 300,
        chunks: new Uint8Array(68 * 20),
        kind: "embedded",
      };

      expect(decodeDataMap(encodeDataMap(deep))).toStrictEqual(deep);
      expect(
        decodeDataMap(encodeDataMap({ chunks: CHUNKS, kind: "embedded" }))
      ).toStrictEqual({ chunks: CHUNKS, kind: "embedded" });
    });

    it("cannot be written with chunks that are not whole records, or a level that is not a whole number", () => {
      expect(() =>
        encodeDataMap({ chunks: new Uint8Array(67), kind: "embedded" })
      ).toThrow("68-byte");
      expect(() =>
        encodeDataMap({ chunks: new Uint8Array(), kind: "embedded" })
      ).toThrow("68-byte");
      expect(() =>
        encodeDataMap({ child: -1, chunks: CHUNKS, kind: "embedded" })
      ).toThrow("whole number");
      expect(() =>
        encodeDataMap({ child: 1.5, chunks: CHUNKS, kind: "embedded" })
      ).toThrow("whole number");
    });

    it("is refused with bytes after it, no chunks, chunks out of order, or an Embedded entry's map in its place", () => {
      expect(
        refusal(
          Uint8Array.from([...encodeDataMap(DATA_MAP), 0xc0]),
          decodeDataMap
        )
      ).toBe("invalid");
      expect(
        refusal(Uint8Array.from([0x93, 0x01, 0x90, 0xc0]), decodeDataMap)
      ).toBe("invalid");
      expect(
        refusal(
          Uint8Array.from(
            encodeDataMap(DATA_MAP).map((byte, at) => (at === 4 ? 1 : byte))
          ),
          decodeDataMap
        )
      ).toBe("invalid");
      expect(refusal(fromHex(DATA_MAP_HEX), decodeDataMap)).toBe("invalid");
    });

    it("is refused of another version, with a hash that is not 32 bytes, a byte over 255, or a size past 4 bytes", () => {
      expect(
        refusal(
          Uint8Array.from(
            encodeDataMap(DATA_MAP).map((byte, at) => (at === 1 ? 2 : byte))
          ),
          decodeDataMap
        )
      ).toBe("version");
      expect(
        refusal(
          Uint8Array.from([
            ...encodeDataMap(DATA_MAP).slice(0, 5),
            0xdc,
            0x00,
            0x1f,
            ...encodeDataMap(DATA_MAP).slice(8),
          ]),
          decodeDataMap
        )
      ).toBe("invalid");
      expect(
        refusal(
          Uint8Array.from([
            ...encodeDataMap(DATA_MAP).slice(0, 8),
            0xcd,
            0x01,
            0x00,
            ...encodeDataMap(DATA_MAP).slice(9),
          ]),
          decodeDataMap
        )
      ).toBe("invalid");
      const written = encodeDataMap(DATA_MAP);

      expect(
        refusal(
          Uint8Array.from([
            ...written.slice(0, -4),
            0xcf,
            0,
            0,
            0,
            1,
            0,
            0,
            0,
            0,
            0xc0,
          ]),
          decodeDataMap
        )
      ).toBe("invalid");
    });

    it("is refused with a level that is negative or fractional, and takes a level of a byte or more", () => {
      expect(refusal(withLevel(0xff), decodeDataMap)).toBe("invalid");
      expect(refusal(withLevel(0xd0, 0xff), decodeDataMap)).toBe("invalid");
      expect(
        refusal(withLevel(0xcb, 0x3f, 0xf8, 0, 0, 0, 0, 0, 0), decodeDataMap)
      ).toBe("invalid");
      expect(decodeDataMap(withLevel(0xcd, 0x01, 0x2c)).child).toBe(300);
    });
  });

  describe("its cost", () => {
    it("decodes the review's crafted 64 MiB manifest of 510-folder paths in well under a second", () => {
      const bytes = craftedDeepManifest();
      let decoded: AntManifest | undefined;

      expect(bytes.length).toBeLessThanOrEqual(MAX_MANIFEST_BYTES);
      expect(
        timed(() => {
          decoded = decodeManifest(bytes);
        })
      ).toBeLessThan(1000);
      expect(decoded?.entries).toHaveLength(60_000);
    });

    it("refuses one whose last name is a folder of the others as fast", () => {
      const bytes = craftedDeepManifest(`${"a/".repeat(508)}a`);
      let refused = "";

      expect(
        timed(() => {
          refused = refusal(bytes);
        })
      ).toBeLessThan(1000);
      expect(refused).toBe("invalid");
    });

    it("cuts a name of a million characters to 255 bytes at once", () => {
      let repaired: string | undefined;

      expect(
        timed(() => {
          repaired = portableAntName(`${"word ".repeat(200_000)}x`);
        })
      ).toBeLessThan(50);
      expect(repaired).toHaveLength(254);
    });

    it("checks the path rules in one pass that agrees with antPathProblem", () => {
      const alphabet = [
        ...String.raw`aAbcC.O N/X:U\LPT1$I0`,
        "\u0001",
        "\u007F",
        "é",
        "¹",
        "³",
        "日",
        "\u{1F600}",
        "\uD800",
        "\uDC00",
      ];
      let seed = 7;
      const next = (limit: number): number => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

        return seed % limit;
      };
      const generated = Array.from({ length: 30_000 }, () =>
        Array.from(
          { length: next(14) },
          () => alphabet[next(alphabet.length)]
        ).join("")
      );
      const chosen = [
        "con",
        "CON.txt",
        "con .txt",
        "a/aux",
        "COM1",
        "com¹.x",
        "LPT³",
        "CONIN$",
        "conout$.a",
        "COM0",
        "COM10",
        "CONSOLE",
        "x".repeat(255),
        "x".repeat(256),
        "é".repeat(127),
        "é".repeat(128),
        "\u{1F600}".repeat(63),
        "\u{1F600}".repeat(64),
        `${"a/".repeat(511)}ab`,
        `${"a/".repeat(511)}abc`,
        `${"é".repeat(120)}/`.repeat(4),
      ];
      const disagreeing = [...generated, ...chosen].filter(
        (path) =>
          keepsAntPathRules(path) !== (antPathProblem(path) === undefined)
      );

      expect(disagreeing).toStrictEqual([]);
    });
  });

  describe("reading a .ant of the OS", () => {
    it("refuses one over 64 MiB by its size, before reading it", async () => {
      const readFile = jest.fn((_path: string) =>
        Promise.resolve(new Uint8Array())
      );

      await expect(
        readAntManifest(
          {
            readFile,
            stat: () => Promise.resolve({ size: MAX_MANIFEST_BYTES + 1 }),
          },
          "/big.ant"
        )
      ).rejects.toMatchObject({ reason: "too-large" });
      expect(readFile).not.toHaveBeenCalled();
    });

    it("reads and decodes one within the limit", async () => {
      const bytes = encodeManifest(singleFileManifest("a.txt", 3, ADDRESS));

      await expect(
        readAntManifest(
          {
            readFile: () => Promise.resolve(bytes),
            stat: () => Promise.resolve({ size: bytes.length }),
          },
          "/a.txt.ant"
        )
      ).resolves.toMatchObject({ entries: [{ path: "a.txt" }] });
    });
  });

  describe("the portable path rules", () => {
    it("accept ordinary paths", () => {
      for (const path of [
        "a",
        "a/b/c.txt",
        ".hidden",
        "dir.with.dots/file",
        "unicode/\u00F1and\u00FA.txt",
        "COM10",
        "CONSOLE",
      ]) {
        expect(antPathProblem(path)).toBeUndefined();
      }
    });

    it("refuse each rule's breach", () => {
      for (const path of [
        "",
        "/abs",
        "a//b",
        "a/",
        "a/./b",
        "../b",
        String.raw`a\b`,
        "nul\u0000byte",
        "del\u007F",
        "trailing.",
        "trailing ",
        "CON .txt",
        "lpt\u00B3.txt",
        "x".repeat(256),
        Array.from({ length: 600 }, () => "a").join("/"),
      ]) {
        expect(antPathProblem(path)).toBeDefined();
      }
    });

    it("refuse separators in a single component", () => {
      expect(antComponentProblem("a/b")).toBeDefined();
      expect(antComponentProblem(String.raw`a\b`)).toBeDefined();
      expect(antComponentProblem("pack")).toBeUndefined();
    });

    it("repair a name as ant-client does, or give it up", () => {
      expect(portableAntName("photo.jpg")).toBe("photo.jpg");
      expect(portableAntName("notes:v2.txt")).toBe("notes_v2.txt");
      expect(portableAntName("draft. ")).toBe("draft");
      expect(portableAntName("CON.txt")).toBe("_CON.txt");
      expect(portableAntName("...")).toBeUndefined();
    });

    it("cut a long name to 255 bytes, whole characters only", () => {
      expect(portableAntName("x".repeat(300))).toHaveLength(255);
      expect(
        Buffer.byteLength(portableAntName("\u00E9".repeat(200)) ?? "")
      ).toBe(254);
      expect(portableAntName("a/b")).toBe("a_b");
      expect(portableAntName("")).toBeUndefined();
    });
  });

  describe("the OS's Autonomi files", () => {
    it("are one public entry: the file's name, its size and its address", () => {
      expect(
        singleFileManifest("photo.jpg", 1234, ADDRESS.toUpperCase())
      ).toStrictEqual({
        entries: [
          {
            path: "photo.jpg",
            size: 1234,
            source: { address: ADDRESS, kind: "public" },
          },
        ],
      });
    });

    it("have a repaired path, or none when nothing of the name is usable", () => {
      expect(singleFileManifest("a:b.txt", 1, ADDRESS).entries[0].path).toBe(
        "a_b.txt"
      );
      expect(
        singleFileManifest("...", 1, ADDRESS).entries[0]
      ).not.toHaveProperty("path");
    });

    it("are told by their extension and shown without it", () => {
      expect(ANT_EXTENSION).toBe(".ant");
      expect(isAntFile("/Users/Public/Desktop/photo.jpg.ant")).toBe(true);
      expect(isAntFile("/Users/Public/Desktop/photo.JPG.ANT")).toBe(true);
      expect(isAntFile("/Users/Public/Desktop/plant")).toBe(false);
      expect(antDisplayName("/Users/Public/Desktop/photo.jpg.ant")).toBe(
        "photo.jpg"
      );
    });

    it("give the extension of the file they stand for", () => {
      expect(antInnerExtension("/a/photo.JPG.ant")).toBe(".jpg");
      expect(antInnerExtension("/a/notes.ant")).toBe("");
      expect(antInnerExtension("/a/photo.jpg")).toBe("");
      expect(antDisplayName("/a/.ant")).toBe(".ant");
    });

    it("give their one public address, and none for other shapes", () => {
      const embedded = {
        path: "p",
        source: { chunks: new Uint8Array(68), kind: "embedded" },
      } as const;

      expect(publicAddressOf(singleFileManifest("a", 1, ADDRESS))).toBe(
        ADDRESS
      );
      expect(publicAddressOf(decodeManifest(fromHex(GOLDEN)))).toBeUndefined();
      expect(publicAddressOf({ entries: [embedded] })).toBeUndefined();
      expect(publicAddressOf({ entries: [] })).toBeUndefined();
    });

    it("give their one source, public or private, and none for other shapes", () => {
      const embedded = { path: "p", source: DATA_MAP };

      expect(singleSourceOf(singleFileManifest("a", 1, ADDRESS))).toStrictEqual(
        { address: ADDRESS, kind: "public" }
      );
      expect(singleSourceOf({ entries: [embedded] })).toBe(DATA_MAP);
      expect(singleSourceOf(decodeManifest(fromHex(GOLDEN)))).toBeUndefined();
      expect(singleSourceOf({ entries: [] })).toBeUndefined();
    });

    it("decode as they were written", () => {
      const manifest = singleFileManifest(
        "Holiday photo.jpg",
        2_000_000,
        ADDRESS
      );

      expect(decodeManifest(encodeManifest(manifest))).toStrictEqual(manifest);
    });
  });
});
