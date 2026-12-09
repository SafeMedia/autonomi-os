/**
 * @jest-environment node
 */
import { gzipSync } from "node:zlib";
import SevenZip from "7z-wasm";
import { strFromU8 } from "fflate";
import { unarchive } from "utils/zipFunctions";


const quietSevenZip = ((options?: Parameters<typeof SevenZip>[0]) =>
  SevenZip({
    print: () => {
      // empty
    },
    printErr: () => {
      // empty
    },
    ...options,
  })) as typeof SevenZip;

const tarOf = async (files: Record<string, string>): Promise<Uint8Array> => {
  const sevenZip = await quietSevenZip();

  sevenZip.FS.mkdir("/work");
  sevenZip.FS.chdir("/work");
  for (const [path, text] of Object.entries(files)) {
    const parts = path.split("/");

    parts.slice(0, -1).reduce((folder, part) => {
      const next = `${folder}/${part}`;

      try {
        sevenZip.FS.mkdir(next);
      } catch {
        // empty
      }

      return next;
    }, "/work");
    sevenZip.FS.writeFile(`/work/${path}`, text);
  }
  sevenZip.callMain(["a", "-ttar", "/pack.tar", ...Object.keys(files)]);

  return sevenZip.FS.readFile("/pack.tar");
};

const textsOf = (files: Record<string, Uint8Array>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(files).map(([path, bytes]) => [path, strFromU8(bytes)])
  );

const FILES = { "docs/b.txt": "world", "notes.txt": "hello" };
const EXTRACTED = {
  "/docs/": "",
  "/docs/b.txt": "world",
  "/notes.txt": "hello",
};

describe("extracting an archive that is no zip", () => {
  beforeAll(() => {
    Object.assign(globalThis, { window: { SevenZip: quietSevenZip } });
  });

  afterAll(() => {
    Reflect.deleteProperty(globalThis, "window");
  });

  it.each([["myfiles.tar.gz"], ["myfiles.tgz"], ["MYFILES.TAR.GZ"]])(
    "gives the files of a tar under gzip (%s), not the .tar",
    async (name) => {
      const gzipped = gzipSync(await tarOf(FILES));

      expect(
        textsOf(await unarchive(`/Users/Public/Downloads/${name}`, gzipped))
      ).toStrictEqual(EXTRACTED);
    }
  );

  it("gives a tar's files at once", async () => {
    const tar = Buffer.from(await tarOf(FILES));

    expect(
      textsOf(await unarchive("/Users/Public/Downloads/myfiles.tar", tar))
    ).toStrictEqual(EXTRACTED);
  });

  it("gives a gzipped file that is no tar as it is, its .tar left alone when the name says no tar", async () => {
    const notes = gzipSync(Buffer.from("just text"));
    const keptTar = gzipSync(await tarOf(FILES));

    expect([
      textsOf(await unarchive("/Users/Public/Downloads/notes.txt.gz", notes)),
      Object.keys(
        await unarchive("/Users/Public/Downloads/backup.gz", keptTar)
      ),
    ]).toStrictEqual([{ "/notes.txt": "just text" }, ["/backup"]]);
  });
});
