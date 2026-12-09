import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import useWindowActions from "components/system/Window/Titlebar/useWindowActions";
import {
  getProcesses,
  ProcessProvider,
  useProcessesActions,
} from "contexts/process";
import processDirectory from "contexts/process/directory";
import {
  closeUnsavedText,
  hasUnsavedWork,
  setUnsaved,
} from "contexts/process/functions";
import { type Process, type Processes } from "contexts/process/types";
import type * as SessionContext from "contexts/session";
import { TRANSITIONS_IN_MILLISECONDS } from "utils/constants";


const APP = "app-dbviewer";
const WORK = { what: "trips.sqlite" };
const mockRemoveFromStack = jest.fn<void, [string]>();
const mockSetForegroundId = jest.fn<void, [string]>();

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({
      removeFromStack: mockRemoveFromStack,
      setForegroundId: mockSetForegroundId,
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useStackOrder: () => [],
}));

type Held = {
  actions: ReturnType<typeof useProcessesActions>;
  windowActions: ReturnType<typeof useWindowActions>;
};

const held = {} as Held;

const Probe: FC = () => {
  const actions = useProcessesActions();
  const windowActions = useWindowActions(APP);

  useEffect(() => {
    held.actions = actions;
    held.windowActions = windowActions;
  });

  return <i hidden />;
};

const appWindow = (): Process | undefined => getProcesses()[APP];

const openWindow = (work?: { what?: string }): void => {
  act(() => held.actions.open(APP));
  if (work) act(() => held.actions.unsaved(APP, work));
};

const closeWindow = (): boolean => {
  let answer = true;

  act(() => {
    answer = held.actions.closeWithTransition(APP);
  });

  return answer;
};

const endTransition = (): void =>
  act(() => {
    jest.advanceTimersByTime(TRANSITIONS_IN_MILLISECONDS.WINDOW);
  });

const leavingAsks = (): boolean => {
  const event = new Event("beforeunload", { cancelable: true });

  window.dispatchEvent(event);

  return event.defaultPrevented;
};

let confirm: jest.SpyInstance<boolean, [message?: string]>;
let container: HTMLDivElement;
let root: Root;

describe("a window whose app has unsaved work", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    processDirectory[APP] = {
      singleton: true,
      title: "DBViewer",
    } as unknown as (typeof processDirectory)[string];
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockRemoveFromStack.mockClear();
    mockSetForegroundId.mockClear();
    confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ProcessProvider>
          <Probe />
        </ProcessProvider>
      )
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    confirm.mockRestore();
    jest.useRealTimers();
  });

  afterAll(() => {
    delete processDirectory[APP];
  });

  describe("when it is closed", () => {
    it("asks first, naming the window and the work, and closes it on OK, with its transition", () => {
      openWindow(WORK);
      act(() => held.windowActions.onClose());

      const closing = appWindow()?.closing;

      endTransition();

      expect(confirm.mock.calls).toStrictEqual([
        ["DBViewer has unsaved changes to trips.sqlite. Close without saving?"],
      ]);
      expect(closing).toBe(true);
      expect(mockRemoveFromStack).toHaveBeenCalledWith(APP);
      expect(appWindow()).toBeUndefined();
    });

    it("leaves it as it is on Cancel: open, its work still unsaved, in its place in front", () => {
      confirm.mockReturnValue(false);
      openWindow(WORK);

      const answer = closeWindow();

      act(() => held.windowActions.onClose());
      endTransition();

      expect(answer).toBe(false);
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(appWindow()).toMatchObject({ title: "DBViewer", unsaved: WORK });
      expect(appWindow()?.closing).toBeUndefined();
      expect([
        mockRemoveFromStack.mock.calls,
        mockSetForegroundId.mock.calls,
      ]).toStrictEqual([[], []]);
    });

    it("asks with the window's title alone when the app named nothing", () => {
      confirm.mockReturnValue(false);
      openWindow({});
      closeWindow();

      expect(confirm).toHaveBeenCalledWith(
        "DBViewer has unsaved changes. Close without saving?"
      );
    });

    it("names the window by its title as it is now, the one its app set", () => {
      confirm.mockReturnValue(false);
      openWindow(WORK);
      act(() => held.actions.title(APP, "trips.sqlite - DBViewer"));
      closeWindow();

      expect(confirm).toHaveBeenCalledWith(
        "trips.sqlite - DBViewer has unsaved changes to trips.sqlite. Close without saving?"
      );
    });

    it("asks once for a window closing already", () => {
      openWindow(WORK);

      const answers = [closeWindow(), closeWindow()];

      expect(answers).toStrictEqual([true, true]);
      expect(confirm).toHaveBeenCalledTimes(1);
    });
  });

  describe("with nothing unsaved", () => {
    it("closes unasked", () => {
      openWindow();

      const answer = closeWindow();

      endTransition();

      expect(answer).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
      expect(appWindow()).toBeUndefined();
    });

    it("closes unasked once its app has said that all is saved", () => {
      openWindow(WORK);
      act(() => held.actions.unsaved(APP));
      act(() => held.windowActions.onClose());

      expect(confirm).not.toHaveBeenCalled();
      expect(appWindow()?.closing).toBe(true);
      expect(mockSetForegroundId).toHaveBeenCalledTimes(1);
    });
  });

  it("has the browser ask before the page is left, only while some window has unsaved work", () => {
    openWindow();

    const asked = [leavingAsks()];

    act(() => held.actions.unsaved(APP, WORK));
    asked.push(leavingAsks());
    act(() => held.actions.unsaved(APP));
    asked.push(leavingAsks());
    act(() => held.actions.unsaved(APP, {}));
    asked.push(leavingAsks());
    closeWindow();
    endTransition();
    asked.push(leavingAsks());

    expect(asked).toStrictEqual([false, true, false, true, false]);
  });
});

const withWork = (unsaved?: { what?: string }): Processes => ({
  [APP]: { title: "DBViewer", unsaved } as Process,
});

describe("the unsaved work kept on a window's process", () => {
  it("is set, changed and cleared", () => {
    expect(setUnsaved(APP, WORK)(withWork())[APP].unsaved).toStrictEqual(WORK);
    expect(
      setUnsaved(APP, { what: "cities.csv" })(withWork(WORK))[APP].unsaved
    ).toStrictEqual({ what: "cities.csv" });
    expect(setUnsaved(APP, {})(withWork(WORK))[APP].unsaved).toStrictEqual({});
    expect(setUnsaved(APP)(withWork(WORK))[APP].unsaved).toBeUndefined();
  });

  it("leaves the processes as they are when nothing changes, or the window is not there", () => {
    const named = withWork(WORK);
    const unnamed = withWork({});
    const none = withWork();

    expect(setUnsaved(APP, { what: "trips.sqlite" })(named)).toBe(named);
    expect(setUnsaved(APP, {})(unnamed)).toBe(unnamed);
    expect(setUnsaved(APP)(none)).toBe(none);
    expect(setUnsaved("app-other", WORK)(none)).toBe(none);
  });

  it("is what the page asks about, and what the question says", () => {
    expect(
      [withWork(WORK), withWork({}), withWork()].map(hasUnsavedWork)
    ).toStrictEqual([true, true, false]);
    expect(closeUnsavedText("DBViewer", "2 files")).toBe(
      "DBViewer has unsaved changes to 2 files. Close without saving?"
    );
    expect(closeUnsavedText("DBViewer")).toBe(
      "DBViewer has unsaved changes. Close without saving?"
    );
  });
});
