import {
  DEFAULT_WEBAMP_SCALE,
  fitWebampToDesktop,
  moveScaleDrag,
  scaleHandlePosition,
  startScaleDrag,
  type WebampBox,
  webampBox,
  webampOnDesktop,
  webampPositions,
  webampScaleStep,
  webampStartLayout,
} from "components/apps/Webamp/functions";
import { type WebampCI } from "components/apps/Webamp/types";


type State = ReturnType<WebampCI["store"]["getState"]>;

const VIEWPORT = { height: 870, width: 1440 };

const stateOf = (overrides: Partial<State> = {}): State => ({
  display: { closed: false, doubled: false },
  tracks: [],
  windows: {
    genWindows: {
      equalizer: {
        canDouble: true,
        open: false,
        position: { x: 100, y: 116 },
        size: [0, 0],
      },
      main: {
        canDouble: true,
        open: true,
        position: { x: 100, y: 50 },
        size: [0, 0],
      },
      milkdrop: {
        canDouble: false,
        open: false,
        position: { x: -275, y: -116 },
        size: [0, 0],
      },
      playlist: {
        canDouble: false,
        open: true,
        position: { x: 100, y: 166 },
        size: [0, 0],
      },
    },
  },
  ...overrides,
});

const START_BOX: WebampBox = { bottom: 282, left: 100, right: 375, top: 50 };

describe("webampBox", () => {
  it("is the box around the open windows, in Webamp's units", () => {
    expect(webampBox(stateOf())).toStrictEqual(START_BOX);
  });

  it("follows resized and shaded windows", () => {
    const state = stateOf();
    const { genWindows = {} } = state.windows ?? {};

    genWindows.playlist = { ...genWindows.playlist, size: [2, 3] };

    expect(webampBox(state)).toStrictEqual({
      bottom: 166 + 116 + 29 * 3,
      left: 100,
      right: 100 + 275 + 25 * 2,
      top: 50,
    });

    genWindows.playlist = { ...genWindows.playlist, shade: true };

    expect(webampBox(state)).toStrictEqual({
      bottom: 166 + 14,
      left: 100,
      right: 100 + 275 + 25 * 2,
      top: 50,
    });
  });

  it("doubles the windows that double size mode doubles, and leaves out Milkdrop's desktop mode", () => {
    const state = stateOf();
    const { genWindows = {} } = state.windows ?? {};

    expect(
      webampBox({ ...state, display: { closed: false, doubled: true } })
    ).toStrictEqual({ bottom: 282, left: 100, right: 650, top: 50 });

    genWindows.milkdrop = {
      ...genWindows.milkdrop,
      open: true,
      position: { x: 900, y: 50 },
    };

    expect(
      webampBox({ ...state, milkdrop: { display: "DESKTOP" } })?.right
    ).toBe(375);
    expect(
      webampBox({ ...state, milkdrop: { display: "WINDOW" } })?.right
    ).toBe(1175);
  });

  it("is undefined while no window is open", () => {
    expect(webampBox(stateOf({ windows: { genWindows: {} } }))).toBeUndefined();
  });
});

describe("webampStartLayout", () => {
  it("starts twice the size, centred on the desktop", () => {
    const { main, scale } = webampStartLayout({
      step: 0.5,
      viewport: VIEWPORT,
    });

    expect(scale).toBe(DEFAULT_WEBAMP_SCALE);
    expect(main).toStrictEqual({ x: 223, y: 102 });
  });

  it("takes the saved scale and position (screen pixels), keeping the player on the desktop", () => {
    expect(
      webampStartLayout({
        position: { x: 600, y: 300 },
        scale: 1.5,
        step: 0.5,
        viewport: VIEWPORT,
      })
    ).toStrictEqual({ main: { x: 400, y: 200 }, scale: 1.5 });
    expect(
      webampStartLayout({
        position: { x: 1300, y: 800 },
        scale: 2,
        step: 0.5,
        viewport: VIEWPORT,
      })
    ).toStrictEqual({ main: { x: 445, y: 203 }, scale: 2 });
  });

  it("starts smaller on a small desktop, on a step, and never below 1", () => {
    expect(
      webampStartLayout({ step: 1, viewport: { height: 600, width: 800 } })
        .scale
    ).toBe(2);
    expect(
      webampStartLayout({ step: 1, viewport: { height: 400, width: 500 } })
        .scale
    ).toBe(1);
    expect(
      webampStartLayout({ step: 0.5, viewport: { height: 200, width: 200 } })
        .scale
    ).toBe(1);
    expect(
      webampStartLayout({ scale: 2.5, step: 1, viewport: VIEWPORT }).scale
    ).toBe(2);
    expect(
      webampStartLayout({
        scale: Number.NaN,
        step: 0.5,
        viewport: VIEWPORT,
      }).scale
    ).toBe(DEFAULT_WEBAMP_SCALE);
  });
});

describe("webampScaleStep", () => {
  it.each([
    [1, 1],
    [1.25, 1],
    [2, 0.5],
    [3, 1 / 3],
    [0.5, 1],
  ])(
    "at a devicePixelRatio of %p, scales in steps of %p (whole device pixels per skin pixel)",
    (ratio, step) => {
      expect(webampScaleStep(ratio)).toBe(step);
    }
  );
});

describe("scaling by a corner", () => {
  const positions = webampPositions(stateOf());
  const SCALE = 2;
  const bottomRight = startScaleDrag(
    START_BOX,
    SCALE,
    { x: 1, y: 1 },
    { x: 755, y: 570 },
    positions
  );

  const at = (x: number, y: number, step = 0.5): number =>
    moveScaleDrag(bottomRight, { x, y }, step, VIEWPORT).scale;

  it("keeps the opposite corner where it is, and every window docked", () => {
    const { positions: moved, scale } = moveScaleDrag(
      bottomRight,
      { x: 1030, y: 802 },
      0.5,
      VIEWPORT
    );
    const box = webampBox(
      stateOf({
        windows: {
          genWindows: Object.fromEntries(
            Object.entries(stateOf().windows?.genWindows ?? {}).map(
              ([windowId, genWindow]) => [
                windowId,
                { ...genWindow, position: moved[windowId] },
              ]
            )
          ),
        },
      })
    );

    expect(scale).toBe(3);
    expect({
      left: (box?.left ?? 0) * scale,
      top: (box?.top ?? 0) * scale,
    }).toStrictEqual({ left: 201, top: 99 });
    expect(moved.playlist.y - moved.main.y).toBe(116);
    expect(
      Object.values(moved).every(({ x, y }) => [x, y].every(Number.isInteger))
    ).toBe(true);
  });

  it("scales in steps, from 1 up to what keeps the player on the desktop", () => {
    expect(at(755, 570)).toBe(2);
    expect(at(600, 450)).toBe(1.5);
    expect(at(0, 0)).toBe(1);
    expect(at(3000, 3000)).toBe(3);
    expect(at(600, 450, 1)).toBe(1);
  });

  it("lets a player larger than the desktop keep its size or shrink, not grow", () => {
    const tooLarge = startScaleDrag(
      START_BOX,
      4,
      { x: 1, y: 1 },
      { x: 1500, y: 1128 },
      positions
    );
    const tooLargeAt = (x: number, y: number): number =>
      moveScaleDrag(tooLarge, { x, y }, 0.5, VIEWPORT).scale;

    expect(tooLargeAt(2000, 1500)).toBe(4);
    expect(tooLargeAt(1000, 700)).toBe(2);
  });

  it("lets it not grow by its top left corner either, its opposite corner being past the desktop", () => {
    const tooLargeTopLeft = startScaleDrag(
      START_BOX,
      4,
      { x: -1, y: -1 },
      { x: 400, y: 200 },
      positions
    );

    expect(
      moveScaleDrag(tooLargeTopLeft, { x: 0, y: 0 }, 0.5, VIEWPORT).scale
    ).toBe(4);
  });
});

describe("fitWebampToDesktop", () => {
  const positions = webampPositions(stateOf());

  it("makes the player smaller when the desktop no longer holds it, from its top left corner", () => {
    const fitted = fitWebampToDesktop(START_BOX, positions, 3, 3, 0.5, {
      height: 500,
      width: 700,
    });

    expect(fitted?.scale).toBe(2);
    expect(fitted?.positions.main).toStrictEqual({ x: 150, y: 75 });
  });

  it("leaves a player that fits at the chosen scale alone, and never goes below 1", () => {
    expect(
      fitWebampToDesktop(START_BOX, positions, 2, 2, 0.5, VIEWPORT)
    ).toBeUndefined();
    expect(
      fitWebampToDesktop(START_BOX, positions, 1, 2, 0.5, {
        height: 100,
        width: 100,
      })
    ).toBeUndefined();
  });

  it("brings the player back up to the chosen scale when the desktop has room again", () => {
    expect(
      fitWebampToDesktop(START_BOX, positions, 2, 3, 0.5, VIEWPORT)?.scale
    ).toBe(3);
    expect(
      fitWebampToDesktop(START_BOX, positions, 2, 3, 0.5, {
        height: 600,
        width: 800,
      })?.scale
    ).toBe(2.5);
  });
});

describe("webampOnDesktop", () => {
  const DESKTOP = { height: 738, width: 1366 };
  const positions = { main: { x: 204, y: 69 }, playlist: { x: 204, y: 301 } };
  const shiftOf = (box: WebampBox): unknown => {
    const moved = webampOnDesktop(box, positions, 2, DESKTOP);

    return moved && { x: moved.main.x - 204, y: moved.main.y - 69 };
  };

  it("moves every window by the same whole units when the player grew past the desktop", () => {
    expect(
      shiftOf({ bottom: 417, left: 204, right: 754, top: 69 })
    ).toStrictEqual({ x: -71, y: -48 });
    expect(
      shiftOf({ bottom: 417, left: 204, right: 479, top: 69 })
    ).toStrictEqual({ x: 0, y: -48 });
  });

  it("leaves a player on the desktop alone, and puts one larger than it at its top left", () => {
    expect(
      shiftOf({ bottom: 301, left: 204, right: 479, top: 69 })
    ).toBeUndefined();
    expect(
      shiftOf({ bottom: 500, left: 100, right: 900, top: 50 })
    ).toStrictEqual({
      x: -100,
      y: -50,
    });
    expect(
      shiftOf({ bottom: 300, left: -20, right: 255, top: 69 })
    ).toStrictEqual({
      x: 20,
      y: 0,
    });
  });
});

describe("scaleHandlePosition", () => {
  it("puts each handle 9 pixels outside the corner and 3 inside, on the desktop", () => {
    expect(
      [
        { x: -1, y: -1 },
        { x: 1, y: 1 },
      ].map((corner) =>
        scaleHandlePosition(START_BOX, 2, corner as never, VIEWPORT)
      )
    ).toStrictEqual([
      { left: 191, top: 91 },
      { left: 747, top: 561 },
    ]);
    expect(
      scaleHandlePosition(
        { bottom: 232, left: 100, right: 375, top: 0 },
        2,
        { x: 1, y: -1 },
        VIEWPORT
      )
    ).toStrictEqual({ left: 747, top: 0 });
    expect(
      scaleHandlePosition(
        { bottom: 435, left: 0, right: 720, top: 0 },
        2,
        { x: 1, y: 1 },
        VIEWPORT
      )
    ).toStrictEqual({ left: 1437, top: 867 });
  });
});
