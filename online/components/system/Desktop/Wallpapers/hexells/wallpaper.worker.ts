import { libs, ROOT_PATH } from "components/system/Desktop/Wallpapers/hexells";
import { type OffscreenRenderProps } from "components/system/Desktop/Wallpapers/types";
import { withBasePath } from "utils/basePath";

declare global {
  var Demo: new (canvas: OffscreenCanvas, rootPath: string) => unknown;
  var Hexells: unknown;
  var demoCanvasRect: DOMRect;
  var devicePixelRatio: number;
}

globalThis.addEventListener(
  "message",
  ({ data }: { data: DOMRect | OffscreenRenderProps | string }) => {
    if (typeof WebGLRenderingContext === "undefined") return;

    if (data === "init") {
      globalThis.importScripts(...libs.map(withBasePath));
    } else if (data instanceof DOMRect) {
      globalThis.demoCanvasRect = data;
    } else {
      const { canvas, devicePixelRatio } = data as OffscreenRenderProps;

      globalThis.devicePixelRatio = devicePixelRatio;

      try {
        globalThis.Hexells = new globalThis.Demo(
          canvas,
          withBasePath(ROOT_PATH)
        );
      } catch (error) {
        globalThis.postMessage({
          message: (error as Error)?.message,
          type: "[error]",
        });
      }
    }
  },
  { passive: true }
);
