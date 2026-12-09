/**
 * @jest-environment node
 */
import { createHash, randomBytes } from "crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { deflateRawSync, gunzipSync, gzipSync, inflateRawSync } from "zlib";
import { unzipSync } from "fflate";
import * as sources from "scripts/buildSources";


type Entry = {
  data: Buffer;
  mode?: number;
  path: string;
  type: "file" | "link";
};

type TarItem = {
  data?: Buffer | string;
  linkname?: string;
  longName?: string;
  mode?: number;
  name: string;
  paxPath?: string;
  type?: string;
  ustarPrefix?: string;
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const PREFIX = `demo-${COMMIT}/`;

const sha256 = (bytes: Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");

const octal = (value: number, length: number): string =>
  `${value.toString(8).padStart(length - 1, "0")}\0`;

const header = (
  {
    linkname = "",
    mode = 0o644,
    name,
    type = "0",
    ustarPrefix = "",
  }: Omit<TarItem, "data">,
  size: number,
  { badSum = false, magic = "ustar\u000000" } = {}
): Buffer => {
  const block = Buffer.alloc(512);

  block.write(name, 0, 100, "utf8");
  block.write(octal(mode, 8), 100, "ascii");
  block.write(octal(0, 8), 108, "ascii");
  block.write(octal(0, 8), 116, "ascii");
  block.write(octal(size, 12), 124, "ascii");
  block.write(octal(0, 12), 136, "ascii");
  block.write("        ", 148, "ascii");
  block.write(type, 156, "ascii");
  block.write(linkname, 157, 100, "utf8");
  block.write(magic, 257, "binary");
  block.write(ustarPrefix, 345, 155, "utf8");

  let sum = 0;

  for (const byte of block) sum += byte;
  block.write(octal(badSum ? sum + 1 : sum, 7), 148, "ascii");
  block[155] = 0x20;

  return block;
};

const padded = (data: Buffer): Buffer =>
  Buffer.concat([data, Buffer.alloc((512 - (data.length % 512)) % 512)]);

const paxRecord = (key: string, value: string): string => {
  const body = ` ${key}=${value}\n`;
  let length = body.length + 1;

  while (`${length}${body}`.length !== length) length += 1;

  return `${length}${body}`;
};

const tarGz = (
  items: TarItem[],
  {
    commit = COMMIT,
    options = {},
  }: { commit?: string; options?: Parameters<typeof header>[2] } = {}
): Buffer => {
  const blocks: Buffer[] = [];

  if (commit !== "") {
    const pax = Buffer.from(paxRecord("comment", commit));

    blocks.push(
      header({ name: "pax_global_header", type: "g" }, pax.length),
      padded(pax)
    );
  }
  blocks.push(header({ mode: 0o755, name: PREFIX, type: "5" }, 0));
  for (const item of items) {
    const data = Buffer.from(item.data ?? "");

    if (item.paxPath !== undefined) {
      const pax = Buffer.from(paxRecord("path", item.paxPath));

      blocks.push(
        header({ name: "PaxHeader", type: "x" }, pax.length),
        padded(pax)
      );
    }
    if (item.longName !== undefined) {
      const name = Buffer.from(`${item.longName}\0`);

      blocks.push(
        header({ name: "././@LongLink", type: "L" }, name.length),
        padded(name)
      );
    }
    blocks.push(header(item, data.length, options), padded(data));
  }
  blocks.push(Buffer.alloc(1024));

  return gzipSync(Buffer.concat(blocks));
};

const read = (items: TarItem[], extra = {}): Entry[] =>
  sources.readTarGz(tarGz(items, extra), { commit: COMMIT, prefix: PREFIX });

const unzip = (zip: Buffer): Record<string, Buffer> =>
  Object.fromEntries(
    Object.entries(unzipSync(new Uint8Array(zip))).map(([name, data]) => [
      name,
      Buffer.from(data),
    ])
  );

const centralEntries = (
  zip: Buffer
): { date: number; method: number; mode: number; name: string }[] => {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const entries = [];

  for (let i = 0; i < count; i += 1) {
    const nameLength = zip.readUInt16LE(at + 28);

    entries.push({
      date: zip.readUInt16LE(at + 14),
      method: zip.readUInt16LE(at + 10),
      mode: Math.floor(zip.readUInt32LE(at + 38) / 65_536),
      name: zip.toString("utf8", at + 46, at + 46 + nameLength),
    });
    at +=
      46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }

  return entries;
};

describe("the tar.gz reader", () => {
  it("reads files and links inside the archive's folder, with their modes, and skips folders", () => {
    const entries = read([
      { data: "int main;", name: `${PREFIX}src/main.c` },
      { data: "#!/bin/sh", mode: 0o775, name: `${PREFIX}build.sh` },
      { mode: 0o755, name: `${PREFIX}src/`, type: "5" },
      { linkname: "../src/main.c", name: `${PREFIX}web/main.c`, type: "2" },
    ]);

    expect(
      entries.map(({ data, mode, path, type }) => [
        path,
        type,
        mode,
        data.toString(),
      ])
    ).toStrictEqual([
      ["src/main.c", "file", 0o644, "int main;"],
      ["build.sh", "file", 0o755, "#!/bin/sh"],
      ["web/main.c", "link", undefined, "../src/main.c"],
    ]);
  });

  it("takes long names from pax headers, GNU long-name headers and the ustar prefix field", () => {
    const long = `${PREFIX}${"deep/".repeat(30)}file.txt`;
    const entries = read([
      { data: "a", name: "ignored-pax", paxPath: long },
      {
        data: "b",
        longName: `${PREFIX}gnu/${"x".repeat(120)}`,
        name: "ignored-gnu",
      },
      { data: "c", name: "name.txt", ustarPrefix: `${PREFIX}split` },
    ]);

    expect(entries.map(({ path }) => path)).toStrictEqual([
      long.slice(PREFIX.length),
      `gnu/${"x".repeat(120)}`,
      "split/name.txt",
    ]);
  });

  it.each([
    [
      "a path outside the folder",
      [{ data: "x", name: "elsewhere/file" }],
      /outside the folder/,
    ],
    ["a .. part", [{ data: "x", name: `${PREFIX}a/../b` }], /path/],
    ["a . part", [{ data: "x", name: `${PREFIX}a/./b` }], /path/],
    ["an empty part", [{ data: "x", name: `${PREFIX}a//b` }], /path/],
    ["a backslash", [{ data: "x", name: `${PREFIX}a\\b` }], /path/],
    ["a control character", [{ data: "x", name: `${PREFIX}a\u0001b` }], /path/],
    [
      "the same path twice",
      [
        { data: "x", name: `${PREFIX}a` },
        { data: "y", name: `${PREFIX}a` },
      ],
      /twice/,
    ],
    [
      "a hard link",
      [{ linkname: `${PREFIX}a`, name: `${PREFIX}b`, type: "1" }],
      /kind of tar entry/,
    ],
    ["a device", [{ name: `${PREFIX}dev`, type: "3" }], /kind of tar entry/],
    [
      "a link out of the tree",
      [{ linkname: "../../etc/passwd", name: `${PREFIX}a`, type: "2" }],
      /outside its tree/,
    ],
    [
      "a link to the tree's own folder",
      [{ linkname: "..", name: `${PREFIX}a/b`, type: "2" }],
      /outside its tree/,
    ],
    [
      "an absolute link",
      [{ linkname: "/etc/passwd", name: `${PREFIX}a`, type: "2" }],
      /target/,
    ],
  ] as [string, TarItem[], RegExp][])("refuses %s", (_, items, message) => {
    expect(() => read(items)).toThrow(message);
  });

  it("refuses a header with a wrong checksum, a non-ustar header and a cut-off archive", () => {
    expect(() =>
      read([{ data: "x", name: `${PREFIX}a` }], { options: { badSum: true } })
    ).toThrow(/checksum/);
    expect(() =>
      read([{ data: "x", name: `${PREFIX}a` }], {
        options: { magic: "nottar\u0000\u0000" },
      })
    ).toThrow(/ustar/);

    const whole = gunzipSync(
      tarGz([{ data: "y".repeat(2000), name: `${PREFIX}a` }])
    );

    expect(() =>
      sources.readTarGz(gzipSync(whole.subarray(0, 512 * 4)), {
        commit: COMMIT,
        prefix: PREFIX,
      })
    ).toThrow(/ends inside an entry/);
  });

  it("refuses an archive of another commit, or one that names none", () => {
    expect(() =>
      read([{ data: "x", name: `${PREFIX}a` }], { commit: "f".repeat(40) })
    ).toThrow(/not of commit/);
    expect(() =>
      read([{ data: "x", name: `${PREFIX}a` }], { commit: "" })
    ).toThrow(/not of commit/);
  });
});

describe("the content digest", () => {
  const entries: Entry[] = [
    { data: Buffer.from("one"), mode: 0o644, path: "a.txt", type: "file" },
    { data: Buffer.from("two"), mode: 0o755, path: "b.sh", type: "file" },
    { data: Buffer.from("a.txt"), path: "c", type: "link" },
  ];
  const digest = sources.contentDigest(entries);

  it("does not depend on the order of the entries", () => {
    expect(sources.contentDigest([...entries].reverse())).toBe(digest);
  });

  it.each([
    ["a byte", 0, { ...entries[0], data: Buffer.from("onf") }],
    ["a mode", 0, { ...entries[0], mode: 0o755 }],
    ["a path", 0, { ...entries[0], path: "a2.txt" }],
    ["a file for a link", 2, { ...entries[2], mode: 0o644, type: "file" }],
  ] as [string, number, Entry][])(
    "changes with %s",
    (_, index, replacement) => {
      const changed = [...entries];

      changed[index] = replacement;
      expect(sources.contentDigest(changed)).not.toBe(digest);
    }
  );
});

describe("the DEFLATE coder", () => {
  const PHRASE = Buffer.from("forty bytes of a phrase that comes back!");
  const allBytes = Buffer.from(
    Array.from({ length: 256 * 8 }, (_, i) => i % 256)
  );
  const far = Buffer.concat([
    randomBytes(1000),
    Buffer.from("a phrase that comes back much later"),
    randomBytes(32_000),
    Buffer.from("a phrase that comes back much later"),
  ]);
  const cases: [string, Buffer][] = [
    ["nothing", Buffer.alloc(0)],
    ["one byte", Buffer.from("a")],
    ["two bytes", Buffer.from("ab")],
    ["a repeated phrase", Buffer.from("abcabcabcabcabcabcabc")],
    ["a long run", Buffer.alloc(100_000, 7)],
    [
      "runs around the longest match",
      Buffer.from(`${"x".repeat(258)}${"y".repeat(259)}${"z".repeat(517)}`),
    ],
    ["random bytes", randomBytes(70_000)],
    ["every byte value", allBytes],
    ["a match 32 KiB back", far],
    [
      "a repeat exactly 32,768 bytes back",
      Buffer.concat([PHRASE, randomBytes(32_768 - PHRASE.length), PHRASE]),
    ],
    [
      "a repeat 32,769 bytes back, just beyond the window",
      Buffer.concat([PHRASE, randomBytes(32_769 - PHRASE.length), PHRASE]),
    ],
    [
      "the pack builder's source",
      readFileSync(join(ROOT, "scripts/buildPacks.js")),
    ],
  ];

  it.each(cases)("round-trips %s through zlib's inflate", (_, input) => {
    expect(inflateRawSync(sources.deflateRaw(input)).equals(input)).toBe(true);
  });

  it("gives the same bytes as zlib's fixed-code mode where no match is possible", () => {
    for (const input of [
      Buffer.from("a"),
      Buffer.from("ab"),
      Buffer.from("zq"),
    ]) {
      expect(
        sources
          .deflateRaw(input)
          .equals(deflateRawSync(input, { strategy: 4   }))
      ).toBe(true);
    }
  });

  it("is deterministic and compresses text", () => {
    const text = readFileSync(join(ROOT, "scripts/buildSources.js"));
    const once = sources.deflateRaw(text);

    expect(sources.deflateRaw(text).equals(once)).toBe(true);
    expect(once.length).toBeLessThan(text.length / 2);
  });

  it("computes the standard CRC-32", () => {
    expect(sources.crc32(Buffer.from("123456789"))).toBe(0xcb_f4_39_26);
    expect(sources.crc32(Buffer.alloc(0))).toBe(0);
  });
});

describe("the zip writer", () => {
  const entries: Entry[] = [
    {
      data: Buffer.from("text ".repeat(200)),
      mode: 0o644,
      path: "b/text.txt",
      type: "file",
    },
    {
      data: Buffer.from(`#!/bin/sh\n${"echo hi\n".repeat(20)}`),
      mode: 0o755,
      path: "a/run.sh",
      type: "file",
    },
    { data: randomBytes(4096), mode: 0o644, path: "c/noise.bin", type: "file" },
    { data: Buffer.from("../b/text.txt"), path: "a/link", type: "link" },
    { data: Buffer.from("é"), mode: 0o644, path: "d/café.txt", type: "file" },
  ];
  const zip = sources.zipEntries(entries);

  it("holds every entry, readable by another zip reader", () => {
    const files = unzip(zip);

    expect(Object.keys(files).sort()).toStrictEqual(
      entries.map(({ path }) => path).sort()
    );
    for (const { data, path } of entries) {
      expect(files[path].equals(data)).toBe(true);
    }
  });

  it("sorts the entries, dates them 1980-01-01 and keeps modes and links", () => {
    expect(centralEntries(zip)).toStrictEqual([
      { date: 0x21, method: 0, mode: 0o120_777, name: "a/link" },
      { date: 0x21, method: 8, mode: 0o100_755, name: "a/run.sh" },
      { date: 0x21, method: 8, mode: 0o100_644, name: "b/text.txt" },
      { date: 0x21, method: 0, mode: 0o100_644, name: "c/noise.bin" },
      { date: 0x21, method: 0, mode: 0o100_644, name: "d/café.txt" },
    ]);
  });

  it("gives the same bytes whatever order the entries come in", () => {
    expect(sources.zipEntries([...entries].reverse()).equals(zip)).toBe(true);
  });

  it.each(["../x", "/abs", "a//b", "a/./b", ""])(
    "refuses the path %j",
    (path) => {
      expect(() =>
        sources.zipEntries([
          { data: Buffer.from("x"), mode: 0o644, path, type: "file" },
        ])
      ).toThrow(/path/);
    }
  );

  it("refuses a path listed twice", () => {
    expect(() =>
      sources.zipEntries([
        { data: Buffer.from("x"), mode: 0o644, path: "same", type: "file" },
        { data: Buffer.from("y"), mode: 0o644, path: "same", type: "file" },
      ])
    ).toThrow(/twice/);
  });
});

describe("building an archive", () => {
  let dir: string;
  let root: string;
  let upstreamDir: string;
  let outDir: string;
  let upstream: Record<
    string,
    {
      commit: string;
      digest: string;
      file: string;
      prefix: string;
      url: string;
    }
  >;
  const SOURCE_TXT = [
    "Demo: where the source is",
    "",
    "Archive: demo-source.zip",
    `SHA-256 of the archive: ${"0".repeat(64)}`,
    sources.ADDRESS_PLACEHOLDER,
    "",
  ].join("\r\n");
  const archive = {
    extraFiles: [
      { from: "apps/Demo/demo.js", to: "autonomi-os/apps/Demo/demo.js" },
    ],
    name: "demo-source.zip",
    pack: "demo",
    readme: () => "Demo README\n",
    trees: [{ into: "Demo-1.0/", upstream: "demo" }],
  };
  const upstreamItems: TarItem[] = [
    { data: "int main(void) { return 0; }\n", name: `${PREFIX}main.c` },
    { data: "all:\n\tcc main.c\n", name: `${PREFIX}Makefile` },
  ];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "build-sources-"));
    root = join(dir, "repo");
    upstreamDir = join(dir, "upstream");
    outDir = join(dir, "sources");
    mkdirSync(join(root, "packs", "demo"), { recursive: true });
    mkdirSync(join(root, "apps", "Demo"), { recursive: true });
    mkdirSync(upstreamDir);
    writeFileSync(join(root, "packs/demo/manifest.json"), '{"id":"demo"}\r\n');
    writeFileSync(join(root, "packs/demo/adapter.js"), "os.ready();\r\n");
    writeFileSync(join(root, "packs/demo/SOURCE.txt"), SOURCE_TXT);
    writeFileSync(join(root, "apps/Demo/demo.js"), "demo();\r\n");

    const gz = tarGz(upstreamItems);

    writeFileSync(join(upstreamDir, "demo.tar.gz"), gz);
    upstream = {
      demo: {
        commit: COMMIT,
        digest: sources.contentDigest(
          sources.readTarGz(gz, { commit: COMMIT, prefix: PREFIX })
        ),
        file: "demo.tar.gz",
        prefix: PREFIX,
        url: "https://codeload.github.com/example/demo/tar.gz/x",
      },
    };
  });

  afterEach(() => rmSync(dir, { force: true, recursive: true }));

  it("holds the README, the upstream tree, the changed files and the pack's files but not SOURCE.txt", () => {
    const { paths, zip } = sources.buildArchive(archive, {
      root,
      upstream,
      upstreamDir,
    });
    const files = unzip(zip);

    expect(paths).toStrictEqual([
      "Demo-1.0/Makefile",
      "Demo-1.0/main.c",
      "README.txt",
      "autonomi-os/apps/Demo/demo.js",
      "autonomi-os/packs/demo/adapter.js",
      "autonomi-os/packs/demo/manifest.json",
    ]);
    expect(Object.keys(files).sort()).toStrictEqual(paths);
    expect(files["README.txt"].toString()).toBe("Demo README\n");
    expect(files["autonomi-os/packs/demo/adapter.js"].toString()).toBe(
      "os.ready();\r\n"
    );
  });

  it("gives its checksum and the same bytes on every build", () => {
    const { sha256: sum, zip } = sources.buildArchive(archive, {
      root,
      upstream,
      upstreamDir,
    });

    expect(sum).toBe(sha256(zip));
    expect(
      sources
        .buildArchive(archive, { root, upstream, upstreamDir })
        .zip.equals(zip)
    ).toBe(true);
  });

  it("refuses an upstream archive whose files differ from the pinned digest", () => {
    writeFileSync(
      join(upstreamDir, "demo.tar.gz"),
      tarGz([
        { ...upstreamItems[0], data: "int main(void) { return 1; }\n" },
        upstreamItems[1],
      ])
    );
    expect(() =>
      sources.buildArchive(archive, { root, upstream, upstreamDir })
    ).toThrow(/content digest differs/);
  });

  it("accepts the same files gzipped another way", () => {
    const tar = gunzipSync(readFileSync(join(upstreamDir, "demo.tar.gz")));

    writeFileSync(
      join(upstreamDir, "demo.tar.gz"),
      gzipSync(tar, { level: 1 })
    );
    expect(() =>
      sources.buildArchive(archive, { root, upstream, upstreamDir })
    ).not.toThrow();
  });

  it("refuses a missing upstream archive, and does not download it when offline", async () => {
    rmSync(join(upstreamDir, "demo.tar.gz"));
    expect(() =>
      sources.buildArchive(archive, { root, upstream, upstreamDir })
    ).toThrow(/is not in/);

    const fetchSpy = jest.spyOn(globalThis, "fetch");

    await expect(
      sources.buildSources({
        archives: [archive],
        log: jest.fn(),
        offline: true,
        outDir,
        root,
        upstream,
        upstreamDir,
      })
    ).rejects.toThrow(/downloading is off/);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  const buildOptions = (): Parameters<typeof sources.buildSources>[0] => ({
    archives: [archive],
    log: jest.fn(),
    offline: true,
    outDir,
    root,
    upstream,
    upstreamDir,
  });

  it("reports a stale checksum in a check run, and writes nothing", async () => {
    const checked = await sources.buildSources({
      ...buildOptions(),
      check: true,
    });

    expect(checked[0].changed).toBe(true);
    expect(existsSync(join(outDir, "demo-source.zip"))).toBe(false);
    expect(readFileSync(join(root, "packs/demo/SOURCE.txt"), "utf8")).toBe(
      SOURCE_TXT
    );
  });

  it("writes the zip and its checksum into SOURCE.txt, keeping CRLF", async () => {
    const [result] = await sources.buildSources(buildOptions());

    expect(result.changed).toBe(true);
    expect(sha256(readFileSync(join(outDir, "demo-source.zip")))).toBe(
      result.sha256
    );
    expect(readFileSync(join(root, "packs/demo/SOURCE.txt"), "utf8")).toBe(
      SOURCE_TXT.replace("0".repeat(64), result.sha256)
    );
  });

  it("finds nothing to change on the next run", async () => {
    await sources.buildSources(buildOptions());

    expect(
      (await sources.buildSources({ ...buildOptions(), check: true }))[0]
        .changed
    ).toBe(false);
    expect((await sources.buildSources(buildOptions()))[0].changed).toBe(false);
  });

  it.each([
    [
      "no Archive line",
      SOURCE_TXT.replace("Archive: demo-source.zip", "Archive: other.zip"),
      /does not name/,
    ],
    [
      "no checksum line after it",
      SOURCE_TXT.replace("SHA-256 of the archive", "SHA-1 of the archive"),
      /must start/,
    ],
    [
      "no address line after that",
      SOURCE_TXT.replace(sources.ADDRESS_PLACEHOLDER, "Address: somewhere"),
      /Autonomi address/,
    ],
    [
      "an address that is not 64 hex",
      SOURCE_TXT.replace(
        sources.ADDRESS_PLACEHOLDER,
        "Autonomi address of the source archive: 0x1234"
      ),
      /Autonomi address/,
    ],
  ])("refuses a SOURCE.txt with %s", (_, text, message) => {
    writeFileSync(join(root, "packs/demo/SOURCE.txt"), text);
    expect(() =>
      sources.writeSourceSha(
        join(root, "packs/demo/SOURCE.txt"),
        "demo-source.zip",
        "a".repeat(64)
      )
    ).toThrow(message);
  });

  it("accepts a filled-in address and refuses to write something that is not a SHA-256", () => {
    const file = join(root, "packs/demo/SOURCE.txt");

    writeFileSync(
      file,
      SOURCE_TXT.replace(
        sources.ADDRESS_PLACEHOLDER,
        `Autonomi address of the source archive: ${"b".repeat(64)}`
      )
    );
    expect(
      sources.writeSourceSha(file, "demo-source.zip", "c".repeat(64))
    ).toBe(true);
    expect(() =>
      sources.writeSourceSha(file, "demo-source.zip", "not-a-hash")
    ).toThrow(/SHA-256/);
  });
});

describe("the repository's source archives", () => {
  const UPSTREAM_DIR = join(ROOT, "sources", "upstream");

  it.each(sources.ARCHIVES.map((archive) => [archive.pack, archive] as const))(
    "%s: SOURCE.txt names its archive, a checksum and the address placeholder or an address",
    (pack, archive) => {
      const file = join(ROOT, "packs", pack, "SOURCE.txt");
      const { sha } = sources.readSourceTxt(file, archive.name);
      const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n");

      expect(sha).toMatch(/^[0-9a-f]{64}$/);
      expect(text).toMatch(
        /\nAutonomi address of the source archive: (\(to be filled in after upload\)|[0-9a-f]{64})\n/
      );
      expect(text).not.toMatch(/ask the publisher of this pack/);
    }
  );

  it("pins each upstream archive by commit, on codeload.github.com", () => {
    for (const definition of Object.values(sources.UPSTREAM) as {
      commit: string;
      digest: string;
      prefix: string;
      url: string;
    }[]) {
      expect(definition.url.endsWith(`/${definition.commit}`)).toBe(true);
      expect(new URL(definition.url).hostname).toBe("codeload.github.com");
      expect(definition.digest).toMatch(/^[0-9a-f]{64}$/);
      expect(definition.prefix.endsWith(`${definition.commit}/`)).toBe(true);
    }
  });

  it("builds the archives SOURCE.txt names, when the upstream downloads are there", () => {
    const missing = Object.values(
      sources.UPSTREAM as Record<string, { file: string }>
    ).some(({ file }) => !existsSync(join(UPSTREAM_DIR, file)));

    if (missing) return;

    for (const archive of sources.ARCHIVES) {
      const built = sources.buildArchive(archive);
      const { sha } = sources.readSourceTxt(
        join(ROOT, "packs", archive.pack, "SOURCE.txt"),
        archive.name
      );

      expect([archive.name, built.sha256]).toStrictEqual([archive.name, sha]);
      expect(built.paths).not.toContain(
        `autonomi-os/packs/${archive.pack}/SOURCE.txt`
      );
      expect(built.paths).toContain("README.txt");
    }
  });
});
