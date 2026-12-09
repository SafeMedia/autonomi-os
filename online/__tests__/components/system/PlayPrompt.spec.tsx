import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import PlayPrompt, {
  PLAY_PROMPT_DELAY_MS,
  playPromptText,
} from "components/system/Apps/SandboxedApp/PlayPrompt";
import defaultTheme from "styles/defaultTheme";


let container: HTMLDivElement;
let root: Root;

const notAllowed = (): Error =>
  Object.assign(new Error("play() failed"), { name: "NotAllowedError" });

type Played = { element: HTMLVideoElement; play: jest.SpyInstance };

const elementOf = (
  play: () => Promise<void> = () => Promise.resolve()
): Played => {
  const element = document.createElement("video");

  Object.defineProperty(element, "paused", {
    configurable: true,
    value: true,
    writable: true,
  });

  return {
    element,
    play: jest.spyOn(element, "play").mockImplementation(play),
  };
};

const render = (
  element: HTMLVideoElement,
  onDone: () => void,
  returnToApp: () => void
): void =>
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <PlayPrompt
          element={element}
          name="AutoMusic"
          onDone={onDone}
          returnToApp={returnToApp}
        />
      </ThemeProvider>
    )
  );

const button = (name: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === name
  );

const waitOut = (): void =>
  act(() => {
    jest.advanceTimersByTime(PLAY_PROMPT_DELAY_MS);
  });

describe("the OS's Play over an app's window", () => {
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
    jest.useRealTimers();
  });

  it("shows once the element stayed paused a moment, naming the app, and a click on Play starts it and goes back to the app", async () => {
    const { element, play } = elementOf();
    const onDone = jest.fn();
    const returnToApp = jest.fn();

    render(element, onDone, returnToApp);

    expect(container.textContent).toBe("");

    waitOut();

    expect(container.querySelector("[role=group]")?.textContent).toContain(
      playPromptText("AutoMusic")
    );

    await act(async () => {
      button("Play")?.click();
      await Promise.resolve();
    });

    expect([
      play.mock.calls.length,
      returnToApp.mock.calls.length,
    ]).toStrictEqual([1, 1]);
    expect(onDone).not.toHaveBeenCalled();

    act(() => {
      element.dispatchEvent(new Event("play"));
    });

    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("does not show for an element that plays within the moment (an app starting it muted instead)", () => {
    const { element } = elementOf();
    const onDone = jest.fn();

    render(element, onDone, jest.fn());
    act(() => {
      (element as { paused: boolean }).paused = false;
      element.dispatchEvent(new Event("play"));
    });
    waitOut();

    expect([container.textContent, onDone.mock.calls.length > 0]).toStrictEqual(
      ["", true]
    );
  });

  it("goes on Not now, back to the app; asks on when refused even so, and goes on any other failure", async () => {
    const onDone = jest.fn();
    const returnToApp = jest.fn();

    render(elementOf().element, onDone, returnToApp);
    waitOut();
    act(() => button("Not now")?.click());

    expect([
      onDone.mock.calls.length,
      returnToApp.mock.calls.length,
    ]).toStrictEqual([1, 1]);

    const refusing = elementOf(() => Promise.reject(notAllowed()));

    render(refusing.element, onDone, returnToApp);
    waitOut();
    await act(async () => {
      button("Play")?.click();
      await Promise.resolve();
    });

    expect([
      refusing.play.mock.calls.length,
      onDone.mock.calls.length,
    ]).toStrictEqual([1, 1]);
    expect(button("Play")).toBeDefined();

    const failing = elementOf(() => Promise.reject(new Error("decode")));

    render(failing.element, onDone, returnToApp);
    waitOut();
    await act(async () => {
      button("Play")?.click();
      await Promise.resolve();
    });

    expect(onDone).toHaveBeenCalledTimes(2);
  });
});
