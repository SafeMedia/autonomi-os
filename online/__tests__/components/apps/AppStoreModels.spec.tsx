import { generateKeyPairSync, sign, webcrypto } from "crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { resetModelCatalog } from "components/apps/AppStore/catalogSource";
import ModelList from "components/apps/AppStore/ModelList";
import {
  ANOTHER_INSTALL_TEXT,
  ASK_ANT_MODEL_LABEL,
  ASK_ANT_MODEL_QUESTION,
  leftOutText,
  MODELS_NOTE,
  NO_MODELS_TEXT,
  USE_MODEL_LABEL,
} from "components/apps/AppStore/modelText";
import defaultTheme from "styles/defaultTheme";
import type * as ModelInstall from "utils/apps/modelInstall";
import { type ModelInstallSnapshot } from "utils/apps/modelInstall";
import { type ModelManifest } from "utils/apps/modelPack";
import type * as ModelStore from "utils/apps/modelStore";
import {
  type InstalledModel,
  MODELS_CHANGED_EVENT,
} from "utils/apps/modelStore";
import { canonicalJson, keyFingerprint } from "utils/apps/signature";
import type * as AskAntModule from "utils/assistant/askAnt";
import {
  getSettings,
  loadSettings,
  resetSettings,
  setSetting,
} from "utils/settings";


type FakeInstaller = Pick<
  ModelInstall.ModelInstaller,
  | "cancel"
  | "getSnapshot"
  | "install"
  | "missingFiles"
  | "pause"
  | "readLicence"
  | "remove"
  | "subscribe"
>;

const mockListeners = new Set<() => void>();
const mockState: { records: InstalledModel[]; snapshot: ModelInstallSnapshot } =
  {
    records: [],
    snapshot: {},
  };
const mockInstaller: { [K in keyof FakeInstaller]: jest.Mock } = {
  cancel: jest.fn(() => Promise.resolve(1234)),
  getSnapshot: jest.fn(() => mockState.snapshot),
  install: jest.fn(() => Promise.resolve("installed")),
  missingFiles: jest.fn(() => Promise.resolve(0)),
  pause: jest.fn(),
  readLicence: jest.fn(() =>
    Promise.resolve("Apache License\nVersion 2.0, January 2004")
  ),
  remove: jest.fn(() => Promise.resolve(5678)),
  subscribe: jest.fn((listener: () => void) => {
    mockListeners.add(listener);

    return () => mockListeners.delete(listener);
  }),
};

const mockAskAnt = jest.fn();

jest.mock<Partial<typeof AskAntModule>>("utils/assistant/askAnt", () => ({
  askAnt: (...args: Parameters<typeof AskAntModule.askAnt>) => {
    mockAskAnt(...args);
  },
}));
jest.mock<Partial<typeof ModelInstall>>("utils/apps/modelInstall", () => ({
  ...jest.requireActual<typeof ModelInstall>("utils/apps/modelInstall"),
  modelInstaller: () => mockInstaller,
}));
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  modelRecords: {
    delete: jest.fn(),
    get: jest.fn(),
    list: () => Promise.resolve([...mockState.records]),
    put: jest.fn(),
  },
}));

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const KEY = publicKey.export({ format: "jwk" }).x as string;
const MB = 1024 * 1024;

const hex = (character: string): string => character.repeat(64);

const manifestOf = (id: string, name: string): ModelManifest => {
  const files = [
    {
      address: hex("a"),
      path: "mlc-chat-config.json",
      sha256: hex("1"),
      size: 2048,
    },
    {
      address: hex("b"),
      path: "tensor-cache.json",
      sha256: hex("2"),
      size: 4096,
    },
    {
      address: hex("c"),
      path: "tokenizer.json",
      sha256: hex("3"),
      size: 7 * MB,
    },
    {
      address: hex("d"),
      path: "params_shard_0.bin",
      sha256: hex("4"),
      size: 750 * MB,
    },
    {
      address: hex("9"),
      path: "params_shard_1.bin",
      sha256: hex("7"),
      size: 750 * MB,
    },
    {
      address: hex("e"),
      path: "lib/model-webgpu.wasm",
      role: "model_lib" as const,
      sha256: hex("5"),
      size: 5 * MB,
    },
    { address: hex("f"), path: "LICENSE", sha256: hex("6"), size: 11_343 },
  ];
  const unsigned = {
    description: "A language model for Ant.",
    engine: {
      contextWindow: 4096,
      lowResource: true,
      modelId: `${name.replaceAll(" ", "-")}-q4f16_1-MLC`,
      type: "web-llm" as const,
      vramMB: 2505,
      webLlm: "0.2.85",
    },
    files,
    id,
    kind: "model" as const,
    licence: "Apache-2.0",
    licenceFile: "LICENSE",
    name,
    publisher: "Autonomi OS",
    totalBytes: files.reduce((total, { size }) => total + size, 0),
    version: "1",
  };

  return {
    ...unsigned,
    signature: {
      algorithm: "ed25519",
      publicKey: KEY,
      signature: sign(
        undefined,
        Buffer.from(canonicalJson(unsigned)),
        privateKey
      ).toString("base64url"),
    },
  };
};

const BIG = manifestOf("qwen2.5-3b-instruct", "Qwen2.5 3B Instruct");
const SMALL = manifestOf("qwen2.5-1.5b-instruct", "Qwen2.5 1.5B Instruct");

const recordOf = (manifest: ModelManifest, done: number): InstalledModel => ({
  done: manifest.files.slice(0, done).map(({ path }) => path),
  id: manifest.id,
  ...(done === manifest.files.length && { installedAt: 2 }),
  kind: "model",
  manifest,
  publisherKey: KEY,
  startedAt: 1,
  updatedAt: 2,
});

const served: { index: unknown } = { index: [] };

const fakeFetch = jest.fn((url: string) => {
  const files: Record<string, unknown> = {
    "/packs/models/index.json": served.index,
    [`/packs/models/${BIG.id}.json`]: BIG,
    [`/packs/models/${SMALL.id}.json`]: SMALL,
  };

  return Promise.resolve(
    Object.hasOwn(files, url)
      ? ({
          json: () => Promise.resolve(files[url]),
          ok: true,
          status: 200,
        } as Response)
      : ({ ok: false, status: 404 } as Response)
  );
});

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 8; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (refreshKey = 0): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <ModelList refreshKey={refreshKey} />
      </ThemeProvider>
    )
  );
  await settle();
};

const indexReads = (): number =>
  fakeFetch.mock.calls.filter(([url]) => url === "/packs/models/index.json")
    .length;

const close = (): void => {
  act(() => root.unmount());
  container.remove();
};

const emit = async (snapshot: ModelInstallSnapshot): Promise<void> => {
  mockState.snapshot = snapshot;
  await act(async () => {
    mockListeners.forEach((listener) => listener());
    await Promise.resolve();
  });
};

const card = (name: string): HTMLElement => {
  const found = [...container.querySelectorAll<HTMLElement>("li.model")].find(
    (element) =>
      element.querySelector(".model-name")?.textContent?.startsWith(name)
  );

  if (!found) throw new Error(`no card for ${name}`);

  return found;
};

const buttonIn = (element: HTMLElement, label: string): HTMLButtonElement => {
  const found = [...element.querySelectorAll("button")].find(
    (candidate) =>
      candidate.textContent?.trim() === label ||
      candidate.getAttribute("aria-label") === label
  );

  if (!found) throw new Error(`no button ${label}`);

  return found;
};

const click = async (element: HTMLElement): Promise<void> => {
  act(() => element.click());
  await settle();
};

const statusOf = (name: string): string | undefined =>
  card(name).querySelector(".status")?.textContent ?? undefined;

const usedNames = (): string[] =>
  [...container.querySelectorAll<HTMLElement>("li.model")]
    .filter((element) => element.querySelector(".badge.used"))
    .map(
      (element) =>
        element.querySelector(".model-name")?.firstChild?.textContent ?? ""
    );

const hasButton = (element: HTMLElement, label: string): boolean =>
  [...element.querySelectorAll("button")].some(
    (button) => button.textContent?.trim() === label
  );

const notice = (): string | undefined =>
  container.querySelector(".model-notice")?.textContent?.replace(/×$/, "") ??
  undefined;

const withWebGpu = (): void => {
  Object.defineProperty(navigator, "gpu", {
    configurable: true,
    value: {
      requestAdapter: () =>
        Promise.resolve({
          features: new Set(["shader-f16"]),
          limits: { maxBufferSize: 4 * 1024 ** 3 },
        }),
    },
  });
};

describe("the App Store's Models section", () => {
  const subtleDescriptor = Object.getOwnPropertyDescriptor(
    globalThis.crypto,
    "subtle"
  );

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(globalThis.crypto, "subtle", {
      configurable: true,
      value: webcrypto.subtle,
    });
    window.fetch = fakeFetch as unknown as typeof fetch;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockInstaller.missingFiles.mockResolvedValue(0);
    mockState.records = [];
    mockState.snapshot = {};
    resetModelCatalog();
    served.index = [
      { id: BIG.id, publicKey: KEY },
      { id: SMALL.id, publicKey: KEY },
    ];
    withWebGpu();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete (navigator as { gpu?: unknown }).gpu;
    delete (navigator as { storage?: unknown }).storage;
    resetSettings();
  });

  afterAll(() => {
    if (subtleDescriptor) {
      Object.defineProperty(globalThis.crypto, "subtle", subtleDescriptor);
    } else {
      delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
  });

  it("lists each model the OS lists as a card", async () => {
    await render();

    expect(container.querySelector(".models-group h3")?.textContent).toBe(
      "Models (2)"
    );
    expect(container.querySelector(".models-group .hint")?.textContent).toBe(
      MODELS_NOTE
    );
    expect(
      [...container.querySelectorAll(".model-name")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual(["Qwen2.5 3B Instruct", "Qwen2.5 1.5B Instruct"]);
    expect(
      card("Qwen2.5 3B Instruct").querySelector(".publisher")?.textContent
    ).toBe(`Autonomi OS · key ${keyFingerprint(KEY)}`);
    expect(
      card("Qwen2.5 3B Instruct").querySelector(".facts")?.textContent
    ).toBe(
      "Version 1 · 1.5 GB download · needs 2.4 GB graphics memory · Licence: Apache-2.0 View licence"
    );
  });

  it("reads the OS's list of models once a page: opened again it asks nothing, after a model is installed or removed and at Refresh it reads it again", async () => {
    await render();

    const first = indexReads();

    close();
    await render();

    const again = indexReads();

    close();
    act(() => {
      window.dispatchEvent(new Event(MODELS_CHANGED_EVENT));
    });
    await render();

    const afterChange = indexReads();

    close();
    await render(1);

    expect([first, again, afterChange]).toStrictEqual([1, 1, 2]);
    expect(indexReads()).toBe(3);
  });

  it("offers no link to Ant while Ant is off, and offers it again once it is on", async () => {
    loadSettings({ antOn: false });
    await render();

    const off = hasButton(card(BIG.name), ASK_ANT_MODEL_LABEL);

    act(() => loadSettings({}));

    expect(off).toBe(false);
    expect(hasButton(card(BIG.name), ASK_ANT_MODEL_LABEL)).toBe(true);
  });

  it("shows the model an install has just kept every file of as installed, never paused, while its record read last lists one file fewer", async () => {
    mockState.records = [recordOf(BIG, BIG.files.length - 1)];
    await render();

    const paused = statusOf(BIG.name);

    await emit({ installed: BIG.id });

    expect(paused).toMatch(/^Paused: /);
    expect(statusOf(BIG.name)).toMatch(/^Installed · /);
  });

  it("asks Ant what a model does from a card, and nothing before the click", async () => {
    await render();

    const asked = mockAskAnt.mock.calls.length;

    await click(buttonIn(card(BIG.name), ASK_ANT_MODEL_LABEL));

    expect(asked).toBe(0);
    expect(mockAskAnt).toHaveBeenCalledWith(ASK_ANT_MODEL_QUESTION, {
      context: { app: "AppStore" },
    });
    expect(mockInstaller.install).not.toHaveBeenCalled();
  });

  it("says what this browser offers the model", async () => {
    await render();

    expect(
      card("Qwen2.5 3B Instruct").querySelector(".fitness")?.textContent
    ).toBe(
      "This browser has WebGPU (largest buffer 4 GB). The model needs 2.4 GB of graphics memory, which browsers do not tell: it runs if the graphics card has that much."
    );
  });

  it("offers no install in a browser without WebGPU, and says why", async () => {
    delete (navigator as { gpu?: unknown }).gpu;
    await render();

    const big = card("Qwen2.5 3B Instruct");

    expect(big.querySelector(".fitness.unfit")?.textContent).toBe(
      "Not for this browser: it has no WebGPU, which the model needs to run."
    );
    expect(buttonIn(big, "Install Qwen2.5 3B Instruct").disabled).toBe(true);
  });

  it("offers no install where a graphics limit is too low, and says why", async () => {
    Object.defineProperty(navigator, "gpu", {
      configurable: true,
      value: {
        requestAdapter: () =>
          Promise.resolve({
            features: new Set(["shader-f16"]),
            limits: {
              maxBufferSize: 4 * 1024 ** 3,
              maxStorageBuffersPerShaderStage: 9,
            },
          }),
      },
    });
    await render();

    const big = card("Qwen2.5 3B Instruct");

    expect(big.querySelector(".fitness.unfit")?.textContent).toMatch(
      /^Not for this browser: its graphics allow 9 storage buffers per shader, and the model needs 10\./
    );
    expect(buttonIn(big, "Install Qwen2.5 3B Instruct").disabled).toBe(true);
  });

  it("installs a model with Install, and says when it is done", async () => {
    await render();
    await click(
      buttonIn(card("Qwen2.5 3B Instruct"), "Install Qwen2.5 3B Instruct")
    );

    expect(mockInstaller.install).toHaveBeenCalledWith(
      expect.objectContaining({ publisherKey: KEY })
    );
    expect(
      (mockInstaller.install.mock.calls[0] as [{ manifest: ModelManifest }])[0]
        .manifest
    ).toStrictEqual(BIG);
    expect(notice()).toBe(
      "Qwen2.5 3B Instruct is installed. Ant answers with it now."
    );
  });

  it("shows an install's progress, with Pause and Cancel", async () => {
    await render();
    await emit({
      active: {
        cancelling: false,
        id: BIG.id,
        name: BIG.name,
        pausing: false,
        progress: {
          bytesDone: 740 * MB,
          connecting: false,
          file: "params_shard_0.bin",
          fileCount: 7,
          fileIndex: 4,
          rate: 2.8 * MB,
          secondsLeft: 420,
          totalBytes: BIG.totalBytes,
        },
      },
    });

    const big = card("Qwen2.5 3B Instruct");

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Installing… file 4 of 7 · 740 MB of 1.5 GB · 2.8 MB/s · about 7 minutes left"
    );
    expect(big.querySelector("progress")?.value).toBe(740 * MB);

    await click(buttonIn(big, "Pause"));

    expect(mockInstaller.pause).toHaveBeenCalledTimes(1);
    expect(buttonIn(big, "Cancel")).toBeDefined();
  });

  it("says which part downloads, then counts the files as the part's are kept", async () => {
    const downloading = {
      bytesDone: 740 * MB,
      connecting: false,
      file: "parts/part-1.zip",
      fileCount: 7,
      fileIndex: 1,
      part: { count: 2, index: 1 },
      rate: 2.8 * MB,
      secondsLeft: 420,
      totalBytes: BIG.totalBytes,
    };
    const active = {
      cancelling: false,
      id: BIG.id,
      name: BIG.name,
      pausing: true,
      progress: downloading,
    };

    await render();
    await emit({ active });

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Installing… part 1 of 2 · 740 MB of 1.5 GB · 2.8 MB/s · about 7 minutes left · pausing after this part"
    );

    const { part: _downloaded, ...storing } = downloading;

    await emit({
      active: {
        ...active,
        pausing: false,
        progress: { ...storing, fileIndex: 3 },
      },
    });

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Installing… file 3 of 7 · 740 MB of 1.5 GB · 2.8 MB/s · about 7 minutes left"
    );
  });

  it("says a refusal for room on one line, without the card's own warning about the room", async () => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { estimate: () => Promise.resolve({ quota: 1000, usage: 0 }) },
    });
    await render();

    const big = card("Qwen2.5 3B Instruct");
    const warnings = (): (null | string)[] =>
      [...big.querySelectorAll(".warning")].map(
        ({ textContent }) => textContent
      );
    const refusal =
      "This browser allows about 1000 bytes for the OS; the model needs 1.5 GB";

    expect(warnings()).toStrictEqual([
      "This browser may not have room: it needs 1.5 GB more, and says 1000 bytes is left.",
    ]);

    await emit({ failure: { id: BIG.id, message: refusal, room: true } });

    expect(warnings()).toStrictEqual([`Stopped: ${refusal}.`]);
  });

  it("installs one model at a time: the others' Install is off meanwhile", async () => {
    await render();
    await emit({
      active: {
        cancelling: false,
        id: BIG.id,
        name: BIG.name,
        pausing: true,
        progress: {
          bytesDone: 0,
          connecting: true,
          file: "mlc-chat-config.json",
          fileCount: 7,
          fileIndex: 1,
          rate: 0,
          totalBytes: BIG.totalBytes,
        },
      },
    });

    const other = buttonIn(
      card("Qwen2.5 1.5B Instruct"),
      "Install Qwen2.5 1.5B Instruct"
    );

    expect(other.disabled).toBe(true);
    expect(other.title).toBe(ANOTHER_INSTALL_TEXT);
    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Installing… file 1 of 7 · 0 bytes of 1.5 GB · finding the file on the Autonomi network · pausing after this file"
    );
    expect(buttonIn(card("Qwen2.5 3B Instruct"), "Pausing…").disabled).toBe(
      true
    );
  });

  it("asks before cancelling an install, then says what was removed", async () => {
    mockState.records = [recordOf(BIG, 3)];
    await render();

    const big = card("Qwen2.5 3B Instruct");

    await click(buttonIn(big, "Cancel"));

    expect(big.querySelector(".confirm p")?.textContent).toBe(
      "Cancel the install of Qwen2.5 3B Instruct? The 7 MB downloaded so far is removed."
    );
    expect(mockInstaller.cancel).not.toHaveBeenCalled();

    await click(buttonIn(big, "Cancel the install"));

    expect(mockInstaller.cancel).toHaveBeenCalledWith(BIG.id);
    expect(notice()).toBe(
      "The install of Qwen2.5 3B Instruct was cancelled: 1.2 KB removed."
    );
  });

  it("shows a paused install, what it keeps and the file it stopped on, with Resume", async () => {
    mockState.records = [recordOf(BIG, 3)];
    mockState.snapshot = {
      failure: {
        file: "params_shard_0.bin",
        id: BIG.id,
        message:
          "params_shard_0.bin could not be downloaded: Could not reach the Autonomi network",
      },
    };
    await render();

    const big = card("Qwen2.5 3B Instruct");

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Paused: 3 of 7 files, 7 MB of 1.5 GB kept"
    );
    expect(big.querySelector("[role=alert]")?.textContent).toBe(
      "Stopped: params_shard_0.bin could not be downloaded: Could not reach the Autonomi network."
    );

    await click(buttonIn(big, "Resume Qwen2.5 3B Instruct"));

    expect(mockInstaller.install).toHaveBeenCalledTimes(1);
  });

  it("shows the end of an install as installed at once, not as paused, while its record is read again", async () => {
    const { installedAt: _notYet, ...lastFileKept } = recordOf(
      BIG,
      BIG.files.length
    );

    mockState.records = [lastFileKept];
    await render();

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Installed · 1.5 GB in this browser"
    );
    expect(
      hasButton(card("Qwen2.5 3B Instruct"), "Resume Qwen2.5 3B Instruct")
    ).toBe(false);
  });

  it("shows an installed model with its size, and asks before removing it", async () => {
    mockState.records = [recordOf(BIG, BIG.files.length)];
    await render();

    const big = card("Qwen2.5 3B Instruct");

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Installed · 1.5 GB in this browser"
    );
    expect(container.textContent).toContain("Models in this browser: 1.5 GB");

    await click(buttonIn(big, "Remove Qwen2.5 3B Instruct"));

    expect(big.querySelector(".confirm p")?.textContent).toBe(
      "Remove Qwen2.5 3B Instruct? It frees 1.5 GB in this browser. Ant needs a model again to answer."
    );

    await click(
      buttonIn(big.querySelector(".confirm") as HTMLElement, "Remove")
    );

    expect(mockInstaller.remove).toHaveBeenCalledWith(BIG.id);
    expect(notice()).toBe("Qwen2.5 3B Instruct was removed: 5.5 KB freed.");
  });

  it("marks the model Ant answers with: the first installed, until Use this model chooses another, kept in the settings", async () => {
    mockState.records = [
      { ...recordOf(BIG, BIG.files.length), installedAt: 5 },
      { ...recordOf(SMALL, SMALL.files.length), installedAt: 3 },
    ];
    await render();

    const firstInstalled = usedNames();

    await click(
      buttonIn(
        card("Qwen2.5 3B Instruct"),
        `${USE_MODEL_LABEL}: Qwen2.5 3B Instruct`
      )
    );

    expect(firstInstalled).toStrictEqual(["Qwen2.5 1.5B Instruct"]);
    expect(usedNames()).toStrictEqual(["Qwen2.5 3B Instruct"]);
    expect(getSettings().antModel).toBe(BIG.id);
    expect(notice()).toBe("Ant answers with Qwen2.5 3B Instruct now.");
    expect([
      hasButton(card("Qwen2.5 3B Instruct"), USE_MODEL_LABEL),
      hasButton(card("Qwen2.5 1.5B Instruct"), USE_MODEL_LABEL),
    ]).toStrictEqual([false, true]);
  });

  it("offers Use this model on an installed model whose newer version is listed", async () => {
    mockState.records = [
      {
        ...recordOf({ ...BIG, version: "0" }, BIG.files.length),
        installedAt: 5,
      },
      { ...recordOf(SMALL, SMALL.files.length), installedAt: 3 },
    ];
    await render();

    await click(
      buttonIn(
        card("Qwen2.5 3B Instruct"),
        `${USE_MODEL_LABEL}: Qwen2.5 3B Instruct`
      )
    );

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "Version 0 is installed; 1 is available."
    );
    expect(usedNames()).toStrictEqual(["Qwen2.5 3B Instruct"]);
  });

  it("marks the model chosen before, the first installed once that one is gone, and no model not installed", async () => {
    mockState.records = [
      { ...recordOf(BIG, BIG.files.length), installedAt: 5 },
      { ...recordOf(SMALL, SMALL.files.length), installedAt: 3 },
    ];
    loadSettings({ antModel: BIG.id });
    await render();

    const chosen = usedNames();

    act(() => setSetting("antModel", "removed-model"));
    await settle();

    const gone = usedNames();

    act(() => setSetting("antModel", BIG.id));
    mockState.records = [
      recordOf(BIG, 2),
      { ...recordOf(SMALL, SMALL.files.length), installedAt: 3 },
    ];
    act(() => root.unmount());
    container.remove();
    await render();

    expect([chosen, gone]).toStrictEqual([
      ["Qwen2.5 3B Instruct"],
      ["Qwen2.5 1.5B Instruct"],
    ]);
    expect(usedNames()).toStrictEqual(["Qwen2.5 1.5B Instruct"]);
    expect(hasButton(card("Qwen2.5 3B Instruct"), USE_MODEL_LABEL)).toBe(false);
  });

  it("says when files of an installed model are gone, and installs it again", async () => {
    mockState.records = [recordOf(BIG, BIG.files.length)];
    mockInstaller.missingFiles.mockResolvedValue(2);
    await render();

    expect(statusOf("Qwen2.5 3B Instruct")).toBe(
      "2 of its files are gone from this browser's storage: install it again to fetch them."
    );

    await click(
      buttonIn(card("Qwen2.5 3B Instruct"), "Install again Qwen2.5 3B Instruct")
    );

    expect(mockInstaller.install).toHaveBeenCalledTimes(1);
  });

  it("shows a model's licence in a sheet, closed with Close", async () => {
    await render();

    const big = card("Qwen2.5 3B Instruct");

    await click(buttonIn(big, "View licence"));

    expect(mockInstaller.readLicence).toHaveBeenCalledWith(BIG);
    expect(
      big.querySelector("[aria-label='Licence of Qwen2.5 3B Instruct'] pre")
        ?.textContent
    ).toBe("Apache License\nVersion 2.0, January 2004");

    await click(buttonIn(big, "Close"));

    expect(big.querySelector(".licence")).toBeNull();
  });

  it("says a licence inside a part is shown once the model is installed", async () => {
    mockInstaller.readLicence.mockRejectedValueOnce(
      Object.assign(
        new Error(
          "Its text comes with the model's download (in parts/part-1.zip): it is shown here once the model is installed"
        ),
        { name: "ModelLicenceInPartError" }
      )
    );
    await render();

    const big = card("Qwen2.5 3B Instruct");

    await click(buttonIn(big, "View licence"));

    expect(big.querySelector(".licence .hint")?.textContent).toBe(
      "Its text comes with the model's download (in parts/part-1.zip): it is shown here once the model is installed."
    );
    expect(big.querySelector(".licence [role=alert]")).toBeNull();
  });

  it("says how many manifests were left out, their reasons in the console", async () => {
    const said = jest.spyOn(console, "info").mockReturnValue();

    served.index = [
      { id: BIG.id, publicKey: KEY },
      { id: "standin-badsig", publicKey: KEY },
    ];
    await render();

    expect(container.querySelector(".models-group h3")?.textContent).toBe(
      "Models (1)"
    );
    expect(container.querySelector(".left-out")?.textContent).toBe(
      "1 manifest was left out: see the console."
    );
    expect(leftOutText(3)).toBe("3 manifests were left out: see the console.");
    expect(said).toHaveBeenCalledWith(
      "App Store: the model standin-badsig is left out: HTTP 404"
    );
    said.mockRestore();
  });

  it("says when no model is listed yet", async () => {
    served.index = [];
    await render();

    expect(container.querySelector(".models-group h3")?.textContent).toBe(
      "Models (0)"
    );
    expect(container.textContent).toContain(NO_MODELS_TEXT);
  });
});
