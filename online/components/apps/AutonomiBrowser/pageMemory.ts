import {
  MAX_KEPT_BYTES,
  MAX_KEPT_PAGES,
} from "components/apps/AutonomiBrowser/config";


type KeptPage = {
  bytes: Uint8Array;
  pictures: Map<string, Uint8Array>;
  size: number;
};

export type PageMemory = {
  clear: () => void;
  keepPage: (address: string, bytes: Uint8Array) => void;
  keepPicture: (page: string, address: string, bytes: Uint8Array) => void;
  page: (address: string) => Uint8Array | undefined;
  picture: (address: string) => Uint8Array | undefined;
};

const ownBytes = (bytes: Uint8Array): Uint8Array =>
  bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes
    : new Uint8Array(bytes);

export const createPageMemory = (
  maxPages = MAX_KEPT_PAGES,
  maxBytes = MAX_KEPT_BYTES
): PageMemory => {
  const pages = new Map<string, KeptPage>();
  let total = 0;
  const drop = (address: string): void => {
    const kept = pages.get(address);

    if (!kept) return;

    pages.delete(address);
    total -= kept.size;
  };
  const makeRoom = (bytes: number, added: number, except?: string): void => {
    for (const address of pages.keys()) {
      if (pages.size + added <= maxPages && total + bytes <= maxBytes) return;
      if (address !== except) drop(address);
    }
  };
  const keepPage = (address: string, bytes: Uint8Array): void => {
    drop(address);

    if (maxPages < 1 || bytes.byteLength > maxBytes) return;

    makeRoom(bytes.byteLength, 1);
    pages.set(address, {
      bytes: ownBytes(bytes),
      pictures: new Map(),
      size: bytes.byteLength,
    });
    total += bytes.byteLength;
  };
  const pageShowed = (address: string): Uint8Array | undefined => {
    for (const { pictures } of pages.values()) {
      const bytes = pictures.get(address);

      if (bytes) return bytes;
    }

    return undefined;
  };

  return {
    clear: () => {
      pages.clear();
      total = 0;
    },
    keepPage,
    keepPicture: (page, address, bytes) => {
      const kept = pages.get(page);

      if (
        !kept ||
        kept.pictures.has(address) ||
        kept.size + bytes.byteLength > maxBytes
      ) {
        return;
      }

      makeRoom(bytes.byteLength, 0, page);
      kept.pictures.set(address, ownBytes(bytes));
      kept.size += bytes.byteLength;
      total += bytes.byteLength;
    },
    page: (address) => {
      const kept = pages.get(address);

      if (!kept) {
        const shown = pageShowed(address);

        if (shown) keepPage(address, shown);

        return shown;
      }

      pages.delete(address);
      pages.set(address, kept);

      return kept.bytes;
    },
    picture: (address) => pages.get(address)?.bytes ?? pageShowed(address),
  };
};
