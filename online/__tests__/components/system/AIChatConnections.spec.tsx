import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import type * as PdfFunctions from "components/apps/PDF/functions";
import AIChat from "components/system/Taskbar/AI/AIChat";
import type * as BuiltInAIModule from "components/system/Taskbar/AI/builtInAI";
import {
  INSTALL_AGAIN_LABEL,
  MODEL_MISSING_TEXT,
  NEEDS_MODEL_TEXT,
  OPEN_MODELS_LABEL,
} from "components/system/Taskbar/AI/constants";
import { type WorkerResponse } from "components/system/Taskbar/AI/types";
import type * as AITransitionModule from "components/system/Taskbar/AI/useAITransition";
import type * as FocusableModule from "components/system/Window/useFocusable";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as SessionContext from "contexts/session";
import type * as SnapshotsModule from "hooks/useSnapshots";
import type * as WindowAIModule from "hooks/useWindowAI";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import {
  isLocalAppConfig,
  MODEL_ORIGIN,
  type WorkerModel,
} from "utils/apps/modelConfig";
import { type ModelManifest } from "utils/apps/modelPack";
import type * as ModelStore from "utils/apps/modelStore";
import { type InstalledModel } from "utils/apps/modelStore";
import type * as AntDocs from "utils/assistant/docs";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";


type Global = { initialAiPrompt?: string };

const mockAI = { hasWindowAI: false };
const mockModels: InstalledModel[] = [];
const mockOpenAppStore = jest.fn();
const BUILT_IN_ANSWER = "Answered by the browser's own AI";
const mockAiWorker = {
  current: {
    addEventListener: jest.fn(),
    postMessage: jest.fn(),
    removeEventListener: jest.fn(),
  },
};

const mockOnWorkerMessage: {
  current?: (message: MessageEvent<WorkerResponse>) => void;
} = {};

jest.mock<Partial<typeof UseWorkerModule>>("hooks/useWorker", () => ({
  __esModule: true,
  default: ((
    _init: unknown,
    onMessage?: (message: MessageEvent<WorkerResponse>) => void
  ) => {
    mockOnWorkerMessage.current = onMessage;

    return mockAiWorker;
  }) as unknown as typeof UseWorkerModule.default,
}));
jest.mock<Partial<typeof AntDocs>>("utils/assistant/docs", () => ({
  antDocsSnapshot: () => Promise.resolve(undefined),
  isAntDocsOn: () => false,
  searchAntDocs: () => Promise.resolve([]),
}));
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  listInstalledModels: () => Promise.resolve([...mockModels]),
  MODELS_CHANGED_EVENT: "autonomi-models-change",
}));
jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({ __esModule: true, default: () => mockOpenAppStore })
);
jest.mock<Partial<typeof WindowAIModule>>("hooks/useWindowAI", () => ({
  getAvailability: () => Promise.resolve("unavailable"),
  useWindowAI: () => (mockAI.hasWindowAI ? "available" : "unavailable"),
}));
jest.mock<Partial<typeof BuiltInAIModule>>(
  "components/system/Taskbar/AI/builtInAI",
  () => ({
    createSession: () =>
      Promise.resolve({
        promptStreaming: () => ({}),
      } as unknown as LanguageModel),
    readStream: (_stream, onText) => {
      onText(BUILT_IN_ANSWER);

      return Promise.resolve(BUILT_IN_ANSWER);
    },
    toPrompt: (text: string) => text,
  })
);
const mockFs = {
  exists: () => Promise.resolve(false),
  readFile: jest.fn(),
  stat: jest.fn(),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({
      removeFromStack: jest.fn(),
      setWallpaper: jest.fn(),
      setWindowStates: jest.fn(),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useStackOrder: () => [],
  useWindowState: () => ({}),
}));
jest.mock<Partial<typeof FocusableModule>>(
  "components/system/Window/useFocusable",
  () => ({
    __esModule: true,
    default: (() => ({
      zIndex: 1,
    })) as unknown as typeof FocusableModule.default,
  })
);
jest.mock<Partial<typeof AITransitionModule>>(
  "components/system/Taskbar/AI/useAITransition",
  () => ({ __esModule: true, default: () => ({}) })
);
jest.mock<Partial<typeof SnapshotsModule>>("hooks/useSnapshots", () => ({
  useSnapshots: () => ({ createSnapshot: jest.fn() }),
}));
jest.mock<Partial<typeof PdfFunctions>>(
  "components/apps/PDF/functions",
  () => ({
    readPdfText: jest.fn(),
  })
);

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        })
    );
  }
};

const ask = async (prompt: string): Promise<void> => {
  (window as Global).initialAiPrompt = prompt;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AIChat toggleAI={jest.fn()} />
      </ThemeProvider>
    )
  );
  await settle();
};

const prompts = (): unknown[] =>
  mockAiWorker.current.postMessage.mock.calls
    .map(([message]: unknown[]) => message)
    .filter((message) => typeof message === "object");

const hex = (character: string): string => character.repeat(64);

const installedModel = ({
  id = "qwen2.5-3b-instruct",
  installedAt = 1,
  modelId = "Qwen2.5-3B-Instruct-q4f16_1-MLC",
} = {}): InstalledModel => {
  const files: ModelManifest["files"] = [
    {
      address: hex("a"),
      path: "mlc-chat-config.json",
      sha256: hex("1"),
      size: 9,
    },
    { address: hex("b"), path: "tensor-cache.json", sha256: hex("2"), size: 9 },
    {
      address: hex("c"),
      path: "lib/model-webgpu.wasm",
      role: "model_lib",
      sha256: hex("3"),
      size: 9,
    },
  ];

  return {
    done: files.map(({ path }) => path),
    id,
    installedAt,
    kind: "model",
    manifest: {
      engine: {
        contextWindow: 4096,
        lowResource: true,
        modelId,
        type: "web-llm",
        vramMB: 2505,
        webLlm: "0.2.85",
      },
      files,
      id,
      kind: "model",
      licence: "Apache-2.0",
      name: modelId,
      publisher: "Tests",
      signature: {
        algorithm: "ed25519",
        publicKey: Buffer.alloc(32, 1).toString("base64url"),
        signature: Buffer.alloc(64, 2).toString("base64url"),
      },
      totalBytes: 27,
      version: "1",
    },
    publisherKey: Buffer.alloc(32, 1).toString("base64url"),
    startedAt: 1,
    updatedAt: 1,
  };
};

const needsModelCard = (): Element | null =>
  container.querySelector(".needs-model");

describe("the AI chat under Connections", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      requestAnimationFrame: (callback: FrameRequestCallback) =>
        setTimeout(() => callback(0), 0),
    });
    Object.defineProperty(Element.prototype, "scrollTo", {
      configurable: true,
      value: jest.fn(),
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockAI.hasWindowAI = false;
    mockModels.length = 0;
    loadSettings({});
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => resetSettings());
    delete (window as Global).initialAiPrompt;
  });

  it.each(["all", "autonomi", "none"])(
    "asks its worker, with the installed model, under %s",
    async (level) => {
      mockModels.push(installedModel());
      loadSettings({ connections: level });
      await ask("Hello");

      expect(prompts()).toHaveLength(1);
      expect(needsModelCard()).toBeNull();
    }
  );

  it("tells its worker only the installed model's own URLs", async () => {
    mockModels.push(installedModel());
    await ask("Hello");

    const [prompt] = prompts() as { model: WorkerModel }[];

    expect(prompt.model.modelId).toBe("Qwen2.5-3B-Instruct-q4f16_1-MLC");
    expect(isLocalAppConfig(prompt.model.appConfig)).toBe(true);
    expect(
      prompt.model.files.every(({ url }) => url.startsWith(`${MODEL_ORIGIN}/`))
    ).toBe(true);
  });

  it("answers with the model the user chose in the App Store, not the first installed", async () => {
    mockModels.push(
      installedModel(),
      installedModel({
        id: "qwen3-1.7b",
        installedAt: 2,
        modelId: "Qwen3-1.7B-q4f16_1-MLC",
      })
    );
    loadSettings({ antModel: "qwen3-1.7b" });
    await ask("Hello");

    const [prompt] = prompts() as { model: WorkerModel }[];

    expect(prompt.model.modelId).toBe("Qwen3-1.7B-q4f16_1-MLC");
    expect(
      prompt.model.appConfig.model_list.map(({ model_id: id }) => id)
    ).toStrictEqual([
      "Qwen2.5-3B-Instruct-q4f16_1-MLC",
      "Qwen3-1.7B-q4f16_1-MLC",
    ]);
  });

  it("answers with the first installed when the one chosen is gone", async () => {
    mockModels.push(
      installedModel({
        id: "qwen3-1.7b",
        installedAt: 2,
        modelId: "Qwen3-1.7B-q4f16_1-MLC",
      }),
      installedModel()
    );
    loadSettings({ antModel: "removed-model" });
    await ask("Hello");

    const [prompt] = prompts() as { model: WorkerModel }[];

    expect(prompt.model.modelId).toBe("Qwen2.5-3B-Instruct-q4f16_1-MLC");
  });

  it("without a model, says Ant needs one and asks its worker nothing", async () => {
    await ask("Hello");

    expect(prompts()).toStrictEqual([]);
    expect(needsModelCard()?.textContent).toContain(NEEDS_MODEL_TEXT);
    expect(
      container.querySelector(".conversation .ai .message")?.textContent
    ).toBe(NEEDS_MODEL_TEXT);
  });

  it("opens the App Store at Models from the card", async () => {
    await ask("Hello");

    const button = [...container.querySelectorAll(".needs-model button")].find(
      (element) => element.textContent === OPEN_MODELS_LABEL
    );

    act(() => (button as HTMLButtonElement | undefined)?.click());

    expect(mockOpenAppStore).toHaveBeenCalledWith({ section: "models" });
  });

  it("is titled Ant, the OS's helper", async () => {
    await ask("Hello");

    expect(container.querySelector(".header header")?.textContent).toBe("Ant");
    expect(
      container.querySelector("[role=dialog]")?.getAttribute("aria-label")
    ).toBe("Ant");
  });

  it("shows no card where the browser has its own AI and Settings lets Ant use it", async () => {
    mockAI.hasWindowAI = true;
    loadSettings({ antBuiltIn: true });
    await ask("Hello");

    expect(needsModelCard()).toBeNull();
  });

  it("answers with the browser's own AI under autonomi, which reaches nothing, but draws no picture", async () => {
    mockAI.hasWindowAI = true;
    loadSettings({ antBuiltIn: true, connections: "autonomi" });
    await ask("Hello");

    const answer = container.textContent;

    act(() => root.unmount());
    container.remove();
    await ask("generate: a red apple");

    expect(answer).toContain(BUILT_IN_ANSWER);
    expect(answer).not.toContain(INTERNET_OFF_TEXT);
    expect(prompts()).toStrictEqual([]);
    expect(container.textContent).toContain(INTERNET_OFF_TEXT);
  });
});

const answer = async (
  response: Omit<Extract<WorkerResponse, { done: true }>, "id">
): Promise<void> => {
  const [{ id }] = prompts() as { id: number }[];

  act(() =>
    mockOnWorkerMessage.current?.({
      data: { ...response, id },
    } as MessageEvent<WorkerResponse>)
  );
  await settle();
};

const failure = (): string | undefined =>
  container.querySelector(".failed-session")?.textContent ?? undefined;

describe("the AI chat's failures", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockAI.hasWindowAI = false;
    mockModels.length = 0;
    mockModels.push(installedModel());
    loadSettings({});
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => resetSettings());
    delete (window as Global).initialAiPrompt;
  });

  it("says why the model could not start, with Try again", async () => {
    await ask("Hello");
    await answer({
      done: true,
      error: "start",
      reason:
        "CompileError: WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 48 31 20 73 @+0",
    });

    expect(failure()).toBe(
      "The model could not start: CompileError: WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 48 31 20 73 @+0.Try again."
    );
    expect(container.textContent).not.toContain("Something went wrong.");
  });

  it("offers Install again, to the App Store at Models, when a file of the model is gone", async () => {
    await ask("Hello");
    await answer({ done: true, error: "missing" });

    const button = [
      ...container.querySelectorAll(".failed-session button"),
    ].find((element) => element.textContent === INSTALL_AGAIN_LABEL);

    expect(failure()).toBe(`${MODEL_MISSING_TEXT}${INSTALL_AGAIN_LABEL}`);

    act(() => (button as HTMLButtonElement | undefined)?.click());

    expect(mockOpenAppStore).toHaveBeenCalledWith({ section: "models" });
  });
});
