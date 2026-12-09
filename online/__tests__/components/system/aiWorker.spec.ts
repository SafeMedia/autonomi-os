import type * as WebLlm from "@mlc-ai/web-llm";
import type * as WallpaperModule from "components/system/Desktop/Wallpapers/StableDiffusion";
import {
  type WorkerMessage,
  type WorkerResponse,
} from "components/system/Taskbar/AI/types";
import {
  isLocalAppConfig,
  MODEL_ORIGIN,
  type WorkerModel,
  workerModelFor,
} from "utils/apps/modelConfig";
import { type ModelManifest } from "utils/apps/modelPack";


type Created = { config: undefined | WebLlm.MLCEngineConfig; modelId: string };
type FakeEngine = {
  chat: {
    completions: {
      create: (
        request: WebLlm.ChatCompletionRequest
      ) => Promise<Iterable<unknown>>;
    };
  };
  interruptGenerate: () => void;
  unload: jest.Mock;
};

const mockCreated: Created[] = [];
const mockEngines: FakeEngine[] = [];
const mockRequests: WebLlm.ChatCompletionRequest[] = [];

const mockAnswer = function* mockAnswer(): Generator {
  yield { choices: [{ delta: { content: "Hello" } }] };
};

jest.mock<Partial<typeof WebLlm>>("@mlc-ai/web-llm", () => ({
  CreateMLCEngine: ((modelId: string, config?: WebLlm.MLCEngineConfig) => {
    if (modelId === "Broken-q4f16_1-MLC") {
      return Promise.reject(
        Object.assign(
          new Error(
            "WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 48 31 20 73 @+0"
          ),
          { name: "CompileError" }
        )
      );
    }

    const engine: FakeEngine = {
      chat: {
        completions: {
          create: (request) => {
            mockRequests.push(request);

            return Promise.resolve(mockAnswer());
          },
        },
      },
      interruptGenerate: jest.fn(),
      unload: jest.fn(() => Promise.resolve()),
    };

    mockCreated.push({ config, modelId });
    mockEngines.push(engine);

    return Promise.resolve(engine);
  }) as unknown as typeof WebLlm.CreateMLCEngine,
}));
jest.mock<Partial<typeof WallpaperModule>>(
  "components/system/Desktop/Wallpapers/StableDiffusion",
  () => ({ libs: [], runStableDiffusion: jest.fn() })
);

const posted: WorkerResponse[] = [];
const kept = new Set<string>();
const prompt = { id: 0 };

const hex = (character: string): string => character.repeat(64);

const manifestOf = (
  id: string,
  modelId: string
): Pick<ModelManifest, "engine" | "files" | "id" | "version"> => ({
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
      size: 9,
    },
    { address: hex("b"), path: "tensor-cache.json", sha256: hex("2"), size: 9 },
    {
      address: hex("c"),
      path: "params_shard_0.bin",
      sha256: hex("3"),
      size: 9,
    },
    {
      address: hex("d"),
      path: "lib/model-webgpu.wasm",
      role: "model_lib",
      sha256: hex("4"),
      size: 9,
    },
  ],
  id,
  version: "1",
});

const modelOf = (id: string, modelId: string, keep = true): WorkerModel => {
  const model = workerModelFor([{ manifest: manifestOf(id, modelId) }]);

  if (!model) throw new Error("no model");

  if (keep) {
    model.files.forEach(({ bucket, url }) => kept.add(`${bucket} ${url}`));
  }

  return model;
};

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const ask = async (model: WorkerModel): Promise<WorkerResponse[]> => {
  prompt.id += 1;

  const { id } = prompt;
  const message: WorkerMessage = {
    id,
    messages: [{ content: "Hi", role: "user" }],
    model,
    style: "balanced",
  };

  posted.length = 0;
  globalThis.dispatchEvent(new MessageEvent("message", { data: message }));

  for (
    let round = 0;
    round < 50 && !posted.some((response) => "done" in response);
    round += 1
  ) {
    // eslint-disable-next-line no-await-in-loop
    await tick();
  }

  return [...posted];
};

describe("the taskbar AI's worker", () => {
  beforeAll(async () => {
    Object.defineProperty(globalThis, "postMessage", {
      configurable: true,
      value: (response: WorkerResponse) => posted.push(response),
      writable: true,
    });
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: {
        open: (bucket: string) =>
          Promise.resolve({
            match: (url: string) =>
              Promise.resolve(kept.has(`${bucket} ${url}`) ? {} : undefined),
          }),
      },
      writable: true,
    });
    jest.spyOn(console, "error").mockReturnValue();
    await import("components/system/Taskbar/AI/ai.worker");
  });

  it("answers with the installed model, given only the OS's own URLs", async () => {
    const model = modelOf(
      "qwen2.5-3b-instruct",
      "Qwen2.5-3B-Instruct-q4f16_1-MLC"
    );
    const answer = await ask(model);

    expect(mockCreated).toHaveLength(1);
    expect(mockCreated[0].modelId).toBe("Qwen2.5-3B-Instruct-q4f16_1-MLC");
    expect(mockCreated[0].config?.appConfig).toStrictEqual(model.appConfig);
    expect(isLocalAppConfig(mockCreated[0].config?.appConfig)).toBe(true);
    expect(answer).toStrictEqual([
      { id: prompt.id, text: "Hello" },
      { done: true, id: prompt.id },
    ]);
  });

  it("asks web-llm for no prebuilt model and no URL off the OS's host", () => {
    const urls = (mockCreated[0].config?.appConfig?.model_list ?? []).flatMap(
      ({ model, model_lib: modelLib }) => [model, modelLib]
    );

    expect(urls.length).toBeGreaterThan(0);
    expect(
      urls.filter((url) => !url.startsWith(`${MODEL_ORIGIN}/`))
    ).toStrictEqual([]);
  });

  it("answers again with the same engine", async () => {
    await ask(
      modelOf("qwen2.5-3b-instruct", "Qwen2.5-3B-Instruct-q4f16_1-MLC")
    );

    expect(mockCreated).toHaveLength(1);
  });

  it("makes another engine for another model, letting the first go", async () => {
    await ask(
      modelOf("qwen2.5-1.5b-instruct", "Qwen2.5-1.5B-Instruct-q4f16_1-MLC")
    );

    expect(mockCreated.map(({ modelId }) => modelId)).toStrictEqual([
      "Qwen2.5-3B-Instruct-q4f16_1-MLC",
      "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    ]);
    expect(mockEngines[0].unload).toHaveBeenCalledTimes(1);
  });

  it("says the model is missing, and loads nothing, when a file of it is not kept", async () => {
    const model = modelOf("gone-model", "Gone-q4f16_1-MLC", false);

    model.files
      .filter(({ url }) => !url.endsWith("params_shard_0.bin"))
      .forEach(({ bucket, url }) => kept.add(`${bucket} ${url}`));

    const answer = await ask(model);

    expect(answer).toStrictEqual([
      { done: true, error: "missing", id: prompt.id },
    ]);
    expect(mockCreated).toHaveLength(2);
  });

  it("says why a model could not start, in the chat's words and in full in the console", async () => {
    const said = jest.spyOn(console, "info").mockReturnValue();
    const answer = await ask(modelOf("broken-model", "Broken-q4f16_1-MLC"));

    expect(answer).toStrictEqual([
      {
        done: true,
        error: "start",
        id: prompt.id,
        reason:
          "CompileError: WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 48 31 20 73 @+0",
      },
    ]);
    expect(said).toHaveBeenCalledWith(
      "Ant's model Broken-q4f16_1-MLC could not start:",
      expect.objectContaining({ name: "CompileError" })
    );
    said.mockRestore();
  });

  it("refuses a model from the web", async () => {
    const model = modelOf(
      "qwen2.5-3b-instruct",
      "Qwen2.5-3B-Instruct-q4f16_1-MLC"
    );
    const fromTheWeb: WorkerModel = {
      ...model,
      appConfig: {
        ...model.appConfig,
        model_list: [
          {
            ...model.appConfig.model_list[0],
            model:
              "https://huggingface.co/mlc-ai/Qwen2.5-3B-Instruct-q4f16_1-MLC",
          },
        ],
      },
    };

    const answer = await ask(fromTheWeb);

    expect(answer).toStrictEqual([
      {
        done: true,
        error: "failed",
        id: prompt.id,
        reason: "Only a model installed from the App Store can answer",
      },
    ]);
    expect(mockCreated).toHaveLength(2);
  });

  it("asks a Qwen3 model to answer without thinking first, and no other model", async () => {
    mockRequests.length = 0;

    const qwen3 = await ask(modelOf("qwen3-1.7b", "Qwen3-1.7B-q4f16_1-MLC"));
    const qwen25 = await ask(
      modelOf("qwen2.5-1.5b-instruct", "Qwen2.5-1.5B-Instruct-q4f16_1-MLC")
    );

    expect(
      mockRequests.map(({ extra_body: extraBody }) => extraBody)
    ).toStrictEqual([{ enable_thinking: false }, undefined]);
    expect([qwen3[0], qwen25[0]]).toStrictEqual([
      { id: prompt.id - 1, text: "Hello" },
      { id: prompt.id, text: "Hello" },
    ]);
  });
});
