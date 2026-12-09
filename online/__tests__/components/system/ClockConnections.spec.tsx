import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as FileEntryFunctions from "components/system/Files/FileEntry/functions";
import { endNotice, getNotices } from "components/system/Notices/functions";
import Clock, { CLOCK_NOTICE_TITLE } from "components/system/Taskbar/Clock";
import type * as ClockMenuModule from "components/system/Taskbar/Clock/useClockContextMenu";
import type * as SessionContext from "contexts/session";
import { type ClockSource } from "contexts/session/types";
import type * as MenuPreloadModule from "hooks/useMenuPreload";
import type * as UseWorkerModule from "hooks/useWorker";
import defaultTheme from "styles/defaultTheme";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


type Message = { data: unknown; target: { postMessage: jest.Mock } };

const mockClock: {
  onMessage?: (message: Message) => void;
  source: ClockSource;
} = { source: "ntp" };

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useClockSource: () => mockClock.source,
}));
jest.mock<Partial<typeof UseWorkerModule>>("hooks/useWorker", () => ({
  __esModule: true,
  default: ((_init: unknown, onMessage: (message: Message) => void) => {
    mockClock.onMessage = onMessage;

    return { current: undefined };
  }) as unknown as typeof UseWorkerModule.default,
}));
jest.mock<Partial<typeof ClockMenuModule>>(
  "components/system/Taskbar/Clock/useClockContextMenu",
  () => ({
    __esModule: true,
    default: (() => ({})) as unknown as typeof ClockMenuModule.default,
  })
);
jest.mock<Partial<typeof MenuPreloadModule>>("hooks/useMenuPreload", () => ({
  useMenuPreload: () => ({}),
}));
jest.mock<Partial<typeof FileEntryFunctions>>(
  "components/system/Files/FileEntry/functions",
  () => ({ measureText: () => 60 })
);

let root: Root;

const sourceTold = (): unknown => {
  const worker = { postMessage: jest.fn<void, [unknown]>() };

  act(() => mockClock.onMessage?.({ data: "source", target: worker }));

  return worker.postMessage.mock.calls[0]?.[0];
};

const clockNotices = (): string[] =>
  getNotices()
    .filter(({ title }) => title === CLOCK_NOTICE_TITLE)
    .map(({ text = "" }) => text);

describe("the clock's server time under Connections", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockClock.source = "ntp";
    loadSettings({});
    root = createRoot(document.createElement("div"));
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Clock
            calendarVisible={false}
            hasAI={false}
            setClockWidth={jest.fn()}
            toggleCalendar={jest.fn()}
            width={60}
          />
        </ThemeProvider>
      )
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    act(() => resetSettings());
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
  });

  it("is kept under all, with no notice", () => {
    expect(sourceTold()).toBe("ntp");
    expect(clockNotices()).toStrictEqual([]);
  });

  it.each(["autonomi", "none"])(
    "gives way to local time under %s, at once, the notice saying why",
    (level) => {
      act(() => setSetting("connections", level as "autonomi" | "none"));

      expect(sourceTold()).toBe("local");
      expect(clockNotices()).toStrictEqual([INTERNET_OFF_TEXT]);
    }
  );

  it("comes back once Connections are all again", () => {
    act(() => setSetting("connections", "none"));
    act(() => setSetting("connections", "all"));

    expect(sourceTold()).toBe("ntp");
  });
});
