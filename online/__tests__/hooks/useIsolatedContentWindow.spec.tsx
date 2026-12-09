import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as FileDrop from "components/system/Files/FileManager/useFileDrop";
import type * as MenuContext from "contexts/menu";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import useIsolatedContentWindow from "hooks/useIsolatedContentWindow";


const ID = "Emulator";
const mockSetForegroundId = jest.fn<void, [string]>();
const mockForeground = { id: "" };

jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => mockForeground.id,
  useSessionActions: () =>
    ({ setForegroundId: mockSetForegroundId }) as unknown as ReturnType<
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

type Make = () => undefined | (Window & typeof globalThis);

const Host: FC<{ hidden: boolean; onReady: (make: Make) => void }> = ({
  hidden,
  onReady,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const make = useIsolatedContentWindow(ID, containerRef);

  useEffect(() => {
    if (make) onReady(make);
  }, [make, onReady]);

  return <div ref={containerRef} hidden={hidden} />;
};

const clickIn = (frame: Window & typeof globalThis): void =>
  act(() => {
    frame.document.body.dispatchEvent(
      new frame.MouseEvent("click", { bubbles: true })
    );
  });

describe("the frame of the emulator's game", () => {
  let root: Root;
  let host: HTMLDivElement;

  const makeFrame = (
    hidden: boolean,
    inFront = false
  ): Window & typeof globalThis => {
    const made: Make[] = [];

    mockForeground.id = inFront ? ID : "";
    act(() =>
      root.render(<Host hidden={hidden} onReady={(make) => made.push(make)} />)
    );
    act(() => jest.advanceTimersToNextFrame());

    let frame: undefined | (Window & typeof globalThis);

    act(() => {
      frame = made[0]?.();
    });

    if (!frame) throw new Error("No frame made");

    return frame;
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockSetForegroundId.mockClear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    jest
      .spyOn(HTMLIFrameElement.prototype, "getClientRects")
      .mockImplementation(function drawn(this: HTMLIFrameElement) {
        return (this.closest("[hidden]") ? [] : [{}]) as unknown as DOMRectList;
      });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("takes the focus on a click in it, and brings its window to the front", () => {
    const frame = makeFrame(false);
    const focus = jest.spyOn(frame, "focus").mockImplementation();

    clickIn(frame);

    expect(focus).toHaveBeenCalledTimes(1);
    expect(mockSetForegroundId.mock.calls).toStrictEqual([[ID]]);
  });

  it("takes no focus out of view, nor brings its window to the front, on a click in it (the save of a game left for the library)", () => {
    const frame = makeFrame(true);
    const focus = jest.spyOn(frame, "focus").mockImplementation();

    clickIn(frame);

    expect(focus).not.toHaveBeenCalled();
    expect(mockSetForegroundId).not.toHaveBeenCalled();
  });

  it("takes the focus as its window comes to the front", () => {
    const frame = makeFrame(false, true);
    const focus = jest.spyOn(frame, "focus").mockImplementation();

    act(() => jest.advanceTimersToNextFrame());

    expect(focus).toHaveBeenCalledTimes(1);
  });

  it("takes no focus out of view as its window comes to the front", () => {
    const frame = makeFrame(true, true);
    const focus = jest.spyOn(frame, "focus").mockImplementation();

    act(() => jest.advanceTimersToNextFrame());

    expect(focus).not.toHaveBeenCalled();
  });
});
