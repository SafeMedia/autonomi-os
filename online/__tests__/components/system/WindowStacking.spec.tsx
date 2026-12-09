import type * as ReactModule from "react";
import {
  act,
  createContext,
  type SetStateAction,
  useCallback,
  useState,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import useFocusable from "components/system/Window/useFocusable";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import { useForegroundId, useSessionActions } from "contexts/session";


type MockSession = {
  foregroundId: string;
  prependToStack: (id: string) => void;
  removeFromStack: (id: string) => void;
  setForegroundId: (value: SetStateAction<string>) => void;
  stackOrder: string[];
};

const MockSessionContext = createContext({} as MockSession);
const mockWindows = new Map<string, HTMLElement>();

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => {
  const { useContext } = jest.requireActual<typeof ReactModule>("react");

  return {
    useForegroundId: () => useContext(MockSessionContext).foregroundId,
    useSessionActions: () =>
      useContext(MockSessionContext) as unknown as ReturnType<
        typeof SessionContext.useSessionActions
      >,
    useStackOrder: () => useContext(MockSessionContext).stackOrder,
  };
});
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: (id: string) =>
    ({ componentWindow: mockWindows.get(id) }) as ReturnType<
      typeof ProcessContext.useProcess
    >,
}));

const Session: FC = ({ children }) => {
  const [foregroundId, setForegroundId] = useState("");
  const [stackOrder, setStackOrder] = useState<string[]>([]);
  const prependToStack = useCallback(
    (id: string): void =>
      setStackOrder((currentStackOrder) =>
        currentStackOrder[0] === id
          ? currentStackOrder
          : [id, ...currentStackOrder.filter((stackId) => stackId !== id)]
      ),
    []
  );
  const removeFromStack = useCallback(
    (id: string): void =>
      setStackOrder((currentStackOrder) =>
        currentStackOrder.filter((stackId) => stackId !== id)
      ),
    []
  );

  return (
    <MockSessionContext
      value={{
        foregroundId,
        prependToStack,
        removeFromStack,
        setForegroundId,
        stackOrder,
      }}
    >
      {children}
    </MockSessionContext>
  );
};

const TestWindow: FC<{ id: string }> = ({ children, id }) => {
  const [, setLinked] = useState(false);
  const { zIndex, ...focusableProps } = useFocusable(id);

  return (
    <section
      ref={(element) => {
        if (element && mockWindows.get(id) !== element) {
          mockWindows.set(id, element);
          setLinked(true);
        }
      }}
      aria-label={id}
      style={{ zIndex }}
      {...focusableProps}
    >
      {children}
    </section>
  );
};

const Foreground: FC = () => <output>{useForegroundId()}</output>;

const TaskbarButton: FC<{ id: string }> = ({ id }) => {
  const { setForegroundId } = useSessionActions();

  return (
    <button onClick={() => setForegroundId(id)} title={id} type="button" />
  );
};

const APP = "app-ruffle";
const DIALOG = "FilePicker";

const whileFocusIsKept = (action: () => void): void => {
  const keepFocus = jest
    .spyOn(HTMLElement.prototype, "focus")
    .mockImplementation();

  try {
    action();
  } finally {
    keepFocus.mockRestore();
  }
};

describe("the stacking order of windows", () => {
  let root: Root;
  let host: HTMLDivElement;

  const show = (ids: string[], buttons: string[] = []): void =>
    act(() =>
      root.render(
        <Session>
          {ids.map((id) => (
            <TestWindow key={id} id={id} />
          ))}
          {buttons.map((id) => (
            <TaskbarButton key={id} id={id} />
          ))}
        </Session>
      )
    );
  const zIndexOf = (id: string): number =>
    Number(
      host.querySelector<HTMLElement>(`section[aria-label="${id}"]`)?.style
        .zIndex
    );

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockWindows.clear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("opens a dialog above the window that asked for it, when that window opened as a modal kept the focus", () => {
    whileFocusIsKept(() => show([APP]));
    show([APP, DIALOG]);

    expect(zIndexOf(DIALOG)).toBeGreaterThan(zIndexOf(APP));
  });

  it("brings the window a taskbar button makes the one in front to the front, though the focus cannot move into it", () => {
    show([APP]);
    show([APP, DIALOG], [APP]);

    expect(zIndexOf(DIALOG)).toBeGreaterThan(zIndexOf(APP));

    whileFocusIsKept(() =>
      act(() => host.querySelector<HTMLElement>(`[title="${APP}"]`)?.click())
    );

    expect(zIndexOf(APP)).toBeGreaterThan(zIndexOf(DIALOG));
  });

  it("stacks windows that open together, the last in front", () => {
    show([APP, DIALOG]);

    expect(zIndexOf(DIALOG)).toBeGreaterThan(zIndexOf(APP));
  });

  it("takes a closed window out of the order", () => {
    show([APP]);
    show([APP, DIALOG]);
    show([DIALOG]);

    expect(zIndexOf(DIALOG)).toBe(2);
  });
});

const windowOf = (id: string): HTMLElement | undefined => mockWindows.get(id);
const settle = (): void => act(() => jest.runAllTimers());
const blurIfFocusedIn = (node: Node): void => {
  const { activeElement } = document;

  if (activeElement instanceof HTMLElement && node.contains(activeElement)) {
    activeElement.blur();
  }
};

describe("the focus of the window in front, as what had it goes", () => {
  let root: Root;
  let host: HTMLDivElement;
  const { removeChild } = Node.prototype;
  const { remove } = Element.prototype;

  const show = (withButton = true): void =>
    act(() =>
      root.render(
        <Session>
          <TestWindow id={APP}>
            <div className="panel">
              <a href="#elsewhere">An address link</a>
            </div>
            {withButton && <button type="button">◀ Library</button>}
            <input aria-label="Search" />
          </TestWindow>
          <Foreground />
        </Session>
      )
    );
  const foreground = (): string =>
    host.querySelector("output")?.textContent ?? "";
  const link = (): HTMLAnchorElement =>
    host.querySelector("a") as HTMLAnchorElement;
  const button = (): HTMLButtonElement =>
    host.querySelector("button") as HTMLButtonElement;

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockWindows.clear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    jest.spyOn(document, "hasFocus").mockReturnValue(true);
    jest
      .spyOn(Element.prototype, "getClientRects")
      .mockImplementation(function drawn(this: Element) {
        return (this.isConnected && !this.closest("[hidden]")
          ? [{}]
          : []) as unknown as DOMRectList;
      });
    jest
      .spyOn(Node.prototype, "removeChild")
      .mockImplementation(function removing<T extends Node>(
        this: Node,
        child: T
      ): T {
        blurIfFocusedIn(child);

        return removeChild.call(this, child) as T;
      });
    jest
      .spyOn(Element.prototype, "remove")
      .mockImplementation(function removing(this: Element) {
        blurIfFocusedIn(this);
        remove.call(this);
      });
    show();
    act(() => link().focus());
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("stays in front when what had its focus is hidden (a link whose tab the tab it opened replaced), and takes the focus", () => {
    act(() => host.querySelector(".panel")?.setAttribute("hidden", ""));
    act(() => link().blur());
    settle();

    expect(foreground()).toBe(APP);
    expect(document.activeElement).toBe(windowOf(APP));
  });

  it("stays in front when its own render removes what had its focus (the emulator's ◀ Library), and takes the focus", () => {
    act(() => button().focus());
    show(false);
    settle();

    expect(foreground()).toBe(APP);
    expect(document.activeElement).toBe(windowOf(APP));
  });

  it("comes back to the front, with the focus, when an app took away what had its focus by itself", () => {
    act(() => button().focus());
    act(() => button().remove());

    const meanwhile = foreground();

    settle();

    expect(meanwhile).toBe("");
    expect(foreground()).toBe(APP);
    expect(document.activeElement).toBe(windowOf(APP));
  });

  it("goes out of the front, the focus nowhere, when the focus leaves for nothing while what had it stays (a click elsewhere)", () => {
    act(() => link().blur());
    settle();

    expect(foreground()).toBe("");
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves the focus where the app put it once what had it went (whenFocusLost waits a frame)", () => {
    const search = host.querySelector("input") as HTMLInputElement;

    act(() => button().focus());
    requestAnimationFrame(() => search.focus());
    show(false);
    settle();

    expect(foreground()).toBe(APP);
    expect(document.activeElement).toBe(search);
  });
});
