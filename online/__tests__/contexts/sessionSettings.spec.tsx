import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as FileSystemContext from "contexts/fileSystem";
import { type SessionContextState } from "contexts/session/types";
import useSessionContextState from "contexts/session/useSessionContextState";
import { SESSION_FILE, TRANSITIONS_IN_MILLISECONDS } from "utils/constants";
import {
  DEFAULT_SETTINGS,
  getSettings,
  resetSettings,
  setSetting,
  settingsLoaded,
} from "utils/settings";


const mockSession: { text?: string } = {};
const mockWriteFile = jest.fn((_path: string, _data: string) =>
  Promise.resolve(true)
);

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      deletePath: () => Promise.resolve(true),
      lstat: () =>
        Promise.resolve({ blocks: mockSession.text === undefined ? 0 : 1 }),
      readdir: () => Promise.resolve([]),
      readFile: () => Promise.resolve(Buffer.from(mockSession.text ?? "")),
      writeFile: mockWriteFile,
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
  useRootFs: () => ({}) as ReturnType<typeof FileSystemContext.useRootFs>,
}));

const noState = (): SessionContextState =>
  ({ sortOrders: {} }) as unknown as SessionContextState;

const Probe = (): React.JSX.Element => {
  useSessionContextState(noState);

  return <span hidden />;
};

const writtenSession = (): Record<string, unknown> => {
  const [, data] =
    mockWriteFile.mock.calls.findLast(([path]) => path === SESSION_FILE) ?? [];

  return JSON.parse(data ?? "{}") as Record<string, unknown>;
};

const change = (): void => {
  act(() => setSetting("backUpListAfterUpload", true));
  act(() => {
    jest.advanceTimersByTime(1);
  });
};

describe("the OS's settings in its session", () => {
  let root: Root;

  const start = async (): Promise<void> => {
    root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(<Probe />);
      for (let turn = 0; turn < 20; turn += 1) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
      }
    });
    act(() => {
      jest.advanceTimersByTime(TRANSITIONS_IN_MILLISECONDS.WINDOW * 2);
    });
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    delete mockSession.text;
    mockWriteFile.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    act(() => resetSettings());
    jest.useRealTimers();
  });

  it("reads them from the session file as the session starts", async () => {
    mockSession.text = JSON.stringify({
      settings: { askToUploadAfterChange: true, askToUploadAsked: true },
    });
    await start();

    expect(settingsLoaded()).toBe(true);
    expect(getSettings()).toStrictEqual({
      ...DEFAULT_SETTINGS,
      askToUploadAfterChange: true,
      askToUploadAsked: true,
    });
  });

  it("writes a change back to the session file with the rest of the session, a later version's key kept", async () => {
    mockSession.text = JSON.stringify({
      runHistory: ["Terminal"],
      settings: { askToUploadAsked: true, laterKey: "kept" },
    });
    await start();

    const before = mockWriteFile.mock.calls.length;

    change();

    expect(before).toBe(0);
    expect(writtenSession()).toMatchObject({
      runHistory: ["Terminal"],
      settings: {
        ...DEFAULT_SETTINGS,
        askToUploadAsked: true,
        backUpListAfterUpload: true,
        laterKey: "kept",
      },
    });
  });

  it("starts from the defaults with a session written before there were settings, or none", async () => {
    mockSession.text = JSON.stringify({ runHistory: ["Terminal"] });
    await start();

    const fromOldSession = { ...getSettings() };

    act(() => root.unmount());
    act(() => resetSettings());
    delete mockSession.text;
    await start();
    change();

    expect(fromOldSession).toStrictEqual(DEFAULT_SETTINGS);
    expect(writtenSession().settings).toStrictEqual({
      ...DEFAULT_SETTINGS,
      backUpListAfterUpload: true,
    });
  });
});
