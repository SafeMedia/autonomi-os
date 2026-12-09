import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import FullscreenStrip, {
  EXIT_FULLSCREEN_LABEL,
} from "components/system/Apps/SandboxedApp/FullscreenStrip";
import StyledSandboxedApp from "components/system/Apps/SandboxedApp/StyledSandboxedApp";
import useWindowFullscreen from "components/system/Apps/SandboxedApp/useWindowFullscreen";


let fullscreenElement: Element | undefined;

const showFullscreen = (element?: Element): void => {
  fullscreenElement = element;
  document.dispatchEvent(new Event("fullscreenchange"));
};

const mockExit = jest.fn(() => {
  showFullscreen();

  return Promise.resolve();
});

const told: boolean[] = [];
let setOn: (on: boolean) => Promise<boolean>;

const Window: FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const { fullscreen, setFullscreen } = useWindowFullscreen(ref, (on) =>
    told.push(on)
  );

  useEffect(() => {
    setOn = setFullscreen;
  }, [setFullscreen]);

  return (
    <div ref={ref} className="window">
      {fullscreen && (
        <FullscreenStrip name="Demo App" onExit={() => setFullscreen(false)} />
      )}
    </div>
  );
};

let container: HTMLDivElement;
let root: Root;

const strip = (): HTMLElement | null =>
  container.querySelector<HTMLElement>(".fullscreen-strip");

describe("an app's window full screen", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.assign(document, { exitFullscreen: mockExit });
    Object.assign(HTMLElement.prototype, {
      requestFullscreen(this: HTMLElement) {
        showFullscreen(this);

        return Promise.resolve();
      },
    });
  });

  beforeEach(() => {
    fullscreenElement = undefined;
    told.length = 0;
    mockExit.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Window />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("fills the screen with the window, the OS's strip naming the app at its top", async () => {
    let answer = false;

    await act(async () => {
      answer = await setOn(true);
    });

    expect(answer).toBe(true);
    expect(fullscreenElement).toBe(container.querySelector(".window"));
    expect(strip()?.textContent).toBe(`Demo App${EXIT_FULLSCREEN_LABEL}`);
    expect(told).toStrictEqual([true]);
  });

  it("leaves it with Exit on the strip, and tells so", async () => {
    await act(async () => {
      await setOn(true);
    });
    await act(async () => {
      strip()
        ?.querySelector("button")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await Promise.resolve();
    });

    expect(mockExit).toHaveBeenCalledTimes(1);
    expect(strip()).toBeNull();
    expect(told).toStrictEqual([true, false]);
  });

  it("hears the browser leave it by itself (Esc)", async () => {
    await act(async () => {
      await setOn(true);
    });
    act(() => showFullscreen());

    expect(strip()).toBeNull();
    expect(told).toStrictEqual([true, false]);
  });

  it("gives the screen back when the window goes", async () => {
    await act(async () => {
      await setOn(true);
    });
    act(() => root.unmount());
    root = createRoot(container);

    expect(mockExit).toHaveBeenCalledTimes(1);
  });
});

describe("an app's frame under the OS's strip", () => {
  let host: HTMLDivElement;
  let frameRoot: Root;

  const frameHeight = (fullscreen: boolean): string => {
    act(() =>
      frameRoot.render(
        <StyledSandboxedApp
          $background={false}
          $fullscreen={fullscreen}
          $booted
        >
          <iframe title="app" />
        </StyledSandboxedApp>
      )
    );

    return window.getComputedStyle(host.querySelector("iframe") as Element)
      .height;
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    frameRoot = createRoot(host);
  });

  afterEach(() => {
    act(() => frameRoot.unmount());
    host.remove();
  });

  it("leaves the strip's height above the frame while full screen, none otherwise", () => {
    expect(frameHeight(true)).toBe("calc(100% - 28px)");
    expect(frameHeight(false)).toBe("100%");
  });

  it("gives the strip's Exit a height of 24 px", () => {
    act(() =>
      frameRoot.render(
        <StyledSandboxedApp $background={false} $booted $fullscreen>
          <FullscreenStrip name="Demo App" onExit={jest.fn()} />
        </StyledSandboxedApp>
      )
    );

    expect(
      window.getComputedStyle(
        host.querySelector(".fullscreen-strip button") as Element
      ).height
    ).toBe("24px");
  });
});
