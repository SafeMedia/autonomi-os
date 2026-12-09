/**
 * @jest-environment node
 */
import { createHash, generateKeyPairSync, sign } from "crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "fs";
import { homedir, tmpdir } from "os";
import { basename, join } from "path";
import * as builder from "scripts/buildPacks";
import * as modelTool from "scripts/modelPack";
import {
  type AppManifest,
  PERMISSION_KEYS,
  validateManifest,
} from "utils/apps/manifest";
import { keyFingerprint } from "utils/apps/signature";
import { unzipPackSync } from "utils/apps/zip";

type BuildPaths = {
  appsDir?: string;
  devDir?: string;
  iconsDir: string;
  optionalDir?: string;
  outDir: string;
  packsDir: string;
  programFilesDir: string;
};
type PackConfig = {
  builtBy?: string;
  folder?: string;
  icon: string;
  rewriteRootPaths?: boolean;
  upstreamBuild?: boolean;
};
type IndexEntry = {
  autonomi?: string;
  file?: string;
  fingerprint: string;
  icon: string;
  id: string;
  name: string;
  owner?: true;
  permissions: unknown[];
  publicKey: string;
  publisher: string;
  sha256?: string;
  shipped?: false;
  size?: number;
  version: string;
  window?: Record<string, unknown>;
};
type SigningKey = {
  development?: boolean;
  fingerprint: string;
  publicKey: string;
  sign: (bytes: Uint8Array) => Uint8Array;
};
type OwnerListing = { address: string; publicKey: string; publisher: string };
type PublishingRule = {
  blocked?: string;
  dev?: true;
  publishedBy: "owner" | "self";
  shipped?: false;
};
type BuildOptions = {
  dev?: boolean;
  devKey?: () => SigningKey;
  warn?: (line: string) => void;
};
type Builder = {
  ADDRESSES_FILE_NAME: string;
  appFolderFor: (config: PackConfig, paths: BuildPaths) => string | undefined;
  buildPack: (
    id: string,
    config: PackConfig,
    paths?: BuildPaths,
    signingKey?: SigningKey,
    listing?: OwnerListing | string
  ) => IndexEntry;
  buildPacks: (
    packs?: Record<string, PackConfig>,
    paths?: BuildPaths,
    signingKey?: SigningKey,
    options?: BuildOptions
  ) => IndexEntry[];
  checkListings: (
    listings: Map<string, OwnerListing | string>,
    publishing: Map<string, PublishingRule>
  ) => void;
  checkManifest: (manifest: unknown, id: string) => void;
  isPackEntryPath: (path: string) => boolean;
  isPublisherKeyText: (value: unknown) => boolean;
  listFiles: (dir: string, prefix?: string) => string[];
  OPTIONAL_RELEASES_FILE_NAME: string;
  PACKS: Record<string, PackConfig>;
  PERMISSION_KEYS: Set<string>;
  PUBLISHING_FILE_NAME: string;
  readAutonomiAddresses: (
    file: string,
    packIds: string[]
  ) => Map<string, OwnerListing | string>;
  readPublishing: (
    file: string,
    packIds: string[]
  ) => Map<string, PublishingRule>;
  relativePrefix: (filePath: string) => string;
  repeatedKey: (text: string) => string | undefined;
  rewriteRootPaths: (
    text: string,
    folder: string,
    filePath: string
  ) => { count: number; text: string };
  SOURCE_ADDRESS_PLACEHOLDER: string;
};

const {
  ADDRESSES_FILE_NAME,
  appFolderFor,
  buildPack,
  buildPacks,
  checkListings,
  checkManifest,
  isPackEntryPath,
  isPublisherKeyText,
  listFiles,
  OPTIONAL_RELEASES_FILE_NAME,
  PACKS,
  PERMISSION_KEYS: BUILDER_PERMISSION_KEYS,
  PUBLISHING_FILE_NAME,
  readAutonomiAddresses,
  readPublishing,
  relativePrefix,
  repeatedKey,
  rewriteRootPaths,
  SOURCE_ADDRESS_PLACEHOLDER,
} = builder as unknown as Builder;

const testKeyPair = generateKeyPairSync("ed25519");
const testPublicKey = testKeyPair.publicKey.export({ format: "jwk" })
  .x as string;
const TEST_KEY: SigningKey = {
  fingerprint: keyFingerprint(testPublicKey),
  publicKey: testPublicKey,
  sign: (bytes) => sign(undefined, bytes, testKeyPair.privateKey),
};

const makeKey = (development = false): SigningKey => {
  const pair = generateKeyPairSync("ed25519");
  const publicKey = pair.publicKey.export({ format: "jwk" }).x as string;

  return {
    ...(development && { development: true }),
    fingerprint: keyFingerprint(publicKey),
    publicKey,
    sign: (bytes) => sign(undefined, bytes, pair.privateKey),
  };
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACKS_DIR = join(ROOT, "packs");
const APPS_DIR = join(ROOT, "apps");
const PROGRAM_FILES_DIR = join(ROOT, "public/Program Files");
const ICONS_DIR = join(ROOT, "public/System/Icons/144x144");

const DEMO_MANIFEST = {
  adapter: "adapter.js",
  entry: "index.html",
  icon: "icon.webp",
  id: "demo",
  name: "Demo",
  permissions: [{ key: "storage", reason: "Keeps settings." }],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
};
const DEMO_CONFIG = {
  folder: "Demo",
  icon: "demo.webp",
  rewriteRootPaths: true,
};
const FAKE_WEBP = Buffer.from("RIFF....WEBPVP8 ", "latin1");
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0x80, 0x7f]);
const DEMO_HTML = [
  "<!doctype html><html><head>",
  '<base href="/Program%20Files/Demo/">',
  "<link rel=\"stylesheet\" href='/Program Files/Demo/sub/style.css'>",
  "</head><body>é</body></html>",
].join("");
const DEMO_CSS =
  "body { background: url(/Program Files/Demo/img.png); }\n" +
  'h1 { background: url("/Program%20Files/Demo/sub/../img.png"); }\n';

const write = (dir: string, path: string, data: Buffer | string): void => {
  const file = join(dir, ...path.split("/"));

  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
};

const makeFixture = (): BuildPaths => {
  const base = mkdtempSync(join(tmpdir(), "build-packs-"));
  const paths: BuildPaths = {
    iconsDir: join(base, "icons"),
    outDir: join(base, "out"),
    packsDir: join(base, "packs"),
    programFilesDir: join(base, "program-files"),
  };
  const packDir = join(paths.packsDir, "demo");
  const appDir = join(paths.programFilesDir, "Demo");

  write(packDir, "manifest.json", JSON.stringify(DEMO_MANIFEST));
  write(packDir, "adapter.js", "window.adapted = true;\n");
  write(packDir, ".DS_Store", "junk");
  write(appDir, "index.html", Buffer.from(DEMO_HTML, "latin1"));
  write(appDir, "sub/style.css", DEMO_CSS);
  write(appDir, "img.png", PNG_BYTES);
  write(appDir, "sub/.DS_Store", "junk");
  mkdirSync(paths.iconsDir, { recursive: true });
  writeFileSync(join(paths.iconsDir, "demo.webp"), FAKE_WEBP);
  write(
    paths.packsDir,
    "publishing.json",
    JSON.stringify({
      "a-demo": { publishedBy: "self" },
      demo: { publishedBy: "self" },
    })
  );

  return paths;
};

const addPack = (paths: BuildPaths, id: string): void => {
  write(
    join(paths.packsDir, id),
    "manifest.json",
    JSON.stringify({ ...DEMO_MANIFEST, id, name: `Pack ${id}` })
  );
  write(join(paths.packsDir, id), "adapter.js", "");
};

const addressOf = (listing: OwnerListing | string): string =>
  typeof listing === "string" ? listing : listing.address;

const quiet = (): BuildOptions => ({ warn: jest.fn() });

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const text = (bytes: Uint8Array | undefined): string =>
  Buffer.from(bytes ?? []).toString("latin1");

describe("buildPacks helpers", () => {
  it("makes a prefix relative to the file's folder", () => {
    expect(relativePrefix("index.html")).toBe("./");
    expect(relativePrefix("help/page.html")).toBe("../");
    expect(relativePrefix("a/b/c.css")).toBe("../../");
  });

  it("rewrites the app's own root path in every quoting style", () => {
    const { count, text: updated } = rewriteRootPaths(
      [
        '<base href="/Program%20Files/jspaint/">',
        "<script src='/Program Files/jspaint/src/app.js'>",
        "url(/Program Files/jspaint/images/a.png)",
        "src=/Program%20Files/jspaint/b.png",
        "`/Program Files/jspaint/c.js`",
      ].join("\n"),
      "jspaint",
      "help/page.html"
    );

    expect(count).toBe(5);
    expect(updated).toBe(
      [
        '<base href="../">',
        "<script src='../src/app.js'>",
        "url(../images/a.png)",
        "src=../b.png",
        "`../c.js`",
      ].join("\n")
    );
  });

  it("leaves other folders, /System/ and bare mentions alone", () => {
    const source = [
      '"/Program Files/Other/x.js"',
      '"/System/Icons/pc.webp"',
      "Program Files/jspaint/",
      '"/Program Files/jspaint"',
    ].join("\n");

    expect(rewriteRootPaths(source, "jspaint", "index.html")).toStrictEqual({
      count: 0,
      text: source,
    });
  });

  it("escapes folder names when building the pattern", () => {
    expect(
      rewriteRootPaths('"/Program Files/a.b+c/x.js"', "a.b+c", "index.html")
    ).toStrictEqual({ count: 1, text: '"./x.js"' });
    expect(
      rewriteRootPaths('"/Program Files/aXb+c/x.js"', "a.b+c", "index.html")
        .count
    ).toBe(0);
  });

  it.each([
    "index.html",
    "sub/dir/file.js",
    "help/flag&clouds.gif",
    "a".repeat(256),
  ])("accepts the pack path %p", (path) => {
    expect(isPackEntryPath(path)).toBe(true);
  });

  it.each([
    "",
    "/index.html",
    "../index.html",
    "a/../b",
    "a/./b",
    "./a",
    "__proto__",
    "a\u0000b",
    "a\nb",
    "a\u007Fb",
    "a:b",
    "a*b",
    'a"b',
    String.raw`a\b`,
    "a//b",
    "a/",
    "a".repeat(257),
  ])("rejects the pack path %p", (path) => {
    expect(isPackEntryPath(path)).toBe(false);
  });

  it("knows the same permission keys as the manifest contract", () => {
    expect([...BUILDER_PERMISSION_KEYS].sort()).toStrictEqual(
      [...PERMISSION_KEYS].sort()
    );
  });

  it("accepts a manifest a build depends on", () => {
    expect(() => checkManifest(DEMO_MANIFEST, "demo")).not.toThrow();
  });

  it.each([
    [{ ...DEMO_MANIFEST, id: "other" }, /id/],
    [{ ...DEMO_MANIFEST, sdk: 2 }, /sdk/],
    [{ ...DEMO_MANIFEST, entry: "/index.html" }, /entry/],
    [{ ...DEMO_MANIFEST, icon: "icon.png" }, /icon/],
    [{ ...DEMO_MANIFEST, adapter: "../x.js" }, /adapter/],
    [{ ...DEMO_MANIFEST, permissions: [{ key: "bogus" }] }, /bogus/],
    [
      {
        ...DEMO_MANIFEST,
        permissions: [{ key: "storage" }, { key: "storage" }],
      },
      /twice/,
    ],
    [{ ...DEMO_MANIFEST, permissions: undefined }, /permissions/],
    ["text", /not an object/],
  ])("rejects the manifest %j", (manifest, message) => {
    expect(() => checkManifest(manifest, "demo")).toThrow(message);
  });
});

describe("building a pack", () => {
  let paths: BuildPaths;

  beforeEach(() => {
    paths = makeFixture();
  });

  afterEach(() => {
    rmSync(join(paths.outDir, ".."), { force: true, recursive: true });
  });

  it("lists regular files sorted and skips .DS_Store", () => {
    expect(listFiles(join(paths.programFilesDir, "Demo"))).toStrictEqual([
      "img.png",
      "index.html",
      "sub/style.css",
    ]);
    expect(listFiles(join(paths.programFilesDir, "Missing"))).toStrictEqual([]);
  });

  const builtFiles = (): ReturnType<typeof unzipPackSync> =>
    unzipPackSync(new Uint8Array(readFileSync(join(paths.outDir, "demo.zip"))));

  it("zips the pack folder, the app folder and the icon, sorted", () => {
    buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    const { files } = builtFiles();

    expect([...files.keys()]).toStrictEqual([
      "adapter.js",
      "icon.webp",
      "img.png",
      "index.html",
      "manifest.json",
      "signature.json",
      "sub/style.css",
    ]);
    expect(Buffer.from(files.get("img.png") ?? [])).toStrictEqual(PNG_BYTES);
    expect(Buffer.from(files.get("icon.webp") ?? [])).toStrictEqual(FAKE_WEBP);
    expect(text(files.get("adapter.js"))).toBe("window.adapted = true;\n");
  });

  it("rewrites root paths relative to each text file, keeping other bytes", () => {
    buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    const { files } = builtFiles();

    expect(text(files.get("index.html"))).toBe(
      [
        "<!doctype html><html><head>",
        '<base href="./">',
        "<link rel=\"stylesheet\" href='./sub/style.css'>",
        "</head><body>\u00E9</body></html>",
      ].join("")
    );
    expect(text(files.get("sub/style.css"))).toBe(
      "body { background: url(../img.png); }\n" +
        'h1 { background: url("../sub/../img.png"); }\n'
    );
  });

  it("ships a manifest the OS accepts", () => {
    buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    const validation = validateManifest(
      JSON.parse(builtFiles().manifestText ?? "")
    );

    expect(validation).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
  });

  it("returns the index entry and copies the icon beside the zip", () => {
    const entry = buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);
    const zip = readFileSync(join(paths.outDir, "demo.zip"));

    expect(entry).toStrictEqual({
      file: "/packs/demo.zip",
      fingerprint: TEST_KEY.fingerprint,
      icon: "/System/Icons/demo.webp",
      id: "demo",
      name: "Demo",
      permissions: DEMO_MANIFEST.permissions,
      publicKey: TEST_KEY.publicKey,
      publisher: "Tests",
      sha256: sha256(zip),
      size: zip.length,
      version: "1.0.0",
    });
    expect(readFileSync(join(paths.outDir, "demo.webp"))).toStrictEqual(
      FAKE_WEBP
    );
  });

  it("produces the same bytes again whatever the source times are", () => {
    buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    const first = readFileSync(join(paths.outDir, "demo.zip"));
    const later = new Date(Date.now() + 86_400_000);

    for (const file of ["index.html", "sub/style.css", "img.png"]) {
      utimesSync(join(paths.programFilesDir, "Demo", file), later, later);
    }

    buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    expect(readFileSync(join(paths.outDir, "demo.zip")).equals(first)).toBe(
      true
    );
  });

  it("lets a pack folder file replace the app's file of the same name", () => {
    write(join(paths.packsDir, "demo"), "index.html", "<p>host page</p>");
    jest.spyOn(console, "info").mockReturnValue(undefined);

    buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    expect(text(builtFiles().files.get("index.html"))).toBe("<p>host page</p>");
  });

  it("uses an icon shipped in the pack folder over the OS icon", () => {
    write(join(paths.packsDir, "demo"), "icon.webp", "RIFF custom WEBP");

    const { icon } = buildPack("demo", DEMO_CONFIG, paths, TEST_KEY);

    expect(readFileSync(join(paths.outDir, "demo.webp"), "latin1")).toBe(
      "RIFF custom WEBP"
    );
    expect(icon).toBe("/packs/demo.webp");
  });

  it("lists the manifest's window options for the OS's placeholder entry", () => {
    const window = {
      defaultSize: { height: 300, width: 400 },
      singleton: true,
    };

    write(
      join(paths.packsDir, "demo"),
      "manifest.json",
      JSON.stringify({ ...DEMO_MANIFEST, window })
    );

    expect(
      buildPack("demo", DEMO_CONFIG, paths, TEST_KEY).window
    ).toStrictEqual(window);
  });

  it("takes a ported app's files from apps/ before public/Program Files", () => {
    const appsDir = join(paths.outDir, "..", "apps");

    write(join(appsDir, "Demo"), "index.html", "<p>moved</p>");
    buildPack("demo", DEMO_CONFIG, { ...paths, appsDir }, TEST_KEY);

    const { files } = builtFiles();

    expect(text(files.get("index.html"))).toBe("<p>moved</p>");
    expect(files.has("img.png")).toBe(false);
  });

  it("finds the app folder in apps/, else in public/Program Files", () => {
    const appsDir = join(paths.outDir, "..", "apps");

    expect(appFolderFor(DEMO_CONFIG, { ...paths, appsDir })).toBe(
      join(paths.programFilesDir, "Demo")
    );
    mkdirSync(join(appsDir, "Demo"), { recursive: true });
    expect(appFolderFor(DEMO_CONFIG, { ...paths, appsDir })).toBe(
      join(appsDir, "Demo")
    );
    expect(
      appFolderFor({ ...DEMO_CONFIG, folder: "Nope" }, paths)
    ).toBeUndefined();
  });

  it("does not rewrite when the pack is not configured for it", () => {
    buildPack(
      "demo",
      { ...DEMO_CONFIG, rewriteRootPaths: false },
      paths,
      TEST_KEY
    );

    expect(text(builtFiles().files.get("index.html"))).toContain(
      '<base href="/Program%20Files/Demo/">'
    );
  });

  it("fails when a root path to another folder would be left behind", () => {
    write(
      join(paths.programFilesDir, "Demo"),
      "other.js",
      'fetch("/Program Files/Other/data.json");'
    );

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /other\.js still refers to \/Program Files\//
    );
  });

  it("fails when the manifest names files that are not in the pack", () => {
    write(
      join(paths.packsDir, "demo"),
      "manifest.json",
      JSON.stringify({ ...DEMO_MANIFEST, adapter: "missing.js" })
    );

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /adapter "missing\.js" is not in the pack/
    );
  });

  it("fails when the manifest id is not the pack folder", () => {
    write(
      join(paths.packsDir, "demo"),
      "manifest.json",
      JSON.stringify({ ...DEMO_MANIFEST, id: "demo2" })
    );

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /does not match the pack folder/
    );
  });

  it("fails on a file name a pack may not contain", () => {
    write(join(paths.programFilesDir, "Demo"), "bad*name.txt", "x");

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /is not a pack path/
    );
  });

  it("fails when the icon is missing everywhere", () => {
    rmSync(join(paths.iconsDir, "demo.webp"));

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /icon/
    );
  });

  it("fails when the app folder is missing", () => {
    expect(() =>
      buildPack("demo", { ...DEMO_CONFIG, folder: "Nope" }, paths, TEST_KEY)
    ).toThrow(/app folder "Nope" does not exist/);
  });

  it("fails on a file that names this machine's home folder", () => {
    write(
      join(paths.programFilesDir, "Demo"),
      "debug.txt",
      `panicked at ${homedir()}/build/src/main.rs:12`
    );

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /demo: debug\.txt holds ".+"; a path of this machine never ships/
    );
  });

  it("fails on cargo's registry path, unless the binaries are upstream's own build", () => {
    write(
      join(paths.programFilesDir, "Demo"),
      "app.wasm",
      "/home/runner/.cargo/registry/src/index.crates.io-6f17d22bba15001f/tiff-0.9.1/src/decoder.rs"
    );

    expect(() => buildPack("demo", DEMO_CONFIG, paths, TEST_KEY)).toThrow(
      /app\.wasm holds "\.cargo\/registry\/src\/"; a path of this machine never ships/
    );
    expect(() =>
      buildPack(
        "demo",
        { ...DEMO_CONFIG, upstreamBuild: true },
        paths,
        TEST_KEY
      )
    ).not.toThrow();
  });

  it("refuses this machine's home folder in an upstream build too", () => {
    write(join(paths.programFilesDir, "Demo"), "app.wasm", `${homedir()}/x`);

    expect(() =>
      buildPack(
        "demo",
        { ...DEMO_CONFIG, upstreamBuild: true },
        paths,
        TEST_KEY
      )
    ).toThrow(/a path of this machine never ships/);
  });

  it("writes index.json for every pack, sorted by id", () => {
    const second = { ...DEMO_MANIFEST, id: "a-demo", name: "A Demo" };

    write(
      join(paths.packsDir, "a-demo"),
      "manifest.json",
      JSON.stringify(second)
    );
    write(join(paths.packsDir, "a-demo"), "adapter.js", "");

    const index = buildPacks(
      { "a-demo": DEMO_CONFIG, demo: DEMO_CONFIG },
      paths,
      TEST_KEY
    );
    const written = JSON.parse(
      readFileSync(join(paths.outDir, "index.json"), "utf8")
    ) as IndexEntry[];

    expect(index.map(({ id }) => id)).toStrictEqual(["a-demo", "demo"]);
    expect(written).toStrictEqual(index);
    expect(
      ["a-demo.zip", "a-demo.webp", "demo.zip", "demo.webp"].every((file) =>
        existsSync(join(paths.outDir, file))
      )
    ).toBe(true);
  });

  it("copies packs/sources.json, the App Store's source archives, beside index.json when there is one", () => {
    buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, quiet());
    expect(existsSync(join(paths.outDir, "sources.json"))).toBe(false);

    write(paths.packsDir, "sources.json", '[{ "id": "demo" }]\n');
    buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, quiet());
    expect(readFileSync(join(paths.outDir, "sources.json"), "utf8")).toBe(
      '[{ "id": "demo" }]\n'
    );
  });
});

describe("the Autonomi addresses of uploaded packs", () => {
  const ADDRESS = "0f".repeat(32);
  let paths: BuildPaths;

  const listAddresses = (contents: string): void =>
    writeFileSync(join(paths.packsDir, ADDRESSES_FILE_NAME), contents);

  const build = (key: SigningKey = TEST_KEY): IndexEntry[] =>
    buildPacks({ demo: DEMO_CONFIG }, paths, key);

  beforeEach(() => {
    paths = makeFixture();
  });

  afterEach(() => {
    rmSync(join(paths.outDir, ".."), { force: true, recursive: true });
  });

  it("writes a listed address into the pack's entry, after its file", () => {
    listAddresses(JSON.stringify({ demo: ADDRESS }));

    const [entry] = build();
    const written = JSON.parse(
      readFileSync(join(paths.outDir, "index.json"), "utf8")
    ) as IndexEntry[];

    expect(entry.autonomi).toBe(ADDRESS);
    expect(written).toStrictEqual([entry]);
    expect(Object.keys(entry).slice(4, 7)).toStrictEqual([
      "sha256",
      "file",
      "autonomi",
    ]);
  });

  it.each([
    ["an empty list", "{}\n"],
    ["no list at all", undefined],
  ])("gives no address with %s", (_label, contents) => {
    if (contents !== undefined) listAddresses(contents);

    expect(build()[0]).not.toHaveProperty("autonomi");
  });

  it.each([
    [
      "a wrong length",
      { demo: ADDRESS.slice(1) },
      /the address of "demo" has 63 characters; an address is 64 lower-case hex characters/,
    ],
    [
      "upper case",
      { demo: ADDRESS.toUpperCase() },
      /the address of "demo" has upper-case letters/,
    ],
    [
      "an unknown pack id",
      { "not-a-pack": ADDRESS },
      /"not-a-pack" is not a pack this build makes \(demo\)/,
    ],
    [
      "a 0x prefix",
      { demo: `0x${ADDRESS.slice(2)}` },
      /the address of "demo" starts with "0x"/,
    ],
    ["a number", { demo: 42 }, /the address of "demo" is not text/],
    [
      "letters past f",
      { demo: `${ADDRESS.slice(1)}g` },
      /the address of "demo" has characters other than 0-9 and a-f/,
    ],
    ["a list instead of an object", [ADDRESS], /must be one JSON object/],
  ])(
    "fails the build on %s, before building anything",
    (_label, value, message) => {
      listAddresses(JSON.stringify(value));

      expect(build).toThrow(message);
      expect(existsSync(join(paths.outDir, "demo.zip"))).toBe(false);
    }
  );

  it("fails the build on a file that is not JSON or names a pack twice", () => {
    listAddresses("{ demo: nope }");

    expect(build).toThrow(/autonomi-addresses\.json is not valid JSON/);

    listAddresses(`{"demo": "${ADDRESS}", "demo": "${"1".repeat(64)}"}`);

    expect(build).toThrow(/lists "demo" more than once/);
  });

  it("leaves the addresses out of a development-signed build, with one warning", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {
      // empty
    });

    try {
      listAddresses(JSON.stringify({ demo: ADDRESS }));

      expect(build({ ...TEST_KEY, development: true })[0]).not.toHaveProperty(
        "autonomi"
      );
      expect(warn.mock.calls).toStrictEqual([
        [expect.stringMatching(/development-signed packs cannot match them/)],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("checks an address given to buildPack directly", () => {
    expect(() =>
      buildPack("demo", DEMO_CONFIG, paths, TEST_KEY, ADDRESS.toUpperCase())
    ).toThrow(
      "demo: the Autonomi address must be 64 lower-case hex characters"
    );
    expect(
      buildPack("demo", DEMO_CONFIG, paths, TEST_KEY, ADDRESS).autonomi
    ).toBe(ADDRESS);
  });

  it("accepts the repository's own list for the bundled packs", () => {
    const listed = readAutonomiAddresses(
      join(PACKS_DIR, ADDRESSES_FILE_NAME),
      Object.keys(PACKS)
    );

    expect(existsSync(join(PACKS_DIR, ADDRESSES_FILE_NAME))).toBe(true);
    expect(
      [...listed.values()].every((listing) =>
        /^[\da-f]{64}$/.test(addressOf(listing))
      )
    ).toBe(true);
  });
});

describe("who publishes each pack (publishing.json)", () => {
  let paths: BuildPaths;

  const listPublishing = (contents: unknown): void =>
    writeFileSync(
      join(paths.packsDir, PUBLISHING_FILE_NAME),
      typeof contents === "string" ? contents : JSON.stringify(contents)
    );

  const signerOf = (id: string): string => {
    const { files } = unzipPackSync(
      new Uint8Array(readFileSync(join(paths.outDir, `${id}.zip`)))
    );

    return (
      JSON.parse(text(files.get("signature.json"))) as { publicKey: string }
    ).publicKey;
  };

  beforeEach(() => {
    paths = makeFixture();
  });

  afterEach(() => {
    rmSync(join(paths.outDir, ".."), { force: true, recursive: true });
  });

  it("lists every pack of the repository with who publishes it", () => {
    const publishing = readPublishing(
      join(PACKS_DIR, PUBLISHING_FILE_NAME),
      Object.keys(PACKS)
    );
    const by = (who: string): string[] =>
      [...publishing]
        .filter(([, rule]) => rule.publishedBy === who && !rule.blocked)
        .map(([id]) => id);

    expect(by("self")).toStrictEqual(
      expect.arrayContaining([
        "autotube",
        "classicube",
        "cube-racer",
        "dx-ball",
        "kiwi-irc",
        "monaco",
        "paint",
        "penguin-glide",
        "pinball",
        "ruffle",
        "tic80",
        "tinymce",
        "vim",
      ])
    );
    expect([by("owner"), publishing.get("quake3")]).toStrictEqual([
      ["quake3"],
      { listed: false, publishedBy: "owner" },
    ]);
    expect([
      publishing.get("paint")?.blocked,
      publishing.get("classicube")?.blocked,
    ]).toStrictEqual([undefined, undefined]);
    expect([
      publishing.get("autonomi-demo"),
      publishing.get("autotube"),
    ]).toStrictEqual([
      { dev: true, publishedBy: "self" },
      { publishedBy: "self" },
    ]);
  });

  it("fails the build without publishing.json, before building anything", () => {
    rmSync(join(paths.packsDir, PUBLISHING_FILE_NAME));

    expect(() => buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY)).toThrow(
      /publishing\.json is missing; it says who publishes each pack/
    );
    expect(existsSync(join(paths.outDir, "demo.zip"))).toBe(false);
  });

  it("fails the build on a pack it does not list, naming the pack", () => {
    addPack(paths, "other");

    expect(() =>
      buildPacks(
        { demo: DEMO_CONFIG, other: DEMO_CONFIG },
        paths,
        TEST_KEY,
        quiet()
      )
    ).toThrow(/does not say who publishes other; add each/);
    expect(existsSync(join(paths.outDir, "demo.zip"))).toBe(false);
  });

  it("allows packs this build does not make, checked all the same", () => {
    listPublishing({
      demo: { publishedBy: "self" },
      "not-built": { publishedBy: "owner" },
    });

    expect(
      buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, quiet())
    ).toHaveLength(1);

    listPublishing({
      demo: { publishedBy: "self" },
      "not-built": { publishedBy: "nobody" },
    });

    expect(() => buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY)).toThrow(
      /"not-built" needs "publishedBy": "self"/
    );
  });

  it.each([
    ["no publishedBy", { demo: {} }, /"demo" needs "publishedBy"/],
    ["another word", { demo: { publishedBy: "me" } }, /"demo" needs/],
    ["text instead of a rule", { demo: "self" }, /"demo" needs/],
    [
      "an unknown field",
      { demo: { by: "x", publishedBy: "self" } },
      /"demo" has the unknown field "by"/,
    ],
    [
      "blocked on an owner's pack",
      { demo: { blocked: "why", publishedBy: "owner" } },
      /"demo" is published by its owner, so it cannot be "blocked"/,
    ],
    [
      "blocked on an owner's pack kept off the list",
      { demo: { blocked: "why", listed: false, publishedBy: "owner" } },
      /"demo" is published by its owner, so it cannot be "blocked"/,
    ],
    [
      "listed on a pack of ours",
      { demo: { listed: false, publishedBy: "self" } },
      /"demo" is published by the owner of this OS, so it is always listed/,
    ],
    [
      "listed as anything but false",
      { demo: { listed: true, publishedBy: "owner" } },
      /"listed" of "demo" may only be false/,
    ],
    [
      "an empty reason",
      { demo: { blocked: " ", publishedBy: "self" } },
      /"blocked" of "demo" must say why/,
    ],
    [
      "a reason of two lines",
      { demo: { blocked: "one\ntwo", publishedBy: "self" } },
      /"blocked" of "demo" must say why/,
    ],
    [
      "a reason that is too long",
      { demo: { blocked: "x".repeat(301), publishedBy: "self" } },
      /at most 300 characters/,
    ],
    [
      "a reason that is not text",
      { demo: { blocked: true, publishedBy: "self" } },
      /"blocked" of "demo" must say why/,
    ],
    [
      "a name that is not a pack id",
      { Demo: { publishedBy: "self" }, demo: { publishedBy: "self" } },
      /"Demo" is not a pack id/,
    ],
    ["a list", [{ demo: { publishedBy: "self" } }], /must be one JSON object/],
  ])("refuses %s", (_label, contents, message) => {
    listPublishing(contents);

    expect(() => buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY)).toThrow(
      message
    );
  });

  it("refuses a file that is not JSON or gives a pack twice", () => {
    listPublishing("{ demo: self }");

    expect(() => buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY)).toThrow(
      /publishing\.json is not valid JSON/
    );

    listPublishing(
      '{ "demo": { "publishedBy": "self" }, "demo": { "publishedBy": "owner" } }'
    );

    expect(() => buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY)).toThrow(
      /lists "demo" more than once/
    );
  });

  it("finds a key given twice in one object, at any depth", () => {
    expect(
      repeatedKey('{"a":1,"b":{"x":1,"y":[{"x":1},{"x":2}]}}')
    ).toBeUndefined();
    expect(repeatedKey('{"a":{"x":1,"x":2}}')).toBe("x");
    expect(repeatedKey(String.raw`{"a\"b":1, "a\"b" : 2}`)).toBe('a"b');
    expect(repeatedKey('["x","x",{"x":"x"}]')).toBeUndefined();
  });

  it("leaves an owner's pack marked unlisted out of the catalog, as Quake III is since 2026-11-11", () => {
    addPack(paths, "other");
    addPack(paths, "shown");
    listPublishing({
      demo: { publishedBy: "self" },
      other: { listed: false, publishedBy: "owner" },
      shown: { publishedBy: "owner" },
    });

    const index = buildPacks(
      { demo: DEMO_CONFIG, other: DEMO_CONFIG, shown: DEMO_CONFIG },
      paths,
      TEST_KEY,
      quiet()
    );

    expect(index.map(({ id }) => id)).toStrictEqual(["demo", "shown"]);
    expect(
      readPublishing(join(paths.packsDir, "publishing.json"), []).get("other")
    ).toStrictEqual({ listed: false, publishedBy: "owner" });
  });

  it("signs only our own packs that are not blocked with a release key, and the blocked ones with the development key; an owner's pack is listed, not built", () => {
    const releaseKey = makeKey();
    const devKey = makeKey(true);
    const makeDevKey = jest.fn(() => devKey);
    const warn = jest.fn();

    addPack(paths, "other");
    addPack(paths, "third");
    listPublishing({
      demo: { publishedBy: "self" },
      other: { publishedBy: "owner" },
      third: { blocked: "holds art we may not share", publishedBy: "self" },
    });

    const index = buildPacks(
      { demo: DEMO_CONFIG, other: DEMO_CONFIG, third: DEMO_CONFIG },
      paths,
      releaseKey,
      { devKey: makeDevKey, warn }
    );

    expect(index.map(({ fingerprint }) => fingerprint)).toStrictEqual([
      releaseKey.fingerprint,
      undefined,
      devKey.fingerprint,
    ]);
    expect(["demo", "third"].map(signerOf)).toStrictEqual([
      releaseKey.publicKey,
      devKey.publicKey,
    ]);
    expect({
      entry: index[1],
      publisher: "publisher" in index[1],
      zip: existsSync(join(paths.outDir, "other.zip")),
    }).toMatchObject({
      entry: { id: "other", shipped: false },
      publisher: false,
      zip: false,
    });
    expect(makeDevKey).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls).toStrictEqual([
      [
        `[packs] warning: third is blocked (holds art we may not share), so this build signs it with the development key (${devKey.fingerprint}), for local use only`,
      ],
    ]);
  });

  it("keeps the release key from a pack whose SOURCE.txt still waits for its source archive's address", () => {
    const releaseKey = makeKey();
    const devKey = makeKey(true);
    const warn = jest.fn();
    const sourceFile = join(paths.packsDir, "demo", "SOURCE.txt");

    listPublishing({ demo: { publishedBy: "self" } });
    writeFileSync(
      sourceFile,
      `Autonomi address of the source archive: ${SOURCE_ADDRESS_PLACEHOLDER}\n`
    );

    const [waiting] = buildPacks({ demo: DEMO_CONFIG }, paths, releaseKey, {
      devKey: () => devKey,
      warn,
    });

    writeFileSync(
      sourceFile,
      `Autonomi address of the source archive: ${"a".repeat(64)}\n`
    );

    const [ready] = buildPacks({ demo: DEMO_CONFIG }, paths, releaseKey, {
      devKey: () => devKey,
      warn: jest.fn(),
    });

    expect(waiting.fingerprint).toBe(devKey.fingerprint);
    expect(warn.mock.calls).toStrictEqual([
      [
        `[packs] warning: demo has no source archive address in its SOURCE.txt yet (run yarn build:sources, upload the archive and write its address there), so this build signs it with the development key (${devKey.fingerprint}), for local use only`,
      ],
    ]);
    expect(ready.fingerprint).toBe(releaseKey.fingerprint);
  });

  it("signs everything with the development key when that is the build's key, without a warning per pack", () => {
    const devKey = makeKey(true);
    const makeDevKey = jest.fn(() => makeKey(true));
    const warn = jest.fn();

    addPack(paths, "other");
    listPublishing({
      demo: { blocked: "not yet", publishedBy: "self" },
      other: { publishedBy: "owner" },
    });

    const index = buildPacks(
      { demo: DEMO_CONFIG, other: DEMO_CONFIG },
      paths,
      devKey,
      { devKey: makeDevKey, warn }
    );

    expect(index.map(({ publicKey }) => publicKey)).toStrictEqual([
      devKey.publicKey,
      undefined,
    ]);
    expect(makeDevKey).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("packs published by their owners", () => {
  const ADDRESS = "ab".repeat(32);
  const OUR_ADDRESS = "cd".repeat(32);
  const ownerKey = makeKey();
  const OWNER: OwnerListing = {
    address: ADDRESS,
    publicKey: ownerKey.publicKey,
    publisher: "Demo Games Ltd",
  };
  let paths: BuildPaths;

  const listAddresses = (contents: unknown): void =>
    writeFileSync(
      join(paths.packsDir, ADDRESSES_FILE_NAME),
      typeof contents === "string" ? contents : JSON.stringify(contents)
    );

  const listPublishing = (contents: Record<string, PublishingRule>): void =>
    writeFileSync(
      join(paths.packsDir, PUBLISHING_FILE_NAME),
      JSON.stringify(contents)
    );

  const build = (
    key: SigningKey = TEST_KEY,
    warn: (line: string) => void = jest.fn()
  ): IndexEntry[] =>
    buildPacks({ demo: DEMO_CONFIG }, paths, key, {
      devKey: () => makeKey(true),
      warn,
    });

  beforeEach(() => {
    paths = makeFixture();
    listPublishing({ demo: { publishedBy: "owner" } });
  });

  afterEach(() => {
    rmSync(join(paths.outDir, ".."), { force: true, recursive: true });
  });

  it("names the owner's upload, key and publisher, with no sha256 and no local copy, as an app the OS does not come with", () => {
    const window = { defaultSize: { height: 300, width: 400 } };

    write(
      join(paths.packsDir, "demo"),
      "manifest.json",
      JSON.stringify({ ...DEMO_MANIFEST, window })
    );
    write(paths.outDir, "demo.zip", "old local copy");
    listAddresses({ demo: { ...OWNER, publisher: "  Demo Games Ltd " } });

    const [entry] = build();
    const written = JSON.parse(
      readFileSync(join(paths.outDir, "index.json"), "utf8")
    ) as IndexEntry[];

    expect(entry).toStrictEqual({
      autonomi: ADDRESS,
      fingerprint: ownerKey.fingerprint,
      icon: "/System/Icons/demo.webp",
      id: "demo",
      name: "Demo",
      owner: true,
      permissions: DEMO_MANIFEST.permissions,
      publicKey: ownerKey.publicKey,
      publisher: "Demo Games Ltd",
      shipped: false,
      version: "1.0.0",
      window,
    });
    expect(written).toStrictEqual([entry]);
    expect(existsSync(join(paths.outDir, "demo.zip"))).toBe(false);
    expect(existsSync(join(paths.outDir, "demo.webp"))).toBe(false);
  });

  it("keeps an owner's entry in a development-signed build, and drops only our own addresses, with one warning", () => {
    const warn = jest.fn();

    addPack(paths, "other");
    listPublishing({
      demo: { publishedBy: "owner" },
      other: { publishedBy: "self" },
    });
    listAddresses({ demo: OWNER, other: OUR_ADDRESS });

    const index = buildPacks(
      { demo: DEMO_CONFIG, other: DEMO_CONFIG },
      paths,
      makeKey(true),
      { warn }
    );

    expect(index[0]).toMatchObject({ autonomi: ADDRESS, owner: true });
    expect(index[1]).not.toHaveProperty("autonomi");
    expect(warn.mock.calls).toStrictEqual([
      [
        expect.stringMatching(
          /lists 1 uploaded pack\(s\) of ours, but development-signed packs cannot match them/
        ),
      ],
    ]);
  });

  it("writes our own address for one of our packs signed with a release key", () => {
    listPublishing({ demo: { publishedBy: "self" } });
    listAddresses({ demo: OUR_ADDRESS });

    expect(build()[0]).toMatchObject({ autonomi: OUR_ADDRESS });
  });

  it.each([
    [
      "an owner's entry for one of our packs",
      { publishedBy: "self" as const },
      OWNER,
      /"demo" is published by the owner of this OS \("self" in publishing\.json\), so it takes a plain address, not an owner's entry/,
    ],
    [
      "a plain address for an owner's pack",
      { publishedBy: "owner" as const },
      ADDRESS,
      /"demo" is published by its owner \(publishing\.json\), so it takes an owner's entry/,
    ],
    [
      "an address for a blocked pack",
      { blocked: "art we may not share", publishedBy: "self" as const },
      ADDRESS,
      /"demo" is blocked \(art we may not share\), so it cannot have an Autonomi address/,
    ],
  ])("fails the build on %s", (_label, rule, listing, message) => {
    listPublishing({ demo: rule });
    listAddresses({ demo: listing });

    expect(() => build()).toThrow(message);
    expect(existsSync(join(paths.outDir, "index.json"))).toBe(false);
  });

  const RTL_OVERRIDE = String.fromCodePoint(0x20_2e);

  it.each([
    [
      "an unknown field",
      { ...OWNER, sha256: "0".repeat(64) },
      /has the unknown field "sha256"/,
    ],
    [
      "no address",
      { publicKey: OWNER.publicKey, publisher: OWNER.publisher },
      /has an address that is missing/,
    ],
    [
      "an address in upper case",
      { ...OWNER, address: ADDRESS.toUpperCase() },
      /has an address that has upper-case letters/,
    ],
    [
      "a key of the wrong length",
      { ...OWNER, publicKey: OWNER.publicKey.slice(1) },
      /has a publicKey that is not an Ed25519 public key/,
    ],
    [
      "a padded key",
      { ...OWNER, publicKey: `${OWNER.publicKey}=` },
      /has a publicKey that is not/,
    ],
    [
      "a key in base64 rather than base64url",
      { ...OWNER, publicKey: `${OWNER.publicKey.slice(0, 42)}+` },
      /has a publicKey that is not/,
    ],
    [
      "no publisher name",
      { address: ADDRESS, publicKey: OWNER.publicKey },
      /has a publisher name that is missing/,
    ],
    [
      "a publisher name of 49 characters",
      { ...OWNER, publisher: "x".repeat(49) },
      /has a publisher name that is longer than 48 characters/,
    ],
    [
      "a publisher name of two lines",
      { ...OWNER, publisher: "Demo\nGames" },
      /has a publisher name that holds a line break/,
    ],
    [
      "a publisher name with a direction override",
      { ...OWNER, publisher: `Demo${RTL_OVERRIDE}Games` },
      /has a publisher name that holds a line break or another invisible character/,
    ],
  ])("refuses an owner's entry with %s", (_label, listing, message) => {
    listAddresses({ demo: listing });

    expect(() => build()).toThrow(message);
  });

  it("refuses an owner's entry that gives a field twice", () => {
    listAddresses(
      `{ "demo": { "address": "${ADDRESS}", "publicKey": "${OWNER.publicKey}", "publisher": "A", "publisher": "B" } }`
    );

    expect(() => build()).toThrow(/lists "publisher" more than once/);
  });

  it("checks an owner's entry given to buildPack directly", () => {
    expect(() =>
      buildPack("demo", DEMO_CONFIG, paths, TEST_KEY, {
        ...OWNER,
        publicKey: "short",
      })
    ).toThrow(/^demo: the owner's entry has a publicKey that is not/);
    expect(
      buildPack("demo", DEMO_CONFIG, paths, TEST_KEY, OWNER)
    ).toMatchObject({ owner: true, publicKey: ownerKey.publicKey });
  });

  it.each([
    [ownerKey.publicKey, true],
    [TEST_KEY.publicKey, true],
    [ownerKey.publicKey.slice(0, 42), false],
    ["A".repeat(43), true],
    [`${"A".repeat(42)}B`, false],
    [42, false],
  ])("reads %p as a publisher key: %p", (value, expected) => {
    expect(isPublisherKeyText(value)).toBe(expected);
  });
});

describe("the bundled packs", () => {
  const modelsFolder = basename(modelTool.DEFAULT_PATHS.manifestsDir);
  const packIds = readdirSync(PACKS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== modelsFolder)
    .map((entry) => entry.name)
    .sort();

  it("are all configured in the builder, and nothing else is", () => {
    expect(Object.keys(PACKS).sort()).toStrictEqual(packIds);
  });

  const manifestOf = (id: string): Record<string, unknown> =>
    JSON.parse(
      readFileSync(join(PACKS_DIR, id, "manifest.json"), "utf8")
    ) as Record<string, unknown>;

  it.each(packIds)("%s has a manifest the OS accepts", (id) => {
    expect(validateManifest(manifestOf(id))).toStrictEqual({
      manifest: expect.anything() as AppManifest,
      ok: true,
    });
  });

  it.each(packIds)("%s has a manifest the builder accepts", (id) => {
    const manifest = manifestOf(id);

    expect(manifest.id).toBe(id);
    expect(manifest.icon).toBe("icon.webp");
    expect(() => checkManifest(manifest, id)).not.toThrow();
  });

  it.each(packIds)("%s names files that exist in its sources", (id) => {
    const manifest = manifestOf(id) as {
      adapter?: string;
      entry: string;
      icon?: string;
    };
    const { folder, icon } = PACKS[id];
    const appDir = appFolderFor(PACKS[id], {
      appsDir: APPS_DIR,
      iconsDir: ICONS_DIR,
      outDir: "",
      packsDir: PACKS_DIR,
      programFilesDir: PROGRAM_FILES_DIR,
    });
    const sources = [join(PACKS_DIR, id), appDir ?? ""];
    const exists = (path: string): boolean =>
      sources.some((dir) => existsSync(join(dir, ...path.split("/"))));
    const notBuilt = appDir === undefined && PACKS[id].builtBy !== undefined;

    expect(notBuilt ? undefined : appDir).toBe(
      folder === undefined || notBuilt ? undefined : join(APPS_DIR, folder)
    );
    expect(
      PACKS[id].builtBy === undefined ||
        existsSync(join(ROOT, PACKS[id].builtBy ?? ""))
    ).toBe(true);
    expect(
      existsSync(join(ICONS_DIR, icon)) || exists(manifest.icon ?? "")
    ).toBe(true);
    expect(exists(manifest.entry)).toBe(true);
    expect(manifest.adapter === undefined || exists(manifest.adapter)).toBe(
      true
    );
  });

  it.each(packIds)("%s is no longer served from public/", (id) => {
    const { folder } = PACKS[id];

    expect(
      folder !== undefined && existsSync(join(PROGRAM_FILES_DIR, folder))
    ).toBe(false);
  });
});

describe('development packs (publishing.json "dev")', () => {
  let paths: BuildPaths;
  const DEV_PACKS: Record<string, PackConfig> = {
    demo: DEMO_CONFIG,
    "dev-demo": { icon: "demo.webp" },
  };

  beforeEach(() => {
    paths = { ...makeFixture() };
    paths.devDir = join(paths.outDir, "..", "dev-packs");
    write(
      join(paths.packsDir, "dev-demo"),
      "manifest.json",
      JSON.stringify({
        ...DEMO_MANIFEST,
        adapter: undefined,
        id: "dev-demo",
        name: "Dev Demo",
      })
    );
    write(join(paths.packsDir, "dev-demo"), "index.html", "<p>dev</p>");
    write(
      paths.packsDir,
      PUBLISHING_FILE_NAME,
      JSON.stringify({
        demo: { publishedBy: "self" },
        "dev-demo": { dev: true, publishedBy: "self" },
      })
    );
  });

  afterEach(() => {
    rmSync(join(paths.outDir, ".."), { force: true, recursive: true });
  });

  it("are neither built nor listed by an ordinary build", () => {
    const index = buildPacks(DEV_PACKS, paths, TEST_KEY, {
      ...quiet(),
      dev: false,
    });

    expect(index.map(({ id }) => id)).toStrictEqual(["demo"]);
    expect(existsSync(join(paths.outDir, "dev-demo.zip"))).toBe(false);
    expect(existsSync(paths.devDir ?? "")).toBe(false);
  });

  it("are built with PACKS_DEV=1 into their own folder, with the development key, still never into the OS's packs or the catalog, and an owner's pack kept off the list is not built", () => {
    const devKey = makeKey(true);

    addPack(paths, "kept");
    write(
      paths.packsDir,
      PUBLISHING_FILE_NAME,
      JSON.stringify({
        demo: { publishedBy: "self" },
        "dev-demo": { dev: true, publishedBy: "self" },
        kept: { listed: false, publishedBy: "owner" },
      })
    );

    const index = buildPacks(
      { ...DEV_PACKS, kept: DEMO_CONFIG },
      paths,
      TEST_KEY,
      {
        ...quiet(),
        dev: true,
        devKey: () => devKey,
      }
    );
    const { files } = unzipPackSync(
      new Uint8Array(readFileSync(join(paths.devDir ?? "", "dev-demo.zip")))
    );

    expect(index.map(({ id }) => id)).toStrictEqual(["demo"]);
    expect(readdirSync(paths.devDir ?? "").sort()).toStrictEqual([
      "dev-demo.webp",
      "dev-demo.zip",
    ]);
    expect([...files.keys()].sort()).toStrictEqual([
      "icon.webp",
      "index.html",
      "manifest.json",
      "signature.json",
    ]);
    expect(
      (JSON.parse(text(files.get("signature.json"))) as { publicKey: string })
        .publicKey
    ).toBe(devKey.publicKey);
    expect(readdirSync(paths.outDir).sort()).toStrictEqual([
      "demo.webp",
      "demo.zip",
      "index.json",
    ]);
  });

  it.each([
    [
      "a dev that is not true",
      { dev: "yes", publishedBy: "self" },
      /"dev" of "dev-demo" may only be true/,
    ],
    [
      "an owner's pack",
      { dev: true, publishedBy: "owner" },
      /cannot be a development pack/,
    ],
    [
      "a blocked one",
      { blocked: "not ready", dev: true, publishedBy: "self" },
      /never uploaded, so it cannot be "blocked"/,
    ],
  ])("refuses %s", (_label, rule, message) => {
    write(
      paths.packsDir,
      PUBLISHING_FILE_NAME,
      JSON.stringify({ demo: { publishedBy: "self" }, "dev-demo": rule })
    );

    expect(() =>
      readPublishing(join(paths.packsDir, PUBLISHING_FILE_NAME), ["dev-demo"])
    ).toThrow(message);
  });

  it("refuses an Autonomi address for one: it is never uploaded", () => {
    const publishing = readPublishing(
      join(paths.packsDir, PUBLISHING_FILE_NAME),
      ["dev-demo"]
    );

    expect(() =>
      checkListings(new Map([["dev-demo", "a".repeat(64)]]), publishing)
    ).toThrow(/development pack/);
  });
});

describe('packs listed without the OS coming with them (publishing.json "shipped": false)', () => {
  let paths: BuildPaths;
  const RELEASE = {
    publicKey: TEST_KEY.publicKey,
    sha256: "b".repeat(64),
    size: 1234,
    version: "1.0.0",
  };

  beforeEach(() => {
    paths = { ...makeFixture() };
    paths.optionalDir = join(paths.outDir, "..", "optional-packs");
    write(
      paths.packsDir,
      PUBLISHING_FILE_NAME,
      JSON.stringify({ demo: { publishedBy: "self", shipped: false } })
    );
  });

  afterEach(() => {
    rmSync(join(paths.outDir, ".."), { force: true, recursive: true });
  });

  const releases = (): Record<string, typeof RELEASE> =>
    JSON.parse(
      readFileSync(join(paths.packsDir, OPTIONAL_RELEASES_FILE_NAME), "utf8")
    ) as Record<string, typeof RELEASE>;

  it("are zipped for upload into their own folder, never into the OS's packs, and listed as not shipped, by the OS's icon, with no file of the OS's", () => {
    const [entry] = buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, quiet());
    const zip = new Uint8Array(
      readFileSync(join(paths.optionalDir ?? "", "demo.zip"))
    );

    expect(entry).toMatchObject({
      icon: "/System/Icons/demo.webp",
      id: "demo",
      publicKey: TEST_KEY.publicKey,
      sha256: sha256(zip),
      shipped: false,
      size: zip.length,
    });
    expect(entry.file).toBeUndefined();
    expect(readdirSync(paths.outDir)).toStrictEqual(["index.json"]);
  });

  it("keep the release-signed zip's sha256, size and key in optional-releases.json, and a development-signed build does not", () => {
    const [entry] = buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, quiet());

    expect(releases()).toStrictEqual({
      demo: {
        publicKey: TEST_KEY.publicKey,
        sha256: entry.sha256,
        size: entry.size,
        version: "1.0.0",
      },
    });

    rmSync(join(paths.packsDir, OPTIONAL_RELEASES_FILE_NAME));
    buildPacks({ demo: DEMO_CONFIG }, paths, makeKey(true), quiet());

    expect(existsSync(join(paths.packsDir, OPTIONAL_RELEASES_FILE_NAME))).toBe(
      false
    );
  });

  it("are listed from their recorded release where the app's files are not, with their address once uploaded", () => {
    const address = "c".repeat(64);

    rmSync(join(paths.programFilesDir, "Demo"), { recursive: true });
    write(
      paths.packsDir,
      OPTIONAL_RELEASES_FILE_NAME,
      JSON.stringify({ demo: RELEASE })
    );
    write(
      paths.packsDir,
      ADDRESSES_FILE_NAME,
      JSON.stringify({ demo: address })
    );

    const [entry] = buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, quiet());

    expect(entry).toMatchObject({
      autonomi: address,
      fingerprint: keyFingerprint(RELEASE.publicKey),
      sha256: RELEASE.sha256,
      shipped: false,
      size: RELEASE.size,
      version: "1.0.0",
    });
    expect(existsSync(paths.optionalDir ?? "")).toBe(false);
  });

  it("are left out, with a warning naming the script that builds them, when neither the app's files nor a release of this version are there", () => {
    const warn = jest.fn();

    rmSync(join(paths.programFilesDir, "Demo"), { recursive: true });

    expect(
      buildPacks(
        { demo: { ...DEMO_CONFIG, builtBy: "scripts/demo.sh" } },
        paths,
        TEST_KEY,
        { warn }
      )
    ).toStrictEqual([]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("scripts/demo.sh")
    );

    write(
      paths.packsDir,
      OPTIONAL_RELEASES_FILE_NAME,
      JSON.stringify({ demo: { ...RELEASE, version: "0.9.0" } })
    );

    expect(
      buildPacks({ demo: DEMO_CONFIG }, paths, TEST_KEY, { warn })
    ).toStrictEqual([]);
  });

  it.each([
    [
      { publishedBy: "self", shipped: true },
      /"shipped" of "demo" may only be false/,
    ],
    [{ publishedBy: "owner", shipped: false }, /published by its owner/],
    [{ dev: true, publishedBy: "self", shipped: false }, /development pack/],
  ])("refuse the rule %j", (rule, message) => {
    write(paths.packsDir, PUBLISHING_FILE_NAME, JSON.stringify({ demo: rule }));

    expect(() =>
      readPublishing(join(paths.packsDir, PUBLISHING_FILE_NAME), ["demo"])
    ).toThrow(message);
  });
});

describe("the Autonomi demo pack", () => {
  let outDir: string;

  beforeEach(() => {
    outDir = mkdtempSync(join(tmpdir(), "autonomi-demo-"));
  });

  afterEach(() => {
    rmSync(outDir, { force: true, recursive: true });
  });

  it("builds from its own folder, with a manifest the OS accepts asking for the network, uploads and links", () => {
    const entry = buildPack(
      "autonomi-demo",
      PACKS["autonomi-demo"],
      {
        appsDir: APPS_DIR,
        iconsDir: ICONS_DIR,
        outDir,
        packsDir: PACKS_DIR,
        programFilesDir: PROGRAM_FILES_DIR,
      },
      TEST_KEY
    );
    const { files } = unzipPackSync(
      new Uint8Array(readFileSync(join(outDir, "autonomi-demo.zip")))
    );
    const validation = validateManifest(
      JSON.parse(text(files.get("manifest.json")))
    );

    expect(entry.name).toBe("Autonomi Demo");
    expect([...files.keys()].sort()).toStrictEqual([
      "LICENSE.txt",
      "app.js",
      "icon.webp",
      "index.html",
      "manifest.json",
      "signature.json",
      "style.css",
    ]);
    expect(validation.ok).toBe(true);
    expect(
      validation.ok &&
        validation.manifest.permissions.map(({ key, reason }) => [
          key,
          Boolean(reason),
        ])
    ).toStrictEqual([
      ["autonomi.read", true],
      ["autonomi.upload", true],
      ["links", true],
    ]);
  });
});
