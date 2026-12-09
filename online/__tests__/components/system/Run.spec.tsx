import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Run from "components/system/Dialogs/Run";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import { getNotices } from "components/system/Notices/functions";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { INTERNET_OFF_TEXT } from "utils/connections";
import type * as Functions from "utils/functions";
import { loadSettings, resetSettings } from "utils/settings";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";

const mockOpen = jest.fn();
const mockCloseWithTransition = jest.fn();
const mockSetRunHistory = jest.fn();
const mockNotFound = jest.fn<void, [string]>();

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({}) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({
      closeWithTransition: mockCloseWithTransition,
      open: mockOpen,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      exists: () => Promise.resolve(false),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => "Run",
  useRunHistory: () => [],
  useSessionActions: () =>
    ({
      setRunHistory: mockSetRunHistory,
      updateRecentFiles: jest.fn(),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));
jest.mock<Partial<typeof UseFileDropModule>>(
  "components/system/Files/FileManager/useFileDrop",
  () => ({
    __esModule: true,
    default: () =>
      ({}) as unknown as ReturnType<typeof UseFileDropModule.default>,
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: () => <img alt="" />,
}));
jest.mock<Partial<typeof Functions>>("utils/functions", () => ({
  ...jest.requireActual<typeof Functions>("utils/functions"),
  notFound: (resource: string) => mockNotFound(resource),
}));

let container: HTMLDivElement;
let root: Root;

const run = async (text: string): Promise<void> => {
  const input = container.querySelector("input");

  if (!input) throw new Error("No field");

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, text);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
    );
  });
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

describe("the Run box", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Run id="Run" />
        </ThemeProvider>
      )
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    ["an address", ADDRESS],
    ["an address with 0x, in capitals", `0x${ADDRESS.toUpperCase()}`],
    ["an autonomi:// link", `autonomi://${ADDRESS}`],
    ["an ant:// link", `ant://${ADDRESS}`],
  ])("opens %s in the Autonomi Browser", async (_label, text) => {
    await run(text);

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
      url: ADDRESS,
    });
    expect(mockCloseWithTransition).toHaveBeenCalledWith("Run");
    expect(mockSetRunHistory).toHaveBeenCalledTimes(1);
  });

  it("opens the Autonomi Browser named with an address after it", async () => {
    await run(`AutonomiBrowser ${ADDRESS}`);

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
      url: ADDRESS,
    });
  });

  it("finds nothing for what is not an address", async () => {
    await run(`autonomi://${ADDRESS.slice(1)}`);

    expect(mockOpen).not.toHaveBeenCalled();
    expect(mockNotFound).toHaveBeenCalledWith(`autonomi://${ADDRESS.slice(1)}`);
  });

  it("fetches no IPFS address under Connections at autonomi: no gateway is tried, and a notice says why", async () => {
    const realFetch = globalThis.fetch;
    const fetches = jest.fn();

    loadSettings({ connections: "autonomi" });
    Object.assign(globalThis, { fetch: fetches });

    try {
      await run(
        "ipfs://bafybeibwzifw52ttrkqlikfzext5akxu7lz4xiwjgwzmqcpdzmp3n5vnbe"
      );

      expect(fetches).not.toHaveBeenCalled();
      expect(mockOpen).not.toHaveBeenCalled();
      expect(
        getNotices().map(({ text, title }) => [title, text])
      ).toContainEqual(["Run", INTERNET_OFF_TEXT]);
    } finally {
      Object.assign(globalThis, { fetch: realFetch });
      resetSettings();
    }
  });

  it("finds nothing for a nostr: address, which only Messenger opened", async () => {
    await run("nostr:npub1example");

    expect(mockOpen).not.toHaveBeenCalled();
    expect(mockNotFound).toHaveBeenCalledWith("nostr:npub1example");
  });
});
