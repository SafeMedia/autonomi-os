import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import BootIndicator, {
  BOOT_INDICATOR_DELAY_MS,
  BOOT_TEXT,
} from "components/system/Desktop/BootIndicator";
import defaultTheme from "styles/defaultTheme";


let container: HTMLDivElement;
let root: Root;

const render = (booting: boolean): void =>
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <BootIndicator booting={booting} />
      </ThemeProvider>
    )
  );

describe("the desktop's boot indicator", () => {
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

  it("says the OS is starting once the start takes a moment, as a status", () => {
    render(true);

    expect(container.textContent).toBe("");

    act(() => jest.advanceTimersByTime(BOOT_INDICATOR_DELAY_MS));

    expect(container.textContent).toBe(BOOT_TEXT);
    expect(container.querySelector("[role='status']")).not.toBeNull();
  });

  it("goes as the desktop's files are listed", () => {
    render(true);
    act(() => jest.advanceTimersByTime(BOOT_INDICATOR_DELAY_MS));
    render(false);

    expect(container.textContent).toBe("");
  });

  it("never shows for a quick start", () => {
    render(true);
    act(() => jest.advanceTimersByTime(BOOT_INDICATOR_DELAY_MS - 100));
    render(false);
    act(() => jest.advanceTimersByTime(BOOT_INDICATOR_DELAY_MS));

    expect(container.textContent).toBe("");
  });
});
