import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type Props } from "react-rnd";
import { ThemeProvider } from "styled-components";
import StyledSandboxedApp from "components/system/Apps/SandboxedApp/StyledSandboxedApp";
import type * as UseDraggable from "components/system/Window/RndWindow/useDraggable";
import type * as UseResizable from "components/system/Window/RndWindow/useResizable";
import useRnd from "components/system/Window/RndWindow/useRnd";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import defaultTheme from "styles/defaultTheme";


jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () => ({}) as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ maximize: jest.fn() }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setWindowStates: jest.fn() }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
  useWindowState: () => ({}),
}));
jest.mock<typeof UseDraggable>(
  "components/system/Window/RndWindow/useDraggable",
  () => ({
    __esModule: true,
    default: (): ReturnType<typeof UseDraggable.default> => [
      { x: 20, y: 20 },
      jest.fn(),
    ],
  })
);
jest.mock<typeof UseResizable>(
  "components/system/Window/RndWindow/useResizable",
  () => ({
    __esModule: true,
    default: (): ReturnType<typeof UseResizable.default> => [
      { height: 300, width: 400 },
      jest.fn(),
    ],
  })
);

const WindowMoves = ({
  onReady,
}: {
  onReady: (moves: Props) => void;
}): React.JSX.Element => {
  onReady(useRnd("app-paint"));

  return <span hidden />;
};

describe("an app frame and the pointer", () => {
  let root: Root;
  let host: HTMLDivElement;

  const frameStyle = (background: boolean): CSSStyleDeclaration => {
    act(() =>
      root.render(
        <StyledSandboxedApp $background={background} $booted>
          <iframe title="app" />
        </StyledSandboxedApp>
      )
    );

    return window.getComputedStyle(host.querySelector("iframe") as Element);
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("takes no pointer input while its window is in the background", () => {
    expect(frameStyle(true).pointerEvents).toBe("none");
  });

  it("takes the pointer as before once its window is in front", () => {
    expect(frameStyle(false).pointerEvents).toBe("auto");
  });
});

describe("an app frame and the pointer, once a window was dragged or resized", () => {
  let root: Root;
  let host: HTMLDivElement;
  let windowProps: Props | undefined;

  const frame = (): HTMLIFrameElement =>
    host.querySelector("iframe") as HTMLIFrameElement;
  const render = (background: boolean): void => {
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <WindowMoves
            onReady={(moves) => {
              windowProps = moves;
            }}
          />
          <StyledSandboxedApp $background={background} $booted>
            <iframe title="app" />
          </StyledSandboxedApp>
        </ThemeProvider>
      )
    );
  };
  const moves = {
    drag: {
      start: () => windowProps?.onDragStart?.({} as never, {} as never),
      stop: () =>
        windowProps?.onDragStop?.({} as never, { x: 40, y: 30 } as never),
    },
    resize: {
      start: () =>
        windowProps?.onResizeStart?.({} as never, "right", {} as never),
      stop: () =>
        windowProps?.onResizeStop?.(
          {} as never,
          "right",
          {
            style: {
              height: "300px",
              transform: "translate(40px, 30px)",
              width: "500px",
            },
          } as never,
          { height: 0, width: 100 },
          { x: 40, y: 30 }
        ),
    },
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it.each(["drag", "resize"] as const)(
    "takes no pointer input during a %s, nor after it while its window is in the background, nothing being left on the frame",
    (move) => {
      render(true);
      act(() => {
        moves[move].start();
      });

      const during = window.getComputedStyle(frame()).pointerEvents;

      act(() => {
        moves[move].stop();
      });

      expect(during).toBe("none");
      expect(frame().style.pointerEvents).toBe("");
      expect(window.getComputedStyle(frame()).pointerEvents).toBe("none");
    }
  );

  it.each(["drag", "resize"] as const)(
    "takes the pointer again after a %s once its window is in front",
    (move) => {
      render(false);
      act(() => {
        moves[move].start();
        moves[move].stop();
      });

      expect(window.getComputedStyle(frame()).pointerEvents).toBe("auto");
    }
  );
});
