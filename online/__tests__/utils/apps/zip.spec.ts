import { createHash } from "crypto";
import { strFromU8, strToU8, type ZipOptions, zipSync } from "fflate";
import { MANIFEST_FILE_NAME } from "utils/apps/manifest";
import {
  crc32,
  isPackEntryPath,
  MAX_PACK_ENTRIES,
  PACK_ERROR_NAME,
  sha256Hex,
  sha256Sync,
  unzipPack,
  unzipPackSync,
} from "utils/apps/zip";

const MANIFEST = {
  entry: "index.html",
  id: "demo",
  name: "Demo",
  permissions: [],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
};

type Entry = [Uint8Array, ZipOptions] | Uint8Array;

const FAST: ZipOptions = { level: 1 };
const STORED: ZipOptions = { level: 0 };

const zipOf = (entries: [string, Entry][], options?: ZipOptions): Uint8Array =>
  zipSync(Object.fromEntries(entries), options ?? FAST);

const PACK_ENTRIES: [string, Entry][] = [
  [MANIFEST_FILE_NAME, strToU8(`\uFEFF${JSON.stringify(MANIFEST)}`)],
  ["index.html", strToU8("<!doctype html><title>Demo</title>")],
  ["lib/app.js", strToU8("console.log('demo')")],
];

const view = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const endOfCentralDirectory = (bytes: Uint8Array): number => bytes.length - 22;

const centralHeader = (bytes: Uint8Array, name: string): number => {
  const bytesView = view(bytes);
  const eocd = endOfCentralDirectory(bytes);
  const count = bytesView.getUint16(eocd + 10, true);
  let offset = bytesView.getUint32(eocd + 16, true);

  for (let index = 0; index < count; index++) {
    const nameLength = bytesView.getUint16(offset + 28, true);
    const extraLength = bytesView.getUint16(offset + 30, true);
    const commentLength = bytesView.getUint16(offset + 32, true);
    const entryName = strFromU8(
      bytes.subarray(offset + 46, offset + 46 + nameLength)
    );

    if (entryName === name) return offset;

    offset += 46 + nameLength + extraLength + commentLength;
  }

  throw new Error(`${name} is not in the archive`);
};

const indexOfBytes = (haystack: Uint8Array, needle: Uint8Array): number => {
  for (let start = 0; start <= haystack.length - needle.length; start++) {
    if (needle.every((byte, index) => haystack[start + index] === byte)) {
      return start;
    }
  }

  return -1;
};

const packError = (message: RegExp): Record<string, unknown> => ({
  message: expect.stringMatching(message) as string,
  name: PACK_ERROR_NAME,
});

const hex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const referenceSha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

describe("unzipPack", () => {
  it("extracts the files and the manifest text without its byte-order mark", async () => {
    const pack = await unzipPack(zipOf(PACK_ENTRIES));

    expect([...pack.files.keys()].sort()).toStrictEqual([
      "index.html",
      "lib/app.js",
      MANIFEST_FILE_NAME,
    ]);
    expect(strFromU8(pack.files.get("lib/app.js") as Uint8Array)).toBe(
      "console.log('demo')"
    );
    expect(pack.manifestText?.startsWith("{")).toBe(true);
    expect(JSON.parse(pack.manifestText ?? "")).toStrictEqual(MANIFEST);
  });

  it("reads stored and deflated entries alike", () => {
    const stored = unzipPackSync(zipOf(PACK_ENTRIES, STORED));
    const deflated = unzipPackSync(zipOf(PACK_ENTRIES, { level: 9 }));

    PACK_ENTRIES.forEach(([name, data]) => {
      expect(stored.files.get(name)).toStrictEqual(data);
      expect(deflated.files.get(name)).toStrictEqual(data);
    });
  });

  it("has no manifest text when the pack has no manifest", () => {
    const { files, manifestText } = unzipPackSync(
      zipOf([["index.html", strToU8("<p>")]])
    );

    expect(manifestText).toBeUndefined();
    expect(files.size).toBe(1);
  });

  it("keeps a well-formed empty directory entry out of the file table", () => {
    const { files } = unzipPackSync(
      zipOf([
        ["assets/", new Uint8Array(0)],
        ["assets/a.txt", strToU8("a")],
      ])
    );

    expect([...files.keys()]).toStrictEqual(["assets/a.txt"]);
  });

  it.each([
    ["an absolute path", "/etc/passwd"],
    ["a path that leaves the pack", "../evil.js"],
    ["a path with a parent segment inside it", "lib/../../evil.js"],
    ["a backslash", String.raw`lib\evil.js`],
    ["a dot segment", "./index.js"],
    ["a dot segment inside the path", "lib/./app.js"],
    ["a control character", "lib/app\u0000.js"],
    ["a Windows drive", "C:/evil.js"],
    ["a directory entry that holds data", "assets/"],
  ])("rejects %s", async (_label, name) => {
    const bytes = zipOf([
      ["index.html", strToU8("<p>")],
      [name, strToU8("evil")],
    ]);

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/not a pack path|not a valid directory entry/)
    );
  });

  it("rejects the __proto__ name, which no zip tool writes but any zip can carry", async () => {
    const bytes = zipOf([["x-proto-x", strToU8("evil")]]);

    bytes.set(strToU8("__proto__"), centralHeader(bytes, "x-proto-x") + 46);

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/not a pack path/)
    );
  });

  it("rejects a symbolic link", async () => {
    const bytes = zipOf([
      ["index.html", strToU8("<p>")],
      ["link.js", [strToU8("../target.js"), { attrs: 0xa1ff0000, os: 3 }]],
    ]);

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/symbolic link/)
    );
  });

  it("rejects an encrypted entry", async () => {
    const bytes = zipOf(PACK_ENTRIES);

    bytes[centralHeader(bytes, "index.html") + 8] = 0x1;

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/encrypted/)
    );
  });

  it("rejects an entry that appears twice", async () => {
    const bytes = zipOf([
      ["a.txt", strToU8("a")],
      ["b.txt", strToU8("b")],
    ]);

    bytes.set(strToU8("a.txt"), centralHeader(bytes, "b.txt") + 46);

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/appears twice/)
    );
  });

  it("rejects an entry whose bytes do not match its CRC", async () => {
    const content = strToU8("hello pack, this is the entry body");
    const bytes = zipOf([["index.html", content]], STORED);
    const at = indexOfBytes(bytes, content);

    expect(at).toBeGreaterThan(0);

    bytes[at] = (bytes[at] + 1) % 256;

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/could not be extracted/)
    );
  });

  it("rejects an archive that declares more entries than the limit", async () => {
    const bytes = zipOf(PACK_ENTRIES);
    const eocd = endOfCentralDirectory(bytes);

    view(bytes).setUint16(eocd + 8, MAX_PACK_ENTRIES + 1, true);
    view(bytes).setUint16(eocd + 10, MAX_PACK_ENTRIES + 1, true);

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/more than/)
    );
  });

  it("rejects a manifest larger than the limit", async () => {
    const bytes = zipOf(
      [[MANIFEST_FILE_NAME, new Uint8Array(256 * 1024 + 1).fill(0x20)]],
      STORED
    );

    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/too large/)
    );
  });

  it.each([
    ["zeros", new Uint8Array(100)],
    ["a truncated archive", zipOf(PACK_ENTRIES).subarray(0, 40)],
    [
      "an archive cut inside the central directory",
      zipOf(PACK_ENTRIES).slice(0, -30),
    ],
    ["nothing", new Uint8Array(0)],
  ])("rejects %s", async (_label, bytes) => {
    await expect(unzipPack(bytes)).rejects.toMatchObject(
      packError(/not a zip archive|truncated|damaged/)
    );
  });

  it("rejects what is not bytes", async () => {
    await expect(
      unzipPack("PK" as unknown as Uint8Array)
    ).rejects.toMatchObject(packError(/must be bytes/));
  });
});

describe("isPackEntryPath", () => {
  it.each([
    ["index.html", true],
    ["a/b/c.wasm", true],
    ["a.b/c", true],
    ["", false],
    ["/index.html", false],
    ["../x", false],
    ["a/../b", false],
    ["./a", false],
    ["a/./b", false],
    ["__proto__", false],
    ["a/__proto__", true],
    ["a\u0001b", false],
    ["a\u007Fb", false],
    ["a//b", false],
    ["a/", false],
  ])("isPackEntryPath(%p) -> %p", (path, expected) => {
    expect(isPackEntryPath(path)).toBe(expected);
  });
});

describe("crc32", () => {
  it("matches the check value and the empty input", () => {
    expect(crc32(strToU8("123456789"))).toBe(0xcb_f4_39_26);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe("sha256", () => {
  it.each([
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    [
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    ],
  ])("sha256Sync(%p) matches the published vector", (text, expected) => {
    expect(hex(sha256Sync(strToU8(text)))).toBe(expected);
  });

  it("agrees with Node for every padding case and a long input", () => {
    for (let length = 0; length <= 130; length++) {
      const bytes = new Uint8Array(length).map(
        (_, index) => index * 7 + length
      );

      expect(hex(sha256Sync(bytes))).toBe(referenceSha256(bytes));
    }

    const long = new Uint8Array(100_003).map((_, index) => index % 251);

    expect(hex(sha256Sync(long))).toBe(referenceSha256(long));
  });

  it("hashes a view that starts inside a larger buffer", () => {
    const buffer = new Uint8Array(200).map((_, index) => index);
    const slice = buffer.subarray(13, 150);

    expect(hex(sha256Sync(slice))).toBe(referenceSha256(slice));
  });

  it("sha256Hex gives lower-case hex of the same digest", async () => {
    await expect(sha256Hex(strToU8("abc"))).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
  });
});
