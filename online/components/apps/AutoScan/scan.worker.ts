import initAntCore, { encryptPublicFile } from "ant-core-wasm";
import {
  type ScanReply,
  type ScanRequest,
} from "components/apps/AutoScan/fingerprint";


type Encrypted = {
  address: string;
  blake3: string;
  chunks: {
    dst_hash: string;
    index: number;
    src_hash: string;
    src_size: number;
  }[];
  data_map_size: number;
};

let ready: Promise<unknown> | undefined;

globalThis.addEventListener(
  "message",
  ({ data }: MessageEvent<ScanRequest>): void => {
    const { bytes, id } = data;

    ready ??= initAntCore();
    ready
      .then(() => {
        const encrypted = encryptPublicFile(new Uint8Array(bytes)) as Encrypted;
        const reply: ScanReply = {
          address: encrypted.address,
          blake3: encrypted.blake3,
          chunks: encrypted.chunks.map((chunk) => ({
            address: chunk.dst_hash,
            index: chunk.index,
            size: chunk.src_size,
            source: chunk.src_hash,
          })),
          dataMapSize: encrypted.data_map_size,
          id,
        };

        globalThis.postMessage(reply);
      })
      .catch((error: unknown) => {
        const reply: ScanReply = {
          id,
          problem: error instanceof Error ? error.message : String(error),
        };

        globalThis.postMessage(reply);
      });
  }
);
