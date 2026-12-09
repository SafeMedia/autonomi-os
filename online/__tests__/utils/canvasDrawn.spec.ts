import { isCanvasDrawn } from "utils/functions";


const WIDTH = 40;
const HEIGHT = 30;

const canvasOf = (pixels: Uint8ClampedArray): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");

  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  jest.spyOn(canvas, "getContext").mockReturnValue({
    getImageData: () => ({ data: pixels }),
  } as unknown as ReturnType<HTMLCanvasElement["getContext"]>);

  return canvas;
};

const filled = (rgba: readonly number[]): Uint8ClampedArray => {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);

  for (let at = 0; at < pixels.length; at += 4) pixels.set(rgba, at);

  return pixels;
};

const withNoise = (
  pixels: Uint8ClampedArray,
  every = 97
): Uint8ClampedArray => {
  const noisy = Uint8ClampedArray.from(pixels);

  for (let at = 0; at < noisy.length; at += every) {
    noisy[at] += noisy[at] % 2 === 0 ? 1 : -1;
  }

  return noisy;
};

describe("whether a canvas is drawn", () => {
  afterEach(() => jest.restoreAllMocks());

  it("takes a blank canvas as blank: opaque black, white, see-through", () => {
    expect(isCanvasDrawn(canvasOf(filled([0, 0, 0, 255])))).toBe(false);
    expect(isCanvasDrawn(canvasOf(filled([255, 255, 255, 255])))).toBe(false);
    expect(isCanvasDrawn(canvasOf(filled([0, 0, 0, 0])))).toBe(false);
  });

  it("takes a blank canvas as blank with the noise such browsers add to a read", () => {
    expect(isCanvasDrawn(canvasOf(withNoise(filled([0, 0, 0, 255]))))).toBe(
      false
    );
    expect(
      isCanvasDrawn(canvasOf(withNoise(filled([255, 255, 255, 255]), 13)))
    ).toBe(false);
    expect(isCanvasDrawn(canvasOf(withNoise(filled([0, 0, 0, 0]), 5)))).toBe(
      false
    );
  });

  it("takes a canvas with color as drawn", () => {
    expect(isCanvasDrawn(canvasOf(filled([192, 192, 192, 255])))).toBe(true);
    expect(isCanvasDrawn(canvasOf(withNoise(filled([0, 128, 255, 255]))))).toBe(
      true
    );
  });

  it("takes black and white content as drawn: white text on black, black on white", () => {
    const text = filled([0, 0, 0, 255]);

    text.set([255, 255, 255, 255], 4 * 50);
    text.set([255, 255, 255, 255], 4 * 51);

    expect(isCanvasDrawn(canvasOf(text))).toBe(true);

    const dot = filled([255, 255, 255, 255]);

    dot.set([0, 0, 0, 255], 4 * 300);

    expect(isCanvasDrawn(canvasOf(dot))).toBe(true);
  });

  it("takes a handful of colored channels as noise, and more as a drawing", () => {
    const few = filled([0, 0, 0, 255]);

    for (let at = 0; at < 10; at += 1) few[at * 400] = 40;

    expect(isCanvasDrawn(canvasOf(few))).toBe(false);

    const many = filled([0, 0, 0, 255]);

    for (let at = 0; at < 40; at += 1) many[at * 100] = 40;

    expect(isCanvasDrawn(canvasOf(many))).toBe(true);
  });

  it("takes no canvas, or one of no size, as not drawn", () => {
    const empty = document.createElement("canvas");

    empty.width = 0;

    expect(isCanvasDrawn(empty)).toBe(false);
    expect(isCanvasDrawn(undefined)).toBe(false);
  });
});
