import type * as ReactModule from "react";
import { act, useLayoutEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { type V86Starter } from "components/apps/V86/types";
import useV86ScreenSize, {
  type ScreenSizeControls,
} from "components/apps/V86/useV86ScreenSize";
import { type Size } from "components/system/Window/RndWindow/useResizable";
import type * as WindowActionsModule from "components/system/Window/Titlebar/useWindowActions";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import { type WindowState, type WindowStates } from "contexts/session/types";
import defaultTheme from "styles/defaultTheme";
import { TASKBAR_HEIGHT } from "utils/constants";


const ID = "V86";
const BAR_HEIGHT = 35;
const CHARACTER_WIDTH = 9;
const LINE_HEIGHT = 16;
const TITLE_BAR = defaultTheme.sizes.titleBar.height;

type ScreenSize = { height: number; width: number };

const MAXIMIZED_ROOM: ScreenSize = {
  height: 768 - TASKBAR_HEIGHT - TITLE_BAR - BAR_HEIGHT,
  width: 1024,
};

type Store<T> = {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
};

const storeOf = <T,>(initial: T): Store<T> => {
  let value = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => value,
    set: (next) => {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
  };
};

type ProcessState = { maximized?: boolean; minimized?: boolean };

const mockNoWindowState: WindowState = {};
const mockSession = storeOf<WindowStates>({});
const mockProcess = storeOf<ProcessState>({});
const mockWrites = jest.fn();

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({
      setWindowStates: (update: React.SetStateAction<WindowStates>) => {
        mockWrites();
        mockSession.set(
          typeof update === "function" ? update(mockSession.get()) : update
        );
      },
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
  useWindowState: (id: string) => {
    const { useSyncExternalStore } =
      jest.requireActual<typeof ReactModule>("react");

    return (
      useSyncExternalStore(mockSession.subscribe, mockSession.get)[id] ??
      mockNoWindowState
    );
  },
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () => {
    const { useSyncExternalStore } =
      jest.requireActual<typeof ReactModule>("react");

    return useSyncExternalStore(
      mockProcess.subscribe,
      mockProcess.get
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>;
  },
}));
jest.mock<Partial<typeof WindowActionsModule>>(
  "components/system/Window/Titlebar/useWindowActions",
  () => ({
    __esModule: true,
    default: () => ({
      onClose: jest.fn(),
      onMaximize: () =>
        mockProcess.set({
          ...mockProcess.get(),
          maximized: !mockProcess.get().maximized,
        }),
      onMinimize: jest.fn(),
    }),
  })
);

type Machine = V86Starter & { say: (event: string, data: unknown) => void };

const machineOf = (graphical = false): Machine => {
  const listeners = new Map<string, (data: unknown) => void>();

  return {
    add_listener: (event: string, callback: (data: unknown) => void) =>
      listeners.set(event, callback),
    remove_listener: (event: string) => listeners.delete(event),
    say: (event: string, data: unknown) => listeners.get(event)?.(data),
    v86: { cpu: { devices: { vga: { graphical_mode: graphical } } } },
  } as unknown as Machine;
};

const observers = new Set<() => void>();

class FakeResizeObserver {
  private readonly callback: ResizeObserverCallback;

  public constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  public disconnect(): void {
    observers.delete(this.notify);
  }

  public observe(): void {
    observers.add(this.notify);
  }

  private readonly notify = (): void =>
    this.callback([], this as unknown as ResizeObserver);
}

let controls: ScreenSizeControls;
let frame: HTMLDivElement;
let root: Root;
let room: ScreenSize | undefined;
let textBox: ScreenSize;

const windowSize = (): Size | undefined => mockSession.get()[ID]?.size;

const sizeOf = (width: number, height: number): Size => ({
  height: height + BAR_HEIGHT + TITLE_BAR,
  width,
});

const roomNow = (): ScreenSize =>
  room ?? {
    height: Math.max(
      0,
      Number(windowSize()?.height ?? 0) - TITLE_BAR - BAR_HEIGHT
    ),
    width: Number(windowSize()?.width ?? 0),
  };

const Screen: FC<{ machine?: Machine }> = ({ machine }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const screenSize = useV86ScreenSize(ID, containerRef, machine);

  useLayoutEffect(() => {
    controls = screenSize;
  });

  return (
    <div ref={containerRef}>
      <div aria-label="Text screen" role="group" />
      <canvas aria-label="Screen" role="img" />
    </div>
  );
};

const render = (machine?: Machine): void =>
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Screen machine={machine} />
      </ThemeProvider>
    )
  );

const screenOf = (): HTMLDivElement =>
  frame.firstElementChild as HTMLDivElement;

const canvasOf = (): HTMLCanvasElement =>
  frame.querySelector("canvas") as HTMLCanvasElement;

const textScreenOf = (): HTMLDivElement =>
  frame.querySelector("[aria-label='Text screen']") as HTMLDivElement;

const draw = (): void => {
  render();
  Object.defineProperties(screenOf(), {
    clientHeight: { configurable: true, get: () => roomNow().height },
    clientWidth: { configurable: true, get: () => roomNow().width },
  });
  Object.defineProperty(frame, "clientHeight", {
    configurable: true,
    get: () => roomNow().height + BAR_HEIGHT,
  });
  Object.defineProperties(textScreenOf(), {
    offsetHeight: { configurable: true, get: () => textBox.height },
    offsetWidth: { configurable: true, get: () => textBox.width },
  });
};

const layOut = (newRoom?: ScreenSize): void => {
  room = newRoom;
  act(() => observers.forEach((notify) => notify()));
};

const sizeCanvas = (
  width: number,
  height: number,
  shown?: ScreenSize
): void => {
  const canvas = canvasOf();

  canvas.width = width;
  canvas.height = height;
  canvas.style.height = shown ? `${shown.height}px` : "";
  canvas.style.width = shown ? `${shown.width}px` : "";
};

const setGraphicalMode = (
  machine: Machine,
  width: number,
  height: number,
  shown?: ScreenSize
): void => {
  sizeCanvas(width, height, shown);
  act(() => machine.say("screen-set-size-graphical", [width, height]));
};

const setTextMode = (machine: Machine, columns: number, rows: number): void => {
  textBox = { height: rows * LINE_HEIGHT, width: columns * CHARACTER_WIDTH };
  act(() => machine.say("screen-set-size-text", [columns, rows]));
};

const resizeByHand = (width: number, height: number): void => {
  act(() =>
    mockSession.set({
      ...mockSession.get(),
      [ID]: { ...mockSession.get()[ID], size: { height, width } },
    })
  );
  layOut();
};

const setProcess = (state: ProcessState): void =>
  act(() => mockProcess.set({ ...mockProcess.get(), ...state }));

const shownCanvas = (): string[] => {
  const { style } = canvasOf();

  return [style.width, style.height, style.imageRendering];
};

describe("the size of Virtual x86's window and of its machine's screen", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver =
      FakeResizeObserver as unknown as typeof ResizeObserver;
  });

  beforeEach(() => {
    mockSession.set({});
    mockProcess.set({});
    mockWrites.mockReset();
    observers.clear();
    room = undefined;
    textBox = { height: 0, width: 0 };
    frame = document.createElement("div");
    root = createRoot(frame);
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  afterAll(() => {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  });

  it("can be resized and maximized by hand, and is sized by its machine's screen until then", () => {
    const { allowResizing, autoSizing, hideMaximizeButton } =
      processDirectory.V86;

    expect([
      allowResizing ?? true,
      autoSizing,
      hideMaximizeButton ?? false,
    ]).toStrictEqual([true, true, false]);
  });

  it("takes its text screen's size, its widest line by its rows, and the bar above it, when the guest sets a text mode", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setTextMode(machine, 80, 25);

    expect(windowSize()).toStrictEqual(sizeOf(720, 400));
  });

  it("takes the canvas's size in a graphical mode, as v86 shows it unscaled: twice a small mode v86 doubles", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setGraphicalMode(machine, 800, 600);

    expect(windowSize()).toStrictEqual(sizeOf(800, 600));

    setGraphicalMode(machine, 320, 200, { height: 400, width: 640 });

    expect(windowSize()).toStrictEqual(sizeOf(640, 400));
  });

  it("takes the text screen as it is once a machine booted from its saved state has loaded, whose screen was set before it was listened to", () => {
    draw();
    textBox = { height: 400, width: 720 };
    render(machineOf());

    expect([mockWrites.mock.calls.length, windowSize()]).toStrictEqual([
      1,
      sizeOf(720, 400),
    ]);
  });

  it("takes the canvas as v86 left it once a machine booted from its saved state in a graphical mode has loaded", () => {
    draw();
    sizeCanvas(320, 200, { height: 400, width: 640 });
    render(machineOf(true));

    expect([mockWrites.mock.calls.length, windowSize()]).toStrictEqual([
      1,
      sizeOf(640, 400),
    ]);
  });

  it("is left as it is while no machine runs", () => {
    draw();
    textBox = { height: 400, width: 720 };
    render();

    expect([mockWrites.mock.calls.length, windowSize()]).toStrictEqual([
      0,
      undefined,
    ]);
  });

  it("follows each mode the guest sets while the user has not resized it, a mode it had before as well, its screen at its actual size", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setTextMode(machine, 80, 25);
    setGraphicalMode(machine, 640, 480);
    layOut();

    expect([windowSize(), shownCanvas()]).toStrictEqual([
      sizeOf(640, 480),
      ["640px", "480px", "pixelated"],
    ]);

    setTextMode(machine, 80, 25);

    expect(windowSize()).toStrictEqual(sizeOf(720, 400));

    act(() => machine.say("screen-set-mode", true));

    expect([windowSize(), controls.userSized]).toStrictEqual([
      sizeOf(640, 480),
      false,
    ]);
  });

  it("keeps the size the user gave it by hand, the screen scaled to fit, its aspect kept, when the guest sets another mode", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);
    resizeByHand(1000, 600 + BAR_HEIGHT + TITLE_BAR);

    expect([controls.userSized, shownCanvas()]).toStrictEqual([
      true,
      ["800px", "600px", ""],
    ]);

    setGraphicalMode(machine, 800, 600);

    expect([windowSize(), shownCanvas()]).toStrictEqual([
      sizeOf(1000, 600),
      ["800px", "600px", "pixelated"],
    ]);
  });

  it("keeps its size maximized, and once restored the size it was before, when the guest sets another mode", () => {
    const machine = machineOf();
    const scale = MAXIMIZED_ROOM.height / 600;

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);
    setProcess({ maximized: true });
    layOut(MAXIMIZED_ROOM);
    setGraphicalMode(machine, 800, 600);

    expect([windowSize(), controls.userSized, shownCanvas()]).toStrictEqual([
      sizeOf(640, 480),
      true,
      [`${800 * scale}px`, `${600 * scale}px`, ""],
    ]);

    setProcess({ maximized: false });
    layOut();
    setGraphicalMode(machine, 1024, 600);

    expect([
      windowSize(),
      controls.userSized,
      mockWrites.mock.calls.length,
      shownCanvas(),
    ]).toStrictEqual([sizeOf(640, 480), true, 1, ["640px", "375px", ""]]);
  });

  it("scales the canvas to fit the room under the bar, its aspect kept: crisp at whole scales and from twice up, smooth between once and twice and shrunk", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);

    const fits = [
      { height: 960, width: 1280 },
      { height: 600, width: 960 },
      { height: 480, width: 320 },
      { height: 1200, width: 1600 },
      { height: 481, width: 641 },
    ].map((newRoom) => {
      layOut(newRoom);

      return shownCanvas();
    });

    expect(fits).toStrictEqual([
      ["1280px", "960px", "pixelated"],
      ["800px", "600px", ""],
      ["320px", "240px", ""],
      ["1600px", "1200px", "pixelated"],
      ["640px", "480px", "pixelated"],
    ]);
  });

  it("scales the text screen to fit the room under the bar with a transform, its box left the text's size", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setTextMode(machine, 80, 25);

    const fits = [
      { height: 800, width: 1080 },
      { height: 400, width: 720 },
      { height: 400, width: 360 },
    ].map((newRoom) => {
      layOut(newRoom);

      return textScreenOf().style.transform;
    });

    expect(fits).toStrictEqual(["scale(1.5)", "", "scale(0.5)"]);
  });

  it("sizes the window from the screen's actual size alone: the screen scaled resizes no window, and is not taken for the screen's size", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);
    resizeByHand(1280, 960 + BAR_HEIGHT + TITLE_BAR);
    layOut({ height: 700, width: 900 });
    layOut();

    expect([mockWrites.mock.calls.length, shownCanvas()]).toStrictEqual([
      1,
      ["1280px", "960px", "pixelated"],
    ]);

    act(() => controls.actualSize());
    layOut();

    expect([windowSize(), shownCanvas()]).toStrictEqual([
      sizeOf(640, 480),
      ["640px", "480px", "pixelated"],
    ]);
  });

  it("measures a machine's screen once, so that listened to again (as a hot reload does) it is not measured as scaled", () => {
    const machine = machineOf(true);

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);
    layOut({ height: 960, width: 1280 });
    render();
    render(machine);

    expect([windowSize(), shownCanvas()]).toStrictEqual([
      sizeOf(640, 480),
      ["1280px", "960px", "pixelated"],
    ]);
  });

  it("gives the window the screen's size again with Actual size, and follows the guest's modes again", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);
    resizeByHand(900, 700);
    act(() => controls.actualSize());

    expect([windowSize(), controls.userSized]).toStrictEqual([
      sizeOf(640, 480),
      false,
    ]);

    setGraphicalMode(machine, 800, 600);

    expect(windowSize()).toStrictEqual(sizeOf(800, 600));
  });

  it("restores a maximized window with Actual size, and gives it the screen's size again once restored, as a maximized window takes none", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setGraphicalMode(machine, 640, 480);
    resizeByHand(900, 700);
    setProcess({ maximized: true });
    mockWrites.mockReset();
    act(() => controls.actualSize());

    expect([
      mockProcess.get().maximized,
      windowSize(),
      controls.userSized,
      mockWrites.mock.calls.length,
    ]).toStrictEqual([false, sizeOf(640, 480), false, 2]);
  });

  it("takes a size given while it is minimized once it is restored, as a minimized window takes none", () => {
    const machine = machineOf();

    draw();
    render(machine);
    setProcess({ minimized: true });
    setGraphicalMode(machine, 640, 480);

    const given = windowSize();

    setProcess({ minimized: false });

    expect([
      mockWrites.mock.calls.length,
      windowSize(),
      windowSize() === given,
    ]).toStrictEqual([2, sizeOf(640, 480), false]);
  });

  it("takes the library's size as the app's, not the user's: a machine's screen sizes the window again", () => {
    const machine = machineOf();

    draw();
    render();
    resizeByHand(900, 700);

    expect(controls.userSized).toBe(true);

    act(() => controls.sizeWindow(480, 720));

    expect([windowSize(), controls.userSized]).toStrictEqual([
      { height: 480 + TITLE_BAR, width: 720 },
      false,
    ]);

    render(machine);
    setGraphicalMode(machine, 800, 600);

    expect(windowSize()).toStrictEqual(sizeOf(800, 600));
  });

  it("shows no menu of the page's on the black around the screen, as on the screen: the guest has the clicks", () => {
    draw();
    render(machineOf());

    const menu = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });

    screenOf().dispatchEvent(menu);

    expect(menu.defaultPrevented).toBe(true);
  });
});
