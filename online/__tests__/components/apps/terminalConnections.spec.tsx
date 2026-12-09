import { type FSModule } from "browserfs/dist/node/core/FS";
import { act, type RefObject, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import loadWapm from "components/apps/Terminal/loadWapm";
import processGit from "components/apps/Terminal/processGit";
import { type CommandInterpreter } from "components/apps/Terminal/types";
import useCommandInterpreter from "components/apps/Terminal/useCommandInterpreter";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import defaultTheme from "styles/defaultTheme";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";


const mockFiles: Record<string, string> = {};
const mockMount = jest.fn(() => Promise.resolve());

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      createPath: jest.fn(() => Promise.resolve("x")),
      exists: (path: string) => Promise.resolve(path in mockFiles),
      mountHttpRequestFs: () => mockMount(),
      readdir: () => Promise.resolve([]),
      readFile: (path: string) => Promise.resolve(Buffer.from(mockFiles[path])),
      updateFolder: jest.fn(),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
  useFs: () => ({}) as ReturnType<typeof FileSystemContext.useFs>,
  useRootFs: () => ({}) as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcessesActions: () =>
    ({
      closeWithTransition: jest.fn(),
      open: jest.fn(),
      title: jest.fn(),
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({
      setIconPositions: jest.fn(),
      updateRecentFiles: jest.fn(),
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));

const realFetch = globalThis.fetch;
const fetches = jest.fn((_url: unknown) =>
  Promise.resolve({
    json: () => Promise.resolve({ Answer: [] }),
    text: () => Promise.resolve("ip=1.2.3.4\n"),
  } as unknown as Response)
);

let root: Root;
const held: { interpreter?: RefObject<CommandInterpreter> } = {};

const Host: FC<{
  onReady: (interpreter: RefObject<CommandInterpreter>) => void;
}> = ({ onReady }) => {
  const interpreter = useCommandInterpreter("Terminal", { current: "/" });

  useEffect(() => onReady(interpreter), [interpreter, onReady]);

  return <i hidden />;
};

const run = async (command: string): Promise<string[]> => {
  const lines: string[] = [];

  const runCommand = held.interpreter?.current as unknown as (
    text: string,
    printLn: (line: string) => void,
    print: (text: string) => void
  ) => Promise<string>;

  await act(async () => {
    await runCommand(command, (line) => lines.push(line), jest.fn());
  });

  return lines;
};

const NETWORK_COMMANDS = [
  "ifconfig",
  "ipconfig",
  "whatsmyip",
  "nslookup example.org",
  "weather",
  "wttr",
  "ipfs get bafybeibwzifw52ttrkqlikfzext5akxu7lz4xiwjgwzmqcpdzmp3n5vnbe",
  "mount /web https://example.org/index.json",
];

describe("the Terminal's commands that reach the internet", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(globalThis, { fetch: fetches });

    const container = document.createElement("div");

    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Host
            onReady={(interpreter) => {
              held.interpreter = interpreter;
            }}
          />
        </ThemeProvider>
      )
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    loadSettings({ connections: "autonomi" });
  });

  afterEach(() => {
    resetSettings();
  });

  afterAll(() => {
    act(() => root.unmount());
    Object.assign(globalThis, { fetch: realFetch });
  });

  it.each(NETWORK_COMMANDS)(
    "print the sentence and ask nothing under autonomi: %s",
    async (command) => {
      await expect(run(command)).resolves.toStrictEqual([INTERNET_OFF_TEXT]);
      expect(fetches).not.toHaveBeenCalled();
      expect(mockMount).not.toHaveBeenCalled();
    }
  );

  it("say why a file named by an IPFS address is not fetched, whatever the command", async () => {
    loadSettings({ connections: "none" });

    await expect(
      run(
        "cat ipfs://bafybeibwzifw52ttrkqlikfzext5akxu7lz4xiwjgwzmqcpdzmp3n5vnbe"
      )
    ).resolves.toStrictEqual([INTERNET_OFF_TEXT]);
    expect(fetches).not.toHaveBeenCalled();
  });

  it("ask as before under all", async () => {
    loadSettings({ connections: "all" });
    await run("weather");
    await run("ifconfig");
    await run("nslookup example.org");

    expect(fetches.mock.calls.map(([url]) => String(url))).toStrictEqual([
      "https://wttr.in/?1nAF",
      "https://cloudflare.com/cdn-cgi/trace",
      "https://cloudflare-dns.com/dns-query?name=example.org",
    ]);
  });

  it("mount the OS's own folders under autonomi, which are no website", async () => {
    await run("mount /mine /System/index.json");

    expect(mockMount).toHaveBeenCalledTimes(1);
  });
});

describe("git and wapm, which reach the internet for some commands", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadSettings({ connections: "none" });
  });

  afterEach(() => {
    resetSettings();
  });

  it.each(["clone", "fetch", "pull", "push", "fastForward", "getRemoteInfo"])(
    "git %s prints the sentence under none and loads nothing",
    async (command) => {
      const lines: string[] = [];

      await processGit(
        [command, "https://example.org/repo.git"],
        "/",
        (line) => lines.push(line),
        {} as FSModule,
        jest.fn()
      );

      expect(lines).toStrictEqual([INTERNET_OFF_TEXT]);
    }
  );

  it("git version still says its version under none: it reaches nothing", async () => {
    const lines: string[] = [];

    await processGit(
      ["version"],
      "/",
      (line) => lines.push(line),
      {} as FSModule,
      jest.fn()
    );

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("wapm prints the sentence under none for a command of its registry, and asks nothing", async () => {
    const lines: string[] = [];

    await expect(
      loadWapm(["cowsay", "hello"], jest.fn(), (line) => lines.push(line))
    ).resolves.toStrictEqual([]);
    expect(lines).toStrictEqual([INTERNET_OFF_TEXT]);
    expect(fetches).not.toHaveBeenCalled();
  });
});
