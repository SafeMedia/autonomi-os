import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type WebampCI } from "components/apps/Webamp/types";
import useWebampScale from "components/apps/Webamp/useWebampScale";
import type * as SessionContext from "contexts/session";


jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setWindowStates: jest.fn() }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
  useWindowState: () => ({ scale: 3 }),
}));

const applyScale = jest.fn((scale: number) => {
  window.__webampScale = scale;
});

type Props = { ready: boolean; webamp?: WebampCI };

const Player = ({ ready, webamp }: Props): React.ReactElement => {
  useWebampScale("Webamp", webamp, ready, applyScale);

  return <span />;
};

const fakeWebamp = (): WebampCI & { dispatch: jest.Mock } => {
  const dispatch = jest.fn();
  const state = {
    display: { closed: false, doubled: false },
    tracks: [],
    windows: {
      genWindows: {
        main: { open: true, position: { x: 100, y: 50 }, size: [0, 0] },
        playlist: { open: true, position: { x: 100, y: 166 }, size: [0, 0] },
      },
    },
  };

  return {
    dispatch,
    store: { dispatch, getState: () => state, subscribe: () => jest.fn() },
  } as unknown as WebampCI & { dispatch: jest.Mock };
};

let root: Root;

const render = (props: Props): void => {
  act(() => {
    root.render(<Player {...props} />);
  });
};

describe("useWebampScale on a smaller desktop", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    root = createRoot(document.createElement("div"));
  });

  afterEach(() => {
    act(() => root.unmount());
    delete window.__webampScale;
  });

  it("listens for resizes from the moment it mounts, before Webamp starts", () => {
    const listen = jest.spyOn(window, "addEventListener");

    render({ ready: false });

    expect(listen.mock.calls.map(([type]) => type)).toContain("resize");
    listen.mockRestore();
  });

  it("makes the player smaller once it no longer fits, keeping its top left corner", () => {
    const webamp = fakeWebamp();

    window.__webampScale = 3;
    render({ ready: false });
    render({ ready: true, webamp });
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 600,
    });
    window.dispatchEvent(new Event("resize"));

    expect(applyScale).toHaveBeenCalledWith(2);
    expect(webamp.dispatch).toHaveBeenCalledWith({
      positions: {
        main: { x: 150, y: 75 },
        playlist: { x: 150, y: 191 },
      },
      type: "UPDATE_WINDOW_POSITIONS",
    });
  });
});
