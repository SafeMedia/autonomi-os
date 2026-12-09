import type * as ModelStore from "utils/apps/modelStore";
import { type InstalledModel } from "utils/apps/modelStore";
import type * as PackStore from "utils/apps/packStore";
import { readStorageOverview } from "utils/apps/storageOverview";


const mockStores = {
  apps: jest.fn<Promise<unknown[]>, []>(),
  models: jest.fn<Promise<InstalledModel[]>, []>(),
  packs: jest.fn<Promise<number>, []>(),
};

jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  installedPacksSize: () => mockStores.packs(),
  listInstalledApps: () =>
    mockStores.apps() as ReturnType<typeof PackStore.listInstalledApps>,
}));
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  modelRecords: {
    delete: jest.fn(),
    get: jest.fn(),
    list: () => mockStores.models(),
    put: jest.fn(),
  },
}));

const hex = (character: string): string => character.repeat(64);

const recordOf = (name: string, done: number): InstalledModel => {
  const files = [
    {
      address: hex("a"),
      path: "mlc-chat-config.json",
      sha256: hex("1"),
      size: 100,
    },
    {
      address: hex("b"),
      path: "tensor-cache.json",
      sha256: hex("2"),
      size: 50,
    },
    {
      address: hex("c"),
      path: "lib/model-webgpu.wasm",
      role: "model_lib" as const,
      sha256: hex("3"),
      size: 25,
    },
  ];

  return {
    done: files.slice(0, done).map(({ path }) => path),
    id: name.toLowerCase(),
    ...(done === files.length && { installedAt: 2 }),
    kind: "model",
    manifest: {
      engine: {
        contextWindow: 4096,
        lowResource: true,
        modelId: `${name}-q4f16_1-MLC`,
        type: "web-llm",
        vramMB: 100,
        webLlm: "0.2.85",
      },
      files,
      id: name.toLowerCase(),
      kind: "model",
      licence: "Apache-2.0",
      name,
      publisher: "Tests",
      signature: {
        algorithm: "ed25519",
        publicKey: Buffer.alloc(32, 1).toString("base64url"),
        signature: Buffer.alloc(64, 2).toString("base64url"),
      },
      totalBytes: 175,
      version: "1",
    },
    publisherKey: Buffer.alloc(32, 1).toString("base64url"),
    startedAt: 1,
    updatedAt: 2,
  };
};

const estimating = (estimate?: () => Promise<StorageEstimate>): void => {
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    value: estimate ? { estimate } : undefined,
  });
};

describe("what the OS keeps in this browser", () => {
  beforeEach(() => {
    mockStores.apps.mockResolvedValue([{}, {}, {}]);
    mockStores.packs.mockResolvedValue(4096);
    mockStores.models.mockResolvedValue([
      recordOf("Big", 3),
      recordOf("Small", 1),
    ]);
    estimating(() => Promise.resolve({ quota: 10_000, usage: 2500 }));
  });

  afterAll(() => estimating());

  it("is the apps and the models side by side, and what the browser says", async () => {
    await expect(readStorageOverview()).resolves.toStrictEqual({
      apps: { bytes: 4096, count: 3 },
      browser: { quota: 10_000, usage: 2500 },
      models: {
        bytes: 275,
        list: [
          { bytes: 175, installed: true, name: "Big" },
          { bytes: 100, installed: false, name: "Small" },
        ],
      },
    });
  });

  it("leaves out each part that cannot be read", async () => {
    mockStores.packs.mockRejectedValue(new Error("IndexedDB is not available"));
    mockStores.models.mockRejectedValue(
      new Error("IndexedDB is not available")
    );
    estimating();

    await expect(readStorageOverview()).resolves.toStrictEqual({});
  });

  it("leaves out what the browser says when it says nothing usable", async () => {
    estimating(() => Promise.resolve({ quota: 0, usage: 10 }));

    const overview = await readStorageOverview();

    expect(overview.browser).toBeUndefined();
    expect(overview.apps).toStrictEqual({ bytes: 4096, count: 3 });
  });
});
