import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { takeAskedSettingsSection } from "components/apps/Settings/sections";
import { openSettingsAt } from "components/apps/Settings/settingsOpener";
import {
  SETTINGS_PID,
  useSettingsOpener,
} from "components/apps/Settings/useOpenSettings";
import type * as SignInDialogModule from "components/system/SignInDialog";
import Taskbar from "components/system/Taskbar";
import type * as ClockModule from "components/system/Taskbar/Clock";
import type * as FilesButtonModule from "components/system/Taskbar/Files/FilesButton";
import type * as SearchButtonModule from "components/system/Taskbar/Search/SearchButton";
import SettingsButton, {
  connectionsTooltip,
  SETTINGS_TITLE,
} from "components/system/Taskbar/SettingsButton";
import type * as StartButtonModule from "components/system/Taskbar/StartButton";
import type * as SyncWarningModule from "components/system/Taskbar/SyncWarning";
import type * as TaskbarEntriesModule from "components/system/Taskbar/TaskbarEntries";
import type * as TaskbarContextMenuModule from "components/system/Taskbar/useTaskbarContextMenu";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as WindowAI from "hooks/useWindowAI";
import defaultTheme from "styles/defaultTheme";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const mockOpen = jest.fn();
const mockMinimize = jest.fn();
const mockSetForegroundId = jest.fn();
const mockProcessesRef: { current: Record<string, object> } = { current: {} };

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcessesRef.current as unknown as ReturnType<
      typeof ProcessContext.getProcesses
    >,
  useProcessesActions: () =>
    ({
      minimize: mockMinimize,
      open: mockOpen,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useAiEnabled: () => false,
  useSessionActions: () =>
    ({
      setForegroundId: mockSetForegroundId,
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));
jest.mock<Partial<typeof TaskbarContextMenuModule>>(
  "components/system/Taskbar/useTaskbarContextMenu",
  () => ({
    __esModule: true,
    default: () => ({}) as ReturnType<typeof TaskbarContextMenuModule.default>,
  })
);
jest.mock<Partial<typeof WindowAI>>("hooks/useWindowAI", () => ({
  useShowAI: () => false,
  useWindowAI: () => "unavailable",
}));

jest.mock<Partial<typeof StartButtonModule>>(
  "components/system/Taskbar/StartButton",
  () => ({
    __esModule: true,
    default: (): React.JSX.Element => <i data-part="start" />,
  })
);
jest.mock<Partial<typeof FilesButtonModule>>(
  "components/system/Taskbar/Files/FilesButton",
  () => ({
    __esModule: true,
    default: ((): React.JSX.Element => (
      <i data-part="files" />
    )) as unknown as typeof FilesButtonModule.default,
  })
);
jest.mock<Partial<typeof SearchButtonModule>>(
  "components/system/Taskbar/Search/SearchButton",
  () => ({
    __esModule: true,
    default: (): React.JSX.Element => <i data-part="search" />,
  })
);
jest.mock<Partial<typeof TaskbarEntriesModule>>(
  "components/system/Taskbar/TaskbarEntries",
  () => ({
    __esModule: true,
    default: (): React.JSX.Element => <i data-part="entries" />,
  })
);
jest.mock<Partial<typeof SyncWarningModule>>(
  "components/system/Taskbar/SyncWarning",
  () => ({
    __esModule: true,
    default: ((): React.JSX.Element => (
      <i data-part="warning" />
    )) as unknown as typeof SyncWarningModule.default,
  })
);
jest.mock<Partial<typeof ClockModule>>(
  "components/system/Taskbar/Clock",
  () => ({
    __esModule: true,
    default: (): React.JSX.Element => <i data-part="clock" />,
  })
);
jest.mock<Partial<typeof SignInDialogModule>>(
  "components/system/SignInDialog",
  () => ({
    SignInDialog: (): React.JSX.Element => <i data-part="signIn" />,
  })
);

const Desktop = (): React.JSX.Element => {
  useSettingsOpener();

  return <i hidden />;
};

let container: HTMLDivElement;
let root: Root;

const render = (element: React.ReactElement): void => {
  act(() =>
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>)
  );
};

const gear = (): HTMLButtonElement | null =>
  container.querySelector(`button[title=${SETTINGS_TITLE}]`);

const showGear = (hasAI = false): void =>
  render(<SettingsButton clockWidth={70} hasAI={hasAI} />);

describe("the taskbar's Settings gear", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mockProcessesRef.current = {};
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it("is a button titled Settings, a gear the keyboard reaches", () => {
    showGear();

    expect(gear()?.getAttribute("aria-label")).toBe("Settings");
    expect(gear()?.type).toBe("button");
    expect(gear()?.getAttribute("tabindex")).toBe("0");
    expect(gear()?.querySelector("svg path")?.getAttribute("fill-rule")).toBe(
      "evenodd"
    );
  });

  it("shows a small mark while Connections are not all, its tooltip naming the level, and none under all", () => {
    loadSettings({ connections: "autonomi" });
    showGear();

    const button = container.querySelector("button");
    const autonomi = [
      button?.title,
      button?.getAttribute("aria-label"),
      Boolean(button?.querySelector(".connections-mark[aria-hidden=true]")),
    ];

    act(() => setSetting("connections", "none"));

    const none = [
      button?.title,
      button?.querySelector(".connections-mark") !== null,
    ];

    act(() => setSetting("connections", "all"));

    expect(autonomi).toStrictEqual([
      "Connections: Autonomi network only",
      "Settings, Connections: Autonomi network only",
      true,
    ]);
    expect(none).toStrictEqual(["Connections: none", true]);
    expect([
      connectionsTooltip("autonomi"),
      connectionsTooltip("none"),
    ]).toStrictEqual([
      "Connections: Autonomi network only",
      "Connections: none",
    ]);
    expect([
      gear()?.getAttribute("aria-label"),
      gear()?.querySelector(".connections-mark") === null,
    ]).toStrictEqual([SETTINGS_TITLE, true]);
    act(() => resetSettings());
  });

  it("opens the Settings window when pressed", () => {
    showGear();
    act(() => gear()?.click());

    expect(mockOpen).toHaveBeenCalledWith(SETTINGS_PID);
    expect(SETTINGS_PID).toBe("Settings");
    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("brings a running Settings window back from the taskbar and to the front, once the click is over", () => {
    mockProcessesRef.current = { [SETTINGS_PID]: { minimized: true } };
    showGear();
    act(() => gear()?.click());

    const before = mockSetForegroundId.mock.calls.length;

    act(() => jest.runAllTimers());

    expect(before).toBe(0);
    expect(mockMinimize).toHaveBeenCalledWith(SETTINGS_PID);
    expect(mockSetForegroundId).toHaveBeenCalledWith(SETTINGS_PID);
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("lets what React does not draw open Settings at a section, once the desktop has said how, and no longer after", () => {
    act(() => root.render(<Desktop />));
    openSettingsAt("Network");

    const asked = takeAskedSettingsSection();

    act(() => root.render(<i />));
    openSettingsAt("About");

    expect(asked).toBe("Network");
    expect(mockOpen.mock.calls).toStrictEqual([[SETTINGS_PID]]);
    expect(takeAskedSettingsSection()).toBeUndefined();
  });

  it("opens a new window in place of one that is closing", () => {
    mockProcessesRef.current = { [SETTINGS_PID]: { closing: true } };
    showGear();
    act(() => gear()?.click());

    expect(mockOpen).toHaveBeenCalledWith(SETTINGS_PID);
  });

  it("is just left of the clock, which is left of the AI button where there is one", () => {
    showGear();

    const withoutAI = getComputedStyle(gear() as HTMLElement).right;

    showGear(true);

    expect([
      withoutAI,
      getComputedStyle(gear() as HTMLElement).right,
    ]).toStrictEqual(["calc(80px)", "calc(120px)"]);
  });

  it("is on the taskbar, after the warning of the files to update and before the clock", () => {
    render(<Taskbar />);

    const parts = [
      ...(container.querySelector("nav[aria-label=Taskbar]")?.children ?? []),
    ].map((element) =>
      element instanceof HTMLElement
        ? (element.dataset.part ?? element.title)
        : ""
    );

    expect(parts).toStrictEqual([
      "start",
      "files",
      "search",
      "entries",
      "warning",
      "Settings",
      "clock",
    ]);
  });
});
