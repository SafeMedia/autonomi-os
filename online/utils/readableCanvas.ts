type ContentWindow = Window & typeof globalThis;

type GPUContextPrototype = {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  getCurrentTexture: () => unknown;
};

const PATCHED = Symbol.for("readableCanvas.patched");

const RENDERED_AT = Symbol.for("readableCanvas.renderedAt");

type StampedCanvas = (HTMLCanvasElement | OffscreenCanvas) & {
  [RENDERED_AT]?: number;
};

export const canvasRenderedAt = (
  canvas: HTMLCanvasElement
): number | undefined => (canvas as StampedCanvas)[RENDERED_AT];

export const keepCanvasesReadable = (contentWindow: ContentWindow): void => {
  const canvasPrototype = contentWindow.HTMLCanvasElement
    .prototype as HTMLCanvasElement & { [PATCHED]?: boolean };

  if (canvasPrototype[PATCHED]) return;

  canvasPrototype[PATCHED] = true;

  const { getContext: nativeGetContext } = canvasPrototype;

  canvasPrototype.getContext = function getContext(
    this: HTMLCanvasElement,
    contextId: string,
    options?: WebGLContextAttributes
  ) {
    if (
      contextId === "webgl" ||
      contextId === "webgl2" ||
      contextId === "experimental-webgl"
    ) {
      // eslint-disable-next-line no-param-reassign
      options = Object.assign(options || {}, {
        desynchronized: false,
        preserveDrawingBuffer: true,
      });
    }

    return (
      nativeGetContext as (
        this: HTMLCanvasElement,
        id: string,
        attributes?: WebGLContextAttributes
      ) => null | RenderingContext
    ).call(this, contextId, options);
  } as typeof nativeGetContext;

  const gpuPrototype = (
    contentWindow as unknown as {
      GPUCanvasContext?: { prototype: GPUContextPrototype };
    }
  ).GPUCanvasContext?.prototype;

  if (gpuPrototype) {
    const { getCurrentTexture: nativeGetCurrentTexture } = gpuPrototype;

    gpuPrototype.getCurrentTexture = function getCurrentTexture(
      this: GPUContextPrototype
    ) {
      (this.canvas as StampedCanvas)[RENDERED_AT] = performance.now();

      return nativeGetCurrentTexture.call(this);
    };
  }
};
