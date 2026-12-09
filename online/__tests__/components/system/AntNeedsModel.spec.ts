import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as CatalogSource from "components/apps/AppStore/catalogSource";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import {
  DOWNLOAD_MODEL_LABEL,
  downloadingText,
  NEEDS_MODEL_TEXT,
  NO_MODEL_LISTED_TEXT,
  OPEN_MODELS_LABEL,
} from "components/system/Taskbar/AI/constants";
import NeedsModel from "components/system/Taskbar/AI/NeedsModel";
import type * as ModelInstall from "utils/apps/modelInstall";
import { type ModelInstallSnapshot } from "utils/apps/modelInstall";
import {
  type ModelManifest,
  type VerifiedModelPack,
} from "utils/apps/modelPack";
import type * as ModelStore from "utils/apps/modelStore";
import { resetSettings } from "utils/settings";


const GB = 1024 ** 3;
const mockCatalog: { models: VerifiedModelPack[] } = { models: [] };
const NEVER_ENDS = new Promise<string>(() => {
  // empty
});
const mockInstall: {
  install: jest.Mock;
  result: Promise<string>;
  snapshot: ModelInstallSnapshot;
} = { install: jest.fn(), result: NEVER_ENDS, snapshot: {} };
const mockOpenAppStore = jest.fn();

jest.mock<Partial<typeof CatalogSource>>(
  "components/apps/AppStore/catalogSource",
  () => ({
    modelCatalog: () =>
      Promise.resolve({
        failed: false,
        leftOut: 0,
        models: [...mockCatalog.models],
      }),
  })
);
jest.mock<Partial<typeof ModelInstall>>("utils/apps/modelInstall", () => ({
  ...jest.requireActual<typeof ModelInstall>("utils/apps/modelInstall"),
  modelInstaller: () =>
    ({
      getSnapshot: () => mockInstall.snapshot,
      install: (pack: VerifiedModelPack) => {
        mockInstall.install(pack);

        return mockInstall.result;
      },
      missingFiles: () => Promise.resolve(0),
      subscribe: () => () => {
        // empty
      },
    }) as unknown as ReturnType<typeof ModelInstall.modelInstaller>,
}));
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  listInstalledModels: () => Promise.resolve([]),
  modelRecords: {
    delete: jest.fn(),
    get: jest.fn(),
    list: () => Promise.resolve([]),
    put: jest.fn(),
  },
}));
jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({ __esModule: true, default: () => mockOpenAppStore })
);

const hex = (character: string): string => character.repeat(64);
const manifest: ModelManifest = {
  engine: {
    contextWindow: 4096,
    lowResource: true,
    modelId: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    type: "web-llm",
    vramMB: 2505,
    webLlm: "0.2.85",
  },
  files: [
    { address: hex("a"), path: "params.bin", sha256: hex("1"), size: 2 * GB },
  ],
  id: "qwen2.5-3b-instruct",
  kind: "model",
  licence: "Apache-2.0",
  name: "Qwen2.5 3B Instruct",
  publisher: "Tests",
  signature: {
    algorithm: "ed25519",
    publicKey: Buffer.alloc(32, 1).toString("base64url"),
    signature: Buffer.alloc(64, 2).toString("base64url"),
  },
  totalBytes: 2 * GB,
  version: "1",
};
const PACK: VerifiedModelPack = {
  fingerprint: "fp",
  manifest,
  publisherKey: Buffer.alloc(32, 1).toString("base64url"),
};

const withWebGpu = (has: boolean): void => {
  Object.defineProperty(navigator, "gpu", {
    configurable: true,
    value: has
      ? {
          requestAdapter: () =>
            Promise.resolve({ features: { has: () => true }, limits: {} }),
        }
      : undefined,
  });
};

let container: HTMLDivElement;
let root: Root | undefined;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const open = async (): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(createElement(NeedsModel));
  });
  await settle();
};

const card = (): HTMLElement | null => container.querySelector(".needs-model");
const buttons = (): string[] =>
  [...container.querySelectorAll("button")].map(
    ({ textContent }) => textContent ?? ""
  );
const press = async (name: string): Promise<void> => {
  act(() =>
    [...container.querySelectorAll("button")]
      .find(({ textContent }) => textContent === name)
      ?.click()
  );
  await settle();
};

describe("the card that says Ant needs a model", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockCatalog.models = [PACK];
    mockInstall.install.mockReset();
    mockInstall.result = NEVER_ENDS;
    mockInstall.snapshot = {};
    mockOpenAppStore.mockReset();
    withWebGpu(true);
    resetSettings();
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container.remove();
    delete (navigator as { gpu?: unknown }).gpu;
  });

  it("offers the model the catalog lists first, in one line, with Download the model and Open the App Store", async () => {
    await open();

    expect(card()?.querySelector("p")?.textContent).toBe(NEEDS_MODEL_TEXT);
    expect(card()?.querySelector(".offer")?.textContent).toBe(
      "Qwen2.5 3B Instruct · 2 GB, downloaded once from Autonomi (free) and kept by this browser · needs 2.4 GB graphics memory · this browser: ready."
    );
    expect(buttons()).toStrictEqual([DOWNLOAD_MODEL_LABEL, OPEN_MODELS_LABEL]);
  });

  it("downloads it through the App Store's own installer at Download the model, saying so while it runs", async () => {
    await open();
    await press(DOWNLOAD_MODEL_LABEL);

    expect(mockInstall.install).toHaveBeenCalledWith(PACK);
    expect(card()?.querySelector("[role=status]")?.textContent).toBe(
      downloadingText("Qwen2.5 3B Instruct")
    );
    expect(buttons()).toStrictEqual([OPEN_MODELS_LABEL]);
  });

  it("says what went wrong when the download fails, and offers it again", async () => {
    mockInstall.result = Promise.reject(
      new Error("the network is unreachable")
    );
    await open();
    await press(DOWNLOAD_MODEL_LABEL);

    expect(card()?.querySelector(".notice")?.textContent).toBe(
      "Qwen2.5 3B Instruct could not be installed: the network is unreachable."
    );
    expect(buttons()).toStrictEqual([DOWNLOAD_MODEL_LABEL, OPEN_MODELS_LABEL]);
  });

  it("opens the App Store at Models", async () => {
    await open();
    await press(OPEN_MODELS_LABEL);

    expect(mockOpenAppStore).toHaveBeenCalledWith({ section: "models" });
  });

  it("says no model is published yet when the catalog lists none, the App Store the one button", async () => {
    mockCatalog.models = [];
    await open();

    expect(
      [...(card()?.querySelectorAll("p") ?? [])].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual([NEEDS_MODEL_TEXT, NO_MODEL_LISTED_TEXT]);
    expect(buttons()).toStrictEqual([OPEN_MODELS_LABEL]);
  });

  it("cannot download a model where the browser has no WebGPU, and says so", async () => {
    withWebGpu(false);
    await open();

    expect(card()?.querySelector(".unfit")?.textContent).toBe(
      "not for this browser (no WebGPU)"
    );
    expect(
      [...container.querySelectorAll("button")].find(
        ({ textContent }) => textContent === DOWNLOAD_MODEL_LABEL
      )?.disabled
    ).toBe(true);
  });
});
