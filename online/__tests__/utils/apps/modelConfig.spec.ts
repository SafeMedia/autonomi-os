/**
 * @jest-environment node
 */
import { readFileSync } from "fs";
import { join } from "path";
import {
  cachedModelFiles,
  chooseModel,
  isLocalAppConfig,
  isLocalWorkerModel,
  isModelUrl,
  MODEL_ORIGIN,
  modelBaseUrl,
  modelFileBucket,
  modelFileUrl,
  thinkingOff,
  webLlmAppConfig,
  workerModelFor,
} from "utils/apps/modelConfig";
import {
  MODEL_CONFIG_FILE,
  MODEL_LIB_ROLE,
  MODEL_TENSOR_CACHE_FILE,
  type ModelManifest,
} from "utils/apps/modelPack";


type ConfigManifest = Pick<
  ModelManifest,
  "engine" | "files" | "id" | "version"
>;

const hex = (character: string): string => character.repeat(64);

const manifestOf = (
  id: string,
  modelId: string,
  version = "1"
): ConfigManifest => ({
  engine: {
    contextWindow: 4096,
    lowResource: true,
    modelId,
    type: "web-llm",
    vramMB: 2505,
    webLlm: "0.2.85",
  },
  files: [
    {
      address: hex("a"),
      path: "mlc-chat-config.json",
      sha256: hex("1"),
      size: 10,
    },
    {
      address: hex("b"),
      path: "tensor-cache.json",
      sha256: hex("2"),
      size: 10,
    },
    {
      address: hex("c"),
      path: "params_shard_0.bin",
      sha256: hex("3"),
      size: 10,
    },
    {
      address: hex("d"),
      path: "lib/model-webgpu.wasm",
      role: "model_lib",
      sha256: hex("4"),
      size: 10,
    },
  ],
  id,
  version,
});

const QWEN_3B = manifestOf(
  "qwen2.5-3b-instruct",
  "Qwen2.5-3B-Instruct-q4f16_1-MLC"
);
const QWEN_15B = manifestOf(
  "qwen2.5-1.5b-instruct",
  "Qwen2.5-1.5B-Instruct-q4f16_1-MLC"
);
const OTHER = manifestOf("other-model", "Other-q4f16_1-MLC");

const installed = (
  ...manifests: ConfigManifest[]
): { manifest: ConfigManifest }[] =>
  manifests.map((manifest) => ({ manifest }));

const webLlmCode = readFileSync(
  join(process.cwd(), "node_modules/@mlc-ai/web-llm/lib/index.js"),
  "utf8"
);

describe("where an installed model's files are", () => {
  it("is one URL per model and version, under the OS's own host", () => {
    expect(modelBaseUrl(QWEN_3B)).toBe(
      "https://model.autonomi.local/qwen2.5-3b-instruct/resolve/1/"
    );
    expect(modelFileUrl(QWEN_3B, "lib/model-webgpu.wasm")).toBe(
      "https://model.autonomi.local/qwen2.5-3b-instruct/resolve/1/lib/model-webgpu.wasm"
    );
    expect(
      modelFileUrl({ ...QWEN_3B, version: "2" }, "tensor-cache.json")
    ).toBe(
      "https://model.autonomi.local/qwen2.5-3b-instruct/resolve/2/tensor-cache.json"
    );
  });

  it.each([
    [{ path: "mlc-chat-config.json" }, "webllm/config"],
    [{ path: "lib/model-webgpu.wasm", role: MODEL_LIB_ROLE }, "webllm/wasm"],
    [{ path: "tensor-cache.json" }, "webllm/model"],
    [{ path: "params_shard_12.bin" }, "webllm/model"],
    [{ path: "tokenizer.json" }, "webllm/model"],
    [{ path: "LICENSE" }, "webllm/model"],
  ] as const)("keeps %j in %s", (file, bucket) => {
    expect(modelFileBucket(file)).toBe(bucket);
  });

  it("names the files and buckets web-llm 0.2.85 reads", () => {
    expect(webLlmCode).toContain(
      'createArtifactCache("webllm/config", getCacheOptions(this.appConfig));\n            // load config\n            const configUrl = new URL("mlc-chat-config.json", modelUrl).href;'
    );
    expect(webLlmCode).toContain('createArtifactCache("webllm/wasm"');
    expect(webLlmCode).toContain(
      'tvm.fetchTensorCache(modelUrl, tvm.webgpu(), Object.assign(Object.assign({}, getTensorCacheAccessOptions("webllm/model"'
    );
    expect(webLlmCode).toContain(
      `const jsonUrl = new URL("${MODEL_TENSOR_CACHE_FILE}", tensorCacheUrl).href;`
    );
    expect(MODEL_CONFIG_FILE).toBe("mlc-chat-config.json");
  });

  it("is a base URL web-llm takes as it is (it appends resolve/main/ to one without /resolve/…/)", () => {
    const cleanModelUrl =
      /function cleanModelUrl\(modelUrl\) \{[^}]*if \(!modelUrl\.match\((\/.+\/)\)\)\s*modelUrl \+= "resolve\/main\/";/u.exec(
        webLlmCode
      );

    expect(cleanModelUrl).not.toBeNull();

    const [, source] = cleanModelUrl ?? ["", "/^$/"];
    const pattern = new RegExp(source.slice(1, -1));

    expect(pattern.test(modelBaseUrl(QWEN_3B))).toBe(true);
    expect(pattern.test(`${MODEL_ORIGIN}/qwen2.5-3b-instruct/`)).toBe(false);
  });
});

const withPart = (): ConfigManifest => {
  const [config, tensors, shard, library] = QWEN_3B.files as {
    address: string;
    path: string;
    role?: "model_lib";
    sha256: string;
    size: number;
  }[];
  const member = ({
    address: _address,
    ...rest
  }: typeof config): Omit<typeof config, "address"> => rest;

  return {
    ...QWEN_3B,
    files: [
      config,
      {
        address: hex("e"),
        kind: "archive",
        members: [tensors, shard, library].map(member),
        path: "parts/part-1.zip",
        sha256: hex("f"),
        size: 40,
      },
    ],
  };
};

describe("a model pack's files kept, with archive parts", () => {
  it("are the plain files and the parts' members, in order, never the parts", () => {
    expect(cachedModelFiles(withPart()).map(({ path }) => path)).toStrictEqual([
      "mlc-chat-config.json",
      "tensor-cache.json",
      "params_shard_0.bin",
      "lib/model-webgpu.wasm",
    ]);
  });

  it("are what the worker is told to find, the library among them", () => {
    const model = workerModelFor(installed(withPart()));

    expect(model?.files.map(({ bucket, url }) => [bucket, url])).toStrictEqual([
      ["webllm/config", `${modelBaseUrl(QWEN_3B)}mlc-chat-config.json`],
      ["webllm/model", `${modelBaseUrl(QWEN_3B)}tensor-cache.json`],
      ["webllm/model", `${modelBaseUrl(QWEN_3B)}params_shard_0.bin`],
      ["webllm/wasm", `${modelBaseUrl(QWEN_3B)}lib/model-webgpu.wasm`],
    ]);
    expect(model?.appConfig.model_list[0].model_lib).toBe(
      `${modelBaseUrl(QWEN_3B)}lib/model-webgpu.wasm`
    );
  });
});

describe("web-llm's configuration for the installed models", () => {
  it("lists them only, every URL one of the OS's own, the Cache API as backend", () => {
    expect(webLlmAppConfig([QWEN_3B])).toStrictEqual({
      cacheBackend: "cache",
      model_list: [
        {
          low_resource_required: true,
          model: "https://model.autonomi.local/qwen2.5-3b-instruct/resolve/1/",
          model_id: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
          model_lib:
            "https://model.autonomi.local/qwen2.5-3b-instruct/resolve/1/lib/model-webgpu.wasm",
          overrides: { context_window_size: 4096 },
          vram_required_MB: 2505,
        },
      ],
    });
  });

  it("carries no web URL, whatever is installed", () => {
    const urls = webLlmAppConfig([QWEN_3B, QWEN_15B, OTHER]).model_list.flatMap(
      ({ model, model_lib: modelLib }) => [model, modelLib]
    );

    expect(urls).toHaveLength(6);
    expect(urls.every((url) => url.startsWith(`${MODEL_ORIGIN}/`))).toBe(true);
    expect(isLocalAppConfig(webLlmAppConfig([QWEN_3B, OTHER]))).toBe(true);
  });

  it.each<[string, unknown]>([
    ["no configuration", undefined],
    ["no model", { cacheBackend: "cache", model_list: [] }],
    [
      "a prebuilt model from the web",
      {
        cacheBackend: "cache",
        model_list: [
          {
            model:
              "https://huggingface.co/mlc-ai/Qwen2.5-3B-Instruct-q4f16_1-MLC",
            model_id: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
            model_lib:
              "https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_84/base/Qwen2.5-3B-Instruct-q4f16_1_cs1k-webgpu.wasm",
          },
        ],
      },
    ],
    [
      "a library from the web",
      {
        cacheBackend: "cache",
        model_list: [
          {
            ...webLlmAppConfig([QWEN_3B]).model_list[0],
            model_lib: "https://example.com/model.wasm",
          },
        ],
      },
    ],
    [
      "a host that only starts like the OS's",
      {
        cacheBackend: "cache",
        model_list: [
          {
            ...webLlmAppConfig([QWEN_3B]).model_list[0],
            model: "https://model.autonomi.local.example.com/x/resolve/1/",
          },
        ],
      },
    ],
    [
      "another backend",
      { ...webLlmAppConfig([QWEN_3B]), cacheBackend: "cross-origin" },
    ],
  ])("is refused with %s", (_label, appConfig) => {
    expect(isLocalAppConfig(appConfig)).toBe(false);
  });

  it("knows the OS's own URLs from the others", () => {
    expect(isModelUrl(`${MODEL_ORIGIN}/a/resolve/1/x.json`)).toBe(true);
    expect(isModelUrl("https://model.autonomi.local:8443/a/x.json")).toBe(
      false
    );
    expect(isModelUrl("http://model.autonomi.local/a/x.json")).toBe(false);
    expect(isModelUrl(`${MODEL_ORIGIN}/a/../../x.json`)).toBe(false);
  });
});

describe("the model the chat answers with", () => {
  it("is the one the user chose, else the first installed, none preferred by name", () => {
    const models = [
      { installedAt: 30, manifest: QWEN_3B },
      { installedAt: 10, manifest: OTHER },
      { installedAt: 20, manifest: QWEN_15B },
    ];

    expect(chooseModel(models, "qwen2.5-1.5b-instruct")?.manifest).toBe(
      QWEN_15B
    );
    expect(chooseModel(models)?.manifest).toBe(OTHER);
    expect(chooseModel(models, "removed-model")?.manifest).toBe(OTHER);
    expect(chooseModel(installed(QWEN_15B, OTHER))?.manifest).toBe(QWEN_15B);
    expect(chooseModel(installed())).toBeUndefined();
  });

  it.each([
    ["Qwen3-1.7B-q4f16_1-MLC", true],
    ["Qwen3-4B-q4f16_1-MLC", true],
    ["qwen3-custom-q4f16_1-MLC", true],
    ["Qwen2.5-3B-Instruct-q4f16_1-MLC", false],
    ["Llama-3.2-3B-Instruct-q4f16_1-MLC", false],
    ["Not-Qwen3-q4f16_1-MLC", false],
  ])("has %s's thinking turned off: %s", (modelId, off) => {
    expect(thinkingOff(modelId)).toBe(off);
  });

  it("has thinking turned off the way web-llm 0.2.85 takes it", () => {
    expect(webLlmCode).toContain(
      "enable_thinking: (_a = request.extra_body) === null || _a === void 0 ? void 0 : _a.enable_thinking,"
    );
    expect(webLlmCode).toContain(
      String.raw`const emptyThinkingBlockStr = "<think>\n\n</think>\n\n";`
    );
  });

  it("is told to the worker with every installed model and the chosen one's files", () => {
    const model = workerModelFor(
      installed(QWEN_15B, QWEN_3B),
      "qwen2.5-3b-instruct"
    );

    expect(model?.modelId).toBe("Qwen2.5-3B-Instruct-q4f16_1-MLC");
    expect(
      model?.appConfig.model_list.map(({ model_id: id }) => id)
    ).toStrictEqual([
      "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
      "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    ]);
    expect(model?.files).toStrictEqual([
      {
        bucket: "webllm/config",
        url: `${modelBaseUrl(QWEN_3B)}mlc-chat-config.json`,
      },
      {
        bucket: "webllm/model",
        url: `${modelBaseUrl(QWEN_3B)}tensor-cache.json`,
      },
      {
        bucket: "webllm/model",
        url: `${modelBaseUrl(QWEN_3B)}params_shard_0.bin`,
      },
      {
        bucket: "webllm/wasm",
        url: `${modelBaseUrl(QWEN_3B)}lib/model-webgpu.wasm`,
      },
    ]);
    expect(isLocalWorkerModel(model)).toBe(true);
    expect(workerModelFor([])).toBeUndefined();
  });

  it("is refused by the worker with a file outside web-llm's buckets or the OS's URLs", () => {
    const model = workerModelFor(installed(QWEN_3B));

    expect(model).toBeDefined();
    expect(
      isLocalWorkerModel({
        ...model,
        files: [{ bucket: "other", url: `${modelBaseUrl(QWEN_3B)}x` }],
      })
    ).toBe(false);
    expect(
      isLocalWorkerModel({
        ...model,
        files: [{ bucket: "webllm/model", url: "https://example.com/x" }],
      })
    ).toBe(false);
    expect(isLocalWorkerModel({ ...model, modelId: "Not-Listed" })).toBe(false);
  });
});
