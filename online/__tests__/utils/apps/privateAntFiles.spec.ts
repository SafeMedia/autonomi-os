/**
 * @jest-environment node
 */
import { dirname } from "path";
import InMemory from "browserfs/dist/node/backend/InMemory";
import MountableFileSystem from "browserfs/dist/node/backend/MountableFileSystem";
import OverlayFS from "browserfs/dist/node/backend/OverlayFS";
import {
  type BFSCallback,
  type FileSystem,
} from "browserfs/dist/node/core/file_system";
import FS from "browserfs/dist/node/core/FS";
import { type RootFileSystem } from "contexts/fileSystem/useAsyncFs";
import { encodeManifest, singleFileManifest } from "utils/apps/antManifest";
import {
  type AntFilesStorage,
  findAntFiles,
  holdsPrivateKey,
  type KeptAntFile,
  listAntFiles,
  MAX_ANT_FILE_BYTES,
  MAX_ANT_FILES,
  MAX_ANT_FILES_BYTES,
  MAX_LISTED_ANT_FILES,
  MAX_SCAN_ENTRIES,
  mergeAntFiles,
  privateAntFiles,
  sameAntFiles,
  setAntFilesStorage,
} from "utils/apps/privateAntFiles";


type Mountable = RootFileSystem & {
  mount: (path: string, fs: FileSystem) => void;
};

type Os = { fs: FS; rootFs: Mountable; writable: InMemory };

const HOME = "/Users/Public";
const DESKTOP = `${HOME}/Desktop`;
const DOCS = `${HOME}/Documents`;
const SHIPPED = `${DOCS}/shipped.pdf.ant`;
const MIB = 1024 * 1024;
const FULL_BUT_ONE = MAX_ANT_FILES_BYTES / MIB - 1;

const hex64 = (value: number): string => value.toString(16).padStart(64, "0");

const privateAnt = (fill: number, chunks = 1): Uint8Array =>
  encodeManifest({
    entries: [
      {
        path: "secret.pdf",
        size: 100 + fill,
        source: {
          chunks: new Uint8Array(68 * chunks).fill(fill),
          kind: "embedded",
        },
      },
    ],
  });

const publicAnt = (number: number): Uint8Array =>
  encodeManifest(singleFileManifest("photo.jpg", 3, hex64(number)));

const pathOfLength = (length: number): string => {
  const folders = Math.floor((length - 1) / 200);

  return `${`${"x".repeat(199)}/`.repeat(folders)}${"x".repeat(length - 200 * folders)}`;
};

const sizedAnt = (chunks: number, pathLength: number): Uint8Array =>
  encodeManifest({
    entries: [
      {
        path: pathOfLength(pathLength),
        size: 1,
        source: { chunks: new Uint8Array(68 * chunks), kind: "embedded" },
      },
    ],
  });

const privateAntOfSize = (size: number): Uint8Array => {
  const base = sizedAnt(1000, 256).length - 68 * 1000 - 256;
  const chunks = Math.floor((size - base - 256) / 68);
  const bytes = sizedAnt(chunks, size - base - 68 * chunks);

  if (bytes.length !== size) {
    throw new Error(`An Autonomi file of ${bytes.length} bytes, not ${size}`);
  }

  return bytes;
};

const create = <T>(make: (made: BFSCallback<T>) => void): Promise<T> =>
  new Promise((resolve, reject) => {
    make((error, made) =>
      error || !made ? reject(error ?? new Error("Not made")) : resolve(made)
    );
  });

const call = (
  run: (finished: (error?: Error | null) => void) => void
): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    run((error) => (error ? reject(error) : resolve()));
  });

const startOs = async (): Promise<Os> => {
  const readable = await create<InMemory>((made) => InMemory.Create({}, made));
  const shipped = new FS();

  shipped.initialize(readable);
  for (const folder of ["/Users", HOME, DOCS, DESKTOP]) {
    // eslint-disable-next-line no-await-in-loop
    await call((finished) => shipped.mkdir(folder, finished));
  }
  await call((finished) =>
    shipped.writeFile(SHIPPED, Buffer.from(privateAnt(9)), finished)
  );

  const writable = await create<InMemory>((made) => InMemory.Create({}, made));
  const overlay = await create<OverlayFS>((made) =>
    OverlayFS.Create({ readable, writable }, made)
  );
  const rootFs = (await create<MountableFileSystem>((made) =>
    MountableFileSystem.Create({ "/": overlay }, made)
  )) as unknown as Mountable;
  const fs = new FS();

  fs.initialize(rootFs);

  return { fs, rootFs, writable };
};

let os: Os;

const exists = (path: string): Promise<boolean> =>
  new Promise((resolve) => {
    os.fs.exists(path, resolve);
  });

const makeFolders = async (folder: string): Promise<void> => {
  const missing: string[] = [];

  for (let at = folder; at !== "/"; at = dirname(at)) {
    // eslint-disable-next-line no-await-in-loop
    if (await exists(at)) break;
    missing.unshift(at);
  }
  const { fs } = os;

  for (const made of missing) {
    // eslint-disable-next-line no-await-in-loop
    await call((finished) => fs.mkdir(made, finished));
  }
};

const put = async (path: string, bytes: string | Uint8Array): Promise<void> => {
  await makeFolders(dirname(path));
  await call((finished) => os.fs.writeFile(path, Buffer.from(bytes), finished));
};

const readFile = (path: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    os.fs.readFile(path, (error, data) =>
      error || !data ? reject(error ?? new Error(path)) : resolve(data)
    );
  });

const storage = (): AntFilesStorage => ({ readFile, rootFs: os.rootFs });

const found = async (given: AntFilesStorage = storage()): Promise<string[]> =>
  (await privateAntFiles(given)).map(({ path }) => path);

const flatRoot = (
  names: readonly string[],
  stats: string[]
): RootFileSystem => {
  const layer = {
    readdir: (
      folder: string,
      callback: (error?: Error, listed?: string[]) => void
    ) => callback(undefined, folder === HOME ? [...names] : []),
    stat: (
      path: string,
      _isLstat: boolean,
      callback: (error?: Error, stats?: object) => void
    ) => {
      stats.push(path);
      callback(undefined, {
        isDirectory: () => false,
        isFile: () => true,
        size: 200,
      });
    },
  };

  return {
    _getFs: () => ({
      fs: {
        getOverlayedFileSystems: () => ({ readable: layer, writable: layer }),
      },
    }),
    mntMap: {},
  } as unknown as RootFileSystem;
};

const flatNames = (count: number): string[] => [
  ...Array.from(
    { length: count - 1 },
    (_, index) => `${String(index).padStart(5, "0")}.txt`
  ),
  "z.ant",
];

const manyFolderOf = (index: number): string =>
  `${DOCS}/many/${String(Math.floor(index / 100)).padStart(2, "0")}`;

const manyPathOf = (index: number): string =>
  `${manyFolderOf(index)}/${String(index).padStart(4, "0")}.ant`;

const fullPathOf = (index: number): string =>
  `${DOCS}/a${String(index).padStart(2, "0")}.ant`;

const kept = (path: string, bytes: Uint8Array): KeptAntFile => ({
  bytes,
  path,
});

describe("the Autonomi files that hold a private file's key", () => {
  beforeEach(async () => {
    setAntFilesStorage();
    os = await startOs();
  });

  afterEach(() => {
    setAntFilesStorage();
  });

  describe("looked for in the user's folders", () => {
    it("are found at any depth, by path, their bytes as they are", async () => {
      const files = [
        kept(`${DESKTOP}/secret.pdf.ant`, privateAnt(1)),
        kept(`${DOCS}/Projects/2025/q4/deep.txt.ant`, privateAnt(2, 3)),
        kept(`${HOME}/Music/song.mp3.ant`, privateAnt(3)),
      ];

      for (const { bytes, path } of [...files].reverse()) {
        // eslint-disable-next-line no-await-in-loop
        await put(path, bytes);
      }

      await expect(privateAntFiles(storage())).resolves.toStrictEqual(files);
    });

    it("keep an Autonomi file that lists public files beside a private one, and one named .ANT", async () => {
      const mixed = encodeManifest({
        entries: [
          {
            path: "photo.jpg",
            size: 3,
            source: { address: hex64(1), kind: "public" },
          },
          {
            path: "secret.pdf",
            size: 4,
            source: { chunks: new Uint8Array(68).fill(4), kind: "embedded" },
          },
        ],
      });

      await put(`${DESKTOP}/both.ant`, mixed);
      await put(`${DESKTOP}/KEY.ANT`, privateAnt(5));

      await expect(found()).resolves.toStrictEqual([
        `${DESKTOP}/KEY.ANT`,
        `${DESKTOP}/both.ant`,
      ]);
    });

    it("leave out public Autonomi files, other files, and .ant files that are empty or are no Autonomi files, reading no empty one", async () => {
      const asked = jest.fn(readFile);

      await put(`${DESKTOP}/photo.jpg.ant`, publicAnt(1));
      await put(`${DESKTOP}/secret.pdf`, privateAnt(1));
      await put(`${DESKTOP}/empty.ant`, "");
      await put(`${DESKTOP}/garbled.ant`, "garbled");
      await put(`${DESKTOP}/mine.ant`, privateAnt(2));

      await expect(
        found({ readFile: asked, rootFs: os.rootFs })
      ).resolves.toStrictEqual([`${DESKTOP}/mine.ant`]);
      expect(asked).not.toHaveBeenCalledWith(`${DESKTOP}/empty.ant`);
    });

    it("look in a folder named as an Autonomi file, as in any other", async () => {
      await put(`${DESKTOP}/keys.ant/inner.ant`, privateAnt(1));

      await expect(found()).resolves.toStrictEqual([
        `${DESKTOP}/keys.ant/inner.ant`,
      ]);
    });

    it("are the user's alone: one the OS ships with, in its read-only layer, is not looked at", async () => {
      await put(`${DOCS}/mine.ant`, privateAnt(1));

      await expect(readFile(SHIPPED)).resolves.toBeDefined();
      await expect(found()).resolves.toStrictEqual([`${DOCS}/mine.ant`]);
    });

    it("pass by the OS's own folders and those it keeps from apps, reading nothing in them, and all outside the user's", async () => {
      const own = [
        `${HOME}/AppData/Ant/key.ant`,
        "/AppData/notes/key.ant",
        `${HOME}/Icons/Cache/key.ant`,
        `${HOME}/Videos/.autotube/key.ant`,
        `${DOCS}/.index/key.ant`,
        `${HOME}/Start Menu/key.ant`,
        "/key.ant",
        "/System/key.ant",
      ];

      for (const path of own) {
        // eslint-disable-next-line no-await-in-loop
        await put(path, privateAnt(1));
      }
      await put(`${DOCS}/mine.ant`, privateAnt(2));

      const readdir = jest.spyOn(os.writable, "readdir");

      await expect(found()).resolves.toStrictEqual([`${DOCS}/mine.ant`]);
      expect(readdir.mock.calls.map(([folder]) => folder)).not.toContain(
        `${HOME}/AppData`
      );
      expect(readdir.mock.calls.map(([folder]) => folder)).not.toContain("/");
    });

    it("pass by an archive opened as a folder and a folder mapped in from the computer", async () => {
      const mapped = `${DESKTOP}/Mapped`;

      await put(`${mapped}/key.ant`, privateAnt(1));
      await put(`${DESKTOP}/photos.zip/key.ant`, privateAnt(2));
      await put(`${DESKTOP}/mine.ant`, privateAnt(3));

      const before = await found();

      os.rootFs.mount(
        mapped,
        await create<InMemory>((made) => InMemory.Create({}, made))
      );

      expect(before).toStrictEqual([
        `${mapped}/key.ant`,
        `${DESKTOP}/mine.ant`,
      ]);
      await expect(found()).resolves.toStrictEqual([`${DESKTOP}/mine.ant`]);
    });

    it("leave out a file that cannot be read, and go on", async () => {
      await put(`${DESKTOP}/a.ant`, privateAnt(1));
      await put(`${DESKTOP}/b.ant`, privateAnt(2));

      await expect(
        found({
          readFile: (path) =>
            path === `${DESKTOP}/a.ant`
              ? Promise.reject(new Error("EIO"))
              : readFile(path),
          rootFs: os.rootFs,
        })
      ).resolves.toStrictEqual([`${DESKTOP}/b.ant`]);
    });

    it("never reject: a folder that cannot be listed, or a file that cannot be stat'ed, is passed by", async () => {
      await put(`${DESKTOP}/a.ant`, privateAnt(1));
      await put(`${DOCS}/b.ant`, privateAnt(2));
      await put(`${HOME}/Music/c.ant`, privateAnt(3));

      const { readdir, stat } = os.writable;

      jest
        .spyOn(os.writable, "readdir")
        .mockImplementation((folder, callback) => {
          if (folder === DESKTOP) throw new Error("EIO");
          readdir.call(os.writable, folder, callback);
        });
      jest
        .spyOn(os.writable, "stat")
        .mockImplementation((path, isLstat, callback) => {
          if (path === `${DOCS}/b.ant`) throw new Error("EIO");
          stat.call(os.writable, path, isLstat, callback);
        });

      await expect(found()).resolves.toStrictEqual([`${HOME}/Music/c.ant`]);
    });
  });

  describe("without the OS's file system", () => {
    it("are none until the desktop gives it, and none once it takes it back", async () => {
      await put(`${DESKTOP}/a.ant`, privateAnt(1));

      const before = await privateAntFiles();

      setAntFilesStorage(storage());

      const given = await privateAntFiles();

      setAntFilesStorage();

      expect(before).toStrictEqual([]);
      expect(given.map(({ path }) => path)).toStrictEqual([`${DESKTOP}/a.ant`]);
      await expect(privateAntFiles()).resolves.toStrictEqual([]);
    });

    it("are none where the root is not an OverlayFS", async () => {
      const plain = await create<InMemory>((made) => InMemory.Create({}, made));
      const rootFs = (await create<MountableFileSystem>((made) =>
        MountableFileSystem.Create({ "/": plain }, made)
      )) as unknown as RootFileSystem;
      const broken = {
        _getFs: () => {
          throw new Error("No file system there");
        },
        mntMap: {},
      } as unknown as RootFileSystem;

      await put(`${DESKTOP}/a.ant`, privateAnt(1));

      await expect(found({ readFile, rootFs })).resolves.toStrictEqual([]);
      await expect(found({ readFile, rootFs: broken })).resolves.toStrictEqual(
        []
      );
    });
  });

  describe("their bounds", () => {
    it("are MAX_ANT_FILE_BYTES each: one of that size is kept, one a byte larger is not even read", async () => {
      const asked = jest.fn(readFile);

      await put(`${DOCS}/big.ant`, privateAntOfSize(MAX_ANT_FILE_BYTES));
      await put(`${DOCS}/bigger.ant`, privateAntOfSize(MAX_ANT_FILE_BYTES + 1));

      await expect(
        found({ readFile: asked, rootFs: os.rootFs })
      ).resolves.toStrictEqual([`${DOCS}/big.ant`]);
      expect(asked).not.toHaveBeenCalledWith(`${DOCS}/bigger.ant`);
    });

    it("are MAX_ANT_FILES_BYTES together, in path order: a smaller one after one left out is kept", async () => {
      const small = privateAnt(1);
      const full = privateAntOfSize(MIB);
      const files: [string, Uint8Array][] = [
        ...Array.from(
          { length: FULL_BUT_ONE },
          (_, index): [string, Uint8Array] => [fullPathOf(index + 1), full]
        ),
        [fullPathOf(FULL_BUT_ONE + 1), privateAntOfSize(MIB - small.length)],
        [fullPathOf(FULL_BUT_ONE + 2), full],
        [`${DOCS}/b.ant`, small],
        [`${DOCS}/c.ant`, small],
      ];

      for (const [path, bytes] of files) {
        // eslint-disable-next-line no-await-in-loop
        await put(path, bytes);
      }

      const keptFiles = await privateAntFiles(storage());

      expect(keptFiles.map(({ path }) => path)).toStrictEqual([
        ...Array.from({ length: FULL_BUT_ONE + 1 }, (_, index) =>
          fullPathOf(index + 1)
        ),
        `${DOCS}/b.ant`,
      ]);
      expect(
        keptFiles.reduce((total, { bytes }) => total + bytes.length, 0)
      ).toBe(MAX_ANT_FILES_BYTES);
    });

    it("are MAX_ANT_FILES at most: the first by path", async () => {
      const bytes = Buffer.from(privateAnt(1));
      const { fs } = os;

      for (let folder = 0; folder <= MAX_ANT_FILES; folder += 100) {
        // eslint-disable-next-line no-await-in-loop
        await makeFolders(manyFolderOf(folder));
      }
      for (let index = 0; index <= MAX_ANT_FILES; index += 1) {
        // eslint-disable-next-line no-await-in-loop
        await call((finished) =>
          fs.writeFile(manyPathOf(index), bytes, finished)
        );
      }

      const paths = await found();

      expect(paths).toHaveLength(MAX_ANT_FILES);
      expect(paths.at(-1)).toBe(manyPathOf(MAX_ANT_FILES - 1));
    });

    it("are looked for among MAX_SCAN_ENTRIES entries of the writable layer at most", async () => {
      const bytes = Buffer.from(privateAnt(1));
      const atLimit: string[] = [];
      const pastLimit: string[] = [];

      await expect(
        found({
          readFile: () => Promise.resolve(bytes),
          rootFs: flatRoot(flatNames(MAX_SCAN_ENTRIES), atLimit),
        })
      ).resolves.toStrictEqual([`${HOME}/z.ant`]);
      await expect(
        found({
          readFile: () => Promise.resolve(bytes),
          rootFs: flatRoot(flatNames(MAX_SCAN_ENTRIES + 1), pastLimit),
        })
      ).resolves.toStrictEqual([]);
      expect([atLimit.length, pastLimit.length]).toStrictEqual([
        MAX_SCAN_ENTRIES,
        MAX_SCAN_ENTRIES,
      ]);
    });
  });

  describe("merged with the OS snapshot's", () => {
    const A = privateAnt(1);
    const B = privateAnt(2);
    const C = privateAnt(3);

    it("are this browser's at a path both have, the snapshot's at the others, by path", () => {
      expect(
        mergeAntFiles(
          [kept(`${DOCS}/b.ant`, A)],
          [
            kept(`${DOCS}/c.ant`, C),
            kept(`${DOCS}/b.ant`, B),
            kept(`${DESKTOP}/a.ant`, B),
          ]
        )
      ).toStrictEqual([
        kept(`${DESKTOP}/a.ant`, B),
        kept(`${DOCS}/b.ant`, A),
        kept(`${DOCS}/c.ant`, C),
      ]);
    });

    it("are either side's alone where the other has none", () => {
      const files = [kept(`${DOCS}/a.ant`, A), kept(`${DOCS}/b.ant`, B)];

      expect([
        mergeAntFiles(files, []),
        mergeAntFiles([], files),
        mergeAntFiles([], []),
      ]).toStrictEqual([files, files, []]);
    });

    it("are MAX_ANT_FILES at most: all of this browser's, then the snapshot's in its order", () => {
      const here = Array.from({ length: 1500 }, (_, index) =>
        kept(`${DOCS}/here/${String(index).padStart(4, "0")}.ant`, A)
      );
      const saved = Array.from({ length: 1000 }, (_, index) =>
        kept(`${DOCS}/a-saved/${String(index).padStart(4, "0")}.ant`, B)
      );
      const merged = mergeAntFiles(here, saved);

      expect(merged).toHaveLength(MAX_ANT_FILES);
      expect(merged).toStrictEqual([
        ...saved.slice(0, MAX_ANT_FILES - here.length),
        ...here,
      ]);
    });

    it("are MAX_ANT_FILES_BYTES together at most, this browser's first: a smaller one of the snapshot's still fits", () => {
      const here = Array.from({ length: FULL_BUT_ONE }, (_, index) =>
        kept(`${DOCS}/here/${index}.ant`, new Uint8Array(MIB))
      );
      const saved = [
        kept(`${DOCS}/saved/1.ant`, new Uint8Array(MIB - 10)),
        kept(`${DOCS}/saved/2.ant`, new Uint8Array(MIB)),
        kept(`${DOCS}/saved/3.ant`, new Uint8Array(10)),
        kept(`${DOCS}/saved/4.ant`, new Uint8Array(1)),
      ];
      const merged = mergeAntFiles(here, saved);

      expect(merged.map(({ path }) => path)).toStrictEqual([
        ...here.map(({ path }) => path),
        `${DOCS}/saved/1.ant`,
        `${DOCS}/saved/3.ant`,
      ]);
      expect(merged.reduce((total, { bytes }) => total + bytes.length, 0)).toBe(
        MAX_ANT_FILES_BYTES
      );
    });
  });

  describe("compared", () => {
    const files = [
      kept(`${DOCS}/a.ant`, privateAnt(1)),
      kept(`${DOCS}/b.ant`, privateAnt(2)),
    ];

    it("are the same at the same paths with the same bytes, in any order, copies or not", () => {
      const copies = files
        .map(({ bytes, path }) => kept(path, Uint8Array.from(bytes)))
        .reverse();

      expect([sameAntFiles(files, copies), sameAntFiles([], [])]).toStrictEqual(
        [true, true]
      );
    });

    it("are not with a byte changed, a file at another path, or one more or fewer", () => {
      const changed = Uint8Array.from(files[1].bytes);

      changed[changed.length - 1] += 1;

      expect([
        sameAntFiles(files, [files[0], kept(files[1].path, changed)]),
        sameAntFiles(files, [files[0], kept(`${DOCS}/c.ant`, files[1].bytes)]),
        sameAntFiles(files, [files[0]]),
        sameAntFiles([files[0]], files),
        sameAntFiles(files, []),
      ]).toStrictEqual([false, false, false, false, false]);
    });
  });

  describe("listed for My files on Autonomi", () => {
    it("are every Autonomi file of the user's folders, public and large ones too, empty ones aside, by path", async () => {
      await put(
        `${HOME}/Downloads/huge.ant`,
        new Uint8Array(MAX_ANT_FILE_BYTES + 1).fill(1)
      );
      await put(`${DOCS}/secret.pdf.ant`, privateAnt(2));
      await put(`${DESKTOP}/photo.jpg.ant`, publicAnt(1));
      await put(`${DOCS}/empty.ant`, "");
      await put(`${DOCS}/notes.txt`, "not one");

      await expect(findAntFiles(storage())).resolves.toStrictEqual([
        { path: `${DESKTOP}/photo.jpg.ant`, size: publicAnt(1).length },
        { path: `${DOCS}/secret.pdf.ant`, size: privateAnt(2).length },
        { path: `${HOME}/Downloads/huge.ant`, size: MAX_ANT_FILE_BYTES + 1 },
      ]);
    });

    it("are read whole up to MAX_ANT_FILE_BYTES each: a larger one, or one that cannot be read, is listed without its bytes", async () => {
      const full = privateAntOfSize(MAX_ANT_FILE_BYTES);

      await put(
        `${HOME}/Downloads/huge.ant`,
        new Uint8Array(MAX_ANT_FILE_BYTES + 1).fill(1)
      );
      await put(`${DOCS}/full.ant`, full);
      await put(`${DESKTOP}/photo.jpg.ant`, publicAnt(1));
      await put(`${DESKTOP}/lost.ant`, publicAnt(2));

      await expect(
        listAntFiles({
          readFile: (path) =>
            path.endsWith("lost.ant")
              ? Promise.reject(new Error("EIO"))
              : readFile(path),
          rootFs: os.rootFs,
        })
      ).resolves.toStrictEqual([
        { path: `${DESKTOP}/lost.ant`, size: publicAnt(2).length },
        {
          bytes: publicAnt(1),
          path: `${DESKTOP}/photo.jpg.ant`,
          size: publicAnt(1).length,
        },
        { bytes: full, path: `${DOCS}/full.ant`, size: MAX_ANT_FILE_BYTES },
        { path: `${HOME}/Downloads/huge.ant`, size: MAX_ANT_FILE_BYTES + 1 },
      ]);
    });

    it("are MAX_LISTED_ANT_FILES at most, the first by path", async () => {
      const names = Array.from(
        { length: MAX_LISTED_ANT_FILES + 1 },
        (_, index) => `${String(index).padStart(5, "0")}.ant`
      );
      const bytes = Buffer.from(publicAnt(1));
      const listed = await listAntFiles({
        readFile: () => Promise.resolve(bytes),
        rootFs: flatRoot(names, []),
      });

      expect(listed.map(({ path }) => path)).toStrictEqual(
        names.slice(0, MAX_LISTED_ANT_FILES).map((name) => `${HOME}/${name}`)
      );
    });

    it("are none until the desktop gives the OS's file system", async () => {
      await put(`${DESKTOP}/photo.jpg.ant`, publicAnt(1));

      await expect(listAntFiles()).resolves.toStrictEqual([]);

      setAntFilesStorage(storage());

      await expect(listAntFiles()).resolves.toHaveLength(1);
    });
  });

  describe("a private key, as their bytes hold one", () => {
    it("is an Autonomi file's Embedded entry, and nothing else", () => {
      expect(
        [
          privateAnt(1),
          publicAnt(1),
          Uint8Array.from(Buffer.from("garbled")),
          new Uint8Array(0),
          Uint8Array.from(privateAnt(1)).subarray(0, 20),
        ].map((bytes) => holdsPrivateKey(bytes))
      ).toStrictEqual([true, false, false, false, false]);
    });
  });
});
