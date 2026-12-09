/**
 * @jest-environment node
 */
import { dirname } from "path";
import InMemory from "browserfs/dist/node/backend/InMemory";
import { type ApiError } from "browserfs/dist/node/core/api_error";
import { type BFSCallback } from "browserfs/dist/node/core/file_system";
import FS from "browserfs/dist/node/core/FS";
import initSqlJs from "sql.js";
import { noteFileChange } from "contexts/fileSystem/fileChanges";
import {
  antIndexSettled,
  antIndexSnapshot,
  type AntIndexSnapshot,
  type AntIndexStorage,
  cancelAntIndexScan,
  clearAntIndex,
  configureAntIndex,
  countsText,
  firstAntPassages,
  inPageEngine,
  rebuildAntIndex,
  resetAntIndex,
  searchAntIndex,
  setAntIndexStorage,
  subscribeAntIndex,
} from "utils/assistant";
import { createIndexHandler } from "utils/assistant/indexWorkerCore";
import {
  getSettings,
  loadSettings,
  resetSettings,
  setSetting,
} from "utils/settings";


const HOME = "/Users/Public";
const INDEX_FILE = `${HOME}/AppData/Ant/index.sqlite`;

const FILES: Record<string, string> = {
  "/System/readme.txt": "system lisbon",
  "/Users/Public/AppData/Other/notes.txt": "app data lisbon",
  "/Users/Public/Desktop/desktop.ini": "[lisbon]",
  "/Users/Public/Desktop/notes.txt": "Tram 28 goes to Lisbon's old town",
  "/Users/Public/Documents/.hidden.txt": "hidden lisbon",
  "/Users/Public/Documents/.trash/old.txt": "trashed lisbon",
  "/Users/Public/Documents/Autonomi sync.json": '{"lisbon": true}',
  "/Users/Public/Documents/trips/porto.md": "Porto: wine cellars in Gaia",
  "/Users/Public/Downloads/report.pdf": "Budget page one\fHotel near Alfama",
  "/Users/Public/Music/fado.mp3": "ID3 binary sound",
  "/Users/Public/Pictures/slideshow.json": '{"lisbon": "a picture list"}',
  "/Users/Public/Snapshots/shot.txt": "outside lisbon",
  "/Users/Public/Start Menu/Paint.url": "lisbon",
  "/Users/Public/Videos/.autotube/state.json": '{"lisbon": 1}',
};

const INDEXED = [
  "/Users/Public/Desktop/notes.txt",
  "/Users/Public/Documents/trips/porto.md",
  "/Users/Public/Downloads/report.pdf",
  "/Users/Public/Music/fado.mp3",
  "/Users/Public/Pictures/slideshow.json",
];

let fs: FS;
let readFile: jest.Mock<Promise<Uint8Array>, [string]>;
let engines: number;
let indexed: string[];
const shipped = { at: 1000, paths: new Set<string>() };
let timers: { ms: number; run: () => void }[];
let snapshots: AntIndexSnapshot[];
let unsubscribe: () => void;

const asked = <T>(call: (done: BFSCallback<T>) => void): Promise<T> =>
  new Promise((resolve, reject) => {
    call((error, value) => (error ? reject(error) : resolve(value as T)));
  });

const makeFolder = (path: string): Promise<void> =>
  asked<void>((done) =>
    fs.mkdir(path, (error?: ApiError | null) => {
      done(error?.code === "EEXIST" ? undefined : error);
    })
  );

const makeFolders = async (path: string): Promise<void> => {
  const parts = path.split("/").filter(Boolean);

  for (let depth = 1; depth <= parts.length; depth += 1) {
    // eslint-disable-next-line no-await-in-loop
    await makeFolder(`/${parts.slice(0, depth).join("/")}`);
  }
};

const write = async (path: string, text: string): Promise<void> => {
  await makeFolders(dirname(path));
  await asked<void>((done) => fs.writeFile(path, text, done));
};

const exists = (path: string): Promise<boolean> =>
  new Promise((resolve) => {
    fs.exists(path, resolve);
  });

const storage = (): AntIndexStorage => ({
  isMounted: (path) => path.startsWith(`${HOME}/Desktop/Share`),
  mkdirRecursive: makeFolders,
  readdir: (path) => asked<string[]>((done) => fs.readdir(path, done)),
  readFile,
  stat: async (path) => {
    const stats = await asked<{
      isDirectory: () => boolean;
      mtimeMs: number;
      size: number;
    }>((done) => fs.stat(path, done));

    return shipped.paths.has(path)
      ? {
          isDirectory: () => false,
          mtimeMs: shipped.at,
          shipped: true,
          size: stats.size,
        }
      : stats;
  },
  unlink: (path) => asked<void>((done) => fs.unlink(path, done)),
  writeFile: (path, data) =>
    asked<void>((done) => fs.writeFile(path, Buffer.from(data), done)),
});

const configure = (): void => {
  configureAntIndex({
    createEngine: () => {
      engines += 1;

      const engine = inPageEngine(createIndexHandler(() => initSqlJs()));

      return {
        ...engine,
        request: (request, transfer) => {
          if (request.type === "index") indexed.push(request.facts.path);

          return engine.request(request, transfer);
        },
      };
    },
    idle: () => Promise.resolve(),
    now: () => 1000,
    readPdf: (bytes) =>
      Promise.resolve(new TextDecoder().decode(bytes).split("\f")),
    setTimer: (run, ms) => {
      const timer = { ms, run };

      timers.push(timer);

      return () => {
        timers = timers.filter((other) => other !== timer);
      };
    },
  });
};

const startPage = async (settings: Record<string, unknown>): Promise<void> => {
  configure();
  unsubscribe = subscribeAntIndex(() => snapshots.push(antIndexSnapshot()));
  loadSettings(settings);
  await setAntIndexStorage(storage());
  await antIndexSettled();
};

const runTimers = async (): Promise<void> => {
  const due = timers;

  timers = [];
  due.forEach(({ run }) => run());
  await antIndexSettled();
};

const found = async (match: string): Promise<string[]> =>
  [
    ...new Set((await searchAntIndex(match, 20)).map(({ path }) => path)),
  ].sort();

const readPaths = (): string[] =>
  readFile.mock.calls
    .map(([path]) => path)
    .filter((path) => path !== INDEX_FILE);

describe("the index of the user's files, on the page", () => {
  beforeEach(async () => {
    const memory = await asked<InMemory>((done) => InMemory.Create({}, done));

    fs = new FS();
    fs.initialize(memory);
    for (const [path, text] of Object.entries(FILES)) {
      // eslint-disable-next-line no-await-in-loop
      await write(path, text);
    }

    readFile = jest.fn((path: string) =>
      asked<Uint8Array>((done) => fs.readFile(path, done))
    );
    engines = 0;
    indexed = [];
    shipped.at = 1000;
    shipped.paths.clear();
    timers = [];
    snapshots = [];
  });

  afterEach(() => {
    unsubscribe();
    resetAntIndex();
    resetSettings();
  });

  describe("the index while the user has not let Ant read files", () => {
    it("starts no worker and reads nothing", async () => {
      await startPage({});

      expect(engines).toBe(0);
      expect(readFile).not.toHaveBeenCalled();
      expect(antIndexSnapshot().status).toBe("off");
      await expect(searchAntIndex("lisbon", 6)).resolves.toStrictEqual([]);
      await expect(
        firstAntPassages("/Users/Public/Desktop/notes.txt", 2)
      ).resolves.toStrictEqual([]);
    });
  });

  describe("the first look through the user's folders", () => {
    it("indexes the six folders' files, never hidden ones, the OS's records or folders", async () => {
      await startPage({ antFiles: true });

      await expect(
        found("lisbon* OR porto OR budget OR fado OR slideshow")
      ).resolves.toStrictEqual(INDEXED);
      await expect(found("tram")).resolves.toStrictEqual([
        "/Users/Public/Desktop/notes.txt",
      ]);
      expect(antIndexSnapshot()).toMatchObject({ files: 5, status: "ready" });
    });

    it("searches the file the user is looking at, or a folder's files, and gives a file's first passages", async () => {
      await startPage({ antFiles: true });

      const inFile = await searchAntIndex(
        "lisbon* OR porto OR tram",
        6,
        "/Users/Public/Desktop/notes.txt"
      );
      const inFolder = await searchAntIndex(
        "porto OR tram",
        6,
        "/Users/Public/Documents"
      );
      const first = await firstAntPassages(
        "/Users/Public/Documents/trips/porto.md",
        2
      );

      expect(new Set(inFile.map(({ path }) => path))).toStrictEqual(
        new Set(["/Users/Public/Desktop/notes.txt"])
      );
      expect(new Set(inFolder.map(({ path }) => path))).toStrictEqual(
        new Set(["/Users/Public/Documents/trips/porto.md"])
      );
      expect(first.map(({ ord, rank }) => [ord, rank])).toStrictEqual([
        [0, 0],
        [1, 0],
      ]);
      expect(first[1].text).toContain("wine cellars");
    });

    it("reads Music, Pictures and Videos by name only, and a PDF's pages through pdf.js", async () => {
      await startPage({ antFiles: true });

      expect(readPaths().sort()).toStrictEqual([
        "/Users/Public/Desktop/notes.txt",
        "/Users/Public/Documents/trips/porto.md",
        "/Users/Public/Downloads/report.pdf",
      ]);
      await expect(found("picture")).resolves.toStrictEqual([]);
      await expect(found("slideshow")).resolves.toStrictEqual([
        "/Users/Public/Pictures/slideshow.json",
      ]);
      await expect(found("alfama")).resolves.toStrictEqual([
        "/Users/Public/Downloads/report.pdf",
      ]);
    });

    it("says how far it is, then the counts", async () => {
      await startPage({ antFiles: true });

      expect(snapshots.map(({ status }) => status)).toContain("scanning");
      expect(
        snapshots.some(({ scan }) => scan?.done === 3 && scan.total === 5)
      ).toBe(true);
      expect(antIndexSnapshot()).toMatchObject({
        cancelled: false,
        partial: false,
        scan: undefined,
      });
      expect(countsText(antIndexSnapshot())).toBe("8 passages from 5 files");
    });

    it("passes a folder mounted in", async () => {
      await write(
        `${HOME}/Desktop/Share/computer.txt`,
        "lisbon from the computer"
      );
      await startPage({ antFiles: true });

      await expect(found("computer")).resolves.toStrictEqual([]);
    });
  });

  describe("what it says while it opens and looks", () => {
    it("says it is opening until it looks, never up to date before it has looked", async () => {
      await startPage({ antFiles: true });

      const statuses = snapshots
        .map(({ status }) => status)
        .filter((status, at, all) => status !== all[at - 1]);

      expect(statuses).toStrictEqual(["off", "opening", "scanning", "ready"]);
    });

    it("looks again on Rebuild without saying up to date first", async () => {
      await startPage({ antFiles: true });
      snapshots.length = 0;
      rebuildAntIndex();
      await antIndexSettled();

      const statuses = snapshots
        .map(({ status }) => status)
        .filter((status, at, all) => status !== all[at - 1]);

      expect(statuses).toStrictEqual(["scanning", "ready"]);
    });
  });

  describe("a file the OS shipped", () => {
    const PC = `${HOME}/Desktop/My PC.url`;

    it("is read once by its name, with no time, and not again when the OS dates it anew at the next start", async () => {
      await write(PC, "[InternetShortcut]\nURL=/");
      shipped.paths.add(PC);
      await startPage({ antFiles: true });

      const first = indexed.filter((path) => path === PC);
      const [hit] = await searchAntIndex('"my pc"', 5);

      unsubscribe();
      resetAntIndex();
      indexed = [];
      shipped.at = 2000;
      await startPage({ antFiles: true });

      expect(first).toStrictEqual([PC]);
      expect(hit?.text).toBe("My PC.url · Desktop · file · 24 bytes");
      expect(indexed).toStrictEqual([]);
    });

    it("is read again when its size changes; a file of the user's when only its time does", async () => {
      await write(PC, "[InternetShortcut]\nURL=/");
      shipped.paths.add(PC);
      await startPage({ antFiles: true });
      unsubscribe();
      resetAntIndex();
      indexed = [];
      await write(PC, "[InternetShortcut]\nURL=/Documents");
      await new Promise((resolve) => {
        setTimeout(resolve, 5);
      });
      await write(
        `${HOME}/Desktop/notes.txt`,
        FILES[`${HOME}/Desktop/notes.txt`]
      );
      await startPage({ antFiles: true });

      expect(indexed.sort()).toStrictEqual(
        [`${HOME}/Desktop/notes.txt`, PC].sort()
      );
    });
  });

  describe("the index's file", () => {
    it("is exported after the first look, and loaded at the next start without reading unchanged files", async () => {
      await startPage({ antFiles: true });

      await expect(exists(INDEX_FILE)).resolves.toBe(true);
      expect(antIndexSnapshot().storedBytes).toBeGreaterThan(0);

      unsubscribe();
      resetAntIndex();
      readFile.mockClear();
      await startPage({ antFiles: true });

      expect(readFile.mock.calls.map(([path]) => path)).toStrictEqual([
        INDEX_FILE,
      ]);
      await expect(found("tram")).resolves.toStrictEqual([
        "/Users/Public/Desktop/notes.txt",
      ]);
    });

    it("is exported five seconds after the last change of a batch", async () => {
      await startPage({ antFiles: true });

      const before = (
        await asked<Uint8Array>((done) => fs.readFile(INDEX_FILE, done))
      ).length;

      await write(`${HOME}/Documents/lisbon.md`, "Lisbon ".repeat(500));
      noteFileChange({ path: `${HOME}/Documents/lisbon.md`, type: "changed" });
      await antIndexSettled();

      expect(timers.map(({ ms }) => ms)).toStrictEqual([5000]);

      await runTimers();

      await expect(
        asked<Uint8Array>((done) => fs.readFile(INDEX_FILE, done))
      ).resolves.not.toHaveLength(before);
    });

    it("is removed by Clear, which turns Ant's reading off", async () => {
      await startPage({ antFiles: true });
      await clearAntIndex();

      await expect(exists(INDEX_FILE)).resolves.toBe(false);
      expect(getSettings().antFiles).toBe(false);
      expect(antIndexSnapshot()).toMatchObject({
        files: 0,
        status: "off",
        storedBytes: undefined,
      });
      await expect(searchAntIndex("tram", 6)).resolves.toStrictEqual([]);
    });

    it("stays when the user turns reading off, until Clear removes it", async () => {
      await startPage({ antFiles: true });
      setSetting("antFiles", false);
      await antIndexSettled();

      await expect(exists(INDEX_FILE)).resolves.toBe(true);
      expect(antIndexSnapshot()).toMatchObject({ status: "off" });
      expect(antIndexSnapshot().storedBytes).toBeGreaterThan(0);
    });
  });

  describe("the OS's changes", () => {
    it("indexes a new file and a changed one, and takes out a deleted one", async () => {
      await startPage({ antFiles: true });
      await write(`${HOME}/Documents/new.txt`, "Sintra palace");
      noteFileChange({ path: `${HOME}/Documents/new.txt`, type: "changed" });
      await write(
        `${HOME}/Desktop/notes.txt`,
        "Now about Cascais beaches instead"
      );
      noteFileChange({
        folder: `${HOME}/Desktop`,
        newFile: "notes.txt",
        type: "folder",
      });
      await asked<void>((done) =>
        fs.unlink(`${HOME}/Documents/trips/porto.md`, done)
      );
      noteFileChange({
        path: `${HOME}/Documents/trips/porto.md`,
        type: "removed",
      });
      await antIndexSettled();

      await expect(found("sintra")).resolves.toStrictEqual([
        `${HOME}/Documents/new.txt`,
      ]);
      await expect(found("cascais")).resolves.toStrictEqual([
        `${HOME}/Desktop/notes.txt`,
      ]);
      await expect(found("tram")).resolves.toStrictEqual([]);
      await expect(found("porto")).resolves.toStrictEqual([]);
    });

    it("follows a renamed folder, keeping its files' passages without reading them again", async () => {
      await startPage({ antFiles: true });
      readFile.mockClear();
      await asked<void>((done) =>
        fs.rename(`${HOME}/Documents/trips`, `${HOME}/Documents/journeys`, done)
      );
      noteFileChange({
        from: `${HOME}/Documents/trips`,
        to: `${HOME}/Documents/journeys`,
        type: "moved",
      });
      await antIndexSettled();

      await expect(found("gaia")).resolves.toStrictEqual([
        `${HOME}/Documents/journeys/porto.md`,
      ]);
      await expect(found("trips")).resolves.toStrictEqual([]);
      expect(readPaths()).toStrictEqual([]);
    });

    it("never reads a file moved into a hidden folder or out of the folders", async () => {
      await startPage({ antFiles: true });
      await write(`${HOME}/Documents/.private/secret.txt`, "lisbon secret");
      noteFileChange({
        path: `${HOME}/Documents/.private/secret.txt`,
        type: "changed",
      });
      await asked<void>((done) =>
        fs.rename(
          `${HOME}/Desktop/notes.txt`,
          `${HOME}/Snapshots/notes.txt`,
          done
        )
      );
      noteFileChange({
        from: `${HOME}/Desktop/notes.txt`,
        to: `${HOME}/Snapshots/notes.txt`,
        type: "moved",
      });
      await antIndexSettled();

      await expect(found("secret")).resolves.toStrictEqual([]);
      await expect(found("tram")).resolves.toStrictEqual([]);
    });
  });

  describe("what Settings › Ant › Your files asks", () => {
    it("takes out a folder turned off, and looks through one turned on", async () => {
      await startPage({ antFiles: true, antFolders: ["Desktop", "Downloads"] });

      await expect(found("porto")).resolves.toStrictEqual([]);

      setSetting("antFolders", ["Documents", "Downloads"]);
      await antIndexSettled();

      await expect(found("porto")).resolves.toStrictEqual([
        `${HOME}/Documents/trips/porto.md`,
      ]);
      await expect(found("tram")).resolves.toStrictEqual([]);
    });

    it("empties the index and reads every file again on Rebuild", async () => {
      await startPage({ antFiles: true });
      readFile.mockClear();
      rebuildAntIndex();
      await antIndexSettled();

      expect(readPaths().sort()).toStrictEqual([
        "/Users/Public/Desktop/notes.txt",
        "/Users/Public/Documents/trips/porto.md",
        "/Users/Public/Downloads/report.pdf",
      ]);
      expect(antIndexSnapshot()).toMatchObject({ files: 5, status: "ready" });
    });

    it("stops a look on Cancel, keeping what it indexed", async () => {
      let idles = 0;

      configure();
      configureAntIndex({
        createEngine: () => inPageEngine(createIndexHandler(() => initSqlJs())),
        idle: () => {
          idles += 1;
          if (idles === 1) cancelAntIndexScan();

          return Promise.resolve();
        },
        now: () => 1000,
        readPdf: () => Promise.resolve([]),
        setTimer: () => () => {
          // empty
        },
      });
      unsubscribe = subscribeAntIndex(() => snapshots.push(antIndexSnapshot()));
      loadSettings({ antFiles: true });
      await setAntIndexStorage(storage());
      await antIndexSettled();

      expect(antIndexSnapshot()).toMatchObject({
        cancelled: true,
        files: 1,
        status: "ready",
      });
    });

    it("says why the index could not open, and tries again on Rebuild", async () => {
      let failing = true;

      configure();
      configureAntIndex({
        createEngine: () =>
          inPageEngine(
            createIndexHandler(() =>
              failing
                ? Promise.reject(new Error("No WebAssembly here"))
                : initSqlJs()
            )
          ),
        idle: () => Promise.resolve(),
        readPdf: () => Promise.resolve([]),
      });
      unsubscribe = subscribeAntIndex(() => snapshots.push(antIndexSnapshot()));
      loadSettings({ antFiles: true });
      await setAntIndexStorage(storage());
      await antIndexSettled();

      expect(antIndexSnapshot()).toMatchObject({
        failure: "No WebAssembly here",
        status: "failed",
      });

      failing = false;
      rebuildAntIndex();
      await antIndexSettled();

      expect(antIndexSnapshot()).toMatchObject({ files: 5, status: "ready" });
    });
  });

  describe("the counts line", () => {
    it("says passages and files with commas, one in the singular", () => {
      expect(countsText({ files: 418, passages: 12_340 })).toBe(
        "12,340 passages from 418 files"
      );
      expect(countsText({ files: 1, passages: 1 })).toBe(
        "1 passage from 1 file"
      );
    });
  });
});
