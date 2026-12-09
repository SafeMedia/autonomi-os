/**
 * @jest-environment node
 */
import { spawnSync, type SpawnSyncReturns } from "child_process";
import { createHash, webcrypto } from "crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { zipSync } from "fflate";
import * as kitBuilder from "scripts/buildKits";
import * as builder from "scripts/buildPacks";
import * as keyTool from "scripts/generateSigningKey";
import { describePermission } from "components/apps/AppStore/functions";
import { PERMISSION_KEYS } from "utils/apps/manifest";
import { inspectPack, installPackFromBytes } from "utils/apps/packStore";
import {
  keyFingerprint,
  PACK_SIGNATURE_ERROR_NAME,
  SIGNATURE_FILE_NAME,
  verifyPackSignature,
} from "utils/apps/signature";
import { unzipPackSync } from "utils/apps/zip";


type BuildPaths = {
  iconsDir: string;
  outDir: string;
  packsDir: string;
  programFilesDir: string;
};
type PackConfig = { folder: string; icon: string };
type SigningKey = {
  fingerprint: string;
  publicKey: string;
  sign: (bytes: Uint8Array) => Uint8Array;
};
type Kit = {
  folder: string;
  id: string;
  sha256: string;
  size: number;
  zip: string;
};
type KitOptions = {
  kitsDir: string;
  packs: Record<string, PackConfig>;
  paths: BuildPaths;
  warn?: (line: string) => void;
};
type Builder = {
  buildPack: (
    id: string,
    config: PackConfig,
    paths: BuildPaths,
    signingKey: SigningKey
  ) => { sha256: string };
  preparePack: (
    id: string,
    config: PackConfig,
    paths: BuildPaths
  ) => { entries: Map<string, Buffer> };
  signatureFor: (entries: Map<string, Uint8Array>, key: SigningKey) => Buffer;
  zipEntries: (entries: Map<string, Uint8Array>) => Uint8Array;
};
type KitBuilder = {
  buildKits: (requested: string[], options: KitOptions) => Kit[];
  PERMISSION_WORDING: Record<string, string>;
};
type KeyTool = {
  readKeyFile: (path: string) => SigningKey;
  writeKeyFile: (path: string) => { fingerprint: string; publicKey: string };
};
type KeyFile = {
  algorithm: string;
  privateKeyPkcs8: string;
  publicKey: string;
};
type PackFiles = Record<string, Uint8Array>;

const { buildPack, preparePack, signatureFor, zipEntries } =
  builder as unknown as Builder;
const { buildKits, PERMISSION_WORDING } = kitBuilder as unknown as KitBuilder;
const { readKeyFile, writeKeyFile } = keyTool as unknown as KeyTool;

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const SIGN_PACK_SOURCE = join(ROOT, "scripts", "kit", "sign-pack.mjs");
const E_ACUTE = String.fromCodePoint(0xe9);
const NO_INDEXEDDB = /IndexedDB is not available/;
const OWNER_NAME = "Demo Games Ltd";
const DEMO_CONFIG: PackConfig = { folder: "Demo", icon: "demo.webp" };
const DEMO_MANIFEST = {
  adapter: "adapter.js",
  entry: "index.html",
  icon: "icon.webp",
  id: "demo",
  name: "Demo",
  permissions: [
    { key: "storage", reason: "Keeps the high scores." },
    { hosts: ["scores.example.org"], key: "internet.hosts" },
  ],
  publisher: "Autonomi OS",
  sdk: 1,
  version: "1.0.0",
};

let tempDir: string;
let paths: BuildPaths;
let kitsDir: string;
let kit: Kit;
let keyFile: string;
let signedPath: string;

const write = (dir: string, path: string, data: Buffer | string): void => {
  const file = join(dir, ...path.split("/"));

  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
};

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const encode = (value: string): Uint8Array => new TextEncoder().encode(value);

const kitFile = (name: string): string => join(kitsDir, "demo", name);

const signPack = (...args: string[]): SpawnSyncReturns<string> =>
  spawnSync(process.execPath, [kitFile("sign-pack.mjs"), ...args], {
    cwd: join(kitsDir, "demo"),
    encoding: "utf8",
  });

const signAsOwner = (out: string, key = keyFile): SpawnSyncReturns<string> =>
  signPack(
    "sign",
    "demo.unsigned.zip",
    "--key",
    key,
    "--publisher",
    OWNER_NAME,
    "--out",
    out
  );

const filesOf = (path: string): Map<string, Uint8Array> =>
  unzipPackSync(new Uint8Array(readFileSync(path))).files;

const text = (bytes: Uint8Array | undefined): string =>
  Buffer.from(bytes ?? []).toString("utf8");

const makeKeyFile = (name: string): string => {
  const path = join(tempDir, "keys", `${name}.json`);

  if (!existsSync(path)) signPack("generate-key", "--out", path);

  return path;
};

const rezipped = (
  name: string,
  change: (files: PackFiles) => PackFiles
): string => {
  const path = join(tempDir, name);

  writeFileSync(path, zipSync(change(Object.fromEntries(filesOf(signedPath)))));

  return path;
};

const secretsOf = (path: string): string[] => {
  const { privateKeyPkcs8 } = JSON.parse(readFileSync(path, "utf8")) as KeyFile;
  const seed = Buffer.from(privateKeyPkcs8, "base64").subarray(-32);

  return [
    privateKeyPkcs8,
    privateKeyPkcs8.slice(-24),
    seed.toString("hex"),
    seed.toString("base64").slice(0, 40),
    seed.toString("base64url").slice(0, 40),
  ];
};

const makeFixture = (): void => {
  paths = {
    iconsDir: join(tempDir, "icons"),
    outDir: join(tempDir, "out"),
    packsDir: join(tempDir, "packs"),
    programFilesDir: join(tempDir, "program-files"),
  };
  write(
    join(paths.packsDir, "demo"),
    "manifest.json",
    `${JSON.stringify(DEMO_MANIFEST, undefined, 2)}\n`
  );
  write(join(paths.packsDir, "demo"), "adapter.js", "window.adapted = 1;\r\n");
  write(join(paths.packsDir, "demo"), "index.html", "<p>host</p>");
  write(join(paths.programFilesDir, "Demo"), "game.js", "start();");
  write(
    join(paths.programFilesDir, "Demo"),
    `levels/caf${E_ACUTE}.dat`,
    Buffer.from([0, 1, 2, 3, 255, 254])
  );
  write(
    join(paths.programFilesDir, "Demo"),
    "music.bin",
    Buffer.alloc(70_000, 7)
  );
  write(paths.iconsDir, "demo.webp", "RIFF....WEBPVP8 ");
  write(
    paths.packsDir,
    "publishing.json",
    JSON.stringify({
      demo: { publishedBy: "owner" },
      ours: { blocked: "holds art we may not share", publishedBy: "self" },
    })
  );
  write(
    join(paths.packsDir, "ours"),
    "manifest.json",
    JSON.stringify({
      ...DEMO_MANIFEST,
      id: "ours",
      name: "Ours",
      permissions: [{ key: "storage", quota: 1_572_864 }],
    })
  );
  write(join(paths.packsDir, "ours"), "adapter.js", "");
  write(join(paths.packsDir, "ours"), "index.html", "<p>ours</p>");
};

const options = (warn = jest.fn()): KitOptions => ({
  kitsDir,
  packs: { demo: DEMO_CONFIG, ours: DEMO_CONFIG },
  paths,
  warn,
});

describe("publisher kits", () => {
  const hadCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");

  beforeAll(() => {
    if (!globalThis.crypto?.subtle) {
      Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: webcrypto,
      });
    }

    tempDir = mkdtempSync(join(tmpdir(), "publisher-kit-"));
    kitsDir = join(tempDir, "kits");
    makeFixture();
    [kit] = buildKits([], options());
    mkdirSync(join(tempDir, "keys"));
    keyFile = join(tempDir, "keys", "owner-key.json");
    signedPath = join(tempDir, "demo.zip");
  });

  afterAll(() => {
    rmSync(tempDir, { force: true, recursive: true });
    if (hadCrypto) Object.defineProperty(globalThis, "crypto", hadCrypto);
  });

  describe("yarn build:kits", () => {
    it("makes a kit for each pack its owner publishes, with exactly four files", () => {
      expect(kit.id).toBe("demo");
      expect(readdirSync(kitsDir)).toStrictEqual(["demo"]);
      expect(readdirSync(join(kitsDir, "demo")).sort()).toStrictEqual([
        "LICENSE-kit.txt",
        "README-for-publishers.md",
        "demo.unsigned.zip",
        "sign-pack.mjs",
      ]);
    });

    it("ships the pack as buildPacks.js builds it, without signature.json", () => {
      const built = { ...paths, outDir: join(tempDir, "built") };
      const unsigned = readFileSync(kitFile("demo.unsigned.zip"));

      buildPack("demo", DEMO_CONFIG, built, readKeyFile(makeKeyFile("b")));

      const signed = filesOf(join(built.outDir, "demo.zip"));

      signed.delete(SIGNATURE_FILE_NAME);
      expect(filesOf(kitFile("demo.unsigned.zip"))).toStrictEqual(signed);
      expect(
        Buffer.from(
          zipEntries(preparePack("demo", DEMO_CONFIG, paths).entries)
        ).equals(unsigned)
      ).toBe(true);
      expect(kit.sha256).toBe(sha256(unsigned));
    });

    it("copies sign-pack.mjs and its licence with Unix line endings", () => {
      const tool = readFileSync(kitFile("sign-pack.mjs"), "utf8");

      expect(tool).toBe(
        readFileSync(SIGN_PACK_SOURCE, "utf8").replaceAll("\r\n", "\n")
      );
      expect(tool).not.toContain("\r");
      expect(readFileSync(kitFile("LICENSE-kit.txt"), "utf8")).toMatch(
        /covers sign-pack\.mjs.+MIT License/s
      );
    });

    it("writes a README with this pack's checksums and nothing left to fill in", () => {
      const readme = readFileSync(kitFile("README-for-publishers.md"), "utf8");
      const toolHash = sha256(readFileSync(kitFile("sign-pack.mjs")));

      expect(readme).toContain("# Publishing Demo for Autonomi OS");
      expect(readme).toContain(`${kit.sha256}  demo.unsigned.zip`);
      expect(readme).toContain(`${toolHash}  sign-pack.mjs`);
      expect(readme).toContain("ant file upload demo.zip --public");
      expect(readme).not.toMatch(/\{\{|\r/);
    });

    it("lists the app's files apart from the files Autonomi OS added, and what the app may do", () => {
      const readme = readFileSync(kitFile("README-for-publishers.md"), "utf8");
      const places = [
        "app's own files",
        "`game.js`",
        `\`levels/caf${E_ACUTE}.dat\``,
        "added by Autonomi OS",
        "`adapter.js`",
        "`manifest.json`",
      ].map((part) => readme.indexOf(part));

      expect(
        places.every((place, index) => place > (places[index - 1] ?? -1))
      ).toBe(true);
      expect(readme).toContain(
        'App data: keeps its settings and files on this computer (up to 50 MB). The app says: "Keeps the high scores."'
      );
      expect(readme).toContain(
        "It may connect to scores.example.org over HTTPS and WSS, and nowhere else."
      );
    });

    it("words every permission as the App Store's install screen does", () => {
      const detailed = new Set(["files.types", "internet.hosts", "storage"]);

      expect(Object.keys(PERMISSION_WORDING).sort()).toStrictEqual(
        [...PERMISSION_KEYS].sort()
      );
      expect(
        PERMISSION_KEYS.filter(
          (key) =>
            !detailed.has(key) &&
            PERMISSION_WORDING[key] !== describePermission({ chains: [1], key })
        )
      ).toStrictEqual([]);
    });

    it("makes a kit for a pack named on the command line, warning when it is blocked", () => {
      const warn = jest.fn();
      const made = buildKits(["ours"], options(warn));

      expect(made.map(({ id }) => id)).toStrictEqual(["demo", "ours"]);
      expect(warn.mock.calls).toStrictEqual([
        ["[kits] warning: ours is blocked (holds art we may not share)"],
      ]);
      expect(
        readFileSync(join(kitsDir, "ours", "README-for-publishers.md"), "utf8")
      ).toContain(
        "- App data: keeps its settings and files on this computer (up to 1.5 MB)."
      );
      rmSync(join(kitsDir, "ours"), { force: true, recursive: true });
    });

    it("refuses an unknown pack, or one publishing.json does not list, before writing anything", () => {
      const elsewhere = join(tempDir, "other-kits");

      expect(() =>
        buildKits(["nope"], { ...options(), kitsDir: elsewhere })
      ).toThrow(/"nope" is not a pack \(demo, ours\)/);
      expect(() =>
        buildKits([], {
          ...options(),
          kitsDir: elsewhere,
          packs: { demo: DEMO_CONFIG, ours: DEMO_CONFIG, third: DEMO_CONFIG },
        })
      ).toThrow(/does not say who publishes third/);
      expect(existsSync(elsewhere)).toBe(false);
    });
  });

  describe("sign-pack.mjs generate-key", () => {
    let generated: SpawnSyncReturns<string>;

    beforeAll(() => {
      generated = signPack("generate-key", "--out", keyFile);
    });

    it("writes a key file readable only by its owner", () => {
      expect(generated.status).toBe(0);
      // eslint-disable-next-line no-bitwise
      expect(statSync(keyFile).mode & 0o777).toBe(0o600);
    });

    it("writes the key file in the format of yarn keys:generate", () => {
      const key = JSON.parse(readFileSync(keyFile, "utf8")) as KeyFile;

      expect(Object.keys(key).sort()).toStrictEqual([
        "algorithm",
        "privateKeyPkcs8",
        "publicKey",
      ]);
      expect(key.algorithm).toBe("ed25519");
      expect(readKeyFile(keyFile).publicKey).toBe(key.publicKey);
      expect(readFileSync(keyFile, "utf8")).toBe(
        `${JSON.stringify(key, undefined, 2)}\n`
      );
    });

    it("prints the public key and its fingerprint, never the private key", () => {
      const { publicKey } = readKeyFile(keyFile);

      expect(generated.stdout.split("\n").filter(Boolean)).toStrictEqual([
        `Public key:  ${publicKey}`,
        `Fingerprint: ${keyFingerprint(publicKey)}`,
        expect.stringMatching(/^Keep .+ private and make a backup copy/),
      ]);
      expect(
        secretsOf(keyFile).filter((secret) =>
          `${generated.stdout}${generated.stderr}`.includes(secret)
        )
      ).toStrictEqual([]);
    });

    it("refuses to overwrite a file", () => {
      const before = readFileSync(keyFile);
      const again = signPack("generate-key", "--out", keyFile);

      expect(again.status).toBe(1);
      expect(again.stderr).toContain("already exists");
      expect(readFileSync(keyFile).equals(before)).toBe(true);
    });

    it("refuses a missing folder and a place inside the kit", () => {
      const missing = signPack(
        "generate-key",
        "--out",
        join(tempDir, "nowhere", "key.json")
      );
      const inside = signPack("generate-key", "--out", "key.json");

      expect(missing.stderr).toContain("does not exist");
      expect(inside.status).toBe(1);
      expect(inside.stderr).toContain("inside the kit folder");
      expect(existsSync(kitFile("key.json"))).toBe(false);
    });

    it("refuses other options without repeating them", () => {
      const result = signPack("generate-key", "--key", "pasted-secret-value");

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("unknown option");
      expect(result.stderr).not.toContain("pasted-secret-value");
    });
  });

  describe("sign-pack.mjs sign", () => {
    let signed: SpawnSyncReturns<string>;

    beforeAll(() => {
      if (!existsSync(keyFile)) signPack("generate-key", "--out", keyFile);
      signed = signAsOwner(signedPath);
    });

    it("prints the public key, its fingerprint and the signed zip's sha256", () => {
      const { publicKey } = readKeyFile(keyFile);

      expect(signed.status).toBe(0);
      expect(signed.stdout).toContain(`Public key:  ${publicKey}`);
      expect(signed.stdout).toContain(
        `Fingerprint: ${keyFingerprint(publicKey)}`
      );
      expect(signed.stdout).toContain(
        `SHA-256:     ${sha256(readFileSync(signedPath))}`
      );
      expect(signed.stdout).toContain(`Publisher:   ${OWNER_NAME}`);
    });

    it("signs a pack the OS's verifier accepts with the owner's key", async () => {
      const files = filesOf(signedPath);
      const { publicKey } = readKeyFile(keyFile);

      await expect(
        verifyPackSignature(
          files,
          files.get(SIGNATURE_FILE_NAME) ?? new Uint8Array(0),
          { subtle: webcrypto.subtle as SubtleCrypto }
        )
      ).resolves.toStrictEqual({
        fingerprint: keyFingerprint(publicKey),
        publicKey,
      });
    });

    it("writes the publisher into manifest.json and changes nothing else", () => {
      const files = filesOf(signedPath);
      const unsigned = filesOf(kitFile("demo.unsigned.zip"));

      expect(JSON.parse(text(files.get("manifest.json")))).toStrictEqual({
        ...DEMO_MANIFEST,
        publisher: OWNER_NAME,
      });
      files.delete("manifest.json");
      files.delete(SIGNATURE_FILE_NAME);
      unsigned.delete("manifest.json");
      expect(files).toStrictEqual(unsigned);
    });

    it("writes signature.json exactly as buildPacks.js does", () => {
      const files = filesOf(signedPath);
      const signature = files.get(SIGNATURE_FILE_NAME);

      files.delete(SIGNATURE_FILE_NAME);
      expect(
        signatureFor(files, readKeyFile(keyFile)).equals(
          Buffer.from(signature ?? [])
        )
      ).toBe(true);
    });

    it("gives the same files as buildPacks.js with the same key and publisher", () => {
      const out = join(tempDir, "same-publisher.zip");
      const built = { ...paths, outDir: join(tempDir, "built-same") };

      signPack(
        "sign",
        "demo.unsigned.zip",
        `--key=${keyFile}`,
        `--publisher=${DEMO_MANIFEST.publisher}`,
        `--out=${out}`
      );
      buildPack("demo", DEMO_CONFIG, built, readKeyFile(keyFile));

      expect(filesOf(out)).toStrictEqual(
        filesOf(join(built.outDir, "demo.zip"))
      );
    });

    it("gives the same bytes when signed again, also with a key from yarn keys:generate", () => {
      const again = join(tempDir, "again.zip");
      const yarnKey = join(tempDir, "keys", "yarn-key.json");

      signAsOwner(again);
      writeKeyFile(yarnKey);

      const withYarnKey = signAsOwner(join(tempDir, "yarn-key.zip"), yarnKey);

      expect(readFileSync(again).equals(readFileSync(signedPath))).toBe(true);
      expect(withYarnKey.status).toBe(0);
      expect(withYarnKey.stdout).toContain(readKeyFile(yarnKey).publicKey);
    });

    it("passes every check the OS makes before it stores a pack", async () => {
      const bytes = new Uint8Array(readFileSync(signedPath));
      const { publicKey } = readKeyFile(keyFile);

      await expect(inspectPack(bytes)).resolves.toMatchObject({
        manifest: { id: "demo", publisher: OWNER_NAME },
        publisherKey: publicKey,
      });
      await expect(
        installPackFromBytes(bytes, {
          expectedPublisherKey: publicKey,
          source: "autonomi",
          sourceRef: "ab".repeat(32),
        })
      ).rejects.toThrow(NO_INDEXEDDB);
      await expect(
        installPackFromBytes(bytes, {
          expectedPublisherKey: readKeyFile(makeKeyFile("other")).publicKey,
          source: "autonomi",
        })
      ).rejects.toMatchObject({
        message:
          "the pack is signed with a different publisher key than the one shown",
        name: PACK_SIGNATURE_ERROR_NAME,
      });
    });

    it.each([
      [
        "no --publisher",
        ["--key", "KEY", "--out", "x.zip"],
        /--publisher is required/,
      ],
      [
        "a publisher name of 49 characters",
        ["--key", "KEY", "--publisher", "x".repeat(49), "--out", "x.zip"],
        /--publisher must be at most 48 characters long/,
      ],
      [
        "a publisher name of two lines",
        ["--key", "KEY", "--publisher", "Demo\nGames", "--out", "x.zip"],
        /--publisher must be one line/,
      ],
      [
        "--out naming the unsigned zip",
        [
          "--key",
          "KEY",
          "--publisher",
          OWNER_NAME,
          "--out",
          "demo.unsigned.zip",
        ],
        /--out must name a new file/,
      ],
      [
        "--out naming a file that exists",
        ["--key", "KEY", "--publisher", OWNER_NAME, "--out", "SIGNED"],
        /already exists/,
      ],
      [
        "a key file that does not exist",
        [
          "--key",
          "pasted-secret-value",
          "--publisher",
          OWNER_NAME,
          "--out",
          "x.zip",
        ],
        /the key file given with --key does not exist/,
      ],
    ])("refuses %s", (_label, args, message) => {
      const result = signPack(
        "sign",
        "demo.unsigned.zip",
        ...args.map((arg) => {
          if (arg === "KEY") return keyFile;

          return arg === "SIGNED" ? signedPath : arg;
        })
      );

      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(message);
      expect(result.stderr).not.toContain("pasted-secret-value");
      expect(existsSync(kitFile("x.zip"))).toBe(false);
    });

    it("refuses a pack that is already signed, and a file that is not a zip", () => {
      const resign = signPack(
        "sign",
        signedPath,
        "--key",
        keyFile,
        "--publisher",
        OWNER_NAME,
        "--out",
        join(tempDir, "twice.zip")
      );
      const notZip = join(tempDir, "not-a-zip.zip");

      writeFileSync(notZip, "PK but not really a zip file at all, no");

      const broken = signPack(
        "sign",
        notZip,
        "--key",
        keyFile,
        "--publisher",
        OWNER_NAME,
        "--out",
        join(tempDir, "broken.zip")
      );

      expect(resign.stderr).toContain("is already signed");
      expect(broken.stderr).toContain("not-a-zip.zip is not a zip file");
      expect(existsSync(join(tempDir, "twice.zip"))).toBe(false);
    });
  });

  describe("sign-pack.mjs verify", () => {
    beforeAll(() => {
      if (!existsSync(keyFile)) signPack("generate-key", "--out", keyFile);
      if (!existsSync(signedPath)) signAsOwner(signedPath);
    });

    it("says valid for a signed pack and that it matches the kit's", () => {
      const result = signPack(
        "verify",
        signedPath,
        "--against",
        "demo.unsigned.zip"
      );

      expect(result.status).toBe(0);
      expect(result.stdout).toContain(
        `Fingerprint: ${keyFingerprint(readKeyFile(keyFile).publicKey)}`
      );
      expect(result.stdout).toContain(
        "Files:       7, all match the signature"
      );
      expect(result.stdout).toContain(
        "Compared:    the same files as demo.unsigned.zip; only the publisher name may differ"
      );
      expect(result.stdout.trim().split("\n").at(-1)).toBe(
        "Verdict:     valid"
      );
    });

    it.each([
      [
        "a changed file",
        (files: PackFiles): PackFiles => ({
          ...files,
          "game.js": encode("stolen();"),
        }),
        /"game\.js" in .* was changed after it was signed/,
      ],
      [
        "an added file",
        (files: PackFiles): PackFiles => ({
          ...files,
          "extra.js": encode("1"),
        }),
        /"extra\.js" in .* is not covered by the signature/,
      ],
      [
        "a removed file",
        ({ "game.js": removed, ...files }: PackFiles): PackFiles => files,
        /"game\.js" is signed but missing/,
      ],
    ])("says NOT VALID for %s", (label, change, message) => {
      const result = signPack(
        "verify",
        rezipped(`${label.replaceAll(" ", "-")}.zip`, change)
      );

      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/Verdict: {5}NOT VALID: /);
      expect(result.stdout).toMatch(message);
    });

    it("says NOT VALID when the signature itself was altered", () => {
      const result = signPack(
        "verify",
        rezipped("altered-signature.zip", (files) => {
          const signature = JSON.parse(
            text(files[SIGNATURE_FILE_NAME])
          ) as Record<string, string>;
          const first = signature.signature.startsWith("A") ? "B" : "A";

          return {
            ...files,
            [SIGNATURE_FILE_NAME]: encode(
              JSON.stringify({
                ...signature,
                signature: `${first}${signature.signature.slice(1)}`,
              })
            ),
          };
        })
      );

      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/does not verify/);
    });

    it("reports a validly signed pack that is not the kit's", () => {
      const changedKit = join(tempDir, "changed-kit.zip");
      const resigned = join(tempDir, "resigned.zip");

      writeFileSync(
        changedKit,
        zipSync({
          ...Object.fromEntries(filesOf(kitFile("demo.unsigned.zip"))),
          "game.js": encode("other();"),
          "manifest.json": encode(
            JSON.stringify({ ...DEMO_MANIFEST, version: "9.9.9" })
          ),
        })
      );
      signPack(
        "sign",
        changedKit,
        "--key",
        keyFile,
        "--publisher",
        OWNER_NAME,
        "--out",
        resigned
      );

      const result = signPack(
        "verify",
        resigned,
        "--against",
        "demo.unsigned.zip"
      );

      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        "Differs:     manifest.json was changed beyond the publisher name"
      );
      expect(result.stdout).toContain('Differs:     "game.js" was changed');
      expect(result.stdout).toMatch(
        /Verdict: {5}the signature is valid, but the pack is not the one in demo\.unsigned\.zip/
      );
    });
  });
});
