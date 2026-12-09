/**
 * @jest-environment node
 */
import { generateKeyPairSync, type KeyObject, sign } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { cachedModelFiles } from "utils/apps/modelConfig";
import {
  downloadBytes,
  MAX_MODEL_FILE_BYTES,
  MAX_MODEL_PART_BYTES,
  MODEL_PACK_ERROR_NAME,
  modelLibraryFile,
  modelLicenceFile,
  parseModelManifest,
  verifyModelManifest,
  WEB_LLM_VERSION,
} from "utils/apps/modelPack";
import { canonicalJson, keyFingerprint } from "utils/apps/signature";


type TestKey = { privateKey: KeyObject; publicKey: string };
type RawManifest = Record<string, unknown> & {
  engine: Record<string, unknown>;
  files: Record<string, unknown>[];
};

const makeKey = (): TestKey => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");

  return {
    privateKey,
    publicKey: publicKey.export({ format: "jwk" }).x as string,
  };
};

const KEY = makeKey();
const OTHER_KEY = makeKey();
const LIB_PATH = "lib/Qwen2.5-3B-Instruct-q4f16_1_cs1k-webgpu.wasm";

const hex = (character: string): string => character.repeat(64);

const FILES = [
  {
    address: hex("a"),
    path: "mlc-chat-config.json",
    sha256: hex("1"),
    size: 2045,
  },
  {
    address: hex("b"),
    path: "tensor-cache.json",
    sha256: hex("2"),
    size: 164_965,
  },
  {
    address: hex("c"),
    path: "tokenizer.json",
    sha256: hex("3"),
    size: 7_031_645,
  },
  {
    address: hex("d"),
    path: "params_shard_0.bin",
    sha256: hex("4"),
    size: 155_582_464,
  },
  {
    address: hex("e"),
    path: LIB_PATH,
    role: "model_lib",
    sha256: hex("5"),
    size: 4_964_352,
  },
  { address: hex("f"), path: "LICENSE", sha256: hex("6"), size: 11_343 },
];

const totalOf = (files: { size?: unknown }[]): number =>
  files.reduce((total, { size }) => total + (size as number), 0);

const unsigned = (): RawManifest => ({
  description: "Answers questions about your files, the OS and Autonomi.",
  engine: {
    contextWindow: 4096,
    lowResource: true,
    modelId: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    type: "web-llm",
    vramMB: 2505,
    webLlm: "0.2.85",
  },
  files: FILES.map((file) => ({ ...file })),
  id: "qwen2.5-3b-instruct",
  kind: "model",
  licence: "Apache-2.0",
  licenceFile: "LICENSE",
  name: "Qwen2.5 3B Instruct",
  publisher: "Autonomi OS",
  totalBytes: totalOf(FILES),
  version: "1",
});

const signed = (
  manifest: Record<string, unknown>,
  key: TestKey = KEY
): Record<string, unknown> => {
  const { signature: _signature, ...rest } = manifest;

  return {
    ...rest,
    signature: {
      algorithm: "ed25519",
      publicKey: key.publicKey,
      signature: sign(
        undefined,
        Buffer.from(canonicalJson(rest), "utf8"),
        key.privateKey
      ).toString("base64url"),
    },
  };
};

type Change = (manifest: RawManifest) => RawManifest;

const defined = <T extends Record<string, unknown>>(record: T): T =>
  Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  ) as T;

const withFields =
  (change: Record<string, unknown>): Change =>
  (manifest) =>
    defined({ ...manifest, ...change });

const withFile =
  (index: number, change: Record<string, unknown>): Change =>
  (manifest) => {
    const files = manifest.files.map((file, at) =>
      at === index ? defined({ ...file, ...change }) : file
    );

    return { ...manifest, files, totalBytes: totalOf(files) };
  };

const withEngine =
  (change: Record<string, unknown>): Change =>
  (manifest) => ({ ...manifest, engine: { ...manifest.engine, ...change } });

const refusal = (message: RegExp): object => ({
  message: expect.stringMatching(message) as string,
  name: MODEL_PACK_ERROR_NAME,
});

const parseError = (value: unknown): unknown => {
  try {
    parseModelManifest(value);
  } catch (error) {
    return error;
  }

  return undefined;
};

describe("a model pack's manifest", () => {
  it("is accepted as it is, every field and value kept", () => {
    const manifest = signed(unsigned());

    expect(parseModelManifest(manifest)).toStrictEqual(manifest);
  });

  it("is accepted without its description and licence file", () => {
    const manifest = signed(
      withFields({ description: undefined, licenceFile: undefined })(unsigned())
    );

    expect(parseModelManifest(manifest)).toStrictEqual(manifest);
  });

  it("finds its library and its licence", () => {
    const manifest = parseModelManifest(signed(unsigned()));

    expect(modelLibraryFile(manifest)?.path).toBe(LIB_PATH);
    expect(modelLicenceFile(manifest)?.file.path).toBe("LICENSE");
  });

  it.each<[string, Change, RegExp]>([
    [
      "a path with a .. segment",
      withFile(2, { path: "../tokenizer.json" }),
      /not a plain path/,
    ],
    [
      "a path from the root",
      withFile(2, { path: "/tokenizer.json" }),
      /not a plain path/,
    ],
    [
      "a path with an empty segment",
      withFile(2, { path: "lib//tokenizer.json" }),
      /not a plain path/,
    ],
    [
      "a path with a . segment",
      withFile(2, { path: "./tokenizer.json" }),
      /not a plain path/,
    ],
    [
      "a path with a backslash",
      withFile(2, { path: String.raw`lib\tokenizer.json` }),
      /not a plain path/,
    ],
    [
      "a path with a space",
      withFile(2, { path: "my tokenizer.json" }),
      /not a plain path/,
    ],
    [
      "a path longer than 200 characters",
      withFile(2, { path: `${"a".repeat(196)}.json` }),
      /not a plain path/,
    ],
    [
      "a file over 1,000,000,000 bytes",
      withFile(3, { size: MAX_MODEL_FILE_BYTES + 1 }),
      /size of params_shard_0\.bin must be a whole number of bytes from 1 to 1000000000/,
    ],
    ["an empty file", withFile(3, { size: 0 }), /size of params_shard_0\.bin/],
    [
      "a size that is not a whole number",
      withFile(3, { size: 10.5 }),
      /size of params_shard_0\.bin/,
    ],
    [
      "two libraries",
      withFile(3, { role: "model_lib" }),
      /exactly one file must have the role "model_lib".*2 do/,
    ],
    [
      "no library",
      withFile(4, { role: undefined }),
      /exactly one file must have the role "model_lib".*0 do/,
    ],
    [
      "a library that is not .wasm",
      withFile(4, { path: "lib/model.js" }),
      /library must be a \.wasm file/,
    ],
    [
      "a total that is not the sum",
      withFields({ totalBytes: totalOf(FILES) + 1 }),
      /totalBytes must be the sum of the sizes of the files kept/,
    ],
    [
      "an unknown field",
      withFields({ homepage: "https://example.com" }),
      /unknown field "homepage"/,
    ],
    [
      "an unknown field of a file",
      withFile(0, { mirror: "https://example.com/config.json" }),
      /files\[0\] has the unknown field "mirror"/,
    ],
    [
      "an unknown field of the engine",
      withEngine({ model: "https://huggingface.co/mlc-ai/x" }),
      /engine has the unknown field "model"/,
    ],
    [
      "another role",
      withFile(2, { role: "tokenizer" }),
      /role of tokenizer\.json may only be "model_lib"/,
    ],
    [
      "a file listed twice",
      withFile(2, { path: "LICENSE" }),
      /LICENSE is listed twice/,
    ],
    [
      "no chat configuration",
      withFile(0, { path: "chat-config.json" }),
      /mlc-chat-config\.json is missing/,
    ],
    [
      "no tensor cache list",
      withFile(1, { path: "ndarray-cache.json" }),
      /tensor-cache\.json is missing/,
    ],
    [
      "an address in capitals",
      withFile(2, { address: hex("A") }),
      /address of tokenizer\.json must be 64 lower-case hex digits/,
    ],
    [
      "a sha256 that is not one",
      withFile(2, { sha256: "1234" }),
      /sha256 of tokenizer\.json must be 64 lower-case hex digits/,
    ],
    [
      "a licence file that is not among the files",
      withFields({ licenceFile: "COPYING" }),
      /licenceFile "COPYING" must name one of the files/,
    ],
    [
      "the library as the licence file",
      withFields({ licenceFile: LIB_PATH }),
      /licenceFile .* must name one of the files/,
    ],
    [
      "a licence file over 64 KB",
      withFile(5, { size: 65_537 }),
      /licence file may be at most 65536 bytes/,
    ],
    ["another kind", withFields({ kind: "app" }), /kind must be "model"/],
    ["an id that is not one", withFields({ id: "Qwen 3B" }), /^id must be/],
    [
      "a name of two lines",
      withFields({ name: "Qwen\nInstruct" }),
      /name must be one line/,
    ],
    [
      "a name with a space at its end",
      withFields({ name: "Qwen " }),
      /name must be one line/,
    ],
    [
      "a version with a slash",
      withFields({ version: "1/2" }),
      /version must be/,
    ],
    [
      "another engine",
      withEngine({ type: "onnx" }),
      /engine\.type must be "web-llm"/,
    ],
    [
      "no graphics memory",
      withEngine({ vramMB: 0 }),
      /engine\.vramMB must be a positive number/,
    ],
    [
      "a context window of no tokens",
      withEngine({ contextWindow: 0 }),
      /engine\.contextWindow/,
    ],
    [
      "a web-llm version that is not one",
      withEngine({ webLlm: "latest" }),
      /engine\.webLlm must be a version/,
    ],
  ])("refuses %s", (_label, change, message) => {
    expect(parseError(signed(change(unsigned())))).toMatchObject(
      refusal(message)
    );
  });

  it.each<[string, Record<string, unknown>, RegExp]>([
    [
      "another algorithm",
      { algorithm: "rsa" },
      /signature\.algorithm must be "ed25519"/,
    ],
    [
      "a key that is not one",
      { publicKey: "pk_test" },
      /signature\.publicKey must be an Ed25519 key/,
    ],
    [
      "a signature of the wrong length",
      { signature: Buffer.alloc(32).toString("base64url") },
      /signature\.signature must be 64 bytes/,
    ],
    [
      "an unknown field in the signature",
      { signed: {} },
      /signature must hold exactly algorithm, publicKey, signature/,
    ],
  ])("refuses a signature field with %s", (_label, change, message) => {
    const manifest = signed(unsigned());
    const changedManifest = {
      ...manifest,
      signature: { ...(manifest.signature as object), ...change },
    };

    expect(parseError(changedManifest)).toMatchObject(refusal(message));
  });

  it("refuses what is not an object", () => {
    expect(parseError([])).toMatchObject(refusal(/must be a JSON object/));
  });
});

describe("a model pack's signature", () => {
  it("verifies, and says who signed it", async () => {
    const manifest = signed(unsigned());

    await expect(verifyModelManifest(manifest)).resolves.toStrictEqual({
      fingerprint: keyFingerprint(KEY.publicKey),
      manifest,
      publisherKey: KEY.publicKey,
    });
  });

  it("verifies with the key the catalog lists", async () => {
    await expect(
      verifyModelManifest(signed(unsigned()), {
        expectedPublisherKey: KEY.publicKey,
      })
    ).resolves.toMatchObject({ publisherKey: KEY.publicKey });
  });

  it("refuses a manifest changed after it was signed", async () => {
    const manifest = {
      ...signed(unsigned()),
      files: withFile(3, { address: hex("9") })(unsigned()).files,
    };

    await expect(verifyModelManifest(manifest)).rejects.toMatchObject(
      refusal(/signature does not verify/)
    );
  });

  it("refuses a signature made with another key than the one it names", async () => {
    const manifest = signed(unsigned(), OTHER_KEY);
    const renamed = {
      ...manifest,
      signature: {
        ...(manifest.signature as object),
        publicKey: KEY.publicKey,
      },
    };

    await expect(verifyModelManifest(renamed)).rejects.toMatchObject(
      refusal(/signature does not verify/)
    );
  });

  it("refuses a manifest signed with another key than the catalog lists", async () => {
    await expect(
      verifyModelManifest(signed(unsigned(), OTHER_KEY), {
        expectedPublisherKey: KEY.publicKey,
      })
    ).rejects.toMatchObject(
      refusal(/different key than the one the catalog lists/)
    );
  });
});

const withPart = (): RawManifest => {
  const manifest = unsigned();
  const members = manifest.files
    .filter(({ path }) => path !== "LICENSE")
    .map(({ address: _address, ...member }) => member);
  const files = [
    {
      address: hex("7"),
      kind: "archive",
      members,
      path: "parts/part-1.zip",
      sha256: hex("8"),
      size: totalOf(members) + 4096,
    },
    manifest.files.find(({ path }) => path === "LICENSE") as Record<
      string,
      unknown
    >,
  ];

  return { ...manifest, files };
};

const withPartFields =
  (change: Record<string, unknown>): Change =>
  (manifest) => ({
    ...manifest,
    files: manifest.files.map((entry, at) =>
      at === 0 ? defined({ ...entry, ...change }) : entry
    ),
  });

const withMember =
  (index: number, change: Record<string, unknown>): Change =>
  (manifest) => {
    const [part, ...rest] = manifest.files;
    const members = (part.members as Record<string, unknown>[]).map(
      (member, at) =>
        at === index ? defined({ ...member, ...change }) : member
    );
    const files = [{ ...part, members }, ...rest];

    return {
      ...manifest,
      files,
      totalBytes: totalOf(members) + totalOf(rest),
    };
  };

describe("a model pack's archive parts", () => {
  it("are accepted, their members the files kept", () => {
    const manifest = signed(withPart());
    const parsed = parseModelManifest(manifest);

    expect(parsed).toStrictEqual(manifest);
    expect(cachedModelFiles(parsed).map(({ path }) => path)).toStrictEqual([
      ...FILES.map(({ path }) => path).filter((path) => path !== "LICENSE"),
      "LICENSE",
    ]);
    expect(modelLibraryFile(parsed)?.path).toBe(LIB_PATH);
  });

  it("count the members in the total kept, and the part in the download", () => {
    const parsed = parseModelManifest(signed(withPart()));

    expect(parsed.totalBytes).toBe(totalOf(FILES));
    expect(downloadBytes(parsed)).toBe(totalOf(FILES) + 4096);
  });

  it("may hold the licence, which then comes with the download", () => {
    const manifest = withPart();
    const [part, licence] = manifest.files;
    const { address: _address, ...member } = licence;
    const parsed = parseModelManifest(
      signed({
        ...manifest,
        files: [
          {
            ...part,
            members: [...(part.members as unknown[]), member],
          },
        ],
      })
    );

    expect(modelLicenceFile(parsed)?.entry.path).toBe("parts/part-1.zip");
    expect(modelLicenceFile(parsed)?.file.path).toBe("LICENSE");
  });

  it.each<[string, Change, RegExp]>([
    [
      "a part over 900,000,000 bytes",
      withPartFields({ size: MAX_MODEL_PART_BYTES + 1 }),
      /size of parts\/part-1\.zip must be a whole number of bytes from 1 to 900000000/,
    ],
    [
      "a part that is not a .zip",
      withPartFields({ path: "parts/part-1.tar" }),
      /must be a plain path to a \.zip/,
    ],
    [
      "another kind of entry",
      withPartFields({ kind: "folder" }),
      /kind may only be "archive"/,
    ],
    [
      "a part with a role",
      withPartFields({ role: "model_lib" }),
      /files\[0\] has the unknown field "role"/,
    ],
    [
      "a part without members",
      withPartFields({ members: [] }),
      /must list the files it holds/,
    ],
    [
      "a member with an address",
      withMember(0, { address: hex("a") }),
      /members\[0\] has the unknown field "address"/,
    ],
    [
      "a member whose path is not plain",
      withMember(2, { path: "../tokenizer.json" }),
      /members\[2\]\.path .* is not a plain path/,
    ],
    [
      "a member named as a file of its own",
      withMember(2, { path: "LICENSE" }),
      /LICENSE is listed twice/,
    ],
    [
      "a member named as the part",
      withMember(2, { path: "parts/part-1.zip" }),
      /parts\/part-1\.zip is listed twice/,
    ],
    [
      "a member over 1,000,000,000 bytes",
      withMember(3, { size: MAX_MODEL_FILE_BYTES + 1 }),
      /size of params_shard_0\.bin must be a whole number of bytes from 1/,
    ],
    [
      "a second library in the part",
      withMember(3, { role: "model_lib" }),
      /exactly one file must have the role "model_lib".*2 do/,
    ],
    [
      "a total that counts the part",
      (manifest) => ({
        ...manifest,
        totalBytes: downloadBytes(manifest as never),
      }),
      /totalBytes must be the sum of the sizes of the files kept/,
    ],
  ])("refuses %s", (_label, change, message) => {
    expect(parseError(signed(change(withPart())))).toMatchObject(
      refusal(message)
    );
  });
});

describe("the web-llm a model pack is built for", () => {
  it("is the one the OS runs", () => {
    const { version } = JSON.parse(
      readFileSync(
        join(process.cwd(), "node_modules/@mlc-ai/web-llm/package.json"),
        "utf8"
      )
    ) as { version: string };

    expect(WEB_LLM_VERSION).toBe(version);
  });
});
