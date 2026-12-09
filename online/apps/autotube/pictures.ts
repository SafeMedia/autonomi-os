import { backgroundSlot } from "apps/autotube/backgroundSlot";
import { type Catalog } from "apps/autotube/catalog";
import { pictureThumbnail } from "apps/autotube/frames";
import { isObjectUrlType } from "apps/autotube/media";
import { headFormat } from "apps/autotube/mediaSignature";
import { os } from "apps/autotube/os";
import {
  cachedPicture,
  keepPicture,
  MAX_CACHED_PICTURE_BYTES,
} from "apps/autotube/thumbnailCache";


export const MAX_PICTURE_DOWNLOAD = 2 * 1024 ** 2;
export const PICTURE_TIMEOUT_MS = 2 * 60_000;

export const pictureAddresses = (catalog: Catalog): string[] => [
  ...new Set(
    [
      ...catalog.videos.map(({ thumbnail }) => thumbnail),
      ...catalog.playlists.map(({ cover }) => cover),
    ].flatMap((picture) =>
      typeof picture === "object" && "address" in picture
        ? [picture.address]
        : []
    )
  ),
];

export const missingPictures = (catalog: Catalog): string[] =>
  pictureAddresses(catalog).filter(
    (address) => cachedPicture(address) === undefined
  );

const bytesOfDataUrl = (url: string): Uint8Array =>
  Uint8Array.from(
    atob(url.slice(url.indexOf(",") + 1)),
    (character) => character.codePointAt(0) ?? 0
  );

const keptForm = async (
  bytes: Uint8Array,
  type: string
): Promise<{ bytes: Uint8Array; type: string } | undefined> => {
  if (bytes.length <= MAX_CACHED_PICTURE_BYTES) return { bytes, type };

  const url = await pictureThumbnail(new Blob([bytes as BlobPart], { type }));

  return url ? { bytes: bytesOfDataUrl(url), type: "image/jpeg" } : undefined;
};

const downloadPicture = async (
  address: string,
  signal?: AbortSignal
): Promise<Uint8Array> => {
  const release = await backgroundSlot("picture", signal);
  const controller = new AbortController();
  const timer = window.setTimeout(
    () => controller.abort(new Error("Timed out")),
    PICTURE_TIMEOUT_MS
  );
  const onAbort = (): void => controller.abort(signal?.reason);

  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const { bytes } = await os().autonomi.download(address, {
      maxBytes: MAX_PICTURE_DOWNLOAD,
      signal: controller.signal,
    });

    return new Uint8Array(bytes);
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    release();
  }
};

export const loadPictures = async (
  addresses: readonly string[],
  {
    onFailed,
    onProgress,
    signal,
  }: {
    onFailed?: (address: string) => void;
    onProgress?: (done: number) => void;
    signal?: AbortSignal;
  } = {}
): Promise<{ failed: number; loaded: number }> => {
  let loaded = 0;
  let failed = 0;

  for (const address of addresses) {
    if (signal?.aborted) break;

    try {
      // eslint-disable-next-line no-await-in-loop
      const bytes = await downloadPicture(address, signal);
      const format = headFormat(bytes, bytes.length);

      if (signal?.aborted) break;
      if (!format || !isObjectUrlType(format.browserType)) {
        throw new Error("Not a picture");
      }

      // eslint-disable-next-line no-await-in-loop
      const kept = await keptForm(bytes, format.browserType);

      if (!kept || !keepPicture(address, kept.bytes, kept.type)) {
        throw new Error("Not kept");
      }

      loaded += 1;
    } catch {
      if (signal?.aborted) break;

      failed += 1;
      onFailed?.(address);
    }

    onProgress?.(loaded + failed);
  }

  return { failed, loaded };
};
