import { basename, join } from "path";
import { saveExtension } from "components/apps/V86/config";
import { type LibraryStateFileSystem } from "components/system/Library/types";
import { ICON_CACHE, ICON_CACHE_EXTENSION, SAVE_PATH } from "utils/constants";


export const NOT_DISCARDED_TEXT = "The saved state could not be discarded.";

export const saveNameOf = (imageUrl: string): string =>
  `${basename(imageUrl)}${saveExtension}`;

export const savePathOf = (imageUrl: string): string =>
  join(SAVE_PATH, saveNameOf(imageUrl));

export const saveIconPathOf = (imageUrl: string): string =>
  join(ICON_CACHE, `${savePathOf(imageUrl)}${ICON_CACHE_EXTENSION}`);

export const isGzipped = (bytes: Uint8Array): boolean =>
  bytes.length > 1 && bytes[0] === 0x1f && bytes[1] === 0x8b;

const CHUNK_BYTES = 1024 ** 2;

const through = async (
  bytes: Uint8Array,
  stream: {
    readable: ReadableStream<Uint8Array>;
    writable: WritableStream<BufferSource>;
  }
): Promise<Buffer> => {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const writing = (async (): Promise<void> => {
    for (let at = 0; at < bytes.length; at += CHUNK_BYTES) {
      // eslint-disable-next-line no-await-in-loop
      await writer.write(
        bytes.subarray(at, at + CHUNK_BYTES) as Uint8Array<ArrayBuffer>
      );
    }

    await writer.close();
  })();
  const reading = (async (): Promise<Uint8Array[]> => {
    const chunks: Uint8Array[] = [];

    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();

      if (done) return chunks;

      chunks.push(value);
    }
  })();
  const [, chunks] = await Promise.all([writing, reading]);

  return Buffer.concat(chunks);
};

export const compressState = (state: Uint8Array): Promise<Buffer> =>
  typeof CompressionStream === "function"
    ? through(state, new CompressionStream("gzip"))
    : Promise.resolve(
        Buffer.from(state.buffer, state.byteOffset, state.byteLength)
      );

export const expandState = (saved: Buffer): Promise<Buffer> =>
  isGzipped(saved) && typeof DecompressionStream === "function"
    ? through(saved, new DecompressionStream("gzip"))
    : Promise.resolve(saved);

const writing = new Map<string, Promise<void>>();

export const noteSaving = (savePath: string, done: Promise<unknown>): void => {
  const settled: Promise<void> = Promise.allSettled([done]).then(() => {
    if (writing.get(savePath) === settled) writing.delete(savePath);
  });

  writing.set(savePath, settled);
};

export const saveWritten = (savePath: string): Promise<void> =>
  writing.get(savePath) ?? Promise.resolve();

export const hasState = async (
  fs: LibraryStateFileSystem,
  imageUrl: string
): Promise<boolean> => {
  const savePath = savePathOf(imageUrl);

  await saveWritten(savePath);

  return fs.exists(savePath);
};

export const discardState = async (
  fs: LibraryStateFileSystem,
  imageUrl: string
): Promise<void> => {
  const savePath = savePathOf(imageUrl);

  await saveWritten(savePath);

  try {
    await fs.deletePath(savePath);
    await fs.deletePath(saveIconPathOf(imageUrl)).catch(() => {
      // empty
    });
  } catch {
    throw new Error(NOT_DISCARDED_TEXT);
  }

  await fs.updateFolder(SAVE_PATH, undefined, basename(savePath));
};
