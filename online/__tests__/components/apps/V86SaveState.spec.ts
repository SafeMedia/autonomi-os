import { join } from "path";
import {
  CompressionStream as NodeCompressionStream,
  DecompressionStream as NodeDecompressionStream,
} from "stream/web";
import { gunzipSync, gzipSync } from "zlib";
import {
  compressState,
  discardState,
  expandState,
  hasState,
  isGzipped,
  NOT_DISCARDED_TEXT,
  noteSaving,
  saveIconPathOf,
  saveNameOf,
  savePathOf,
} from "components/apps/V86/saveState";
import { type LibraryStateFileSystem } from "components/system/Library/types";
import { ICON_CACHE, SAVE_PATH } from "utils/constants";


const LINUX = "/Users/Public/Documents/Disk images/Linux.bin";
const LINUX_SAVE = join(SAVE_PATH, "Linux.bin.bin.save");
const LINUX_ICON = join(ICON_CACHE, `${LINUX_SAVE}.cache`);

const aState = (): Uint8Array => {
  const state = new Uint8Array(3 * 1024 ** 2 + 5);

  state.set([1, 2, 3, 4, 5], 0);
  state.set([9, 8, 7, 6, 5], state.length - 5);

  return state;
};

const fakeFs = (
  files: string[]
): LibraryStateFileSystem & {
  deleted: string[];
  files: Set<string>;
  told: unknown[][];
} => {
  const present = new Set(files);
  const deleted: string[] = [];
  const told: unknown[][] = [];

  return {
    deleted,
    deletePath: (path) => {
      deleted.push(path);

      return Promise.resolve(present.delete(path));
    },
    exists: (path) => Promise.resolve(present.has(path)),
    files: present,
    told,
    updateFolder: (...args) => {
      told.push(args);

      return Promise.resolve();
    },
  };
};

const streams = globalThis as {
  CompressionStream?: unknown;
  DecompressionStream?: unknown;
};

describe("where a machine's state is saved", () => {
  it("is named by the image, in Snapshots, with its picture in the icon cache", () => {
    expect([
      saveNameOf(LINUX),
      savePathOf(LINUX),
      saveIconPathOf(LINUX),
    ]).toStrictEqual(["Linux.bin.bin.save", LINUX_SAVE, LINUX_ICON]);
  });
});

describe("a compressed save", () => {
  beforeEach(() => {
    streams.CompressionStream = NodeCompressionStream;
    streams.DecompressionStream = NodeDecompressionStream;
  });

  afterEach(() => {
    delete streams.CompressionStream;
    delete streams.DecompressionStream;
  });

  it("is written gzip-compressed, and comes back as it was", async () => {
    const state = aState();
    const saved = await compressState(state);

    expect(isGzipped(saved)).toBe(true);
    expect(saved.length).toBeLessThan(state.length / 100);
    expect(Buffer.from(gunzipSync(saved)).equals(Buffer.from(state))).toBe(
      true
    );
    expect((await expandState(saved)).equals(Buffer.from(state))).toBe(true);
  });

  it("reads a save from before compression as it is", async () => {
    const old = Buffer.from("the state as v86 wrote it");

    expect(isGzipped(old)).toBe(false);
    await expect(expandState(old)).resolves.toBe(old);
  });

  it("reads a save gzip wrote", async () => {
    const state = aState();

    expect(
      (await expandState(gzipSync(state))).equals(Buffer.from(state))
    ).toBe(true);
  });

  it("is written as it is where the browser has no CompressionStream", async () => {
    delete streams.CompressionStream;

    const state = Uint8Array.of(1, 2, 3);
    const saved = await compressState(state);

    expect(isGzipped(saved)).toBe(false);
    expect([...saved]).toStrictEqual([1, 2, 3]);
  });
});

describe("what is kept for an image", () => {
  it("is known by its save, once one being written is", async () => {
    const fs = fakeFs([]);
    const writing = Promise.withResolvers<void>();
    let known: boolean | undefined;

    noteSaving(LINUX_SAVE, writing.promise);
    hasState(fs, LINUX).then((has) => {
      known = has;
    });
    await Promise.resolve();

    expect(known).toBeUndefined();

    fs.files.add(LINUX_SAVE);
    writing.resolve();
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(known).toBe(true);
    await expect(
      hasState(fs, "/Users/Public/Desktop/FreeDOS.img")
    ).resolves.toBe(false);
  });

  it("is discarded with its picture, the Snapshots folder told, once a save being written is", async () => {
    const fs = fakeFs([
      LINUX_SAVE,
      LINUX_ICON,
      "/Users/Public/Snapshots/other.sav",
    ]);
    const writing = Promise.withResolvers<void>();

    noteSaving(LINUX_SAVE, writing.promise);

    const discarded = discardState(fs, LINUX);

    await Promise.resolve();

    expect(fs.deleted).toStrictEqual([]);

    writing.reject(new Error("not saved"));
    await discarded;

    expect(fs.deleted).toStrictEqual([LINUX_SAVE, LINUX_ICON]);
    expect([...fs.files]).toStrictEqual(["/Users/Public/Snapshots/other.sav"]);
    expect(fs.told).toStrictEqual([
      [SAVE_PATH, undefined, "Linux.bin.bin.save"],
    ]);
    await expect(hasState(fs, LINUX)).resolves.toBe(false);
  });

  it("says when the save could not be discarded", async () => {
    const fs = fakeFs([LINUX_SAVE]);

    fs.deletePath = () => Promise.reject(new Error("EACCES"));

    await expect(discardState(fs, LINUX)).rejects.toThrow(NOT_DISCARDED_TEXT);
    expect(fs.told).toStrictEqual([]);
  });
});
