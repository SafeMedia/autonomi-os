import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as TerminalConfig from "components/apps/Terminal/config";
import type * as TerminalFunctions from "components/apps/Terminal/functions";
import { type LocalEcho } from "components/apps/Terminal/types";
import type * as CommandInterpreter from "components/apps/Terminal/useCommandInterpreter";
import useTerminal from "components/apps/Terminal/useTerminal";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as ResizeObserverHook from "hooks/useResizeObserver";
import type * as Functions from "utils/functions";


type Echo = Pick<LocalEcho, "handleCursorInsert" | "history" | "println"> & {
  read: jest.Mock<Promise<string>, [string]>;
};

const mockProcessCommand = jest.fn<Promise<string>, [string]>(() =>
  Promise.resolve("")
);
const mockCommandRef = { current: mockProcessCommand };
const mockProcess = { closing: false, libs: [] };
const mockSetUrl = jest.fn<void, [string, string]>();
const mockActions = { url: mockSetUrl };
const mockFileSystem = { readdir: () => Promise.resolve([]) };

jest.mock<Partial<typeof CommandInterpreter>>(
  "components/apps/Terminal/useCommandInterpreter",
  () => ({
    __esModule: true,
    default: (() =>
      mockCommandRef) as unknown as typeof CommandInterpreter.default,
  })
);
jest.mock<Partial<typeof TerminalConfig>>(
  "components/apps/Terminal/config",
  () => ({ config: { cols: 70, rows: 20 }, PROMPT_CHARACTER: ">" })
);
jest.mock<Partial<typeof TerminalFunctions>>(
  "components/apps/Terminal/functions",
  () => ({ autoComplete: jest.fn(), readClipboardToTerminal: jest.fn() })
);
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFileSystem as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    mockProcess as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    mockActions as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => "Terminal",
}));
jest.mock<Partial<typeof ResizeObserverHook>>(
  "hooks/useResizeObserver",
  () => ({
    __esModule: true,
    default: jest.fn() as typeof ResizeObserverHook.default,
  })
);
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  loadFiles: () => Promise.resolve(),
}));

let echo: Echo | undefined;
let enterLine: ((line: string) => void) | undefined;

const fakeLocalEcho = (): Echo => ({
  handleCursorInsert: jest.fn(),
  history: { entries: [] },
  println: jest.fn(),
  read: jest.fn<Promise<string>, [string]>(
    () =>
      new Promise<string>((resolve) => {
        enterLine = resolve;
      })
  ),
});

const fakeTerminal = (): Record<string, unknown> => ({
  clearSelection: jest.fn(),
  dispose: jest.fn(),
  focus: jest.fn(),
  getSelection: () => "",
  loadAddon: jest.fn(),
  onKey: () => ({ dispose: jest.fn() }),
  open: jest.fn(),
  textarea: document.createElement("textarea"),
});

const TerminalWindow: FC<{ file: string }> = ({ file }) => {
  const containerRef = useRef<HTMLDivElement>(document.createElement("div"));
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState(file);

  mockSetUrl.mockImplementation((_id, value) => setUrl(value));

  useTerminal({ containerRef, id: "Terminal", loading, setLoading, url });

  return <span hidden />;
};

let root: Root | undefined;

const openWithTerminal = async (file: string): Promise<void> => {
  await act(() => {
    root = createRoot(document.createElement("div"));
    root.render(<TerminalWindow file={file} />);

    return Promise.resolve();
  });
};

describe("files opened with the terminal", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.Terminal = jest.fn(fakeTerminal) as unknown as Window["Terminal"];
    window.FitAddon = {
      FitAddon: jest.fn(() => ({ fit: jest.fn() })),
    } as unknown as Window["FitAddon"];
    window.LocalEchoController = jest.fn(() => {
      echo = fakeLocalEcho();

      return echo;
    }) as unknown as Window["LocalEchoController"];
    window.matchMedia = jest.fn((media: string) => ({
      matches: false,
      media,
    })) as unknown as typeof window.matchMedia;
  });

  beforeEach(() => {
    echo = undefined;
    enterLine = undefined;
    mockProcessCommand.mockClear();
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
  });

  afterAll(() => {
    delete window.Terminal;
    delete window.FitAddon;
    delete window.LocalEchoController;
  });

  it.each([
    ["a Python file", "/Users/Public/Desktop/setup.py", "py"],
    ["a WebAssembly module", "/Users/Public/Desktop/update.wasm", "wapm"],
  ])("does not run %s it was opened with", async (_label, file, command) => {
    await openWithTerminal(file);

    expect(mockProcessCommand).not.toHaveBeenCalled();
    expect(echo?.read).toHaveBeenCalledTimes(1);
    expect(echo?.handleCursorInsert).toHaveBeenCalledWith(`${command} ${file}`);
    expect(echo?.handleCursorInsert).toHaveBeenCalledTimes(1);
  });

  it("quotes a path with spaces at the prompt", async () => {
    await openWithTerminal("/Users/Public/My Scripts/setup.py");

    expect(mockProcessCommand).not.toHaveBeenCalled();
    expect(echo?.handleCursorInsert).toHaveBeenCalledWith(
      'py "/Users/Public/My Scripts/setup.py"'
    );
  });

  it("greets with the OS's author and licence, as Settings' About says them", async () => {
    await openWithTerminal("");

    expect(echo?.println).toHaveBeenCalledWith("By safemedia. MIT License.");
    expect(mockProcessCommand).not.toHaveBeenCalled();
  });

  it("runs the command once the user presses Enter", async () => {
    await openWithTerminal("/Users/Public/Desktop/setup.py");
    await act(() => {
      enterLine?.("py /Users/Public/Desktop/setup.py");

      return Promise.resolve();
    });

    expect(mockProcessCommand).toHaveBeenCalledTimes(1);
    expect(mockProcessCommand).toHaveBeenCalledWith(
      "py /Users/Public/Desktop/setup.py"
    );
  });
});
