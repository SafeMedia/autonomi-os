import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import useIFrameFocuser, {
  FOCUS_MOVE_MS,
  focusFrame,
  FRAME_FOCUS_GRACE_MS,
  frameFocusCounts,
  noteWindowInteraction,
} from "hooks/useIFrameFocuser";
import { browserBridgeUi } from "utils/apps/bridgeHost";


const mockSetForegroundId = jest.fn<void, [string]>();
const mockForeground = { id: "" };
const mockProcesses: {
  current: Record<string, { componentWindow?: Element }>;
} = { current: {} };

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => mockForeground.id,
  useSessionActions: () =>
    ({
      setForegroundId: mockSetForegroundId,
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcesses.current as unknown as ReturnType<
      typeof ProcessContext.getProcesses
    >,
}));

const PAINT = "app-paint";
const MONACO = "app-monaco";
const BROWSER = "Browser";

describe("frameFocusCounts", () => {
  const NOW = 50_000;

  it.each([
    ["the window is already in front", { foregroundId: PAINT }, true],
    [
      "a press in that window just before",
      { interaction: { at: NOW - 300, id: PAINT } },
      true,
    ],
    [
      "a press in that window, at the limit",
      { interaction: { at: NOW - FRAME_FOCUS_GRACE_MS, id: PAINT } },
      true,
    ],
    ["Tab just before", { tabbedAt: NOW - 50 }, true],
    ["no input at all", {}, false],
    [
      "a press in another window",
      { interaction: { at: NOW - 10, id: MONACO } },
      false,
    ],
    [
      "a press on the desktop",
      { foregroundId: "", interaction: { at: NOW - 10, id: "" } },
      false,
    ],
    [
      "a press in that window, too long ago",
      { interaction: { at: NOW - FRAME_FOCUS_GRACE_MS - 1, id: PAINT } },
      false,
    ],
    [
      "a press 'in the future' (the clock moved back)",
      { interaction: { at: NOW + 500, id: PAINT } },
      false,
    ],
    ["Tab too long ago", { tabbedAt: NOW - 5000 }, false],
    ["another window in front", { foregroundId: MONACO }, false],
    [
      "the focus moved from an element of that window just now",
      { movedFrom: { at: NOW - 2, id: PAINT } },
      true,
    ],
    [
      "the focus moved from an element of that window, at the limit",
      { movedFrom: { at: NOW - FOCUS_MOVE_MS, id: PAINT } },
      true,
    ],
    [
      "the focus moved from an element of another window",
      { movedFrom: { at: NOW - 2, id: MONACO } },
      false,
    ],
    [
      "the focus moved from the desktop",
      { movedFrom: { at: NOW - 2, id: "" } },
      false,
    ],
    [
      "an element of that window lost the focus too long ago",
      { movedFrom: { at: NOW - FOCUS_MOVE_MS - 1, id: PAINT } },
      false,
    ],
  ])("%s: %p", (_label, facts, expected) => {
    expect(
      frameFocusCounts({ foregroundId: "", id: PAINT, now: NOW, ...facts })
    ).toBe(expected);
  });

  it("never counts for no window", () => {
    expect(
      frameFocusCounts({ foregroundId: "", id: "", now: NOW, tabbedAt: NOW })
    ).toBe(false);
  });
});

describe("focusFrame", () => {
  let frame: HTMLIFrameElement;
  const calls: string[] = [];

  beforeEach(() => {
    calls.length = 0;
    frame = document.createElement("iframe");
    document.body.append(frame);
    jest.spyOn(frame, "blur").mockImplementation(() => {
      calls.push("blur");
    });
    jest.spyOn(frame, "focus").mockImplementation(() => {
      calls.push("focus");
    });
  });

  afterEach(() => {
    frame.remove();
    jest.restoreAllMocks();
  });

  it("blurs the frame and then focuses it when the focus is elsewhere", () => {
    jest.spyOn(document, "hasFocus").mockReturnValue(false);
    focusFrame(frame);

    expect(calls).toStrictEqual(["blur", "focus"]);
  });

  it("leaves a frame alone when the focus is in its document already", () => {
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    focusFrame(frame);

    expect(calls).toStrictEqual([]);
  });
});

const Probe = (): React.JSX.Element => {
  useIFrameFocuser();

  return <span hidden />;
};

const press = (element: Element): void => {
  element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
};

const focusEvent = (element: Element, type: "focusin" | "focusout"): void => {
  element.dispatchEvent(new FocusEvent(type, { bubbles: true }));
};

type Listening = (
  type: string,
  listener: EventListenerOrEventListenerObject | null,
  options?: AddEventListenerOptions | boolean
) => void;
const add: Listening = (type, listener, options) =>
  EventTarget.prototype.addEventListener.call(window, type, listener, options);
const remove: Listening = (type, listener, options) =>
  EventTarget.prototype.removeEventListener.call(
    window,
    type,
    listener,
    options
  );
const noting =
  (
    note: (listener: EventListener, capture: boolean) => void,
    then: Listening
  ): Listening =>
  (type, listener, options) => {
    if (type === "click" && typeof listener === "function") {
      note(
        listener,
        typeof options === "boolean" ? options : Boolean(options?.capture)
      );
    }
    then(type, listener, options);
  };

describe("useIFrameFocuser", () => {
  let root: Root;
  let host: HTMLDivElement;
  let active: Element | undefined;
  let clock: number;
  let desktop: HTMLDivElement;
  let osInput: HTMLInputElement;
  const windows: Record<
    string,
    { body: HTMLDivElement; frame: HTMLIFrameElement }
  > = {};

  const frameTakesFocus = (id: string): HTMLIFrameElement => {
    const { frame } = windows[id];

    active = frame;
    window.dispatchEvent(new Event("blur"));

    return frame;
  };
  const later = (ms: number): void => {
    clock += ms;
    jest.setSystemTime(clock);
  };
  const clickListeners = new Map<EventListener, boolean>();
  const userClick = (element: Element, handlers?: () => void): void => {
    const event = { isTrusted: true, target: element, type: "click" };
    const hear = (capturing: boolean): void =>
      [...clickListeners]
        .filter(([, capture]) => capture === capturing)
        .forEach(([listener]) => listener(event as unknown as Event));

    hear(true);
    handlers?.();
    hear(false);
  };
  const inFront = (id: string): void => {
    mockForeground.id = id;
    act(() => root.render(<Probe />));
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    clock = 1_000_000;
    desktop = document.createElement("div");
    osInput = document.createElement("input");
    Object.defineProperty(document, "activeElement", {
      configurable: true,
      get: () => active ?? document.body,
    });
    desktop.tabIndex = -1;
    document.body.append(desktop, osInput);
    [PAINT, MONACO, BROWSER].forEach((id) => {
      const section = document.createElement("section");
      const body = document.createElement("div");
      const frame = document.createElement("iframe");

      body.append(frame);
      section.append(body);
      document.body.append(section);
      windows[id] = { body, frame };
      mockProcesses.current[id] = { componentWindow: section };
    });
  });

  beforeEach(() => {
    clickListeners.clear();
    jest.spyOn(window, "addEventListener").mockImplementation(
      noting((listener, capture) => {
        clickListeners.set(listener, capture);
      }, add)
    );
    jest.spyOn(window, "removeEventListener").mockImplementation(
      noting((listener) => {
        clickListeners.delete(listener);
      }, remove)
    );
    jest.clearAllTimers();
    later(60_000);
    noteWindowInteraction("", clock);
    mockForeground.id = "";
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Probe />));
    active = osInput;
    osInput.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    mockSetForegroundId.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    jest.useRealTimers();
    delete (document as unknown as Record<string, unknown>).activeElement;
  });

  it("does not raise an app frame that took the focus on its own, and gives the focus back", () => {
    const focusBack = jest.spyOn(osInput, "focus").mockImplementation(() => {
      active = osInput;
    });

    press(desktop);
    later(500);
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
    expect(focusBack).not.toHaveBeenCalled();

    jest.runOnlyPendingTimers();

    expect(focusBack).toHaveBeenCalledTimes(1);
  });

  it("blurs the frame when the element that had the focus is gone", () => {
    const blur = jest.spyOn(windows[PAINT].frame, "blur");

    osInput.remove();
    frameTakesFocus(PAINT);
    jest.runOnlyPendingTimers();
    document.body.append(osInput);

    expect(blur).toHaveBeenCalledTimes(1);
    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("raises an app window after a press on it (its frame takes no pointer input then)", () => {
    const focusBack = jest.spyOn(osInput, "focus");

    press(windows[PAINT].body);
    later(20);
    frameTakesFocus(PAINT);
    jest.runOnlyPendingTimers();

    expect(mockSetForegroundId).toHaveBeenCalledWith(PAINT);
    expect(focusBack).not.toHaveBeenCalled();
  });

  it("does not count a press on the window that came too long before", () => {
    press(windows[PAINT].body);
    later(FRAME_FOCUS_GRACE_MS + 50);
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("does not count a press on the window once the user pressed elsewhere", () => {
    press(windows[PAINT].body);
    later(100);
    press(windows[MONACO].body);
    later(100);
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("counts Tab moving the focus into a frame", () => {
    osInput.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Tab" })
    );
    later(5);
    frameTakesFocus(MONACO);

    expect(mockSetForegroundId).toHaveBeenCalledWith(MONACO);
  });

  it("counts the focus of the window already in front", () => {
    mockForeground.id = PAINT;
    act(() => root.render(<Probe />));
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).toHaveBeenCalledWith(PAINT);
  });

  it("counts a focus move the OS itself announced (after the app's own file dialog)", () => {
    noteWindowInteraction(PAINT);
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).toHaveBeenCalledWith(PAINT);
  });

  it("counts the focus moving into the frame from an element of the same window, though its blur cleared the foreground", () => {
    const focusBack = jest.spyOn(osInput, "focus");

    active = windows[MONACO].body;
    focusEvent(windows[MONACO].body, "focusin");
    later(5000);
    focusEvent(windows[MONACO].body, "focusout");
    later(2);
    frameTakesFocus(MONACO);
    jest.runOnlyPendingTimers();

    expect(mockSetForegroundId).toHaveBeenCalledWith(MONACO);
    expect(focusBack).not.toHaveBeenCalled();
  });

  it("does not count a focus move from an element of another window", () => {
    const focusBack = jest.spyOn(windows[MONACO].body, "focus");

    active = windows[MONACO].body;
    focusEvent(windows[MONACO].body, "focusin");
    focusEvent(windows[MONACO].body, "focusout");
    frameTakesFocus(PAINT);
    jest.runOnlyPendingTimers();

    expect(mockSetForegroundId).not.toHaveBeenCalled();
    expect(focusBack).toHaveBeenCalledTimes(1);
  });

  it("does not count an element of the window that lost the focus too long before", () => {
    focusEvent(windows[PAINT].body, "focusout");
    later(FOCUS_MOVE_MS + 50);
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("does not count an element of the window that lost the focus to another element of the OS page", () => {
    focusEvent(windows[PAINT].body, "focusout");
    active = osInput;
    focusEvent(osInput, "focusin");
    later(2);
    frameTakesFocus(PAINT);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("never gives the focus back to an element of the frame's own window (that would raise it): it blurs the frame", () => {
    const ownElement = jest.spyOn(windows[PAINT].body, "focus");
    const blur = jest.spyOn(windows[PAINT].frame, "blur");

    active = windows[PAINT].body;
    focusEvent(windows[PAINT].body, "focusin");
    focusEvent(windows[PAINT].body, "focusout");
    active = document.body;
    later(FOCUS_MOVE_MS + 50);
    frameTakesFocus(PAINT);
    jest.runOnlyPendingTimers();

    expect(mockSetForegroundId).not.toHaveBeenCalled();
    expect(ownElement).not.toHaveBeenCalled();
    expect(blur).toHaveBeenCalledTimes(1);
  });

  it("raises other windows' frames as before (the Browser, emulators)", () => {
    press(desktop);
    frameTakesFocus(BROWSER);

    expect(mockSetForegroundId).toHaveBeenCalledWith(BROWSER);
  });

  it("after a counted focus, the next click in the OS page picks the window clicked", () => {
    press(windows[PAINT].body);
    frameTakesFocus(PAINT);
    mockSetForegroundId.mockClear();
    active = desktop;
    userClick(windows[MONACO].body);
    userClick(desktop);

    expect(mockSetForegroundId.mock.calls).toStrictEqual([[MONACO]]);
  });

  it("leaves the window in front that a click's own handlers chose: the window that click closed does not come back (H1, RESULTS-53)", () => {
    noteWindowInteraction(PAINT);
    frameTakesFocus(PAINT);
    press(desktop);
    inFront(MONACO);
    mockSetForegroundId.mockClear();
    userClick(windows[MONACO].body, () => inFront(PAINT));
    userClick(desktop);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("picks the window a click began in when its own handlers took away what was clicked (the emulator's ◀ Library, which the library replaces)", () => {
    const back = document.createElement("button");

    windows[BROWSER].body.append(back);
    frameTakesFocus(BROWSER);
    mockSetForegroundId.mockClear();
    userClick(back, () => back.remove());

    expect(mockSetForegroundId.mock.calls).toStrictEqual([[BROWSER]]);
  });

  it("leaves the window in front alone for a click already under way as a frame's focus raised it, whatever an earlier click noted", () => {
    const back = document.createElement("button");

    windows[BROWSER].body.append(back);
    frameTakesFocus(BROWSER);
    userClick(desktop);
    mockSetForegroundId.mockClear();
    userClick(back, () => {
      back.remove();
      frameTakesFocus(BROWSER);
    });

    expect(mockSetForegroundId.mock.calls).toStrictEqual([[BROWSER]]);
  });

  it("still picks the window clicked when the click's own handlers left the one in front as it was", () => {
    noteWindowInteraction(PAINT);
    frameTakesFocus(PAINT);
    inFront(PAINT);
    mockSetForegroundId.mockClear();
    userClick(desktop, () => inFront(PAINT));

    expect(mockSetForegroundId.mock.calls).toStrictEqual([[""]]);
  });

  it("keeps the window in front through a click the page makes itself, a download's anchor say, and picks on the user's next click (H1, RESULTS-45)", () => {
    press(windows[PAINT].body);
    frameTakesFocus(PAINT);
    mockSetForegroundId.mockClear();
    document.body.click();

    const byThePage = [...mockSetForegroundId.mock.calls];

    userClick(desktop);

    expect(byThePage).toStrictEqual([]);
    expect(mockSetForegroundId.mock.calls).toStrictEqual([[""]]);
  });

  it("keeps an app's window in front through a file saved for it once Download's question is answered (H1, RESULTS-45)", () => {
    const ui = browserBridgeUi();
    const saved = jest.spyOn(HTMLAnchorElement.prototype, "click");

    Object.assign(URL, {
      createObjectURL: () => "blob:clip",
      revokeObjectURL: jest.fn(),
    });
    press(windows[PAINT].body);
    frameTakesFocus(PAINT);
    mockSetForegroundId.mockClear();
    ui.saveFile("clip.mp4", new Blob(["clip"]));

    expect(saved).toHaveBeenCalledTimes(1);
    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("stops listening when the OS page goes", () => {
    act(() => root.unmount());
    root = createRoot(host);
    press(windows[PAINT].body);
    frameTakesFocus(BROWSER);

    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });
});
