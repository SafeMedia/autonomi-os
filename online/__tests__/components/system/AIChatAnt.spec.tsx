import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import type * as PdfFunctions from "components/apps/PDF/functions";
import { registerSettingsOpener } from "components/apps/Settings/settingsOpener";
import { getProcessByFileExtension } from "components/system/Files/FileEntry/functions";
import type * as UseFileModule from "components/system/Files/FileEntry/useFile";
import AIChat from "components/system/Taskbar/AI/AIChat";
import type * as BuiltInAIModule from "components/system/Taskbar/AI/builtInAI";
import {
  FILES_OFF_LEAD,
  NEEDS_MODEL_TEXT,
  NO_FILE_MATCHED_TEXT,
  NOT_READ_TEXT,
  SETTINGS_ANT_LABEL,
} from "components/system/Taskbar/AI/constants";
import { type WorkerResponse } from "components/system/Taskbar/AI/types";
import type * as AITransitionModule from "components/system/Taskbar/AI/useAITransition";
import type * as OpenSearchModule from "components/system/Taskbar/Search/openSearchWith";
import type * as FocusableModule from "components/system/Window/useFocusable";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as SnapshotsModule from "hooks/useSnapshots";
import type * as WindowAIModule from "hooks/useWindowAI";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import { type ModelManifest } from "utils/apps/modelPack";
import type * as ModelStore from "utils/apps/modelStore";
import { type InstalledModel } from "utils/apps/modelStore";
import type * as AntIndex from "utils/assistant";
import { askAnt } from "utils/assistant/askAnt";
import type * as AntDocs from "utils/assistant/docs";
import { type DocPassageHit } from "utils/assistant/docsDb";
import { type PassageHit } from "utils/assistant/indexDb";
import {
  ANT_DEBUG_STORAGE_KEY,
  ANT_PERSONA,
  DOCS_PASSAGES_START,
  PASSAGES_END,
  PASSAGES_START,
} from "utils/assistant/prompt";
import { loadSettings, resetSettings } from "utils/settings";


type Global = { initialAiPrompt?: string };

const DOCS = "/Users/Public/Documents";
const LISBON = `${DOCS}/notes/lisbon.md`;
const TRIPS = `${DOCS}/trips.sqlite`;
const SECRET_PASSAGE = "Tram 28 leaves Martim Moniz at nine";

const mockIndex: {
  hits: PassageHit[];
  on: boolean;
  searched: string[];
  status: "failed" | "ready";
} = { hits: [], on: true, searched: [], status: "ready" };
const mockDocs: {
  hits: DocPassageHit[];
  on: boolean;
  searched: string[];
} = { hits: [], on: false, searched: [] };
const mockBuiltIn: { available: boolean; systems: string[] } = {
  available: false,
  systems: [],
};
const BUILT_IN_ANSWER = "Answered by the browser's own AI";
const mockModels: InstalledModel[] = [];
const mockOpened: [string, string][] = [];
const mockOpenProcess = jest.fn();
const mockOpenSearch = jest.fn();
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
const mockFs = {
  exists: (path: string) => Promise.resolve(path.endsWith(".txt")),
  readFile: () => Promise.resolve(Buffer.from("A document to sum up.")),
  stat: () => Promise.resolve({ isDirectory: () => false }),
};

jest.mock<Partial<typeof AntIndex>>("utils/assistant", () => ({
  antIndexSnapshot: () =>
    ({
      status: mockIndex.status,
    }) as unknown as ReturnType<typeof AntIndex.antIndexSnapshot>,
  firstAntPassages: () => Promise.resolve([]),
  isAntIndexOn: () => mockIndex.on,
  searchAntIndex: (match: string) => {
    mockIndex.searched.push(match);

    return Promise.resolve(match.includes(" AND ") ? [] : mockIndex.hits);
  },
  useAntIndex: () =>
    ({
      files: 0,
      status: mockIndex.status,
    }) as unknown as ReturnType<typeof AntIndex.useAntIndex>,
}));
jest.mock<Partial<typeof AntDocs>>("utils/assistant/docs", () => ({
  antDocsSnapshot: () => Promise.resolve(undefined),
  isAntDocsOn: () => mockDocs.on,
  searchAntDocs: (match: string) => {
    mockDocs.searched.push(match);

    return Promise.resolve(match.includes(" AND ") ? [] : mockDocs.hits);
  },
}));
jest.mock<Partial<typeof OpenSearchModule>>(
  "components/system/Taskbar/Search/openSearchWith",
  () => ({
    openSearchWith: (text: string) => {
      mockOpenSearch(text);
    },
  })
);
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcesses: () => ({}),
  useProcessesActions: () =>
    ({ open: mockOpenProcess }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof BuiltInAIModule>>(
  "components/system/Taskbar/AI/builtInAI",
  () => ({
    createSession: (
      _style: unknown,
      _images: unknown,
      _history: unknown,
      _signal: unknown,
      _progress: unknown,
      system: string
    ) => {
      mockBuiltIn.systems.push(system);

      return Promise.resolve({
        promptStreaming: () => ({}),
      } as unknown as LanguageModel);
    },
    readStream: (_stream, onText) => {
      onText(BUILT_IN_ANSWER);

      return Promise.resolve(BUILT_IN_ANSWER);
    },
    toPrompt: (text: string) => text,
  })
);
jest.mock<Partial<typeof UseFileModule>>(
  "components/system/Files/FileEntry/useFile",
  () => ({
    __esModule: true,
    default: (url: string) => (pid: string) => {
      mockOpened.push([url, pid]);

      return Promise.resolve();
    },
  })
);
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
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  listInstalledModels: () => Promise.resolve([...mockModels]),
  MODELS_CHANGED_EVENT: "autonomi-models-change",
}));
jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({ __esModule: true, default: () => jest.fn() })
);
jest.mock<Partial<typeof WindowAIModule>>("hooks/useWindowAI", () => ({
  getAvailability: () => Promise.resolve("unavailable"),
  useWindowAI: () => (mockBuiltIn.available ? "available" : "unavailable"),
}));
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

const open = async (prompt: string): Promise<void> => {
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

const prompts = (): {
  id: number;
  messages: { content: string; role: string }[];
}[] =>
  mockAiWorker.current.postMessage.mock.calls
    .map(([message]: unknown[]) => message)
    .filter((message) => typeof message === "object") as {
    id: number;
    messages: { content: string; role: string }[];
  }[];

const answer = async (text: string): Promise<void> => {
  const { id } = prompts()[prompts().length - 1];

  act(() => {
    mockOnWorkerMessage.current?.({
      data: { id, text },
    } as MessageEvent<WorkerResponse>);
    mockOnWorkerMessage.current?.({
      data: { done: true, id },
    } as MessageEvent<WorkerResponse>);
  });
  await settle();
};

const askAgain = async (text: string): Promise<void> => {
  const textArea = container.querySelector("textarea") as HTMLTextAreaElement;

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value"
    )?.set?.call(textArea, text);
    textArea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    textArea.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
    );
  });
  await settle();
};

const hex = (character: string): string => character.repeat(64);

const installedModel = (): InstalledModel => {
  const files: ModelManifest["files"] = [
    {
      address: hex("a"),
      path: "mlc-chat-config.json",
      sha256: hex("1"),
      size: 9,
    },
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
    id: "qwen3-1.7b",
    installedAt: 1,
    kind: "model",
    manifest: {
      engine: {
        contextWindow: 4096,
        lowResource: true,
        modelId: "Qwen3-1.7B-q4f16_1-MLC",
        type: "web-llm",
        vramMB: 2037,
        webLlm: "0.2.85",
      },
      files,
      id: "qwen3-1.7b",
      kind: "model",
      licence: "Apache-2.0",
      name: "Qwen3 1.7B",
      publisher: "Tests",
      signature: {
        algorithm: "ed25519",
        publicKey: Buffer.alloc(32, 1).toString("base64url"),
        signature: Buffer.alloc(64, 2).toString("base64url"),
      },
      totalBytes: 18,
      version: "1",
    },
    publisherKey: Buffer.alloc(32, 1).toString("base64url"),
    startedAt: 1,
    updatedAt: 1,
  };
};

const chips = (selector = ".ai .sources .source"): string[] =>
  [...container.querySelectorAll(selector)].map(
    ({ textContent }) => textContent ?? ""
  );

const actionButtons = (
  selector = ".ai .ant-actions .ant-action"
): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>(selector),
];

const labels = (buttons = actionButtons()): string[] =>
  buttons.map(({ textContent }) => textContent ?? "");

const docChips = (): string[] => chips(".ai .sources .source.doc");

const webLinks = (): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>(".ai .sources .web"),
];

const notes = (): string[] =>
  [...container.querySelectorAll(".ant-note")].map(
    ({ textContent }) => textContent ?? ""
  );

describe("the chat answering from the user's files", () => {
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
    mockModels.push(installedModel());
    mockIndex.hits = [
      { ord: 1, path: LISBON, rank: 3, text: SECRET_PASSAGE },
      { ord: 2, path: TRIPS, rank: 2, text: "city: Lisbon · days: 4" },
      { ord: 3, path: LISBON, rank: 1, text: "Sintra on day three" },
    ];
    mockIndex.on = true;
    mockIndex.searched = [];
    mockIndex.status = "ready";
    mockDocs.hits = [];
    mockDocs.on = false;
    mockDocs.searched = [];
    mockBuiltIn.available = false;
    mockBuiltIn.systems = [];
    mockOpened.length = 0;
    mockOpenSearch.mockClear();
    loadSettings({});
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => resetSettings());
    localStorage.removeItem(ANT_DEBUG_STORAGE_KEY);
    delete (window as Global).initialAiPrompt;
  });

  it("sends the worker the question's passages inside the system message's frame", async () => {
    await open("When does the tram leave in Lisbon?");

    const [{ messages }] = prompts();
    const [system] = messages;

    expect(mockIndex.searched).toStrictEqual([
      "tram* AND leave* AND lisbon*",
      "tram* OR leave* OR lisbon*",
    ]);
    expect(system.role).toBe("system");
    expect(system.content).toContain(
      `${PASSAGES_START}\n[1] ${LISBON}\n${SECRET_PASSAGE}\n\n[2] ${TRIPS}\ncity: Lisbon · days: 4\n\n[3] ${LISBON}\nSintra on day three\n${PASSAGES_END}`
    );
    expect(messages[messages.length - 1]).toStrictEqual({
      content: "When does the tram leave in Lisbon?",
      role: "user",
    });
  });

  it("shows Sources under the answer, the files sent, and a click opens one in its app", async () => {
    await open("When does the tram leave in Lisbon?");
    await answer("At nine, from Martim Moniz (notes/lisbon.md).");

    const [first] = container.querySelectorAll<HTMLButtonElement>(
      ".ai .sources .source"
    );

    expect(chips()).toStrictEqual([
      "notes/lisbon.md in Marked",
      "trips.sqlite",
    ]);
    expect(first.title).toBe(LISBON);

    act(() => first.click());

    expect(mockOpened).toStrictEqual([
      [LISBON, getProcessByFileExtension(".md")],
    ]);
    expect(notes()).toStrictEqual([]);
  });

  it("says quietly that no file matched, and shows no Sources", async () => {
    mockIndex.hits = [];
    await open("When does the tram leave?");
    await answer("I could not find that.");

    expect(notes()).toStrictEqual([NO_FILE_MATCHED_TEXT]);
    expect(chips()).toStrictEqual([]);
    expect(prompts()[0].messages[0].content).toContain(
      "(No passage of the user's files matched the question.)"
    );
  });

  it("says once a chat that Ant has not read the user's files, and asks no index", async () => {
    mockIndex.on = false;
    await open("When does the tram leave?");
    await answer("I do not know.");
    await askAgain("And the bus?");
    await answer("Nor that.");

    expect(notes()).toStrictEqual([NOT_READ_TEXT]);
    expect(mockIndex.searched).toStrictEqual([]);
    expect(prompts()[0].messages[0].content).not.toContain(PASSAGES_START);
    expect(prompts()).toHaveLength(2);
  });

  it("opens Settings at Ant from that line", async () => {
    const opened: unknown[] = [];
    const unregister = registerSettingsOpener((section) => {
      opened.push(section);
    });

    mockIndex.on = false;
    await open("When does the tram leave?");
    await answer("I do not know.");
    act(() =>
      container.querySelector<HTMLButtonElement>(".ant-note .link")?.click()
    );
    unregister();

    expect(opened).toStrictEqual(["Ant"]);
  });

  it("says on its card, while Ant does not read files, where to let it", async () => {
    const opened: unknown[] = [];
    const unregister = registerSettingsOpener((section) => {
      opened.push(section);
    });

    await open("Hello");

    const line = container.querySelector(".files-off");

    act(() => line?.querySelector<HTMLButtonElement>(".link")?.click());
    unregister();

    expect(line?.textContent).toBe(`${FILES_OFF_LEAD}${SETTINGS_ANT_LABEL}`);
    expect(opened).toStrictEqual(["Ant"]);
  });

  it("has no such line on its card once Ant reads the user's files", async () => {
    loadSettings({ antFiles: true });
    await open("Hello");

    expect(container.querySelector(".files-off")).toBeNull();
  });

  it("says it again in a new chat", async () => {
    mockIndex.on = false;
    await open("When does the tram leave?");
    await answer("I do not know.");

    act(() =>
      container.querySelector<HTMLButtonElement>("button.new-topic")?.click()
    );
    await askAgain("And the bus?");
    await answer("Nor that.");

    expect(notes()).toStrictEqual([NOT_READ_TEXT]);
    expect(container.querySelectorAll(".conversation .ai")).toHaveLength(1);
  });

  it("shows under the question what the model was sent, with the debug line on", async () => {
    localStorage.setItem(ANT_DEBUG_STORAGE_KEY, "1");
    await open("When does the tram leave in Lisbon?");

    const sent = container.querySelector(".user .ant-sent pre")?.textContent;

    expect(sent).toBe(prompts()[0].messages[0].content);
    expect(chips(".user .ant-sent .source")).toStrictEqual([
      "notes/lisbon.md in Marked",
      "trips.sqlite",
    ]);
  });

  it("shows with the debug line what would be sent even without a model, and no Sources under the answer that one is needed", async () => {
    mockModels.length = 0;
    localStorage.setItem(ANT_DEBUG_STORAGE_KEY, "1");
    await open("When does the tram leave in Lisbon?");

    expect(
      container.querySelector(".user .ant-sent pre")?.textContent
    ).toContain(`[1] ${LISBON}\n${SECRET_PASSAGE}`);
    expect(
      container.querySelector(".conversation .ai .message")?.textContent
    ).toBe(NEEDS_MODEL_TEXT);
    expect(chips()).toStrictEqual([]);
    expect(notes()).toStrictEqual([]);
    expect(prompts()).toStrictEqual([]);
  });

  it("asks the index nothing without a model, the debug line off", async () => {
    mockModels.length = 0;
    await open("When does the tram leave in Lisbon?");

    expect(mockIndex.searched).toStrictEqual([]);
  });

  it("shows nothing of what was sent without the debug line", async () => {
    await open("When does the tram leave in Lisbon?");

    expect(container.querySelector(".ant-sent")).toBeNull();
  });

  it("writes none of the passages to the console", async () => {
    const calls: unknown[][] = [];

    (["debug", "error", "info", "log", "warn"] as const).forEach((method) =>
      jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        calls.push(args);
      })
    );
    await open("When does the tram leave in Lisbon?");
    await answer("At nine.");
    jest.restoreAllMocks();

    expect(JSON.stringify(calls)).not.toContain("Martim Moniz");
  });

  it("asks no passages for a summary of a document", async () => {
    await open("summarize: /Users/Public/Documents/report.txt");

    expect(mockIndex.searched).toStrictEqual([]);
    expect(prompts()[0].messages[1].content).toBe(
      "Summarize:\n\nA document to sum up."
    );
  });
  describe("and from Ant's knowledge", () => {
    const PAYMENT: DocPassageHit = {
      file: "/System/Ant/docs/autonomi-docs.md",
      heading: "Pay once on upload",
      occurrence: 2,
      origin: "autonomi",
      rank: 5,
      text: "You pay once, when you upload.",
      title: "Payment Model",
      url: "https://docs.autonomi.com/developers/core-concepts/payment-model",
    };
    const HELP_UPLOAD: DocPassageHit = {
      file: "/System/Ant/os-help.md",
      heading: "Upload a file, and what it costs",
      occurrence: 1,
      origin: "help",
      rank: 4,
      text: "The OS shows the price first.",
      title: "Autonomi OS help",
    };
    beforeEach(() => {
      mockDocs.on = true;
      mockDocs.hits = [PAYMENT, HELP_UPLOAD];
    });

    it("sends the documentation's passages in a frame of their own after the files', the numbers running on, and shows them as Sources", async () => {
      await open("When does the tram leave in Lisbon?");
      await answer("At nine.");

      const system = prompts()[0].messages[0].content;

      expect(system.startsWith(ANT_PERSONA)).toBe(true);
      expect(system.indexOf(PASSAGES_START)).toBeLessThan(
        system.indexOf(DOCS_PASSAGES_START)
      );
      expect(system).toContain(
        `${DOCS_PASSAGES_START}\n[4] Payment Model › Pay once on upload\nYou pay once, when you upload.\n\n[5] Autonomi OS help › Upload a file, and what it costs\nThe OS shows the price first.\n${PASSAGES_END}`
      );
      expect(docChips()).toStrictEqual([
        "Autonomi docs › Payment Model",
        "OS help › Upload a file, and what it costs",
      ]);
    });

    it("opens a passage of the documentation in Marked at its heading, from the copy the OS keeps", async () => {
      await open("When does the tram leave in Lisbon?");
      await answer("At nine.");
      act(() =>
        container
          .querySelector<HTMLButtonElement>(".ai .sources .source.doc")
          ?.click()
      );

      expect(mockOpenProcess).toHaveBeenCalledWith("Marked", {
        markedHeading: { occurrence: 2, text: "Pay once on upload" },
        url: "/System/Ant/docs/autonomi-docs.md",
      });
      expect(mockOpenProcess).toHaveBeenCalledTimes(1);
    });

    it("offers the page on the web only while Connections let the OS reach websites, and never for the OS's help", async () => {
      await open("When does the tram leave in Lisbon?");
      await answer("At nine.");

      const offered = webLinks().map(({ textContent }) => textContent);

      act(() => webLinks()[0]?.click());
      act(() => loadSettings({ connections: "autonomi" }));

      expect(offered).toStrictEqual(["on docs.autonomi.com"]);
      expect(mockOpenProcess).toHaveBeenCalledWith("Browser", {
        url: PAYMENT.url,
      });
      expect(webLinks()).toStrictEqual([]);
      expect(docChips()).toHaveLength(2);
    });

    it("gives the browser's own AI the same system message, passages and all, and shows its Sources", async () => {
      mockBuiltIn.available = true;
      mockModels.length = 0;
      loadSettings({ antBuiltIn: true });
      await open("When does the tram leave in Lisbon?");

      const [system] = mockBuiltIn.systems;

      expect(system).toContain(
        `${PASSAGES_START}\n[1] ${LISBON}\n${SECRET_PASSAGE}`
      );
      expect(system).toContain(
        `${DOCS_PASSAGES_START}\n[4] Payment Model › Pay once on upload`
      );
      expect(
        container.querySelector(".conversation .ai .message")?.textContent
      ).toBe(BUILT_IN_ANSWER);
      expect(docChips()).toHaveLength(2);
      expect(prompts()).toStrictEqual([]);
    });

    it("says no file matched when only the documentation did", async () => {
      mockIndex.hits = [];
      await open("When does the tram leave in Lisbon?");
      await answer("The documentation does not say.");

      expect(notes()).toStrictEqual([NO_FILE_MATCHED_TEXT]);
      expect(docChips()).toHaveLength(2);
    });

    it("asks Ant's knowledge nothing, and sends no frame of it, while both of its switches are off", async () => {
      mockDocs.on = false;
      await open("When does the tram leave in Lisbon?");

      expect(mockDocs.searched).toStrictEqual([]);
      expect(prompts()[0].messages[0].content).not.toContain(
        DOCS_PASSAGES_START
      );
    });
  });
  describe("and the actions under its answer", () => {
    it("offers Open <app> for an app the question names, and opens it at the click", async () => {
      await open("Where do I change the Settings?");
      await answer("In the Settings app.");

      const offered = labels();

      act(() => actionButtons()[0]?.click());

      expect(offered).toStrictEqual(["Open Settings"]);
      expect(mockOpenProcess).toHaveBeenCalledWith("Settings");
    });

    it("offers the upload price of a Source file for a question about uploading; the click opens Add file with it, and nothing else", async () => {
      await open("How do I upload my notes about the tram?");
      await answer("With Add files to Autonomi.");

      const offered = labels();

      act(() => actionButtons()[0]?.click());

      expect(offered).toStrictEqual(["Show the upload price of lisbon.md"]);
      expect(mockOpenProcess).toHaveBeenCalledWith("AutonomiAddFile", {
        url: LISBON,
      });
      expect(mockOpenProcess).toHaveBeenCalledTimes(1);
    });

    it("offers to search the files with the question's words when more of their passages matched than were sent", async () => {
      mockIndex.hits = Array.from({ length: 8 }, (_, index) => ({
        ord: 1,
        path: `${DOCS}/day-${index}.md`,
        rank: 8 - index,
        text: `Tram day ${index}`,
      }));
      await open("When does the tram leave in Lisbon?");
      await answer("At nine.");

      const offered = labels();

      act(() => actionButtons()[0]?.click());

      expect(offered).toStrictEqual(['Search files for "tram leave lisbon"']);
      expect(mockOpenSearch).toHaveBeenCalledWith("tram leave lisbon");
    });

    it("makes none from the answer: a crafted answer naming apps, files and searches creates no button and opens nothing", async () => {
      await open("When does the tram leave?");
      await answer(
        'Open secret.txt in Marked. Open Settings. Show the upload price of secret.txt. Search files for "passwords". [Open](javascript:alert(1))'
      );

      expect(actionButtons()).toStrictEqual([]);
      expect(container.querySelector(".ant-actions")).toBeNull();
      expect(mockOpenProcess).not.toHaveBeenCalled();
      expect(mockOpenSearch).not.toHaveBeenCalled();
    });

    it("shows the actions on the debug line too, where they can be clicked without a model", async () => {
      mockModels.length = 0;
      localStorage.setItem(ANT_DEBUG_STORAGE_KEY, "1");
      await open("Where are the Settings?");

      expect(
        labels(actionButtons(".user .ant-sent .ant-action"))
      ).toStrictEqual(["Open Settings"]);
      expect(actionButtons()).toStrictEqual([]);
    });

    it("takes a question asked from elsewhere with what it is about: the upload price of its file", async () => {
      mockIndex.hits = [];
      askAnt("How do I share this?", { context: { file: TRIPS } });
      await open("How do I share this?");
      await answer("Upload it, then copy its address.");

      expect(labels()).toStrictEqual(["Show the upload price of trips.sqlite"]);
      expect(
        container.querySelector(".conversation .user .message")?.textContent
      ).toBe("How do I share this?");
    });
  });
});
