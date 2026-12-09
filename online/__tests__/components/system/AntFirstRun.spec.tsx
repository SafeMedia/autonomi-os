import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as ReactRnd from "react-rnd";
import { type Props as RndProps } from "react-rnd";
import { ThemeProvider } from "styled-components";
import type * as CatalogSource from "components/apps/AppStore/catalogSource";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import type * as PdfFunctions from "components/apps/PDF/functions";
import { resetAntActivity } from "components/system/Ant/activity";
import AIChat from "components/system/Taskbar/AI/AIChat";
import {
  ALLOW_LABEL,
  BUILT_IN_CHOSEN_TEXT,
  DOWNLOAD_MODEL_LABEL,
  downloadingText,
  FILES_ALLOWED_TEXT,
  FILES_NOT_NOW_TEXT,
  FIRST_RUN_CLOSING,
  FIRST_RUN_FILES_HEADING,
  FIRST_RUN_MODEL_HEADING,
  FIRST_RUN_TEXT,
  FIRST_RUN_TITLE,
  MODEL_NOT_NOW_TEXT,
  modelInstalledText,
  NEEDS_MODEL_TEXT,
  NO_MODEL_LISTED_TEXT,
  NOT_NOW_LABEL,
  USE_BUILT_IN_LABEL,
} from "components/system/Taskbar/AI/constants";
import { type WorkerResponse } from "components/system/Taskbar/AI/types";
import type * as AITransitionModule from "components/system/Taskbar/AI/useAITransition";
import type * as FocusableModule from "components/system/Window/useFocusable";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as SnapshotsModule from "hooks/useSnapshots";
import type * as WindowAIModule from "hooks/useWindowAI";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import type * as ModelInstall from "utils/apps/modelInstall";
import { type ModelInstallSnapshot } from "utils/apps/modelInstall";
import {
  type ModelManifest,
  type VerifiedModelPack,
} from "utils/apps/modelPack";
import type * as ModelStore from "utils/apps/modelStore";
import {
  type InstalledModel,
  MODELS_CHANGED_EVENT,
} from "utils/apps/modelStore";
import type * as AntIndex from "utils/assistant";
import type * as AntDocs from "utils/assistant/docs";
import { getSettings, loadSettings, resetSettings } from "utils/settings";


const GB = 1024 ** 3;
const mockModels: InstalledModel[] = [];
const mockCatalog: { models: VerifiedModelPack[] } = { models: [] };
const NEVER_ENDS = new Promise<string>(() => {
  // empty
});
const mockInstall: {
  install: jest.Mock;
  listeners: Set<() => void>;
  result: Promise<string>;
  snapshot: ModelInstallSnapshot;
} = {
  install: jest.fn(),
  listeners: new Set(),
  result: NEVER_ENDS,
  snapshot: {},
};
const mockBuiltIn = { available: false };
const mockAiWorker = {
  current: {
    addEventListener: jest.fn(),
    postMessage: jest.fn(),
    removeEventListener: jest.fn(),
  },
};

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
      subscribe: (listener: () => void) => {
        mockInstall.listeners.add(listener);

        return () => mockInstall.listeners.delete(listener);
      },
    }) as unknown as ReturnType<typeof ModelInstall.modelInstaller>,
}));
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  listInstalledModels: () => Promise.resolve([...mockModels]),
  modelRecords: {
    delete: jest.fn(),
    get: jest.fn(),
    list: () => Promise.resolve([...mockModels]),
    put: jest.fn(),
  },
}));
jest.mock<Partial<typeof AntIndex>>("utils/assistant", () => ({
  antIndexSnapshot: () =>
    ({ status: "off" }) as unknown as ReturnType<
      typeof AntIndex.antIndexSnapshot
    >,
  isAntIndexOn: () => false,
  searchAntIndex: () => Promise.resolve([]),
  useAntIndex: () =>
    ({ files: 0, status: "off" }) as unknown as ReturnType<
      typeof AntIndex.useAntIndex
    >,
}));
jest.mock<Partial<typeof AntDocs>>("utils/assistant/docs", () => ({
  antDocsSnapshot: () => Promise.resolve(undefined),
  isAntDocsOn: () => false,
  searchAntDocs: () => Promise.resolve([]),
}));
jest.mock<Partial<typeof ReactRnd>>("react-rnd", () => ({
  Rnd: ((props: RndProps) => (
    <div data-rnd>{props.children}</div>
  )) as unknown as typeof ReactRnd.Rnd,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcesses: () => ({}),
  useProcessesActions: () =>
    ({ open: jest.fn() }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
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
jest.mock<Partial<typeof UseWorkerModule>>("hooks/useWorker", () => ({
  __esModule: true,
  default: ((
    _init: unknown,
    _onMessage?: (message: MessageEvent<WorkerResponse>) => void
  ) => mockAiWorker) as unknown as typeof UseWorkerModule.default,
}));
jest.mock<Partial<typeof WindowAIModule>>("hooks/useWindowAI", () => ({
  getAvailability: () => Promise.resolve("unavailable"),
  useWindowAI: () => (mockBuiltIn.available ? "available" : "unavailable"),
}));
jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({ __esModule: true, default: () => jest.fn() })
);
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      exists: () => Promise.resolve(false),
      readFile: jest.fn(),
      stat: jest.fn(),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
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
  () => ({ readPdfText: jest.fn() })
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

const open = async (firstRun = true): Promise<void> => {
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AIChat firstRun={firstRun} toggleAI={jest.fn()} />
      </ThemeProvider>
    )
  );
  await settle();
};

const card = (): HTMLElement | null =>
  container.querySelector<HTMLElement>(".first-run");

const block = (name: "files" | "model"): HTMLElement =>
  card()?.querySelector<HTMLElement>(`.block.${name}`) as HTMLElement;

const buttonsOf = (element: HTMLElement): string[] =>
  [...element.querySelectorAll("button")].map(
    ({ textContent }) => textContent ?? ""
  );

const press = async (element: HTMLElement, name: string): Promise<void> => {
  act(() =>
    [...element.querySelectorAll("button")]
      .find(({ textContent }) => textContent === name)
      ?.click()
  );
  await settle();
};

const outcome = (element: HTMLElement): string | undefined =>
  element.querySelector(".outcome")?.textContent ?? undefined;

const hex = (character: string): string => character.repeat(64);

const manifestOf = (
  id: string,
  name: string,
  bytes: number
): ModelManifest => ({
  engine: {
    contextWindow: 4096,
    lowResource: true,
    modelId: "Qwen2.5-3B-Instruct-q4f16_1-MLC",
    type: "web-llm",
    vramMB: 2505,
    webLlm: "0.2.85",
  },
  files: [
    { address: hex("a"), path: "params.bin", sha256: hex("1"), size: bytes },
  ],
  id,
  kind: "model",
  licence: "Apache-2.0",
  name,
  publisher: "Tests",
  signature: {
    algorithm: "ed25519",
    publicKey: Buffer.alloc(32, 1).toString("base64url"),
    signature: Buffer.alloc(64, 2).toString("base64url"),
  },
  totalBytes: bytes,
  version: "1",
});

const FIRST = manifestOf("qwen2.5-3b-instruct", "Qwen2.5 3B Instruct", 2 * GB);
const SECOND = manifestOf("qwen2.5-1.5b-instruct", "Qwen2.5 1.5B Instruct", GB);

const packOf = (manifest: ModelManifest): VerifiedModelPack => ({
  fingerprint: "fp",
  manifest,
  publisherKey: Buffer.alloc(32, 1).toString("base64url"),
});

const installedOf = (manifest: ModelManifest): InstalledModel => ({
  done: manifest.files.map(({ path }) => path),
  id: manifest.id,
  installedAt: 1,
  kind: "model",
  manifest,
  publisherKey: Buffer.alloc(32, 1).toString("base64url"),
  startedAt: 1,
  updatedAt: 1,
});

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

describe("the first-run card in Ant's panel", () => {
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
    mockModels.length = 0;
    mockCatalog.models = [packOf(FIRST), packOf(SECOND)];
    mockInstall.snapshot = {};
    mockInstall.result = NEVER_ENDS;
    mockInstall.listeners.clear();
    mockBuiltIn.available = false;
    withWebGpu(true);
    act(() => loadSettings({}));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => {
      resetSettings();
      resetAntActivity();
    });
  });

  afterAll(() => {
    delete (navigator as { gpu?: unknown }).gpu;
  });

  it("is at the top of the panel the first time it opens: hello, the two questions, the closing line", async () => {
    await open();

    expect(card()?.querySelector("h2")?.textContent).toBe(FIRST_RUN_TITLE);
    expect(card()?.querySelector(".hello p")?.textContent).toBe(FIRST_RUN_TEXT);
    expect(
      [...(card()?.querySelectorAll("h3") ?? [])].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual([FIRST_RUN_FILES_HEADING, FIRST_RUN_MODEL_HEADING]);
    expect(card()?.querySelector(".closing")?.textContent).toBe(
      FIRST_RUN_CLOSING
    );
    expect(container.querySelector(".needs-model")).toBeNull();
  });

  it("is not there when the panel opens again in the profile", async () => {
    await open(false);

    expect(card()).toBeNull();
  });

  describe("its question of the user's files", () => {
    it("lets Ant read the user's files at Allow, which starts the look through the folders, and says so", async () => {
      await open();

      const asked = buttonsOf(block("files"));

      await press(block("files"), ALLOW_LABEL);

      expect(asked).toStrictEqual([ALLOW_LABEL, NOT_NOW_LABEL]);
      expect(getSettings().antFiles).toBe(true);
      expect(outcome(block("files"))).toBe(FILES_ALLOWED_TEXT);
    });

    it("leaves them unread at Not now, and says where to let Ant read them", async () => {
      await open();
      await press(block("files"), NOT_NOW_LABEL);

      expect(getSettings().antFiles).toBe(false);
      expect(outcome(block("files"))).toBe(FILES_NOT_NOW_TEXT);
    });
  });

  describe("its question of a model to think with", () => {
    it("offers the model the catalog lists first: its size, the graphics memory it needs, and this browser's fitness", async () => {
      await open();

      expect(block("model").querySelector(".offer")?.textContent).toBe(
        "Qwen2.5 3B Instruct · 2 GB, downloaded once from Autonomi (free) and kept by this browser · needs 2.4 GB graphics memory · this browser: ready."
      );
      expect(buttonsOf(block("model"))).toStrictEqual([
        DOWNLOAD_MODEL_LABEL,
        NOT_NOW_LABEL,
      ]);
    });

    it("downloads it through the App Store's own installer at Download the model, how far it is on the panel's line of truth", async () => {
      await open();
      await press(block("model"), DOWNLOAD_MODEL_LABEL);
      mockInstall.snapshot = {
        active: {
          cancelling: false,
          id: FIRST.id,
          name: FIRST.name,
          pausing: false,
          progress: {
            bytesDone: 37,
            connecting: false,
            file: "params.bin",
            fileCount: 1,
            fileIndex: 1,
            rate: 0,
            totalBytes: 100,
          },
        },
      };
      act(() => mockInstall.listeners.forEach((listener) => listener()));

      expect(mockInstall.install).toHaveBeenCalledWith(
        expect.objectContaining({ manifest: FIRST })
      );
      expect(outcome(block("model"))).toBe(downloadingText(FIRST.name));
      expect(container.querySelector(".truth .part")?.textContent).toBe(
        "Runs on this device · installing Qwen2.5 3B Instruct, 37%"
      );
    });

    it("says once that the model it downloaded is installed, in its own words: no notice of the App Store's beside it", async () => {
      mockInstall.result = Promise.resolve("installed");
      await open();
      await press(block("model"), DOWNLOAD_MODEL_LABEL);
      mockModels.push(installedOf(FIRST));
      act(() => {
        window.dispatchEvent(new Event(MODELS_CHANGED_EVENT));
      });
      await settle();

      expect(outcome(block("model"))).toBe(modelInstalledText(FIRST.name));
      expect(block("model").querySelector(".notice")).toBeNull();
      expect(card()?.textContent).not.toContain("Ant answers with it now.");
    });

    it("offers the browser's built-in AI where the browser has one, which Ant then answers with", async () => {
      mockBuiltIn.available = true;
      await open();

      const offered = buttonsOf(block("model"));

      await press(block("model"), USE_BUILT_IN_LABEL);

      expect(offered).toStrictEqual([
        DOWNLOAD_MODEL_LABEL,
        USE_BUILT_IN_LABEL,
        NOT_NOW_LABEL,
      ]);
      expect(getSettings().antBuiltIn).toBe(true);
      expect(outcome(block("model"))).toBe(BUILT_IN_CHOSEN_TEXT);
    });

    it("cannot download a model where the browser has no WebGPU, and says so", async () => {
      withWebGpu(false);
      await open();

      const download = [...block("model").querySelectorAll("button")].find(
        ({ textContent }) => textContent === DOWNLOAD_MODEL_LABEL
      );

      expect(block("model").querySelector(".unfit")?.textContent).toBe(
        "not for this browser (no WebGPU)"
      );
      expect(download?.disabled).toBe(true);
    });

    it("says no model is listed yet when the catalog lists none, and asks only Not now", async () => {
      mockCatalog.models = [];
      await open();

      expect(block("model").textContent).toContain(NO_MODEL_LISTED_TEXT);
      expect(buttonsOf(block("model"))).toStrictEqual([NOT_NOW_LABEL]);
    });
  });

  describe("answered", () => {
    it("is not shown again once both are answered, Not now twice included, and the chat's needs-a-model card stands after", async () => {
      await open();
      await press(block("files"), NOT_NOW_LABEL);

      const afterOne = getSettings().antWelcomed;

      await press(block("model"), NOT_NOW_LABEL);

      const answers = [outcome(block("files")), outcome(block("model"))];

      act(() => root.unmount());
      root = createRoot(container);
      await open(!getSettings().antWelcomed);

      expect(afterOne).toBe(false);
      expect(answers).toStrictEqual([FILES_NOT_NOW_TEXT, MODEL_NOT_NOW_TEXT]);
      expect(card()).toBeNull();
      expect(container.querySelector(".needs-model p")?.textContent).toBe(
        NEEDS_MODEL_TEXT
      );
    });

    it("says what was answered before, files read and a model installed, and asks nothing", async () => {
      mockModels.push(installedOf(SECOND));
      act(() => loadSettings({ antFiles: true }));
      await open();

      expect(outcome(block("files"))).toBe(FILES_ALLOWED_TEXT);
      expect(outcome(block("model"))).toBe(modelInstalledText(SECOND.name));
      expect(card()?.querySelectorAll(".buttons")).toHaveLength(0);
      expect(getSettings().antWelcomed).toBe(true);
    });
  });
});
