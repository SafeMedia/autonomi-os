import initSqlJs from "sql.js";
import {
  createIndexHandler,
  type IndexRequest,
} from "utils/assistant/indexWorkerCore";


const handle = createIndexHandler((wasmUrl) =>
  initSqlJs(
    wasmUrl
      ? {
          locateFile: (file: string) =>
            file.endsWith(".wasm") ? wasmUrl : file,
        }
      : {}
  )
);

globalThis.addEventListener(
  "message",
  ({ data }: MessageEvent<IndexRequest>) => {
    handle(data).then((response) => {
      const transfer =
        response.ok && response.result instanceof Uint8Array
          ? [response.result.buffer]
          : [];

      globalThis.postMessage(response, { transfer });
    });
  },
  { passive: true }
);
