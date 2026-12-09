/**
 * @jest-environment node
 */
import { spawnSync, type SpawnSyncReturns } from "child_process";
import { createPublicKey, verify, webcrypto } from "crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { inspect } from "util";
import { zipSync } from "fflate";
import * as builder from "scripts/buildPacks";
import * as keyTool from "scripts/generateSigningKey";
import {
  canonicalJson,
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
type IndexEntry = { fingerprint: string; publicKey: string; sha256: string };
type LoadOptions = {
  devKeyFile?: string;
  env?: Record<string, string | undefined>;
  info?: (line: string) => void;
  warn?: (line: string) => void;
};
type Builder = {
  buildPack: (
    id: string,
    config: PackConfig,
    paths: BuildPaths,
    signingKey: SigningKey
  ) => IndexEntry;
  buildPacks: (
    packs: Record<string, PackConfig>,
    paths: BuildPaths,
    signingKey: SigningKey
  ) => IndexEntry[];
  canonicalJson: (value: unknown) => string;
  loadSigningKey: (options: LoadOptions) => SigningKey;
};
type KeyTool = {
  keyFingerprint: (publicKey: string) => string;
  readKeyFile: (path: string) => SigningKey;
};
type KeyFile = {
  algorithm: string;
  privateKeyPkcs8: string;
  publicKey: string;
};

const { buildPack, buildPacks, loadSigningKey } = builder as unknown as Builder;
const { readKeyFile } = keyTool as unknown as KeyTool;

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const SCRIPT = join(ROOT, "scripts", "generateSigningKey.js");
const E_ACUTE = String.fromCodePoint(0xe9);
const DEMO_CONFIG: PackConfig = { folder: "Demo", icon: "demo.webp" };
const DEMO_MANIFEST = {
  adapter: "adapter.js",
  entry: "index.html",
  icon: "icon.webp",
  id: "demo",
  name: "Demo",
  permissions: [{ key: "storage" }],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
};

let tempDir: string;
let keyFilePath: string;
let generated: SpawnSyncReturns<string>;

const runGenerator = (...args: string[]): SpawnSyncReturns<string> =>
  spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

const readKeyJson = (path: string): KeyFile =>
  JSON.parse(readFileSync(path, "utf8")) as KeyFile;

const secretsOf = (path: string): string[] => {
  const { privateKeyPkcs8 } = readKeyJson(path);
  const seed = Buffer.from(privateKeyPkcs8, "base64").subarray(-32);

  return [
    privateKeyPkcs8,
    privateKeyPkcs8.slice(-24),
    seed.toString("hex"),
    seed.toString("base64").slice(0, 40),
    seed.toString("base64url").slice(0, 40),
  ];
};

const shown = (text: string, path: string): string[] =>
  secretsOf(path).filter((secret) => text.includes(secret));

const write = (dir: string, path: string, data: Buffer | string): void => {
  const file = join(dir, ...path.split("/"));

  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
};

const makeFixture = (name: string): BuildPaths => {
  const base = join(tempDir, name);
  const paths: BuildPaths = {
    iconsDir: join(base, "icons"),
    outDir: join(base, "out"),
    packsDir: join(base, "packs"),
    programFilesDir: join(base, "program-files"),
  };

  write(
    join(paths.packsDir, "demo"),
    "manifest.json",
    JSON.stringify(DEMO_MANIFEST)
  );
  write(join(paths.packsDir, "demo"), "adapter.js", "window.adapted = true;\n");
  write(join(paths.programFilesDir, "Demo"), "index.html", "<p>demo</p>");
  write(
    join(paths.programFilesDir, "Demo"),
    `pictures/caf${E_ACUTE}.png`,
    Buffer.from([0x89, 0x50, 0x4e, 0x47])
  );
  write(paths.iconsDir, "demo.webp", "RIFF....WEBPVP8 ");
  write(
    paths.packsDir,
    "publishing.json",
    JSON.stringify({ demo: { publishedBy: "self" } })
  );

  return paths;
};

const builtFiles = (paths: BuildPaths): Map<string, Uint8Array> =>
  unzipPackSync(new Uint8Array(readFileSync(join(paths.outDir, "demo.zip"))))
    .files;

const verifyBuilt = (
  files: Map<string, Uint8Array>
): ReturnType<typeof verifyPackSignature> =>
  verifyPackSignature(
    files,
    files.get(SIGNATURE_FILE_NAME) ?? new Uint8Array(0),
    { subtle: webcrypto.subtle as SubtleCrypto }
  );

describe("pack signing tools", () => {
  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), "pack-signing-"));
    keyFilePath = join(tempDir, "official-key.json");
    generated = runGenerator("--out", keyFilePath);
  });

  afterAll(() => {
    rmSync(tempDir, { force: true, recursive: true });
  });

  describe("yarn keys:generate", () => {
    it("writes a new Ed25519 key file readable only by its owner", () => {
      const key = readKeyJson(keyFilePath);

      expect(generated.status).toBe(0);
      // eslint-disable-next-line no-bitwise
      expect(statSync(keyFilePath).mode & 0o777).toBe(0o600);
      expect(Object.keys(key).sort()).toStrictEqual([
        "algorithm",
        "privateKeyPkcs8",
        "publicKey",
      ]);
      expect(key.algorithm).toBe("ed25519");
      expect(Buffer.from(key.publicKey, "base64url")).toHaveLength(32);
    });

    it("prints the public key, its fingerprint and what to do next", () => {
      const { publicKey } = readKeyJson(keyFilePath);

      expect(generated.stdout.split("\n").filter(Boolean)).toStrictEqual([
        `Public key:  ${publicKey}`,
        `Fingerprint: ${keyFingerprint(publicKey)}`,
        expect.stringContaining("utils/apps/officialKeys.ts") as string,
        expect.stringMatching(
          /^Keep .+ private .*never put it in the repository/
        ) as string,
      ]);
      expect(generated.stderr).toBe("");
    });

    it("never prints the private key", () => {
      expect(
        shown(`${generated.stdout}${generated.stderr}`, keyFilePath)
      ).toStrictEqual([]);
    });

    it("refuses to overwrite an existing file", () => {
      const before = readFileSync(keyFilePath);
      const again = runGenerator("--out", keyFilePath);

      expect(again.status).toBe(1);
      expect(again.stderr).toContain("already exists");
      expect(readFileSync(keyFilePath).equals(before)).toBe(true);
    });

    it("refuses a path inside the repository", () => {
      const inside = join(ROOT, "zz-pack-signing-test-key.json");
      const result = runGenerator(`--out=${inside}`);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("inside the repository");
      expect(existsSync(inside)).toBe(false);
    });

    it("requires --out, refuses other arguments and never echoes them", () => {
      const missing = runGenerator();
      const other = runGenerator("--key", "pasted-secret-value");

      expect(missing.status).toBe(1);
      expect(missing.stderr).toContain("--out <file> is required");
      expect(other.status).toBe(1);
      expect(other.stderr).not.toContain("pasted-secret-value");
    });

    it("refuses a folder that does not exist", () => {
      const result = runGenerator(
        "--out",
        join(tempDir, "missing", "key.json")
      );

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("does not exist");
    });
  });

  describe("reading a key file", () => {
    it("gives a signer that signs with the key and never shows it", () => {
      const key = readKeyFile(keyFilePath);
      const data = Buffer.from("signed bytes");
      const publicKey = createPublicKey({
        format: "jwk",
        key: { crv: "Ed25519", kty: "OKP", x: key.publicKey },
      });

      expect(key.publicKey).toBe(readKeyJson(keyFilePath).publicKey);
      expect(key.fingerprint).toBe(keyFingerprint(key.publicKey));
      expect(verify(undefined, data, publicKey, key.sign(data))).toBe(true);
      expect(
        shown(
          `${inspect(key, { depth: 9, showHidden: true })}${JSON.stringify(key)}`,
          keyFilePath
        )
      ).toStrictEqual([]);
    });

    it.each([
      ["is not JSON", "not json: SECRET-MATERIAL", /cannot be read as JSON/],
      [
        "has no readable private key",
        JSON.stringify({
          algorithm: "ed25519",
          privateKeyPkcs8: "SECRET-MATERIAL",
          publicKey: "x",
        }),
        /private key in .* cannot be read/,
      ],
      [
        "is for another algorithm",
        JSON.stringify({
          algorithm: "rsa",
          privateKeyPkcs8: "SECRET-MATERIAL",
        }),
        /is not an ed25519 signing key file/,
      ],
    ])(
      "refuses a key file that %s, without quoting it",
      (_label, contents, message) => {
        const path = join(tempDir, "damaged-key.json");

        writeFileSync(path, contents);

        expect(() => readKeyFile(path)).toThrow(message);
        expect(() => readKeyFile(path)).not.toThrow(/SECRET-MATERIAL/);
      }
    );

    it("refuses a public key that is not the private key's", () => {
      const path = join(tempDir, "mixed-key.json");
      const other = join(tempDir, "other-key.json");

      runGenerator("--out", other);
      writeFileSync(
        path,
        JSON.stringify({
          ...readKeyJson(keyFilePath),
          publicKey: readKeyJson(other).publicKey,
        })
      );

      expect(() => readKeyFile(path)).toThrow(
        /does not belong to its private key/
      );
    });
  });

  describe("the builder's signing key", () => {
    it("signs with the key file PACK_SIGNING_KEY names", () => {
      const devKeyFile = join(tempDir, "unused", "dev-key.json");
      const info = jest.fn();
      const warn = jest.fn();
      const key = loadSigningKey({
        devKeyFile,
        env: { PACK_SIGNING_KEY: keyFilePath },
        info,
        warn,
      });

      expect(key.publicKey).toBe(readKeyJson(keyFilePath).publicKey);
      expect(info).toHaveBeenCalledWith(
        expect.stringContaining(key.fingerprint)
      );
      expect(warn).not.toHaveBeenCalled();
      expect(existsSync(devKeyFile)).toBe(false);
    });

    it("makes a development key on first use, private to its owner, and says the packs are development-signed", () => {
      const devKeyFile = join(tempDir, "keys", "dev-pack-signing-key.json");
      const warn = jest.fn();
      const key = loadSigningKey({
        devKeyFile,
        env: {},
        info: jest.fn(),
        warn,
      });

      /* eslint-disable no-bitwise */
      expect(statSync(devKeyFile).mode & 0o777).toBe(0o600);
      expect(statSync(join(devKeyFile, "..")).mode & 0o777).toBe(0o700);
      /* eslint-enable no-bitwise */
      expect(warn.mock.calls).toStrictEqual([
        [expect.stringMatching(/development-signed \(key [\da-f ]{19} in /)],
      ]);
      expect(key.publicKey).toBe(readKeyJson(devKeyFile).publicKey);
      expect(shown(JSON.stringify(warn.mock.calls), devKeyFile)).toStrictEqual(
        []
      );
    });

    it("keeps using the development key once it exists", () => {
      const devKeyFile = join(tempDir, "keys", "dev-pack-signing-key.json");
      const options = { devKeyFile, env: {}, info: jest.fn(), warn: jest.fn() };

      expect(loadSigningKey(options).publicKey).toBe(
        loadSigningKey(options).publicKey
      );
    });
  });

  describe("signed packs", () => {
    it("builds a pack the OS's verifier accepts, with the key in the index entry", async () => {
      const paths = makeFixture("accepted");
      const key = readKeyFile(keyFilePath);
      const entry = buildPack("demo", DEMO_CONFIG, paths, key);

      await expect(verifyBuilt(builtFiles(paths))).resolves.toStrictEqual({
        fingerprint: entry.fingerprint,
        publicKey: entry.publicKey,
      });
      expect(entry.publicKey).toBe(key.publicKey);
      expect(entry.fingerprint).toBe(keyFingerprint(key.publicKey));
    });

    it("signs every file but the signature, non-ASCII paths included", () => {
      const paths = makeFixture("covered");

      buildPack("demo", DEMO_CONFIG, paths, readKeyFile(keyFilePath));

      const files = builtFiles(paths);
      const { signed } = JSON.parse(
        Buffer.from(files.get(SIGNATURE_FILE_NAME) ?? []).toString()
      ) as { signed: { files: Record<string, string> } };

      expect(Object.keys(signed.files)).toStrictEqual(
        [...files.keys()].filter((path) => path !== SIGNATURE_FILE_NAME)
      );
      expect(signed.files).toHaveProperty([`pictures/caf${E_ACUTE}.png`]);
    });

    it("refuses a built pack with one byte changed", async () => {
      const paths = makeFixture("tampered");

      buildPack("demo", DEMO_CONFIG, paths, readKeyFile(keyFilePath));

      const files = builtFiles(paths);
      const html = files.get("index.html") ?? new Uint8Array(1);

      html[0] += 1;

      const rezipped = unzipPackSync(zipSync(Object.fromEntries(files))).files;

      await expect(verifyBuilt(rezipped)).rejects.toMatchObject({
        message: expect.stringContaining('"index.html" was changed') as string,
        name: PACK_SIGNATURE_ERROR_NAME,
      });
    });

    it("builds the same signed bytes again with the same key", () => {
      const paths = makeFixture("repeat");
      const key = readKeyFile(keyFilePath);
      const first = buildPack("demo", DEMO_CONFIG, paths, key).sha256;

      expect(buildPack("demo", DEMO_CONFIG, paths, key).sha256).toBe(first);
    });

    it("writes the key and its fingerprint into index.json", () => {
      const paths = makeFixture("index");
      const key = readKeyFile(keyFilePath);

      buildPacks({ demo: DEMO_CONFIG }, paths, key);

      expect(
        JSON.parse(readFileSync(join(paths.outDir, "index.json"), "utf8"))
      ).toMatchObject([
        { fingerprint: key.fingerprint, id: "demo", publicKey: key.publicKey },
      ]);
    });

    it("refuses a pack that ships its own signature.json", () => {
      const paths = makeFixture("reserved");

      write(join(paths.packsDir, "demo"), SIGNATURE_FILE_NAME, "{}");

      expect(() =>
        buildPack("demo", DEMO_CONFIG, paths, readKeyFile(keyFilePath))
      ).toThrow(/signature\.json is reserved/);
    });

    it.each([
      ["nested objects", JSON.parse('{"b":[1,{"d":true,"c":"x"}],"a":"y"}')],
      [
        "code-unit key order",
        Object.fromEntries([
          ["a", 1],
          ["B", 2],
          ["_", 3],
          [E_ACUTE, 4],
        ]),
      ],
      ["text that needs escaping", { 'q"\\\n': "\t" }],
      ["numbers", [0, -1, 1.5, 1e21]],
    ])("writes canonical JSON as the OS reads it: %s", (_label, value) => {
      expect((builder as unknown as Builder).canonicalJson(value)).toBe(
        canonicalJson(value)
      );
    });
  });
});
