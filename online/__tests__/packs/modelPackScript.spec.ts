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
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { blake3 } from "@noble/hashes/blake3";
import { unzipSync } from "fflate";
import * as toolModule from "scripts/modelPack";
import { parseModelManifest, verifyModelManifest } from "utils/apps/modelPack";
import { keyFingerprint } from "utils/apps/signature";
import { formatStorageSize } from "utils/apps/storageLimit";


type SigningKey = {
  development?: boolean;
  fingerprint: string;
  publicKey: string;
  sign: (bytes: Uint8Array) => Uint8Array;
};
type ListedFile = {
  kind?: string;
  members?: { path: string; role?: string; sha256: string; size: number }[];
  path: string;
  role?: string;
  sha256: string;
  size: number;
};
type FilesList = {
  dir: string;
  engine: Record<string, unknown>;
  files: ListedFile[];
  kind: string;
  licence?: string;
  licenceFile: string;
  modelId: string;
  modelLibUrl: string;
  totalBytes: number;
  uploadDir: string;
  webLlm: string;
};
type Entry = {
  address: string;
  blake3?: string;
  path: string;
  sha256?: string;
  size?: number;
};
type WebLlm = {
  modelList: Record<string, unknown>[];
  tensorCacheFile: string;
  version: string;
};
type Manifest = Record<string, unknown> & {
  files: { address: string; path: string }[];
  signature: { publicKey: string };
};
type Info = (line: string) => void;
type Tool = {
  buildModelManifest: (options: {
    addresses: string;
    files: string;
    info?: Info;
    licence?: string;
    out?: string;
    publish?: () => void;
    signingKey?: SigningKey;
  }) => Promise<Manifest>;
  detectLicence: (text: string) => string | undefined;
  formatSize: (bytes: number) => string;
  listModel: (options: {
    dir: string;
    info?: Info;
    licenceApart?: boolean;
    maxFileBytes?: number;
    maxPartBytes?: number;
    modelId: string;
    out?: string;
    parts?: boolean;
    webLlm: WebLlm;
  }) => Promise<FilesList>;
  packIdFor: (modelId: string) => string;
  packNameFor: (modelId: string) => string;
  parseAddressFile: (text: string) => Entry[];
  parseArguments: (argv: string[]) => {
    command: string;
    options: Record<string, string>;
  };
  publishCatalog: (options: {
    dir: string;
    info?: Info;
    out: string;
  }) => { id: string; publicKey: string }[];
  readWebLlm: (options: {
    dir?: string;
    load: () => Promise<{ prebuiltAppConfig: { model_list: unknown[] } }>;
  }) => Promise<WebLlm>;
  signManifest: (options: {
    info?: Info;
    manifest: string;
    publish?: () => void;
    signingKey: SigningKey;
  }) => void;
};

const tool = toolModule as unknown as Tool;

const MODEL_ID = "Test-1B-Instruct-q4f16_1-MLC";
const LIB_NAME = "Test-1B-Instruct-q4f16_1_cs1k-webgpu.wasm";
const LIB_URL = `https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_84/base/${LIB_NAME}`;
const APACHE =
  "                Apache License\n          Version 2.0, January 2004\n";

const WEB_LLM: WebLlm = {
  modelList: [
    {
      low_resource_required: true,
      model: "https://huggingface.co/mlc-ai/Test-1B-Instruct-q4f16_1-MLC",
      model_id: MODEL_ID,
      model_lib: LIB_URL,
      overrides: { context_window_size: 4096 },
      vram_required_MB: 1629.75,
    },
  ],
  tensorCacheFile: "tensor-cache.json",
  version: "0.2.85",
};

const FOLDER: Record<string, string> = {
  "lib/Test-1B-Instruct-q4f16_1_cs1k-webgpu.wasm": "\0asm stand-in",
  LICENSE: APACHE,
  "mlc-chat-config.json": JSON.stringify({
    context_window_size: 32_768,
    tokenizer_files: ["tokenizer.json", "tokenizer_config.json"],
  }),
  "ndarray-cache.json": "{}",
  "params_shard_0.bin": "weights zero",
  "params_shard_1.bin": "weights one!",
  "README.md": "Not part of the model",
  "tensor-cache.json": JSON.stringify({
    records: [
      { dataPath: "params_shard_0.bin" },
      { dataPath: "params_shard_1.bin" },
    ],
  }),
  "tokenizer_config.json": "{}",
  "tokenizer.json": '{"model":"stand-in"}',
};
const LISTED = [
  "mlc-chat-config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "tensor-cache.json",
  "params_shard_0.bin",
  "params_shard_1.bin",
  `lib/${LIB_NAME}`,
  "LICENSE",
];

const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

const addressOf = (path: string): string => sha256(`address of ${path}`);

const makeKey = (): SigningKey => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "jwk" }).x as string;

  return {
    fingerprint: keyFingerprint(raw),
    publicKey: raw,
    sign: (bytes) => sign(undefined, bytes, privateKey),
  };
};

const KEY = makeKey();
const OTHER_KEY = makeKey();
const quiet = jest.fn();
const places: { base: string; folder: string; pack: string } = {
  base: "",
  folder: "",
  pack: "",
};

const writeFolder = (
  folder: string,
  contents: Record<string, string>
): void => {
  Object.entries(contents).forEach(([path, text]) => {
    const file = join(folder, ...path.split("/"));

    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, text);
  });
};

const list = (
  options: Partial<Parameters<Tool["listModel"]>[0]> = {}
): Promise<FilesList> =>
  tool.listModel({
    dir: places.folder,
    info: quiet,
    modelId: MODEL_ID,
    out: places.pack,
    webLlm: WEB_LLM,
    ...options,
  });

const buildWith = async (
  addresses: string,
  options: Partial<Parameters<Tool["buildModelManifest"]>[0]> = {}
): Promise<Manifest> => {
  const file = join(places.base, "addresses.txt");

  writeFileSync(file, addresses);

  return tool.buildModelManifest({
    addresses: file,
    files: join(places.pack, "model.files.json"),
    info: quiet,
    out: join(places.base, "manifests", "test-1b-instruct.json"),
    publish: jest.fn(),
    signingKey: KEY,
    ...options,
  });
};

const syncRecords = (wrong?: string): string =>
  JSON.stringify(
    LISTED.map((path) => ({
      address: addressOf(path),
      blake3: Buffer.from(
        blake3(path === wrong ? "other" : FOLDER[path])
      ).toString("hex"),
      contentType: "application/octet-stream",
      mtimeMs: 1,
      name: path.split("/").pop(),
      path: `/Users/Public/Documents/Test model/${path}`,
      size: FOLDER[path].length,
      uploadedAt: 2,
    }))
  );

const byText = (a: string, b: string): number => a.localeCompare(b);

const CSV = `path,address\n${LISTED.map((path) => `${path},${addressOf(path)}`).join("\n")}\n`;

const setUp = (): void => {
  places.base = mkdtempSync(join(tmpdir(), "model-pack-"));
  places.folder = join(places.base, "Test-1B-Instruct-q4f16_1-MLC");
  places.pack = join(places.base, "pack");
  writeFolder(places.folder, FOLDER);
  quiet.mockClear();
};

const tearDown = (): void => {
  rmSync(places.base, { force: true, recursive: true });
};

describe("the model pack tool's list", () => {
  beforeEach(setUp);
  afterEach(tearDown);

  it("lists the files web-llm reads, with their sizes, SHA-256 and the library's URL", async () => {
    const listed = await list({ parts: false });

    expect(listed.files.map(({ path }) => path)).toStrictEqual(LISTED);
    expect(listed.files.map(({ sha256: hash }) => hash)).toStrictEqual(
      LISTED.map((path) => sha256(FOLDER[path]))
    );
    expect(listed.files.find(({ role }) => role === "model_lib")?.path).toBe(
      `lib/${LIB_NAME}`
    );
    expect(listed.modelLibUrl).toBe(LIB_URL);
    expect(listed.engine).toStrictEqual({
      contextWindow: 4096,
      lowResource: true,
      modelId: MODEL_ID,
      type: "web-llm",
      vramMB: 1630,
      webLlm: "0.2.85",
    });
  });

  it("writes model.files.json and a folder to upload of exactly those files (--no-parts)", async () => {
    const listed = await list({ parts: false });
    const upload = join(places.pack, "upload");

    expect(
      JSON.parse(readFileSync(join(places.pack, "model.files.json"), "utf8"))
    ).toStrictEqual(listed);
    expect(
      readdirSync(upload, { recursive: true }).map(String).toSorted(byText)
    ).toStrictEqual([...LISTED, "lib"].toSorted(byText));
    expect(readFileSync(join(upload, "lib", LIB_NAME), "utf8")).toBe(
      FOLDER[`lib/${LIB_NAME}`]
    );
  });

  it("says where the library comes from when it is not downloaded yet", async () => {
    rmSync(join(places.folder, "lib"), { force: true, recursive: true });

    await expect(list()).rejects.toThrow(`expects this one:\n  ${LIB_URL}\n`);
    expect(existsSync(join(places.pack, "model.files.json"))).toBe(false);
  });

  it.each<[string, () => void, RegExp]>([
    [
      "no licence",
      () => rmSync(join(places.folder, "LICENSE")),
      /has no LICENSE: MLC's folders do not carry one/,
    ],
    [
      "a tokenizer file missing",
      () => rmSync(join(places.folder, "tokenizer_config.json")),
      /tokenizer_config\.json is missing/,
    ],
    [
      "an old tensor cache list not in the form web-llm reads",
      () => rmSync(join(places.folder, "tensor-cache.json")),
      /has ndarray-cache\.json, but not in the form web-llm 0\.2\.85 reads as tensor-cache\.json/,
    ],
  ])("refuses a folder with %s", async (_label, change, message) => {
    change();

    await expect(list()).rejects.toThrow(message);
  });

  it("refuses a model the installed web-llm does not list", async () => {
    await expect(list({ modelId: "Other-q4f16_1-MLC" })).rejects.toThrow(
      /web-llm 0\.2\.85 has no prebuilt model "Other-q4f16_1-MLC"/
    );
  });

  it("refuses a file over the size a model pack takes", async () => {
    const { length } = FOLDER["mlc-chat-config.json"];

    await expect(list({ maxFileBytes: length - 1 })).rejects.toThrow(
      `mlc-chat-config.json is ${length} bytes: a file of a model pack is 1 byte to ${length - 1} bytes`
    );
  });

  it("recognises licences and suggests an id and a name", () => {
    expect(tool.detectLicence(APACHE)).toBe("Apache-2.0");
    expect(
      tool.detectLicence("Qwen RESEARCH LICENSE AGREEMENT\nRelease Date: ...")
    ).toBe("Qwen Research License (non-commercial)");
    expect(tool.detectLicence("Some licence")).toBeUndefined();
    expect(tool.packIdFor("Qwen2.5-3B-Instruct-q4f16_1-MLC")).toBe(
      "qwen2.5-3b-instruct"
    );
    expect(tool.packNameFor("Qwen2.5-3B-Instruct-q4f16_1-MLC")).toBe(
      "Qwen2.5 3B Instruct"
    );
  });
});

describe("the model pack tool's build", () => {
  beforeEach(async () => {
    setUp();
    await list({ parts: false });
  });
  afterEach(tearDown);

  it("writes a manifest the OS accepts, signed with the key", async () => {
    const manifest = await buildWith(CSV);

    expect(parseModelManifest(manifest)).toStrictEqual(manifest);
    await expect(
      verifyModelManifest(manifest, { expectedPublisherKey: KEY.publicKey })
    ).resolves.toMatchObject({ publisherKey: KEY.publicKey });
    expect(
      manifest.files.map(({ address, path }) => [path, address])
    ).toStrictEqual(LISTED.map((path) => [path, addressOf(path)]));
    expect(manifest).toMatchObject({
      id: "test-1b-instruct",
      kind: "model",
      licence: "Apache-2.0",
      licenceFile: "LICENSE",
      name: "Test 1B Instruct",
    });
  });

  it("takes a JSON listing of the uploads with their paths, checking each sha256", async () => {
    const fromCsv = await buildWith(CSV);
    const fromJson = await buildWith(
      JSON.stringify({
        address: addressOf("the folder"),
        files: LISTED.map((path) => ({
          address: `0x${addressOf(path).toUpperCase()}`,
          path: `upload/${path}`,
          sha256: sha256(FOLDER[path]),
          size: FOLDER[path].length,
        })),
        path: "upload",
      })
    );

    expect(fromJson).toStrictEqual(fromCsv);
  });

  it("refuses an entry whose sha256 is not the local file's", async () => {
    await expect(
      buildWith(
        JSON.stringify(
          LISTED.map((path) => ({
            address: addressOf(path),
            path,
            sha256:
              path === "params_shard_1.bin"
                ? sha256("other")
                : sha256(FOLDER[path]),
          }))
        )
      )
    ).rejects.toThrow(
      /params_shard_1\.bin: its sha256 is not the local file's/
    );
  });

  it("takes the OS's sync records, checking each BLAKE3 against the local file", async () => {
    await expect(buildWith(syncRecords())).resolves.toMatchObject({
      id: "test-1b-instruct",
    });
    await expect(buildWith(syncRecords("tokenizer.json"))).rejects.toThrow(
      /tokenizer\.json: its BLAKE3 is not the local file's/
    );
  });

  it("refuses a file without an address, and one with two, naming each", async () => {
    const lines = LISTED.filter((path) => path !== "LICENSE").map(
      (path) => `${path},${addressOf(path)}`
    );

    await expect(
      buildWith(
        [...lines, `copy/params_shard_0.bin,${addressOf("a copy")}`].join("\n")
      )
    ).rejects.toThrow(
      /params_shard_0\.bin: 2 different addresses\n {2}LICENSE: no address/
    );
  });

  it("names the licence when given, and refuses to guess one it does not know", async () => {
    writeFileSync(join(places.folder, "LICENSE"), "A licence of its own");
    await list({ parts: false });

    await expect(buildWith(CSV)).rejects.toThrow(/give --licence/);
    await expect(
      buildWith(CSV, { licence: "Own Licence" })
    ).resolves.toMatchObject({
      licence: "Own Licence",
    });
  });
});

const TENSOR_LIST = JSON.stringify({
  metadata: { ParamSize: 2 },
  records: ["params_shard_0.bin", "params_shard_1.bin"].map((dataPath) => ({
    dataPath,
    format: "raw-shard",
    nbytes: 12,
    records: [
      {
        byteOffset: 0,
        dtype: "uint8",
        format: "raw",
        name: dataPath,
        nbytes: 12,
        shape: [12],
      },
    ],
  })),
});

const partFiles = (path: string): Record<string, Uint8Array> =>
  unzipSync(new Uint8Array(readFileSync(join(places.pack, "upload", path))));

const antOutput = (address: string, hash: string, size: number): string =>
  JSON.stringify(
    {
      address,
      chunk_attempts_total: 7,
      chunks: 7,
      chunks_failed: 0,
      chunks_stored: 7,
      elapsed_secs: 12.3,
      gas_cost_wei: "1000",
      manifest_id: JSON.parse("null") as null,
      mode: "public",
      sha256: hash,
      size,
      storage_cost_atto: "2000",
      total_chunks: 7,
    },
    undefined,
    2
  );

const partRecords = (part: Uint8Array): string =>
  JSON.stringify([
    {
      address: addressOf("part"),
      blake3: Buffer.from(blake3(part)).toString("hex"),
      path: "/Users/Public/Documents/model/parts/part-1.zip",
      size: part.length,
    },
  ]);

describe("the model pack tool's archive parts", () => {
  beforeEach(setUp);
  afterEach(tearDown);

  it("packs everything, the licence too, into a part, a stored zip of exactly those files", async () => {
    const listed = await list();
    const [part] = listed.files;

    expect(listed.files.map(({ kind, path }) => [path, kind])).toStrictEqual([
      ["parts/part-1.zip", "archive"],
    ]);
    expect(part.members?.map(({ path }) => path)).toStrictEqual(LISTED);
    expect(
      Object.entries(partFiles("parts/part-1.zip")).map(([path, bytes]) => [
        path,
        Buffer.from(bytes).toString("utf8"),
      ])
    ).toStrictEqual(LISTED.map((path) => [path, FOLDER[path]]));
    expect(part.members?.at(-1)).toStrictEqual({
      path: "LICENSE",
      sha256: sha256(APACHE),
      size: APACHE.length,
    });
    expect(
      readdirSync(join(places.pack, "upload"), { recursive: true })
        .map(String)
        .toSorted(byText)
    ).toStrictEqual(["parts", "parts/part-1.zip"].toSorted(byText));
  });

  it("gives each part its own size and SHA-256", async () => {
    const [part] = (await list()).files;
    const bytes = readFileSync(join(places.pack, "upload", "parts/part-1.zip"));

    expect(part.size).toBe(bytes.length);
    expect(part.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  it("splits the files into as few parts as fit under the limit", async () => {
    const listed = await list({ maxPartBytes: 600 });
    const parts = listed.files.filter(({ kind }) => kind === "archive");

    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every(({ size }) => size <= 600)).toBe(true);
    expect(
      parts.flatMap(({ members = [] }) => members.map(({ path }) => path))
    ).toStrictEqual(LISTED);
    expect(parts.map(({ path }) => path)).toStrictEqual(
      parts.map((_, at) => `parts/part-${at + 1}.zip`)
    );
  });

  it("keeps the licence and its notice files of their own when asked (--licence-apart)", async () => {
    writeFileSync(join(places.folder, "NOTICE"), "Notice\n");

    const listed = await list({ licenceApart: true });

    expect(listed.files.map(({ path }) => path)).toStrictEqual([
      "parts/part-1.zip",
      "LICENSE",
      "NOTICE",
    ]);
    expect(listed.files[0].members?.map(({ path }) => path)).toStrictEqual(
      LISTED.filter((path) => path !== "LICENSE")
    );
    expect(
      readdirSync(join(places.pack, "upload"), { recursive: true })
        .map(String)
        .toSorted(byText)
    ).toStrictEqual(
      ["LICENSE", "NOTICE", "parts", "parts/part-1.zip"].toSorted(byText)
    );
  });

  it("refuses a file too large for any part", async () => {
    await expect(list({ maxPartBytes: 100 })).rejects.toThrow(
      /does not fit in a part of at most 100 bytes: run list with --no-parts/
    );
  });

  it("builds a manifest of the parts that the OS accepts", async () => {
    const [part] = (await list()).files;
    const manifest = await buildWith(
      `path,address\nupload/parts/part-1.zip,${addressOf("part")}\n`
    );

    expect(parseModelManifest(manifest)).toStrictEqual(manifest);
    await expect(
      verifyModelManifest(manifest, { expectedPublisherKey: KEY.publicKey })
    ).resolves.toMatchObject({ publisherKey: KEY.publicKey });
    expect(manifest.files[0]).toStrictEqual({
      address: addressOf("part"),
      kind: "archive",
      members: part.members,
      path: "parts/part-1.zip",
      sha256: part.sha256,
      size: part.size,
    });
    expect(manifest.totalBytes).toBe(
      LISTED.reduce((total, path) => total + FOLDER[path].length, 0)
    );
  });

  it("takes the ant CLI's --json output, which names no path, by each part's SHA-256, as a loop of uploads appends it", async () => {
    const listed = await list({ maxPartBytes: 600 });
    const parts = listed.files.filter(({ kind }) => kind === "archive");
    const appended = [
      ...parts.map(({ path, sha256: hash, size }) =>
        antOutput(addressOf(path), hash, size)
      ),
      antOutput(addressOf("other"), sha256("other"), 5),
    ].join("\n");
    const manifest = await buildWith(appended);

    expect(parts.length).toBeGreaterThan(1);
    expect(
      manifest.files.map(({ address, path }) => [path, address])
    ).toStrictEqual(parts.map(({ path }) => [path, addressOf(path)]));
  });

  it("refuses the ant CLI's output for bytes that are not the part", async () => {
    await list();

    await expect(
      buildWith(antOutput(addressOf("part"), sha256("other bytes"), 5))
    ).rejects.toThrow(/parts\/part-1\.zip: no address/);
  });

  it("checks a part's BLAKE3 against the part in the upload folder", async () => {
    await list();

    const partBytes = readFileSync(
      join(places.pack, "upload", "parts/part-1.zip")
    );
    await expect(buildWith(partRecords(partBytes))).resolves.toMatchObject({
      id: "test-1b-instruct",
    });
    await expect(
      buildWith(partRecords(new Uint8Array(partBytes).reverse()))
    ).rejects.toThrow(/parts\/part-1\.zip: its BLAKE3 is not the local file's/);
  });

  it("copies an old tensor cache list in the form web-llm reads to the name it reads", async () => {
    rmSync(join(places.folder, "tensor-cache.json"));
    writeFileSync(join(places.folder, "ndarray-cache.json"), TENSOR_LIST);

    const listed = await list({ parts: false });

    expect(readFileSync(join(places.folder, "tensor-cache.json"), "utf8")).toBe(
      TENSOR_LIST
    );
    expect(
      listed.files.find(({ path }) => path === "tensor-cache.json")?.sha256
    ).toBe(sha256(TENSOR_LIST));
    expect(quiet).toHaveBeenCalledWith(
      "Copied ndarray-cache.json to tensor-cache.json: web-llm 0.2.85 reads that name, and the list is in the form it reads"
    );
  });
});

describe("the model pack tool's address files", () => {
  it.each<[string, string]>([
    ["a CSV with a header", `path,address\nLICENSE,${addressOf("LICENSE")}\n`],
    [
      "a CSV with quotes and a sha256",
      `"LICENSE","0x${addressOf("LICENSE")}","${sha256(APACHE)}"`,
    ],
    [
      "a map of path to address",
      JSON.stringify({ LICENSE: addressOf("LICENSE") }),
    ],
    [
      "a map of path to an object",
      JSON.stringify({ LICENSE: { address: addressOf("LICENSE") } }),
    ],
    [
      "JSON lines",
      `${JSON.stringify({ address: addressOf("x"), path: "x" })}\n${JSON.stringify({ address: addressOf("LICENSE"), name: "LICENSE" })}\n`,
    ],
  ])("reads %s", (_label, text) => {
    expect(
      tool.parseAddressFile(text).find(({ path }) => path === "LICENSE")
        ?.address
    ).toBe(addressOf("LICENSE"));
  });

  it("refuses an empty file", () => {
    expect(() => tool.parseAddressFile("  \n")).toThrow(/is empty/);
  });

  it("reads JSON objects one after another, each over several lines, an object without a path by its SHA-256", () => {
    const text = [
      JSON.stringify(
        { address: addressOf("LICENSE"), path: "LICENSE" },
        undefined,
        2
      ),
      JSON.stringify(
        {
          address: addressOf("part"),
          note: 'a } in a " string',
          sha256: sha256("part"),
        },
        undefined,
        2
      ),
    ].join("\n");

    expect(tool.parseAddressFile(text)).toStrictEqual([
      { address: addressOf("LICENSE"), path: "LICENSE" },
      { address: addressOf("part"), sha256: sha256("part") },
    ]);
  });

  it("refuses text between JSON values, and a value cut short", () => {
    expect(() =>
      tool.parseAddressFile(
        `{"path":"a","address":"${addressOf("a")}"}\nUpload complete!\n`
      )
    ).toThrow(/neither JSON nor JSON lines/);
    expect(() =>
      tool.parseAddressFile(`{"path":"a","address":"${addressOf("a")}"`)
    ).toThrow(/neither JSON nor JSON lines/);
  });
});

describe("the model pack tool's catalog and signing", () => {
  beforeEach(async () => {
    setUp();
    await list({ parts: false });
  });
  afterEach(tearDown);

  it("publishes the manifests with the key each is signed with", async () => {
    const manifest = await buildWith(CSV);
    const out = join(places.base, "public");
    const index = tool.publishCatalog({
      dir: join(places.base, "manifests"),
      info: quiet,
      out,
    });

    expect(index).toStrictEqual([
      { id: "test-1b-instruct", publicKey: KEY.publicKey },
    ]);
    expect(
      JSON.parse(readFileSync(join(out, "index.json"), "utf8"))
    ).toStrictEqual(index);
    expect(
      JSON.parse(readFileSync(join(out, "test-1b-instruct.json"), "utf8"))
    ).toStrictEqual(manifest);
  });

  it("refuses a manifest changed after it was signed", async () => {
    const manifest = await buildWith(CSV);
    const file = join(places.base, "manifests", "test-1b-instruct.json");

    writeFileSync(
      file,
      JSON.stringify({
        ...manifest,
        files: manifest.files.map((entry, at) =>
          at === 4 ? { ...entry, address: addressOf("someone else's") } : entry
        ),
      })
    );

    expect(() =>
      tool.publishCatalog({
        dir: join(places.base, "manifests"),
        info: quiet,
        out: join(places.base, "public"),
      })
    ).toThrow(/its signature does not verify/);
  });

  it("removes what it published before and lists no more, and nothing else", async () => {
    await buildWith(CSV);

    const out = join(places.base, "public");
    const publish = (): void => {
      tool.publishCatalog({
        dir: join(places.base, "manifests"),
        info: quiet,
        out,
      });
    };

    publish();
    writeFileSync(join(out, "other.json"), "{}");
    rmSync(join(places.base, "manifests", "test-1b-instruct.json"));
    publish();

    expect(readdirSync(out).toSorted()).toStrictEqual([
      "index.json",
      "other.json",
    ]);
  });

  it("signs a manifest again, as it is, with another key", async () => {
    const before = await buildWith(CSV);
    const file = join(places.base, "manifests", "test-1b-instruct.json");

    tool.signManifest({
      info: quiet,
      manifest: file,
      publish: jest.fn(),
      signingKey: OTHER_KEY,
    });

    const after = JSON.parse(readFileSync(file, "utf8")) as Manifest;

    expect({ ...after, signature: before.signature }).toStrictEqual(before);
    await expect(
      verifyModelManifest(after, { expectedPublisherKey: OTHER_KEY.publicKey })
    ).resolves.toMatchObject({ publisherKey: OTHER_KEY.publicKey });
  });
});

describe("the model pack tool's command line and web-llm", () => {
  it("reads the installed web-llm's version and the name of its tensor cache list", async () => {
    const load = jest.fn(() =>
      Promise.resolve({ prebuiltAppConfig: { model_list: WEB_LLM.modelList } })
    );

    await expect(tool.readWebLlm({ load })).resolves.toStrictEqual({
      modelList: WEB_LLM.modelList,
      tensorCacheFile: "tensor-cache.json",
      version: "0.2.85",
    });
  });

  it("takes its commands' options and refuses others", () => {
    expect(
      tool.parseArguments(["list", "--model", MODEL_ID, "--dir=/models/x"])
    ).toStrictEqual({
      command: "list",
      options: { dir: "/models/x", model: MODEL_ID },
    });
    expect(() => tool.parseArguments(["upload", "--dir", "x"])).toThrow(
      /unknown command "upload"/
    );
    expect(() => tool.parseArguments(["list", "--key", "x"])).toThrow(
      /list does not take --key/
    );
    expect(
      tool.parseArguments(["list", "--licence-apart", "--no-parts"]).options
    ).toStrictEqual({ "licence-apart": true, "no-parts": true });
  });
});

describe("the model pack tool's sizes", () => {
  it("prints a size as the OS shows it, with the exact count of bytes", () => {
    expect(tool.formatSize(984_156_278)).toBe("939 MB (984,156,278 bytes)");
    expect(tool.formatSize(805_221)).toBe("786 KB (805,221 bytes)");
    expect(tool.formatSize(2_280_000_000)).toBe("2.1 GB (2,280,000,000 bytes)");
    expect(tool.formatSize(300)).toBe("300 bytes");
    expect(tool.formatSize(1)).toBe("1 byte");
  });

  it.each([
    1023, 1024, 1536, 102_400, 1_048_575, 5_000_000, 104_857_600, 900_000_000,
    1_073_741_824, 2_500_000_000,
  ])("agrees with the App Store for %i bytes", (bytes) => {
    expect(tool.formatSize(bytes).split(" (")[0]).toBe(
      formatStorageSize(bytes)
    );
  });
});
