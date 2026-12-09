import { TextDecoder } from "util";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as ReactRnd from "react-rnd";
import { type Props as RndProps } from "react-rnd";
import { ThemeProvider } from "styled-components";
import type * as CatalogSource from "components/apps/AppStore/catalogSource";
import type * as OpenAppStoreModule from "components/apps/AppStore/useOpenAppStore";
import type * as PdfFunctions from "components/apps/PDF/functions";
import type * as UseOpenUploadsModule from "components/apps/Uploads/useOpenUploads";
import {
  antActivity,
  resetAntActivity,
  setAntPanelOpen,
} from "components/system/Ant/activity";
import Corner from "components/system/Desktop/Corner";
import AIChat from "components/system/Taskbar/AI/AIChat";
import type * as BuiltInAIModule from "components/system/Taskbar/AI/builtInAI";
import {
  CHATS_STORAGE_KEY,
  dropKeptChat,
  forgetChats,
} from "components/system/Taskbar/AI/chats";
import {
  ABOUT_LABEL,
  CHAT_MENU_LABEL,
  FORGET_CHATS_LABEL,
  NEEDS_MODEL_TEXT,
  REMOVE_ABOUT_LABEL,
  SEND_LABEL,
  STOP_LABEL,
} from "components/system/Taskbar/AI/constants";
import { CHIP_COLORS } from "components/system/Taskbar/AI/StyledAIChat";
import { type WorkerResponse } from "components/system/Taskbar/AI/types";
import type * as AITransitionModule from "components/system/Taskbar/AI/useAITransition";
import type * as FocusableModule from "components/system/Window/useFocusable";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import { type Processes } from "contexts/process/types";
import type * as SessionContext from "contexts/session";
import { type WindowState, type WindowStates } from "contexts/session/types";
import type * as SnapshotsModule from "hooks/useSnapshots";
import type * as WindowAIModule from "hooks/useWindowAI";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import type * as ModelInstall from "utils/apps/modelInstall";
import { type ModelInstallSnapshot } from "utils/apps/modelInstall";
import { type ModelManifest } from "utils/apps/modelPack";
import type * as ModelStore from "utils/apps/modelStore";
import { type InstalledModel } from "utils/apps/modelStore";
import type * as AntIndex from "utils/assistant";
import type * as AntDocs from "utils/assistant/docs";
import { type PassageHit } from "utils/assistant/indexDb";
import { ANT_PERSONA, PASSAGES_START } from "utils/assistant/prompt";
import { AI_WINDOW_ID } from "utils/constants";
import { loadSettings, resetSettings } from "utils/settings";


type Global = { initialAiPrompt?: string };

const DOCS = "/Users/Public/Documents";
const TRIPS = `${DOCS}/trips.sqlite`;
const LISBON = `${DOCS}/notes/lisbon.md`;
const DBVIEWER_WINDOW = `DBViewer__${TRIPS}`;
const EXPLORER_WINDOW = `FileExplorer__${DOCS}`;
const SNAPSHOT_URL = `${window.location.origin}/System/Ant/docs/SNAPSHOT.json`;

const mockIndex: {
  files: number;
  first: string[];
  firstHits: PassageHit[];
  hits: PassageHit[];
  inFile: PassageHit[];
  on: boolean;
  searched: { match: string; within?: string }[];
} = {
  files: 0,
  first: [],
  firstHits: [],
  hits: [],
  inFile: [],
  on: true,
  searched: [],
};
const mockModels: InstalledModel[] = [];
const mockBuiltIn = { available: false };
const mockInstall: { snapshot: ModelInstallSnapshot } = { snapshot: {} };
const mockWindows: {
  foreground: string;
  processes: Processes;
  stack: string[];
  state: WindowState;
} = { foreground: "", processes: {}, stack: [], state: {} };
const mockSetWindowStates = jest.fn<
  void,
  [(states: WindowStates) => WindowStates]
>();
const mockRnd: { props?: RndProps } = {};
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
  exists: () => Promise.resolve(false),
  readFile: jest.fn(),
  stat: jest.fn(),
};

jest.mock<Partial<typeof AntIndex>>("utils/assistant", () => ({
  antIndexSnapshot: () =>
    ({ status: "ready" }) as unknown as ReturnType<
      typeof AntIndex.antIndexSnapshot
    >,
  firstAntPassages: (within: string, limit: number) => {
    mockIndex.first.push(within);

    return Promise.resolve(mockIndex.firstHits.slice(0, limit));
  },
  isAntIndexOn: () => mockIndex.on,
  searchAntIndex: (match: string, limit: number, within?: string) => {
    mockIndex.searched.push({ match, ...(within && { within }) });

    return Promise.resolve(
      (within ? mockIndex.inFile : mockIndex.hits).slice(0, limit)
    );
  },
  useAntIndex: () =>
    ({ files: mockIndex.files, status: "ready" }) as unknown as ReturnType<
      typeof AntIndex.useAntIndex
    >,
}));
jest.mock<Partial<typeof AntDocs>>("utils/assistant/docs", () => ({
  antDocsSnapshot: () =>
    jest
      .requireActual<typeof AntDocs>("utils/assistant/docs")
      .antDocsSnapshot(),
  isAntDocsOn: () => false,
  searchAntDocs: () => Promise.resolve([]),
}));
jest.mock<Partial<typeof ReactRnd>>("react-rnd", () => ({
  Rnd: ((props: RndProps) => {
    mockRnd.props = props;

    return <div data-rnd>{props.children}</div>;
  }) as unknown as typeof ReactRnd.Rnd,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcesses: () => mockWindows.processes,
  useProcessesActions: () =>
    ({ open: jest.fn() }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => mockWindows.foreground,
  useSessionActions: () =>
    ({
      removeFromStack: jest.fn(),
      setWallpaper: jest.fn(),
      setWindowStates: mockSetWindowStates,
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useStackOrder: () => mockWindows.stack,
  useWindowState: () => mockWindows.state,
}));
jest.mock<Partial<typeof CatalogSource>>(
  "components/apps/AppStore/catalogSource",
  () => ({
    modelCatalog: () =>
      Promise.resolve({ failed: false, leftOut: 0, models: [] }),
  })
);
jest.mock<Partial<typeof ModelInstall>>("utils/apps/modelInstall", () => ({
  modelInstaller: () =>
    ({
      getSnapshot: () => mockInstall.snapshot,
      subscribe: () => () => {
        // empty
      },
    }) as unknown as ReturnType<typeof ModelInstall.modelInstaller>,
}));
jest.mock<Partial<typeof ModelStore>>("utils/apps/modelStore", () => ({
  ...jest.requireActual<typeof ModelStore>("utils/apps/modelStore"),
  listInstalledModels: () => Promise.resolve([...mockModels]),
  MODELS_CHANGED_EVENT: "autonomi-models-change",
}));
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
jest.mock<Partial<typeof BuiltInAIModule>>(
  "components/system/Taskbar/AI/builtInAI",
  () => ({
    createSession: () =>
      Promise.resolve({
        promptStreaming: () => ({}),
      } as unknown as LanguageModel),
    readStream: (_stream, onText) => {
      onText("From the browser's own AI");

      return Promise.resolve("From the browser's own AI");
    },
    toPrompt: (text: string) => text,
  })
);
jest.mock<Partial<typeof OpenAppStoreModule>>(
  "components/apps/AppStore/useOpenAppStore",
  () => ({ __esModule: true, default: () => jest.fn() })
);
jest.mock<Partial<typeof UseOpenUploadsModule>>(
  "components/apps/Uploads/useOpenUploads",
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

const fetched: string[] = [];
const fakeFetch = (url: string): Promise<Partial<Response>> => {
  fetched.push(url);

  return Promise.resolve({
    arrayBuffer: () =>
      Promise.resolve(
        Uint8Array.from(
          Buffer.from(
            JSON.stringify({
              date: "2026-11-04",
              sources: [{ name: "docs.autonomi.com" }],
            })
          )
        ).buffer
      ),
    ok: true,
  });
};

let container: HTMLDivElement;
let root: Root;
const toggleAI = jest.fn();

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

const render = async (
  element: React.JSX.Element = <AIChat toggleAI={toggleAI} />
): Promise<void> => {
  act(() =>
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>)
  );
  await settle();
};

const panel = (): HTMLElement =>
  container.querySelector<HTMLElement>("[role=dialog]") as HTMLElement;

const textArea = (): HTMLTextAreaElement =>
  container.querySelector("textarea") as HTMLTextAreaElement;

const chipText = (): string | undefined =>
  container.querySelector(".about .chip-text")?.textContent ?? undefined;

const removeButton = (): HTMLButtonElement | null =>
  container.querySelector<HTMLButtonElement>(
    `.about button[aria-label="${REMOVE_ABOUT_LABEL}"]`
  );

const truth = (): string[] =>
  [...container.querySelectorAll(".truth .part")].map(
    ({ textContent }) => textContent ?? ""
  );

const type = (text: string): void => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value"
    )?.set?.call(textArea(), text);
    textArea().dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const press = (key: string, target: Element = textArea()): void => {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
  });
};

const ask = async (text: string): Promise<void> => {
  type(text);
  press("Enter");
  await settle();
};

const shownMessages = (): string[] =>
  [...container.querySelectorAll(".conversation .message")].map(
    ({ textContent }) => textContent ?? ""
  );

const reopen = async (): Promise<void> => {
  act(() => root.unmount());
  root = createRoot(container);
  await render();
};

const prompts = (): {
  id: number;
  messages: { content: string; role: string }[];
}[] =>
  mockAiWorker.current.postMessage.mock.calls
    .map(([message]: unknown[]) => message)
    .filter(
      (message) =>
        typeof message === "object" &&
        message !== undefined &&
        "messages" in (message as object)
    ) as {
    id: number;
    messages: { content: string; role: string }[];
  }[];

const systemOf = (at = -1): string =>
  prompts().at(at)?.messages[0].content ?? "";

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

const hit = (path: string, text: string, rank = 1, ord = 1): PassageHit => ({
  ord,
  path,
  rank,
  text,
});

const dbViewerInFront = (): void => {
  mockWindows.stack = [AI_WINDOW_ID, DBVIEWER_WINDOW, EXPLORER_WINDOW];
  mockWindows.processes = {
    [DBVIEWER_WINDOW]: { title: "DBViewer", url: TRIPS } as Processes[string],
    [EXPLORER_WINDOW]: {
      title: "File Explorer",
      url: DOCS,
    } as Processes[string],
  };
};

const explorerInFront = (): void => {
  mockWindows.stack = [AI_WINDOW_ID, EXPLORER_WINDOW, DBVIEWER_WINDOW];
};

const updaterResult = (call: number): WindowStates =>
  mockSetWindowStates.mock.calls[call][0]({});

const luminance = (color: string): number => {
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255;

    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrast = (front: string): number =>
  (luminance(CHIP_COLORS.background) + 0.05) / (luminance(front) + 0.05);

const corner = (): CSSStyleDeclaration =>
  getComputedStyle(
    container.querySelector("section[aria-live]")?.parentElement as HTMLElement
  );

describe("the panel of Ant, the OS's helper", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, {
      requestAnimationFrame: (callback: FrameRequestCallback) =>
        setTimeout(() => callback(0), 0),
    });
    Object.assign(globalThis, { fetch: fakeFetch, TextDecoder });
    Object.defineProperty(Element.prototype, "scrollTo", {
      configurable: true,
      value: jest.fn(),
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockModels.length = 0;
    mockModels.push(installedModel());
    Object.assign(mockIndex, {
      files: 0,
      first: [],
      firstHits: [],
      hits: [],
      inFile: [],
      on: true,
      searched: [],
    });
    mockBuiltIn.available = false;
    mockInstall.snapshot = {};
    Object.assign(mockWindows, {
      foreground: "",
      processes: {},
      stack: [],
      state: {},
    });
    act(() => loadSettings({ antFiles: true }));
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
    delete (window as Global).initialAiPrompt;
    sessionStorage.clear();
  });

  afterAll(() => {
    delete (globalThis as { fetch?: unknown }).fetch;
  });

  describe("as a window", () => {
    it("is titled Ant, with New chat, the conversation style and Close in its title bar", async () => {
      await render();

      const style = panel().querySelector<HTMLSelectElement>(".header select");

      expect(panel().getAttribute("aria-label")).toBe("Ant");
      expect(
        [...panel().querySelectorAll(".header header, .header button")].map(
          (element) => element.getAttribute("aria-label") ?? element.textContent
        )
      ).toStrictEqual(["Ant", "New chat", "Close"]);
      expect(style?.getAttribute("aria-label")).toBe("Conversation style");
      expect(
        [...(style?.options ?? [])].map(({ textContent }) => textContent)
      ).toStrictEqual(["Creative", "Balanced", "Precise"]);
    });

    it("opens 380 by 560 above the ant at the desktop's bottom right, moved by its title bar, resized by its edges", async () => {
      await render();

      expect(mockRnd.props).toMatchObject({
        dragHandleClassName: "ant-titlebar",
        minHeight: 320,
        minWidth: 300,
        position: {
          x: window.innerWidth - 380 - 16,
          y: window.innerHeight - 30 - 560 - 12 - 64,
        },
        size: { height: 560, width: 380 },
      });
      expect(
        Object.values(mockRnd.props?.enableResizing as object)
      ).toStrictEqual(Array.from({ length: 8 }, () => true));
      expect(
        panel().querySelector(".ant-titlebar")?.classList.contains("header")
      ).toBe(true);
    });

    it("keeps its place and size with the session when moved or resized, and opens there next time", async () => {
      await render();
      act(() => {
        mockRnd.props?.onDragStop?.({} as never, { x: 100, y: 50 } as never);
      });
      act(() => {
        mockRnd.props?.onResizeStop?.(
          {} as never,
          "bottomRight",
          { style: { height: "600px", width: "420px" } } as never,
          { height: 40, width: 40 },
          { x: 90, y: 40 }
        );
      });

      const moved = updaterResult(0);
      const resized = updaterResult(1);

      act(() => root.unmount());
      root = createRoot(container);
      mockWindows.state = resized[AI_WINDOW_ID];
      await render();

      expect(moved).toStrictEqual({
        [AI_WINDOW_ID]: {
          position: { x: 100, y: 50 },
          size: { height: 560, width: 380 },
        },
      });
      expect(resized[AI_WINDOW_ID]).toStrictEqual({
        position: { x: 90, y: 40 },
        size: { height: 600, width: 420 },
      });
      expect(mockRnd.props).toMatchObject({
        position: { x: 90, y: 40 },
        size: { height: 600, width: 420 },
      });
    });
  });

  describe("its About chip", () => {
    it("names the window in front: its file in its app", async () => {
      dbViewerInFront();
      await render();

      expect(container.querySelector(".about-label")?.textContent).toBe(
        ABOUT_LABEL
      );
      expect(chipText()).toBe("trips.sqlite in DBViewer");
      expect(
        container.querySelector(".about .chip")?.getAttribute("title")
      ).toBe(TRIPS);
      expect(removeButton()).not.toBeNull();
    });

    it("names a folder in File Explorer, and is not there without a window in front or while Settings turned it off", async () => {
      dbViewerInFront();
      explorerInFront();
      await render();

      const folder = chipText();

      mockWindows.stack = [AI_WINDOW_ID];
      await render(<AIChat key="alone" toggleAI={toggleAI} />);

      const alone = chipText();

      dbViewerInFront();
      act(() => loadSettings({ antChip: false, antFiles: true }));
      await render(<AIChat key="off" toggleAI={toggleAI} />);

      expect(folder).toBe("Documents in File Explorer");
      expect(alone).toBeUndefined();
      expect(container.querySelector(".about")).toBeNull();
    });

    it("goes with its × until another window is in front, and comes back for this one after", async () => {
      dbViewerInFront();
      await render();
      act(() => removeButton()?.click());

      const removed = chipText();

      explorerInFront();
      await render(<AIChat toggleAI={toggleAI} />);

      const other = chipText();

      dbViewerInFront();
      await render(<AIChat toggleAI={toggleAI} />);

      expect(removed).toBeUndefined();
      expect(other).toBe("Documents in File Explorer");
      expect(chipText()).toBe("trips.sqlite in DBViewer");
    });

    it("has its words and its × stand out from it", () => {
      expect(contrast(CHIP_COLORS.text)).toBeGreaterThan(4.5);
      expect(contrast(CHIP_COLORS.remove)).toBeGreaterThan(4.5);
    });
  });

  describe("a question asked with the chip", () => {
    it("tells the model, after Ant's persona, what the user is looking at", async () => {
      dbViewerInFront();
      await render();
      await ask("How many trips are there?");

      expect(
        systemOf().startsWith(
          `${ANT_PERSONA}\n\nThe user is looking at trips.sqlite in DBViewer.\n\n`
        )
      ).toBe(true);
    });

    it("has the file's passages first, then the rest by rank", async () => {
      mockIndex.hits = [
        hit(LISBON, "Tram 28 leaves Martim Moniz at nine", 9),
        hit(`${DOCS}/porto.md`, "Porto by train", 3),
      ];
      mockIndex.inFile = [hit(TRIPS, "trips: Lisbon, 4 days", 1)];
      dbViewerInFront();
      await render();
      await ask("lisbon trips");

      const system = systemOf();

      expect(mockIndex.searched).toContainEqual(
        expect.objectContaining({ within: TRIPS })
      );
      expect(system).toContain(
        `${PASSAGES_START}\n[1] ${TRIPS}\ntrips: Lisbon, 4 days\n\n[2] ${LISBON}\nTram 28 leaves Martim Moniz at nine`
      );
    });

    it("has the file's first passages first when none of its passages match", async () => {
      mockIndex.hits = [hit(LISBON, "Tram 28", 9)];
      mockIndex.firstHits = [
        hit(TRIPS, "trips.sqlite · Documents", 0, 0),
        hit(TRIPS, "tables: trips, cities", 0, 1),
      ];
      dbViewerInFront();
      await render();
      await ask("lisbon trips");

      expect(mockIndex.first).toStrictEqual([TRIPS]);
      expect(systemOf()).toContain(
        `[1] ${TRIPS}\ntrips.sqlite · Documents\n\n[2] ${TRIPS}\ntables: trips, cities\n\n[3] ${LISBON}`
      );
    });

    it("searches no file while Ant does not read the user's files, and still says what the user is looking at", async () => {
      mockIndex.on = false;
      act(() => loadSettings({}));
      dbViewerInFront();
      await render();
      await ask("lisbon trips");

      expect(mockIndex.searched).toStrictEqual([]);
      expect(mockIndex.first).toStrictEqual([]);
      expect(systemOf()).toContain(
        "The user is looking at trips.sqlite in DBViewer."
      );
    });

    it("is about nothing in front once the chip's × was pressed", async () => {
      mockIndex.hits = [hit(LISBON, "Tram 28", 9)];
      dbViewerInFront();
      await render();
      act(() => removeButton()?.click());
      await ask("lisbon trips");

      expect(systemOf()).not.toContain("The user is looking at");
      expect(mockIndex.searched.some(({ within }) => within)).toBe(false);
    });

    it("offers the upload price of the file in front for a question about sharing it", async () => {
      dbViewerInFront();
      await render();
      await ask("How do I share this with someone?");
      await answer("Upload it, then copy its address.");

      expect(
        [...container.querySelectorAll(".ai .ant-action")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual(["Show the upload price of trips.sqlite"]);
    });
  });

  describe("its question box", () => {
    it("clears what is typed at Escape, and closes the panel at a second Escape", async () => {
      await render();
      type("half a question");
      press("Escape");

      const cleared = textArea().value;
      const closedAfterOne = toggleAI.mock.calls.length;

      press("Escape");

      expect(cleared).toBe("");
      expect(closedAfterOne).toBe(0);
      expect(toggleAI).toHaveBeenCalledTimes(1);
    });

    it("has Stop beside it while an answer comes, which stops the answer; Send comes back", async () => {
      await render();
      await ask("When does the tram leave?");

      const stop =
        container.querySelector<HTMLButtonElement>(".composer .stop");
      const stopLabel = stop?.getAttribute("aria-label");
      const sendWhileAnswering = container.querySelector(".composer .submit");
      const [{ id }] = prompts();

      act(() => stop?.click());

      expect(stopLabel).toBe(STOP_LABEL);
      expect(sendWhileAnswering).toBeNull();
      expect(mockAiWorker.current.postMessage).toHaveBeenCalledWith({
        cancel: id,
      });
      expect(
        container.querySelector(".composer .submit")?.getAttribute("aria-label")
      ).toBe(SEND_LABEL);
    });

    it("comes after the chip's × and the conversation, and Send after it, as the focus goes", async () => {
      mockIndex.hits = [hit(LISBON, "Tram 28", 9)];
      dbViewerInFront();
      await render();
      await ask("When does the tram leave?");
      await answer("At nine.");

      const order = [
        ...panel().querySelectorAll<HTMLElement>("button, select, textarea"),
      ];
      const at = (element: Element | null): number =>
        order.indexOf(element as HTMLElement);

      expect(at(panel().querySelector(".header select"))).toBeLessThan(
        at(removeButton())
      );
      expect(at(removeButton())).toBeLessThan(
        at(panel().querySelector(".conversation .source"))
      );
      expect(at(panel().querySelector(".conversation .source"))).toBeLessThan(
        at(textArea())
      );
      expect(at(textArea())).toBeLessThan(
        at(panel().querySelector(".composer .submit"))
      );
    });
  });

  describe("with Remember chats", () => {
    it("keeps the chat in the tab's session storage and brings it back when the panel opens again", async () => {
      act(() => loadSettings({ antFiles: true, antRememberChats: true }));
      await render();
      await ask("When does the tram leave?");
      await answer("At nine.");
      await reopen();

      expect(shownMessages()).toStrictEqual([
        "When does the tram leave?",
        "At nine.",
      ]);
      expect(sessionStorage.getItem(CHATS_STORAGE_KEY)).toContain("At nine.");
    });

    it("keeps nothing while it is off: the chat goes with the panel, and there is no New chat menu", async () => {
      await render();
      await ask("When does the tram leave?");
      await answer("At nine.");

      const menu = container.querySelector(
        `button[aria-label="${CHAT_MENU_LABEL}"]`
      );

      await reopen();

      expect(menu).toBeNull();
      expect(shownMessages()).toStrictEqual([]);
      expect(sessionStorage.getItem(CHATS_STORAGE_KEY)).toBeNull();
    });

    it("forgets every chat from New chat's menu, the one on show too, the focus back in the box", async () => {
      act(() => loadSettings({ antFiles: true, antRememberChats: true }));
      await render();
      await ask("When does the tram leave?");
      await answer("At nine.");

      const menuButton = container.querySelector<HTMLButtonElement>(
        `button[aria-label="${CHAT_MENU_LABEL}"]`
      );

      act(() => menuButton?.click());

      const item = container.querySelector<HTMLButtonElement>(
        "[role=menu] [role=menuitem]"
      );
      const focusedItem = document.activeElement === item;

      act(() => item?.click());

      expect([item?.textContent, focusedItem]).toStrictEqual([
        FORGET_CHATS_LABEL,
        true,
      ]);
      expect(shownMessages()).toStrictEqual([]);
      expect(sessionStorage.getItem(CHATS_STORAGE_KEY)).toBeNull();
      expect(document.activeElement).toBe(textArea());
    });

    it("closes New chat's menu at Escape, and the panel stays open", async () => {
      act(() => loadSettings({ antFiles: true, antRememberChats: true }));
      await render();
      act(() =>
        container
          .querySelector<HTMLButtonElement>(
            `button[aria-label="${CHAT_MENU_LABEL}"]`
          )
          ?.click()
      );
      press(
        "Escape",
        container.querySelector("[role=menuitem]") as HTMLElement
      );

      expect(container.querySelector("[role=menu]")).toBeNull();
      expect(toggleAI).not.toHaveBeenCalled();
    });

    it("keeps the chat on show when Remember chats is turned off: only the stored copy goes", async () => {
      act(() => loadSettings({ antFiles: true, antRememberChats: true }));
      await render();
      await ask("When does the tram leave?");
      await answer("At nine.");
      act(() => loadSettings({ antFiles: true }));
      act(() => dropKeptChat());

      expect(shownMessages()).toStrictEqual([
        "When does the tram leave?",
        "At nine.",
      ]);
      expect(sessionStorage.getItem(CHATS_STORAGE_KEY)).toBeNull();
    });

    it("starts anew when the chats are cleared from Settings", async () => {
      act(() => loadSettings({ antFiles: true, antRememberChats: true }));
      await render();
      await ask("When does the tram leave?");
      await answer("At nine.");
      act(() => forgetChats());

      expect(shownMessages()).toStrictEqual([]);
    });
  });

  describe("what answers", () => {
    it("is the installed model, even where the browser has its own AI and Settings lets Ant use it", async () => {
      mockBuiltIn.available = true;
      act(() => loadSettings({ antBuiltIn: true, antFiles: true }));
      await render();
      await ask("When does the tram leave?");

      expect(prompts()).toHaveLength(1);
      expect(truth()[0]).toBe("Runs on this device · Qwen3 1.7B");
    });

    it("is not the browser's own AI unless Settings lets Ant use it: without a model, the chat says one is needed", async () => {
      mockBuiltIn.available = true;
      mockModels.length = 0;
      await render();
      await ask("When does the tram leave?");

      expect(container.querySelector(".needs-model")).not.toBeNull();
      expect(shownMessages().at(-1)).toBe(NEEDS_MODEL_TEXT);
      expect(truth()[0]).toBe("Runs on this device · no model installed");
    });
  });

  describe("its line of truth", () => {
    it("says that Ant runs on this device, the model it answers with, how many files it read and its documentation's date", async () => {
      mockIndex.files = 418;
      await render();

      expect(truth()).toStrictEqual([
        "Runs on this device · Qwen3 1.7B",
        "418 files indexed · docs of 2026-11-04",
      ]);
      expect(container.querySelector(".truth")?.textContent).toBe(
        "Runs on this device · Qwen3 1.7B · 418 files indexed · docs of 2026-11-04"
      );
    });

    it("says no model is installed, or that one is being installed and how far, or that the browser's own AI answers", async () => {
      mockModels.length = 0;
      act(() => loadSettings({ antDocs: false }));
      await render();

      const none = truth();

      mockInstall.snapshot = {
        active: {
          cancelling: false,
          id: "qwen2.5-3b-instruct",
          name: "Qwen2.5 3B Instruct",
          pausing: false,
          progress: {
            bytesDone: 37,
            connecting: false,
            file: "params_shard_0.bin",
            fileCount: 9,
            fileIndex: 3,
            rate: 0,
            totalBytes: 100,
          },
        },
      };
      await render(<AIChat key="installing" toggleAI={toggleAI} />);

      const installing = truth()[0];

      mockInstall.snapshot = {};
      mockBuiltIn.available = true;
      act(() => loadSettings({ antBuiltIn: true, antDocs: false }));
      await render(<AIChat key="built-in" toggleAI={toggleAI} />);

      expect(none).toStrictEqual([
        "Runs on this device · no model installed",
        "files not read · docs off",
      ]);
      expect(installing).toBe(
        "Runs on this device · installing Qwen2.5 3B Instruct, 37%"
      );
      expect(truth()[0]).toBe("Runs on this device · browser's built-in AI");
    });
  });

  describe("beside the desktop", () => {
    it("tells the ant on the desktop it is open, thinking an answer out, telling it, and done", async () => {
      await render();

      const opened = antActivity().open;

      type("When?");
      press("Enter");

      const thinking = antActivity().phase;

      await settle();
      act(() => {
        mockOnWorkerMessage.current?.({
          data: { id: prompts()[0].id, text: "At" },
        } as MessageEvent<WorkerResponse>);
      });

      const talking = antActivity().phase;

      await answer("At nine.");

      const done = antActivity().phase;

      act(() => root.unmount());
      root = createRoot(container);

      expect([opened, thinking, talking, done]).toStrictEqual([
        true,
        "thinking",
        "talking",
        "idle",
      ]);
      expect(antActivity().open).toBe(false);
    });

    it("has the OS's notices and upload widget give way to it while it is open and has the focus, so that they never cover its box", async () => {
      await render(<Corner />);

      const elsewhere = corner().zIndex;

      act(() => setAntPanelOpen(true));
      mockWindows.foreground = AI_WINDOW_ID;
      await render(<Corner key="panel" />);

      const inFront = corner().zIndex;

      act(() => setAntPanelOpen(false));

      expect(elsewhere).toBe("9000");
      expect(inFront).toBe("0");
      expect(corner().zIndex).toBe("9000");
    });

    it("comes above the ant on the desktop while it has the focus, and goes back among the windows without it", async () => {
      await render();

      const focused = mockRnd.props?.style?.zIndex;

      act(() => textArea().blur());

      expect(focused).toBe(8501);
      expect(mockRnd.props?.style?.zIndex).toBe(1);
    });

    it("asks nothing of the network but the documentation's date, from the OS's own files", async () => {
      const opened = jest.spyOn(XMLHttpRequest.prototype, "open");
      const sockets = jest.spyOn(window, "WebSocket");

      dbViewerInFront();
      await render();
      await ask("How do I share this?");
      await answer("Upload it.");
      act(() => removeButton()?.click());
      type("and now?");
      press("Escape");
      press("Escape");

      expect(fetched.length).toBeGreaterThan(0);
      expect([...new Set(fetched)]).toStrictEqual([SNAPSHOT_URL]);
      expect(opened).not.toHaveBeenCalled();
      expect(sockets).not.toHaveBeenCalled();
    });
  });
});
