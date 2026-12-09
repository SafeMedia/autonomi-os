import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import type * as FileDrop from "components/system/Files/FileManager/useFileDrop";
import type * as MenuContext from "contexts/menu";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import useIsolatedContentWindow from "hooks/useIsolatedContentWindow";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const REFUSED = 'Connections are set to "None" in Settings › Network.';

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => "",
  useSessionActions: () =>
    ({ setForegroundId: jest.fn() }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcess: () => ({}) as ReturnType<typeof ProcessContext.getProcess>,
  useProcess: () =>
    ({ maximized: false }) as unknown as ReturnType<
      typeof ProcessContext.useProcess
    >,
}));
jest.mock<Partial<typeof MenuContext>>("contexts/menu", () => ({
  useMenuIsOpen: () => false,
}));
jest.mock<typeof FileDrop>(
  "components/system/Files/FileManager/useFileDrop",
  () =>
    ({
      __esModule: true,
      default: () => ({ onDragOver: jest.fn(), onDrop: jest.fn() }),
    }) as unknown as typeof FileDrop
);

const openOutcome = (realm: Window & typeof globalThis): string => {
  try {
    new realm.XMLHttpRequest().open("GET", "https://example.org/data.json");

    return "opened";
  } catch (error) {
    return (error as Error).message;
  }
};

type Make = () => undefined | (Window & typeof globalThis);

const Host: FC<{ onReady: (make: Make) => void }> = ({ onReady }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const make = useIsolatedContentWindow("Emulator", containerRef);

  useEffect(() => {
    if (make) onReady(make);
  }, [make, onReady]);

  return <div ref={containerRef} />;
};

describe("the guards in place", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    loadSettings({ connections: "none" });
  });

  afterEach(() => {
    resetSettings();
    localStorage.clear();
  });

  it("guard the OS window as the OS boots, before anything is drawn", async () => {
    const nativeOpen = window.XMLHttpRequest.prototype.open;
    const before = openOutcome(window);

    await import("pages/_app");

    expect(before).toBe("opened");
    expect(window.XMLHttpRequest.prototype.open).not.toBe(nativeOpen);
    expect(openOutcome(window)).toBe(REFUSED);
  });

  it("guard each same-origin frame made for an app, as it is made", async () => {
    const made: Make[] = [];
    const container = document.createElement("div");
    const root = createRoot(container);

    document.body.append(container);
    act(() => root.render(<Host onReady={(make) => made.push(make)} />));
    await act(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        })
    );

    let realm = window;

    act(() => {
      realm = made[0]?.() as Window & typeof globalThis;
    });
    setSetting("connections", "none");

    expect(realm).not.toBe(window);
    expect(openOutcome(realm)).toBe(REFUSED);

    act(() => root.unmount());
    container.remove();
  });
});
