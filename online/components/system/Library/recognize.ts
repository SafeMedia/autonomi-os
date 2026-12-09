import { basename } from "path";
import {
  addressOfBytes,
  existsOnAutonomi,
} from "components/system/Library/address";
import { isAppDataPath } from "utils/apps/fileHandles";
import { recordUploaded } from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import { autonomiAllowed } from "utils/connections";


export const RECOGNIZE_MAX_BYTES = 32 * 1024 * 1024;
export const RECOGNIZE_TIMEOUT_MS = 20_000;
const RECOGNIZE_MIN_BYTES = 3;

export type RecognizeFileSystem = {
  readFile: (path: string) => Promise<Buffer>;
  stat: (path: string) => Promise<{ mtimeMs: number; size: number }>;
};

const lookedFor = new Map<string, Promise<string | undefined>>();

export const resetRecognized = (): void => {
  lookedFor.clear();
};

export const recognizeOnAutonomi = async (
  fs: RecognizeFileSystem,
  path: string,
  signal?: AbortSignal
): Promise<string | undefined> => {
  if (!autonomiAllowed() || isAppDataPath(path)) return undefined;

  const stats = await fs.stat(path);

  if (stats.size < RECOGNIZE_MIN_BYTES || stats.size > RECOGNIZE_MAX_BYTES) {
    return undefined;
  }

  const key = `${path}\0${stats.size}\0${stats.mtimeMs}`;
  const known = lookedFor.get(key);

  if (known) return known;

  const look = (async (): Promise<string | undefined> => {
    const bytes = new Uint8Array(await fs.readFile(path));

    if (bytes.length !== stats.size) throw new Error("The file changed");

    const address = await addressOfBytes(bytes);
    const bounded = new AbortController();
    const timer = setTimeout(() => bounded.abort(), RECOGNIZE_TIMEOUT_MS);
    const onAbort = (): void => bounded.abort();

    signal?.addEventListener("abort", onAbort, { once: true });

    let exists: boolean;

    try {
      exists = await existsOnAutonomi(address, bounded.signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }

    if (!exists) return undefined;

    await recordUploaded({
      address,
      blake3: await blake3Hex(bytes),
      contentType: "application/octet-stream",
      mtimeMs: stats.mtimeMs,
      name: basename(path),
      path,
      size: bytes.length,
      uploadedAt: Date.now(),
    });

    return address;
  })();

  lookedFor.set(key, look);
  look.catch(() => lookedFor.delete(key));

  return look;
};
