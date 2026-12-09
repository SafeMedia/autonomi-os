/**
 * @jest-environment node
 */
import { generateKeyPairSync, type KeyObject, sign } from "crypto";
import {
  loadModelCatalog,
  MODELS_INDEX_URL,
  parseModelIndex,
} from "components/apps/AppStore/catalogSource";
import {
  cannotRunModel,
  checkModelFitness,
  fitnessText,
  installProgressText,
  type ModelFitness,
  pausedText,
  roomText,
  timeLeftText,
} from "components/apps/AppStore/modelText";
import { type ModelManifest } from "utils/apps/modelPack";
import { canonicalJson } from "utils/apps/signature";


type TestKey = { privateKey: KeyObject; publicKey: string };

const makeKey = (): TestKey => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");

  return {
    privateKey,
    publicKey: publicKey.export({ format: "jwk" }).x as string,
  };
};

const KEY = makeKey();
const OTHER_KEY = makeKey();

const hex = (character: string): string => character.repeat(64);

const manifestOf = (id: string, key: TestKey = KEY): ModelManifest => {
  const unsigned = {
    engine: {
      contextWindow: 4096,
      lowResource: true,
      modelId: `${id}-q4f16_1-MLC`,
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
        path: "lib/model-webgpu.wasm",
        role: "model_lib",
        sha256: hex("3"),
        size: 10,
      },
    ],
    id,
    kind: "model",
    licence: "Apache-2.0",
    name: `Model ${id}`,
    publisher: "Autonomi OS",
    totalBytes: 30,
    version: "1",
  };

  return {
    ...unsigned,
    signature: {
      algorithm: "ed25519",
      publicKey: key.publicKey,
      signature: sign(
        undefined,
        Buffer.from(canonicalJson(unsigned)),
        key.privateKey
      ).toString("base64url"),
    },
  } as ModelManifest;
};

const serving =
  (files: Record<string, unknown>) =>
  (url: string): Promise<Response> =>
    Promise.resolve(
      Object.hasOwn(files, url)
        ? Response.json(files[url])
        : new Response("", { status: 404 })
    );

describe("the models the OS lists", () => {
  it("are read from the index, each verified with the key it lists", async () => {
    const catalog = await loadModelCatalog(
      serving({
        "/packs/models/model-a.json": manifestOf("model-a"),
        "/packs/models/model-b.json": manifestOf("model-b"),
        [MODELS_INDEX_URL]: [
          { id: "model-a", publicKey: KEY.publicKey },
          { id: "model-b", publicKey: KEY.publicKey },
        ],
      })
    );

    expect(catalog.failed).toBe(false);
    expect(catalog.models.map(({ manifest }) => manifest.id)).toStrictEqual([
      "model-a",
      "model-b",
    ]);
    expect(catalog.models[0].publisherKey).toBe(KEY.publicKey);
  });

  it("leave out a model signed with another key, or holding another model, or missing", async () => {
    const said = jest.spyOn(console, "info").mockReturnValue();
    const catalog = await loadModelCatalog(
      serving({
        "/packs/models/model-a.json": manifestOf("model-a", OTHER_KEY),
        "/packs/models/model-b.json": manifestOf("model-a"),
        "/packs/models/model-d.json": manifestOf("model-d"),
        [MODELS_INDEX_URL]: [
          { id: "model-a", publicKey: KEY.publicKey },
          { id: "model-b", publicKey: KEY.publicKey },
          { id: "model-c", publicKey: KEY.publicKey },
          { id: "model-d", publicKey: KEY.publicKey },
        ],
      })
    );

    expect(catalog.models.map(({ manifest }) => manifest.id)).toStrictEqual([
      "model-d",
    ]);
    expect(catalog.leftOut).toBe(3);
    expect(
      said.mock.calls.map(([line]) => String(line)).toSorted()
    ).toStrictEqual([
      "App Store: the model model-a is left out: the model pack is signed with a different key than the one the catalog lists",
      'App Store: the model model-b is left out: it holds the model "model-a"',
      "App Store: the model model-c is left out: HTTP 404",
    ]);
    said.mockRestore();
  });

  it("leave out the index's entries that are not an id and a key, and say so", async () => {
    const said = jest.spyOn(console, "info").mockReturnValue();
    const catalog = await loadModelCatalog(
      serving({
        "/packs/models/model-a.json": manifestOf("model-a"),
        [MODELS_INDEX_URL]: [
          { id: "model-a", publicKey: KEY.publicKey },
          { id: "Model B", publicKey: KEY.publicKey },
          { id: "model-a", publicKey: KEY.publicKey },
        ],
      })
    );

    expect(catalog.models).toHaveLength(1);
    expect(catalog.leftOut).toBe(2);
    expect(said).toHaveBeenCalledWith(
      "App Store: 2 entries of the list of models left out: each must be a model id and a publisher key, the id once"
    );
    said.mockRestore();
  });

  it("are none in a build without models, and a list that cannot be read says so", async () => {
    const said = jest.spyOn(console, "info").mockReturnValue();

    await expect(loadModelCatalog(serving({}))).resolves.toStrictEqual({
      failed: false,
      leftOut: 0,
      models: [],
    });
    await expect(
      loadModelCatalog(() =>
        Promise.resolve(new Response("{not json", { status: 200 }))
      )
    ).resolves.toStrictEqual({ failed: true, leftOut: 0, models: [] });
    await expect(
      loadModelCatalog(() => Promise.reject(new Error("offline")))
    ).resolves.toStrictEqual({ failed: true, leftOut: 0, models: [] });
    expect(said).toHaveBeenLastCalledWith(
      "App Store: the list of models (/packs/models/index.json) could not be read: offline"
    );
    said.mockRestore();
  });

  it("are listed by an index whose entries are an id and a key, each id once", () => {
    expect(
      parseModelIndex([
        { id: "model-a", publicKey: KEY.publicKey },
        { id: "model-a", publicKey: OTHER_KEY.publicKey },
        { id: "Model B", publicKey: KEY.publicKey },
        { id: "model-c", publicKey: "pk_test" },
        "model-d",
      ])
    ).toStrictEqual([{ id: "model-a", publicKey: KEY.publicKey }]);
    expect(parseModelIndex({ models: [] })).toStrictEqual([]);
  });
});

describe("what a browser offers a model", () => {
  const { engine } = manifestOf("model-a");

  it("is WebGPU and its largest buffer, when an adapter is given", async () => {
    const fitness = await checkModelFitness({
      gpu: {
        requestAdapter: () =>
          Promise.resolve({
            features: new Set(["shader-f16"]),
            limits: {
              maxBufferSize: 2 ** 30,
              maxStorageBufferBindingSize: 2 ** 31,
            },
          }),
      },
      userAgent: "Mozilla/5.0 (Macintosh)",
    });

    expect(fitness).toStrictEqual({
      kind: "webgpu",
      maxBufferSize: 2 ** 31,
      phone: false,
      shaderF16: true,
    });
    expect(fitnessText(fitness, { engine })).toBe(
      "This browser has WebGPU (largest buffer 2 GB). The model needs 2.4 GB of graphics memory, which browsers do not tell: it runs if the graphics card has that much."
    );
  });

  it.each<[string, Parameters<typeof checkModelFitness>[0]]>([
    ["no WebGPU", { userAgent: "Mozilla/5.0 (Macintosh)" }],
    [
      "no adapter",
      // eslint-disable-next-line unicorn/no-null -- WebGPU's own answer
      { gpu: { requestAdapter: () => Promise.resolve(null) } },
    ],
    [
      "an adapter that fails",
      { gpu: { requestAdapter: () => Promise.reject(new Error("blocked")) } },
    ],
  ])("is not enough with %s", async (_label, nav) => {
    const fitness = await checkModelFitness(nav);

    expect(fitness.kind).toBe("no-webgpu");
    expect(fitnessText(fitness, { engine })).toBe(
      "Not for this browser: it has no WebGPU, which the model needs to run."
    );
  });

  it("is not for this browser when a limit web-llm needs is short, and says where to look", async () => {
    const adapter = {
      features: new Set(["shader-f16"]),
      limits: {
        maxBufferSize: 2 ** 30,
        maxStorageBufferBindingSize: 2 ** 30,
        maxStorageBuffersPerShaderStage: 9,
      },
    };
    const short = (userAgent: string): Promise<ModelFitness> =>
      checkModelFitness({
        gpu: { requestAdapter: () => Promise.resolve(adapter) },
        userAgent,
      });
    const safari = await short(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
    );

    expect(safari).toStrictEqual({
      kind: "webgpu",
      maxBufferSize: 2 ** 30,
      otherBrowser: true,
      phone: false,
      shaderF16: true,
      shortfalls: [
        { has: 9, limit: "maxStorageBuffersPerShaderStage", needs: 10 },
      ],
    });
    expect(fitnessText(safari, { engine })).toBe(
      "Not for this browser: its graphics allow 9 storage buffers per shader, and the model needs 10. Chrome or Edge may allow more on this computer."
    );
    expect(cannotRunModel(safari)).toBe(true);
    expect(
      fitnessText(
        await short(
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
        ),
        { engine }
      )
    ).toBe(
      "Not for this browser: its graphics allow 9 storage buffers per shader, and the model needs 10."
    );
  });

  it("says what a phone may run, and names missing 16-bit shaders", () => {
    const phone: ModelFitness = {
      kind: "webgpu",
      phone: true,
      shaderF16: false,
    };

    expect(fitnessText(phone, { engine })).toBe(
      "This browser has WebGPU. The model needs 2.4 GB of graphics memory, which browsers do not tell: it runs if the graphics card has that much. Its graphics adapter offers no 16-bit shaders (shader-f16), which this model uses: it will probably not run here. On a phone it may run if the phone has the memory."
    );
    expect(
      fitnessText(phone, { engine: { ...engine, lowResource: false } })
    ).toContain("It is too large for a phone.");
    expect(
      fitnessText({ kind: "no-webgpu", phone: true }, { engine })
    ).toContain("Few phone browsers have it yet.");
  });

  it("is a phone by its browser's word, or its user agent", async () => {
    const noGpu = { gpu: undefined };

    await expect(
      checkModelFitness({ ...noGpu, userAgentData: { mobile: true } })
    ).resolves.toMatchObject({ phone: true });
    await expect(
      checkModelFitness({
        ...noGpu,
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      })
    ).resolves.toMatchObject({ phone: true });
  });
});

describe("what the Models section says of an install", () => {
  it("is the file, the bytes, the rate and the time left", () => {
    expect(
      installProgressText({
        bytesDone: 740 * 1024 * 1024,
        connecting: false,
        file: "params_shard_13.bin",
        fileCount: 38,
        fileIndex: 14,
        rate: 2.8 * 1024 * 1024,
        secondsLeft: 420,
        totalBytes: 1.5 * 1024 ** 3,
      })
    ).toBe(
      "Installing… file 14 of 38 · 740 MB of 1.5 GB · 2.8 MB/s · about 7 minutes left"
    );
    expect(
      installProgressText({
        bytesDone: 0,
        connecting: true,
        file: "mlc-chat-config.json",
        fileCount: 38,
        fileIndex: 1,
        rate: 0,
        totalBytes: 1.5 * 1024 ** 3,
      })
    ).toBe(
      "Installing… file 1 of 38 · 0 bytes of 1.5 GB · finding the file on the Autonomi network"
    );
  });

  it.each([
    [30, "less than a minute left"],
    [61, "about 1 minute left"],
    [3600, "about 1 hour left"],
    [3900, "about 1 hour 5 minutes left"],
    [7380, "about 2 hours 3 minutes left"],
  ])("says %d seconds as %p", (seconds, text) => {
    expect(timeLeftText(seconds)).toBe(text);
  });

  it("says what a paused install keeps, and when the browser may lack room", () => {
    const plain = Array.from({ length: 30 }, (_, at) => ({
      address: hex("a"),
      path: `params_shard_${at}.bin`,
      sha256: hex("1"),
      size: 10,
    }));
    const part = {
      address: hex("b"),
      kind: "archive" as const,
      members: Array.from({ length: 8 }, (_, at) => ({
        path: `member_${at}.bin`,
        sha256: hex("2"),
        size: 10,
      })),
      path: "parts/part-1.zip",
      sha256: hex("3"),
      size: 100,
    };

    expect(
      pausedText(
        14,
        { files: [...plain, part], totalBytes: 1.5 * 1024 ** 3 },
        740 * 1024 * 1024
      )
    ).toBe("Paused: 14 of 38 files, 740 MB of 1.5 GB kept");
    expect(roomText(2 * 1024 ** 3, 1024 ** 3)).toBe(
      "This browser may not have room: it needs 2 GB more, and says 1 GB is left."
    );
    expect(roomText(1024, 1024 ** 3)).toBeUndefined();
    expect(roomText(1024, undefined)).toBeUndefined();
  });
});
